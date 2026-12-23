import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/Noise.js';
import { buildWeaponMesh, GRIP_POSES } from './weapons/index.js';
import { ArmRig } from './weapons/Arms.js';
import { ClipPlayer, makeClips } from './Animations.js';
import { MOD_SLOTS } from './data/ModDefs.js';

/**
 * The viewmodel: everything the player looks at for the entire game.
 *
 * Layout, outermost first:
 *
 *   rig          copies the view camera every late frame — this is "eye space"
 *    └ sway      spring lag + breathing + walk bob, all additive
 *       └ hold   hip↔ADS blend + recoil + the active animation clip
 *          └ weapon model (hands parented into it)
 *    └ arms      shoulders fixed in rig space, two-bone IK to the hands
 *    └ viewFx    muzzle flash, barrel smoke, heat haze
 *
 * The separation matters: sway must not fight ADS (you still want lag while
 * aimed, just less of it), and recoil must sit *inside* ADS so the sight
 * picture is what gets disturbed, not the whole arm.
 */

/**
 * Slightly-underdamped spring. Writes into a module-level scratch pair rather
 * than returning a tuple — this runs 18 times a frame and the viewmodel budget
 * says nothing allocates in `update`.
 */
const _spr = new Float64Array(2);
function springStep(x, v, target, k, c, dt) {
  const a = -k * (x - target) - c * v;
  const nv = v + a * dt;
  _spr[0] = x + nv * dt;
  _spr[1] = nv;
  return _spr;
}

export class Viewmodel {
  constructor(ctx, mats, effects) {
    this.ctx = ctx;
    this.mats = mats;
    this.effects = effects;

    this.rig = new THREE.Group();
    this.rig.name = 'combat:viewRig';
    this.sway = new THREE.Group();
    this.sway.name = 'combat:sway';
    this.hold = new THREE.Group();
    this.hold.name = 'combat:hold';
    this.rig.add(this.sway);
    this.sway.add(this.hold);
    ctx.viewScene.add(this.rig);

    this.arms = new ArmRig(mats, 'glove');
    this.rig.add(this.arms.group);
    this.rig.add(effects.viewFx);

    this._buildLights();
    this._buildScope();
    this._buildHeatHaze();

    /** defId -> { rig, clips, def, localAnchors, restPose } */
    this.cache = new Map();
    this.current = null;
    this.weapon = null;

    // --- pose state -------------------------------------------------------
    this.hipPos = new THREE.Vector3();
    this.hipRot = new THREE.Euler(0, 0, 0, 'XYZ');
    this.adsPos = new THREE.Vector3();
    this.adsLin = 0;
    this.adsT = 0;
    this.adsTarget = false;
    this.adsTime = 0.2;

    this.swayPos = new THREE.Vector3();
    this.swayVel = new THREE.Vector3();
    this.swayRot = new THREE.Vector3();
    this.swayRotVel = new THREE.Vector3();

    this.kickRot = new THREE.Vector3();
    this.kickRotVel = new THREE.Vector3();
    this.kickPos = new THREE.Vector3();
    this.kickPosVel = new THREE.Vector3();
    this.climb = 0;

    this.bobPhase = 0;
    this.bobAmount = 0;
    this.stepImpulse = 0;
    this.breath = Math.random() * 100;
    this.stowT = 0;                        // put away while the Armlink is up
    this.lowerT = 0;                       // sprint / obstruction lower

    this.player = null;
    this._lastYaw = 0;
    this._lastPitch = 0;
    this._idleTimer = 0;

    this.clip = new ClipPlayer();
    this._animPos = new THREE.Vector3();
    this._animRot = new THREE.Vector3();
    this._nodeTouched = new Set();
    this._bindL = { bind: undefined, pose: undefined };
    this._bindR = { bind: undefined, pose: undefined };

    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, 'XYZ');

    ctx.bus.on('player:footstep', () => { this.stepImpulse = 1; });
    ctx.bus.on('combat:bodyChanged', ({ viewArms }) => this.setArmVariant(viewArms));
  }

  // ---------------------------------------------------------------- setup

  /**
   * One light. That is the whole rig.
   *
   * There used to be a `HemisphereLight` in here as well, which made this the
   * project's *second* ambient — CONTRACTS §3 gives all ambient and IBL to
   * RENDER, and two stacked ambients is the shortest path to flat lighting.
   * The fill now comes from the environment map instead, which is what an
   * ambient term physically is, and it tracks the sky because RENDER rebakes
   * the probe as the sun moves.
   *
   * Everything here is *driven*, not authored: `_syncLighting` pulls the key
   * intensity, key colour and ambient level off the render service every frame.
   * Hard-coding a daylight rig is what made the weapon read as a cut-out at
   * dusk and as a near-white torch at midnight — the viewmodel now goes
   * through the same post chain as the world, so it has to sit in the same
   * light as the world too.
   */
  _buildLights() {
    this.key = new THREE.DirectionalLight(0xfff2dc, 3.20);
    this.key.position.set(-0.60, 1.0, 0.85);
    this.key.castShadow = false;
    this.rig.add(this.key, this.key.target);
    this.key.target.position.set(0.05, -0.20, -1);

    /** Set by `__combatDebug__.light()`; suspends the render-driven sync. */
    this._lightOverride = null;
    this._envSource = null;

    // Fallback levels for when RENDER is absent (the armoury bench, or a
    // degraded boot). Only used if `ctx.get('render')` never appears.
    this._fallbackKey = 3.20;
    this._fallbackAmbient = 1.05;
  }

  /**
   * Mirror RENDER's key/ambient/probe onto the viewmodel rig.
   *
   * The viewmodel lives in its own scene, so it cannot inherit
   * `ctx.scene.environment`. Rather than write to `viewScene.environment` —
   * shared state PIPBOY also draws into — the probe is copied onto our own
   * materials, which keeps this module out of contested state entirely while
   * still tracking time of day.
   */
  _syncLighting() {
    const r = this.ctx.get('render');
    if (!r) {
      if (!this._builtOwnEnv) {
        // No RENDER: bake our own probe once so metals have something to
        // reflect, otherwise every gun renders as a black cut-out.
        this._builtOwnEnv = true;
        this.mats.buildEnvironment(this.ctx.renderer);
      }
      if (!this._lightOverride) {
        this.key.intensity = this._fallbackKey;
        this.mats.setEnvIntensity(this._fallbackAmbient);
      }
      return;
    }

    const env = r.environment ?? null;
    if (env && env !== this._envSource) {
      this._envSource = env;
      this.mats.setEnvironment(env);
    }

    if (this._lightOverride) return;

    // KEY_GAIN lifts the viewmodel slightly above the world's own key. A gun
    // 40 cm from the lens is read for craft, not just for shape, and a little
    // extra separation from the background is standard practice — but it is a
    // multiplier on the live sun, not a floor, so night stays night.
    const KEY_GAIN = 0.95;
    const AMBIENT_GAIN = 1.0;
    // Step into shade and the gun goes into shade. One ray toward the sun every
    // few frames, eased, is all it takes for the weapon to belong to the place.
    const L = r.lightDirection;
    if (L) {
      this._sunTick = (this._sunTick ?? 0) + 1;
      if (this._sunTick % 5 === 0) {
        const eye = this.ctx.camera.position, w = this.ctx.get('world');
        const blocked = !!w?.raycastTerrain?.(eye, L, 260) || !!this.ctx.collision.raycast(eye, L, 90, (h) => !h.object.userData.isHitbox);
        this._sunWant = blocked ? 0.10 : 1;
      }
      this._sunLit = lerp(this._sunLit ?? 1, this._sunWant ?? 1, 0.10);
      // Key from the real sun bearing, expressed in eye space.
      this._v2.copy(L).applyQuaternion(this._q.copy(this.ctx.viewCamera.quaternion).invert());
      this._v2.y = Math.max(this._v2.y, 0.18);
      this.key.position.copy(this._v2).add(this.key.target.position);
    }
    this.key.intensity = clamp(r.keyIntensity * KEY_GAIN * (this._sunLit ?? 1), 0.04, 12);
    if (r.sunColor?.isColor) this.key.color.copy(r.sunColor);
    this.mats.setEnvIntensity(clamp(r.ambientIntensity * AMBIENT_GAIN, 0.05, 3));
  }

  _buildScope() {
    this.scopeGroup = new THREE.Group();
    this.scopeGroup.visible = false;
    this.hold.add(this.scopeGroup);

    this.scopeRT = new THREE.WebGLRenderTarget(512, 512, {
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      colorSpace: THREE.SRGBColorSpace, depthBuffer: true,
    });
    this.scopeCam = new THREE.PerspectiveCamera(18, 1, 0.1, 1600);
    this.scopeOk = true;

    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(1, 40),
      new THREE.MeshBasicMaterial({ map: this.scopeRT.texture, toneMapped: false, depthTest: false })
    );
    lens.renderOrder = 30;
    // A shallow ring of shadow around the image — the tunnel a real scope has.
    const shade = new THREE.Mesh(
      new THREE.RingGeometry(0.80, 1.02, 40),
      new THREE.MeshBasicMaterial({ color: 0x05070a, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false })
    );
    shade.renderOrder = 31;
    shade.position.z = 0.0004;
    const reticle = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        map: this.mats.reticleTexture('duplex'), transparent: true, depthTest: false, toneMapped: false, opacity: 0.95,
      })
    );
    reticle.renderOrder = 32;
    reticle.position.z = 0.0008;
    // Lens bloom: a faint additive disc that catches the light like coated glass.
    const bloom = new THREE.Mesh(
      new THREE.CircleGeometry(1, 32),
      new THREE.MeshBasicMaterial({
        map: this.mats.puffTexture(), color: 0x9fd6ff, transparent: true, opacity: 0.10,
        blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false,
      })
    );
    bloom.renderOrder = 33;
    bloom.position.z = 0.0012;

    this.scopeGroup.add(lens, shade, reticle, bloom);
    this.scopeLens = lens;
    this.scopeReticle = reticle;
    this.scopeBloom = bloom;

    // Reflex dot: a separate, much simpler overlay that floats on the window.
    this.reflexGroup = new THREE.Group();
    this.reflexGroup.visible = false;
    const dot = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.mats.reticleTexture('reflex'), transparent: true, depthTest: false,
        blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.95,
      })
    );
    dot.renderOrder = 30;
    this.reflexGroup.add(dot);
    this.reflexDot = dot;
    this.hold.add(this.reflexGroup);
  }

  _buildHeatHaze() {
    this.hazeMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAmount: { value: 0 } },
      transparent: true, depthWrite: false, depthTest: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec2 vUv;
        void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `
        uniform float uTime; uniform float uAmount;
        varying vec2 vUv;
        float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
        float n(vec2 p){
          vec2 i = floor(p), f = fract(p);
          f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y);
        }
        void main(){
          vec2 uv = vUv - 0.5;
          float r = length(uv) * 2.0;
          if (r > 1.0) discard;
          // rising, stretching cells — reads as air boiling off a hot barrel
          float w = n(vec2(uv.x * 18.0, uv.y * 7.0 - uTime * 2.4));
          w += 0.5 * n(vec2(uv.x * 34.0 + 3.0, uv.y * 13.0 - uTime * 3.7));
          float a = smoothstep(1.0, 0.15, r) * uAmount * (w - 0.55);
          gl_FragColor = vec4(vec3(0.72, 0.66, 0.58), max(0.0, a) * 0.5);
        }`,
    });
    this.haze = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.hazeMat);
    this.haze.visible = false;
    this.haze.renderOrder = 12;
    this.haze.frustumCulled = false;
    this.effects.viewFx.add(this.haze);
  }

  setArmVariant(variant) {
    if (!variant || this.arms.variant === variant) return;
    const old = this.arms;
    this.arms = new ArmRig(this.mats, variant);
    this.rig.add(this.arms.group);
    old.group.removeFromParent();
    old.dispose();
    if (this.current) this._bindHands(null, null);
  }

  // -------------------------------------------------------------- weapons

  /** Build (or fetch) the rig for a weapon def. Cached — building is not cheap. */
  getRig(def) {
    let entry = this.cache.get(def.id);
    if (entry) return entry;
    const rig = buildWeaponMesh(def.builder, this.mats);
    if (!rig) return null;

    // Anchors resolved while the root is parentless: matrixWorld is then
    // exactly the anchor's transform in weapon space, which is what ADS needs.
    rig.root.updateMatrixWorld(true);
    const localAnchors = {};
    for (const [name, obj] of Object.entries(rig.anchors)) {
      const p = new THREE.Vector3();
      const q = new THREE.Quaternion();
      const s = new THREE.Vector3();
      obj.matrixWorld.decompose(p, q, s);
      localAnchors[name] = { p, q, obj };
    }
    // Rest transforms for every animatable node.
    const rest = {};
    for (const [name, node] of Object.entries(rig.nodes)) {
      rest[name] = { p: node.position.clone(), r: node.rotation.clone(), v: node.visible };
    }

    entry = { def, rig, localAnchors, rest, clips: makeClips(def, rig.meta ?? {}), meta: rig.meta ?? {} };
    this._auditAnchors(entry);
    this.cache.set(def.id, entry);
    return entry;
  }

  /**
   * Fail loudly when a weapon that can be aimed has nowhere to aim from.
   *
   * ADS resolves its pose from a `sight` anchor. When one is missing the solver
   * silently returns the hip pose, which looks exactly like "the player isn't
   * aiming" — a bug with no symptom. That cost five review rounds, so a weapon
   * whose def declares irons or an optic now names itself in the console the
   * moment it is built, before anyone has to notice it on a screenshot.
   */
  _auditAnchors(entry) {
    const { def, rig } = entry;
    const type = def.ads?.type ?? 'iron';
    const problems = [];

    if (type !== 'none') {
      if (!rig.anchors.sight) {
        problems.push(`declares ads.type "${type}" but registers no 'sight' anchor`);
      }
      // Every optic the weapon can mount needs its own anchor, or installing
      // that mod silently drops the weapon back to hip pose.
      for (const modId of def.mods?.sight ?? []) {
        const wants = modId === 'sgt_scope' ? 'sight_scope'
          : modId === 'sgt_nightscope' ? 'sight_nightscope'
          : modId === 'sgt_reflex' ? 'sight_reflex' : null;
        if (wants && !rig.anchors[wants]) problems.push(`mounts "${modId}" but has no '${wants}' anchor`);
      }
    }
    for (const modId of def.mods?.barrel ?? []) {
      if (!rig.anchors[`muzzle_${modId}`] && !rig.anchors.muzzle) {
        problems.push(`barrel mod "${modId}" has no muzzle anchor and no fallback`);
      }
    }
    if (!rig.anchors.gripR) problems.push("has no 'gripR' anchor — the trigger hand will be hidden");

    for (const p of problems) console.warn(`[combat] ${def.id} ${p}`);
    return problems;
  }

  /** A standalone copy for pickups and thrown objects (shares geo + materials). */
  createWorldModel(def) {
    const entry = this.getRig(def);
    if (!entry) return null;
    const clone = entry.rig.root.clone(true);
    clone.traverse((o) => { o.frustumCulled = true; });
    return clone;
  }

  show(weaponInstance) {
    const entry = weaponInstance ? this.getRig(weaponInstance.def) : null;
    if (this.current && this.current !== entry) {
      this.current.rig.root.removeFromParent();
      this.arms.hideSide('left');
      this.arms.hideSide('right');
    }
    this.current = entry;
    this.weapon = weaponInstance;
    this.clip.stop();
    this._resetNodes();

    if (!entry) {
      this.reflexGroup.visible = false;
      this.scopeGroup.visible = false;
      this.haze.visible = false;
      return;
    }
    this.hold.add(entry.rig.root);
    entry.rig.root.position.set(0, 0, 0);
    entry.rig.root.rotation.set(0, 0, 0);

    const view = entry.def.view ?? { pos: [0.14, -0.14, -0.30], rot: [0, 0, 0] };
    this.hipPos.fromArray(view.pos);
    this.hipRot.set(view.rot[0] ?? 0, view.rot[1] ?? 0, view.rot[2] ?? 0);

    this.applyMods(weaponInstance);
    this._bindHands(null, null);
  }

  /** Show the node for each installed mod, hide its siblings. Visible stats. */
  applyMods(weaponInstance) {
    const entry = this.current;
    if (!entry || !weaponInstance) return;
    const nodes = entry.rig.nodes;
    for (const slot of MOD_SLOTS) {
      const options = entry.def.mods?.[slot] ?? [];
      const active = weaponInstance.mods[slot];
      for (const id of options) {
        const n = nodes[`mod_${id}`];
        if (n) n.visible = id === active;
      }
    }
    this._resolveAnchors(weaponInstance);
    this._computeAdsPose(weaponInstance);
    this.adsTime = weaponInstance.stats.adsTime ?? 0.2;
  }

  _resolveAnchors(weaponInstance) {
    const entry = this.current;
    const a = entry.rig.anchors;
    const barrel = weaponInstance.mods.barrel;
    this.muzzleAnchor = a[`muzzle_${barrel}`] ?? a.muzzle ?? entry.rig.root;
    this.ejectAnchor = a.brassSpawn ?? a.eject ?? a.muzzle ?? entry.rig.root;

    const type = weaponInstance.sightType;
    const sightId = weaponInstance.mods.sight;
    this.sightAnchorName =
      (sightId === 'sgt_nightscope' && a.sight_nightscope) ? 'sight_nightscope'
      : (type === 'scope' && a.sight_scope) ? 'sight_scope'
      : (type === 'reflex' && a.sight_reflex) ? 'sight_reflex'
      : 'sight';
    this.scopeLensAnchor = a.scopeLens_night ?? a.scopeLens ?? null;
  }

  _computeAdsPose(weaponInstance) {
    const entry = this.current;
    const anchor = entry.localAnchors[this.sightAnchorName] ?? entry.localAnchors.sight;
    const eyeZ = entry.meta.adsEyeZ ?? -0.15;
    if (!anchor) {
      // Falling back to the hip pose means ADS does nothing and looks like it
      // was never requested. Say so, once per weapon.
      if (!_warnedNoSight.has(entry.def.id)) {
        _warnedNoSight.add(entry.def.id);
        console.warn(
          `[combat] ${entry.def.id}: no '${this.sightAnchorName}' anchor — ADS is falling back `
          + 'to the hip pose and will appear to do nothing.'
        );
      }
      this.adsPos.copy(this.hipPos);
      return;
    }
    // Put the sight exactly on the optical axis; rotation goes flat, which is
    // what makes the notch, the post and the crosshair agree.
    this.adsPos.set(-anchor.p.x, -anchor.p.y, eyeZ - anchor.p.z);
    if (weaponInstance.sightType === 'none') {
      this.adsPos.set(this.hipPos.x * 0.35, this.hipPos.y * 0.6 + 0.02, this.hipPos.z - 0.03);
    }
  }

  _resetNodes() {
    const entry = this.current;
    if (!entry) return;
    for (const [name, rest] of Object.entries(entry.rest)) {
      const node = entry.rig.nodes[name];
      if (!node || name.startsWith('mod_')) continue;
      node.position.copy(rest.p);
      node.rotation.copy(rest.r);
      if (name === 'clip' || name === 'pin' || name === 'spoon') node.visible = rest.v;
    }
    // Things that are only visible mid-animation start hidden.
    for (const n of ['clip']) {
      if (entry.rig.nodes[n]) entry.rig.nodes[n].visible = false;
    }
  }

  // ------------------------------------------------------------ animation

  playClip(name, duration, onEvent) {
    const entry = this.current;
    const clip = entry?.clips?.[name];
    if (!clip) return false;
    this._resetNodes();
    return this.clip.play(clip, duration, onEvent);
  }

  stopClip() {
    this.clip.stop();
    this._resetNodes();
    this._bindHands(null, null);
  }

  get isPlaying() { return this.clip.playing; }
  get clipId() { return this.clip.clip?.id ?? null; }

  // -------------------------------------------------------------- recoil

  /**
   * Two-part kick: an instantaneous offset so the very next frame already
   * shows the muzzle rise, plus velocity into a spring so the recovery is slow
   * and readable. Muzzle climb accumulates separately and decays over seconds.
   */
  addRecoil(recoil, scale = 1, rng = Math.random) {
    const r = recoil;
    const yaw = (rng() - 0.5) * 2 * (r.yaw ?? 0.01) * scale;
    const pitch = (r.pitch ?? 0.03) * scale * (0.82 + rng() * 0.36);
    const roll = (rng() - 0.5) * 2 * (r.roll ?? 0.04) * scale;

    this.kickRotVel.x -= pitch * 26;
    this.kickRotVel.y += yaw * 22;
    this.kickRotVel.z += roll * 20;
    this.kickRot.x -= pitch * 0.36;
    this.kickRot.y += yaw * 0.3;
    this.kickRot.z += roll * 0.3;

    const kick = (r.kick ?? 0.02) * scale;
    this.kickPosVel.z += kick * 24;
    this.kickPosVel.y += kick * 6 * (rng() - 0.2);
    this.kickPos.z += kick * 0.34;

    this.climb = clamp(this.climb + (r.climb ?? 0.01) * scale, 0, r.climbMax ?? 0.2);
    this._recover = r.recover ?? 8;
    return { pitch, yaw };
  }

  // -------------------------------------------------------------- update

  update(ctx) {
    const dt = ctx.time.rawDt;
    if (dt <= 0) return;
    this.hazeMat.uniforms.uTime.value += dt;
  }

  lateUpdate(ctx) {
    const dt = Math.min(ctx.time.rawDt, 0.05);
    if (dt <= 0) return;
    this.player = this.player ?? ctx.get('player');

    // Rig rides the view camera exactly — this is eye space.
    this.rig.position.copy(ctx.viewCamera.position);
    this.rig.quaternion.copy(ctx.viewCamera.quaternion);

    // Nobody talks to a doctor over the top of a pistol.
    this.rig.visible = !ctx.get('dialogue')?.isOpen?.();

    this._updateAds(dt);
    this._updateSway(dt, ctx);
    this._updateBob(dt);
    this._updateRecoil(dt);
    this._updateClip(dt);
    this._composePose();

    this.rig.updateMatrixWorld(true);
    this.arms.solve();
    this._syncLighting();
    this._updateOptics(ctx, dt);
    this._updateGlow(dt);
  }

  _updateAds(dt) {
    const rate = 1 / Math.max(0.05, this.adsTime);
    this.adsLin = clamp(this.adsLin + (this.adsTarget ? dt * rate : -dt * rate * 1.35), 0, 1);
    this.adsT = smoothstep(0, 1, this.adsLin);
  }

  setAds(on) {
    this.adsTarget = !!on;
  }

  _updateSway(dt, ctx) {
    const yaw = this.player?.yaw ?? 0;
    let pitch = ctx.camera.rotation.x;
    let dYaw = yaw - this._lastYaw;
    // unwrap
    if (dYaw > Math.PI) dYaw -= Math.PI * 2;
    else if (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const dPitch = pitch - this._lastPitch;
    this._lastYaw = yaw;
    this._lastPitch = pitch;

    const scale = (this.current?.def.swayScale ?? 1) * (this.weapon?.stats.swayScale ?? 1);
    const adsDamp = lerp(1, 0.30, this.adsT);
    const gain = 2.6 * scale * adsDamp;

    // Look impulses go into the spring's velocity: the weapon lags, overshoots
    // slightly, then settles — the same shape a real arm makes.
    this.swayVel.x += dYaw * gain * 0.90;
    this.swayVel.y += dPitch * gain * 0.70;
    this.swayRotVel.y -= dYaw * gain * 4.2;
    this.swayRotVel.x -= dPitch * gain * 3.4;
    this.swayRotVel.z += dYaw * gain * 5.0;

    const k = 78, c = 15.5;
    for (let i = 0; i < 3; i++) {
      const axis = AXES[i];
      let s = springStep(this.swayPos[axis], this.swayVel[axis], 0, k, c, dt);
      this.swayPos[axis] = clamp(s[0], -0.075, 0.075);
      this.swayVel[axis] = s[1];
      s = springStep(this.swayRot[axis], this.swayRotVel[axis], 0, k * 0.85, c * 0.95, dt);
      this.swayRot[axis] = clamp(s[0], -0.30, 0.30);
      this.swayRotVel[axis] = s[1];
    }

    // Idle breathing — never let the frame go perfectly still.
    this.breath += dt * 1.05;
    const bScale = (0.0034 + (this.current?.def.weight ?? 5) * 0.00012) * lerp(1, 0.42, this.adsT);
    this._breathX = Math.sin(this.breath * 0.73) * bScale * 0.8;
    this._breathY = Math.sin(this.breath) * bScale;
    this._breathR = Math.sin(this.breath * 0.51 + 1.1) * bScale * 2.4;
  }

  _updateBob(dt) {
    const p = this.player;
    const speed = p?.speed ?? 0;
    const grounded = p?.isGrounded ?? true;
    const moving = grounded && speed > 0.4;

    const gait = p?.isSprinting ? 10.9 : p?.isCrouching ? 4.9 : 7.5;
    if (moving) this.bobPhase += dt * gait;
    const target = moving ? clamp(speed / 7.3, 0, 1) : 0;
    this.bobAmount = lerp(this.bobAmount, target, 1 - Math.pow(0.002, dt));

    const amp = this.bobAmount * lerp(1, 0.16, this.adsT) * (this.current?.def.bobScale ?? 1);
    // Figure-eight: horizontal at the stride frequency, vertical at double.
    this._bobX = Math.sin(this.bobPhase) * 0.0135 * amp;
    this._bobY = -Math.abs(Math.sin(this.bobPhase * 2)) * 0.0125 * amp - 0.004 * amp;
    this._bobZ = Math.sin(this.bobPhase * 2 + 0.6) * 0.0075 * amp;
    this._bobRZ = Math.sin(this.bobPhase) * 0.026 * amp;
    this._bobRX = Math.sin(this.bobPhase * 2 + 1.2) * 0.017 * amp;
    this._bobRY = Math.sin(this.bobPhase + 0.4) * 0.020 * amp;

    // A footfall lands a small jolt on top of the cycle.
    this.stepImpulse = Math.max(0, this.stepImpulse - dt * 5.5);
    const s = this.stepImpulse * this.stepImpulse;
    this._bobY -= s * 0.010 * lerp(1, 0.3, this.adsT);
    this._bobRX -= s * 0.020 * lerp(1, 0.3, this.adsT);

    // Sprint lowers the weapon out of the sight line.
    const wantLower = (p?.isSprinting && !this.clip.playing) ? 1 : 0;
    this.lowerT = lerp(this.lowerT, wantLower, 1 - Math.pow(0.0008, dt));
    this.stowT = lerp(this.stowT, this.stowed ? 1 : 0, 1 - Math.pow(0.00002, dt));
  }

  _updateRecoil(dt) {
    const rec = this._recover ?? 8;
    const k = rec * rec * 0.9;
    const c = 2 * rec * 0.92;
    for (let i = 0; i < 3; i++) {
      const axis = AXES[i];
      let s = springStep(this.kickRot[axis], this.kickRotVel[axis], 0, k, c, dt);
      this.kickRot[axis] = s[0]; this.kickRotVel[axis] = s[1];
      s = springStep(this.kickPos[axis], this.kickPosVel[axis], 0, k * 1.15, c * 1.05, dt);
      this.kickPos[axis] = s[0]; this.kickPosVel[axis] = s[1];
    }
    // Climb bleeds off slowly — this is what forces trigger discipline. Slow
    // enough that a full-auto burst genuinely walks the muzzle up, fast enough
    // that a two-second pause resets you.
    this.climb = Math.max(0, this.climb - dt * 0.15);
  }

  _updateClip(dt) {
    this._animPos.set(0, 0, 0);
    this._animRot.set(0, 0, 0);
    const entry = this.current;
    if (!entry) return;

    if (!this.clip.playing) {
      this._idleTimer += dt;
      this._bindHands(null, null);
      return;
    }
    this._idleTimer = 0;

    // `undefined` means "the clip has nothing to say about this hand" and the
    // default grip binding wins; an explicit `null` key means "let go".
    let bindL, poseL = 'auto', offL = null;
    let bindR, poseR = 'auto', offR = null;
    this._nodeTouched.clear();

    this.clip.sampleAll((name, slot) => {
      if (name === 'weapon') {
        this._animPos.set(slot.p[0], slot.p[1], slot.p[2]);
        this._animRot.set(slot.r[0], slot.r[1], slot.r[2]);
        return;
      }
      if (name === 'gripL') { bindL = slot.bind ?? null; poseL = slot.pose ?? 'auto'; offL = slot; return; }
      if (name === 'gripR') { bindR = slot.bind ?? null; poseR = slot.pose ?? 'auto'; offR = slot; return; }
      const node = entry.rig.nodes[name];
      if (!node) return;
      const rest = entry.rest[name];
      node.position.set(rest.p.x + slot.p[0], rest.p.y + slot.p[1], rest.p.z + slot.p[2]);
      node.rotation.set(rest.r.x + slot.r[0], rest.r.y + slot.r[1], rest.r.z + slot.r[2]);
      if (slot.v !== undefined) node.visible = slot.v;
      this._nodeTouched.add(name);
    });

    this.clip.advance(dt);
    this._bindHands({ bind: bindL, pose: poseL, off: offL }, { bind: bindR, pose: poseR, off: offR });
  }

  /**
   * Resolve where each hand currently lives. Default is the weapon's grip
   * anchors; a clip can rebind either hand to any node (magazine, bolt,
   * charging handle) and the IK follows without extra authoring.
   */
  _bindHands(left, right) {
    const entry = this.current;
    if (!entry) return;
    const poses = GRIP_POSES[entry.def.id] ?? {};
    const nodes = entry.rig.nodes;
    const anchors = entry.rig.anchors;

    const resolve = (spec, sideKey, fallback) => {
      const def = poses[sideKey === 'right' ? 'right' : 'left'];
      let bindName = spec ? spec.bind : fallback;
      if (spec && spec.bind === undefined) bindName = fallback;
      if (bindName === null) {
        this.arms.hideSide(sideKey);
        return;
      }
      if (!def) { this.arms.hideSide(sideKey); return; }
      const target = nodes[bindName] ?? anchors[bindName] ?? anchors[fallback];
      if (!target) { this.arms.hideSide(sideKey); return; }
      const pose = (!spec || spec.pose === 'auto' || !spec.pose) ? (def.pose ?? 'pistol') : spec.pose;
      const basePos = def.p ?? [0, 0, 0];
      const baseRot = def.rot ?? [0, 0, 0];
      const off = spec?.off;
      const isBase = !spec || bindName === fallback;
      const local = {
        p: [
          (isBase ? basePos[0] : 0) + (off?.p?.[0] ?? 0),
          (isBase ? basePos[1] : 0) + (off?.p?.[1] ?? 0),
          (isBase ? basePos[2] : 0) + (off?.p?.[2] ?? 0),
        ],
        r: [
          (isBase ? baseRot[0] : 0) + (off?.r?.[0] ?? 0),
          (isBase ? baseRot[1] : 0) + (off?.r?.[1] ?? 0),
          (isBase ? baseRot[2] : 0) + (off?.r?.[2] ?? 0),
        ],
      };
      this.arms.setHandParent(sideKey, target, pose, local);
    };

    resolve(right, 'right', 'gripR');
    resolve(left, 'left', 'gripL');
  }

  _composePose() {
    const t = this.adsT;
    const lower = this.lowerT;

    this._v.copy(this.hipPos).lerp(this.adsPos, t);
    this._v.x += this.swayPos.x + this._bobX + this._breathX + this.kickPos.x + this._animPos.x;
    this._v.y += this.swayPos.y + this._bobY + this._breathY + this.kickPos.y + this._animPos.y;
    this._v.z += this.swayPos.z + this._bobZ + this.kickPos.z + this._animPos.z;
    // sprint lower
    this._v.y -= lower * 0.075 + this.stowT * 0.42;
    this._v.z += lower * 0.035;
    this.hold.position.copy(this._v);

    const rx = lerp(this.hipRot.x, 0, t) + this.swayRot.x + this._bobRX + this._breathR * 0.4
      + this.kickRot.x - this.climb * 0.5 + this._animRot.x - lower * 0.42;
    const ry = lerp(this.hipRot.y, 0, t) + this.swayRot.y + this._bobRY + this.kickRot.y
      + this._animRot.y + lower * 0.34;
    const rz = lerp(this.hipRot.z, 0, t) + this.swayRot.z + this._bobRZ + this._breathR
      + this.kickRot.z + this._animRot.z - lower * 0.30;
    this.hold.rotation.set(rx, ry, rz);
  }

  // -------------------------------------------------------------- optics

  _updateOptics(ctx, dt) {
    const w = this.weapon;
    if (!w || !this.current) {
      this.scopeGroup.visible = false;
      this.reflexGroup.visible = false;
      return;
    }
    const type = w.sightType;

    // --- reflex dot: visible as soon as you start bringing it up
    if (type === 'reflex' && this.adsT > 0.05) {
      const a = this.current.localAnchors[this.sightAnchorName];
      if (a) {
        this.reflexGroup.visible = true;
        this.reflexGroup.position.copy(a.p);
        this.reflexGroup.position.z -= 0.0015;
        this.reflexGroup.quaternion.set(0, 0, 0, 1);
        this.reflexDot.scale.setScalar(0.030);
        this.reflexDot.material.opacity = clamp(this.adsT * 1.6 - 0.1, 0, 1) * 0.95;
      }
    } else {
      this.reflexGroup.visible = false;
    }

    // --- scope: a real second render, only while actually looking through it
    const wantScope = type === 'scope' && this.adsT > 0.72 && this.scopeOk
      && ctx.quality !== 'low' && this.scopeLensAnchor;
    if (!wantScope) {
      this.scopeGroup.visible = false;
      return;
    }
    const a = this.current.localAnchors[this.sightAnchorName];
    if (!a) { this.scopeGroup.visible = false; return; }

    this.scopeGroup.visible = true;
    this.scopeGroup.position.copy(a.p);
    this.scopeGroup.position.z -= 0.0020;
    this.scopeGroup.quaternion.set(0, 0, 0, 1);
    const r = 0.0140;
    this.scopeLens.scale.setScalar(r);
    this.scopeGroup.children[1].scale.setScalar(r);   // shade ring
    this.scopeReticle.scale.setScalar(r);
    this.scopeBloom.scale.setScalar(r * 1.05);
    const fade = clamp((this.adsT - 0.72) / 0.22, 0, 1);
    this.scopeLens.material.opacity = fade;
    this.scopeReticle.material.opacity = fade * 0.95;
    this.scopeLens.material.transparent = fade < 1;

    try {
      const mag = w.stats.scopeMag || 3.5;
      this.scopeCam.fov = clamp(ctx.camera.fov / mag, 3, 60);
      this.scopeCam.aspect = 1;
      this.scopeCam.near = ctx.camera.near;
      this.scopeCam.far = ctx.camera.far;
      this.scopeCam.updateProjectionMatrix();
      this.scopeCam.position.copy(ctx.camera.position);
      this.scopeCam.quaternion.copy(ctx.camera.quaternion);
      // A scope wobbles — the reticle is never perfectly still on a held rifle.
      this.scopeCam.rotateX(this._breathY * 0.55 + this.swayRot.x * 0.10);
      this.scopeCam.rotateY(this._breathX * 0.55 + this.swayRot.y * 0.10);

      const prev = ctx.renderer.getRenderTarget();
      ctx.renderer.setRenderTarget(this.scopeRT);
      ctx.renderer.render(ctx.scene, this.scopeCam);
      ctx.renderer.setRenderTarget(prev);
    } catch (err) {
      // Never take the frame down over a scope. Fall back to the reticle alone.
      this.scopeOk = false;
      console.warn('[combat] scope render disabled', err);
    }
  }

  // ---------------------------------------------------------------- glow

  /** Drive emissive intensity from charge, heat and remaining ammo. */
  _updateGlow(dt) {
    const entry = this.current;
    const w = this.weapon;
    if (!entry?.meta?.glow || !w) {
      this.haze.visible = false;
      return;
    }
    const glow = entry.meta.glow;
    const heat = clamp(w.heat, 0, 1.4);
    const charge = clamp(this._chargeLevel ?? 0, 0, 1.6);
    const cellFrac = w.magazine > 0 ? w.ammoInMag / w.magazine : 1;
    const pulse = 0.86 + Math.sin(this.breath * 5.1) * 0.09 + Math.sin(this.breath * 13.7) * 0.045;

    const set = (key, v) => {
      const id = glow[key];
      if (!id) return;
      const m = this.mats.get(id);
      if (m) m.emissiveIntensity = v;
    };
    // Idle levels are deliberately low. An emissive above ~1 clips through the
    // hue toward white under ACES, and a capacitor that already reads white at
    // rest has nowhere to go when the player actually charges a shot.
    set('charge', (0.42 + charge * 2.6) * pulse);
    set('rod', (0.28 + charge * 2.4 + heat * 0.9) * pulse);
    set('emitter', 0.30 + charge * 3.2 + heat * 1.1);
    set('heat', heat * 2.4);
    set('cell', (0.18 + cellFrac * 0.85) * pulse);
    set('tank', (0.62 + charge * 1.8) * pulse);
    set('vent', 0.22 + heat * 2.0 + charge * 0.9);
    set('muzzle', 0.16 + charge * 3.6);
    set('flame', 1.5 * pulse);
    set('flame2', 1.9 * (1.9 - pulse));

    // Heat haze in front of the barrel once the shroud is genuinely hot.
    const src = entry.rig.anchors.heatSource;
    if (src && heat > 0.12) {
      this.haze.visible = true;
      src.getWorldPosition(this._v);
      this.effects.viewFx.worldToLocal(this._v);
      this.haze.position.copy(this._v);
      this.haze.position.y += 0.05;
      this.haze.scale.setScalar(0.19 + heat * 0.10);
      this.hazeMat.uniforms.uAmount.value = clamp((heat - 0.12) * 1.5, 0, 1);
      this.haze.quaternion.set(0, 0, 0, 1);
    } else {
      this.haze.visible = false;
    }
  }

  setCharge(level) { this._chargeLevel = level; }

  /** World-space muzzle position/direction for spawning world-side effects. */
  muzzleWorld(outPos, outDir) {
    const a = this.muzzleAnchor;
    if (!a) return false;
    a.getWorldPosition(outPos);
    a.getWorldDirection(outDir);   // local −Z, which is the bore
    return true;
  }

  get idleTime() { return this._idleTimer; }
  resetIdle() { this._idleTimer = 0; }

  dispose() {
    this.rig.removeFromParent();
    for (const entry of this.cache.values()) {
      entry.rig.root.traverse((o) => o.geometry?.dispose());
    }
    this.cache.clear();
    this.scopeRT.dispose();
    this.hazeMat.dispose();
    this.arms.dispose();
  }
}

const AXES = ['x', 'y', 'z'];
/** Weapons already warned about a missing sight anchor — one line each, not one per frame. */
const _warnedNoSight = new Set();

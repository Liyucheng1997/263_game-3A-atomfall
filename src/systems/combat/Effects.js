import * as THREE from 'three';
import { clamp, lerp, mulberry32 } from '../../core/Noise.js';
import { bevelBox, lathe, machinedCyl, sphere, cone, plane } from './GeoKit.js';

/**
 * Every particle, spark, shell and flash in COMBAT.
 *
 * Hard rules this file exists to enforce:
 *  - **Two lights, total.** One in `viewScene` for the muzzle flash, one in the
 *    world shared between energy bolts, world-space muzzles and explosions.
 *    Both are pooled and neither casts shadows.
 *  - **Nothing allocates per frame.** Pools are sized at construction; scratch
 *    vectors are instance fields.
 *  - **A muzzle flash is never a white sphere.** It is a randomised star, a
 *    jet cone and three petals, re-rolled every 15 ms for three frames, so
 *    consecutive shots never look identical.
 */

const SURFACE_FX = {
  metal:      { color: 0xffd08a, spark: 1.0, dust: 0.15, gravity: -9.0, speed: 5.2, life: 0.45, count: 14, ricochet: true },
  concrete:   { color: 0xbfb6a2, spark: 0.10, dust: 1.0, gravity: -5.5, speed: 3.0, life: 0.75, count: 16, ricochet: false },
  stone:      { color: 0xa9a294, spark: 0.15, dust: 0.9, gravity: -5.5, speed: 3.2, life: 0.7, count: 14, ricochet: false },
  wood:       { color: 0x8a6034, spark: 0.02, dust: 0.5, gravity: -7.5, speed: 3.6, life: 0.6, count: 13, ricochet: false },
  dirt:       { color: 0x7a6448, spark: 0.0, dust: 1.2, gravity: -6.0, speed: 2.6, life: 0.85, count: 18, ricochet: false },
  sand:       { color: 0xbca87a, spark: 0.0, dust: 1.4, gravity: -5.0, speed: 2.4, life: 0.95, count: 20, ricochet: false },
  ash:        { color: 0x6e6a64, spark: 0.0, dust: 1.5, gravity: -3.6, speed: 2.0, life: 1.15, count: 20, ricochet: false },
  asphalt:    { color: 0x5c5a58, spark: 0.25, dust: 0.8, gravity: -6.5, speed: 3.2, life: 0.7, count: 15, ricochet: false },
  rubble:     { color: 0x8e8578, spark: 0.2, dust: 1.0, gravity: -6.5, speed: 3.4, life: 0.7, count: 16, ricochet: false },
  glass:      { color: 0xcfe4e6, spark: 0.5, dust: 0.2, gravity: -9.5, speed: 4.4, life: 0.55, count: 18, ricochet: false },
  flesh:      { color: 0x8e1c14, spark: 0.0, dust: 0.0, gravity: -11.0, speed: 3.4, life: 0.55, count: 22, ricochet: false, wet: true },
  water:      { color: 0x9fc4cc, spark: 0.0, dust: 0.6, gravity: -9.0, speed: 3.0, life: 0.6, count: 18, ricochet: false },
  energy:     { color: 0xff7a4a, spark: 0.9, dust: 0.1, gravity: -1.5, speed: 3.4, life: 0.5, count: 16, ricochet: false },
  plasma:     { color: 0x86ff72, spark: 0.9, dust: 0.1, gravity: -1.0, speed: 3.0, life: 0.65, count: 20, ricochet: false },
};

const DEFAULT_FX = SURFACE_FX.concrete;

export function surfaceFx(id) {
  return SURFACE_FX[id] ?? DEFAULT_FX;
}

// ---------------------------------------------------------------------------

export class CombatEffects {
  constructor(ctx, mats) {
    this.ctx = ctx;
    this.mats = mats;
    this.rand = mulberry32(0x5EED11);
    this.quality = 'high';

    this.world = new THREE.Group();
    this.world.name = 'combat:fx';
    this.world.matrixAutoUpdate = false;
    ctx.scene.add(this.world);

    this.viewFx = new THREE.Group();
    this.viewFx.name = 'combat:viewFx';

    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._m = new THREE.Matrix4();
    this._col = new THREE.Color();

    this._buildMuzzle();
    this._buildLights();
    this._buildParticles();
    this._buildBrass();
    this._buildTracers();
    this._buildProjectiles();
    this._buildSmoke();
    this._buildDecals();
    this._buildExplosions();
    this._buildThrown();
  }

  rnd(a = 0, b = 1) { return a + this.rand() * (b - a); }

  // ------------------------------------------------------------- lights

  _buildLights() {
    // Viewmodel muzzle light. Short range, no shadow, parked at the origin
    // with intensity 0 when idle so it costs nothing.
    this.viewLight = new THREE.PointLight(0xffcf8a, 0, 2.2, 2.0);
    this.viewLight.castShadow = false;
    this.viewLight.visible = false;
    this.viewFx.add(this.viewLight);

    // One shared world light: bolts, world muzzles and explosions take turns.
    this.worldLight = new THREE.PointLight(0xffaa66, 0, 16, 2.0);
    this.worldLight.castShadow = false;
    this.worldLight.visible = false;
    this.world.add(this.worldLight);
    this._worldLightLife = 0;
    this._worldLightOwner = null;
  }

  claimWorldLight(owner, position, color, intensity, distance, life) {
    // Newest claim wins unless an explosion (priority 2) is still burning.
    if (this._worldLightOwner === 'explosion' && owner !== 'explosion' && this._worldLightLife > 0) return false;
    this._worldLightOwner = owner;
    this._worldLightLife = life;
    this._worldLightMax = life;
    this.worldLight.position.copy(position);
    this.worldLight.color.setHex(color);
    this.worldLight.intensity = intensity;
    this.worldLight.distance = distance;
    this.worldLight.visible = true;
    return true;
  }

  // -------------------------------------------------------- muzzle flash

  _buildMuzzle() {
    const tex = this.mats.flashTexture();
    const mk = (opacity) => new THREE.MeshBasicMaterial({
      map: tex, color: 0xffffff, transparent: true, opacity,
      blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false,
      side: THREE.DoubleSide, toneMapped: false,
    });

    const make = () => {
      const g = new THREE.Group();
      g.visible = false;
      const starMat = mk(1);
      const star = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), starMat);
      star.renderOrder = 20;
      // The jet: a cone opening away from the muzzle, brightest at the crown.
      const jetMat = mk(1);
      const jetGeo = new THREE.ConeGeometry(0.35, 1.0, 10, 1, true);
      jetGeo.rotateX(-Math.PI / 2);
      jetGeo.translate(0, 0, -0.5);
      const jet = new THREE.Mesh(jetGeo, jetMat);
      jet.renderOrder = 21;
      const petals = [];
      for (let i = 0; i < 3; i++) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mk(1));
        m.renderOrder = 22;
        petals.push(m);
        g.add(m);
      }
      g.add(star, jet);
      return { group: g, star, jet, petals, mats: [starMat, jetMat, ...petals.map((p) => p.material)], t: 0, life: 0, scale: 1, frame: -1 };
    };

    this.viewMuzzle = make();
    this.viewFx.add(this.viewMuzzle.group);
    this.worldMuzzle = make();
    this.world.add(this.worldMuzzle.group);
  }

  /**
   * @param {THREE.Object3D} anchor muzzle anchor (flash parents to it)
   * @param {{scale?:number, color?:number, light?:number, view?:boolean}} opts
   */
  muzzleFlash(anchor, opts = {}) {
    const fx = opts.view === false ? this.worldMuzzle : this.viewMuzzle;
    const scale = (opts.scale ?? 1) * this.rnd(0.86, 1.18);
    const color = opts.color ?? 0xffd79a;

    if (anchor && fx.group.parent !== anchor) anchor.add(fx.group);
    fx.group.position.set(0, 0, 0);
    fx.group.rotation.set(0, 0, this.rnd(0, Math.PI * 2));
    fx.group.visible = true;
    fx.t = 0;
    fx.life = 0.052;
    fx.scale = scale;
    fx.frame = -1;
    this._col.setHex(color);
    for (const m of fx.mats) { m.color.copy(this._col); m.opacity = 1; }
    this._rollMuzzleFrame(fx, 0);

    if (opts.view === false) {
      if (opts.light) {
        this.claimWorldLight('muzzle', anchor.getWorldPosition(this._v), color, opts.light * 3, 9, 0.06);
      }
    } else if (opts.light) {
      anchor.getWorldPosition(this._v);
      this.viewLight.position.copy(this.viewFx.worldToLocal(this._v));
      this.viewLight.color.setHex(color);
      this.viewLight.intensity = opts.light;
      this.viewLight.visible = true;
      this._viewLightLife = 0.055;
      this._viewLightMax = opts.light;
    }
  }

  /** Three discrete shapes — a real flash is 2-3 frames of film, not a fade. */
  _rollMuzzleFrame(fx, frame) {
    if (fx.frame === frame) return;
    fx.frame = frame;
    const s = fx.scale;
    const growth = frame === 0 ? 0.72 : frame === 1 ? 1.0 : 0.62;

    fx.star.scale.setScalar(s * 0.20 * growth * this.rnd(0.85, 1.2));
    fx.star.rotation.z = this.rnd(0, Math.PI * 2);
    fx.star.position.set(0, 0, -0.012 * s);

    const jl = s * (frame === 0 ? 0.055 : frame === 1 ? 0.095 : 0.045) * this.rnd(0.85, 1.25);
    fx.jet.scale.set(s * 0.28 * growth, s * 0.28 * growth, jl / 1.0 * 1.0);
    fx.jet.rotation.z = this.rnd(0, Math.PI * 2);
    fx.jet.position.set(0, 0, -0.004);
    fx.jet.visible = frame < 2;

    for (let i = 0; i < fx.petals.length; i++) {
      const p = fx.petals[i];
      const a = this.rnd(0, Math.PI * 2);
      const r = s * 0.020 * growth * this.rnd(0.6, 1.5);
      p.position.set(Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.5, -0.020 * s * this.rnd(0.4, 1.4));
      p.rotation.set(this.rnd(-0.5, 0.5), this.rnd(-0.5, 0.5), a);
      p.scale.setScalar(r * this.rnd(0.8, 1.6));
      p.visible = frame < 2 || i === 0;
    }
  }

  _updateMuzzle(fx, dt) {
    if (!fx.group.visible) return;
    fx.t += dt;
    const k = fx.t / fx.life;
    if (k >= 1) { fx.group.visible = false; return; }
    this._rollMuzzleFrame(fx, k < 0.34 ? 0 : k < 0.68 ? 1 : 2);
    const fade = k < 0.5 ? 1 : 1 - (k - 0.5) * 2;
    for (const m of fx.mats) m.opacity = fade;
  }

  // ---------------------------------------------------------- particles

  _buildParticles() {
    const MAX = 320;
    this.pMax = MAX;
    this.pPos = new Float32Array(MAX * 3);
    this.pVel = new Float32Array(MAX * 3);
    this.pCol = new Float32Array(MAX * 3);
    this.pSize = new Float32Array(MAX);
    this.pAlpha = new Float32Array(MAX);
    this.pLife = new Float32Array(MAX);
    this.pMaxLife = new Float32Array(MAX);
    this.pGrav = new Float32Array(MAX);
    this.pDrag = new Float32Array(MAX);
    this.pCursor = 0;

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.pSize, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.pAlpha, 1));
    g.setDrawRange(0, MAX);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    const mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: this.mats.puffTexture() } },
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vCol;
        varying float vA;
        void main() {
          vCol = color; vA = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = max(1.0, aSize * 620.0 / max(0.05, -mv.z));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vCol;
        varying float vA;
        void main() {
          vec4 t = texture2D(uMap, gl_PointCoord);
          if (t.a * vA < 0.004) discard;
          gl_FragColor = vec4(vCol, t.a * vA);
        }`,
    });
    this.particles = new THREE.Points(g, mat);
    this.particles.frustumCulled = false;
    this.particles.renderOrder = 6;
    this.world.add(this.particles);
    this._pGeo = g;
  }

  spawnParticle(x, y, z, vx, vy, vz, r, g, b, size, life, gravity, drag, alpha = 1) {
    const i = this.pCursor;
    this.pCursor = (this.pCursor + 1) % this.pMax;
    const i3 = i * 3;
    this.pPos[i3] = x; this.pPos[i3 + 1] = y; this.pPos[i3 + 2] = z;
    this.pVel[i3] = vx; this.pVel[i3 + 1] = vy; this.pVel[i3 + 2] = vz;
    this.pCol[i3] = r; this.pCol[i3 + 1] = g; this.pCol[i3 + 2] = b;
    this.pSize[i] = size;
    this.pLife[i] = life;
    this.pMaxLife[i] = life;
    this.pAlpha[i] = alpha;
    this.pGrav[i] = gravity;
    this.pDrag[i] = drag;
  }

  _updateParticles(dt) {
    let live = 0;
    for (let i = 0; i < this.pMax; i++) {
      if (this.pLife[i] <= 0) { this.pAlpha[i] = 0; continue; }
      live++;
      this.pLife[i] -= dt;
      const i3 = i * 3;
      const d = Math.pow(this.pDrag[i], dt);
      this.pVel[i3] *= d;
      this.pVel[i3 + 1] = this.pVel[i3 + 1] * d + this.pGrav[i] * dt;
      this.pVel[i3 + 2] *= d;
      this.pPos[i3] += this.pVel[i3] * dt;
      this.pPos[i3 + 1] += this.pVel[i3 + 1] * dt;
      this.pPos[i3 + 2] += this.pVel[i3 + 2] * dt;
      const k = clamp(this.pLife[i] / this.pMaxLife[i], 0, 1);
      this.pAlpha[i] = k < 0.25 ? k * 4 : 1;
      this.pAlpha[i] *= k * 0.65 + 0.35;
    }
    if (live > 0 || this._pDirty) {
      this._pGeo.attributes.position.needsUpdate = true;
      this._pGeo.attributes.aAlpha.needsUpdate = true;
      this._pGeo.attributes.color.needsUpdate = true;
      this._pGeo.attributes.aSize.needsUpdate = true;
      this._pDirty = live > 0;
    }
  }

  /**
   * Surface-specific impact burst. Metal sparks and rings, concrete coughs
   * dust and a chip, wood throws splinters, flesh sprays.
   */
  impact(point, normal, surface = 'concrete', caliber = 0.6) {
    const fx = surfaceFx(surface);
    const budget = this.quality === 'low' ? 0.5 : this.quality === 'medium' ? 0.75 : 1;
    const n = Math.round(fx.count * caliber * budget);
    this._col.setHex(fx.color);

    for (let i = 0; i < n; i++) {
      // hemisphere around the surface normal, biased along it
      const a = this.rnd(0, Math.PI * 2);
      const c = this.rnd(0.15, 1);
      const s = Math.sqrt(1 - c * c);
      this._v.set(Math.cos(a) * s, Math.sin(a) * s, c);
      // build a basis around the normal
      this._v2.set(Math.abs(normal.y) > 0.9 ? 1 : 0, Math.abs(normal.y) > 0.9 ? 0 : 1, 0);
      this._v3.crossVectors(normal, this._v2).normalize();
      this._v2.crossVectors(this._v3, normal).normalize();
      const vx = this._v3.x * this._v.x + this._v2.x * this._v.y + normal.x * this._v.z;
      const vy = this._v3.y * this._v.x + this._v2.y * this._v.y + normal.y * this._v.z;
      const vz = this._v3.z * this._v.x + this._v2.z * this._v.y + normal.z * this._v.z;

      const isSpark = this.rand() < fx.spark;
      const sp = fx.speed * this.rnd(0.35, 1.5) * (isSpark ? 1.6 : 1);
      const col = isSpark ? 1.0 : this.rnd(0.75, 1.05);
      this.spawnParticle(
        point.x + normal.x * 0.02, point.y + normal.y * 0.02, point.z + normal.z * 0.02,
        vx * sp, vy * sp + (fx.wet ? 0.6 : 0), vz * sp,
        isSpark ? 1.0 : this._col.r * col,
        isSpark ? 0.82 : this._col.g * col,
        isSpark ? 0.42 : this._col.b * col,
        isSpark ? this.rnd(0.006, 0.014) : this.rnd(0.03, 0.10) * (1 + fx.dust),
        fx.life * this.rnd(0.6, 1.4),
        isSpark ? fx.gravity * 1.6 : fx.gravity * 0.5,
        isSpark ? 0.02 : 0.25,
      );
    }

    // a slow, fat dust bloom that lingers after the spray has gone
    if (fx.dust > 0.3) {
      for (let i = 0; i < 3; i++) {
        this.spawnParticle(
          point.x + normal.x * 0.05, point.y + normal.y * 0.05, point.z + normal.z * 0.05,
          normal.x * this.rnd(0.2, 0.8), normal.y * this.rnd(0.2, 0.8) + 0.35, normal.z * this.rnd(0.2, 0.8),
          this._col.r * 1.1, this._col.g * 1.1, this._col.b * 1.1,
          this.rnd(0.13, 0.26), fx.life * 2.4, 0.35, 0.12, 0.5,
        );
      }
    }

    this.spawnDecal(point, normal, surface);
    this._pDirty = true;
  }

  // -------------------------------------------------------------- brass

  _buildBrass() {
    const N = 22;
    this.brass = [];
    const geo = lathe([
      [0.0001, -0.5], [0.44, -0.5], [0.5, -0.42], [0.46, -0.34], [0.44, 0.34], [0.40, 0.46], [0.0001, 0.5],
    ], 10);
    const mat = this.mats.get('brass');
    for (let i = 0; i < N; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.castShadow = false;
      m.frustumCulled = true;
      this.world.add(m);
      this.brass.push({
        mesh: m, vel: new THREE.Vector3(), spin: new THREE.Vector3(),
        life: 0, bounces: 0, caliber: 1,
      });
    }
    this._brassGeo = geo;
    this.brassCursor = 0;
  }

  ejectBrass(position, direction, ammoDef, speedScale = 1) {
    const spec = ammoDef?.brass;
    if (!spec) return;
    const b = this.brass[this.brassCursor];
    this.brassCursor = (this.brassCursor + 1) % this.brass.length;
    b.mesh.visible = true;
    b.mesh.position.copy(position);
    b.mesh.scale.set(spec.radius * 2, spec.length, spec.radius * 2);
    b.mesh.material = this.mats.get(spec.material ?? 'brass');
    b.mesh.rotation.set(this.rnd(0, 6.28), this.rnd(0, 6.28), this.rnd(0, 6.28));
    b.vel.copy(direction).multiplyScalar(this.rnd(2.0, 3.4) * speedScale);
    b.vel.y += this.rnd(0.6, 1.8);
    b.spin.set(this.rnd(-24, 24), this.rnd(-24, 24), this.rnd(-24, 24));
    b.life = 6.5;
    b.bounces = 0;
    b.caliber = ammoDef.caliber ?? 0.6;
  }

  _updateBrass(dt) {
    const coll = this.ctx.collision;
    for (const b of this.brass) {
      if (b.life <= 0) continue;
      b.life -= dt;
      if (b.life <= 0) { b.mesh.visible = false; continue; }
      b.vel.y -= 19.6 * dt;
      b.vel.multiplyScalar(Math.pow(0.55, dt));
      b.mesh.position.addScaledVector(b.vel, dt);
      b.mesh.rotation.x += b.spin.x * dt;
      b.mesh.rotation.y += b.spin.y * dt;
      b.mesh.rotation.z += b.spin.z * dt;

      const ground = coll.heightAt(b.mesh.position.x, b.mesh.position.z);
      if (b.mesh.position.y <= ground + 0.008) {
        b.mesh.position.y = ground + 0.008;
        if (b.vel.y < -0.4 && b.bounces < 3) {
          b.vel.y = -b.vel.y * 0.34;
          b.vel.x *= 0.55; b.vel.z *= 0.55;
          b.spin.multiplyScalar(0.45);
          b.bounces++;
          this.ctx.bus.emit('combat:brass', {
            position: b.mesh.position, caliber: b.caliber, bounce: b.bounces,
          });
        } else {
          b.vel.set(0, 0, 0);
          b.spin.set(0, 0, 0);
          if (b.life > 1.6) b.life = 1.6;
        }
      }
      if (b.life < 0.7) b.mesh.scale.multiplyScalar(Math.pow(0.02, dt));
    }
  }

  // ------------------------------------------------------------ tracers

  _buildTracers() {
    const N = 18;
    this.tracers = [];
    const geo = new THREE.CylinderGeometry(0.011, 0.004, 1, 6, 1, true);
    geo.rotateX(Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffb060, transparent: true, opacity: 0.9,
      blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
    });
    for (let i = 0; i < N; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.frustumCulled = false;
      this.world.add(m);
      this.tracers.push({ mesh: m, from: new THREE.Vector3(), dir: new THREE.Vector3(), dist: 0, travelled: 0, speed: 400, life: 0 });
    }
    this._tracerGeo = geo;
    this._tracerMat = mat;
    this.tracerCursor = 0;
  }

  tracer(from, dir, distance, color = 0xffb060, speed = 420) {
    const t = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    t.from.copy(from);
    t.dir.copy(dir).normalize();
    t.dist = distance;
    t.travelled = 0;
    t.speed = speed;
    t.life = distance / speed + 0.05;
    t.mesh.visible = true;
    t.mesh.material.color.setHex(color);
  }

  _updateTracers(dt) {
    for (const t of this.tracers) {
      if (t.life <= 0) continue;
      t.life -= dt;
      t.travelled += t.speed * dt;
      if (t.life <= 0 || t.travelled > t.dist + 1) { t.mesh.visible = false; t.life = 0; continue; }
      const len = Math.min(2.6, t.travelled);
      const head = Math.min(t.travelled, t.dist);
      this._v.copy(t.from).addScaledVector(t.dir, head - len * 0.5);
      t.mesh.position.copy(this._v);
      this._q.setFromUnitVectors(FORWARD, t.dir);
      t.mesh.quaternion.copy(this._q);
      t.mesh.scale.set(1, 1, len);
    }
  }

  // -------------------------------------------------------- projectiles

  _buildProjectiles() {
    const N = 14;
    this.projectiles = [];
    const core = lathe([
      [0.0001, -0.5], [0.55, -0.34], [0.7, 0], [0.55, 0.34], [0.0001, 0.5],
    ], 10);
    for (let i = 0; i < N; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xff5a3c, transparent: true, opacity: 0.95,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const m = new THREE.Mesh(core, mat);
      m.visible = false;
      m.frustumCulled = false;
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        map: this.mats.flashTexture(), color: 0xff9a6a, transparent: true, opacity: 0.7,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      }));
      halo.frustumCulled = false;
      m.add(halo);
      this.world.add(m);
      this.projectiles.push({
        mesh: m, halo, mat, vel: new THREE.Vector3(), life: 0, spec: null,
        onHit: null, travelled: 0, maxDist: 200, gravity: 0, shooter: null,
      });
    }
    this._projGeo = core;
    this.projCursor = 0;
  }

  /**
   * Visible energy bolt with travel time. The world light rides the newest
   * live bolt, which is why a plasma shot lights the corridor as it crosses it.
   */
  fireProjectile(origin, dir, spec, onHit, maxDist = 200) {
    const p = this.projectiles[this.projCursor];
    this.projCursor = (this.projCursor + 1) % this.projectiles.length;
    p.mesh.position.copy(origin);
    p.vel.copy(dir).normalize().multiplyScalar(spec.speed ?? 120);
    p.life = Math.min(4, maxDist / (spec.speed ?? 120) + 0.1);
    p.spec = spec;
    p.onHit = onHit;
    p.travelled = 0;
    p.maxDist = maxDist;
    p.gravity = spec.arc ? -spec.arc : 0;
    p.mesh.visible = true;
    p.mat.color.setHex(spec.color ?? 0xff5a3c);
    p.halo.material.color.setHex(spec.glow ?? spec.color ?? 0xff9a6a);
    const r = spec.radius ?? 0.03;
    p.mesh.scale.set(r * 2, spec.length ?? 0.4, r * 2);
    p.halo.scale.setScalar(r * 9);
    this._v3.copy(p.vel).normalize();
    this._q.setFromUnitVectors(UP, this._v3);
    p.mesh.quaternion.copy(this._q);
    return p;
  }

  _updateProjectiles(dt) {
    const coll = this.ctx.collision;
    for (const p of this.projectiles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      this._v.copy(p.vel).multiplyScalar(dt);
      const dist = this._v.length();
      if (dist > 1e-5) {
        this._v2.copy(this._v).divideScalar(dist);
        const hit = coll.raycast(p.mesh.position, this._v2, dist + 0.05, p.filter ?? null);
        if (hit) {
          p.mesh.visible = false;
          p.life = 0;
          p.onHit?.(hit, p);
          continue;
        }
      }
      p.mesh.position.add(this._v);
      if (p.gravity) p.vel.y += p.gravity * dt;
      p.travelled += dist;
      if (p.travelled > p.maxDist || p.life <= 0) { p.mesh.visible = false; p.life = 0; continue; }

      this._v3.copy(p.vel).normalize();
      this._q.setFromUnitVectors(UP, this._v3);
      p.mesh.quaternion.copy(this._q);
      // Halo billboards to the camera: world = mesh * local, so local = mesh⁻¹ * cam.
      this._q.invert().multiply(this.ctx.camera.quaternion);
      p.halo.quaternion.copy(this._q);

      if (p.spec?.light) {
        this.claimWorldLight('bolt', p.mesh.position, p.spec.glow ?? p.spec.color, p.spec.light, 11, 0.08);
      }
    }
  }

  // -------------------------------------------------------------- smoke

  _buildSmoke() {
    const N = 26;
    this.smoke = [];
    const geo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < N; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.mats.puffTexture(), color: 0x9a968c, transparent: true, opacity: 0,
        depthWrite: false, toneMapped: true,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.frustumCulled = false;
      m.renderOrder = 8;
      this.viewFx.add(m);
      this.smoke.push({ mesh: m, mat, life: 0, maxLife: 1, vel: new THREE.Vector3(), spin: 0, roll: 0, size0: 0.02, size1: 0.14 });
    }
    this._smokeGeo = geo;
    this.smokeCursor = 0;
  }

  /** Barrel smoke, spawned in view space at the muzzle and left to drift. */
  smokePuff(localPos, amount = 1) {
    const n = Math.max(1, Math.round(amount * (this.quality === 'low' ? 1 : 2)));
    for (let i = 0; i < n; i++) {
      const s = this.smoke[this.smokeCursor];
      this.smokeCursor = (this.smokeCursor + 1) % this.smoke.length;
      s.mesh.visible = true;
      s.mesh.position.copy(localPos);
      s.mesh.position.x += this.rnd(-0.008, 0.008);
      s.mesh.position.y += this.rnd(-0.006, 0.006);
      s.vel.set(this.rnd(-0.02, 0.02), this.rnd(0.05, 0.13), this.rnd(-0.05, -0.01));
      s.life = s.maxLife = this.rnd(0.9, 1.7) * (0.6 + amount * 0.5);
      s.spin = this.rnd(-1.2, 1.2);
      s.size0 = this.rnd(0.012, 0.026);
      s.size1 = this.rnd(0.10, 0.20) * (0.7 + amount * 0.6);
      s.roll = this.rnd(0, 6.28);
      s.mesh.rotation.set(0, 0, s.roll);
      s.mat.opacity = 0;
    }
  }

  _updateSmoke(dt) {
    for (const s of this.smoke) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) { s.mesh.visible = false; continue; }
      s.mesh.position.addScaledVector(s.vel, dt);
      s.vel.multiplyScalar(Math.pow(0.35, dt));
      // Smoke lives in rig space (which tracks the view camera), so an identity
      // orientation plus a roll is already a camera-facing billboard.
      s.roll += s.spin * dt;
      s.mesh.rotation.set(0, 0, s.roll);
      const k = 1 - s.life / s.maxLife;
      s.mesh.scale.setScalar(lerp(s.size0, s.size1, Math.sqrt(k)));
      s.mat.opacity = (k < 0.12 ? k / 0.12 : 1) * (1 - k) * 0.5;
    }
  }

  // ------------------------------------------------------------- decals

  _buildDecals() {
    // Only used when ART hasn't published a decal service. Small, cheap, and
    // it keeps bullet holes on the wall in a degraded build.
    this.decalsEnabled = !this.ctx.get('art')?.decal;
    const N = 40;
    this.decals = [];
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      map: this.mats.puffTexture(), color: 0x14100c, transparent: true, opacity: 0.75,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, toneMapped: true,
    });
    for (let i = 0; i < N; i++) {
      const m = new THREE.Mesh(geo, mat.clone());
      m.visible = false;
      m.frustumCulled = true;
      this.world.add(m);
      this.decals.push({ mesh: m, life: 0 });
    }
    this._decalGeo = geo;
    this.decalCursor = 0;
  }

  spawnDecal(point, normal, surface) {
    if (!this.decalsEnabled) return;
    const d = this.decals[this.decalCursor];
    this.decalCursor = (this.decalCursor + 1) % this.decals.length;
    d.mesh.visible = true;
    d.mesh.position.copy(point).addScaledVector(normal, 0.012);
    this._q.setFromUnitVectors(FORWARD, normal);
    d.mesh.quaternion.copy(this._q);
    d.mesh.rotateZ(this.rnd(0, 6.28));
    d.mesh.scale.setScalar(this.rnd(0.05, 0.10));
    const wet = surface === 'flesh';
    d.mesh.material.color.setHex(wet ? 0x4a0d08 : 0x141210);
    d.mesh.material.opacity = wet ? 0.6 : 0.72;
    d.life = wet ? 14 : 42;
  }

  _updateDecals(dt) {
    for (const d of this.decals) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) { d.mesh.visible = false; continue; }
      if (d.life < 2) d.mesh.material.opacity = d.life * 0.36;
    }
  }

  // --------------------------------------------------------- explosions

  _buildExplosions() {
    const N = 4;
    this.explosions = [];
    const geo = sphere(1, 14, 10);
    for (let i = 0; i < N; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffb060, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
      });
      const m = new THREE.Mesh(geo, mat);
      m.visible = false;
      m.frustumCulled = false;
      this.world.add(m);
      this.explosions.push({ mesh: m, mat, life: 0, maxLife: 0.5, radius: 3 });
    }
    this._exGeo = geo;
    this.exCursor = 0;
  }

  explosion(position, radius, { color = 0xffa050, fire = false } = {}) {
    const e = this.explosions[this.exCursor];
    this.exCursor = (this.exCursor + 1) % this.explosions.length;
    e.mesh.visible = true;
    e.mesh.position.copy(position);
    e.life = e.maxLife = 0.55;
    e.radius = radius;
    e.mat.color.setHex(color);
    this.claimWorldLight('explosion', position, color, 14, radius * 5, 0.5);

    const budget = this.quality === 'low' ? 10 : 26;
    this._col.setHex(color);
    for (let i = 0; i < budget; i++) {
      const a = this.rnd(0, Math.PI * 2);
      const el = this.rnd(-0.35, 1);
      const sp = this.rnd(3, 13) * (radius / 5);
      this.spawnParticle(
        position.x, position.y + 0.2, position.z,
        Math.cos(a) * sp * (1 - Math.abs(el)), el * sp, Math.sin(a) * sp * (1 - Math.abs(el)),
        this._col.r, this._col.g * this.rnd(0.6, 1), this._col.b * this.rnd(0.3, 0.9),
        this.rnd(0.15, 0.45), this.rnd(0.6, 1.5), fire ? 1.2 : -3.5, 0.3,
      );
    }
    for (let i = 0; i < 8; i++) {
      const a = this.rnd(0, Math.PI * 2);
      this.spawnParticle(
        position.x + Math.cos(a) * radius * 0.3, position.y + 0.3, position.z + Math.sin(a) * radius * 0.3,
        Math.cos(a) * 1.6, this.rnd(0.8, 2.4), Math.sin(a) * 1.6,
        0.22, 0.20, 0.18, this.rnd(0.5, 1.1), this.rnd(1.6, 3.0), 0.5, 0.35, 0.55,
      );
    }
    this._pDirty = true;
  }

  _updateExplosions(dt) {
    for (const e of this.explosions) {
      if (e.life <= 0) continue;
      e.life -= dt;
      if (e.life <= 0) { e.mesh.visible = false; continue; }
      const k = 1 - e.life / e.maxLife;
      e.mesh.scale.setScalar(e.radius * (0.25 + Math.sqrt(k) * 0.95));
      e.mat.opacity = (1 - k) * (1 - k) * 0.85;
    }
  }

  // ------------------------------------------------------------- thrown

  _buildThrown() {
    const N = 6;
    this.thrown = [];
    for (let i = 0; i < N; i++) {
      const holder = new THREE.Group();
      holder.visible = false;
      this.world.add(holder);
      this.thrown.push({
        holder, model: null, vel: new THREE.Vector3(), spin: new THREE.Vector3(),
        life: 0, fuse: 0, def: null, onDetonate: null, grounded: false,
      });
    }
    this.thrownCursor = 0;
  }

  /** @param {THREE.Object3D} model a world model to fly (reparented). */
  throwObject(model, position, velocity, { fuse = 3, def = null, onDetonate = null, fragile = false } = {}) {
    const t = this.thrown[this.thrownCursor];
    this.thrownCursor = (this.thrownCursor + 1) % this.thrown.length;
    if (t.model) t.holder.remove(t.model);
    t.holder.add(model);
    t.model = model;
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    t.holder.visible = true;
    t.holder.position.copy(position);
    t.vel.copy(velocity);
    t.spin.set(this.rnd(-9, 9), this.rnd(-6, 6), this.rnd(-9, 9));
    t.life = Math.max(fuse, 0.05) + 0.001;
    t.fuse = fuse;
    t.def = def;
    t.onDetonate = onDetonate;
    t.fragile = fragile;
    t.grounded = false;
    return t;
  }

  _updateThrown(dt) {
    const coll = this.ctx.collision;
    for (const t of this.thrown) {
      if (t.life <= 0) continue;
      t.life -= dt;
      if (!t.grounded) {
        t.vel.y -= 19.6 * dt;
        this._v.copy(t.vel).multiplyScalar(dt);
        const d = this._v.length();
        if (d > 1e-5) {
          this._v2.copy(this._v).divideScalar(d);
          const hit = coll.raycast(t.holder.position, this._v2, d + 0.06);
          if (hit) {
            if (t.fragile) { this._detonate(t); continue; }
            t.holder.position.copy(hit.point).addScaledVector(hit.face?.normal ?? UP, 0.04);
            t.vel.reflect(hit.face?.normal ?? UP).multiplyScalar(0.35);
            t.spin.multiplyScalar(0.5);
          } else {
            t.holder.position.add(this._v);
          }
        }
        const ground = coll.heightAt(t.holder.position.x, t.holder.position.z);
        if (t.holder.position.y <= ground + 0.04) {
          if (t.fragile) { this._detonate(t); continue; }
          t.holder.position.y = ground + 0.04;
          if (t.vel.y < -0.5) {
            t.vel.y = -t.vel.y * 0.3;
            t.vel.x *= 0.6; t.vel.z *= 0.6;
            t.spin.multiplyScalar(0.5);
          } else {
            t.vel.set(0, 0, 0);
            t.spin.set(0, 0, 0);
            t.grounded = true;
          }
        }
        t.holder.rotation.x += t.spin.x * dt;
        t.holder.rotation.y += t.spin.y * dt;
        t.holder.rotation.z += t.spin.z * dt;
      }
      if (t.life <= 0) this._detonate(t);
    }
  }

  _detonate(t) {
    t.life = 0;
    t.holder.visible = false;
    t.onDetonate?.(t.holder.position, t.def);
  }

  // -------------------------------------------------------------- update

  update(dt) {
    this._updateMuzzle(this.viewMuzzle, dt);
    this._updateMuzzle(this.worldMuzzle, dt);
    this._updateParticles(dt);
    this._updateBrass(dt);
    this._updateTracers(dt);
    this._updateProjectiles(dt);
    this._updateSmoke(dt);
    this._updateDecals(dt);
    this._updateExplosions(dt);
    this._updateThrown(dt);

    if (this.viewLight.visible) {
      this._viewLightLife -= dt;
      if (this._viewLightLife <= 0) {
        this.viewLight.visible = false;
        this.viewLight.intensity = 0;
      } else {
        this.viewLight.intensity = this._viewLightMax * (this._viewLightLife / 0.055);
      }
    }
    if (this.worldLight.visible) {
      this._worldLightLife -= dt;
      if (this._worldLightLife <= 0) {
        this.worldLight.visible = false;
        this.worldLight.intensity = 0;
        this._worldLightOwner = null;
      } else if (this._worldLightOwner === 'explosion') {
        this.worldLight.intensity = 14 * (this._worldLightLife / this._worldLightMax);
      }
    }
  }

  setQuality(level) {
    this.quality = level;
  }

  dispose() {
    this.world.removeFromParent();
    this.viewFx.removeFromParent();
    for (const g of [this._pGeo, this._brassGeo, this._tracerGeo, this._projGeo, this._smokeGeo, this._decalGeo, this._exGeo]) {
      g?.dispose();
    }
    this.particles.material.dispose();
    this._tracerMat.dispose();
  }
}

const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const IDENTITY_Q = new THREE.Quaternion();

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { makeSkyUniforms } from './shaders/SkyCommon.js';
import { Sky } from './Sky.js';
import { AtmospherePass } from './passes/AtmospherePass.js';
import { GodRayPass } from './passes/GodRayPass.js';
import { GradePass } from './GradePass.js';
import { ScreenFxPass } from './passes/ScreenFxPass.js';
import { Particulates } from './Particulates.js';
import { GRADE_IDS } from './grades.js';
import {
  WEATHER, WEATHER_IDS, newWeatherState, lerpWeather, copyWeather,
} from './weather.js';
import {
  sunDirectionAt, sampleTimeOfDay, makeTimeOfDayState, gradeForHour,
} from './TimeOfDay.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Sky IBL probe. 64² is plenty — a prefiltered environment is low-frequency by
 * construction and the sun disc is handled by the directional light, not by
 * the probe. Small enough that re-baking it when the sun moves is free.
 */
const ENV_SIZE = 64;
const ENV_INTENSITY = 0.55;

const QUALITY = {
  high: { renderScale: 1.00, ao: true, aoSamples: 12, godrays: true, rays: 40, bloomScale: 1.00, smaa: true },
  medium: { renderScale: 0.90, ao: true, aoSamples: 8, godrays: true, rays: 24, bloomScale: 0.70, smaa: true },
  low: { renderScale: 0.72, ao: false, aoSamples: 6, godrays: false, rays: 16, bloomScale: 0.50, smaa: true },
};

/**
 * ATOMFALL rendering.
 *
 * Owns the composer, the sky, the atmosphere, the weather, the colour grade and
 * every screen effect. Publishes the `render` service.
 *
 * Chain (see `README.md` for the full table):
 *   AtmospherePass  scene render + depth + SSAO + aerial perspective
 *   GodRayPass      depth-masked volumetric shafts
 *   UnrealBloomPass high-threshold bloom
 *   GradePass       filmic grade, cross-faded presets
 *   ScreenFxPass    lens + sensor + player-state effects
 *   SMAAPass        edge antialiasing
 *   OutputPass      ACES + sRGB (the renderer's tone mapping, applied once)
 *
 * RENDER claims the viewmodel draw (`engine.viewmodelHandled = true`) and calls
 * `engine.drawViewmodel()` from inside `AtmospherePass`, so the first-person
 * weapon lands in the same colour+depth target as the world and goes through
 * the whole chain. Nothing here touches `renderer.autoClear` outside a pass.
 */
export class RenderPipeline {
  constructor() {
    this.name = 'render';
    this.label = 'SPINNING UP OPTICS';
    this.order = 8;

    this.hours = 16.5;
    this.dayLengthMinutes = 0;      // 0 = frozen clock
    this.weatherId = 'clear';
    this.weatherIntensity = 1;

    this.sunDirection = new THREE.Vector3(0, 0.34, -0.94);
    /** Where the key light actually comes from — the moon takes over at night. */
    this.lightDirection = new THREE.Vector3(0, 0.34, -0.94);
    this.sunDistance = 220;

    this._tod = makeTimeOfDayState();
    this._w = newWeatherState();        // live blended weather
    this._wFrom = newWeatherState();
    this._wTo = newWeatherState();
    this._wT = 1;
    this._wDur = 0;

    // transient screen state
    this._damage = 0;
    this._desatHit = 0;
    this._flash = 0;
    this._flashColor = new THREE.Color(1, 1, 1);
    this._rads = 0;
    this._lowHp = 0;
    this._hbPhase = 0;
    this._lensPull = 0;
    this._lensPullTarget = 0;
    this._aberrationBoost = 0;
    this._dead = false;
    this._vats = false;
    this._manualGrade = null;
    this._lightningTimer = 4;
    this._lightning = 0;
    this._lightningT = -1;
    this._lightningTint = new THREE.Color(0.72, 1.0, 0.62);

    this._ownsSun = false;
    this._envSunDir = new THREE.Vector3(0, 1, 0);
    this._envDirty = true;
    this._envAt = -1e9;
    this._passes = [];

    // preallocated scratch
    this._v3 = new THREE.Vector3();
    this._v3b = new THREE.Vector3();
    this._col = new THREE.Color();
    this._offs = [];
  }

  // ============================================================ lifecycle ===

  async init(ctx) {
    this.ctx = ctx;
    const renderer = ctx.renderer;
    const w = Math.max(1, ctx.container.clientWidth);
    const h = Math.max(1, ctx.container.clientHeight);

    // --- sky --------------------------------------------------------------
    this.skyUniforms = makeSkyUniforms();
    this.sky = new Sky(this.skyUniforms);
    ctx.scene.add(this.sky.mesh);
    this._envScene = new THREE.Scene();

    // RENDER owns atmospherics. A `FogExp2` on the scene would double up with
    // the aerial-perspective term and produce exactly the fog wall the art
    // direction forbids, so the scene fog stays null.
    ctx.scene.fog = null;
    ctx.scene.background = null;

    // --- lights -----------------------------------------------------------
    this.hemi = new THREE.HemisphereLight(0x8fa2be, 0x3b3228, 1.0);
    this.hemi.name = 'atomfall.hemi';
    ctx.scene.add(this.hemi);
    this._adoptSun(ctx);

    // --- particulate ------------------------------------------------------
    this.particulates = new Particulates();
    this.particulates.addTo(ctx.scene);

    // --- composer ---------------------------------------------------------
    const rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    rt.texture.name = 'atomfall.composer';
    this.composer = new EffectComposer(renderer, rt);
    this.composer.renderToScreen = true;

    this.atmosphere = new AtmospherePass(ctx.scene, ctx.camera, this.skyUniforms);
    // Claim the viewmodel draw (CONTRACTS §3, contested-state table). The
    // engine otherwise blits `viewScene` onto the finished frame *after* the
    // composer, so the weapon would carry the renderer's tone map but none of
    // the grade, bloom, aerial perspective or screen effects — most visibly a
    // fully-saturated gun sitting in a monochrome V.A.T.S. frame, or a clean
    // gun in a warped, green, grain-heavy rad storm.
    if (typeof ctx.drawViewmodel === 'function') {
      ctx.viewmodelHandled = true;
      this.atmosphere.onSceneRendered = () => ctx.drawViewmodel();
    }
    this.godrays = new GodRayPass(this.atmosphere.depthTexture);
    // Threshold sits well above the brightest sky so only the sun, muzzle
    // flashes, fires and phosphor glow — genuinely bright things — bloom.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.30, 0.40, 2.6);
    this._bloomBase = 0.30;
    this.grade = new GradePass();
    this.screenFx = new ScreenFxPass();
    this.smaa = new SMAAPass();
    this.output = new OutputPass();

    // Let bloom run below the composer resolution without the composer's
    // resize stomping on it every frame.
    this._bloomScale = 1.0;
    const bloomSetSize = this.bloom.setSize.bind(this.bloom);
    this.bloom.setSize = (bw, bh) => bloomSetSize(
      Math.max(4, Math.round(bw * this._bloomScale)),
      Math.max(4, Math.round(bh * this._bloomScale))
    );

    this._passes = [
      { pass: this.atmosphere, order: 10 },
      { pass: this.godrays, order: 20 },
      { pass: this.bloom, order: 30 },
      { pass: this.grade, order: 40 },
      { pass: this.screenFx, order: 50 },
      { pass: this.smaa, order: 80 },
      { pass: this.output, order: 90 },
    ];
    this._rebuildChain();

    this.renderScale = 1.0;
    this._applyQuality(ctx.quality ?? 'high');
    this.composer.setSize(w, h);

    ctx.composer = this.composer;

    // --- wiring -----------------------------------------------------------
    this._bindBus(ctx);
    this._checkForeignAmbient(ctx);
    this.setTimeOfDay(this.hours, true);
    this.setWeather('clear', 1, 0);
    this._applyWeather();
    this._applySun(ctx);
    this.grade.update(1);
    this._installDebugHook();

    ctx.provide('render', this.service);
  }

  _rebuildChain() {
    this._passes.sort((a, b) => a.order - b.order);
    this.composer.passes.length = 0;
    for (const e of this._passes) this.composer.addPass(e.pass);
  }

  /**
   * CONTRACTS §3: there is exactly one ambient in the project and RENDER owns
   * it. This used to *sum* foreign ambients and subtract them from its own to
   * stay within budget — which silently mis-graded the whole scene whenever
   * another module retuned its light, and whose failure mode ("everything
   * looks a bit flat") is precisely the kind nobody notices. WORLD's second
   * hemisphere light is gone, so the compensation is gone with it and a
   * regression is now loud instead of silent.
   *
   * Warns once per offending light, not once per check — this runs on boot and
   * on every `service:ready`.
   */
  _checkForeignAmbient(ctx) {
    ctx.scene.traverse((o) => {
      if (o === this.hemi || !(o.isHemisphereLight || o.isAmbientLight)) return;
      if (o.userData.__atomfallAmbientWarned) return;
      o.userData.__atomfallAmbientWarned = true;
      console.warn(
        `[render] a second ambient light is in the scene ("${o.name || o.type}", ` +
        `intensity ${o.intensity}). CONTRACTS §3 gives ambient/hemisphere to RENDER: ` +
        'two stacked ambients flatten every shadow in the project. Remove it.'
      );
    });
  }

  _adoptSun(ctx) {
    const worldSun = ctx.get('world')?.sun;
    if (worldSun && worldSun.isDirectionalLight) {
      if (this._ownsSun && this.sun && this.sun !== worldSun) {
        this.sun.shadow?.dispose?.();
        this.sun.parent?.remove(this.sun);
        this._sunTarget?.parent?.remove(this._sunTarget);
      }
      this.sun = worldSun;
      this._sunTarget = worldSun.target;
      this._ownsSun = false;
      return;
    }
    if (this.sun) return;

    // Nothing has published a world yet — stand up our own key light and hand
    // it over the moment WORLD arrives.
    const sun = new THREE.DirectionalLight(0xffd9a8, 3.2);
    sun.name = 'atomfall.sun';
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 520;
    const d = 80;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.028;
    sun.shadow.camera.updateProjectionMatrix();
    this._sunTarget = new THREE.Object3D();
    this._sunTarget.name = 'atomfall.sunTarget';
    sun.target = this._sunTarget;
    ctx.scene.add(sun, this._sunTarget);
    this.sun = sun;
    this._ownsSun = true;
  }

  _bindBus(ctx) {
    const bus = ctx.bus;
    const off = this._offs;

    off.push(bus.on('service:ready', ({ name }) => {
      if (name === 'world') {
        this._adoptSun(ctx);
        ctx.scene.fog = null;
        ctx.scene.background = null;
        this._envDirty = true;
      }
      this._checkForeignAmbient(ctx);
    }));

    off.push(bus.on('player:damaged', ({ amount = 10 }) => {
      this._damage = Math.min(1, this._damage + amount / 38);
      this._desatHit = Math.min(0.75, this._desatHit + amount / 90);
      this.shake(Math.min(0.32, amount / 160));
    }));

    off.push(bus.on('player:rads', ({ rads = 0 }) => {
      const max = ctx.state?.player?.maxRads ?? 1000;
      this._rads = clamp01(rads / Math.max(1, max));
    }));

    off.push(bus.on('player:died', () => { this._dead = true; }));
    off.push(bus.on('game:started', () => { this._dead = false; }));

    off.push(bus.on('combat:explosion', ({ position, radius = 6 } = {}) => {
      let s = 1;
      if (position) {
        const d = ctx.camera.position.distanceTo(position);
        s = clamp01(1 - d / Math.max(4, radius * 4));
      }
      if (s <= 0.01) return;
      this.flash(0xfff0dc, 0.55 * s);
      this._aberrationBoost = Math.min(1.4, this._aberrationBoost + 1.1 * s);
      this.shake(0.55 * s);
    }));

    off.push(bus.on('vats:enter', () => this.setVatsGrade(true, 0.22)));
    off.push(bus.on('vats:exit', () => this.setVatsGrade(false, 0.40)));

    off.push(bus.on('world:weather', (p) => {
      if (!p || p.__render) return;
      this.setWeather(p.id, p.intensity ?? 1);
    }));

    off.push(bus.on('engine:quality', ({ level }) => this._applyQuality(level)));
  }

  // =============================================================== public ===

  /**
   * @param {number} hours 0..24
   * @param {boolean} [immediate] skip the grade cross-fade
   */
  setTimeOfDay(hours, immediate = false) {
    this.hours = ((hours % 24) + 24) % 24;
    sunDirectionAt(this.hours, this.sunDirection);
    sampleTimeOfDay(this.sunDirection.y, this._tod);
    this._envDirty = true;
    this.ctx?.bus.emit('world:timeOfDay', { hours: this.hours });

    this._todGrade = gradeForHour(this.hours);
    if (immediate) this.grade.set(this._resolveGrade(), 0);
  }

  /** Game-hours per real second. 0 freezes the clock (the default). */
  setDayLength(minutes) { this.dayLengthMinutes = Math.max(0, minutes); }

  /**
   * @param {string} id one of WEATHER_IDS
   * @param {number} [intensity] 0..1, blended out of `clear`
   * @param {number} [blendSeconds]
   */
  setWeather(id, intensity = 1, blendSeconds = 6) {
    const target = WEATHER[id];
    if (!target) {
      console.warn(`[render] unknown weather "${id}"`);
      return;
    }
    this.weatherId = id;
    this.weatherIntensity = clamp01(intensity);

    copyWeather(this._wFrom, this._w);
    lerpWeather(this._wTo, WEATHER.clear, target, this.weatherIntensity);
    this._wDur = Math.max(0, blendSeconds);
    this._wT = this._wDur > 0 ? 0 : 1;
    if (this._wT === 1) copyWeather(this._w, this._wTo);

    this.ctx?.bus.emit('world:weather', { id, intensity: this.weatherIntensity, __render: true });
  }

  /** `preset === null` hands control back to the time-of-day schedule. */
  setGrade(preset, blendSeconds = 1.5) {
    this._manualGrade = preset || null;
    this.grade.set(this._resolveGrade(), blendSeconds);
  }

  setVatsGrade(on, blendSeconds = 0.25) {
    this._vats = !!on;
    this._lensPullTarget = on ? 0.028 : 0;
    this.grade.set(this._resolveGrade(), blendSeconds);
    if (on) this.flash(0x9fffb0, 0.10);
  }

  flash(color, strength = 0.5) {
    this._flashColor.set(color);
    this._flash = Math.min(1.6, this._flash + strength);
  }

  /** Camera motion belongs to the player controller, so route it through the bus. */
  shake(amount) {
    if (amount <= 0) return;
    this.ctx?.bus.emit('combat:recoil', { pitch: 0, yaw: 0, trauma: Math.min(1, amount) });
  }

  addPass(pass, order = 60) {
    this._passes.push({ pass, order });
    this._rebuildChain();
    return pass;
  }

  removePass(pass) {
    const i = this._passes.findIndex((e) => e.pass === pass);
    if (i >= 0) {
      this._passes.splice(i, 1);
      this._rebuildChain();
    }
  }

  /** Fraction of native resolution the composer runs at. 0.5 – 1.0. */
  setRenderScale(scale) {
    this.renderScale = THREE.MathUtils.clamp(scale, 0.45, 1.0);
    const pr = this.ctx.renderer.getPixelRatio();
    this.composer.setPixelRatio(pr * this.renderScale);
  }

  // =============================================================== frame ====

  update(ctx) {
    const dt = ctx.time.rawDt;
    if (dt <= 0) return;

    if (this.dayLengthMinutes > 0) {
      this.setTimeOfDay(this.hours + (dt / (this.dayLengthMinutes * 60)) * 24);
    }

    this._tickWeather(dt);
    this._applyWeather();
    this._tickScreenState(ctx, dt);

    this.sky.update(ctx.time.elapsed, ctx.camera);
    this.particulates.update(
      ctx.time.elapsed, ctx.camera, this.sunDirection, this._tod.sunColor,
      this._w, ctx.renderer.getPixelRatio()
    );

    // Ground fog should hug the terrain the player is on, not world y = 0 —
    // otherwise a mountain valley and a mesa top get the same fog column.
    const groundY = ctx.get('world')?.heightAt?.(ctx.camera.position.x, ctx.camera.position.z);
    if (Number.isFinite(groundY)) {
      const p = this.atmosphere.params;
      p.fogBase += (groundY - p.fogBase) * Math.min(1, dt * 1.5);
    }

    this.godrays.updateSun(ctx.camera, this.sunDirection, this._godrayStrength());
    this.grade.update(dt);

    // RENDER owns atmospherics — see the note in init().
    if (ctx.scene.fog !== null) ctx.scene.fog = null;
    if (ctx.scene.background !== null) ctx.scene.background = null;

    this._maybeRefreshEnvironment(ctx);
  }

  /**
   * The key light is driven here rather than in `update` on purpose: WORLD also
   * repositions its sun every frame (it texel-snaps the shadow target so the
   * shadow edges do not crawl), and `lateUpdate` runs after every `update`.
   * The division that falls out is a good one — WORLD keeps the snapped target,
   * RENDER owns direction, colour and intensity.
   */
  lateUpdate(ctx) {
    this._applySun(ctx);
  }

  _tickWeather(dt) {
    if (this._wT < 1) {
      this._wT = Math.min(1, this._wT + dt / Math.max(this._wDur, 1e-4));
      const s = this._wT * this._wT * (3 - 2 * this._wT);
      lerpWeather(this._w, this._wFrom, this._wTo, s);
      if (this._wT >= 1) this._envDirty = true;
    }
  }

  _applyWeather() {
    const w = this._w;
    const su = this.skyUniforms;
    const sk = this.sky.uniforms;

    su.uSunDirection.value.copy(this.sunDirection);
    su.uSunTint.value.copy(this._tod.sunColor);
    su.uTurbidity.value = w.turbidity;
    su.uMie.value = w.mie;
    su.uRayleigh.value = w.rayleigh;
    su.uHazeStrength.value = w.hazeStrength;
    su.uHazeFalloff.value = w.hazeFalloff;
    su.uHazeColor.value.setRGB(w.hazeColor[0], w.hazeColor[1], w.hazeColor[2]);
    su.uSkyTint.value.setRGB(w.skyTint[0], w.skyTint[1], w.skyTint[2]);
    su.uSkyDesat.value = w.skyDesat;
    su.uSkyExposure.value = this._tod.skyExposure * w.skyExposureMul;

    // `*Cover` is a *threshold* into the noise field — lower means more cloud.
    sk.uCirrusCover.value = w.cirrusCover;
    sk.uCirrusOpacity.value = w.cirrusOpacity;
    sk.uStratusCover.value = w.stratusCover;
    sk.uStratusOpacity.value = w.stratusOpacity;
    sk.uStratusDark.value = w.stratusDark;
    sk.uCloudLit.value.setRGB(w.cloudLit[0], w.cloudLit[1], w.cloudLit[2]);
    sk.uCloudShadow.value.setRGB(w.cloudShadow[0], w.cloudShadow[1], w.cloudShadow[2]);
    sk.uAurora.value = w.aurora;
    const rad = (w.windDir * Math.PI) / 180;
    sk.uWind.value.set(Math.cos(rad) * w.windSpeed, Math.sin(rad) * w.windSpeed);
    // The moon rides opposite the sun, tilted so it is rarely a mirror image.
    sk.uMoonDirection.value.set(-this.sunDirection.x, -this.sunDirection.y + 0.55, -this.sunDirection.z).normalize();

    const ap = this.atmosphere.params;
    ap.fogDensity = w.fogDensity;
    ap.fogHeight = w.fogHeight;
    ap.fogMax = w.fogMax;
    ap.desatPerMeter = w.desatPerMeter;
    ap.desatMax = w.desatMax;
    this.atmosphere.fogTint.setRGB(w.fogTint[0], w.fogTint[1], w.fogTint[2]);

    this.godrays.params.dust = w.godray;
    this.godrays.params.density = w.godrayDensity;
    this.godrays.rayColor.copy(this._tod.sunColor);

    this.bloom.strength = this._bloomBase * w.bloomMul;

    const sfx = this.screenFx.material.uniforms;
    sfx.uGrain.value = w.grain;
    sfx.uDust.value = w.screenDust;
    sfx.uVignette.value = w.vignette;
    sfx.uWarp.value = w.warp * (0.35 + 0.65 * this._lightning);
  }

  _applySun(ctx) {
    if (!this.sun) return;
    const w = this._w;

    if (this._ownsSun && this._sunTarget) {
      this._sunTarget.position.set(ctx.camera.position.x, 0, ctx.camera.position.z);
      this._sunTarget.updateMatrixWorld();
    }
    const target = this.sun.target ?? this._sunTarget;
    if (target) {
      target.updateMatrixWorld?.();
      this._v3.setFromMatrixPosition(target.matrixWorld);
    } else {
      this._v3.set(ctx.camera.position.x, 0, ctx.camera.position.z);
    }

    // Once the sun is under the horizon the key light must stop raking upward
    // through the terrain, so it swings over to the moon instead — which is
    // what actually lights a night scene, and gives real moonlit shadows.
    this.lightDirection.copy(this.sunDirection);
    if (this.sunDirection.y < -0.02) {
      const t = clamp01((-0.02 - this.sunDirection.y) / 0.20);
      this.lightDirection.lerp(this.sky.uniforms.uMoonDirection.value, t).normalize();
    }
    this.sun.position.copy(this._v3).addScaledVector(this.lightDirection, this.sunDistance);

    const boost = 1 + this._lightning * 5.5;
    this._col.copy(this._tod.sunColor);
    if (this._lightning > 0.001) this._col.lerp(this._lightningTint, Math.min(0.85, this._lightning));
    this.sun.color.copy(this._col);
    this.sun.intensity = this._tod.sunIntensity * w.sunMul * boost;

    this.hemi.color.copy(this._tod.hemiSky);
    this.hemi.color.r *= w.ambientTint[0];
    this.hemi.color.g *= w.ambientTint[1];
    this.hemi.color.b *= w.ambientTint[2];
    this.hemi.groundColor.copy(this._tod.hemiGround);
    this.hemi.intensity = this._tod.hemiIntensity * w.ambientMul * (1 + this._lightning * 2.0);
  }

  _godrayStrength() {
    const w = this._w;
    // Shafts want a low sun. Overhead they read as a lens smear.
    const elev = this.sunDirection.y;
    const shape = THREE.MathUtils.smoothstep(elev, -0.03, 0.10) * (1 - THREE.MathUtils.smoothstep(elev, 0.35, 0.85) * 0.72);
    return shape * w.godray;
  }

  _tickScreenState(ctx, dt) {
    const u = this.screenFx.material.uniforms;
    const p = ctx.state?.player;

    this._damage = Math.max(0, this._damage - dt * 1.9);
    this._desatHit = Math.max(0, this._desatHit - dt * 2.6);
    this._flash = Math.max(0, this._flash - dt * 3.4);
    this._aberrationBoost = Math.max(0, this._aberrationBoost - dt * 2.2);

    const hpRatio = p && p.maxHp ? clamp01(p.hp / p.maxHp) : 1;
    const lowTarget = 1 - THREE.MathUtils.smoothstep(hpRatio, 0.10, 0.34);
    this._lowHp += (lowTarget - this._lowHp) * Math.min(1, dt * 3.0);

    // Heartbeat: a double thump that speeds up as HP drops.
    this._hbPhase += dt * (0.85 + (1 - hpRatio) * 1.5);
    const t = this._hbPhase % 1;
    const thump = Math.exp(-Math.pow(t * 9.5, 2)) + 0.72 * Math.exp(-Math.pow((t - 0.21) * 11.5, 2));

    this._lensPull += (this._lensPullTarget - this._lensPull) * Math.min(1, dt * 6.5);

    // Rad storms fire lightning: a three-lobe envelope, not a single ramp, so
    // it reads as a real strike flickering rather than a fade-out.
    const w = this._w;
    if (w.lightning > 0.05) {
      this._lightningTimer -= dt;
      if (this._lightningTimer <= 0) {
        this._lightningTimer = (60 / w.lightning) * (0.45 + Math.random() * 1.5);
        this._lightningT = 0;
        this.flash(0xd6ffcf, 0.22 + Math.random() * 0.20);
      }
    }
    if (this._lightningT >= 0) {
      this._lightningT += dt;
      const lt = this._lightningT;
      this._lightning = Math.max(
        Math.exp(-((lt * 20) ** 2)),
        0.78 * Math.exp(-(((lt - 0.12) * 15) ** 2)),
        0.42 * Math.exp(-(((lt - 0.30) * 10) ** 2))
      );
      if (lt > 0.75) { this._lightningT = -1; this._lightning = 0; }
    } else {
      this._lightning = 0;
    }

    u.uDamage.value = this._damage;
    u.uDesat.value = this._desatHit;
    u.uRads.value = this._rads * 0.9;
    u.uStatic.value = Math.max(this._rads * this._rads * 0.55, w.warp * 0.12);
    u.uLowHp.value = this._lowHp;
    u.uHeartbeat.value = Math.min(1, thump);
    u.uFlash.value = this._flash * this._flash * 0.75;
    u.uFlashColor.value.copy(this._flashColor);
    u.uLensPull.value = this._lensPull;
    u.uAberration.value = 0.0009 + this._aberrationBoost * 0.009 + this._rads * 0.0012;

    const want = this._resolveGrade();
    if (want !== this.grade.preset) {
      this.grade.set(want, this._dead ? 1.4 : this._vats ? 0.25 : 1.8);
    }
  }

  _resolveGrade() {
    if (this._dead) return 'deathScreen';
    if (this._vats) return 'vats';
    if (this._lowHp > 0.55) return 'lowHealth';
    if (this._manualGrade) return this._manualGrade;
    if (this.weatherId === 'radstorm' && this.weatherIntensity > 0.45) return 'radstorm';
    return this._todGrade ?? 'default';
  }

  // ------------------------------------------------------------ environment

  /**
   * `scene.environment` belongs to RENDER (CONTRACTS §3, contested-state
   * table) and is claimed **unconditionally**.
   *
   * The previous policy — "install a sky probe only if nobody else has one" —
   * met an identical policy in ART, and the winner was decided by boot order.
   * ART sets a fixed noon probe on `engine:booted`, which fires before the
   * first frame, so RENDER never got the map and every metal in the project
   * was lit by a noon sky regardless of the hour on the clock. Worse, when
   * neither side committed, a `metalness = 1` surface has nothing to reflect
   * and renders pure black; three separate modules worked around that by
   * dropping metalness into the 0.3-0.5 range. So: take it, overwrite whatever
   * is there, and re-assert it every frame in case a late module stomps it.
   *
   * The bake itself is a 64² PMREM of the sky dome alone — small, because an
   * IBL probe is low-frequency by construction — and only runs when the sun
   * has actually moved (about 3°) or the sky exposure has shifted, with a hard
   * floor of 1.2 s between bakes. Never per frame.
   */
  _maybeRefreshEnvironment(ctx) {
    const scene = ctx.scene;

    // Re-assert ownership cheaply. Nothing allocates on this path.
    if (this._envTexture && scene.environment !== this._envTexture) {
      scene.environment = this._envTexture;
      scene.environmentIntensity = ENV_INTENSITY;
    }
    if (this._envBroken) return;

    const exposure = this.skyUniforms.uSkyExposure.value;
    // dot() of two unit vectors: 1 = unmoved. cos(3°) = 0.99863.
    const moved = this._envSunDir.dot(this.sunDirection) < 0.99863;
    const relit = Math.abs(exposure - (this._envExposure ?? -1)) > 0.05;
    if (!this._envDirty && !moved && !relit) return;

    const now = performance.now();
    if (now - this._envAt < 1200) return;
    this._envDirty = false;
    this._envAt = now;
    this._envSunDir.copy(this.sunDirection);
    this._envExposure = exposure;

    const mesh = this.sky.mesh;
    const parent = mesh.parent;
    this._v3b.copy(mesh.position);
    try {
      if (!this._pmrem) this._pmrem = new THREE.PMREMGenerator(ctx.renderer);
      mesh.position.set(0, 0, 0);
      this._envScene.add(mesh);

      const rt = this._pmrem.fromScene(this._envScene, 0, 1, this.sky.radius * 3, { size: ENV_SIZE });
      this._envRT?.dispose();
      this._envRT = rt;
      this._envTexture = rt.texture;
      scene.environment = rt.texture;
      scene.environmentIntensity = ENV_INTENSITY;
    } catch (err) {
      console.warn('[render] sky environment prefilter unavailable', err);
      this._pmrem = null;
      this._envBroken = true;
    } finally {
      (parent ?? scene).add(mesh);
      mesh.position.copy(this._v3b);
    }
  }

  // ---------------------------------------------------------------- quality

  _applyQuality(level) {
    const q = QUALITY[level] ?? QUALITY.high;
    this.atmosphere.aoEnabled = q.ao;
    this.atmosphere.setAoSamples(q.aoSamples);
    this.godrays.enabled = q.godrays;
    this.godrays.setSamples(q.rays);
    this.smaa.enabled = q.smaa;
    this._bloomScale = q.bloomScale;
    this.setRenderScale(q.renderScale);
  }

  resize() {
    // The engine already sized the composer; re-assert the render scale,
    // because `setPixelRatio` is what actually carries it into the targets.
    this.setRenderScale(this.renderScale);
  }

  // ================================================================ service

  get service() {
    const self = this;
    return {
      composer: this.composer,
      addPass: (pass, order) => this.addPass(pass, order),
      removePass: (pass) => this.removePass(pass),
      setWeather: (id, intensity, blend) => this.setWeather(id, intensity, blend),
      setTimeOfDay: (hours) => this.setTimeOfDay(hours),
      setDayLength: (minutes) => this.setDayLength(minutes),
      setGrade: (preset, blend) => this.setGrade(preset, blend),
      setVatsGrade: (on, blend) => this.setVatsGrade(on, blend),
      setRenderScale: (s) => this.setRenderScale(s),
      flash: (color, strength) => this.flash(color, strength),
      shake: (amount) => this.shake(amount),
      get sunDirection() { return self.sunDirection; },
      get lightDirection() { return self.lightDirection; },
      get sunColor() { return self._tod.sunColor; },
      // Live key/fill levels. Anything with its own lighting rig outside
      // `ctx.scene` — the viewmodel scene above all — should scale off these
      // rather than hard-coding a daylight intensity, or it reads as a
      // cut-out at dusk and as a torch at night.
      get keyIntensity() { return self._tod.sunIntensity * self._w.sunMul; },
      get ambientIntensity() { return self.hemi.intensity; },
      get ambientColor() { return self.hemi.color; },
      get environment() { return self._envTexture ?? null; },
      get hours() { return self.hours; },
      get weather() { return { id: self.weatherId, intensity: self.weatherIntensity }; },
      gradePresets: GRADE_IDS,
      weatherIds: WEATHER_IDS,
      bloom: this.bloom,
      grade: this.grade,
      sky: this.sky,
      atmosphere: this.atmosphere,
      godrays: this.godrays,
      screenFx: this.screenFx,
      skyUniforms: this.skyUniforms,
    };
  }

  // ------------------------------------------------------------- debug hook

  _installDebugHook() {
    const self = this;
    window.__renderDebug__ = {
      grades: GRADE_IDS,
      weathers: WEATHER_IDS,
      qualities: Object.keys(QUALITY),

      /**
       * One call to force any look:
       *   __renderDebug__.set({ hours: 6.4, weather: 'dust', intensity: 0.8 })
       * Every field is optional; passes can be isolated with ao/godrays/bloom/
       * grade/screenFx booleans to see what each one is contributing.
       */
      set({
        hours, weather, intensity = 1, grade, quality, renderScale, blend = 0,
        vats, ao, godrays, bloom, screenFx, smaa, dayLength,
      } = {}) {
        if (typeof hours === 'number') self.setTimeOfDay(hours, true);
        if (weather) self.setWeather(weather, intensity, blend);
        if (grade !== undefined) self.setGrade(grade, blend);
        if (vats !== undefined) self.setVatsGrade(!!vats, blend);
        if (quality) self.ctx.setQuality(quality);
        if (typeof renderScale === 'number') self.setRenderScale(renderScale);
        if (typeof dayLength === 'number') self.setDayLength(dayLength);
        if (ao !== undefined) self.atmosphere.aoEnabled = !!ao;
        if (godrays !== undefined) self.godrays.enabled = !!godrays;
        if (bloom !== undefined) self.bloom.enabled = !!bloom;
        if (screenFx !== undefined) self.screenFx.enabled = !!screenFx;
        if (smaa !== undefined) self.smaa.enabled = !!smaa;
        return this.state();
      },
      timeOfDay: (h) => self.setTimeOfDay(h, true),
      weather: (id, i = 1, blend = 0) => self.setWeather(id, i, blend),
      grade: (id, blend = 0) => self.setGrade(id, blend),
      vats: (on) => self.setVatsGrade(!!on, 0),

      // Aliases matching the service names in CONTRACTS §3. The review harness
      // and every other consumer reaches for the `set*` spelling first; when
      // only the bare names existed, an optional-chained `?.setTimeOfDay?.()`
      // no-opped in silence and three shots of round 5 were captured as plain
      // afternoon while being reported as golden hour, rad storm and night.
      // Both spellings are supported and both skip the cross-fade, because
      // every caller of these is a screenshot.
      setTimeOfDay: (h) => self.setTimeOfDay(h, true),
      setWeather: (id, i = 1, blend = 0) => self.setWeather(id, i, blend),
      setGrade: (id, blend = 0) => self.setGrade(id, blend),
      setVatsGrade: (on, blend = 0) => self.setVatsGrade(!!on, blend),
      flash: (c, s) => self.flash(c, s),
      shake: (a) => self.shake(a),
      ao: (on) => { self.atmosphere.aoEnabled = !!on; },
      godrays: (on) => { self.godrays.enabled = !!on; },
      bloomParams: (strength, radius, threshold) => {
        if (strength !== undefined) self.bloom.strength = strength;
        if (radius !== undefined) self.bloom.radius = radius;
        if (threshold !== undefined) self.bloom.threshold = threshold;
      },
      state() {
        return {
          hours: self.hours,
          weather: self.weatherId,
          intensity: self.weatherIntensity,
          grade: self.grade.preset,
          sunElevationDeg: (Math.asin(self.sunDirection.y) * 180) / Math.PI,
          // Proof the IBL claim held. `false` here means something else
          // overwrote `scene.environment` after RENDER installed it.
          environmentOwned: !!self._envTexture && self.ctx.scene.environment === self._envTexture,
          viewmodelHandled: !!self.ctx.viewmodelHandled,
          renderScale: self.renderScale,
          quality: self.ctx.quality,
          passes: self.composer.passes.map((p) => p.constructor.name),
          drawCalls: self.ctx.renderer.info.render.calls,
        };
      },
      params: {
        get sky() { return self.sky.uniforms; },
        get atmosphere() { return self.atmosphere.params; },
        get godrays() { return self.godrays.params; },
        get screenFx() { return self.screenFx.material.uniforms; },
        get weather() { return self._w; },
      },
      pipeline: self,
    };
  }

  dispose() {
    for (const off of this._offs) off?.();
    this._offs.length = 0;
    this.composer?.dispose();
    this.atmosphere?.dispose();
    this.godrays?.dispose();
    this.grade?.dispose();
    this.screenFx?.dispose();
    this.bloom?.dispose();
    this.smaa?.dispose();
    this.output?.dispose();
    this.particulates?.dispose();
    this.sky?.mesh.parent?.remove(this.sky.mesh);
    this.sky?.dispose();
    this._envRT?.dispose();
    this._pmrem?.dispose();
    if (this._ownsSun) {
      this.sun?.shadow?.dispose?.();
      this.sun?.parent?.remove(this.sun);
    }
    this.hemi?.parent?.remove(this.hemi);
    if (this.ctx) {
      this.ctx.composer = null;
      // Hand the viewmodel back to the engine, or it stops being drawn at all.
      this.ctx.viewmodelHandled = false;
      if (this.ctx.scene.environment === this._envTexture) this.ctx.scene.environment = null;
    }
    if (window.__renderDebug__?.pipeline === this) delete window.__renderDebug__;
  }
}

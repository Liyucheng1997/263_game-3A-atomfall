import * as THREE from 'three';
import { EventBus } from './EventBus.js';
import { GameState } from './GameState.js';
import { Input } from './Input.js';
import { CollisionWorld } from './CollisionWorld.js';

/**
 * The spine. Owns the renderer, the frame loop, and the module lifecycle.
 *
 * Every feature in ATOMFALL is a module registered here. Modules receive a
 * shared `ctx` and communicate only through `ctx.bus` and `ctx.services`,
 * which is what lets a dozen of them be developed independently.
 *
 * Module shape:
 *   { name, order?, init(ctx), update(ctx)?, lateUpdate(ctx)?, resize(w,h)?, dispose()? }
 */
export class Engine {
  constructor(container) {
    this.container = container;

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,           // SMAA in the post chain handles this better
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
      alpha: false,
    });
    /** Upper bound on device pixel ratio; lowered by setQuality(). */
    this._dprCap = 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this._dprCap));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    container.appendChild(this.renderer.domElement);
    this.renderer.domElement.tabIndex = 0;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(
      68, container.clientWidth / container.clientHeight, 0.06, 4000
    );
    this.camera.position.set(0, 1.75, 0);

    /** Separate camera for HUD/viewmodel so weapons never clip into walls. */
    this.viewCamera = new THREE.PerspectiveCamera(
      55, container.clientWidth / container.clientHeight, 0.01, 20
    );
    this.viewScene = new THREE.Scene();

    this.bus = new EventBus();
    this.state = new GameState(this.bus);
    this.input = new Input(this.renderer.domElement, this.bus);
    this.collision = new CollisionWorld();
    this.scene.add(this.collision.raycastGroup);

    /** Service locator — modules publish capabilities, others consume them. */
    this.services = new Map();

    this.time = {
      dt: 0,          // scaled — what gameplay should use
      rawDt: 0,       // unscaled — what UI and input should use
      elapsed: 0,
      scale: 1,       // VATS drives this
      frame: 0,
      fps: 60,
    };

    /** Post-processing composer, installed by the render module. */
    this.composer = null;

    /**
     * Set true by the render pipeline when it draws the viewmodel itself
     * inside its scene pass, so it receives grading, bloom and screen effects.
     */
    this.viewmodelHandled = false;

    this._modules = [];
    /** While true the world holds still and only the frame is drawn. */
    this.paused = false;
    this._running = false;
    this._clock = new THREE.Clock();
    this._fpsAccum = 0;
    this._fpsFrames = 0;
    this._quality = 'high';

    // Observe the container, not just the window. The canvas fills a panel that
    // can be resized on its own — a side panel opening, a devtools dock, a
    // split view — and none of those fire a window resize event.
    this._resizeObserver = new ResizeObserver(() => this.resize());
    this._resizeObserver.observe(container);
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._clock.getDelta();
    });
  }

  // ------------------------------------------------------------------ modules

  register(module) {
    if (!module?.name) throw new Error('Engine.register: module needs a name');
    this._modules.push(module);
    return this;
  }

  provide(name, api) {
    this.services.set(name, api);
    this.bus.emit('service:ready', { name });
    return api;
  }

  /** Throws a clear error rather than a silent undefined dereference. */
  need(name) {
    const s = this.services.get(name);
    if (!s) throw new Error(`Engine.need("${name}"): service not registered`);
    return s;
  }

  get(name) {
    return this.services.get(name);
  }

  get ctx() {
    return this;
  }

  /** Boots modules in `order` (default 100), reporting progress to the loader. */
  async boot(onProgress = () => {}) {
    this._modules.sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    const total = this._modules.length;
    for (let i = 0; i < total; i++) {
      const m = this._modules[i];
      const t0 = performance.now();
      onProgress(i / total, m.label ?? m.name);
      try {
        await m.init?.(this);
      } catch (err) {
        console.error(`[engine] module "${m.name}" failed to init`, err);
        this.bus.emit('engine:moduleError', { name: m.name, err });
      }
      const ms = performance.now() - t0;
      if (ms > 40) console.info(`[engine] ${m.name} booted in ${ms.toFixed(0)}ms`);
      // Yield so the boot terminal can actually paint between modules.
      await new Promise((r) => setTimeout(r, 0));
    }
    onProgress(1, 'READY');
    this.bus.emit('engine:booted');
  }

  /**
   * Compile every program the first frame needs, in parallel.
   *
   * A program's variant depends on the target it is drawn into, so compiling
   * the scene on its own warmed shaders nobody used and the first real frame
   * built sixty more, one after another, on the main thread. Walk the whole
   * frame instead with drawing swapped for compiling — each pass sets up its
   * own target — and wait for the driver's compiler threads to finish.
   */
  async warm(limitMs = 20000) {
    const r = this.renderer, draw = r.render, t0 = performance.now();
    // One real tick first: the sky paints its reflection probe during update,
    // and every lit material compiles differently once that exists.
    this.time.dt = this.time.rawDt = 1 / 60;
    for (const hook of ['update', 'lateUpdate']) for (const m of this._modules) {
      try { m[hook]?.(this); } catch (err) { this._moduleFault(m, err); }
    }
    try {
      r.render = (scene, camera) => { r.compile(scene, camera); };
      if (this.composer) this.composer.render(0); else r.render(this.scene, this.camera);
      if (!this.viewmodelHandled) this.drawViewmodel();
    } catch (err) {
      console.warn('[engine] warm-up incomplete', err);
    } finally {
      r.render = draw;
      r.setRenderTarget(null);
    }
    const pending = () => r.info.programs.some((p) => !p.isReady());
    while (pending() && performance.now() - t0 < limitMs) await new Promise((ok) => setTimeout(ok, 15));
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._clock.start();
    this.renderer.setAnimationLoop(() => this._frame());
  }

  stop() {
    this._running = false;
    this.renderer.setAnimationLoop(null);
  }

  // -------------------------------------------------------------------- frame

  _frame() {
    const raw = Math.min(this._clock.getDelta(), 0.1); // clamp alt-tab spikes
    if (this.paused) {
      this.renderer.info.reset();
      if (this.composer) this.composer.render(0);
      this.input.endFrame();
      return;
    }
    this.time.rawDt = raw;
    this.time.dt = raw * this.time.scale;
    this.time.elapsed += raw;
    this.time.frame++;

    this._fpsAccum += raw;
    this._fpsFrames++;
    if (this._fpsAccum >= 0.5) {
      this.time.fps = this._fpsFrames / this._fpsAccum;
      this._fpsAccum = 0;
      this._fpsFrames = 0;
      this.bus.emit('engine:fps', { fps: this.time.fps });
    }

    for (const m of this._modules) {
      if (m.update) {
        try { m.update(this); } catch (err) { this._moduleFault(m, err); }
      }
    }
    for (const m of this._modules) {
      if (m.lateUpdate) {
        try { m.lateUpdate(this); } catch (err) { this._moduleFault(m, err); }
      }
    }

    this.renderer.info.reset();
    if (this.composer) this.composer.render(this.time.rawDt);
    else this.renderer.render(this.scene, this.camera);

    // If the render pipeline hasn't claimed the viewmodel, draw it here — on
    // top of the finished frame. That path skips the whole post chain, so the
    // gun ends up ungraded and unbloomed while the world behind it isn't;
    // RENDER should set `viewmodelHandled` and call drawViewmodel() inside its
    // scene pass instead.
    if (!this.viewmodelHandled) this.drawViewmodel();

    this.input.endFrame();
  }

  /**
   * Draw the first-person viewmodel with a cleared depth buffer, so a rifle
   * barrel can never intersect level geometry.
   *
   * Call this from inside the render pipeline's scene pass (having set
   * `engine.viewmodelHandled = true`) to put the viewmodel through colour
   * grading, bloom and screen effects along with the rest of the frame.
   * `target === undefined` means "leave the current render target alone",
   * which is what a pass wants; pass `null` explicitly to force the canvas.
   */
  drawViewmodel(target = undefined) {
    if (this.viewScene.children.length === 0) return;
    const prevTarget = target !== undefined ? this.renderer.getRenderTarget() : null;
    const prevAutoClear = this.renderer.autoClear;
    if (target !== undefined) this.renderer.setRenderTarget(target);
    this.renderer.autoClear = false;
    // The viewmodel owns the first 1% of the depth range instead of a cleared
    // buffer. Nothing in the world can sit that close (it corresponds to
    // 6 cm), so the never-clips-a-wall guarantee holds, and every pass that
    // reads depth afterwards can still tell the world from the weapon.
    const gl = this.renderer.getContext();
    gl.depthRange(0, 0.01);
    this.renderer.render(this.viewScene, this.viewCamera);
    gl.depthRange(0, 1);
    this.renderer.autoClear = prevAutoClear;
    if (target !== undefined) this.renderer.setRenderTarget(prevTarget);
  }

  _moduleFault(m, err) {
    if (!m._faulted) {
      m._faulted = 0;
    }
    m._faulted++;
    if (m._faulted <= 3) console.error(`[engine] "${m.name}" update threw`, err);
    if (m._faulted === 4) console.error(`[engine] silencing further errors from "${m.name}"`);
  }

  // ------------------------------------------------------------------ display

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w === 0 || h === 0) return;
    // updateStyle must stay on. The constructor's setSize wrote an inline
    // px width/height onto the canvas; passing `false` here leaves that stale
    // inline style in place, which beats the stylesheet's `width: 100%` and
    // pins the canvas to its original size while the page around it grows —
    // the game renders into the old rectangle and the rest of the window is
    // black.
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this._dprCap));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = w / h;
    this.viewCamera.updateProjectionMatrix();
    this.composer?.setSize(w, h);
    for (const m of this._modules) m.resize?.(w, h, this);
    this.bus.emit('engine:resize', { w, h });
  }

  setQuality(level) {
    this._quality = level;
    this._dprCap = level === 'low' ? 1 : level === 'medium' ? 1.25 : level === 'high' ? 1.5 : 2;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this._dprCap));
    this.bus.emit('engine:quality', { level });
    this.resize();
  }

  get quality() {
    return this._quality;
  }
}

import { Voice } from './Voice.js';
import { makeNoiseBuffer, makeImpulseResponse, makeCurve, IR_SPECS } from './buffers.js';
import { clamp } from './rng.js';

const BUS_NAMES = ['sfx', 'ambience', 'music', 'ui', 'radio'];

/**
 * The mixer, the voice pool and the patch registry.
 *
 * Graph:
 *
 *   sfx ┐
 *   amb ┤
 *   mus ├─> worldSum ─> muffleLP ─> muffleShelf ─┐
 *   rad ┘        ^                                ├─> master ─> limiter ─> out
 *   reverbA/B ───┘                          ui ───┤
 *                                     tinnitus ───┘
 *
 * Muffling (power armour, underwater, post-explosion deafness) deliberately
 * bypasses the UI bus — the Pip-Boy is strapped to your arm, it does not get
 * quieter when a grenade goes off.
 */
export class AudioEngine {
  constructor(opts = {}) {
    this.ac = null;
    this.ready = false;
    this.failed = false;
    this.spatial = opts.spatial !== false;
    this.panningModel = 'HRTF';
    this.maxVoices = opts.maxVoices ?? 24;

    /** @type {Map<string, {fn:Function, meta:object}>} */
    this.patches = new Map();
    /** @type {Voice[]} */
    this.voices = [];
    /** @type {Map<string, Set<Voice>>} */
    this.byId = new Map();

    this._noise = new Map();
    this.irs = new Map();
    this._curves = new Map();
    this._periodic = new Map();

    this.volumes = Object.assign(
      { master: 0.9, sfx: 1, ambience: 0.85, music: 0.62, ui: 0.85, radio: 0.8 },
      opts.volumes
    );

    this.busGains = {};
    this._ducks = {};
    this.reverbIn = null;
    this._irName = null;
    this._irPending = null;
    this._convIndex = 0;
    this._muffle = 0;
    this._occlusionCursor = 0;
    /** Injected by AudioModule: (positionLike) => 0..1 occlusion. */
    this.occlusionTest = null;
  }

  // ------------------------------------------------------------------ startup

  /**
   * Create/resume the context. Safe to call from anywhere and any number of
   * times; returns false rather than throwing when audio is unavailable.
   */
  unlock() {
    if (this.failed) return false;
    if (!this.ac) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) { this.failed = true; return false; }
      try {
        this.ac = new AC({ latencyHint: 'interactive' });
      } catch {
        this.failed = true;
        return false;
      }
      try {
        this._buildGraph();
      } catch (err) {
        this.failed = true;
        this.ac = null;
        if (typeof console !== 'undefined') console.warn('[audio] graph build failed, running silent', err);
        return false;
      }
    }
    if (this.ac.state === 'suspended' && this.ac.resume) {
      const p = this.ac.resume();
      if (p && p.catch) p.catch(() => {});
    }
    return true;
  }

  get running() {
    return !!this.ac && this.ac.state === 'running';
  }

  now() {
    return this.ac ? this.ac.currentTime : 0;
  }

  _buildGraph() {
    const ac = this.ac;

    this.limiter = ac.createDynamicsCompressor();
    this.limiter.threshold.value = -7;
    this.limiter.knee.value = 3;
    this.limiter.ratio.value = 14;
    this.limiter.attack.value = 0.002;
    this.limiter.release.value = 0.18;
    this.limiter.connect(ac.destination);

    this.master = ac.createGain();
    this.master.gain.value = this.volumes.master;
    this.master.connect(this.limiter);

    // Muffle chain — one lowpass plus a low shelf so it reads as "underwater /
    // inside a helmet" rather than just "treble missing".
    this.muffleShelf = ac.createBiquadFilter();
    this.muffleShelf.type = 'lowshelf';
    this.muffleShelf.frequency.value = 220;
    this.muffleShelf.gain.value = 0;
    this.muffleShelf.connect(this.master);

    this.muffleLP = ac.createBiquadFilter();
    this.muffleLP.type = 'lowpass';
    this.muffleLP.frequency.value = 21000;
    this.muffleLP.Q.value = 0.0001;
    this.muffleLP.connect(this.muffleShelf);

    this.worldSum = ac.createGain();
    this.worldSum.gain.value = 1;
    this.worldSum.connect(this.muffleLP);

    for (const name of BUS_NAMES) {
      const g = ac.createGain();
      g.gain.value = this.volumes[name] ?? 1;
      g.connect(name === 'ui' ? this.master : this.worldSum);
      this.busGains[name] = g;
    }

    // Two convolvers so environments can cross-fade without a click.
    this.reverbIn = ac.createGain();
    this.reverbIn.gain.value = 1;
    this._convs = [];
    for (let i = 0; i < 2; i++) {
      const c = ac.createConvolver();
      c.normalize = false;
      const g = ac.createGain();
      g.gain.value = 0;
      this.reverbIn.connect(c);
      c.connect(g);
      g.connect(this.worldSum);
      this._convs.push({ conv: c, gain: g });
    }

    // Tinnitus / deafness ring lives outside the muffle so it cuts through.
    this.tinnitusBus = ac.createGain();
    this.tinnitusBus.gain.value = 0;
    this.tinnitusBus.connect(this.master);

    for (const t of ['white', 'pink', 'brown', 'crackle', 'velvet']) {
      this._noise.set(t, makeNoiseBuffer(ac, t, t === 'white' ? 4 : 3, 0x51ed + t.length * 977));
    }

    this.ready = true;
  }

  /**
   * Impulse responses are the single most expensive thing we generate, so they
   * are built one per tick after the context exists. Until then the wet send is
   * simply silent — nothing breaks, it just sounds dry for a few frames.
   */
  async buildImpulseResponses() {
    if (!this.ac || this.irs.size) return;
    for (const [name, spec] of Object.entries(IR_SPECS)) {
      try {
        this.irs.set(name, makeImpulseResponse(this.ac, spec));
      } catch { /* keep going — a missing IR just means a dry environment */ }
      await new Promise((r) => setTimeout(r, 0));
    }
    if (this._irPending) {
      const want = this._irPending;
      this._irPending = null;
      this.setEnvironment(want, 0.01);
    }
  }

  // ------------------------------------------------------------------ resources

  /** @returns {GainNode|null} the input of a named bus. */
  bus(name) {
    return this.busGains[name] || this.busGains.sfx || null;
  }

  noiseBuffer(type) {
    return this._noise.get(type) || this._noise.get('white');
  }

  curve(kind, amount) {
    const key = `${kind}:${amount}`;
    let c = this._curves.get(key);
    if (!c) {
      c = makeCurve(kind, amount);
      this._curves.set(key, c);
    }
    return c;
  }

  /** Cached PeriodicWave from harmonic amplitude/phase arrays. */
  periodic(key, build) {
    let w = this._periodic.get(key);
    if (!w) {
      const { real, imag } = build();
      w = this.ac.createPeriodicWave(Float32Array.from(real), Float32Array.from(imag), { disableNormalization: false });
      this._periodic.set(key, w);
    }
    return w;
  }

  // ------------------------------------------------------------------ patches

  /**
   * @param {string} id
   * @param {(engine:AudioEngine, v:Voice, opts:object) => void} fn
   * @param {{bus?:string, priority?:number, reverb?:number, maxAudible?:number,
   *          refDistance?:number, rolloff?:number, stealable?:boolean}} [meta]
   */
  define(id, fn, meta = {}) {
    this.patches.set(id, { fn, meta });
    return this;
  }

  has(id) {
    return this.patches.has(id);
  }

  ids() {
    return [...this.patches.keys()].sort();
  }

  // ------------------------------------------------------------------ playback

  /**
   * @param {string} id
   * @param {object} [opts] volume, delay, position, reverb, pan, rate, bus,
   *                        priority, refDistance, rolloff, plus patch-specific keys.
   */
  play(id, opts = {}) {
    if (!this.ready || !this.ac) return null;
    const patch = this.patches.get(id);
    if (!patch) return null;

    const meta = patch.meta;
    const pos = opts.position;

    if (pos && this.spatial) {
      const maxAudible = opts.maxAudible ?? meta.maxAudible ?? 160;
      const dx = pos.x - this._lx, dy = pos.y - this._ly, dz = pos.z - this._lz;
      if (dx * dx + dy * dy + dz * dz > maxAudible * maxAudible) return null;
    }

    const bus = opts.bus || meta.bus || 'sfx';
    const priority = opts.priority ?? meta.priority ?? 5;
    if (bus === 'sfx' && !this._reserve(priority)) return null;

    const when = this.ac.currentTime + (opts.delay ?? 0) + 0.004;

    let v;
    try {
      v = new Voice(this, {
        id,
        bus,
        priority,
        when,
        gain: opts.gain ?? 1,
        position: pos,
        pan: opts.pan,
        reverb: opts.reverb ?? meta.reverb ?? 0,
        refDistance: opts.refDistance ?? meta.refDistance,
        rolloff: opts.rolloff ?? meta.rolloff,
        maxDistance: opts.maxDistance ?? meta.maxDistance,
        cone: opts.cone ?? meta.cone,
        stealable: opts.stealable ?? meta.stealable,
        loop: opts.loop,
      });
      patch.fn(this, v, opts);
    } catch (err) {
      if (v) v.dispose();
      this._warnOnce(`patch "${id}" threw`, err);
      return null;
    }

    if (v.spatialised && this.occlusionTest) {
      try { v.setOcclusion(this.occlusionTest(v.position), 0.001); } catch { /* ignore */ }
    }

    this.voices.push(v);
    v._sets = [];
    this._index(id, v);
    // Callers may tag a voice with their own handle (`opts.id`) so they can stop
    // exactly the one they started — VATS does this for its own drone.
    if (typeof opts.id === 'string' && opts.id !== id) this._index(opts.id, v);
    return v;
  }

  _index(key, v) {
    let set = this.byId.get(key);
    if (!set) this.byId.set(key, (set = new Set()));
    set.add(v);
    v._sets.push(set);
  }

  playAt(id, position, opts = {}) {
    return this.play(id, Object.assign({}, opts, { position }));
  }

  /**
   * Stop every live voice of an id (or a single Voice handle).
   *
   * Ambient beds are flagged `protected` because other modules legitimately
   * play bed patches as one-shot props (VATS uses `amb.rumble` for its drone)
   * and would otherwise tear down the world's ambience when they stop theirs.
   */
  stop(id, fade = 0.08, opts = {}) {
    if (!this.ready) return;
    if (id && typeof id === 'object' && id.dispose) {
      id.stop(this.ac.currentTime, fade);
      return;
    }
    const set = this.byId.get(id);
    if (!set) return;
    for (const v of set) {
      if (v.protectedVoice && !opts.force) continue;
      v.stop(this.ac.currentTime, fade);
    }
  }

  stopAll(fade = 0.1) {
    if (!this.ready) return;
    for (const v of this.voices) v.stop(this.ac.currentTime, fade);
  }

  /** Voice stealing: drop the least important thing currently making noise. */
  _reserve(priority) {
    let live = 0;
    for (const v of this.voices) if (!v.dead && !v.stolen && v.busName === 'sfx') live++;
    if (live < this.maxVoices) return true;

    let worst = null;
    for (const v of this.voices) {
      if (v.dead || v.stolen || v.busName !== 'sfx' || !v.stealable) continue;
      if (!worst || v.priority < worst.priority || (v.priority === worst.priority && v.t0 < worst.t0)) worst = v;
    }
    // Nothing cheaper than the newcomer is playing — let the newcomer lose.
    if (!worst || worst.priority > priority) return false;
    worst.stolen = true;
    worst.stop(this.ac.currentTime, 0.02);
    worst.endAt = this.ac.currentTime + 0.04;
    return true;
  }

  // ------------------------------------------------------------------ per-frame

  update(dt) {
    if (!this.ready) return;
    const now = this.ac.currentTime;

    for (let i = this.voices.length - 1; i >= 0; i--) {
      const v = this.voices[i];
      if (v.endAt <= now - 0.02 || v.dead) {
        v.dispose();
        if (v._sets) for (const s of v._sets) s.delete(v);
        this.voices.splice(i, 1);
      }
    }

    // Occlusion is amortised: a handful of voices re-tested per frame is
    // indistinguishable from all of them, and costs nothing.
    if (this.occlusionTest && this.voices.length) {
      const budget = Math.min(4, this.voices.length);
      for (let k = 0; k < budget; k++) {
        this._occlusionCursor = (this._occlusionCursor + 1) % this.voices.length;
        const v = this.voices[this._occlusionCursor];
        if (v && v.spatialised && !v.dead) {
          try { v.setOcclusion(this.occlusionTest(v.position)); } catch { /* ignore */ }
        }
      }
    }
    void dt;
  }

  // ------------------------------------------------------------------ listener

  setListenerTransform(px, py, pz, fx, fy, fz, ux, uy, uz) {
    this._lx = px; this._ly = py; this._lz = pz;
    if (!this.ready) return;
    const L = this.ac.listener;
    const t = this.ac.currentTime;
    if (L.positionX) {
      // Small ramp instead of a jump — avoids zipper noise on fast turns.
      L.positionX.linearRampToValueAtTime(px, t + 0.02);
      L.positionY.linearRampToValueAtTime(py, t + 0.02);
      L.positionZ.linearRampToValueAtTime(pz, t + 0.02);
      L.forwardX.linearRampToValueAtTime(fx, t + 0.02);
      L.forwardY.linearRampToValueAtTime(fy, t + 0.02);
      L.forwardZ.linearRampToValueAtTime(fz, t + 0.02);
      L.upX.linearRampToValueAtTime(ux, t + 0.02);
      L.upY.linearRampToValueAtTime(uy, t + 0.02);
      L.upZ.linearRampToValueAtTime(uz, t + 0.02);
    } else {
      if (L.setPosition) L.setPosition(px, py, pz);
      if (L.setOrientation) L.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  // ------------------------------------------------------------------ mix state

  setMasterVolume(v) {
    this.volumes.master = clamp(v, 0, 1.5);
    if (this.master) this.master.gain.setTargetAtTime(this.volumes.master, this.ac.currentTime, 0.03);
  }

  setBusVolume(bus, v) {
    if (bus === 'master') return this.setMasterVolume(v);
    if (!(bus in this.volumes)) return;
    this.volumes[bus] = clamp(v, 0, 1.5);
    this._applyBus(bus, 0.03);
  }

  /**
   * Temporary level rides (VATS, dialogue, radio-over-music). Kept separate
   * from `volumes` so ducking never overwrites what the player chose.
   */
  setDuck(bus, amount, tau = 0.12) {
    if (!this.ready || !(bus in this.volumes)) return;
    this._ducks[bus] = clamp(amount, 0, 1);
    this._applyBus(bus, tau);
  }

  _applyBus(bus, tau = 0.05) {
    const g = this.busGains[bus];
    if (!g) return;
    const duck = this._ducks[bus] ?? 1;
    g.gain.setTargetAtTime(this.volumes[bus] * duck, this.ac.currentTime, tau);
  }

  getBusVolume(bus) {
    return this.volumes[bus] ?? 1;
  }

  /** 0 = clear, 1 = head underwater. */
  setMuffled(amount) {
    const a = clamp(amount, 0, 1);
    this._muffle = a;
    if (!this.ready) return;
    const t = this.ac.currentTime;
    this.muffleLP.frequency.setTargetAtTime(21000 * Math.pow(0.017, a), t, 0.08);
    this.muffleShelf.gain.setTargetAtTime(a * 5.5, t, 0.08);
    this.worldSum.gain.setTargetAtTime(1 - a * 0.32, t, 0.08);
  }

  get muffled() {
    return this._muffle;
  }

  /** Cross-fade the convolver to another procedurally generated space. */
  setEnvironment(name, fade = 1.2) {
    if (!this.ready) return;
    if (this._irName === name) return;
    const buf = this.irs.get(name);
    if (!buf) { this._irPending = name; return; }
    this._irName = name;
    const next = (this._convIndex + 1) % 2;
    const t = this.ac.currentTime;
    try { this._convs[next].conv.buffer = buf; } catch { return; }
    this._convs[next].gain.gain.setTargetAtTime(1, t, fade * 0.35);
    this._convs[this._convIndex].gain.gain.setTargetAtTime(0, t, fade * 0.35);
    this._convIndex = next;
  }

  get environment() {
    return this._irName;
  }

  _warnOnce(msg, err) {
    if (!this._warned) this._warned = new Set();
    if (this._warned.has(msg)) return;
    this._warned.add(msg);
    if (typeof console !== 'undefined') console.warn(`[audio] ${msg}`, err || '');
  }

  dispose() {
    for (const v of this.voices) v.dispose();
    this.voices.length = 0;
    this.byId.clear();
    if (this.ac) {
      try { this.master.disconnect(); } catch { /* ignore */ }
      try { this.limiter.disconnect(); } catch { /* ignore */ }
      const p = this.ac.close ? this.ac.close() : null;
      if (p && p.catch) p.catch(() => {});
    }
    this.ac = null;
    this.ready = false;
  }
}

AudioEngine.prototype._lx = 0;
AudioEngine.prototype._ly = 0;
AudioEngine.prototype._lz = 0;

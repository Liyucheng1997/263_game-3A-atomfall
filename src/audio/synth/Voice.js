import { clamp } from './rng.js';

/**
 * A single playing sound.
 *
 * Patches never touch the AudioContext directly — they ask the Voice for nodes.
 * That way every oscillator and buffer source is tracked, scheduled to stop,
 * and torn down when the voice dies. No orphaned oscillators, ever.
 *
 * Signal path:
 *   [patch nodes] -> v.dest -> (occlusion lowpass -> panner)? -> stereo pan? -> bus
 *                                     \-> reverb send -> convolver
 */
export class Voice {
  constructor(engine, opts = {}) {
    const ac = engine.ac;
    this.engine = engine;
    this.ac = ac;
    this.id = opts.id || 'anon';
    this.priority = opts.priority ?? 5;
    this.busName = opts.bus || 'sfx';
    this.stealable = opts.stealable !== false;
    this.t0 = opts.when ?? ac.currentTime;
    this.endAt = this.t0 + 0.05;
    this.dead = false;
    this.loop = !!opts.loop;
    /** Set by AmbienceSystem — a bare `stop(id)` from another module skips it. */
    this.protectedVoice = false;

    this._nodes = [];
    this._sources = [];

    /**
     * Everything a patch builds terminates here. Its gain stays at 1 by
     * default — `opts.volume` is a *patch* parameter, so applying it here too
     * would square it. Systems that need to ride a level (ambience beds, music)
     * automate `voice.dest.gain` directly.
     */
    this.dest = ac.createGain();
    this.dest.gain.value = opts.gain ?? 1;
    this._nodes.push(this.dest);

    /** Patches may publish AudioParams here for a system to modulate later. */
    this.controls = null;

    let tail = this.dest;

    if (opts.position && engine.spatial) {
      const occ = ac.createBiquadFilter();
      occ.type = 'lowpass';
      occ.frequency.value = 21000;
      occ.Q.value = 0.0001;
      const occGain = ac.createGain();
      occGain.gain.value = 1;

      const p = ac.createPanner();
      try { p.panningModel = engine.panningModel; } catch { /* older impls */ }
      p.distanceModel = 'inverse';
      p.refDistance = opts.refDistance ?? 3;
      p.rolloffFactor = opts.rolloff ?? 1.15;
      p.maxDistance = opts.maxDistance ?? 400;
      if (opts.cone) {
        p.coneInnerAngle = opts.cone.inner ?? 90;
        p.coneOuterAngle = opts.cone.outer ?? 240;
        p.coneOuterGain = opts.cone.outerGain ?? 0.35;
      }
      this.panner = p;
      this.occlusion = occ;
      this.occlusionGain = occGain;
      this.position = { x: opts.position.x || 0, y: opts.position.y || 0, z: opts.position.z || 0 };
      this.setPosition(this.position);
      if (opts.orientation) this.setOrientation(opts.orientation);

      tail.connect(occ);
      occ.connect(occGain);
      occGain.connect(p);
      this._nodes.push(occ, occGain, p);
      tail = p;
      this.spatialised = true;
    } else if (opts.pan !== undefined && opts.pan !== 0 && ac.createStereoPanner) {
      const sp = ac.createStereoPanner();
      sp.pan.value = clamp(opts.pan, -1, 1);
      tail.connect(sp);
      this._nodes.push(sp);
      tail = sp;
      this.stereoPanner = sp;
    }

    this.tail = tail;
    const busNode = engine.bus(this.busName);
    if (busNode) tail.connect(busNode);

    if (opts.reverb) this.reverb(opts.reverb);
  }

  // ------------------------------------------------------------------ routing

  /** Wet send taken post-distance so far-away sounds are mostly reverb. */
  reverb(amount) {
    if (!this.engine.reverbIn || amount <= 0) return this;
    if (!this._send) {
      this._send = this.ac.createGain();
      this._nodes.push(this._send);
      this.tail.connect(this._send);
      this._send.connect(this.engine.reverbIn);
    }
    this._send.gain.value = amount;
    return this;
  }

  setPosition(p) {
    if (!this.panner) return;
    this.position.x = p.x; this.position.y = p.y; this.position.z = p.z;
    const t = this.ac.currentTime;
    if (this.panner.positionX) {
      this.panner.positionX.setValueAtTime(p.x, t);
      this.panner.positionY.setValueAtTime(p.y, t);
      this.panner.positionZ.setValueAtTime(p.z, t);
    } else if (this.panner.setPosition) {
      this.panner.setPosition(p.x, p.y, p.z);
    }
  }

  setOrientation(d) {
    if (!this.panner) return;
    const t = this.ac.currentTime;
    if (this.panner.orientationX) {
      this.panner.orientationX.setValueAtTime(d.x, t);
      this.panner.orientationY.setValueAtTime(d.y, t);
      this.panner.orientationZ.setValueAtTime(d.z, t);
    } else if (this.panner.setOrientation) {
      this.panner.setOrientation(d.x, d.y, d.z);
    }
  }

  /** 0 = clear line of sight, 1 = fully behind geometry. */
  setOcclusion(amount, ramp = 0.08) {
    if (!this.occlusion) return;
    const a = clamp(amount, 0, 1);
    if (this._occ === a) return;
    this._occ = a;
    const t = this.ac.currentTime;
    const cutoff = 21000 * Math.pow(0.028, a); // 21k -> ~590Hz
    this.occlusion.frequency.cancelScheduledValues(t);
    this.occlusion.frequency.setTargetAtTime(cutoff, t, ramp);
    this.occlusionGain.gain.cancelScheduledValues(t);
    this.occlusionGain.gain.setTargetAtTime(1 - a * 0.55, t, ramp);
  }

  // ------------------------------------------------------------------ factories

  gain(value = 1) {
    const g = this.ac.createGain();
    g.gain.value = value;
    this._nodes.push(g);
    return g;
  }

  filter(type = 'lowpass', freq = 1000, Q = 1) {
    const f = this.ac.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = Q;
    this._nodes.push(f);
    return f;
  }

  shaper(kind = 'soft', amount = 3, oversample = '2x') {
    const s = this.ac.createWaveShaper();
    s.curve = this.engine.curve(kind, amount);
    try { s.oversample = oversample; } catch { /* not supported */ }
    this._nodes.push(s);
    return s;
  }

  delay(time = 0.05, max = 2) {
    const d = this.ac.createDelay(max);
    d.delayTime.value = time;
    this._nodes.push(d);
    return d;
  }

  compressor(opts = {}) {
    const c = this.ac.createDynamicsCompressor();
    c.threshold.value = opts.threshold ?? -24;
    c.knee.value = opts.knee ?? 6;
    c.ratio.value = opts.ratio ?? 8;
    c.attack.value = opts.attack ?? 0.004;
    c.release.value = opts.release ?? 0.15;
    this._nodes.push(c);
    return c;
  }

  /**
   * Oscillator, started and stopped for you.
   * @param {{type?:string, freq?:number, t?:number, dur?:number, detune?:number, periodic?:PeriodicWave}} o
   */
  osc(o = {}) {
    const t = o.t ?? this.t0;
    const dur = o.dur ?? 0.3;
    const n = this.ac.createOscillator();
    if (o.periodic) n.setPeriodicWave(o.periodic);
    else n.type = o.type || 'sine';
    n.frequency.value = o.freq ?? 440;
    if (o.detune) n.detune.value = o.detune;
    this._schedule(n, t, t + dur);
    return n;
  }

  /**
   * Noise source over one of the shared buffers.
   * @param {{type?:string, t?:number, dur?:number, rate?:number, loop?:boolean, offset?:number}} o
   */
  noise(o = {}) {
    const t = o.t ?? this.t0;
    const dur = o.dur ?? 0.3;
    const buf = this.engine.noiseBuffer(o.type || 'white');
    const n = this.ac.createBufferSource();
    n.buffer = buf;
    n.loop = o.loop !== false;
    if (o.rate) n.playbackRate.value = o.rate;
    const offset = o.offset ?? Math.random() * Math.max(0.01, (buf ? buf.duration : 1) - 0.05);
    this._schedule(n, t, t + dur, offset);
    return n;
  }

  /** DC source — the offset half of an LFO that has to stay positive. */
  constant(o = {}) {
    const t = o.t ?? this.t0;
    const dur = o.dur ?? 1;
    if (!this.ac.createConstantSource) {
      // Ancient fallback: a zero-frequency oscillator is not a thing, so use a
      // DC-ish sine at a sub-audio rate. Only matters on very old engines.
      const n = this.osc({ type: 'sine', freq: 0.0001, t, dur });
      return n;
    }
    const n = this.ac.createConstantSource();
    n.offset.value = o.value ?? 1;
    this._schedule(n, t, t + dur);
    return n;
  }

  bufferSource(buffer, o = {}) {
    const t = o.t ?? this.t0;
    const n = this.ac.createBufferSource();
    n.buffer = buffer;
    n.loop = !!o.loop;
    if (o.rate) n.playbackRate.value = o.rate;
    const dur = o.dur ?? (buffer ? buffer.duration : 0.3);
    this._schedule(n, t, t + dur, o.offset ?? 0);
    return n;
  }

  _schedule(node, start, stop, offset) {
    const now = this.ac.currentTime;
    const s = Math.max(now, start);
    try {
      if (offset !== undefined) node.start(s, offset);
      else node.start(s);
    } catch { /* already started / bad args — ignore, never throw into a frame */ }
    node._stopAt = Math.max(s + 0.005, stop);
    try { node.stop(node._stopAt); } catch { /* ignore */ }
    this._sources.push(node);
    this._nodes.push(node);
    this.markEnd(node._stopAt);
  }

  markEnd(t) {
    if (t > this.endAt) this.endAt = t;
    return this;
  }

  // ------------------------------------------------------------------ envelope

  /** Percussive envelope: silence -> peak in `attack` -> exponential to nothing. */
  env(param, { t = this.t0, peak = 1, attack = 0.002, decay = 0.2, hold = 0, floor = 0.0005 } = {}) {
    param.cancelScheduledValues(t);
    param.setValueAtTime(floor, t);
    param.linearRampToValueAtTime(Math.max(floor, peak), t + attack);
    if (hold > 0) param.setValueAtTime(Math.max(floor, peak), t + attack + hold);
    param.exponentialRampToValueAtTime(floor, t + attack + hold + decay);
    param.linearRampToValueAtTime(0, t + attack + hold + decay + 0.008);
    this.markEnd(t + attack + hold + decay + 0.02);
    return param;
  }

  /** Full ADSR for sustained material. */
  adsr(param, { t = this.t0, peak = 1, a = 0.01, d = 0.1, s = 0.6, dur = 0.5, r = 0.2, floor = 0.0005 } = {}) {
    param.cancelScheduledValues(t);
    param.setValueAtTime(floor, t);
    param.linearRampToValueAtTime(Math.max(floor, peak), t + a);
    param.exponentialRampToValueAtTime(Math.max(floor, peak * s), t + a + d);
    const rel = t + Math.max(a + d, dur);
    param.setValueAtTime(Math.max(floor, peak * s), rel);
    param.exponentialRampToValueAtTime(floor, rel + r);
    param.linearRampToValueAtTime(0, rel + r + 0.01);
    this.markEnd(rel + r + 0.02);
    return param;
  }

  /** Exponential parameter sweep (pitch, cutoff). */
  sweep(param, { t = this.t0, from, to, time = 0.2, curve = 'exp' } = {}) {
    param.cancelScheduledValues(t);
    const f = Math.max(0.0001, from);
    const g = Math.max(0.0001, to);
    param.setValueAtTime(f, t);
    if (curve === 'exp') param.exponentialRampToValueAtTime(g, t + time);
    else param.linearRampToValueAtTime(g, t + time);
    return param;
  }

  // ---------------------------------------------------------------- lifecycle

  /** Fade out and mark for teardown. */
  stop(when = this.ac.currentTime, fade = 0.05) {
    if (this.dead) return;
    const t = Math.max(this.ac.currentTime, when);
    try {
      this.dest.gain.cancelScheduledValues(t);
      this.dest.gain.setValueAtTime(Math.max(0.0001, this.dest.gain.value), t);
      this.dest.gain.exponentialRampToValueAtTime(0.0001, t + fade);
      this.dest.gain.linearRampToValueAtTime(0, t + fade + 0.01);
    } catch { /* ignore */ }
    for (const s of this._sources) {
      try { if (s._stopAt > t + fade + 0.02) s.stop(t + fade + 0.02); } catch { /* ignore */ }
    }
    this.endAt = Math.min(this.endAt, t + fade + 0.05);
  }

  dispose() {
    if (this.dead) return;
    this.dead = true;
    for (const s of this._sources) {
      try { s.stop(); } catch { /* already stopped */ }
      try { s.onended = null; } catch { /* ignore */ }
    }
    for (const n of this._nodes) {
      try { n.disconnect(); } catch { /* ignore */ }
    }
    this._sources.length = 0;
    this._nodes.length = 0;
  }
}

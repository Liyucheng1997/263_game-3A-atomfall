/**
 * A featherweight node-graph builder for the radio.
 *
 * The Band schedules a dozen note events per second, which would thrash the
 * main voice pool and starve gunfire of voices. Radio material therefore builds
 * its nodes directly and cleans itself up on the primary source's `ended`
 * event — no per-frame bookkeeping, no cap, and completely separate from
 * anything gameplay needs.
 */
export class Patchlet {
  constructor(engine, out) {
    this.engine = engine;
    this.ac = engine.ac;
    this.out = out;
    this._nodes = [];
    this._srcs = [];
    this._endAt = 0;
  }

  gain(v = 1) {
    const g = this.ac.createGain();
    g.gain.value = v;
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

  shaper(kind = 'soft', amount = 2) {
    const s = this.ac.createWaveShaper();
    s.curve = this.engine.curve(kind, amount);
    this._nodes.push(s);
    return s;
  }

  osc(type, freq, t, dur, detune = 0) {
    const o = this.ac.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    if (detune) o.detune.value = detune;
    this._start(o, t, dur);
    return o;
  }

  noise(type, t, dur, rate = 1) {
    const buf = this.engine.noiseBuffer(type);
    const n = this.ac.createBufferSource();
    n.buffer = buf;
    n.loop = true;
    n.playbackRate.value = rate;
    const offset = Math.random() * Math.max(0.01, (buf ? buf.duration : 1) - 0.05);
    const s = Math.max(this.ac.currentTime, t);
    try { n.start(s, offset); } catch { /* ignore */ }
    try { n.stop(s + dur); } catch { /* ignore */ }
    this._nodes.push(n);
    this._srcs.push(n);
    if (s + dur > this._endAt) this._endAt = s + dur;
    return n;
  }

  constant(value, t, dur) {
    if (!this.ac.createConstantSource) return this.gain(value);
    const c = this.ac.createConstantSource();
    c.offset.value = value;
    this._start(c, t, dur);
    return c;
  }

  _start(node, t, dur) {
    const s = Math.max(this.ac.currentTime, t);
    try { node.start(s); } catch { /* ignore */ }
    try { node.stop(s + dur); } catch { /* ignore */ }
    this._nodes.push(node);
    this._srcs.push(node);
    if (s + dur > this._endAt) this._endAt = s + dur;
  }

  /** Percussive envelope. */
  env(param, t, peak, attack = 0.005, decay = 0.3, hold = 0) {
    const floor = 0.0005;
    param.setValueAtTime(floor, t);
    param.linearRampToValueAtTime(Math.max(floor, peak), t + attack);
    if (hold > 0) param.setValueAtTime(Math.max(floor, peak), t + attack + hold);
    param.exponentialRampToValueAtTime(floor, t + attack + hold + decay);
    param.linearRampToValueAtTime(0, t + attack + hold + decay + 0.01);
    return param;
  }

  /** Call once everything is connected; schedules teardown. */
  finish() {
    const last = this._srcs[this._srcs.length - 1];
    const nodes = this._nodes;
    const kill = () => {
      for (const n of nodes) { try { n.disconnect(); } catch { /* ignore */ } }
      nodes.length = 0;
    };
    if (last) {
      // `ended` fires per source; use the one that stops last.
      let latest = last;
      let latestT = -1;
      for (const s of this._srcs) {
        const st = s._plEnd ?? this._endAt;
        if (st >= latestT) { latestT = st; latest = s; }
      }
      try { latest.onended = kill; } catch { kill(); }
    } else {
      kill();
    }
    return this._endAt;
  }

  /** Immediate teardown (station change). */
  kill() {
    for (const s of this._srcs) { try { s.stop(); } catch { /* ignore */ } }
    for (const n of this._nodes) { try { n.disconnect(); } catch { /* ignore */ } }
    this._nodes.length = 0;
    this._srcs.length = 0;
  }
}

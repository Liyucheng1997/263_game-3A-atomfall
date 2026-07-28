import { burst, tone, metalModes, scatter, whoosh, rand, chance, clamp } from './common.js';

const SUSTAIN = 3600;

/**
 * World ambience and environmental one-shots.
 *
 * The looping beds are the one place where "synthesised" can betray us, so
 * every layer runs its noise buffer at a different playback rate and modulates
 * its filter with a slow LFO at an incommensurate frequency. The 3-second
 * source buffer never lines up with itself again inside a session.
 */
export function registerWorld(engine) {
  const AMB = { bus: 'ambience', priority: 11, reverb: 0.25, stealable: false };
  const ONE = { bus: 'ambience', priority: 6, reverb: 0.55, refDistance: 12, rolloff: 0.6, maxAudible: 600 };

  /** Wind. `intensity` 0..1, `altitude` 0..1 (higher = thinner, whistlier). */
  engine.define('amb.wind', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? SUSTAIN;
    const lv = o.volume ?? 1;
    const intensity = clamp(o.intensity ?? 0.4, 0, 1);
    const altitude = clamp(o.altitude ?? 0, 0, 1);

    const master = v.gain(0.0001);
    v.adsr(master.gain, { t, peak: lv, a: o.fadeIn ?? 3, d: 0.5, s: 1, dur, r: o.fadeOut ?? 3 });
    master.connect(v.dest);

    // Layer 1 — the body of the wind, always present.
    {
      const n = v.noise({ type: 'brown', t, dur, rate: 0.83 });
      const lp = v.filter('lowpass', 260 + intensity * 700, 0.9);
      const g = v.gain(0.5 + intensity * 0.35);
      const lfo = v.osc({ type: 'sine', freq: 0.043, t, dur });
      const lg = v.gain(120 + intensity * 260);
      lfo.connect(lg); lg.connect(lp.frequency);
      n.connect(lp); lp.connect(g); g.connect(master);
    }

    // Layer 2 — gusting mid, the part that reads as "outdoors".
    {
      const n = v.noise({ type: 'pink', t, dur, rate: 1.0 });
      const bp = v.filter('bandpass', 620, 1.1);
      const lfo = v.osc({ type: 'sine', freq: 0.071, t, dur });
      const lg = v.gain(340);
      lfo.connect(lg); lg.connect(bp.frequency);
      const gate = v.gain(0.16 + intensity * 0.4);
      const gl = v.osc({ type: 'sine', freq: 0.0313, t, dur });
      const glg = v.gain(0.12 + intensity * 0.28);
      gl.connect(glg); glg.connect(gate.gain);
      n.connect(bp); bp.connect(gate); gate.connect(master);
    }

    // Layer 3 — whistle through wires and window frames. Altitude opens it up.
    if (intensity > 0.18 || altitude > 0.2) {
      const n = v.noise({ type: 'white', t, dur, rate: 1.19 });
      const bp = v.filter('bandpass', 1900 + altitude * 1800, 5.5);
      const lfo = v.osc({ type: 'sine', freq: 0.097, t, dur });
      const lg = v.gain(700 + altitude * 900);
      lfo.connect(lg); lg.connect(bp.frequency);
      const g = v.gain((0.02 + intensity * 0.07) * (0.5 + altitude));
      const gl = v.osc({ type: 'sine', freq: 0.0231, t, dur });
      const glg = v.gain(0.5);
      gl.connect(glg); glg.connect(g.gain);
      n.connect(bp); bp.connect(g); g.connect(master);
    }
  }, AMB);

  /** Sub-audio pressure — the wasteland is big and it hums. */
  engine.define('amb.rumble', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? SUSTAIN;
    const lv = o.volume ?? 1;
    const master = v.gain(0.0001);
    v.adsr(master.gain, { t, peak: lv, a: 4, d: 0.5, s: 1, dur, r: 4 });
    master.connect(v.dest);
    const n = v.noise({ type: 'brown', t, dur, rate: 0.61 });
    const lp = v.filter('lowpass', 90, 1.4);
    const g = v.gain(0.5);
    const lfo = v.osc({ type: 'sine', freq: 0.019, t, dur });
    const lg = v.gain(0.25);
    lfo.connect(lg); lg.connect(g.gain);
    n.connect(lp); lp.connect(g); g.connect(master);
    const drone = v.osc({ type: 'sine', freq: 41, t, dur });
    const dg = v.gain(0.05);
    drone.connect(dg); dg.connect(master);
  }, AMB);

  /** Interior air handling / a fluorescent tube that still half works. */
  engine.define('amb.interior', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? SUSTAIN;
    const lv = o.volume ?? 1;
    const master = v.gain(0.0001);
    v.adsr(master.gain, { t, peak: lv, a: 2.5, d: 0.5, s: 1, dur, r: 2.5 });
    master.connect(v.dest);
    for (const [f, g] of [[60, 0.05], [120, 0.028], [240, 0.01]]) {
      const osc = v.osc({ type: 'sine', freq: f, t, dur });
      const gg = v.gain(g);
      osc.connect(gg); gg.connect(master);
    }
    const n = v.noise({ type: 'pink', t, dur, rate: 0.77 });
    const bp = v.filter('bandpass', 420, 0.8);
    const ng = v.gain(0.22);
    n.connect(bp); bp.connect(ng); ng.connect(master);
    // failing ballast — a fast irregular flutter rather than a metronome
    const flick = v.noise({ type: 'crackle', t, dur, rate: 0.35 });
    const ff = v.filter('bandpass', 3400, 2.5);
    const fg = v.gain(0.06);
    const fLfo = v.osc({ type: 'sine', freq: 0.083, t, dur });
    const fLfoG = v.gain(0.05);
    fLfo.connect(fLfoG); fLfoG.connect(fg.gain);
    flick.connect(ff); ff.connect(fg); fg.connect(master);
  }, AMB);

  /** Flies over something that used to be somebody. */
  engine.define('amb.flies', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? SUSTAIN;
    const lv = o.volume ?? 1;
    const master = v.gain(0.0001);
    v.adsr(master.gain, { t, peak: lv * 0.35, a: 1.5, d: 0.4, s: 1, dur, r: 1.5 });
    master.connect(v.dest);
    for (let i = 0; i < 3; i++) {
      const base = rand(150, 260);
      const osc = v.osc({ type: 'sawtooth', freq: base, t, dur });
      const wob = v.osc({ type: 'sine', freq: rand(0.4, 1.7), t, dur });
      const wg = v.gain(rand(60, 220));
      wob.connect(wg); wg.connect(osc.detune);
      const bp = v.filter('bandpass', base * 3.2, 3.5);
      const g = v.gain(rand(0.05, 0.11));
      const am = v.osc({ type: 'sine', freq: rand(0.11, 0.4), t, dur });
      const amg = v.gain(0.5);
      am.connect(amg); amg.connect(g.gain);
      osc.connect(bp); bp.connect(g); g.connect(master);
    }
  }, Object.assign({}, AMB, { reverb: 0.1 }));

  /** Untuned AM band — hiss and atmospherics, used as an ambient prop. */
  engine.define('amb.static', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? SUSTAIN;
    const lv = o.volume ?? 1;
    const master = v.gain(0.0001);
    v.adsr(master.gain, { t, peak: lv * 0.5, a: 0.8, d: 0.3, s: 1, dur, r: 0.8 });
    master.connect(v.dest);
    const n = v.noise({ type: 'white', t, dur, rate: 1.07 });
    const hp = v.filter('highpass', 300, 0.7);
    const lp = v.filter('lowpass', 3400, 0.8);
    const g = v.gain(0.3);
    n.connect(hp); hp.connect(lp); lp.connect(g); g.connect(master);
    const cr = v.noise({ type: 'crackle', t, dur, rate: 0.9 });
    const cf = v.filter('bandpass', 1800, 1.1);
    const cg = v.gain(0.18);
    cr.connect(cf); cf.connect(cg); cg.connect(master);
    // heterodyne whistle drifting
    const het = v.osc({ type: 'sine', freq: 1900, t, dur });
    const hetLfo = v.osc({ type: 'sine', freq: 0.037, t, dur });
    const hetG = v.gain(400);
    hetLfo.connect(hetG); hetG.connect(het.frequency);
    const hg = v.gain(0.012);
    het.connect(hg); hg.connect(master);
  }, AMB);

  /** Night: crickets that survived, and something that did not. */
  engine.define('amb.night', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? SUSTAIN;
    const lv = o.volume ?? 1;
    const master = v.gain(0.0001);
    v.adsr(master.gain, { t, peak: lv * 0.4, a: 3, d: 0.5, s: 1, dur, r: 3 });
    master.connect(v.dest);
    // Chirp cloud: three colonies, each a narrow band of noise double-gated by
    // a fast trill and a slow phrase LFO. Incommensurate rates mean the pattern
    // never repeats within a session.
    for (let i = 0; i < 3; i++) {
      const n = v.noise({ type: 'white', t, dur, rate: 0.7 + i * 0.31 });
      const bp = v.filter('bandpass', 3800 + i * 780, 16);
      const trill = v.gain(0);
      const trillLfo = v.osc({ type: 'sine', freq: 21 + i * 4.3, t, dur });
      const trillDepth = v.gain(0.5);
      const trillDc = v.constant({ value: 0.5, t, dur });
      trillLfo.connect(trillDepth);
      trillDepth.connect(trill.gain);
      trillDc.connect(trill.gain);

      const phrase = v.gain(0);
      const phraseLfo = v.osc({ type: 'sine', freq: 0.37 + i * 0.113, t, dur });
      const phraseShape = v.shaper('hard', 3.5);
      const phraseDepth = v.gain(0.5);
      const phraseDc = v.constant({ value: 0.32, t, dur });
      phraseLfo.connect(phraseShape);
      phraseShape.connect(phraseDepth);
      phraseDepth.connect(phrase.gain);
      phraseDc.connect(phrase.gain);

      const lvl = v.gain(0.09 - i * 0.02);
      n.connect(bp); bp.connect(trill); trill.connect(phrase); phrase.connect(lvl); lvl.connect(master);
    }
  }, AMB);

  // -------------------------------------------------------------- one-shots

  engine.define('world.creak', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const dur = rand(0.7, 1.8);
    const f0 = rand(180, 460);
    // stick-slip: a resonant filter dragged across noise
    const n = v.noise({ type: 'white', t, dur: dur + 0.1, rate: 0.55 });
    const bp = v.filter('bandpass', f0, 18);
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.linearRampToValueAtTime(f0 * rand(1.3, 2.1), t + dur * 0.6);
    bp.frequency.linearRampToValueAtTime(f0 * rand(0.8, 1.1), t + dur);
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.18 * lv, attack: 0.15, hold: dur * 0.4, decay: dur * 0.45 });
    const dr = v.shaper('soft', 2.4);
    n.connect(bp); bp.connect(dr); dr.connect(g); g.connect(v.dest);
    if (chance(0.6)) metalModes(v, { t: t + dur * rand(0.6, 1), freqs: [430, 980, 1750], decay: 0.28, level: 0.1 * lv, q: 20 });
  }, Object.assign({}, ONE, { maxAudible: 90, refDistance: 6 }));

  engine.define('world.collapse', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    // something a long way off gives up
    burst(v, { t, dur: 1.6, noise: 'brown', filter: 'lowpass', f0: 700, f1: 90, q: 0.7, level: 0.35 * lv, attack: 0.12 });
    tone(v, { t, type: 'sine', f0: 58, f1: 26, dur: 2.2, sweepTime: 1.2, level: 0.22 * lv, lp: 150 });
    scatter(v, { t: t + 0.4, count: 16, spread: 2.2, f0: 900, q: 1.6, level: 0.08 * lv, dur: 0.06 });
    burst(v, { t: t + 1.2, dur: 2.6, noise: 'brown', filter: 'lowpass', f0: 320, f1: 70, level: 0.16 * lv, attack: 0.5 });
    metalModes(v, { t: t + rand(0.5, 1.4), freqs: [190, 420, 830], decay: 1.2, level: 0.12 * lv, q: 14 });
  }, Object.assign({}, ONE, { priority: 9, reverb: 0.85, maxAudible: 2000, rolloff: 0.35 }));

  engine.define('world.tarp', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const flaps = 3 + Math.floor(rand(0, 5));
    let tt = t;
    for (let i = 0; i < flaps; i++) {
      whoosh(v, {
        t: tt, dur: rand(0.09, 0.17), noise: 'white', f0: 700, fPeak: rand(2400, 4200), f1: 900,
        q: 1.6, level: rand(0.08, 0.2) * lv, peakAt: 0.35,
      });
      tt += rand(0.1, 0.32);
    }
  }, Object.assign({}, ONE, { maxAudible: 70, refDistance: 5, reverb: 0.3 }));

  engine.define('world.bell', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    // cracked: the partials are wrong and the decay is short on one of them
    const base = rand(210, 260);
    const partials = [[1, 1, 3.5], [2.12, 0.5, 2.2], [2.87, 0.4, 0.6], [4.6, 0.22, 1.4], [6.9, 0.12, 0.8], [9.4, 0.06, 0.4]];
    for (const [mult, amp, dec] of partials) {
      const osc = v.osc({ type: 'sine', freq: base * mult, t, dur: dec + 0.2 });
      const g = v.gain(0.0001);
      v.env(g.gain, { t, peak: 0.12 * amp * lv, attack: 0.004, decay: dec });
      // slight beating between two nearly-identical partials
      const osc2 = v.osc({ type: 'sine', freq: base * mult * 1.004, t, dur: dec + 0.2 });
      const g2 = v.gain(0.0001);
      v.env(g2.gain, { t, peak: 0.08 * amp * lv, attack: 0.004, decay: dec * 0.9 });
      osc.connect(g); g.connect(v.dest);
      osc2.connect(g2); g2.connect(v.dest);
    }
    burst(v, { t, dur: 0.03, filter: 'bandpass', f0: 2600, f1: 1200, q: 2, level: 0.14 * lv });
  }, Object.assign({}, ONE, { priority: 8, reverb: 0.9, maxAudible: 1400, rolloff: 0.4 }));

  engine.define('world.thunder', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const close = o.close ?? false;
    if (close) {
      burst(v, { t, dur: 0.09, noise: 'white', filter: 'lowpass', f0: 11000, f1: 900, level: 0.6 * lv, attack: 0.001, drive: 3.5, driveKind: 'hard' });
      tone(v, { t, type: 'sine', f0: 120, f1: 30, dur: 1.2, sweepTime: 0.5, level: 0.7 * lv, lp: 260, drive: 2.4 });
    }
    // the roll: several overlapping low bursts at irregular intervals
    const rolls = 4 + Math.floor(rand(0, 4));
    for (let i = 0; i < rolls; i++) {
      const rt = t + (close ? 0.15 : 0) + i * rand(0.25, 0.7);
      burst(v, {
        t: rt, dur: rand(0.9, 2.2), noise: 'brown', filter: 'lowpass',
        f0: rand(280, 900), f1: rand(50, 110), q: 0.7,
        level: rand(0.15, 0.45) * lv * (close ? 1 : 0.7), attack: rand(0.05, 0.35),
      });
    }
    tone(v, { t: t + 0.4, type: 'sine', f0: 44, f1: 22, dur: 3.4, sweepTime: 2.4, level: 0.25 * lv, lp: 120 });
  }, Object.assign({}, ONE, { priority: 10, reverb: 0.95, maxAudible: 5000, rolloff: 0.2, stealable: false }));

  engine.define('world.debris', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    scatter(v, { t, count: 9, spread: 0.5, f0: 1800, q: 2.4, level: 0.14 * lv, dur: 0.03 });
    burst(v, { t: t + 0.05, dur: 0.35, noise: 'pink', filter: 'lowpass', f0: 1600, f1: 300, level: 0.12 * lv, attack: 0.02 });
  }, ONE);

  engine.define('world.crow', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const calls = 2 + Math.floor(rand(0, 3));
    for (let i = 0; i < calls; i++) {
      const tt = t + i * rand(0.28, 0.45);
      const f = rand(620, 860);
      const osc = v.osc({ type: 'sawtooth', freq: f, t: tt, dur: 0.24 });
      v.sweep(osc.frequency, { t: tt, from: f * 1.25, to: f * 0.72, time: 0.2 });
      const bp = v.filter('bandpass', 1500, 4);
      const dr = v.shaper('fold', 1.7);
      const g = v.gain(0.0001);
      v.env(g.gain, { t: tt, peak: 0.14 * lv, attack: 0.012, hold: 0.06, decay: 0.15 });
      osc.connect(bp); bp.connect(dr); dr.connect(g); g.connect(v.dest);
    }
  }, Object.assign({}, ONE, { maxAudible: 300, reverb: 0.5 }));

  engine.define('world.interact', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    metalModes(v, { t, freqs: [820, 1700, 3100], decay: 0.06, level: 0.28 * lv, spread: 0.07 });
    tone(v, { t, type: 'sine', f0: 190, f1: 90, dur: 0.07, level: 0.12 * lv, lp: 500 });
  }, { bus: 'sfx', priority: 6, reverb: 0.25, refDistance: 3, maxAudible: 30 });

  engine.define('world.lootOpen', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    metalModes(v, { t, freqs: [640, 1380, 2500], decay: 0.07, level: 0.3 * lv });
    // hinge
    const n = v.noise({ type: 'white', t: t + 0.03, dur: 0.4, rate: 0.6 });
    const bp = v.filter('bandpass', 780, 14);
    bp.frequency.setValueAtTime(780, t + 0.03);
    bp.frequency.linearRampToValueAtTime(1500, t + 0.35);
    const g = v.gain(0.0001);
    v.env(g.gain, { t: t + 0.03, peak: 0.12 * lv, attack: 0.05, hold: 0.12, decay: 0.2 });
    n.connect(bp); bp.connect(g); g.connect(v.dest);
    // contents shifting
    scatter(v, { t: t + 0.35, count: 6, spread: 0.4, f0: 2200, level: 0.08 * lv, dur: 0.03 });
  }, { bus: 'sfx', priority: 6, reverb: 0.3, refDistance: 3, maxAudible: 35 });

  /** A transmitter coming up: relay clack, valves warming, carrier locking on. */
  engine.define('world.carrier.up', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    metalModes(v, { t, freqs: [1400, 2800, 4300], decay: 0.04, level: 0.3 * lv });
    tone(v, { t, type: 'sine', f0: 72, f1: 42, dur: 0.35, sweepTime: 0.12, level: 0.25 * lv, lp: 200 });
    // mains hum swelling as the plate voltage comes up
    for (const [f, g] of [[60, 1], [120, 0.45], [180, 0.16]]) {
      const osc = v.osc({ type: 'sine', freq: f, t: t + 0.05, dur: 2.4 });
      const gg = v.gain(0.0001);
      v.env(gg.gain, { t: t + 0.05, peak: 0.07 * g * lv, attack: 0.9, hold: 0.7, decay: 0.8 });
      osc.connect(gg); gg.connect(v.dest);
    }
    // hiss narrowing as the carrier locks
    const n = v.noise({ type: 'white', t: t + 0.05, dur: 2.2 });
    const bp = v.filter('bandpass', 4200, 0.7);
    v.sweep(bp.frequency, { t: t + 0.05, from: 4200, to: 1500, time: 1.6 });
    const ng = v.gain(0.0001);
    v.env(ng.gain, { t: t + 0.05, peak: 0.14 * lv, attack: 0.3, hold: 0.6, decay: 1.2 });
    n.connect(bp); bp.connect(ng); ng.connect(v.dest);
    // heterodyne whistle sliding into tune
    const het = v.osc({ type: 'sine', freq: 2600, t: t + 0.6, dur: 1.4 });
    v.sweep(het.frequency, { t: t + 0.6, from: 2600, to: 380, time: 1.2 });
    const hg = v.gain(0.0001);
    v.env(hg.gain, { t: t + 0.6, peak: 0.05 * lv, attack: 0.15, decay: 1.1 });
    het.connect(hg); hg.connect(v.dest);
  }, Object.assign({}, ONE, { priority: 8, reverb: 0.25, maxAudible: 60, refDistance: 4 }));

  engine.define('world.carrier.down', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const n = v.noise({ type: 'white', t, dur: 0.6 });
    const lp = v.filter('lowpass', 3400, 1);
    v.sweep(lp.frequency, { t, from: 3400, to: 220, time: 0.5 });
    const ng = v.gain(0.0001);
    v.env(ng.gain, { t, peak: 0.16 * lv, attack: 0.01, decay: 0.5 });
    n.connect(lp); lp.connect(ng); ng.connect(v.dest);
    tone(v, { t, type: 'sine', f0: 60, f1: 26, dur: 0.5, sweepTime: 0.35, level: 0.16 * lv, lp: 160 });
    metalModes(v, { t: t + 0.04, freqs: [1200, 2400], decay: 0.035, level: 0.22 * lv });
  }, Object.assign({}, ONE, { priority: 7, reverb: 0.25, maxAudible: 60, refDistance: 4 }));

  engine.define('world.radStorm', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? SUSTAIN;
    const lv = o.volume ?? 1;
    const master = v.gain(0.0001);
    v.adsr(master.gain, { t, peak: lv, a: 6, d: 1, s: 1, dur, r: 6 });
    master.connect(v.dest);
    // charged air: a bandpassed roar with an unstable resonance
    const n = v.noise({ type: 'white', t, dur, rate: 0.91 });
    const bp = v.filter('bandpass', 900, 1.6);
    const lfo = v.osc({ type: 'sine', freq: 0.053, t, dur });
    const lg = v.gain(600);
    lfo.connect(lg); lg.connect(bp.frequency);
    const g = v.gain(0.28);
    n.connect(bp); bp.connect(g); g.connect(master);
    // electrical crackle
    const cr = v.noise({ type: 'crackle', t, dur, rate: 1.3 });
    const cf = v.filter('highpass', 2200, 0.8);
    const cg = v.gain(0.14);
    cr.connect(cf); cf.connect(cg); cg.connect(master);
    // the sound of a dosimeter's worst day
    const drone = v.osc({ type: 'sawtooth', freq: 47, t, dur });
    const dlp = v.filter('lowpass', 220, 3);
    const dg = v.gain(0.09);
    drone.connect(dlp); dlp.connect(dg); dg.connect(master);
  }, AMB);
}

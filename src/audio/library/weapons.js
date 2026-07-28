import { burst, tone, click, metalModes, scatter, whoosh, rand, chance } from './common.js';

const SUSTAIN = 3600;

/**
 * Weapons.
 *
 * A gunshot is not one sound. It is:
 *   1. the firing-pin/muzzle transient  — 2ms, defines "close"
 *   2. the muzzle blast body           — a fast downward pitch sweep, the punch
 *   3. the expanding gas hiss          — swept-down noise, the "bang"
 *   4. the tail                        — brown noise into the reverb, the size
 *   5. one or two discrete reflections — the wasteland answering back
 *   6. the action cycling              — metal, 25ms later, the *gun*
 *
 * Delete any one of them and it collapses into a pop.
 */
function gunshot(v, cfg, opts = {}) {
  const t = v.t0;
  const lv = (opts.volume ?? 1) * (cfg.level ?? 1);
  const p = 1 + rand(-0.045, 0.045); // per-shot pitch personality

  // 1 — transient
  click(v, { t, dur: cfg.clickDur ?? 0.0035, f0: 2400 * p, f1: 6000, level: (cfg.clickLevel ?? 0.5) * lv });

  // 2 — body
  tone(v, {
    t, type: cfg.bodyWave || 'triangle',
    f0: cfg.bodyF0 * p, f1: cfg.bodyF1 * p, dur: cfg.bodyDur, sweepTime: cfg.bodyDur * 0.45,
    level: (cfg.bodyLevel ?? 0.9) * lv, attack: 0.0006, drive: cfg.drive ?? 2.4, driveKind: 'tube',
    lp: cfg.bodyLp ?? 2200,
  });

  // 3 — blast
  burst(v, {
    t, dur: cfg.crackDur, noise: 'white',
    filter: 'lowpass', f0: cfg.crackF0 * p, f1: cfg.crackF1 * p, q: cfg.crackQ ?? 1.1,
    sweepTime: cfg.crackDur * 0.7, hp: cfg.crackHp ?? 140,
    level: (cfg.crackLevel ?? 0.8) * lv, attack: 0.0008,
    drive: cfg.drive ?? 2.4, driveKind: 'hard',
  });

  // 3b — mid punch: a resonant honk around 500Hz is what makes it "loud"
  burst(v, {
    t, dur: cfg.crackDur * 1.5, noise: 'pink',
    filter: 'bandpass', f0: (cfg.punchF ?? 520) * p, f1: (cfg.punchF ?? 520) * 0.55, q: 2.2,
    level: (cfg.punchLevel ?? 0.45) * lv, attack: 0.001,
  });

  // 4 — tail into the environment
  const tailDest = v.gain(1);
  tailDest.connect(v.dest);
  burst(v, {
    t: t + 0.006, dur: cfg.tailDur, noise: 'brown',
    filter: 'lowpass', f0: cfg.tailF0 ?? 1400, f1: cfg.tailF1 ?? 260, q: 0.7,
    sweepTime: cfg.tailDur * 0.8, level: (cfg.tailLevel ?? 0.3) * lv, attack: 0.004,
    dest: tailDest,
  });

  // 5 — reflections
  const refls = cfg.reflections || [{ t: 0.085, g: 0.3 }, { t: 0.21, g: 0.16 }];
  for (const r of refls) {
    burst(v, {
      t: t + r.t * rand(0.9, 1.12), dur: cfg.tailDur * 0.55, noise: 'white',
      filter: 'bandpass', f0: 900 * p, f1: 320, q: 0.9,
      level: r.g * (cfg.tailLevel ?? 0.3) * lv * 2.2, attack: 0.006, dest: tailDest,
    });
  }

  // 6 — action cycling
  if (cfg.mech !== false) {
    metalModes(v, {
      t: t + (cfg.mechAt ?? 0.028) * rand(0.85, 1.2),
      freqs: cfg.mechFreqs || [1180, 2340, 3900],
      decay: cfg.mechDecay ?? 0.045, level: (cfg.mechLevel ?? 0.13) * lv, spread: 0.05,
    });
  }

  if (cfg.casing && chance(0.85)) {
    const ct = t + rand(0.34, 0.52);
    metalModes(v, {
      t: ct, freqs: [2450, 3600, 5200, 7100], decay: 0.09,
      level: 0.055 * lv, spread: 0.12, exciteDur: 0.002,
    });
    metalModes(v, { t: ct + rand(0.05, 0.1), freqs: [2100, 3300, 4900], decay: 0.06, level: 0.03 * lv, spread: 0.14 });
  }
  return v;
}

export function registerWeapons(engine) {
  const M = { bus: 'sfx', priority: 8, reverb: 0.5, refDistance: 6, rolloff: 0.9, maxAudible: 320 };

  // ------------------------------------------------------------- ballistic

  engine.define('weapon.pistol', (e, v, o) => gunshot(v, {
    level: 0.85,
    bodyF0: 380, bodyF1: 92, bodyDur: 0.075, bodyLevel: 0.85, bodyLp: 2600,
    crackF0: 9200, crackF1: 850, crackDur: 0.085, crackLevel: 0.72,
    punchF: 620, punchLevel: 0.4,
    tailDur: 0.55, tailF0: 1500, tailF1: 260, tailLevel: 0.26,
    drive: 2.8, mechFreqs: [1320, 2480, 4100], casing: true,
    reflections: [{ t: 0.075, g: 0.32 }, { t: 0.19, g: 0.14 }],
  }, o), M);

  engine.define('weapon.shotgun', (e, v, o) => {
    gunshot(v, {
      level: 1.05,
      bodyWave: 'sine',
      bodyF0: 230, bodyF1: 44, bodyDur: 0.16, bodyLevel: 1.0, bodyLp: 1400,
      crackF0: 6800, crackF1: 320, crackDur: 0.2, crackLevel: 0.8, crackHp: 70,
      punchF: 340, punchLevel: 0.55,
      tailDur: 1.15, tailF0: 1100, tailF1: 150, tailLevel: 0.4,
      drive: 4.2, mech: false,
      reflections: [{ t: 0.1, g: 0.4 }, { t: 0.26, g: 0.25 }, { t: 0.47, g: 0.13 }],
    }, o);
    // sub-thump you feel more than hear
    tone(v, { t: v.t0, type: 'sine', f0: 78, f1: 30, dur: 0.3, sweepTime: 0.16, level: 0.5 * (o.volume ?? 1), lp: 160 });
    // wide: a hair-delayed second blast on the opposite side
    const wide = v.gain(0.4 * (o.volume ?? 1));
    wide.connect(v.dest);
    burst(v, { t: v.t0 + 0.008, dur: 0.24, noise: 'white', filter: 'lowpass', f0: 5200, f1: 380, level: 0.5, dest: wide });
  }, Object.assign({}, M, { reverb: 0.62, priority: 9 }));

  engine.define('weapon.rifle', (e, v, o) => gunshot(v, {
    level: 1.0,
    bodyF0: 520, bodyF1: 120, bodyDur: 0.055, bodyLevel: 0.8, bodyLp: 3200,
    crackF0: 13000, crackF1: 1500, crackDur: 0.055, crackLevel: 0.92, crackHp: 300, crackQ: 0.9,
    punchF: 780, punchLevel: 0.35,
    tailDur: 1.6, tailF0: 1700, tailF1: 190, tailLevel: 0.34,
    drive: 3.4, clickLevel: 0.85,
    mechAt: 0.42, mechFreqs: [980, 1870, 3300], mechDecay: 0.09, mechLevel: 0.18,
    reflections: [{ t: 0.14, g: 0.42 }, { t: 0.33, g: 0.28 }, { t: 0.62, g: 0.15 }],
  }, o), Object.assign({}, M, { reverb: 0.75, maxAudible: 480 }));

  engine.define('weapon.assaultRifle', (e, v, o) => gunshot(v, {
    level: 0.9,
    bodyF0: 420, bodyF1: 100, bodyDur: 0.06, bodyLevel: 0.82,
    crackF0: 10500, crackF1: 1150, crackDur: 0.06, crackLevel: 0.78, crackHp: 200,
    punchF: 700, punchLevel: 0.42,
    tailDur: 0.6, tailF0: 1600, tailF1: 240, tailLevel: 0.24,
    drive: 3.0, mechAt: 0.022, mechFreqs: [1450, 2700, 4400], mechLevel: 0.2, casing: true,
    reflections: [{ t: 0.09, g: 0.3 }, { t: 0.22, g: 0.13 }],
  }, o), M);

  engine.define('weapon.smg', (e, v, o) => gunshot(v, {
    level: 0.72,
    bodyF0: 330, bodyF1: 88, bodyDur: 0.05, bodyLevel: 0.7,
    crackF0: 8600, crackF1: 1000, crackDur: 0.05, crackLevel: 0.66,
    punchF: 640, punchLevel: 0.36,
    tailDur: 0.4, tailLevel: 0.18,
    drive: 2.6, mechAt: 0.018, mechLevel: 0.22, casing: true,
    reflections: [{ t: 0.07, g: 0.25 }],
  }, o), M);

  engine.define('weapon.suppressed', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    burst(v, { t, dur: 0.09, noise: 'white', filter: 'lowpass', f0: 3400, f1: 420, level: 0.4 * lv, drive: 1.6 });
    tone(v, { t, type: 'sine', f0: 190, f1: 62, dur: 0.07, level: 0.3 * lv, lp: 900 });
    metalModes(v, { t: t + 0.02, freqs: [1500, 2800, 4200], decay: 0.06, level: 0.3 * lv, spread: 0.06 });
    metalModes(v, { t: t + 0.055, freqs: [1200, 2300], decay: 0.05, level: 0.22 * lv });
  }, Object.assign({}, M, { reverb: 0.18, maxAudible: 90, priority: 7 }));

  // --------------------------------------------------------------- minigun

  engine.define('weapon.minigun.spinup', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? 1.1;
    const lv = o.volume ?? 1;
    // electric motor whine
    for (const [mult, gain] of [[1, 0.28], [1.5, 0.14], [2.02, 0.09], [3.01, 0.05]]) {
      const osc = v.osc({ type: 'sawtooth', freq: 60 * mult, t, dur: dur + 0.1 });
      v.sweep(osc.frequency, { t, from: 58 * mult, to: 430 * mult, time: dur });
      const f = v.filter('bandpass', 1400, 2.2);
      const g = v.gain(0.0001);
      v.env(g.gain, { t, peak: gain * lv, attack: 0.12, hold: dur * 0.8, decay: 0.2 });
      osc.connect(f); f.connect(g); g.connect(v.dest);
    }
    // barrels turning through the air
    const wg = v.gain(1); wg.connect(v.dest);
    const n = v.noise({ type: 'white', t, dur: dur + 0.1 });
    const nf = v.filter('bandpass', 500, 1.1);
    v.sweep(nf.frequency, { t, from: 420, to: 2300, time: dur });
    const ng = v.gain(0.0001);
    v.env(ng.gain, { t, peak: 0.22 * lv, attack: 0.15, hold: dur * 0.75, decay: 0.18 });
    n.connect(nf); nf.connect(ng); ng.connect(wg);
    // mechanical clatter accelerating
    let clatterT = t + 0.1;
    let gap = 0.075;
    while (clatterT < t + dur) {
      metalModes(v, { t: clatterT, freqs: [1700, 3100], decay: 0.02, level: 0.05 * lv, spread: 0.1, exciteDur: 0.0015 });
      gap *= 0.86;
      clatterT += Math.max(0.012, gap);
    }
  }, Object.assign({}, M, { reverb: 0.3, priority: 9 }));

  engine.define('weapon.minigun.loop', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? SUSTAIN;
    const lv = o.volume ?? 1;
    const rate = o.rate ?? 32; // rounds per second

    // Gate: an impulse-train LFO opens a noise gate once per round. This is the
    // difference between "roar" and "a chainsaw".
    const pulse = e.periodic('impulse14', () => {
      const n = 15;
      const real = new Array(n).fill(0);
      const imag = new Array(n).fill(0);
      for (let i = 1; i < n; i++) imag[i] = 1 / Math.pow(i, 0.35);
      return { real, imag };
    });
    const lfo = v.osc({ periodic: pulse, freq: rate, t, dur });
    const lfoShape = v.shaper('hard', 2.4);
    const lfoDepth = v.gain(0.62);
    lfo.connect(lfoShape); lfoShape.connect(lfoDepth);

    const gate = v.gain(0);
    const dc = v.constant({ value: 0.42, t, dur });
    dc.connect(gate.gain);
    lfoDepth.connect(gate.gain);

    const src = v.noise({ type: 'white', t, dur });
    const bp = v.filter('bandpass', 1250, 0.9);
    const drv = v.shaper('tube', 3.2);
    src.connect(bp); bp.connect(gate); gate.connect(drv);

    // continuous roar glues the individual rounds together
    const roar = v.noise({ type: 'brown', t, dur });
    const rlp = v.filter('lowpass', 780, 0.8);
    const rg = v.gain(0.55);
    roar.connect(rlp); rlp.connect(rg); rg.connect(drv);

    // low sub from the barrels
    const sub = v.osc({ type: 'sawtooth', freq: rate * 1.5, t, dur });
    const slp = v.filter('lowpass', 190, 3.5);
    const sg = v.gain(0.3);
    sub.connect(slp); slp.connect(sg); sg.connect(drv);

    const out = v.gain(0.0001);
    v.adsr(out.gain, { t, peak: 0.55 * lv, a: 0.05, d: 0.1, s: 0.92, dur, r: 0.2 });
    drv.connect(out);
    out.connect(v.dest);
  }, Object.assign({}, M, { reverb: 0.4, priority: 10, stealable: false }));

  engine.define('weapon.minigun.spindown', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? 1.9;
    const lv = o.volume ?? 1;
    for (const [mult, gain] of [[1, 0.26], [1.5, 0.13], [2.02, 0.08]]) {
      const osc = v.osc({ type: 'sawtooth', freq: 430 * mult, t, dur: dur + 0.1 });
      v.sweep(osc.frequency, { t, from: 430 * mult, to: 45 * mult, time: dur });
      const f = v.filter('bandpass', 1200, 2.2);
      const g = v.gain(0.0001);
      v.env(g.gain, { t, peak: gain * lv, attack: 0.02, hold: dur * 0.5, decay: dur * 0.5 });
      osc.connect(f); f.connect(g); g.connect(v.dest);
    }
    let ct = t;
    let gap = 0.014;
    while (ct < t + dur) {
      metalModes(v, { t: ct, freqs: [1600, 3000], decay: 0.025, level: 0.05 * lv, spread: 0.12, exciteDur: 0.0015 });
      gap *= 1.16;
      ct += gap;
    }
  }, Object.assign({}, M, { reverb: 0.3, priority: 9 }));

  // ----------------------------------------------------------------- energy

  engine.define('weapon.laser', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const charge = o.charge ?? 0.16;

    // capacitor whine winding up
    const cw = v.osc({ type: 'triangle', freq: 380, t, dur: charge + 0.05 });
    v.sweep(cw.frequency, { t, from: 380, to: 2600, time: charge });
    const cg = v.gain(0.0001);
    v.env(cg.gain, { t, peak: 0.11 * lv, attack: charge * 0.8, decay: 0.03 });
    cw.connect(cg); cg.connect(v.dest);

    const z = t + charge;
    // the zap: two detuned squares falling off a cliff, ring-modulated
    const carrier = v.gain(1);
    for (const [f0, f1, det, g] of [[3200, 180, 0, 0.5], [3170, 176, 12, 0.35]]) {
      const osc = v.osc({ type: 'square', freq: f0, t: z, dur: 0.22, detune: det });
      v.sweep(osc.frequency, { t: z, from: f0, to: f1, time: 0.1 });
      const gg = v.gain(g);
      osc.connect(gg); gg.connect(carrier);
    }
    const ring = v.osc({ type: 'sine', freq: 140, t: z, dur: 0.22 });
    const ringGain = v.gain(0);
    ring.connect(ringGain.gain);
    carrier.connect(ringGain);
    const mix = v.gain(1);
    carrier.connect(mix);
    ringGain.connect(mix);

    const bp = v.filter('bandpass', 2200, 3.2);
    v.sweep(bp.frequency, { t: z, from: 3600, to: 500, time: 0.13 });
    const shape = v.shaper('fold', 1.6);
    const out = v.gain(0.0001);
    v.env(out.gain, { t: z, peak: 0.42 * lv, attack: 0.0008, decay: 0.19 });
    mix.connect(bp); bp.connect(shape); shape.connect(out); out.connect(v.dest);

    click(v, { t: z, dur: 0.004, f0: 4200, f1: 9000, level: 0.35 * lv });
    burst(v, { t: z + 0.004, dur: 0.16, noise: 'white', filter: 'bandpass', f0: 5200, f1: 900, q: 1.6, level: 0.2 * lv });
    // capacitor recharge whine
    const rc = v.osc({ type: 'sine', freq: 2400, t: z + 0.06, dur: 0.5 });
    v.sweep(rc.frequency, { t: z + 0.06, from: 2400, to: 620, time: 0.42 });
    const rg = v.gain(0.0001);
    v.env(rg.gain, { t: z + 0.06, peak: 0.06 * lv, attack: 0.02, decay: 0.42 });
    rc.connect(rg); rg.connect(v.dest);
  }, Object.assign({}, M, { reverb: 0.35, maxAudible: 220 }));

  engine.define('weapon.plasma', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    // wet thump
    tone(v, { t, type: 'sine', f0: 240, f1: 46, dur: 0.32, sweepTime: 0.1, level: 0.6 * lv, lp: 700, drive: 2.4 });
    tone(v, { t, type: 'triangle', f0: 620, f1: 110, dur: 0.16, sweepTime: 0.07, level: 0.28 * lv, lp: 1600 });
    // sizzle: bandpassed noise wobbling under an LFO
    const n = v.noise({ type: 'white', t, dur: 0.55 });
    const bp = v.filter('bandpass', 2400, 2.6);
    const lfo = v.osc({ type: 'sine', freq: 24, t, dur: 0.55 });
    const lg = v.gain(900);
    lfo.connect(lg); lg.connect(bp.frequency);
    v.sweep(bp.frequency, { t, from: 3400, to: 1100, time: 0.5 });
    const ng = v.gain(0.0001);
    v.env(ng.gain, { t, peak: 0.3 * lv, attack: 0.003, decay: 0.5 });
    n.connect(bp); bp.connect(ng); ng.connect(v.dest);
    // the "bloop"
    const bl = v.osc({ type: 'sine', freq: 900, t, dur: 0.2 });
    v.sweep(bl.frequency, { t, from: 900, to: 130, time: 0.16 });
    const bg = v.gain(0.0001);
    v.env(bg.gain, { t, peak: 0.2 * lv, attack: 0.002, decay: 0.18 });
    bl.connect(bg); bg.connect(v.dest);
  }, Object.assign({}, M, { reverb: 0.45, maxAudible: 240 }));

  // ------------------------------------------------------------------ melee

  engine.define('weapon.melee.swing', (e, v, o) => {
    const lv = o.volume ?? 1;
    whoosh(v, { t: v.t0, dur: 0.28, f0: 240, fPeak: 1700 * rand(0.85, 1.2), f1: 220, q: 1.7, level: 0.3 * lv, peakAt: 0.55 });
    whoosh(v, { t: v.t0 + 0.02, dur: 0.22, noise: 'white', f0: 900, fPeak: 4200, f1: 800, q: 2.4, level: 0.12 * lv });
  }, { bus: 'sfx', priority: 5, reverb: 0.2, refDistance: 3, maxAudible: 40 });

  engine.define('weapon.melee.impact', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const surface = o.surface || 'flesh';
    tone(v, { t, type: 'sine', f0: 190, f1: 52, dur: 0.18, sweepTime: 0.05, level: 0.55 * lv, lp: 600, drive: 2 });
    if (surface === 'metal') {
      metalModes(v, { t, freqs: [430, 980, 1870, 3400], decay: 0.5, level: 0.42 * lv, q: 34, spread: 0.06 });
      burst(v, { t, dur: 0.05, filter: 'highpass', f0: 3000, f1: 5000, level: 0.3 * lv });
    } else if (surface === 'wood') {
      metalModes(v, { t, freqs: [260, 620, 1150], decay: 0.09, level: 0.35 * lv, q: 9 });
      burst(v, { t, dur: 0.09, filter: 'bandpass', f0: 1800, f1: 500, q: 1.4, level: 0.3 * lv });
      scatter(v, { t: t + 0.03, count: 4, spread: 0.13, f0: 2600, level: 0.1 * lv });
    } else {
      // flesh: a wet slap, no ring at all
      burst(v, { t, dur: 0.12, noise: 'pink', filter: 'lowpass', f0: 2400, f1: 260, q: 1.1, level: 0.5 * lv, drive: 2.2 });
      burst(v, { t: t + 0.012, dur: 0.19, noise: 'brown', filter: 'lowpass', f0: 900, f1: 150, level: 0.3 * lv });
    }
  }, { bus: 'sfx', priority: 7, reverb: 0.35, refDistance: 4, maxAudible: 80 });

  // ------------------------------------------------------------- malfunctions

  engine.define('weapon.dryfire', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    metalModes(v, { t, freqs: [2100, 3900, 6200], decay: 0.025, level: 0.5 * lv, spread: 0.07, exciteDur: 0.0018 });
    metalModes(v, { t: t + 0.012, freqs: [1400, 2600], decay: 0.02, level: 0.22 * lv, spread: 0.1 });
    // spring
    const sp = v.osc({ type: 'triangle', freq: 1800, t: t + 0.004, dur: 0.09 });
    v.sweep(sp.frequency, { t: t + 0.004, from: 1800, to: 700, time: 0.08 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t: t + 0.004, peak: 0.05 * lv, attack: 0.001, decay: 0.08 });
    sp.connect(g); g.connect(v.dest);
  }, { bus: 'sfx', priority: 6, reverb: 0.18, maxAudible: 30 });

  engine.define('weapon.jam', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    metalModes(v, { t, freqs: [900, 1700, 2900], decay: 0.05, level: 0.4 * lv });
    // grinding scrape
    const n = v.noise({ type: 'white', t: t + 0.02, dur: 0.24, rate: 0.7 });
    const bp = v.filter('bandpass', 1600, 6);
    v.sweep(bp.frequency, { t: t + 0.02, from: 2400, to: 700, time: 0.22 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t: t + 0.02, peak: 0.22 * lv, attack: 0.01, hold: 0.06, decay: 0.16 });
    n.connect(bp); bp.connect(g); g.connect(v.dest);
    metalModes(v, { t: t + 0.26, freqs: [700, 1500], decay: 0.07, level: 0.25 * lv });
  }, { bus: 'sfx', priority: 6, reverb: 0.2, maxAudible: 30 });

  engine.define('weapon.throw', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    // pin / cap coming off, then the arm
    metalModes(v, { t, freqs: [2600, 4400, 6100], decay: 0.018, level: 0.28 * lv, exciteDur: 0.0012 });
    burst(v, { t: t + 0.02, dur: 0.09, noise: 'pink', filter: 'bandpass', f0: 2600, f1: 1200, q: 1.1, level: 0.1 * lv, attack: 0.01 });
    whoosh(v, { t: t + 0.06, dur: 0.26, noise: 'white', f0: 400, fPeak: 2200, f1: 500, q: 2, level: 0.16 * lv, peakAt: 0.4 });
  }, Object.assign({}, M, { reverb: 0.2, priority: 6, maxAudible: 45 }));

  // -------------------------------------------------------------- explosions

  engine.define('combat.explosion', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const size = o.size ?? 1;
    click(v, { t, dur: 0.006, f0: 1800, f1: 7000, level: 0.5 * lv });
    tone(v, { t, type: 'sine', f0: 130 * size, f1: 26, dur: 0.75 * size, sweepTime: 0.4 * size, level: 0.95 * lv, lp: 320, drive: 2.6 });
    tone(v, { t: t + 0.005, type: 'triangle', f0: 380, f1: 60, dur: 0.35, sweepTime: 0.14, level: 0.5 * lv, lp: 900, drive: 3 });
    burst(v, {
      t, dur: 0.34 * size, noise: 'white', filter: 'lowpass',
      f0: 12000, f1: 420, q: 0.9, level: 0.85 * lv, attack: 0.001, drive: 4.5, driveKind: 'hard', hp: 90,
    });
    burst(v, {
      t: t + 0.02, dur: 1.5 * size, noise: 'brown', filter: 'lowpass',
      f0: 900, f1: 90, q: 0.6, level: 0.45 * lv, attack: 0.02,
    });
    scatter(v, { t: t + 0.12, count: 14, spread: 1.3, f0: 2600, level: 0.12 * lv, dur: 0.035 });
    // secondary rumble rolling away
    burst(v, { t: t + 0.35, dur: 1.9, noise: 'brown', filter: 'lowpass', f0: 300, f1: 60, level: 0.2 * lv, attack: 0.25 });
  }, { bus: 'sfx', priority: 12, reverb: 0.85, refDistance: 12, rolloff: 0.6, maxAudible: 900, stealable: false });

  engine.define('combat.explosion.distant', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    burst(v, { t, dur: 0.5, noise: 'brown', filter: 'lowpass', f0: 700, f1: 70, level: 0.4 * lv, attack: 0.02 });
    tone(v, { t, type: 'sine', f0: 68, f1: 24, dur: 1.1, sweepTime: 0.6, level: 0.35 * lv, lp: 180 });
    burst(v, { t: t + 0.3, dur: 2.4, noise: 'brown', filter: 'lowpass', f0: 260, f1: 55, level: 0.22 * lv, attack: 0.4 });
  }, { bus: 'ambience', priority: 10, reverb: 0.9, maxAudible: 2000 });

  engine.define('combat.tinnitus', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? 6.5;
    const lv = o.volume ?? 1;
    for (const [f, g] of [[4180, 1], [6260, 0.45], [2790, 0.3]]) {
      const osc = v.osc({ type: 'sine', freq: f * rand(0.98, 1.02), t, dur: dur + 0.2 });
      const gg = v.gain(0.0001);
      v.env(gg.gain, { t, peak: 0.055 * g * lv, attack: 0.05, hold: dur * 0.25, decay: dur * 0.75 });
      osc.connect(gg); gg.connect(v.dest);
    }
  }, { bus: 'ui', priority: 11, stealable: false });
}

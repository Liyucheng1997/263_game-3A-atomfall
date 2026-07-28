import { burst, tone, metalModes, scatter, rand, chance } from './common.js';

/**
 * Reload mechanics.
 *
 * Weapon *feel* lives here far more than in the gunshot. A reload is a short
 * choreography of metal-on-metal events with slightly different resonances and
 * human-imperfect timing. Every click below is the same primitive (a struck
 * bar with 3-4 modes) at a different pitch, decay and brightness — which is
 * exactly what the real thing is.
 */

/** One metallic event with random personality. */
function clack(v, t, o = {}) {
  const p = o.pitch ?? rand(0.92, 1.09);
  metalModes(v, {
    t,
    freqs: (o.freqs || [1150, 2280, 3760, 5400]).map((f) => f * p),
    decay: o.decay ?? 0.05,
    level: o.level ?? 0.35,
    q: o.q ?? 24,
    spread: 0.05,
    exciteDur: o.exciteDur ?? 0.0025,
  });
  if (o.thud) {
    tone(v, { t, type: 'sine', f0: (o.thudF ?? 140) * p, f1: (o.thudF ?? 140) * 0.5, dur: o.thudDur ?? 0.07, level: o.thud, lp: 400 });
  }
  if (o.body) {
    burst(v, { t, dur: o.bodyDur ?? 0.03, filter: 'bandpass', f0: 700 * p, f1: 380, q: 1.6, level: o.body });
  }
}

/** Sliding metal — a magazine leaving a well, a bolt travelling. */
function scrape(v, t, o = {}) {
  const dur = o.dur ?? 0.11;
  const n = v.noise({ type: 'white', t, dur: dur + 0.03, rate: o.rate ?? rand(0.75, 1.15) });
  const bp = v.filter('bandpass', o.f0 ?? 2200, o.q ?? 5.5);
  v.sweep(bp.frequency, { t, from: o.f0 ?? 2200, to: o.f1 ?? 1100, time: dur });
  const g = v.gain(0.0001);
  v.env(g.gain, { t, peak: o.level ?? 0.13, attack: o.attack ?? 0.008, hold: dur * 0.4, decay: dur * 0.6 });
  n.connect(bp); bp.connect(g); g.connect(v.dest);
  // grain: sliding metal is not smooth
  scatter(v, { t, count: o.grains ?? 6, spread: dur, f0: 3200, level: (o.level ?? 0.13) * 0.4, dur: 0.008, ordered: true });
}

/** Coil spring tension. */
function spring(v, t, o = {}) {
  const dur = o.dur ?? 0.1;
  const osc = v.osc({ type: 'triangle', freq: o.f0 ?? 2100, t, dur: dur + 0.02 });
  v.sweep(osc.frequency, { t, from: o.f0 ?? 2100, to: o.f1 ?? 800, time: dur });
  const bp = v.filter('bandpass', 1800, 4);
  const g = v.gain(0.0001);
  v.env(g.gain, { t, peak: o.level ?? 0.05, attack: 0.002, decay: dur });
  osc.connect(bp); bp.connect(g); g.connect(v.dest);
}

export function registerReload(engine) {
  const M = { bus: 'sfx', priority: 6, reverb: 0.2, refDistance: 3, maxAudible: 45 };

  engine.define('reload.magRelease', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    clack(v, t, { freqs: [1900, 3400, 5100], decay: 0.028, level: 0.4 * lv, body: 0.08 * lv });
    spring(v, t + 0.006, { level: 0.045 * lv, f0: 2400, f1: 1100, dur: 0.07 });
  }, M);

  engine.define('reload.magOut', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    scrape(v, t, { dur: 0.13, f0: 2600, f1: 1200, level: 0.15 * lv });
    clack(v, t + 0.12, { freqs: [820, 1620, 2700], decay: 0.07, level: 0.28 * lv, thud: 0.12 * lv, thudF: 160 });
    if (chance(0.5)) clack(v, t + rand(0.28, 0.42), { freqs: [1500, 2700, 4200], decay: 0.05, level: 0.1 * lv });
  }, M);

  engine.define('reload.magIn', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    scrape(v, t, { dur: 0.07, f0: 1800, f1: 2600, level: 0.09 * lv, grains: 3 });
    clack(v, t + 0.07, { freqs: [560, 1180, 2200, 3600], decay: 0.1, level: 0.5 * lv, thud: 0.3 * lv, thudF: 120, thudDur: 0.1, body: 0.12 * lv });
    clack(v, t + 0.105, { freqs: [2200, 4100, 6000], decay: 0.03, level: 0.24 * lv, pitch: rand(0.95, 1.05) });
  }, M);

  engine.define('reload.bolt', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    // pull back
    scrape(v, t, { dur: 0.1, f0: 2900, f1: 1500, level: 0.14 * lv, grains: 7 });
    clack(v, t + 0.1, { freqs: [980, 1900, 3200], decay: 0.045, level: 0.3 * lv });
    spring(v, t + 0.1, { level: 0.05 * lv, f0: 1500, f1: 2600, dur: 0.09 });
    // release — the loud one
    clack(v, t + 0.23, { freqs: [740, 1520, 2900, 4600], decay: 0.085, level: 0.6 * lv, thud: 0.2 * lv, thudF: 150, body: 0.15 * lv });
  }, M);

  engine.define('reload.chargingHandle', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    scrape(v, t, { dur: 0.14, f0: 3200, f1: 1400, level: 0.16 * lv, grains: 9 });
    clack(v, t + 0.145, { freqs: [1050, 2050, 3400], decay: 0.05, level: 0.35 * lv });
    clack(v, t + 0.26, { freqs: [680, 1420, 2700, 4300], decay: 0.09, level: 0.62 * lv, thud: 0.22 * lv });
  }, M);

  engine.define('reload.shellInsert', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    // brass-on-steel: softer, woodier than a bolt
    scrape(v, t, { dur: 0.06, f0: 3400, f1: 2000, level: 0.08 * lv, grains: 4 });
    clack(v, t + 0.06, { freqs: [1320, 2480, 3900], decay: 0.035, level: 0.26 * lv, body: 0.1 * lv, pitch: rand(0.9, 1.12) });
    tone(v, { t: t + 0.06, type: 'sine', f0: 210, f1: 90, dur: 0.05, level: 0.08 * lv, lp: 500 });
  }, M);

  engine.define('reload.pump', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    scrape(v, t, { dur: 0.09, f0: 2200, f1: 1100, level: 0.15 * lv, grains: 5 });
    clack(v, t + 0.09, { freqs: [620, 1300, 2400], decay: 0.07, level: 0.45 * lv, thud: 0.18 * lv });
    // spent shell hitting the ground
    metalModes(v, { t: t + rand(0.28, 0.4), freqs: [1900, 2900, 4300], decay: 0.06, level: 0.07 * lv, spread: 0.15 });
    scrape(v, t + 0.16, { dur: 0.08, f0: 1400, f1: 2400, level: 0.1 * lv, grains: 4 });
    clack(v, t + 0.24, { freqs: [800, 1700, 3000], decay: 0.06, level: 0.4 * lv, thud: 0.14 * lv });
  }, M);

  engine.define('reload.cylinder', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    // swing out
    scrape(v, t, { dur: 0.09, f0: 2400, f1: 1600, level: 0.09 * lv, grains: 4 });
    clack(v, t + 0.09, { freqs: [1400, 2600, 4000], decay: 0.04, level: 0.22 * lv });
    // ratchet — six evenly-spaced ticks with rising pitch
    for (let i = 0; i < 6; i++) {
      clack(v, t + 0.18 + i * 0.055 + rand(-0.006, 0.006), {
        freqs: [2400, 4300, 6100], decay: 0.016, level: 0.16 * lv, pitch: 1 + i * 0.018, exciteDur: 0.0012,
      });
    }
    // snap shut
    clack(v, t + 0.56, { freqs: [700, 1500, 2800, 4200], decay: 0.09, level: 0.55 * lv, thud: 0.2 * lv, body: 0.14 * lv });
  }, M);

  /** Fallback: a plausible full reload for weapons we have no phase data for. */
  engine.define('reload.generic', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    clack(v, t, { freqs: [1900, 3400, 5100], decay: 0.028, level: 0.35 * lv });
    scrape(v, t + 0.05, { dur: 0.13, f0: 2600, f1: 1200, level: 0.13 * lv });
    clack(v, t + 0.19, { freqs: [820, 1620, 2700], decay: 0.07, level: 0.25 * lv, thud: 0.1 * lv });
    scrape(v, t + 0.55, { dur: 0.07, f0: 1800, f1: 2600, level: 0.08 * lv, grains: 3 });
    clack(v, t + 0.63, { freqs: [560, 1180, 2200, 3600], decay: 0.1, level: 0.45 * lv, thud: 0.26 * lv, body: 0.12 * lv });
    clack(v, t + 0.9, { freqs: [740, 1520, 2900], decay: 0.08, level: 0.5 * lv, thud: 0.16 * lv });
  }, Object.assign({}, M, { priority: 7 }));

  engine.define('weapon.holster', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    burst(v, { t, dur: 0.16, noise: 'pink', filter: 'bandpass', f0: 2800, f1: 900, q: 1.2, level: 0.1 * lv });
    clack(v, t + 0.08, { freqs: [900, 1800, 3100], decay: 0.05, level: 0.16 * lv, thud: 0.07 * lv });
  }, Object.assign({}, M, { maxAudible: 25 }));

  engine.define('weapon.draw', (e, v, o) => {
    const t = v.t0; const lv = o.volume ?? 1;
    scrape(v, t, { dur: 0.13, f0: 1600, f1: 3000, level: 0.1 * lv, grains: 5 });
    clack(v, t + 0.14, { freqs: [1100, 2200, 3700], decay: 0.05, level: 0.24 * lv });
    clack(v, t + 0.2, { freqs: [1800, 3300], decay: 0.03, level: 0.14 * lv });
  }, Object.assign({}, M, { maxAudible: 25 }));
}

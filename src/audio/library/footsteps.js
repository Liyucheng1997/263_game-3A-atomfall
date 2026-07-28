import { burst, tone, metalModes, scatter, rand, chance, clamp } from './common.js';

/**
 * Footsteps.
 *
 * Two rules make synthesised footsteps stop sounding like a drum machine:
 *
 *   1. Never the same twice. Pitch, level, grain count, grain timing and the
 *      chance of a scuff or a clank are all rolled per step.
 *   2. Stance changes the *spectrum*, not the fader. A crouched step is not a
 *      quiet walk — it is a walk with the top two octaves taken off and the
 *      cloth layer left in.
 *
 * PlayerController emits intensity 0.35 (crouch) / 0.7 (walk) / 1.0 (sprint).
 */

const SURFACES = {
  dirt: {
    scuffF0: 2600, scuffF1: 400, scuffDur: 0.085, scuffLevel: 0.34, noise: 'pink',
    thudF: 92, thudLevel: 0.3, thudDur: 0.075, grains: 3, grainF: 1500, grainLevel: 0.05,
  },
  sand: {
    scuffF0: 4200, scuffF1: 1500, scuffDur: 0.15, scuffLevel: 0.3, noise: 'white', q: 0.7, filter: 'bandpass',
    thudF: 78, thudLevel: 0.14, thudDur: 0.06, grains: 2, grainF: 2600, grainLevel: 0.03,
  },
  gravel: {
    scuffF0: 3400, scuffF1: 900, scuffDur: 0.1, scuffLevel: 0.28, noise: 'white',
    thudF: 96, thudLevel: 0.2, thudDur: 0.06, grains: 9, grainF: 3000, grainLevel: 0.16, grainSpread: 0.085,
  },
  asphalt: {
    scuffF0: 5200, scuffF1: 700, scuffDur: 0.06, scuffLevel: 0.3, noise: 'white',
    thudF: 120, thudLevel: 0.26, thudDur: 0.05, grains: 2, grainF: 3600, grainLevel: 0.05,
    modes: [420, 980], modeDecay: 0.035, modeLevel: 0.07, modeQ: 5,
  },
  metal: {
    scuffF0: 6000, scuffF1: 1400, scuffDur: 0.05, scuffLevel: 0.26, noise: 'white',
    thudF: 130, thudLevel: 0.2, thudDur: 0.05, grains: 2, grainF: 4200, grainLevel: 0.06,
    modes: [318, 742, 1540, 2870], modeDecay: 0.34, modeLevel: 0.3, modeQ: 22, modeFalloff: 0.7,
  },
  wood: {
    scuffF0: 3600, scuffF1: 700, scuffDur: 0.06, scuffLevel: 0.24, noise: 'pink',
    thudF: 108, thudLevel: 0.26, thudDur: 0.07, grains: 2, grainF: 2600, grainLevel: 0.04,
    modes: [176, 388, 720, 1240], modeDecay: 0.12, modeLevel: 0.26, modeQ: 8, modeFalloff: 0.58,
  },
  rubble: {
    scuffF0: 3800, scuffF1: 800, scuffDur: 0.11, scuffLevel: 0.3, noise: 'white',
    thudF: 88, thudLevel: 0.24, thudDur: 0.07, grains: 11, grainF: 2400, grainLevel: 0.18, grainSpread: 0.12,
    modes: [260, 610], modeDecay: 0.05, modeLevel: 0.08, modeQ: 6,
  },
  water: {
    scuffF0: 1200, scuffF1: 3600, scuffDur: 0.17, scuffLevel: 0.34, noise: 'white', filter: 'bandpass', q: 0.8,
    thudF: 70, thudLevel: 0.12, thudDur: 0.08, grains: 4, grainF: 1800, grainLevel: 0.06, splash: true,
  },
  grass: {
    scuffF0: 3800, scuffF1: 1200, scuffDur: 0.11, scuffLevel: 0.22, noise: 'white', filter: 'bandpass', q: 0.6,
    thudF: 84, thudLevel: 0.2, thudDur: 0.07, grains: 4, grainF: 3400, grainLevel: 0.05,
  },
  ash: {
    scuffF0: 3000, scuffF1: 700, scuffDur: 0.13, scuffLevel: 0.24, noise: 'pink', filter: 'bandpass', q: 0.6,
    thudF: 74, thudLevel: 0.16, thudDur: 0.07, grains: 3, grainF: 2000, grainLevel: 0.03,
  },
};
SURFACES.irradiated = SURFACES.ash;
SURFACES.concrete = SURFACES.asphalt;
SURFACES.stone = SURFACES.asphalt;

export function surfaceKey(s) {
  return SURFACES[s] ? s : 'dirt';
}

function step(v, key, o) {
  const cfg = SURFACES[key] || SURFACES.dirt;
  const t = v.t0;
  const intensity = clamp(o.intensity ?? 0.7, 0.15, 1.4);
  const lv = (o.volume ?? 1) * (0.35 + intensity * 0.85);
  const p = rand(0.86, 1.16);

  // Stance shapes the spectrum. Crouching removes air, sprinting adds slam.
  const crouch = intensity < 0.5;
  const sprint = intensity > 0.88;
  const bright = crouch ? 0.42 : sprint ? 1.22 : 1;

  burst(v, {
    t, dur: cfg.scuffDur * rand(0.85, 1.2), noise: cfg.noise || 'white',
    filter: cfg.filter || 'lowpass',
    f0: cfg.scuffF0 * p * bright, f1: cfg.scuffF1 * p * (crouch ? 0.7 : 1), q: cfg.q ?? 1,
    level: cfg.scuffLevel * lv * (crouch ? 0.75 : 1), attack: 0.001,
  });

  tone(v, {
    t, type: 'sine', f0: cfg.thudF * p, f1: cfg.thudF * 0.45 * p,
    dur: cfg.thudDur * (sprint ? 1.25 : 1), sweepTime: cfg.thudDur * 0.5,
    level: cfg.thudLevel * lv * (sprint ? 1.3 : 1), lp: 420,
  });

  if (cfg.modes) {
    metalModes(v, {
      t, freqs: cfg.modes.map((f) => f * p), decay: cfg.modeDecay * (crouch ? 0.6 : 1),
      level: cfg.modeLevel * lv, q: cfg.modeQ ?? 18, spread: 0.06, decayFalloff: cfg.modeFalloff ?? 0.68,
    });
  }

  if (cfg.grains) {
    scatter(v, {
      t: t + 0.004, count: Math.max(1, Math.round(cfg.grains * (sprint ? 1.4 : crouch ? 0.5 : 1))),
      spread: cfg.grainSpread ?? 0.05, f0: cfg.grainF * bright, level: cfg.grainLevel * lv, dur: 0.012,
    });
  }

  if (cfg.splash) {
    for (let i = 0; i < 4; i++) {
      const bt = t + rand(0.01, 0.13);
      const osc = v.osc({ type: 'sine', freq: rand(600, 1600), t: bt, dur: 0.05 });
      v.sweep(osc.frequency, { t: bt, from: rand(600, 1600), to: rand(1800, 3400), time: 0.04 });
      const g = v.gain(0.0001);
      v.env(g.gain, { t: bt, peak: rand(0.03, 0.08) * lv, attack: 0.002, decay: 0.045 });
      osc.connect(g); g.connect(v.dest);
    }
  }

  // --------------------------------------------------------------- foley layers

  // Cloth: quiet, always there, and the reason crouching sounds like a person.
  burst(v, {
    t: t + rand(0.005, 0.03), dur: rand(0.07, 0.13), noise: 'pink',
    filter: 'bandpass', f0: rand(2400, 4200), f1: rand(1200, 2000), q: 0.8,
    level: (crouch ? 0.075 : 0.045) * lv, attack: 0.008,
  });

  // Webbing, buckles, a canteen. Not every step.
  if (chance(o.armour ?? (sprint ? 0.55 : 0.3))) {
    metalModes(v, {
      t: t + rand(0.01, 0.06), freqs: [rand(1700, 2600), rand(3200, 4400), rand(5200, 6800)],
      decay: rand(0.02, 0.06), level: rand(0.04, 0.1) * lv, q: 20, exciteDur: 0.0014,
    });
  }

  if (o.powerArmor) powerArmorLayer(v, t, lv);
}

/** T-45 style: hydraulic servo, a big steel foot, and a lot of mass. */
function powerArmorLayer(v, t, lv) {
  // servo whine dropping as the leg settles
  const s = v.osc({ type: 'sawtooth', freq: 520, t: t - 0.02 < 0 ? t : t - 0.02, dur: 0.3 });
  v.sweep(s.frequency, { t, from: 620, to: 150, time: 0.22 });
  const sf = v.filter('bandpass', 900, 4.5);
  const sg = v.gain(0.0001);
  v.env(sg.gain, { t, peak: 0.13 * lv, attack: 0.01, hold: 0.06, decay: 0.2 });
  s.connect(sf); sf.connect(sg); sg.connect(v.dest);

  // hydraulic hiss
  burst(v, { t: t + 0.02, dur: 0.28, noise: 'white', filter: 'bandpass', f0: 5200, f1: 2600, q: 1.1, level: 0.07 * lv, attack: 0.02 });

  // the foot itself
  tone(v, { t, type: 'sine', f0: 62, f1: 30, dur: 0.28, sweepTime: 0.1, level: 0.5 * lv, lp: 220, drive: 2.2 });
  metalModes(v, { t, freqs: [190, 430, 890, 1620], decay: 0.4, level: 0.3 * lv, q: 16, spread: 0.05, decayFalloff: 0.66 });
}

export function registerFootsteps(engine) {
  const M = { bus: 'sfx', priority: 3, reverb: 0.22, refDistance: 2, rolloff: 2.2, maxAudible: 45 };

  for (const key of Object.keys(SURFACES)) {
    engine.define(`footstep.${key}`, (e, v, o) => step(v, key, o), M);
  }

  engine.define('player.jump', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    burst(v, { t, dur: 0.1, noise: 'pink', filter: 'lowpass', f0: 2600, f1: 500, level: 0.22 * lv });
    burst(v, { t: t + 0.02, dur: 0.22, noise: 'pink', filter: 'bandpass', f0: 3200, f1: 1600, q: 0.8, level: 0.07 * lv, attack: 0.02 });
    // exertion — a breath, not a grunt
    burst(v, { t: t + 0.01, dur: 0.2, noise: 'white', filter: 'bandpass', f0: 900, f1: 500, q: 1.6, level: 0.06 * lv, attack: 0.03 });
  }, M);

  engine.define('player.land', (e, v, o) => {
    const t = v.t0;
    const impact = clamp(o.impact ?? 0.4, 0, 1.4);
    const lv = (o.volume ?? 1) * (0.5 + impact);
    const key = surfaceKey(o.surface);
    step(v, key, { intensity: 0.75 + impact * 0.5, volume: lv * 0.9, armour: 0.8, powerArmor: o.powerArmor });
    tone(v, { t, type: 'sine', f0: 74, f1: 32, dur: 0.22, sweepTime: 0.08, level: 0.42 * lv, lp: 260, drive: 2 });
    if (impact > 0.55) {
      burst(v, { t: t + 0.01, dur: 0.3, noise: 'brown', filter: 'lowpass', f0: 900, f1: 160, level: 0.2 * lv, attack: 0.004 });
      // knees
      burst(v, { t: t + 0.03, dur: 0.22, noise: 'white', filter: 'bandpass', f0: 700, f1: 380, q: 2.2, level: 0.09 * lv, attack: 0.02 });
    }
  }, Object.assign({}, M, { priority: 5, reverb: 0.3 }));

  engine.define('foley.cloth', (e, v, o) => {
    burst(v, {
      t: v.t0, dur: rand(0.09, 0.17), noise: 'pink', filter: 'bandpass',
      f0: rand(2600, 4400), f1: rand(1100, 1900), q: 0.8, level: 0.09 * (o.volume ?? 1), attack: 0.01,
    });
  }, Object.assign({}, M, { priority: 2, maxAudible: 12 }));

  engine.define('foley.armorClank', (e, v, o) => {
    metalModes(v, {
      t: v.t0, freqs: [rand(1500, 2400), rand(3000, 4200), rand(5000, 6400)],
      decay: rand(0.04, 0.1), level: 0.18 * (o.volume ?? 1), q: 22, spread: 0.08,
    });
  }, Object.assign({}, M, { priority: 3, maxAudible: 25 }));

  engine.define('foley.servo', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const dur = o.duration ?? 0.45;
    const s = v.osc({ type: 'sawtooth', freq: 240, t, dur: dur + 0.05 });
    v.sweep(s.frequency, { t, from: o.f0 ?? 240, to: o.f1 ?? 640, time: dur * 0.6 });
    const f = v.filter('bandpass', 1100, 5);
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.11 * lv, attack: 0.02, hold: dur * 0.5, decay: dur * 0.5 });
    s.connect(f); f.connect(g); g.connect(v.dest);
    burst(v, { t, dur, noise: 'white', filter: 'bandpass', f0: 4600, f1: 2800, q: 1.2, level: 0.05 * lv, attack: 0.03 });
  }, Object.assign({}, M, { priority: 4, maxAudible: 30 }));
}

import { burst, tone, click, metalModes, scatter, rand, chance } from './common.js';

/**
 * Bullet impacts by surface.
 *
 * Every one is: a hard transient (the bullet arriving) + a material response
 * (what the surface does about it) + debris. The material response is the only
 * part that changes, and it is what the player actually reads.
 */

/**
 * Impact "size". Larger = deeper and slower; patches divide their mode
 * frequencies by it and multiply level by it. COMBAT sends a raw 0.5..1.0
 * calibre figure, which we widen into something the ear can actually hear.
 */
const CALIBRE = (c) => {
  if (typeof c === 'number' && Number.isFinite(c)) return 0.55 + Math.max(0.2, Math.min(1.6, c)) * 0.72;
  return { light: 0.8, medium: 1, heavy: 1.35, shotgun: 1.25, energy: 0.9 }[c] ?? 1;
};

export function registerImpacts(engine) {
  const M = { bus: 'sfx', priority: 5, reverb: 0.35, refDistance: 4, rolloff: 1.3, maxAudible: 110 };

  engine.define('impact.metal', (e, v, o) => {
    const t = v.t0;
    const c = CALIBRE(o.caliber);
    const lv = (o.volume ?? 1) * c;
    click(v, { t, dur: 0.003, f0: 3200, f1: 9000, level: 0.55 * lv });
    metalModes(v, {
      t, freqs: [640 / c, 1490 / c, 2870 / c, 4610 / c, 7100 / c],
      decay: 0.32 * c, level: 0.45 * lv, q: 30, spread: 0.09, decayFalloff: 0.74,
    });
    burst(v, { t, dur: 0.045, filter: 'highpass', f0: 2600, f1: 4200, level: 0.3 * lv });
    tone(v, { t, type: 'sine', f0: 220 / c, f1: 90, dur: 0.09, level: 0.16 * lv, lp: 500 });

    // Ricochet: a pitch-swept whine flying off into the distance. Not every
    // round — when it happens it should feel like luck.
    if (chance(o.ricochet ?? 0.45)) {
      const rt = t + 0.012;
      const dur = rand(0.35, 0.7);
      const f0 = rand(1900, 3400);
      const osc = v.osc({ type: 'sawtooth', freq: f0, t: rt, dur: dur + 0.05 });
      v.sweep(osc.frequency, { t: rt, from: f0, to: f0 * rand(0.22, 0.4), time: dur });
      const vib = v.osc({ type: 'sine', freq: rand(9, 17), t: rt, dur: dur + 0.05 });
      const vg = v.gain(rand(25, 70));
      vib.connect(vg); vg.connect(osc.detune);
      const bp = v.filter('bandpass', f0, 7);
      v.sweep(bp.frequency, { t: rt, from: f0, to: f0 * 0.3, time: dur });
      const g = v.gain(0.0001);
      v.env(g.gain, { t: rt, peak: 0.2 * lv, attack: 0.004, hold: dur * 0.15, decay: dur * 0.85 });
      osc.connect(bp); bp.connect(g); g.connect(v.dest);
    }
  }, M);

  engine.define('impact.concrete', (e, v, o) => {
    const t = v.t0;
    const c = CALIBRE(o.caliber);
    const lv = (o.volume ?? 1) * c;
    click(v, { t, dur: 0.004, f0: 2200, f1: 6500, level: 0.5 * lv });
    // the crack
    burst(v, { t, dur: 0.075 * c, noise: 'white', filter: 'lowpass', f0: 9000, f1: 900, q: 1.4, level: 0.55 * lv, drive: 2.4, driveKind: 'hard' });
    // masonry body
    tone(v, { t, type: 'triangle', f0: 330 / c, f1: 110, dur: 0.1, sweepTime: 0.04, level: 0.3 * lv, lp: 1200 });
    // dust and grit falling away
    burst(v, { t: t + 0.02, dur: 0.36, noise: 'pink', filter: 'bandpass', f0: 3600, f1: 1600, q: 0.9, level: 0.09 * lv, attack: 0.02 });
    scatter(v, { t: t + 0.05, count: 7, spread: 0.3, f0: 2400, level: 0.11 * lv, dur: 0.016 });
  }, M);

  engine.define('impact.wood', (e, v, o) => {
    const t = v.t0;
    const c = CALIBRE(o.caliber);
    const lv = (o.volume ?? 1) * c;
    click(v, { t, dur: 0.003, f0: 1800, f1: 5000, level: 0.4 * lv });
    // hollow body — low Q modes, wood does not ring
    metalModes(v, { t, freqs: [230 / c, 540 / c, 1010 / c, 1780 / c], decay: 0.08, level: 0.42 * lv, q: 7, decayFalloff: 0.6 });
    burst(v, { t, dur: 0.06, noise: 'white', filter: 'bandpass', f0: 2600, f1: 800, q: 1.1, level: 0.35 * lv });
    // splinters
    scatter(v, { t: t + 0.015, count: 6, spread: 0.16, f0: 3800, q: 5, level: 0.13 * lv, dur: 0.012 });
  }, M);

  engine.define('impact.dirt', (e, v, o) => {
    const t = v.t0;
    const c = CALIBRE(o.caliber);
    const lv = (o.volume ?? 1) * c;
    burst(v, { t, dur: 0.12 * c, noise: 'brown', filter: 'lowpass', f0: 2200, f1: 200, q: 1.2, level: 0.5 * lv, attack: 0.001 });
    tone(v, { t, type: 'sine', f0: 160 / c, f1: 58, dur: 0.11, sweepTime: 0.05, level: 0.3 * lv, lp: 400 });
    scatter(v, { t: t + 0.03, count: 5, spread: 0.22, f0: 1400, level: 0.07 * lv, dur: 0.02 });
  }, M);

  engine.define('impact.sand', (e, v, o) => {
    const t = v.t0;
    const lv = (o.volume ?? 1) * CALIBRE(o.caliber);
    burst(v, { t, dur: 0.16, noise: 'pink', filter: 'bandpass', f0: 3200, f1: 900, q: 0.7, level: 0.35 * lv, attack: 0.002 });
    burst(v, { t: t + 0.01, dur: 0.24, noise: 'white', filter: 'highpass', f0: 2600, f1: 4200, level: 0.1 * lv, attack: 0.02 });
  }, M);

  engine.define('impact.glass', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    click(v, { t, dur: 0.002, f0: 4000, f1: 11000, level: 0.5 * lv });
    burst(v, { t, dur: 0.05, filter: 'highpass', f0: 3800, f1: 6500, level: 0.4 * lv });
    // the pane letting go
    for (let i = 0; i < 9; i++) {
      metalModes(v, {
        t: t + rand(0.004, 0.09),
        freqs: [rand(2600, 5200), rand(5200, 8200), rand(8200, 11000)],
        decay: rand(0.05, 0.22), level: rand(0.06, 0.16) * lv, q: 40, exciteDur: 0.0012,
      });
    }
    // shards hitting the floor afterwards
    for (let i = 0; i < 14; i++) {
      metalModes(v, {
        t: t + rand(0.12, 0.85), freqs: [rand(3200, 7000), rand(7000, 10500)],
        decay: rand(0.02, 0.07), level: rand(0.02, 0.07) * lv, q: 36, exciteDur: 0.001,
      });
    }
  }, Object.assign({}, M, { priority: 6, reverb: 0.45 }));

  engine.define('impact.flesh', (e, v, o) => {
    const t = v.t0;
    const c = CALIBRE(o.caliber);
    const lv = (o.volume ?? 1) * c;
    // no ring, no crack — just wet mass
    burst(v, { t, dur: 0.085, noise: 'pink', filter: 'lowpass', f0: 3000, f1: 260, q: 1.6, level: 0.5 * lv, drive: 2.2 });
    tone(v, { t, type: 'sine', f0: 170 / c, f1: 52, dur: 0.14, sweepTime: 0.05, level: 0.35 * lv, lp: 420, drive: 2 });
    // squelch: a bandpass sliding down
    burst(v, { t: t + 0.02, dur: 0.16, noise: 'brown', filter: 'bandpass', f0: 900, f1: 220, q: 2.4, level: 0.2 * lv, attack: 0.006 });
    if (o.crit) {
      burst(v, { t: t + 0.03, dur: 0.4, noise: 'brown', filter: 'lowpass', f0: 1400, f1: 180, level: 0.3 * lv, attack: 0.01, drive: 3 });
      scatter(v, { t: t + 0.05, count: 6, spread: 0.3, f0: 700, q: 1.6, level: 0.12 * lv, dur: 0.05 });
    }
  }, Object.assign({}, M, { reverb: 0.25 }));

  engine.define('impact.water', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    burst(v, { t, dur: 0.14, noise: 'white', filter: 'bandpass', f0: 1400, f1: 3600, q: 0.8, level: 0.35 * lv, attack: 0.002 });
    // bubbles
    for (let i = 0; i < 5; i++) {
      const bt = t + rand(0.01, 0.22);
      const osc = v.osc({ type: 'sine', freq: rand(500, 1500), t: bt, dur: 0.06 });
      v.sweep(osc.frequency, { t: bt, from: rand(500, 1500), to: rand(1400, 3200), time: 0.05 });
      const g = v.gain(0.0001);
      v.env(g.gain, { t: bt, peak: rand(0.04, 0.11) * lv, attack: 0.002, decay: 0.05 });
      osc.connect(g); g.connect(v.dest);
    }
    burst(v, { t: t + 0.04, dur: 0.3, noise: 'pink', filter: 'highpass', f0: 1800, f1: 3000, level: 0.08 * lv, attack: 0.03 });
  }, M);

  engine.define('impact.energy', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    burst(v, { t, dur: 0.09, noise: 'white', filter: 'bandpass', f0: 4200, f1: 1200, q: 2.2, level: 0.32 * lv, drive: 2.6 });
    const osc = v.osc({ type: 'square', freq: 1800, t, dur: 0.14 });
    v.sweep(osc.frequency, { t, from: 1800, to: 220, time: 0.11 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.22 * lv, attack: 0.001, decay: 0.13 });
    const f = v.filter('bandpass', 1600, 3);
    osc.connect(f); f.connect(g); g.connect(v.dest);
    burst(v, { t: t + 0.02, dur: 0.35, noise: 'white', filter: 'bandpass', f0: 3200, f1: 2000, q: 1.6, level: 0.09 * lv, attack: 0.01 });
  }, M);
}

/** Maps whatever COMBAT hands us onto a patch id. */
export function impactIdFor(surface) {
  switch (surface) {
    case 'metal': case 'steel': case 'car': case 'vehicle': return 'impact.metal';
    case 'concrete': case 'stone': case 'brick': case 'rubble': case 'asphalt': return 'impact.concrete';
    case 'wood': case 'plank': case 'crate': return 'impact.wood';
    case 'dirt': case 'ash': case 'grass': case 'irradiated': return 'impact.dirt';
    case 'sand': case 'gravel': return 'impact.sand';
    case 'glass': case 'window': return 'impact.glass';
    case 'flesh': case 'body': case 'ghoul': case 'creature': return 'impact.flesh';
    case 'water': return 'impact.water';
    case 'energy': case 'plasma': case 'shield': return 'impact.energy';
    default: return 'impact.dirt';
  }
}

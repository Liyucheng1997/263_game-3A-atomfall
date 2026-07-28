import { burst, tone, click, metalModes, whoosh, rand, chance } from './common.js';
import { mtof } from '../synth/rng.js';

/**
 * Interface sounds.
 *
 * The Pip-Boy is a vacuum-tube CRT bolted to your forearm, so nothing here is a
 * clean digital beep: every confirmation is a relay, every toggle is a real
 * sprung switch, and the level-up chime is a struck bell recorded through a
 * cheap amplifier.
 */

/** Struck-bell partial stack — inharmonic on purpose. */
function bell(v, t, freq, level, decay, dest) {
  const partials = [
    [1, 1, 1], [2.01, 0.42, 0.72], [2.99, 0.28, 0.55], [4.21, 0.16, 0.4], [5.43, 0.1, 0.3], [8.1, 0.05, 0.2],
  ];
  for (const [mult, amp, dm] of partials) {
    const osc = v.osc({ type: 'sine', freq: freq * mult, t, dur: decay * dm + 0.1 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: level * amp, attack: 0.002, decay: decay * dm });
    osc.connect(g); g.connect(dest || v.dest);
  }
  // striker
  burst(v, { t, dur: 0.01, filter: 'bandpass', f0: freq * 6, f1: freq * 3, q: 2, level: level * 0.5, dest });
}

export function registerUi(engine) {
  const M = { bus: 'ui', priority: 9, reverb: 0 };

  engine.define('ui.tab', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    metalModes(v, { t, freqs: [2400, 4100, 6300], decay: 0.018, level: 0.3 * lv, q: 18, exciteDur: 0.0012, spread: 0.04 });
    burst(v, { t, dur: 0.012, filter: 'bandpass', f0: 1200, f1: 700, q: 1.6, level: 0.14 * lv });
    tone(v, { t, type: 'sine', f0: 320, f1: 190, dur: 0.03, level: 0.08 * lv, lp: 800 });
  }, M);

  engine.define('ui.select', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    metalModes(v, { t, freqs: [1800, 3400], decay: 0.014, level: 0.22 * lv, exciteDur: 0.001 });
    const osc = v.osc({ type: 'square', freq: 1320, t, dur: 0.05 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.06 * lv, attack: 0.002, decay: 0.04 });
    const f = v.filter('bandpass', 1600, 3);
    osc.connect(f); f.connect(g); g.connect(v.dest);
  }, M);

  engine.define('ui.back', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    metalModes(v, { t, freqs: [1400, 2600], decay: 0.02, level: 0.2 * lv });
    const osc = v.osc({ type: 'square', freq: 900, t, dur: 0.06 });
    v.sweep(osc.frequency, { t, from: 900, to: 520, time: 0.05 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.06 * lv, attack: 0.002, decay: 0.05 });
    const f = v.filter('lowpass', 2200, 1);
    osc.connect(f); f.connect(g); g.connect(v.dest);
  }, M);

  engine.define('ui.toggle', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    // sprung switch: the throw, then the detent
    metalModes(v, { t, freqs: [1600, 3100, 5200], decay: 0.012, level: 0.28 * lv, exciteDur: 0.001 });
    metalModes(v, { t: t + 0.026, freqs: [900, 1900, 3300], decay: 0.035, level: 0.36 * lv, q: 22 });
    tone(v, { t: t + 0.026, type: 'sine', f0: 240, f1: 120, dur: 0.045, level: 0.1 * lv, lp: 600 });
  }, M);

  engine.define('ui.error', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    for (let i = 0; i < 2; i++) {
      const tt = t + i * 0.12;
      const osc = v.osc({ type: 'square', freq: 196, t: tt, dur: 0.1 });
      const g = v.gain(0.0001);
      v.env(g.gain, { t: tt, peak: 0.12 * lv, attack: 0.003, hold: 0.05, decay: 0.04 });
      const f = v.filter('lowpass', 1400, 2);
      osc.connect(f); f.connect(g); g.connect(v.dest);
    }
  }, M);

  engine.define('ui.key', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const p = rand(0.85, 1.2);
    metalModes(v, { t, freqs: [2900 * p, 5100 * p], decay: 0.009, level: 0.16 * lv, exciteDur: 0.0008 });
    burst(v, { t, dur: 0.008, filter: 'bandpass', f0: 900 * p, f1: 600, q: 1.4, level: 0.09 * lv });
    if (chance(0.6)) metalModes(v, { t: t + rand(0.02, 0.05), freqs: [2200 * p, 3900 * p], decay: 0.007, level: 0.07 * lv });
  }, Object.assign({}, M, { priority: 8 }));

  /** Alias HUD's terminal typewriter uses. Same patch, semantic name. */
  engine.define('ui_type', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const p = rand(0.85, 1.2);
    metalModes(v, { t, freqs: [2900 * p, 5100 * p], decay: 0.009, level: 0.16 * lv, exciteDur: 0.0008 });
    burst(v, { t, dur: 0.008, filter: 'bandpass', f0: 900 * p, f1: 600, q: 1.4, level: 0.09 * lv });
  }, Object.assign({}, M, { priority: 6 }));

  engine.define('ui.crtOn', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    // mains thunk
    tone(v, { t, type: 'sine', f0: 82, f1: 34, dur: 0.4, sweepTime: 0.12, level: 0.4 * lv, lp: 200, drive: 2 });
    click(v, { t, dur: 0.005, f0: 1200, f1: 4000, level: 0.35 * lv });
    // degauss shudder
    const dg = v.osc({ type: 'sine', freq: 118, t: t + 0.02, dur: 0.5 });
    v.sweep(dg.frequency, { t: t + 0.02, from: 118, to: 52, time: 0.45 });
    const dgAm = v.osc({ type: 'sine', freq: 34, t: t + 0.02, dur: 0.5 });
    const dgAmG = v.gain(0.5);
    const dgGate = v.gain(0.5);
    dgAm.connect(dgAmG); dgAmG.connect(dgGate.gain);
    const dgOut = v.gain(0.0001);
    v.env(dgOut.gain, { t: t + 0.02, peak: 0.16 * lv, attack: 0.01, hold: 0.1, decay: 0.4 });
    dg.connect(dgGate); dgGate.connect(dgOut); dgOut.connect(v.dest);
    // flyback whine settling in
    const fb = v.osc({ type: 'triangle', freq: 3200, t: t + 0.05, dur: 2.2 });
    v.sweep(fb.frequency, { t: t + 0.05, from: 3200, to: 7810, time: 0.5 });
    const fbG = v.gain(0.0001);
    v.env(fbG.gain, { t: t + 0.05, peak: 0.035 * lv, attack: 0.3, hold: 0.6, decay: 1.2 });
    fb.connect(fbG); fbG.connect(v.dest);
    // static settling
    burst(v, { t: t + 0.03, dur: 0.7, noise: 'white', filter: 'bandpass', f0: 5200, f1: 1400, q: 0.8, level: 0.1 * lv, attack: 0.01 });
  }, Object.assign({}, M, { priority: 10 }));

  engine.define('ui.crtOff', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const fb = v.osc({ type: 'triangle', freq: 7810, t, dur: 0.4 });
    v.sweep(fb.frequency, { t, from: 7810, to: 900, time: 0.3 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.06 * lv, attack: 0.004, decay: 0.3 });
    fb.connect(g); g.connect(v.dest);
    tone(v, { t, type: 'sine', f0: 60, f1: 28, dur: 0.22, level: 0.22 * lv, lp: 160 });
    click(v, { t: t + 0.01, dur: 0.004, f0: 2000, f1: 5000, level: 0.2 * lv });
  }, M);

  engine.define('ui.pipboyHum', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? 3600;
    const lv = o.volume ?? 1;
    // 60Hz mains hum + harmonics, plus the flyback line whistle
    for (const [f, g] of [[60, 0.05], [120, 0.03], [180, 0.012]]) {
      const osc = v.osc({ type: 'sine', freq: f, t, dur });
      const gg = v.gain(0.0001);
      v.adsr(gg.gain, { t, peak: g * lv, a: 0.6, d: 0.2, s: 1, dur, r: 0.5 });
      osc.connect(gg); gg.connect(v.dest);
    }
    const fb = v.osc({ type: 'triangle', freq: 7810, t, dur });
    const fbg = v.gain(0.0001);
    v.adsr(fbg.gain, { t, peak: 0.012 * lv, a: 0.8, d: 0.2, s: 1, dur, r: 0.5 });
    fb.connect(fbg); fbg.connect(v.dest);
  }, Object.assign({}, M, { priority: 11, stealable: false }));

  // ------------------------------------------------------------ progression

  engine.define('ui.levelUp', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const wet = v.gain(1);
    wet.connect(v.dest);
    // a major triad walking up, struck not swept
    const notes = [72, 76, 79, 84];
    notes.forEach((n, i) => bell(v, t + i * 0.13, mtof(n), 0.13 * lv, 1.5 - i * 0.12, wet));
    // warm pad underneath so it lands rather than tinkles
    for (const n of [48, 55, 64]) {
      const osc = v.osc({ type: 'triangle', freq: mtof(n), t, dur: 2.2 });
      const g = v.gain(0.0001);
      v.env(g.gain, { t, peak: 0.05 * lv, attack: 0.12, hold: 0.5, decay: 1.4 });
      const f = v.filter('lowpass', 1800, 0.8);
      osc.connect(f); f.connect(g); g.connect(wet);
    }
    v.reverb(0.4);
  }, Object.assign({}, M, { priority: 11, stealable: false }));

  /**
   * Hit confirmation. COMBAT already emits `combat:impact` for the surface, so
   * this is only the crisp little tick that tells you it connected — a
   * dedicated cue that never fights with the flesh impact underneath it.
   */
  engine.define('ui.hitmarker', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const p = o.crit ? 1.32 : 1;
    burst(v, { t, dur: 0.006, filter: 'bandpass', f0: 3600 * p, f1: 2400 * p, q: 3, level: 0.12 * lv, attack: 0.0004 });
    const osc = v.osc({ type: 'sine', freq: 2100 * p, t, dur: 0.045 });
    v.sweep(osc.frequency, { t, from: 2100 * p, to: 1450 * p, time: 0.04 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.055 * lv, attack: 0.001, decay: 0.04 });
    osc.connect(g); g.connect(v.dest);
    if (o.crit) {
      const c = v.osc({ type: 'sine', freq: 3200, t: t + 0.045, dur: 0.09 });
      const cg = v.gain(0.0001);
      v.env(cg.gain, { t: t + 0.045, peak: 0.05 * lv, attack: 0.001, decay: 0.08 });
      c.connect(cg); cg.connect(v.dest);
    }
  }, Object.assign({}, M, { priority: 7 }));

  engine.define('ui.xp', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const osc = v.osc({ type: 'sine', freq: 1760 * rand(0.97, 1.05), t, dur: 0.07 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.07 * lv, attack: 0.001, decay: 0.06 });
    osc.connect(g); g.connect(v.dest);
    metalModes(v, { t, freqs: [3400, 5600], decay: 0.01, level: 0.05 * lv, exciteDur: 0.0008 });
  }, Object.assign({}, M, { priority: 6 }));

  engine.define('ui.quest', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    // two-note brass stab — the only "musical" UI cue in the game
    const chords = [[53, 60, 69], [55, 62, 71]];
    chords.forEach((ch, ci) => {
      const tt = t + ci * 0.2;
      for (const n of ch) {
        for (const det of [-7, 7]) {
          const osc = v.osc({ type: 'sawtooth', freq: mtof(n), t: tt, dur: 0.9, detune: det });
          const f = v.filter('lowpass', 900, 1.2);
          v.sweep(f.frequency, { t: tt, from: 2600, to: 700, time: 0.35 });
          const g = v.gain(0.0001);
          v.env(g.gain, { t: tt, peak: 0.035 * lv, attack: 0.02, hold: 0.12, decay: ci ? 0.7 : 0.16 });
          osc.connect(f); f.connect(g); g.connect(v.dest);
        }
      }
    });
    v.reverb(0.45);
  }, Object.assign({}, M, { priority: 10, stealable: false }));

  engine.define('ui.notify', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    bell(v, t, 1174, 0.06 * lv, 0.5);
    bell(v, t + 0.07, 1568, 0.05 * lv, 0.6);
  }, M);

  engine.define('ui.discover', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    bell(v, t, mtof(76), 0.09 * lv, 1.1);
    bell(v, t + 0.11, mtof(83), 0.07 * lv, 1.5);
    const osc = v.osc({ type: 'triangle', freq: mtof(52), t, dur: 1.6 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.04 * lv, attack: 0.1, hold: 0.4, decay: 1 });
    osc.connect(g); g.connect(v.dest);
    v.reverb(0.4);
  }, Object.assign({}, M, { priority: 10 }));

  // ------------------------------------------------------------------- VATS

  engine.define('ui.vatsEnter', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    // the suck: bandpassed noise dragged down two and a half octaves
    const n = v.noise({ type: 'white', t, dur: 1.0 });
    const bp = v.filter('bandpass', 3400, 2.4);
    v.sweep(bp.frequency, { t, from: 3800, to: 190, time: 0.68 });
    const g = v.gain(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.28 * lv, t + 0.09);
    g.gain.exponentialRampToValueAtTime(0.03 * lv, t + 0.6);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.95);
    g.gain.linearRampToValueAtTime(0, t + 0.98);
    v.markEnd(t + 1.05);
    n.connect(bp); bp.connect(g); g.connect(v.dest);

    // pitch collapse
    const osc = v.osc({ type: 'sawtooth', freq: 520, t, dur: 0.9 });
    v.sweep(osc.frequency, { t, from: 520, to: 44, time: 0.62 });
    const lp = v.filter('lowpass', 2400, 3.5);
    v.sweep(lp.frequency, { t, from: 3000, to: 300, time: 0.6 });
    const og = v.gain(0.0001);
    v.env(og.gain, { t, peak: 0.18 * lv, attack: 0.03, hold: 0.25, decay: 0.5 });
    osc.connect(lp); lp.connect(og); og.connect(v.dest);

    // reverse swell landing on the freeze
    const rn = v.noise({ type: 'pink', t, dur: 0.72 });
    const rf = v.filter('highpass', 900, 0.8);
    const rg = v.gain(0.0001);
    rg.gain.setValueAtTime(0.0001, t);
    rg.gain.exponentialRampToValueAtTime(0.14 * lv, t + 0.62);
    rg.gain.linearRampToValueAtTime(0, t + 0.68);
    rn.connect(rf); rf.connect(rg); rg.connect(v.dest);

    // and the thunk of time stopping
    tone(v, { t: t + 0.62, type: 'sine', f0: 96, f1: 38, dur: 0.5, sweepTime: 0.18, level: 0.35 * lv, lp: 240, drive: 2 });
    metalModes(v, { t: t + 0.62, freqs: [220, 520, 1100], decay: 0.5, level: 0.12 * lv, q: 14 });
    v.reverb(0.5);
  }, Object.assign({}, M, { priority: 12, stealable: false }));

  engine.define('ui.vatsExit', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    whoosh(v, { t, dur: 0.4, noise: 'white', f0: 220, fPeak: 4200, f1: 3600, q: 1.6, level: 0.2 * lv, peakAt: 0.8 });
    const osc = v.osc({ type: 'sawtooth', freq: 60, t, dur: 0.4 });
    v.sweep(osc.frequency, { t, from: 60, to: 620, time: 0.3 });
    const lp = v.filter('lowpass', 600, 3);
    v.sweep(lp.frequency, { t, from: 400, to: 4000, time: 0.3 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.14 * lv, attack: 0.02, hold: 0.18, decay: 0.16 });
    osc.connect(lp); lp.connect(g); g.connect(v.dest);
    click(v, { t: t + 0.32, dur: 0.006, f0: 2200, f1: 6000, level: 0.25 * lv });
  }, Object.assign({}, M, { priority: 12, stealable: false }));

  engine.define('ui.vatsQueue', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const osc = v.osc({ type: 'square', freq: 1480, t, dur: 0.09 });
    v.sweep(osc.frequency, { t, from: 1180, to: 1760, time: 0.05 });
    const f = v.filter('bandpass', 1800, 3);
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.09 * lv, attack: 0.002, hold: 0.03, decay: 0.05 });
    osc.connect(f); f.connect(g); g.connect(v.dest);
    metalModes(v, { t, freqs: [3200, 5400], decay: 0.012, level: 0.08 * lv });
  }, M);

  engine.define('ui.vatsShot', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    click(v, { t, dur: 0.004, f0: 2600, f1: 7000, level: 0.2 * lv });
    const osc = v.osc({ type: 'sine', freq: 660, t, dur: 0.12 });
    v.sweep(osc.frequency, { t, from: 660, to: 330, time: 0.1 });
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.08 * lv, attack: 0.002, decay: 0.1 });
    osc.connect(g); g.connect(v.dest);
  }, M);

  // ---------------------------------------------------------------- geiger

  /**
   * One ionisation event. Deliberately tiny: 1.5ms of resonant noise. The
   * unnerving part is never the click, it is the interval between clicks.
   */
  engine.define('geiger.click', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const p = rand(0.82, 1.25);
    burst(v, { t, dur: 0.0018, noise: 'white', filter: 'bandpass', f0: 5200 * p, f1: 3400 * p, q: 2.4, level: 0.5 * lv, attack: 0.0002 });
    metalModes(v, { t, freqs: [3100 * p, 6400 * p, 9200 * p], decay: 0.012, level: 0.28 * lv, q: 30, exciteDur: 0.0007, decayFalloff: 0.55 });
    burst(v, { t, dur: 0.006, filter: 'highpass', f0: 1400, f1: 2600, level: 0.1 * lv, attack: 0.0003 });
  }, { bus: 'sfx', priority: 4, reverb: 0.05 });
}

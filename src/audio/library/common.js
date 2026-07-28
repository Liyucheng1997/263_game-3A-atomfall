import { rand, chance, clamp } from '../synth/rng.js';

/**
 * Shared building blocks for every patch in the library.
 *
 * The whole design philosophy: a convincing sound effect is three or four
 * *simple* layers with different time constants stacked on the same instant.
 * A gunshot is a click, a thump, a hiss and a tail. A footstep is a scuff, a
 * body thud and a bit of cloth. Nothing here is clever on its own.
 */

// ---------------------------------------------------------------- basic layers

/**
 * Filtered noise burst with a swept cutoff. The workhorse.
 */
export function burst(v, o = {}) {
  const t = o.t ?? v.t0;
  const dur = o.dur ?? 0.2;
  const src = v.noise({ type: o.noise || 'white', t, dur: dur + 0.05, rate: o.rate || 1 });
  const f = v.filter(o.filter || 'lowpass', o.f0 ?? 6000, o.q ?? 1);
  if (o.f1 !== undefined && o.f1 !== o.f0) {
    v.sweep(f.frequency, { t, from: o.f0 ?? 6000, to: o.f1, time: o.sweepTime ?? dur, curve: o.sweepCurve || 'exp' });
  }
  const g = v.gain(0.0001);
  v.env(g.gain, { t, peak: o.level ?? 0.4, attack: o.attack ?? 0.0015, hold: o.hold ?? 0, decay: dur });
  src.connect(f);
  let tail = f;
  if (o.hp) {
    const hp = v.filter('highpass', o.hp, 0.7);
    tail.connect(hp);
    tail = hp;
  }
  if (o.drive) {
    const s = v.shaper(o.driveKind || 'soft', o.drive);
    tail.connect(s);
    tail = s;
  }
  tail.connect(g);
  g.connect(o.dest || v.dest);
  return g;
}

/**
 * Pitched layer with an exponential frequency sweep — the "body" of an impact.
 */
export function tone(v, o = {}) {
  const t = o.t ?? v.t0;
  const dur = o.dur ?? 0.2;
  const osc = v.osc({ type: o.type || 'sine', freq: o.f0 ?? 120, t, dur: dur + 0.05, detune: o.detune || 0 });
  if (o.f1 !== undefined) {
    v.sweep(osc.frequency, { t, from: o.f0 ?? 120, to: o.f1, time: o.sweepTime ?? dur * 0.6 });
  }
  const g = v.gain(0.0001);
  v.env(g.gain, { t, peak: o.level ?? 0.4, attack: o.attack ?? 0.001, hold: o.hold ?? 0, decay: dur });
  let tail = osc;
  if (o.lp) {
    const f = v.filter('lowpass', o.lp, o.q ?? 0.9);
    tail.connect(f);
    tail = f;
  }
  if (o.drive) {
    const s = v.shaper(o.driveKind || 'soft', o.drive);
    tail.connect(s);
    tail = s;
  }
  tail.connect(g);
  g.connect(o.dest || v.dest);
  return g;
}

/**
 * Hard transient: 1-3ms of very bright noise. Almost inaudible alone; without
 * it every impact sounds like it happened in the next room.
 */
export function click(v, o = {}) {
  return burst(v, {
    t: o.t, dur: o.dur ?? 0.004, noise: 'white',
    filter: 'highpass', f0: o.f0 ?? 2600, f1: o.f1 ?? 5200, q: 0.6,
    level: o.level ?? 0.55, attack: 0.0003, dest: o.dest,
  });
}

/**
 * Struck-metal resonance. A short excitation through parallel high-Q bandpass
 * "modes" — the difference between a *clack* and a *clank*.
 */
export function metalModes(v, o = {}) {
  const t = o.t ?? v.t0;
  const freqs = o.freqs || [740, 1630, 2870, 4310];
  const decay = o.decay ?? 0.16;
  const level = o.level ?? 0.3;
  const exciteDur = o.exciteDur ?? 0.004;

  const ex = v.noise({ type: 'white', t, dur: exciteDur + 0.02 });
  const exG = v.gain(0.0001);
  v.env(exG.gain, { t, peak: 1, attack: 0.0002, decay: exciteDur });
  ex.connect(exG);

  const sum = v.gain(level);
  for (let i = 0; i < freqs.length; i++) {
    const f = v.filter('bandpass', freqs[i] * (o.spread ? 1 + rand(-o.spread, o.spread) : 1), o.q ?? 26 + i * 6);
    const g = v.gain(0.0001);
    const d = decay * Math.pow(o.decayFalloff ?? 0.68, i);
    v.env(g.gain, { t, peak: 1 / (1 + i * 0.55), attack: 0.0006, decay: d });
    exG.connect(f);
    f.connect(g);
    g.connect(sum);
  }
  sum.connect(o.dest || v.dest);
  return sum;
}

/**
 * A little cloud of debris ticks — gravel underfoot, plaster falling, casings.
 */
export function scatter(v, o = {}) {
  const t = o.t ?? v.t0;
  const n = o.count ?? 5;
  const spread = o.spread ?? 0.09;
  const sum = v.gain(o.level ?? 0.25);
  for (let i = 0; i < n; i++) {
    const tt = t + (o.ordered ? (i / n) * spread : Math.random() * spread);
    burst(v, {
      t: tt, dur: o.dur ?? 0.02,
      filter: 'bandpass', f0: (o.f0 ?? 2200) * rand(0.55, 1.9), q: o.q ?? 3.5,
      level: rand(0.25, 1) * (o.grainLevel ?? 1), attack: 0.0004, dest: sum,
    });
  }
  sum.connect(o.dest || v.dest);
  return sum;
}

/**
 * Air movement: a bandpass sweeping up and back down over noise.
 */
export function whoosh(v, o = {}) {
  const t = o.t ?? v.t0;
  const dur = o.dur ?? 0.35;
  const src = v.noise({ type: o.noise || 'pink', t, dur: dur + 0.05 });
  const f = v.filter('bandpass', o.f0 ?? 300, o.q ?? 1.4);
  const peakT = t + dur * (o.peakAt ?? 0.45);
  f.frequency.setValueAtTime(o.f0 ?? 300, t);
  f.frequency.exponentialRampToValueAtTime(o.fPeak ?? 1500, peakT);
  f.frequency.exponentialRampToValueAtTime(o.f1 ?? 260, t + dur);
  const g = v.gain(0.0001);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(o.level ?? 0.3, peakT);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  g.gain.linearRampToValueAtTime(0, t + dur + 0.01);
  v.markEnd(t + dur + 0.03);
  src.connect(f);
  f.connect(g);
  g.connect(o.dest || v.dest);
  return g;
}

// ------------------------------------------------------------------- formants

/** Rough vowel formant tables (F1, F2, F3). */
export const FORMANTS = {
  a: [730, 1090, 2440],
  e: [530, 1840, 2480],
  i: [270, 2290, 3010],
  o: [570, 840, 2410],
  u: [300, 870, 2240],
  er: [490, 1350, 1690],
  growl: [230, 660, 1750],
  shriek: [900, 2100, 3400],
  bark: [420, 1400, 2600],
};

/**
 * Source-filter vocalisation.
 *
 * A buzzy glottal source (saw + noise) through three resonant bandpass
 * formants. Human enough to read as a voice, mechanical enough that everything
 * it says sounds like it came out of something that should not be talking —
 * which for ghouls, super mutants and a Mister-Handy-alike is exactly right.
 */
export function formantVoice(v, o = {}) {
  const t = o.t ?? v.t0;
  const dur = o.dur ?? 0.6;
  const pitch = o.pitch ?? 120;
  const vowel = Array.isArray(o.formants) ? o.formants : (FORMANTS[o.vowel || 'a'] || FORMANTS.a);

  const src = v.osc({ type: o.wave || 'sawtooth', freq: pitch, t, dur: dur + 0.06 });
  if (o.pitchEnd !== undefined) {
    v.sweep(src.frequency, { t, from: pitch, to: o.pitchEnd, time: o.pitchTime ?? dur * 0.8 });
  }
  if (o.vibrato) {
    const lfo = v.osc({ type: 'sine', freq: o.vibratoRate ?? 5.5, t, dur: dur + 0.06 });
    const lg = v.gain(o.vibrato);
    lfo.connect(lg);
    lg.connect(src.detune);
  }

  const glottal = v.gain(o.tonal ?? 0.75);
  src.connect(glottal);

  if ((o.breath ?? 0.35) > 0) {
    const n = v.noise({ type: 'white', t, dur: dur + 0.06 });
    const nf = v.filter('bandpass', o.breathFreq ?? 1600, 0.9);
    const ng = v.gain(o.breath ?? 0.35);
    n.connect(nf); nf.connect(ng); ng.connect(glottal);
  }

  const sum = v.gain(1);
  for (let i = 0; i < vowel.length; i++) {
    const f = v.filter('bandpass', vowel[i], o.q ?? (i === 0 ? 7 : 9));
    const g = v.gain([1, 0.6, 0.32][i] ?? 0.2);
    if (o.formantEnd) {
      v.sweep(f.frequency, { t, from: vowel[i], to: o.formantEnd[i] ?? vowel[i], time: dur * 0.85 });
    }
    glottal.connect(f);
    f.connect(g);
    g.connect(sum);
  }
  // A little direct source keeps consonance and stops it sounding like a kazoo.
  const direct = v.gain(o.direct ?? 0.18);
  glottal.connect(direct);
  direct.connect(sum);

  let tail = sum;
  if (o.drive) {
    const s = v.shaper(o.driveKind || 'tube', o.drive);
    tail.connect(s);
    tail = s;
  }
  if (o.lp) {
    const lp = v.filter('lowpass', o.lp, 0.8);
    tail.connect(lp);
    tail = lp;
  }
  if (o.hp) {
    const hp = v.filter('highpass', o.hp, 0.7);
    tail.connect(hp);
    tail = hp;
  }

  const out = v.gain(0.0001);
  if (o.shape === 'sustain') {
    v.adsr(out.gain, { t, peak: o.level ?? 0.3, a: o.attack ?? 0.06, d: 0.12, s: 0.75, dur, r: o.release ?? 0.2 });
  } else {
    v.env(out.gain, { t, peak: o.level ?? 0.3, attack: o.attack ?? 0.02, hold: o.hold ?? dur * 0.35, decay: dur * 0.65 });
  }
  tail.connect(out);
  out.connect(o.dest || v.dest);
  return out;
}

// ---------------------------------------------------------------- misc helpers

/** Randomised playback-rate multiplier so repeated sounds never phase-lock. */
export function vary(amount = 0.08) {
  return 1 + rand(-amount, amount);
}

export { rand, chance, clamp };

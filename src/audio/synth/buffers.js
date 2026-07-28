import { mulberry32 } from './rng.js';

/**
 * One-time buffer factories.
 *
 * Everything here is generated exactly once at unlock and then reused for the
 * whole session — a gunshot creates an AudioBufferSourceNode (cheap, GC-able)
 * pointing at a shared noise buffer, never a new AudioBuffer.
 */

// ---------------------------------------------------------------------- noise

/**
 * @param {BaseAudioContext} ac
 * @param {'white'|'pink'|'brown'|'crackle'|'velvet'} type
 * @param {number} seconds
 */
export function makeNoiseBuffer(ac, type, seconds = 3, seed = 0x51ed) {
  const sr = ac.sampleRate;
  const len = Math.max(64, Math.floor(sr * seconds));
  const buf = ac.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const rnd = mulberry32(seed);

  if (type === 'white') {
    for (let i = 0; i < len; i++) d[i] = rnd() * 2 - 1;
  } else if (type === 'pink') {
    // Paul Kellet's refined pink filter — flat-ish -3dB/oct.
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = rnd() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else if (type === 'brown') {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = rnd() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    }
  } else if (type === 'crackle') {
    // Sparse impulses — dust on a record, debris, distant small-arms fire.
    for (let i = 0; i < len; i++) d[i] = 0;
    let i = 0;
    while (i < len) {
      i += 24 + Math.floor(rnd() * sr * 0.05);
      if (i >= len) break;
      const a = (rnd() * 2 - 1) * (0.25 + rnd() * 0.75);
      const w = 1 + Math.floor(rnd() * 6);
      for (let k = 0; k < w && i + k < len; k++) d[i + k] += a * (1 - k / w);
    }
  } else {
    // velvet noise — decorrelated sparse ±1, great for cheap diffusion
    for (let i = 0; i < len; i++) d[i] = 0;
    const density = Math.floor(sr / 900);
    for (let i = 0; i < len; i += density) {
      const off = Math.floor(rnd() * density);
      if (i + off < len) d[i + off] = rnd() < 0.5 ? -1 : 1;
    }
  }

  normalizeChannel(d, 0.92);
  return buf;
}

function normalizeChannel(d, target) {
  let peak = 0;
  for (let i = 0; i < d.length; i++) {
    const a = Math.abs(d[i]);
    if (a > peak) peak = a;
  }
  if (peak > 1e-6) {
    const g = target / peak;
    for (let i = 0; i < d.length; i++) d[i] *= g;
  }
}

// ------------------------------------------------------------------- reverb IR

/**
 * Impulse responses, built from decaying noise with a time-varying lowpass and
 * a handful of discrete early reflections. That is genuinely all a convincing
 * room needs — the ear reads decay time, brightness and early-reflection
 * pattern, and reads almost nothing else.
 */
export const IR_SPECS = {
  /** Huge, dark, no walls close enough to slap back. */
  wasteland: {
    seconds: 2.4, decay: 4.2, preDelay: 0.024, lpStart: 3600, lpEnd: 420,
    gain: 0.55, taps: [], seed: 11,
  },
  /** Bare concrete: a cellar, a collapsed metro, a Vault corridor. */
  interior: {
    seconds: 1.45, decay: 4.6, preDelay: 0.009, lpStart: 5200, lpEnd: 900,
    gain: 0.7, seed: 23,
    taps: [
      { t: 0.011, g: 0.55 }, { t: 0.019, g: -0.42 }, { t: 0.028, g: 0.34 },
      { t: 0.041, g: -0.26 }, { t: 0.057, g: 0.2 },
    ],
  },
  /** Sheet-metal duct / bus wreck: flutter echo and a ringing formant. */
  duct: {
    seconds: 0.75, decay: 5.5, preDelay: 0.003, lpStart: 6800, lpEnd: 1500,
    gain: 0.6, resonance: 1150, seed: 37,
    taps: fluttering(0.0068, 14, 0.62),
  },
  /** Cave / drainage tunnel: long, dark, slow build. */
  cave: {
    seconds: 3.4, decay: 3.1, preDelay: 0.035, lpStart: 2400, lpEnd: 300,
    gain: 0.75, seed: 53,
    taps: [{ t: 0.037, g: 0.3 }, { t: 0.071, g: -0.24 }, { t: 0.118, g: 0.18 }],
  },
  /** A shack, a bathroom, the inside of a Pip-Boy. Short and bright. */
  room: {
    seconds: 0.38, decay: 7.5, preDelay: 0.004, lpStart: 8200, lpEnd: 2400,
    gain: 0.5, seed: 71,
    taps: [{ t: 0.005, g: 0.5 }, { t: 0.009, g: -0.4 }, { t: 0.014, g: 0.3 }, { t: 0.021, g: -0.2 }],
  },
};

function fluttering(interval, count, falloff) {
  const taps = [];
  for (let i = 1; i <= count; i++) {
    taps.push({ t: interval * i, g: Math.pow(falloff, i) * (i % 2 ? 0.7 : -0.6) });
  }
  return taps;
}

export function makeImpulseResponse(ac, spec) {
  const sr = ac.sampleRate;
  const seconds = spec.seconds;
  const len = Math.max(128, Math.floor(seconds * sr));
  const buf = ac.createBuffer(2, len, sr);
  const pre = Math.floor((spec.preDelay || 0) * sr);
  const rnd = mulberry32(spec.seed || 1);
  const lpStart = spec.lpStart ?? 6000;
  const lpEnd = spec.lpEnd ?? 800;
  const nyq = sr * 0.45;

  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let lp = 0;
    let dc = 0;
    // Optional resonant character (metal duct) via a crude 2-pole bandpass.
    let r1 = 0, r2 = 0;
    const hasRes = !!spec.resonance;
    const w = hasRes ? (2 * Math.PI * spec.resonance) / sr : 0;
    const rcoef = hasRes ? 2 * Math.cos(w) * 0.995 : 0;

    for (let i = 0; i < len; i++) {
      if (i < pre) { d[i] = 0; continue; }
      const t = (i - pre) / sr;
      const tn = Math.min(1, t / seconds);
      const env = Math.exp(-spec.decay * tn) * (1 - tn) * (1 - tn);
      const n = rnd() * 2 - 1;

      const f = Math.min(nyq, lpStart + (lpEnd - lpStart) * tn);
      const a = 1 - Math.exp((-2 * Math.PI * f) / sr);
      lp += a * (n - lp);
      dc += 0.0009 * (lp - dc);
      let s = lp - dc;

      if (hasRes) {
        const y = s * 0.35 + rcoef * r1 - 0.99 * 0.99 * r2;
        r2 = r1; r1 = y;
        s = s * 0.6 + y * 0.4;
      }
      d[i] = s * env;
    }

    if (spec.taps) {
      for (const tap of spec.taps) {
        const idx = pre + Math.floor(tap.t * sr);
        if (idx > 0 && idx < len) d[idx] += tap.g * (ch === 0 ? 1 : 0.86) * (rnd() > 0.5 ? 1 : -1);
      }
    }
  }

  // Normalise to a predictable level so wet sends behave the same for every IR.
  let peak = 0;
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; }
  }
  if (peak > 1e-6) {
    const g = (spec.gain ?? 0.6) / peak;
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] *= g;
    }
  }
  return buf;
}

// -------------------------------------------------------------- shaper curves

/**
 * Waveshaper transfer curves. Cached by the engine — never build one per voice.
 */
export function makeCurve(kind, amount, n = 1024) {
  const c = new Float32Array(n);
  const k = Math.max(0.001, amount);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    let y;
    switch (kind) {
      case 'tube': {
        // asymmetric soft clip — even harmonics, the "warm" part of warm
        const b = x + 0.12;
        y = Math.tanh(b * k) / Math.tanh(k) - Math.tanh(0.12 * k) / Math.tanh(k);
        break;
      }
      case 'fold':
        y = Math.sin(x * k);
        break;
      case 'hard':
        y = Math.max(-1, Math.min(1, x * k));
        break;
      case 'crush': {
        const steps = Math.max(2, Math.round(48 / k));
        y = Math.round(x * steps) / steps;
        break;
      }
      case 'soft':
      default:
        y = Math.sign(x) * (1 - Math.exp(-Math.abs(x) * k));
        break;
    }
    c[i] = Math.max(-1, Math.min(1, y));
  }
  return c;
}

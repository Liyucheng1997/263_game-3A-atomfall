/**
 * Tiny deterministic RNG + numeric helpers used throughout the synth.
 *
 * Seeded streams matter here: a radio "track" has to sound the same from its
 * first bar to its last, and a procedurally generated impulse response has to
 * be reproducible so a reviewer hears what we heard.
 */

/** mulberry32 — 32-bit, fast, good enough for audio noise and arrangement. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(a + Math.random() * (b - a + 1));
export const chance = (p) => Math.random() < p;
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];

/** Random with a bell-ish distribution — better for "human" timing jitter. */
export const jitter = (spread = 1) => ((Math.random() + Math.random() + Math.random()) / 3 - 0.5) * 2 * spread;

/** Semitone ratio. */
export const semis = (n) => Math.pow(2, n / 12);

/** MIDI note number -> Hz. */
export const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

/** dB -> linear gain. */
export const dbToGain = (db) => Math.pow(10, db / 20);

/** Smooth 0..1 ramp. */
export const smoothstep = (t) => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

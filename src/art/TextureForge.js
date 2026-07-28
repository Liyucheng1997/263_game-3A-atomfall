import * as THREE from 'three';
import {
  mulberry32, hashSeed, Simplex, fbm2, ridged2, warpedFbm2,
  clamp, lerp, smoothstep,
} from '../core/Noise.js';
import { srgb01 } from './palette.js';

/**
 * ATOMFALL procedural PBR texture forge.
 *
 * Nothing in this project ships an image file. Every surface is composited
 * here out of scalar height/mask fields, then resolved into albedo, a Sobel
 * normal map, and a packed ORM (occlusion / roughness / metalness) map.
 *
 * Three things make this look like a game rather than a noise demo:
 *
 *  1. **Everything tiles perfectly.** All base noise is periodic (a hand-rolled
 *     wrapped-lattice Perlin and a wrapped Worley), so there is no seam and no
 *     mirror-blend contrast dip. Simplex from `core/Noise.js` is used for the
 *     non-tiling work — decals, signage grime — where seams do not exist.
 *  2. **Spectral synthesis.** Each fBm octave is evaluated at a resolution
 *     matched to its own frequency and wrap-upsampled. A five-octave 512²
 *     field costs ~87k noise evaluations instead of 1.3M, which is what keeps
 *     the whole module inside its boot budget.
 *  3. **Roughness tells the story.** Every material varies roughness by what
 *     happened to the surface — polished where hands go, matte where dust
 *     settles, glossy where oil pooled — never by noise for its own sake.
 *
 * Colour-space discipline (getting this wrong is what makes procedural work
 * look like washed-out plastic):
 *   albedo + emissive  -> SRGBColorSpace
 *   normal + ORM       -> NoColorSpace
 */

// ---------------------------------------------------------------------------
// canvas plumbing
// ---------------------------------------------------------------------------

const HAS_DOM = typeof document !== 'undefined';
const HAS_OFFSCREEN = typeof OffscreenCanvas !== 'undefined';

export function makeCanvas(w, h = w) {
  if (HAS_DOM) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  if (HAS_OFFSCREEN) return new OffscreenCanvas(w, h);
  throw new Error('TextureForge: no canvas implementation available');
}

/** Wrap a canvas in a texture with the project's sampling defaults. */
export function canvasTexture(canvas, {
  srgb = false, anisotropy = 1, repeat = null, wrap = THREE.RepeatWrapping,
  flipY = true, name = '',
} = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = wrap;
  t.wrapT = wrap;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = anisotropy;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.flipY = flipY;
  t.name = name;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------------------
// periodic lattice noise — the tiling workhorse
// ---------------------------------------------------------------------------

function ihash(x, y, seed) {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

function pgrad(h, x, y) {
  switch (h & 7) {
    case 0: return x;
    case 1: return -x;
    case 2: return y;
    case 3: return -y;
    case 4: return 0.70710678 * (x + y);
    case 5: return 0.70710678 * (-x + y);
    case 6: return 0.70710678 * (x - y);
    default: return 0.70710678 * (-x - y);
  }
}

/** Perlin gradient noise that repeats exactly every `period` lattice units. */
export function periodicPerlin(x, y, period, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = fade(xf), v = fade(yf);
  const p = period < 1 ? 1 : period;
  const X0 = ((xi % p) + p) % p, X1 = (X0 + 1) % p;
  const Y0 = ((yi % p) + p) % p, Y1 = (Y0 + 1) % p;
  const n00 = pgrad(ihash(X0, Y0, seed), xf, yf);
  const n10 = pgrad(ihash(X1, Y0, seed), xf - 1, yf);
  const n01 = pgrad(ihash(X0, Y1, seed), xf, yf - 1);
  const n11 = pgrad(ihash(X1, Y1, seed), xf - 1, yf - 1);
  const a = n00 + (n10 - n00) * u;
  const b = n01 + (n11 - n01) * u;
  return (a + (b - a) * v) * 1.4;
}

function noiseGrid(res, period, seed) {
  const out = new Float32Array(res * res);
  const s = period / res;
  for (let y = 0; y < res; y++) {
    const fy = y * s;
    const row = y * res;
    for (let x = 0; x < res; x++) out[row + x] = periodicPerlin(x * s, fy, period, seed);
  }
  return out;
}

/**
 * Wrapped, smoothstep-interpolated upsample-accumulate.
 *
 * The sample indices and weights only depend on (res, n), so they are computed
 * once per axis and reused for every row. That turns the inner loop into four
 * array reads and a handful of multiplies — no `Math.floor`, no modulo, no
 * `fade()` per pixel — which is what brings a full material bake from ~150 ms
 * down to the twenties.
 */
const _upTabs = new Map();
function upTab(res, n) {
  const key = res * 4096 + n;
  let t = _upTabs.get(key);
  if (t) return t;
  const i0 = new Int32Array(n), i1 = new Int32Array(n), w = new Float32Array(n);
  const s = res / n;
  for (let x = 0; x < n; x++) {
    const fx = x * s;
    const x0 = Math.floor(fx);
    i0[x] = ((x0 % res) + res) % res;
    i1[x] = (i0[x] + 1) % res;
    w[x] = fade(fx - x0);
  }
  t = { i0, i1, w };
  _upTabs.set(key, t);
  return t;
}

function upsampleAdd(out, n, src, res, amp) {
  if (res === n) {
    for (let i = 0; i < out.length; i++) out[i] += src[i] * amp;
    return;
  }
  const { i0, i1, w } = upTab(res, n);
  for (let y = 0; y < n; y++) {
    const r0 = i0[y] * res;
    const r1 = i1[y] * res;
    const ty = w[y];
    const orow = y * n;
    for (let x = 0; x < n; x++) {
      const xa = i0[x], xb = i1[x], tx = w[x];
      const a = src[r0 + xa];
      const b = src[r1 + xa];
      const t0 = a + (src[r0 + xb] - a) * tx;
      const t1 = b + (src[r1 + xb] - b) * tx;
      out[orow + x] += (t0 + (t1 - t0) * ty) * amp;
    }
  }
}

/** Nearest-neighbour upsample — for fields whose values must not be blended. */
function upsampleNearest(out, n, src, res) {
  const s = res / n;
  const ix = new Int32Array(n);
  for (let x = 0; x < n; x++) ix[x] = Math.min(res - 1, Math.floor(x * s));
  for (let y = 0; y < n; y++) {
    const row = ix[y] * res;
    const orow = y * n;
    for (let x = 0; x < n; x++) out[orow + x] = src[row + ix[x]];
  }
}

/** Wrap table: `wt[i + n]` is `i` folded into [0, n) for i in [-n, 2n). */
const _wrapTabs = new Map();
function wrapTab(n) {
  let t = _wrapTabs.get(n);
  if (t) return t;
  t = new Int32Array(n * 3);
  for (let k = 0; k < n * 3; k++) t[k] = (((k - n) % n) + n) % n;
  _wrapTabs.set(n, t);
  return t;
}

// ---------------------------------------------------------------------------
// Field — a scalar buffer with chainable operators
// ---------------------------------------------------------------------------

/**
 * A square scalar field. Almost every generator returns one and almost every
 * compositing step consumes one. Operations mutate in place and return `this`
 * so material recipes read like a sentence.
 */
export class Field {
  constructor(n, data) {
    this.n = n;
    this.data = data || new Float32Array(n * n);
  }

  static filled(n, v) {
    const f = new Field(n);
    if (v) f.data.fill(v);
    return f;
  }

  clone() { return new Field(this.n, this.data.slice()); }
  get length() { return this.data.length; }

  at(x, y) {
    const n = this.n;
    return this.data[(((y % n) + n) % n) * n + (((x % n) + n) % n)];
  }

  /** Bilinear sample in pixel space, wrapped. */
  sample(x, y) {
    const n = this.n;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const tx = x - x0, ty = y - y0;
    const xa = ((x0 % n) + n) % n, xb = (xa + 1) % n;
    const ya = ((y0 % n) + n) % n, yb = (ya + 1) % n;
    const d = this.data;
    const r0 = ya * n, r1 = yb * n;
    const t0 = d[r0 + xa] + (d[r0 + xb] - d[r0 + xa]) * tx;
    const t1 = d[r1 + xa] + (d[r1 + xb] - d[r1 + xa]) * tx;
    return t0 + (t1 - t0) * ty;
  }

  fill(v) { this.data.fill(v); return this; }

  map(fn) {
    const d = this.data;
    for (let i = 0; i < d.length; i++) d[i] = fn(d[i], i);
    return this;
  }

  /** Per-pixel callback with coordinates. */
  each(fn) {
    const n = this.n, d = this.data;
    for (let y = 0; y < n; y++) {
      const row = y * n;
      for (let x = 0; x < n; x++) d[row + x] = fn(d[row + x], x, y);
    }
    return this;
  }

  add(o) {
    const d = this.data;
    if (typeof o === 'number') { for (let i = 0; i < d.length; i++) d[i] += o; }
    else { const s = o.data; for (let i = 0; i < d.length; i++) d[i] += s[i]; }
    return this;
  }

  addScaled(o, k) {
    const d = this.data, s = o.data;
    for (let i = 0; i < d.length; i++) d[i] += s[i] * k;
    return this;
  }

  sub(o) {
    const d = this.data;
    if (typeof o === 'number') { for (let i = 0; i < d.length; i++) d[i] -= o; }
    else { const s = o.data; for (let i = 0; i < d.length; i++) d[i] -= s[i]; }
    return this;
  }

  mul(o) {
    const d = this.data;
    if (typeof o === 'number') { for (let i = 0; i < d.length; i++) d[i] *= o; }
    else { const s = o.data; for (let i = 0; i < d.length; i++) d[i] *= s[i]; }
    return this;
  }

  maxWith(o) {
    const d = this.data;
    if (typeof o === 'number') { for (let i = 0; i < d.length; i++) if (d[i] < o) d[i] = o; }
    else { const s = o.data; for (let i = 0; i < d.length; i++) if (d[i] < s[i]) d[i] = s[i]; }
    return this;
  }

  minWith(o) {
    const d = this.data;
    if (typeof o === 'number') { for (let i = 0; i < d.length; i++) if (d[i] > o) d[i] = o; }
    else { const s = o.data; for (let i = 0; i < d.length; i++) if (d[i] > s[i]) d[i] = s[i]; }
    return this;
  }

  /** Screen blend — good for stacking grime that should never darken. */
  screen(o) {
    const d = this.data, s = o.data;
    for (let i = 0; i < d.length; i++) d[i] = 1 - (1 - d[i]) * (1 - s[i]);
    return this;
  }

  lerpWith(o, t) {
    const d = this.data;
    if (typeof o === 'number') { for (let i = 0; i < d.length; i++) d[i] += (o - d[i]) * t; }
    else { const s = o.data; for (let i = 0; i < d.length; i++) d[i] += (s[i] - d[i]) * t; }
    return this;
  }

  /** Blend toward `o` using `mask` as the weight. */
  maskedLerp(o, mask) {
    const d = this.data, m = mask.data;
    if (typeof o === 'number') { for (let i = 0; i < d.length; i++) d[i] += (o - d[i]) * m[i]; }
    else { const s = o.data; for (let i = 0; i < d.length; i++) d[i] += (s[i] - d[i]) * m[i]; }
    return this;
  }

  abs() { const d = this.data; for (let i = 0; i < d.length; i++) if (d[i] < 0) d[i] = -d[i]; return this; }
  invert() { const d = this.data; for (let i = 0; i < d.length; i++) d[i] = 1 - d[i]; return this; }
  clamp01() { const d = this.data; for (let i = 0; i < d.length; i++) d[i] = d[i] < 0 ? 0 : d[i] > 1 ? 1 : d[i]; return this; }
  pow(k) { const d = this.data; for (let i = 0; i < d.length; i++) d[i] = Math.pow(d[i] < 0 ? 0 : d[i], k); return this; }
  scaleBias(m, b) { const d = this.data; for (let i = 0; i < d.length; i++) d[i] = d[i] * m + b; return this; }

  /** Map the field's actual range onto [lo, hi]. */
  remap(lo = 0, hi = 1) {
    const d = this.data;
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < d.length; i++) { if (d[i] < mn) mn = d[i]; if (d[i] > mx) mx = d[i]; }
    const span = mx - mn || 1;
    const k = (hi - lo) / span;
    for (let i = 0; i < d.length; i++) d[i] = lo + (d[i] - mn) * k;
    return this;
  }

  /** Assume [-1,1] input, produce [lo,hi] without a range scan (stays deterministic). */
  unit(lo = 0, hi = 1) {
    const d = this.data;
    const k = (hi - lo) * 0.5;
    for (let i = 0; i < d.length; i++) d[i] = lo + (d[i] + 1) * k;
    return this;
  }

  smoothstep(e0, e1) {
    const d = this.data;
    const inv = 1 / ((e1 - e0) || 1e-6);
    for (let i = 0; i < d.length; i++) {
      let t = (d[i] - e0) * inv;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      d[i] = t * t * (3 - 2 * t);
    }
    return this;
  }

  contrast(k, pivot = 0.5) {
    const d = this.data;
    for (let i = 0; i < d.length; i++) d[i] = pivot + (d[i] - pivot) * k;
    return this;
  }

  /** Separable wrapped box blur. Sliding-window, so cost is independent of radius. */
  blur(radius = 2, passes = 1) {
    if (radius < 1) return this;
    const n = this.n;
    const src = this.data;
    const tmp = new Float32Array(src.length);
    const wt = wrapTab(n);
    const r = Math.min(Math.round(radius), n >> 1);
    const denom = 1 / (r * 2 + 1);
    // Precomputed wrapped indices for the two ends of the sliding window.
    const inI = new Int32Array(n), outI = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      inI[i] = wt[i + r + 1 + n];
      outI[i] = wt[i - r + n];
    }
    for (let p = 0; p < passes; p++) {
      for (let y = 0; y < n; y++) {
        const row = y * n;
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += src[row + wt[k + n]];
        for (let x = 0; x < n; x++) {
          tmp[row + x] = sum * denom;
          sum += src[row + inI[x]] - src[row + outI[x]];
        }
      }
      for (let x = 0; x < n; x++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) sum += tmp[wt[k + n] * n + x];
        for (let y = 0; y < n; y++) {
          src[y * n + x] = sum * denom;
          sum += tmp[inI[y] * n + x] - tmp[outI[y] * n + x];
        }
      }
    }
    return this;
  }

  /** Resample through a pair of offset fields — kills the grid-aligned look. */
  warp(fx, fy, amount) {
    const n = this.n;
    const amt = Math.min(Math.abs(amount), n - 1) * Math.sign(amount || 1);
    const d = this.data;
    const out = new Float32Array(n * n);
    const ax = fx.data, ay = fy.data;
    const wt = wrapTab(n);   // offsets stay inside [-n, 2n), so wt[i + n] is safe
    for (let y = 0; y < n; y++) {
      const row = y * n;
      for (let x = 0; x < n; x++) {
        const i = row + x;
        const sxf = x + ax[i] * amt;
        const syf = y + ay[i] * amt;
        const x0 = Math.floor(sxf), y0 = Math.floor(syf);
        const tx = sxf - x0, ty = syf - y0;
        const xa = wt[x0 + n], xb = wt[x0 + 1 + n];
        const r0 = wt[y0 + n] * n, r1 = wt[y0 + 1 + n] * n;
        const a = d[r0 + xa], b = d[r1 + xa];
        const t0 = a + (d[r0 + xb] - a) * tx;
        const t1 = b + (d[r1 + xb] - b) * tx;
        out[i] = t0 + (t1 - t0) * ty;
      }
    }
    this.data = out;
    return this;
  }

  /** Stretch along one axis — grain, brushing, streaking. */
  stretch(sx, sy) {
    const n = this.n;
    const d = this.data;
    const out = new Float32Array(n * n);
    const wrap = (i) => ((i % n) + n) % n;
    // Per-axis sample tables: the same x indices are reused on every row.
    const ix0 = new Int32Array(n), ix1 = new Int32Array(n), wx = new Float32Array(n);
    for (let x = 0; x < n; x++) {
      const f = x * sx, i = Math.floor(f);
      ix0[x] = wrap(i);
      ix1[x] = wrap(i + 1);
      wx[x] = f - i;
    }
    for (let y = 0; y < n; y++) {
      const f = y * sy, j = Math.floor(f);
      const ty = f - j;
      const r0 = wrap(j) * n;
      const r1 = wrap(j + 1) * n;
      const orow = y * n;
      for (let x = 0; x < n; x++) {
        const xa = ix0[x], xb = ix1[x], tx = wx[x];
        const a = d[r0 + xa], b = d[r1 + xa];
        const t0 = a + (d[r0 + xb] - a) * tx;
        const t1 = b + (d[r1 + xb] - b) * tx;
        out[orow + x] = t0 + (t1 - t0) * ty;
      }
    }
    this.data = out;
    return this;
  }

  minmax() {
    const d = this.data;
    let mn = Infinity, mx = -Infinity;
    for (let i = 0; i < d.length; i++) { if (d[i] < mn) mn = d[i]; if (d[i] > mx) mx = d[i]; }
    return [mn, mx];
  }
}

// ---------------------------------------------------------------------------
// generators
// ---------------------------------------------------------------------------

const pow2ceil = (v) => { let p = 8; while (p < v) p <<= 1; return p; };

/**
 * Tileable fractal noise via spectral synthesis.
 * type: 'fbm' | 'ridged' | 'billow'
 * Output is normalised to [0,1] with 0.5 as the mean for 'fbm'.
 */
export function fbmTile(n, {
  seed = 1, freq = 4, octaves = 5, gain = 0.5, lacunarity = 2, type = 'fbm',
} = {}) {
  // Octaves whose features would land on fewer than ~6 texels are dropped.
  // They cost the most and contribute nothing but salt-and-pepper aliasing —
  // the single most obvious tell of amateur procedural work.
  const pMax = Math.max(2, Math.floor(n / 6));
  const periods = [];
  for (let o = 0; o < octaves; o++) {
    let p = Math.max(1, Math.round(freq * Math.pow(lacunarity, o)));
    if (p > pMax) { if (o === 0) p = pMax; else break; }
    periods.push(p);
  }

  // Octaves accumulate at a working resolution matched to the *highest*
  // frequency present, then the whole stack is upsampled once. A low-frequency
  // field never touches a 512² buffer more than a single time.
  const topP = periods[periods.length - 1];
  const work = Math.min(n, Math.max(16, pow2ceil(topP * 4)));

  const acc = new Float32Array(work * work);
  let amp = 1, norm = 0;
  for (let o = 0; o < periods.length; o++) {
    const p = periods[o];
    const res = Math.min(work, Math.max(8, pow2ceil(p * 4)));
    const g = noiseGrid(res, p, (seed + o * 7919) | 0);
    // The ridged/billow fold happens on the small grid, before interpolation —
    // cheaper, and it keeps the crease sharp instead of averaging it away.
    if (type === 'ridged') {
      for (let i = 0; i < g.length; i++) { const t = 1 - Math.abs(g[i]); g[i] = t * t * 2 - 1; }
    } else if (type === 'billow') {
      for (let i = 0; i < g.length; i++) g[i] = Math.abs(g[i]) * 2 - 1;
    }
    upsampleAdd(acc, work, g, res, amp);
    norm += amp;
    amp *= gain;
  }

  // Normalise from [-1,1] to [0,1] and clamp in a single pass.
  const k = 0.5 / norm;
  for (let i = 0; i < acc.length; i++) {
    const v = acc[i] * k + 0.5;
    acc[i] = v < 0 ? 0 : v > 1 ? 1 : v;
  }
  if (work === n) return new Field(n, acc);
  const out = new Float32Array(n * n);
  upsampleAdd(out, n, acc, work, 1);
  return new Field(n, out);
}

/** Domain-warped tileable fBm. The default for anything organic. */
export function warpedTile(n, opts = {}) {
  const { warp = 12, seed = 1 } = opts;
  const base = fbmTile(n, opts);
  const wx = fbmTile(n, { seed: seed + 991, freq: Math.max(2, (opts.freq ?? 4) >> 1), octaves: 3 }).scaleBias(2, -1);
  const wy = fbmTile(n, { seed: seed + 1777, freq: Math.max(2, (opts.freq ?? 4) >> 1), octaves: 3 }).scaleBias(2, -1);
  return base.warp(wx, wy, warp);
}

/**
 * Tileable Worley / cellular noise.
 * mode: 'f1' (pebbles) | 'f2f1' (cracks — 0 on the cell boundary) | 'id'
 */
export function worleyTile(n, {
  seed = 1, cells = 8, jitter = 1, mode = 'f1', res = 0,
} = {}) {
  // Crack modes need the crease at the cell boundary to survive upsampling, so
  // they get a denser working resolution than the smooth F1 pebble mode.
  const mult = mode === 'f2f1' ? 20 : mode === 'id' ? 16 : 14;
  const R = res || Math.min(n, Math.max(64, pow2ceil(cells * mult)));
  const out = new Float32Array(R * R);
  const cs = cells / R; // cell units per pixel

  // Feature points are hashed once per cell, never per pixel — this is the
  // difference between a 5 ms field and a 50 ms one.
  const fx = new Float32Array(cells * cells);
  const fy = new Float32Array(cells * cells);
  const fid = new Float32Array(cells * cells);
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      const h = ihash(cx, cy, seed);
      const i = cy * cells + cx;
      fx[i] = ((h & 0xffff) / 65536 - 0.5) * jitter + 0.5;
      fy[i] = (((h >>> 16) & 0xffff) / 65536 - 0.5) * jitter + 0.5;
      fid[i] = ((h >>> 8) & 0xffff) / 65536;
    }
  }

  for (let y = 0; y < R; y++) {
    const py = y * cs;
    const cy = Math.floor(py);
    for (let x = 0; x < R; x++) {
      const px = x * cs;
      const cx = Math.floor(px);
      let f1 = 99, f2 = 99, id = 0;
      for (let j = -1; j <= 1; j++) {
        const gy = cy + j;
        const wy = ((gy % cells) + cells) % cells;
        const row = wy * cells;
        for (let i = -1; i <= 1; i++) {
          const gx = cx + i;
          const wx = ((gx % cells) + cells) % cells;
          const fi = row + wx;
          const dx = gx + fx[fi] - px;
          const dy = gy + fy[fi] - py;
          const d = dx * dx + dy * dy;
          if (d < f1) { f2 = f1; f1 = d; id = fid[fi]; }
          else if (d < f2) { f2 = d; }
        }
      }
      const i2 = y * R + x;
      if (mode === 'f2f1') out[i2] = Math.min(1, (Math.sqrt(f2) - Math.sqrt(f1)) * 1.35);
      else if (mode === 'id') out[i2] = id;
      else out[i2] = Math.min(1, Math.sqrt(f1) * 1.25);
    }
  }
  if (R === n) return new Field(n, out);
  const up = new Float32Array(n * n);
  // Cell ids are labels, not signal — blending them would invent new cells.
  if (mode === 'id') upsampleNearest(up, n, out, R);
  else upsampleAdd(up, n, out, R, 1);
  return new Field(n, up);
}

/** Thin crack web: 1 on the crack, 0 elsewhere. */
export function crackTile(n, { seed = 1, cells = 7, width = 0.06, warp = 0, octaves = 1 } = {}) {
  let f = worleyTile(n, { seed, cells, mode: 'f2f1' });
  if (octaves > 1) {
    const g = worleyTile(n, { seed: seed + 313, cells: cells * 2, mode: 'f2f1' });
    f.minWith(g);
  }
  if (warp > 0) {
    const wx = fbmTile(n, { seed: seed + 55, freq: 6, octaves: 3 }).scaleBias(2, -1);
    const wy = fbmTile(n, { seed: seed + 77, freq: 6, octaves: 3 }).scaleBias(2, -1);
    f.warp(wx, wy, warp);
  }
  return f.smoothstep(width, width * 2.6).invert();
}

/** Square / sine / triangle stripes. `axis` 'x' repeats along U. */
export function stripeTile(n, {
  axis = 'x', period = 32, duty = 0.5, soft = 0.08, profile = 'square', phase = 0,
} = {}) {
  // A stripe only varies along one axis, so the profile is solved once into a
  // 1-D lookup and broadcast. No trig or smoothstep in the pixel loop.
  const lut = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = ((i / period) + phase) % 1;
    const u = t < 0 ? t + 1 : t;
    if (profile === 'sine') lut[i] = 0.5 - 0.5 * Math.cos(u * Math.PI * 2);
    else if (profile === 'tri') lut[i] = u < 0.5 ? u * 2 : 2 - u * 2;
    else lut[i] = smoothstep(0, soft, u) * (1 - smoothstep(duty - soft, duty, u));
  }
  const f = new Field(n);
  const d = f.data;
  if (axis === 'x') {
    for (let y = 0; y < n; y++) d.set(lut, y * n);
  } else {
    for (let y = 0; y < n; y++) d.fill(lut[y], y * n, y * n + n);
  }
  return f;
}

/** Running-bond brick layout. Returns mortar mask, per-brick id and local UV. */
export function brickTile(n, { rows = 8, cols = 4, mortar = 0.05, jitter = 0.12, seed = 1 } = {}) {
  const mortarF = new Field(n);
  const idF = new Field(n);
  const localY = new Field(n);
  const bh = n / rows, bw = n / cols;
  const md = mortarF.data, idd = idF.data, ly = localY.data;

  // The two running-bond offsets are the only column layouts that exist, so
  // the per-column cell index, local u and joint falloff are solved twice and
  // reused for every row.
  const cIdx = [new Int32Array(n), new Int32Array(n)];
  const mxF = [new Float32Array(n), new Float32Array(n)];
  for (let v = 0; v < 2; v++) {
    const off = v * 0.5;
    for (let x = 0; x < n; x++) {
      const xs = x / bw + off;
      const c = Math.floor(xs);
      const fx = xs - c;
      cIdx[v][x] = c;
      mxF[v][x] = smoothstep(0, mortar, Math.min(fx, 1 - fx));
    }
  }

  for (let y = 0; y < n; y++) {
    const r = Math.floor(y / bh);
    const fy = (y - r * bh) / bh;
    const v = r & 1;
    const cRow = cIdx[v], mRow = mxF[v];
    const myS = smoothstep(0, mortar * (bw / bh), Math.min(fy, 1 - fy));
    const row = y * n;
    let lastC = -999999, h = 0, idv = 0;
    for (let x = 0; x < n; x++) {
      const c = cRow[x];
      if (c !== lastC) {
        lastC = c;
        h = ihash(c, r, seed);
        idv = clamp(((h >>> 8) & 0xffff) / 65536 + ((h & 0xff) / 255 - 0.5) * jitter, 0, 1);
      }
      const i = row + x;
      md[i] = 1 - Math.min(mRow[x], myS);   // 1 in the mortar joint
      idd[i] = idv;
      ly[i] = fy;
    }
  }
  return { mortar: mortarF, id: idF, localY };
}

/** Vertical or horizontal plank layout with per-plank identity. */
export function plankTile(n, { count = 5, gap = 0.012, vertical = false, seed = 1 } = {}) {
  const gapF = new Field(n);
  const idF = new Field(n);
  const acrossF = new Field(n);
  const pw = n / count;
  const gd = gapF.data, idd = idF.data, ad = acrossF.data;
  // Planks vary along one axis only — solve a 1-D strip and broadcast it.
  const lg = new Float32Array(n), li = new Float32Array(n), la = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const across = i / pw;
    const p = Math.floor(across);
    const fa = across - p;
    const h = ihash(p, 17, seed);
    lg[i] = 1 - smoothstep(0, gap * count, Math.min(fa, 1 - fa));
    li[i] = ((h >>> 8) & 0xffff) / 65536;
    la[i] = fa;
  }
  for (let y = 0; y < n; y++) {
    const row = y * n;
    if (vertical) {
      gd.set(lg, row); idd.set(li, row); ad.set(la, row);
    } else {
      gd.fill(lg[y], row, row + n);
      idd.fill(li[y], row, row + n);
      ad.fill(la[y], row, row + n);
    }
  }
  return { gap: gapF, id: idF, across: acrossF };
}

/**
 * Scattered soft dots — pebbles, pocking, spangle, rivets.
 * `grid` lays them on a jittered lattice (rivet rows); otherwise pure scatter.
 */
export function dotTile(n, {
  seed = 1, count = 120, radius = 6, radiusJitter = 0.6, falloff = 2,
  grid = 0, gridJitter = 0.25, mode = 'max',
} = {}) {
  const f = new Field(n);
  const d = f.data;
  const rng = mulberry32(seed >>> 0);
  const pts = [];
  if (grid > 0) {
    const step = n / grid;
    for (let gy = 0; gy < grid; gy++) {
      for (let gx = 0; gx < grid; gx++) {
        pts.push([
          (gx + 0.5 + (rng() - 0.5) * gridJitter) * step,
          (gy + 0.5 + (rng() - 0.5) * gridJitter) * step,
          radius * (1 + (rng() - 0.5) * radiusJitter),
        ]);
      }
    }
  } else {
    for (let i = 0; i < count; i++) {
      pts.push([rng() * n, rng() * n, radius * (1 + (rng() - 0.5) * radiusJitter)]);
    }
  }
  for (const [cx, cy, r] of pts) {
    const ri = Math.ceil(r) + 1;
    for (let dy = -ri; dy <= ri; dy++) {
      const yy = ((Math.round(cy) + dy) % n + n) % n;
      const row = yy * n;
      for (let dx = -ri; dx <= ri; dx++) {
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > r) continue;
        const v = Math.pow(1 - dist / r, falloff);
        const xx = ((Math.round(cx) + dx) % n + n) % n;
        const i = row + xx;
        if (mode === 'add') d[i] += v; else if (d[i] < v) d[i] = v;
      }
    }
  }
  f.pts = pts;
  return f;
}

/**
 * Directional streaks. This is what rust bleed, water staining and soot
 * runs are all built from — a start point, a direction, a taper and noise.
 */
export function streakTile(n, {
  seed = 1, count = 26, from = null, dir = [0, 1], length = 0.45, lengthJitter = 0.6,
  width = 3.5, widthJitter = 0.7, wobble = 0.14, taper = 1.6, spread = 1,
} = {}) {
  const f = new Field(n);
  const d = f.data;
  const rng = mulberry32(seed >>> 0);
  const wob = fbmTile(n, { seed: seed + 421, freq: 5, octaves: 2 }).scaleBias(2, -1);
  const origins = [];
  if (from && from.length) {
    for (let i = 0; i < count; i++) {
      const p = from[i % from.length];
      origins.push([p[0] + (rng() - 0.5) * 6 * spread, p[1] + (rng() - 0.5) * 3]);
    }
  } else {
    for (let i = 0; i < count; i++) origins.push([rng() * n, rng() * n]);
  }
  const dl = Math.hypot(dir[0], dir[1]) || 1;
  const dxn = dir[0] / dl, dyn = dir[1] / dl;
  for (const [ox, oy] of origins) {
    const L = n * length * (1 + (rng() - 0.5) * lengthJitter);
    const W = width * (1 + (rng() - 0.5) * widthJitter);
    const steps = Math.max(2, Math.ceil(L));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const w = Math.max(0.6, W * Math.pow(1 - t, taper * 0.4));
      const amp = Math.pow(1 - t, taper);
      const jx = wob.sample(ox + s * dxn, oy + s * dyn) * wobble * s;
      const cx = ox + dxn * s - dyn * jx;
      const cy = oy + dyn * s + dxn * jx;
      const ri = Math.ceil(w);
      for (let dy = -ri; dy <= ri; dy++) {
        const yy = ((Math.round(cy) + dy) % n + n) % n;
        const row = yy * n;
        for (let dx = -ri; dx <= ri; dx++) {
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist > w) continue;
          const v = amp * (1 - dist / w) * (1 - dist / w);
          const i = row + ((Math.round(cx) + dx) % n + n) % n;
          if (d[i] < v) d[i] = v;
        }
      }
    }
  }
  // Break the streaks up so they read as staining, not as painted lines.
  const grain = fbmTile(n, { seed: seed + 8123, freq: 10, octaves: 3 }).stretch(1, 0.28);
  return f.mul(grain.scaleBias(0.85, 0.3)).clamp01();
}

/** Fine directional scratches — abrasion, brushing, wiper arcs. */
export function scratchTile(n, {
  seed = 1, count = 60, angle = 0, angleJitter = 0.5, length = 0.3,
  lengthJitter = 0.8, width = 1.0, depth = 1, curve = 0.0,
} = {}) {
  const f = new Field(n);
  const d = f.data;
  const rng = mulberry32(seed >>> 0);
  for (let i = 0; i < count; i++) {
    const a = angle + (rng() - 0.5) * angleJitter * Math.PI;
    const L = n * length * (0.2 + rng() * lengthJitter);
    const w = width * (0.5 + rng());
    const amp = depth * (0.25 + rng() * 0.75);
    let cx = rng() * n, cy = rng() * n;
    const c = (rng() - 0.5) * curve;
    for (let s = 0; s < L; s++) {
      const aa = a + c * (s / L);
      cx += Math.cos(aa);
      cy += Math.sin(aa);
      const ri = Math.ceil(w) + 1;
      for (let dy = -ri; dy <= ri; dy++) {
        const yy = ((Math.round(cy) + dy) % n + n) % n;
        for (let dx = -ri; dx <= ri; dx++) {
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist > w) continue;
          const v = amp * (1 - dist / w);
          const idx = yy * n + ((Math.round(cx) + dx) % n + n) % n;
          if (d[idx] < v) d[idx] = v;
        }
      }
    }
  }
  return f;
}

/** Linear ramp along V (0 at top of the texture, 1 at the bottom). */
export function gradientTile(n, { axis = 'y', from = 0, to = 1, power = 1 } = {}) {
  const lut = new Float32Array(n);
  for (let i = 0; i < n; i++) lut[i] = from + (to - from) * Math.pow(i / (n - 1), power);
  const f = new Field(n);
  const d = f.data;
  if (axis === 'y') {
    for (let y = 0; y < n; y++) d.fill(lut[y], y * n, y * n + n);
  } else {
    for (let y = 0; y < n; y++) d.set(lut, y * n);
  }
  return f;
}

// ---------------------------------------------------------------------------
// grunge library
// ---------------------------------------------------------------------------

/**
 * Stackable weathering masks. Every one of these is a *story*, not a noise
 * pattern: things run downward, dust settles on horizontals, sun chalks the
 * upward face, salt blooms out of masonry.
 *
 * types:
 *   rust        blotchy oxide patches
 *   rustBleed   rust running downward from fastener points (pass `points`)
 *   dust        settled dust, biased to the upper-facing half and crevices
 *   soot        smoke deposit, biased upward (heat rises)
 *   water       long vertical water staining with hard edges
 *   salt        efflorescence bloom out of porous material
 *   chalk       UV-chalked paint on the sun-facing half
 *   peel        paint peeling in flakes with hard torn edges
 *   pock        bullet / hail pocking
 *   oil         pooled oil, blotchy and glossy
 *   mould       damp organic growth in the lower crevices
 */
export function makeGrunge({
  n = 512, seed = 1, type = 'rust', amount = 1, points = null, scale = 1, cavity = null,
} = {}) {
  const S = (k) => (hashSeed(type) + seed + k) | 0;
  switch (type) {
    case 'rust': {
      const blotch = warpedTile(n, { seed: S(1), freq: Math.max(2, Math.round(3 * scale)), octaves: 5, warp: 16 });
      const fine = fbmTile(n, { seed: S(2), freq: Math.max(4, Math.round(10 * scale)), octaves: 3 });
      return blotch.mul(0.75).addScaled(fine, 0.35).smoothstep(0.42, 0.72).mul(amount);
    }
    case 'rustBleed': {
      const pts = points || null;
      const s = streakTile(n, {
        seed: S(3), count: pts ? pts.length * 2 : 22, from: pts, dir: [0, 1],
        length: 0.3, width: 3.2, taper: 1.9, wobble: 0.1,
      });
      const halo = pts ? dotTile(n, { seed: S(4), count: 0, radius: 5 }) : null;
      if (halo && pts) {
        for (const p of pts) {
          const r = 6;
          for (let dy = -r; dy <= r; dy++) {
            for (let dx = -r; dx <= r; dx++) {
              const dist = Math.hypot(dx, dy);
              if (dist > r) continue;
              const i = (((Math.round(p[1]) + dy) % n + n) % n) * n + ((Math.round(p[0]) + dx) % n + n) % n;
              const v = Math.pow(1 - dist / r, 1.5);
              if (halo.data[i] < v) halo.data[i] = v;
            }
          }
        }
        s.maxWith(halo);
      }
      return s.mul(amount);
    }
    case 'dust': {
      const settle = fbmTile(n, { seed: S(5), freq: Math.max(2, Math.round(5 * scale)), octaves: 4 }).contrast(0.7, 0.5);
      if (cavity) settle.mul(cavity.clone().invert().scaleBias(0.8, 0.35));
      const grain = fbmTile(n, { seed: S(6), freq: 22, octaves: 2 }).scaleBias(0.25, 0.8);
      return settle.mul(grain).clamp01().mul(amount);
    }
    case 'soot': {
      const rise = gradientTile(n, { axis: 'y', from: 1, to: 0, power: 1.7 });
      const plume = warpedTile(n, { seed: S(7), freq: 3, octaves: 5, warp: 22 }).smoothstep(0.3, 0.85);
      return rise.mul(plume).clamp01().mul(amount);
    }
    case 'water': {
      const s = streakTile(n, {
        seed: S(8), count: 12, dir: [0, 1], length: 0.75, lengthJitter: 0.9,
        width: 5.5, widthJitter: 1.0, taper: 0.7, wobble: 0.05,
      });
      const edges = fbmTile(n, { seed: S(9), freq: 16, octaves: 2 }).stretch(1, 0.15);
      return s.mul(edges.scaleBias(0.5, 0.7)).clamp01().mul(amount);
    }
    case 'salt': {
      const bloom = warpedTile(n, { seed: S(10), freq: 4, octaves: 4, warp: 20 }).smoothstep(0.55, 0.9);
      const crystal = fbmTile(n, { seed: S(11), freq: 22, octaves: 2 }).smoothstep(0.5, 0.78);
      return bloom.mul(crystal.scaleBias(0.7, 0.45)).clamp01().mul(amount);
    }
    case 'chalk': {
      const up = gradientTile(n, { axis: 'y', from: 1, to: 0.05, power: 1.4 });
      const patch = fbmTile(n, { seed: S(12), freq: 4, octaves: 4 }).contrast(1.3, 0.5);
      return up.mul(patch).clamp01().mul(amount);
    }
    case 'peel': {
      const region = warpedTile(n, { seed: S(13), freq: Math.max(2, Math.round(4 * scale)), octaves: 4, warp: 18 });
      const flake = worleyTile(n, { seed: S(14), cells: Math.max(4, Math.round(10 * scale)), mode: 'f1' });
      return region.mul(0.8).addScaled(flake, 0.4).smoothstep(0.52, 0.6).mul(amount);
    }
    case 'pock': {
      const hits = dotTile(n, { seed: S(15), count: Math.round(26 * amount), radius: 4 * scale, radiusJitter: 1.1, falloff: 1.2 });
      const halo = dotTile(n, { seed: S(15), count: Math.round(26 * amount), radius: 11 * scale, radiusJitter: 1.1, falloff: 3 });
      return hits.maxWith(halo.mul(0.45));
    }
    case 'oil': {
      const pool = warpedTile(n, { seed: S(16), freq: 3, octaves: 4, warp: 24 }).smoothstep(0.5, 0.72);
      const drip = streakTile(n, { seed: S(17), count: 8, dir: [0, 1], length: 0.35, width: 2.2, taper: 1.4 });
      return pool.maxWith(drip.mul(0.8)).mul(amount);
    }
    case 'mould': {
      const low = gradientTile(n, { axis: 'y', from: 0.05, to: 1, power: 1.9 });
      const growth = warpedTile(n, { seed: S(18), freq: 8, octaves: 5, warp: 14 }).smoothstep(0.5, 0.8);
      return low.mul(growth).clamp01().mul(amount);
    }
    default:
      return fbmTile(n, { seed: S(19), freq: 6, octaves: 4 }).mul(amount);
  }
}

// ---------------------------------------------------------------------------
// height -> normal / AO
// ---------------------------------------------------------------------------

/**
 * Sobel normal map. This is the single most important function in the module:
 * it is what makes a surface catch a low sun instead of looking like printed
 * paper. Returns RGBA bytes in tangent space (+Y up), wrapped at the edges.
 *
 * @param {Field|Float32Array} height  height in 0..1
 * @param {number} strength            1 = subtle, 3 = pronounced
 * @param {number} [n]                 required when passing a raw array
 */
export function normalFromHeight(height, strength = 1, n = 0) {
  const h = height instanceof Field ? height.data : height;
  const N = height instanceof Field ? height.n : (n || Math.round(Math.sqrt(h.length)));
  const out = new Uint8ClampedArray(N * N * 4);
  const k = strength * N * 0.02;
  // Neighbour indices precomputed per axis — works for any N, no modulo inside.
  const im = new Int32Array(N), ip = new Int32Array(N);
  for (let i = 0; i < N; i++) { im[i] = (i - 1 + N) % N; ip[i] = (i + 1) % N; }
  for (let y = 0; y < N; y++) {
    const r = y * N, rm = im[y] * N, rp = ip[y] * N;
    for (let x = 0; x < N; x++) {
      const xm = im[x], xp = ip[x];
      const tl = h[rm + xm], t = h[rm + x], tr = h[rm + xp];
      const l = h[r + xm], rr = h[r + xp];
      const bl = h[rp + xm], b = h[rp + x], br = h[rp + xp];
      const dx = (tr + 2 * rr + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      // `flipY` is on, so image-space +Y is texture-space -V: the green
      // channel takes +dy where the red channel takes -dx.
      let nx = -dx * k, ny = dy * k, nz = 1;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      nx *= inv; ny *= inv; nz *= inv;
      const i = (r + x) * 4;
      out[i] = (nx * 0.5 + 0.5) * 255;
      out[i + 1] = (ny * 0.5 + 0.5) * 255;
      out[i + 2] = (nz * 0.5 + 0.5) * 255;
      out[i + 3] = 255;
    }
  }
  return out;
}

/**
 * Cheap multi-scale cavity occlusion. Compares the height against progressively
 * blurred copies of itself — crevices sit below their neighbourhood and come
 * out dark, ridges come out clean. Returns a Field in 0..1.
 */
export function aoFromHeight(height, { strength = 1.6, radii = [2, 7, 18], weights = [0.5, 0.32, 0.18] } = {}) {
  const h = height instanceof Field ? height : new Field(Math.round(Math.sqrt(height.length)), height);
  const ao = Field.filled(h.n, 1);
  for (let i = 0; i < radii.length; i++) {
    const b = h.clone().blur(radii[i], 1);
    const bd = b.data, hd = h.data, ad = ao.data;
    const w = weights[i] * strength;
    for (let j = 0; j < ad.length; j++) {
      const diff = bd[j] - hd[j];
      if (diff > 0) ad[j] -= diff * w;
    }
  }
  return ao.clamp01();
}

// ---------------------------------------------------------------------------
// Bake — the layered compositor
// ---------------------------------------------------------------------------

const _c3 = (c) => (Array.isArray(c) ? c : srgb01(c));

/**
 * A material bake in progress. Holds albedo (sRGB 0..1), roughness, metalness,
 * height and optional emissive/opacity buffers, plus operators for painting
 * them through masks.
 */
export class Bake {
  constructor(n, seed) {
    this.n = n;
    this.seed = seed >>> 0;
    this.rng = mulberry32(this.seed);
    this.alb = new Float32Array(n * n * 3);
    this.rough = new Float32Array(n * n).fill(0.8);
    this.metal = new Float32Array(n * n);
    this.height = Field.filled(n, 0.5);
    this.emis = null;
    this.opacity = null;
    this.normalStrength = 1.2;
    this.aoStrength = 1.5;
  }

  /** New field helpers bound to this bake's size and seed stream. */
  seedFor(tag) { return (this.seed + hashSeed(tag)) | 0; }

  // ---- albedo ----

  base(color) {
    const [r, g, b] = _c3(color);
    const a = this.alb;
    for (let i = 0; i < a.length; i += 3) { a[i] = r; a[i + 1] = g; a[i + 2] = b; }
    return this;
  }

  /** Albedo = lerp(colorA, colorB, field). */
  paint(field, colorA, colorB) {
    const [r0, g0, b0] = _c3(colorA);
    const [r1, g1, b1] = _c3(colorB);
    const a = this.alb, f = field.data;
    for (let i = 0, j = 0; i < f.length; i++, j += 3) {
      const t = f[i] < 0 ? 0 : f[i] > 1 ? 1 : f[i];
      a[j] = r0 + (r1 - r0) * t;
      a[j + 1] = g0 + (g1 - g0) * t;
      a[j + 2] = b0 + (b1 - b0) * t;
    }
    return this;
  }

  /** Blend a colour in through a mask. The main weathering verb. */
  mixColor(mask, color, amount = 1) {
    const [r, g, b] = _c3(color);
    const a = this.alb, m = mask.data;
    for (let i = 0, j = 0; i < m.length; i++, j += 3) {
      const t = clamp(m[i] * amount, 0, 1);
      a[j] += (r - a[j]) * t;
      a[j + 1] += (g - a[j + 1]) * t;
      a[j + 2] += (b - a[j + 2]) * t;
    }
    return this;
  }

  /** Two-tone weathering: colour varies within the mask by a second field. */
  mixColorVaried(mask, colorA, colorB, variation, amount = 1) {
    const [r0, g0, b0] = _c3(colorA);
    const [r1, g1, b1] = _c3(colorB);
    const a = this.alb, m = mask.data, v = variation.data;
    for (let i = 0, j = 0; i < m.length; i++, j += 3) {
      const t = clamp(m[i] * amount, 0, 1);
      const u = clamp(v[i], 0, 1);
      const r = r0 + (r1 - r0) * u, g = g0 + (g1 - g0) * u, b = b0 + (b1 - b0) * u;
      a[j] += (r - a[j]) * t;
      a[j + 1] += (g - a[j + 1]) * t;
      a[j + 2] += (b - a[j + 2]) * t;
    }
    return this;
  }

  /** Multiply albedo brightness by lerp(lo, hi, field) — dirt, shading, wear. */
  mulLuma(field, lo, hi) {
    const a = this.alb, f = field.data;
    for (let i = 0, j = 0; i < f.length; i++, j += 3) {
      const k = lo + (hi - lo) * clamp(f[i], 0, 1);
      a[j] *= k; a[j + 1] *= k; a[j + 2] *= k;
    }
    return this;
  }

  /** Pull saturation out through a mask — sun bleaching, chalking. */
  desaturate(mask, amount = 1) {
    const a = this.alb, m = mask.data;
    for (let i = 0, j = 0; i < m.length; i++, j += 3) {
      const t = clamp(m[i] * amount, 0, 1);
      const l = a[j] * 0.299 + a[j + 1] * 0.587 + a[j + 2] * 0.114;
      a[j] += (l - a[j]) * t;
      a[j + 1] += (l - a[j + 1]) * t;
      a[j + 2] += (l - a[j + 2]) * t;
    }
    return this;
  }

  // ---- roughness / metalness ----

  roughness(field, lo, hi) {
    const r = this.rough, f = field.data;
    for (let i = 0; i < f.length; i++) r[i] = lo + (hi - lo) * clamp(f[i], 0, 1);
    return this;
  }

  roughFlat(v) { this.rough.fill(v); return this; }

  /** Push roughness toward `value` through a mask. */
  roughMix(mask, value, amount = 1) {
    const r = this.rough, m = mask.data;
    for (let i = 0; i < m.length; i++) {
      const t = clamp(m[i] * amount, 0, 1);
      r[i] += (value - r[i]) * t;
    }
    return this;
  }

  metalFlat(v) { this.metal.fill(v); return this; }

  metalMix(mask, value, amount = 1) {
    const mm = this.metal, m = mask.data;
    for (let i = 0; i < m.length; i++) {
      const t = clamp(m[i] * amount, 0, 1);
      mm[i] += (value - mm[i]) * t;
    }
    return this;
  }

  // ---- height ----

  setHeight(field) { this.height = field.clone(); return this; }
  addHeight(field, scale) { this.height.addScaled(field, scale); return this; }
  subHeight(field, scale) { this.height.addScaled(field, -scale); return this; }

  // ---- emissive / opacity ----

  emissive(mask, color, strength = 1) {
    if (!this.emis) this.emis = new Float32Array(this.n * this.n * 3);
    const [r, g, b] = _c3(color);
    const e = this.emis, m = mask.data;
    for (let i = 0, j = 0; i < m.length; i++, j += 3) {
      const t = clamp(m[i] * strength, 0, 4);
      if (e[j] < r * t) e[j] = r * t;
      if (e[j + 1] < g * t) e[j + 1] = g * t;
      if (e[j + 2] < b * t) e[j + 2] = b * t;
    }
    return this;
  }

  alpha(field) { this.opacity = field.clone().clamp01(); return this; }
}

// ---------------------------------------------------------------------------
// TextureForge
// ---------------------------------------------------------------------------

export class TextureForge {
  constructor({ anisotropy = 1, size = 512, heroSize = 1024 } = {}) {
    this.anisotropy = anisotropy;
    this.size = size;
    this.heroSize = heroSize;
    this._sets = new Map();      // id -> texture set
    this._textures = new Map();  // key -> single texture
    this._disposables = [];
    this.stats = { bakes: 0, ms: 0, textures: 0 };
  }

  sizeFor(hero) { return hero ? this.heroSize : this.size; }

  /** Cache-aware single-texture creation from a draw callback. */
  cachedTexture(key, factory) {
    let t = this._textures.get(key);
    if (t) return t;
    t = factory();
    t.name = t.name || key;
    this._textures.set(key, t);
    this._disposables.push(t);
    this.stats.textures++;
    return t;
  }

  hasSet(id) { return this._sets.has(id); }
  getSet(id) { return this._sets.get(id); }

  /** Drop a cached set and free its textures (used by the boot warm-up). */
  discard(id) {
    const set = this._sets.get(id);
    if (!set) return;
    this._sets.delete(id);
    for (const t of [set.albedo, set.normal, set.orm, set.emissive]) {
      if (!t) continue;
      t.dispose();
      const i = this._disposables.indexOf(t);
      if (i >= 0) this._disposables.splice(i, 1);
    }
  }

  /**
   * Run a bake recipe and resolve it into textures.
   *
   * @param {string} id
   * @param {(b: Bake, forge: TextureForge) => void} recipe
   * @param {{hero?:boolean, size?:number, seed?:number}} opts
   * @returns {{albedo, normal, orm, roughness, ao, metalness, emissive, alphaMap, n}}
   */
  bakeSet(id, recipe, opts = {}) {
    const cached = this._sets.get(id);
    if (cached) return cached;
    const t0 = (typeof performance !== 'undefined' ? performance.now() : 0);

    const n = opts.size || this.sizeFor(opts.hero);
    const seed = opts.seed ?? hashSeed(id);
    const b = new Bake(n, seed);
    recipe(b, this);

    const set = this._resolve(id, b);
    this._sets.set(id, set);
    this.stats.bakes++;
    this.stats.ms += (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    return set;
  }

  _resolve(id, b) {
    const n = b.n;
    const px = n * n;

    // --- albedo (+ optional alpha) ---
    const albCanvas = makeCanvas(n);
    const actx = albCanvas.getContext('2d', { willReadFrequently: false });
    const albImg = actx.createImageData(n, n);
    const ad = albImg.data;
    const alb = b.alb, op = b.opacity ? b.opacity.data : null;
    for (let i = 0, j = 0; i < px; i++, j += 3) {
      const k = i * 4;
      ad[k] = alb[j] * 255;
      ad[k + 1] = alb[j + 1] * 255;
      ad[k + 2] = alb[j + 2] * 255;
      ad[k + 3] = op ? op[i] * 255 : 255;
    }
    actx.putImageData(albImg, 0, 0);
    const albedo = canvasTexture(albCanvas, {
      srgb: true, anisotropy: this.anisotropy, name: `${id}:albedo`,
    });

    // --- normal ---
    const nrmBytes = normalFromHeight(b.height, b.normalStrength);
    const nrmCanvas = makeCanvas(n);
    const nctx = nrmCanvas.getContext('2d');
    const nrmImg = nctx.createImageData(n, n);
    nrmImg.data.set(nrmBytes);
    nctx.putImageData(nrmImg, 0, 0);
    const normal = canvasTexture(nrmCanvas, {
      srgb: false, anisotropy: this.anisotropy, name: `${id}:normal`,
    });

    // --- ORM: R = occlusion, G = roughness, B = metalness ---
    const ao = aoFromHeight(b.height, { strength: b.aoStrength });
    const ormCanvas = makeCanvas(n);
    const octx = ormCanvas.getContext('2d');
    const ormImg = octx.createImageData(n, n);
    const od = ormImg.data;
    const aod = ao.data, rd = b.rough, md = b.metal;
    for (let i = 0; i < px; i++) {
      const k = i * 4;
      od[k] = aod[i] * 255;
      od[k + 1] = clamp(rd[i], 0.02, 1) * 255;
      od[k + 2] = clamp(md[i], 0, 1) * 255;
      od[k + 3] = 255;
    }
    octx.putImageData(ormImg, 0, 0);
    const orm = canvasTexture(ormCanvas, {
      srgb: false, anisotropy: this.anisotropy, name: `${id}:orm`,
    });

    // --- emissive ---
    let emissive = null;
    if (b.emis) {
      const eCanvas = makeCanvas(n);
      const ectx = eCanvas.getContext('2d');
      const eImg = ectx.createImageData(n, n);
      const ed = eImg.data, es = b.emis;
      for (let i = 0, j = 0; i < px; i++, j += 3) {
        const k = i * 4;
        ed[k] = clamp(es[j], 0, 1) * 255;
        ed[k + 1] = clamp(es[j + 1], 0, 1) * 255;
        ed[k + 2] = clamp(es[j + 2], 0, 1) * 255;
        ed[k + 3] = 255;
      }
      ectx.putImageData(eImg, 0, 0);
      emissive = canvasTexture(eCanvas, {
        srgb: true, anisotropy: this.anisotropy, name: `${id}:emissive`,
      });
    }

    const set = {
      n,
      albedo,
      normal,
      orm,
      roughness: orm,   // G channel
      ao: orm,          // R channel
      metalness: orm,   // B channel
      emissive,
      // Opacity rides in the albedo's alpha channel — three multiplies it into
      // diffuseColor.a directly, so no separate alphaMap (and no extra sampler).
      hasAlpha: !!b.opacity,
      _heightRange: b.height.minmax(),
    };
    this._disposables.push(albedo, normal, orm);
    if (emissive) this._disposables.push(emissive);
    return set;
  }

  dispose() {
    for (const t of this._disposables) t.dispose?.();
    this._disposables.length = 0;
    this._sets.clear();
    this._textures.clear();
  }
}

// Re-export the core noise helpers so material recipes need a single import.
export { mulberry32, hashSeed, Simplex, fbm2, ridged2, warpedFbm2, clamp, lerp, smoothstep };

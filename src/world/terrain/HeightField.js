import {
  Simplex, fbm2, ridged2, clamp, lerp, smoothstep, mulberry32,
} from '../../core/Noise.js';
import {
  MAP_SIZE, LANDMARKS, SPAWN, TERRAIN_STAMPS, PADS, ROADS, RIVER,
} from './Layout.js';

/**
 * The heightfield. Everything that makes the wasteland read as *land* rather
 * than as a noise function lives here.
 *
 * Pipeline (each phase yields to the event loop so the boot terminal paints):
 *   A  landform     — domain-warped continental base + ridged multifractal
 *                     mesas + a mountain rim so the horizon is never fog,
 *                     evaluated cheaply at 256 and upsampled.
 *   B  detail       — two octaves at 512.
 *   C  hydraulic    — droplet erosion. Carves gullies, drops sediment fans.
 *   D  thermal      — talus slumping to the angle of repose.
 *   E  refine       — upsample to 1024, add the finest octave.
 *   F  hydrology    — flow accumulation -> tributary gullies + the authored
 *                     dry riverbed, carved with a parabolic channel.
 *   G  landmarks    — crater, hill/mesa stamps, building pads, road grading.
 *   H  derive       — slope / curvature / flow / radiation / road masks that
 *                     the splat maps and gameplay queries read.
 *
 * `heightAt` bilinearly samples `this.height` directly. It is called several
 * times per frame per actor, so it allocates nothing and branches minimally.
 */

export const HM_N = 1024;                       // final heightmap resolution
export const HM_STEP = MAP_SIZE / HM_N;         // 1.5625 m per cell
export const HM_HALF = MAP_SIZE / 2;            // 800

const BASE_N = 256;                             // landform evaluation grid
const ERO_N = 512;                              // erosion working grid

const idx = (n, x, y) => y * n + x;

/* ------------------------------------------------------------------ helpers */

function bilinearSample(arr, n, gx, gy) {
  const x0 = gx | 0, y0 = gy | 0;
  const x1 = x0 + 1 < n ? x0 + 1 : n - 1;
  const y1 = y0 + 1 < n ? y0 + 1 : n - 1;
  const fx = gx - x0, fy = gy - y0;
  const r0 = y0 * n, r1 = y1 * n;
  const a = arr[r0 + x0], b = arr[r0 + x1];
  const c = arr[r1 + x0], d = arr[r1 + x1];
  const t = a + (b - a) * fx;
  return t + ((c + (d - c) * fx) - t) * fy;
}

function upsample(src, sn, dst, dn) {
  const k = (sn - 1) / (dn - 1);
  for (let j = 0; j < dn; j++) {
    const sy = j * k;
    const y0 = sy | 0, fy = sy - y0;
    const y1 = y0 + 1 < sn ? y0 + 1 : sn - 1;
    const r0 = y0 * sn, r1 = y1 * sn;
    const row = j * dn;
    for (let i = 0; i < dn; i++) {
      const sx = i * k;
      const x0 = sx | 0, fx = sx - x0;
      const x1 = x0 + 1 < sn ? x0 + 1 : sn - 1;
      const a = src[r0 + x0], b = src[r0 + x1];
      const c = src[r1 + x0], d = src[r1 + x1];
      const t = a + (b - a) * fx;
      dst[row + i] = t + ((c + (d - c) * fx) - t) * fy;
    }
  }
}

function downsample(src, sn, dst, dn) {
  const k = sn / dn;
  for (let j = 0; j < dn; j++) {
    for (let i = 0; i < dn; i++) {
      let s = 0, c = 0;
      const y0 = (j * k) | 0, y1 = Math.min(sn, ((j + 1) * k) | 0);
      const x0 = (i * k) | 0, x1 = Math.min(sn, ((i + 1) * k) | 0);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += src[y * sn + x]; c++; }
      dst[j * dn + i] = c ? s / c : 0;
    }
  }
}

/** 3x3 tent blur, `strength` in [0,1]. Preserves the array in `tmp`. */
function blur(arr, n, tmp, strength = 1) {
  tmp.set(arr);
  for (let y = 0; y < n; y++) {
    const ym = y > 0 ? y - 1 : 0, yp = y < n - 1 ? y + 1 : n - 1;
    for (let x = 0; x < n; x++) {
      const xm = x > 0 ? x - 1 : 0, xp = x < n - 1 ? x + 1 : n - 1;
      const s =
        tmp[ym * n + xm] + 2 * tmp[ym * n + x] + tmp[ym * n + xp] +
        2 * tmp[y * n + xm] + 4 * tmp[y * n + x] + 2 * tmp[y * n + xp] +
        tmp[yp * n + xm] + 2 * tmp[yp * n + x] + tmp[yp * n + xp];
      const v = s / 16;
      const i = y * n + x;
      arr[i] = arr[i] + (v - arr[i]) * strength;
    }
  }
}

/* ------------------------------------------------------------ tuning knobs */

/** Every magic number that changes the *feel* of the terrain lives here. */
export const TERRAIN_TUNING = {
  seaLevel: 12,             // m — the floor the dust plains settle toward
  plainHeight: 26,          // m — base elevation of open ground
  continentAmp: 44,         // m — broad basin / swell amplitude
  mesaAmp: 88,              // m — ridged multifractal contribution
  mesaTerraces: 11,         // stratigraphic steps in mesa flanks
  rimHeight: 245,           // m — border mountains that hold the horizon
  rimStart: 0.60,           // normalised chebyshev distance where the rim begins
  detailAmp: 3.4,           // m — mid octaves added before erosion
  fineAmp: 0.85,            // m — final octave added after erosion
  droplets: 18000,          // hydraulic erosion iterations
  dropletLife: 42,
  erodeSpeed: 0.34,
  depositSpeed: 0.30,
  evaporate: 0.022,
  sedimentCapacity: 3.6,
  inertia: 0.055,
  gravity: 10,
  brushRadius: 3,
  thermalPasses: 5,
  talusAngle: 0.62,         // tan of the angle of repose, per cell
  riverDepth: 5.4,          // m — authored channel
  riverWidth: 17,           // m
  gullyThreshold: 0.0016,   // flow accumulation fraction that becomes a gully
  gullyDepth: 3.1,
  craterDepth: 46,
  craterRimHeight: 17,
  craterRadius: LANDMARKS.crater.r,
  radiationRadius: 1.85,    // in crater radii
};

/* ------------------------------------------------------------------- class */

export class HeightField {
  constructor(seed = 0x5f3a19) {
    this.seed = seed;
    this.n = HM_N;
    this.step = HM_STEP;
    this.half = HM_HALF;
    this.size = MAP_SIZE;

    const rnd = mulberry32(seed);
    this.noise = {
      warp: new Simplex(rnd() * 1e9),
      cont: new Simplex(rnd() * 1e9),
      ridge: new Simplex(rnd() * 1e9),
      mask: new Simplex(rnd() * 1e9),
      rim: new Simplex(rnd() * 1e9),
      detail: new Simplex(rnd() * 1e9),
      fine: new Simplex(rnd() * 1e9),
      radial: new Simplex(rnd() * 1e9),
      splat: new Simplex(rnd() * 1e9),
    };
    this.rand = rnd;

    /** @type {Float32Array} the authoritative heightmap */
    this.height = new Float32Array(HM_N * HM_N);
    /** derived, 0..255 packed */
    this.slope = new Uint8Array(HM_N * HM_N);
    this.curve = new Uint8Array(HM_N * HM_N);      // 128 = flat, >128 convex
    this.flow = new Uint8Array(HM_N * HM_N);
    this.road = new Uint8Array(HM_N * HM_N);
    this.river = new Uint8Array(HM_N * HM_N);
    this.rads = new Uint8Array(HM_N * HM_N);

    this.minHeight = 0;
    this.maxHeight = 1;

    this._t = new Float32Array(HM_N * HM_N);       // scratch, reused per phase
  }

  // ------------------------------------------------------------ generation

  async generate(onPhase = () => {}) {
    const yield_ = () => new Promise((r) => setTimeout(r, 0));

    onPhase('LANDFORM SURVEY');
    const base = new Float32Array(BASE_N * BASE_N);
    this._landform(base, BASE_N);
    await yield_();

    onPhase('SEDIMENT LAYERS');
    const mid = new Float32Array(ERO_N * ERO_N);
    upsample(base, BASE_N, mid, ERO_N);
    this._addDetail(mid, ERO_N);
    await yield_();

    onPhase('HYDRAULIC EROSION');
    await this._hydraulic(mid, ERO_N, yield_);

    onPhase('THERMAL SLUMPING');
    this._thermal(mid, ERO_N, TERRAIN_TUNING.thermalPasses);
    await yield_();

    onPhase('RESOLVING DETAIL');
    upsample(mid, ERO_N, this.height, HM_N);
    blur(this.height, HM_N, this._t, 0.55);
    this._addFine(this.height, HM_N);
    await yield_();

    onPhase('MAPPING WATERSHED');
    this._hydrology(mid, ERO_N);
    await yield_();
    this._carveRiver();
    await yield_();

    onPhase('STAMPING LANDMARKS');
    for (const s of TERRAIN_STAMPS) this._stampHill(s);
    this._stampCrater();
    await yield_();

    onPhase('GRADING ROADBED');
    for (const p of PADS) this._flattenPad(p);
    for (const r of ROADS) this._gradeRoad(r);
    this._flattenPad({
      x: SPAWN.x, z: SPAWN.z, rx: SPAWN.padRadius, rz: SPAWN.padRadius, blend: 34,
    });
    blur(this.height, HM_N, this._t, 0.22);
    await yield_();

    onPhase('COMPILING SURFACE DATA');
    this._derive();
    await yield_();

    this._t = null;
    return this;
  }

  // ------------------------------------------------------------------ A: landform

  _landform(out, n) {
    const T = TERRAIN_TUNING;
    const N = this.noise;
    const step = MAP_SIZE / (n - 1);
    for (let j = 0; j < n; j++) {
      const z = -HM_HALF + j * step;
      for (let i = 0; i < n; i++) {
        const x = -HM_HALF + i * step;

        // Domain warp — kills the axis-aligned smear that plain fBm has.
        const wx = fbm2(N.warp, x * 0.00088, z * 0.00088, 3);
        const wz = fbm2(N.warp, x * 0.00088 + 31.4, z * 0.00088 - 17.2, 3);
        const px = x + wx * 155, pz = z + wz * 155;

        // Continental swell. Signed power sharpens basins without terracing.
        let c = fbm2(N.cont, px * 0.00061, pz * 0.00061, 5, 2.05, 0.52);
        c = Math.sign(c) * Math.pow(Math.abs(c), 1.28);
        let h = T.plainHeight + c * T.continentAmp;

        // Mesa system: ridged multifractal, masked so mesas cluster in belts
        // instead of covering the whole map, and terraced so flanks read as
        // stratigraphy rather than as smooth noise.
        const mask = smoothstep(0.02, 0.52, fbm2(N.mask, px * 0.00112, pz * 0.00112, 3));
        let r = ridged2(N.ridge, px * 0.00196, pz * 0.00196, 6, 2.12, 0.5) * 0.5 + 0.5;
        r = Math.pow(clamp(r, 0, 1), 1.55);
        const terraced = Math.round(r * T.mesaTerraces) / T.mesaTerraces;
        h += lerp(r, terraced, 0.5) * T.mesaAmp * mask;

        // Border rim — a ring of mountains that gives the horizon a silhouette.
        const d = Math.max(Math.abs(x), Math.abs(z)) / HM_HALF;
        const rim = smoothstep(T.rimStart, 1.02, d);
        const rimN = 0.52 + 0.48 * (fbm2(N.rim, x * 0.0036, z * 0.0036, 4) * 0.5 + 0.5);
        h += rim * rim * T.rimHeight * rimN;

        // Compress the low ground into wide dusty playas.
        const lowMix = smoothstep(28, 6, h);
        h = lerp(h, T.seaLevel + (h - T.seaLevel) * 0.42, lowMix * 0.8);

        out[idx(n, i, j)] = h;
      }
    }
  }

  _addDetail(arr, n) {
    const N = this.noise, T = TERRAIN_TUNING;
    const step = MAP_SIZE / (n - 1);
    for (let j = 0; j < n; j++) {
      const z = -HM_HALF + j * step;
      for (let i = 0; i < n; i++) {
        const x = -HM_HALF + i * step;
        const d = fbm2(N.detail, x * 0.0092, z * 0.0092, 3, 2.2, 0.5);
        arr[idx(n, i, j)] += d * T.detailAmp;
      }
    }
  }

  _addFine(arr, n) {
    const N = this.noise, T = TERRAIN_TUNING;
    const step = MAP_SIZE / (n - 1);
    for (let j = 0; j < n; j++) {
      const z = -HM_HALF + j * step;
      for (let i = 0; i < n; i++) {
        const x = -HM_HALF + i * step;
        arr[idx(n, i, j)] += N.fine.noise2(x * 0.041, z * 0.041) * T.fineAmp
          + N.fine.noise2(x * 0.155, z * 0.155) * T.fineAmp * 0.28;
      }
    }
  }

  // -------------------------------------------------------------- C: hydraulic

  /**
   * Droplet erosion. Each droplet picks up sediment on steep descent and drops
   * it where the slope flattens, which is what produces gullies feeding into
   * alluvial fans — the single biggest visual difference between eroded terrain
   * and raw noise.
   */
  async _hydraulic(map, n, yield_) {
    const T = TERRAIN_TUNING;
    const rnd = mulberry32(this.seed ^ 0x9e3779b9);

    // Deposition brush — a radial falloff so material spreads, not spikes.
    const br = T.brushRadius;
    const bOff = [];
    const bW = [];
    let bSum = 0;
    for (let by = -br; by <= br; by++) {
      for (let bx = -br; bx <= br; bx++) {
        const d2 = bx * bx + by * by;
        if (d2 > br * br) continue;
        const w = 1 - Math.sqrt(d2) / br;
        bOff.push(bx, by);
        bW.push(w);
        bSum += w;
      }
    }
    for (let i = 0; i < bW.length; i++) bW[i] /= bSum;
    const bCount = bW.length;

    const total = T.droplets;
    const slice = Math.ceil(total / 10);

    for (let dstart = 0; dstart < total; dstart += slice) {
      const dend = Math.min(total, dstart + slice);
      for (let d = dstart; d < dend; d++) {
        let px = rnd() * (n - 2) + 1;
        let py = rnd() * (n - 2) + 1;
        let dx = 0, dy = 0;
        let speed = 1, water = 1, sediment = 0;

        for (let life = 0; life < T.dropletLife; life++) {
          const nx = px | 0, ny = py | 0;
          const ci = ny * n + nx;
          const fx = px - nx, fy = py - ny;

          const h00 = map[ci];
          const h10 = map[ci + 1];
          const h01 = map[ci + n];
          const h11 = map[ci + n + 1];

          const gx = (h10 - h00) * (1 - fy) + (h11 - h01) * fy;
          const gy = (h01 - h00) * (1 - fx) + (h11 - h10) * fx;
          const h = (h00 * (1 - fx) + h10 * fx) * (1 - fy)
            + (h01 * (1 - fx) + h11 * fx) * fy;

          dx = dx * T.inertia - gx * (1 - T.inertia);
          dy = dy * T.inertia - gy * (1 - T.inertia);
          const len = Math.hypot(dx, dy);
          if (len < 1e-6) break;
          dx /= len; dy /= len;

          px += dx; py += dy;
          if (px < 1 || px >= n - 2 || py < 1 || py >= n - 2) break;

          const newH = bilinearSample(map, n, px, py);
          const dh = newH - h;

          const capacity = Math.max(-dh * speed * water * T.sedimentCapacity, 0.0008);

          if (sediment > capacity || dh > 0) {
            // Uphill or oversaturated: drop material. Uphill deposition fills
            // pits, which is what stops erosion from drilling holes.
            const drop = dh > 0 ? Math.min(dh, sediment) : (sediment - capacity) * T.depositSpeed;
            sediment -= drop;
            map[ci] += drop * (1 - fx) * (1 - fy);
            map[ci + 1] += drop * fx * (1 - fy);
            map[ci + n] += drop * (1 - fx) * fy;
            map[ci + n + 1] += drop * fx * fy;
          } else {
            const take = Math.min((capacity - sediment) * T.erodeSpeed, -dh);
            for (let b = 0; b < bCount; b++) {
              const ox = nx + bOff[b * 2], oy = ny + bOff[b * 2 + 1];
              if (ox < 0 || oy < 0 || ox >= n || oy >= n) continue;
              map[oy * n + ox] -= take * bW[b];
            }
            sediment += take;
          }

          speed = Math.sqrt(Math.max(0, speed * speed - dh * T.gravity));
          water *= 1 - T.evaporate;
          if (water < 0.02) break;
        }
      }
      await yield_();
    }
  }

  // --------------------------------------------------------------- D: thermal

  /** Slump anything steeper than the angle of repose. Produces talus aprons. */
  _thermal(map, n, passes) {
    const T = TERRAIN_TUNING;
    const maxDelta = T.talusAngle * (MAP_SIZE / n);
    for (let p = 0; p < passes; p++) {
      for (let y = 1; y < n - 1; y++) {
        for (let x = 1; x < n - 1; x++) {
          const i = y * n + x;
          const h = map[i];
          let lowest = -1, lowestH = h;
          const c0 = map[i - 1], c1 = map[i + 1], c2 = map[i - n], c3 = map[i + n];
          if (c0 < lowestH) { lowestH = c0; lowest = i - 1; }
          if (c1 < lowestH) { lowestH = c1; lowest = i + 1; }
          if (c2 < lowestH) { lowestH = c2; lowest = i - n; }
          if (c3 < lowestH) { lowestH = c3; lowest = i + n; }
          if (lowest < 0) continue;
          const diff = h - lowestH;
          if (diff <= maxDelta) continue;
          const move = (diff - maxDelta) * 0.42;
          map[i] -= move;
          map[lowest] += move;
        }
      }
    }
  }

  // ------------------------------------------------------------- F: hydrology

  /**
   * Flow accumulation over the eroded map: sort cells high-to-low, push each
   * cell's accumulated water into its steepest downhill neighbour. Cells that
   * end up carrying a lot become tributary gullies.
   */
  _hydrology(map, n) {
    const count = n * n;
    const order = new Int32Array(count);
    for (let i = 0; i < count; i++) order[i] = i;
    // Radix-ish sort on quantised height, far cheaper than a comparison sort.
    const buckets = 2048;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < count; i++) { const v = map[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const scale = (buckets - 1) / Math.max(1e-6, hi - lo);
    const counts = new Int32Array(buckets + 1);
    const key = new Int32Array(count);
    for (let i = 0; i < count; i++) {
      const k = ((map[i] - lo) * scale) | 0;
      key[i] = k;
      counts[k]++;
    }
    // descending: highest bucket first
    const starts = new Int32Array(buckets);
    let acc = 0;
    for (let b = buckets - 1; b >= 0; b--) { starts[b] = acc; acc += counts[b]; }
    const cursor = starts.slice();
    for (let i = 0; i < count; i++) order[cursor[key[i]]++] = i;

    const flowAcc = new Float32Array(count).fill(1);
    for (let s = 0; s < count; s++) {
      const i = order[s];
      const x = i % n, y = (i / n) | 0;
      if (x === 0 || y === 0 || x === n - 1 || y === n - 1) continue;
      const h = map[i];
      let best = -1, bestDrop = 0;
      const nb = [i - 1, i + 1, i - n, i + n, i - n - 1, i - n + 1, i + n - 1, i + n + 1];
      for (let k = 0; k < 8; k++) {
        const drop = h - map[nb[k]];
        const d = k < 4 ? drop : drop * 0.7071;
        if (d > bestDrop) { bestDrop = d; best = nb[k]; }
      }
      if (best >= 0) flowAcc[best] += flowAcc[i];
    }

    // Carve gullies where enough water collects. Width scales with sqrt(flow),
    // which is the empirical hydraulic-geometry relationship.
    const T = TERRAIN_TUNING;
    const thresh = count * T.gullyThreshold;
    const hn = this.n;
    const k = (n - 1) / (hn - 1);
    for (let j = 0; j < hn; j++) {
      const sy = j * k;
      for (let i = 0; i < hn; i++) {
        const f = bilinearSample(flowAcc, n, i * k, sy);
        if (f < thresh) continue;
        const t = clamp(Math.sqrt(f / thresh) - 1, 0, 1.6);
        const cut = T.gullyDepth * Math.min(1, t) * 0.75;
        const ii = j * hn + i;
        this.height[ii] -= cut;
        this.flow[ii] = Math.min(255, (t * 170) | 0);
      }
    }
    blur(this.flow, hn, new Uint8Array(hn * hn), 1);
  }

  /** The authored dry riverbed — a wide parabolic channel with cut banks. */
  _carveRiver() {
    const T = TERRAIN_TUNING;
    const pts = this._resample(RIVER, 5);
    const n = this.n;
    for (let p = 0; p < pts.length; p++) {
      const { x, z } = pts[p];
      // Meander width so the bed is not a uniform ribbon.
      const w = T.riverWidth * (0.72 + 0.55 * (this.noise.radial.noise2(x * 0.006, z * 0.006) * 0.5 + 0.5));
      const dep = T.riverDepth * (0.7 + 0.45 * (this.noise.radial.noise2(z * 0.004, x * 0.004) * 0.5 + 0.5));
      const rad = w * 1.9;
      const gx0 = Math.max(0, Math.floor((x - rad + HM_HALF) / HM_STEP));
      const gx1 = Math.min(n - 1, Math.ceil((x + rad + HM_HALF) / HM_STEP));
      const gz0 = Math.max(0, Math.floor((z - rad + HM_HALF) / HM_STEP));
      const gz1 = Math.min(n - 1, Math.ceil((z + rad + HM_HALF) / HM_STEP));
      for (let gz = gz0; gz <= gz1; gz++) {
        const wz = -HM_HALF + gz * HM_STEP;
        for (let gx = gx0; gx <= gx1; gx++) {
          const wx = -HM_HALF + gx * HM_STEP;
          const d = Math.hypot(wx - x, wz - z) / w;
          if (d > 1.9) continue;
          const i = gz * n + gx;
          if (d <= 1) {
            // Parabolic bed.
            const cut = dep * (1 - d * d);
            this.height[i] -= cut;
            const m = (255 * (1 - d * d * 0.6)) | 0;
            if (m > this.river[i]) this.river[i] = m;
          } else {
            // Cut bank: a small berm of removed material outside the channel.
            const t = (d - 1) / 0.9;
            this.height[i] -= dep * 0.22 * (1 - t) * (1 - t);
            const m = (90 * (1 - t)) | 0;
            if (m > this.river[i]) this.river[i] = m;
          }
        }
      }
    }
  }

  // ------------------------------------------------------------ G: landmarks

  _stampHill(s) {
    const n = this.n;
    const rad = s.r * 1.35;
    const gx0 = Math.max(0, Math.floor((s.x - rad + HM_HALF) / HM_STEP));
    const gx1 = Math.min(n - 1, Math.ceil((s.x + rad + HM_HALF) / HM_STEP));
    const gz0 = Math.max(0, Math.floor((s.z - rad + HM_HALF) / HM_STEP));
    const gz1 = Math.min(n - 1, Math.ceil((s.z + rad + HM_HALF) / HM_STEP));
    for (let gz = gz0; gz <= gz1; gz++) {
      const wz = -HM_HALF + gz * HM_STEP;
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = -HM_HALF + gx * HM_STEP;
        const dx = wx - s.x, dz = wz - s.z;
        // Irregular footprint — perfect circles read as game-engine artefacts.
        const ang = Math.atan2(dz, dx);
        const wobble = 1 + 0.19 * this.noise.radial.noise2(Math.cos(ang) * 2.4, Math.sin(ang) * 2.4)
          + 0.09 * this.noise.radial.noise2(Math.cos(ang) * 6.1 + 11, Math.sin(ang) * 6.1);
        const d = Math.hypot(dx, dz) / (s.r * wobble);
        if (d >= 1) continue;
        let profile;
        if (s.kind === 'mesa') {
          // Flat cap with a steep skirt — the classic butte silhouette.
          const flat = s.flat ?? 0.5;
          profile = d < flat ? 1 : Math.pow(1 - (d - flat) / (1 - flat), 1.9);
        } else {
          profile = Math.pow(Math.cos(d * Math.PI * 0.5), s.sharp ?? 1.2);
        }
        this.height[gz * n + gx] += s.h * profile;
      }
    }
  }

  /**
   * The blast crater. Bowl, overturned rim, radial ejecta scarring, and a
   * flat vitrified pan at the bottom. The rim is what makes it readable from
   * a kilometre away; the ejecta rays are what sell the direction of the blast.
   */
  _stampCrater() {
    const T = TERRAIN_TUNING;
    const L = LANDMARKS.crater;
    const n = this.n;
    const R = T.craterRadius;
    const rad = R * 2.9;

    // Base level of the surrounding ground, sampled before we deform it.
    let base = 0, samples = 0;
    for (let a = 0; a < 16; a++) {
      const th = (a / 16) * Math.PI * 2;
      base += this.heightAt(L.x + Math.cos(th) * R * 1.6, L.z + Math.sin(th) * R * 1.6);
      samples++;
    }
    base /= samples;
    this.craterFloor = base - T.craterDepth * 0.92;

    const gx0 = Math.max(0, Math.floor((L.x - rad + HM_HALF) / HM_STEP));
    const gx1 = Math.min(n - 1, Math.ceil((L.x + rad + HM_HALF) / HM_STEP));
    const gz0 = Math.max(0, Math.floor((L.z - rad + HM_HALF) / HM_STEP));
    const gz1 = Math.min(n - 1, Math.ceil((L.z + rad + HM_HALF) / HM_STEP));

    for (let gz = gz0; gz <= gz1; gz++) {
      const wz = -HM_HALF + gz * HM_STEP;
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = -HM_HALF + gx * HM_STEP;
        const dx = wx - L.x, dz = wz - L.z;
        const dist = Math.hypot(dx, dz);
        const ang = Math.atan2(dz, dx);
        const ca = Math.cos(ang), sa = Math.sin(ang);

        // Non-circular rim.
        const wobble = 1 + 0.075 * this.noise.radial.noise2(ca * 3.1, sa * 3.1)
          + 0.035 * this.noise.radial.noise2(ca * 8.3 + 7, sa * 8.3 - 3);
        const d = dist / (R * wobble);
        if (d > 2.9) continue;

        const i = gz * n + gx;
        let h = this.height[i];

        if (d < 1.02) {
          // Bowl: blend the existing terrain out entirely and replace with the
          // excavated profile, so the crater cuts through whatever was there.
          const bowl = base - T.craterDepth * (1 - Math.pow(d / 1.02, 2.35));
          const k = smoothstep(1.02, 0.86, d);
          h = lerp(h, bowl, k);
          // Vitrified pan — nearly dead flat, slightly domed.
          if (d < 0.30) {
            const pan = this.craterFloor + (1 - d / 0.30) * 1.1;
            h = lerp(h, pan, smoothstep(0.34, 0.14, d));
          }
        }

        // Overturned rim.
        const rimT = (d - 1.0) / 0.30;
        h += T.craterRimHeight * Math.exp(-rimT * rimT) * (0.75 + 0.5 * (this.noise.radial.noise2(ca * 5, sa * 5) * 0.5 + 0.5));

        // Radial ejecta rays — alternating ridges and scours out to ~2.4R.
        if (d > 0.95) {
          const rays = this.noise.radial.noise2(ca * 9.5, sa * 9.5)
            + 0.5 * this.noise.radial.noise2(ca * 21 + 4, sa * 21 - 8);
          const falloff = Math.exp(-Math.pow((d - 1.25) / 0.85, 2));
          h += rays * 4.6 * falloff;
          // Scoured radial grooves.
          h -= Math.max(0, -rays) * 2.2 * falloff;
        }

        this.height[i] = h;

        const radT = clamp(1 - (d / T.radiationRadius), 0, 1);
        const r255 = (Math.pow(radT, 0.8) * 255) | 0;
        if (r255 > this.rads[i]) this.rads[i] = r255;
      }
    }
  }

  _flattenPad(p) {
    const n = this.n;
    // Target height: median-ish of the pad footprint.
    let sum = 0, c = 0;
    for (let a = 0; a < 12; a++) {
      const th = (a / 12) * Math.PI * 2;
      sum += this.heightAt(p.x + Math.cos(th) * p.rx * 0.55, p.z + Math.sin(th) * p.rz * 0.55);
      c++;
    }
    sum += this.heightAt(p.x, p.z) * 4; c += 4;
    const target = p.y ?? sum / c;
    p.groundY = target;

    const rad = Math.max(p.rx, p.rz) + p.blend;
    const gx0 = Math.max(0, Math.floor((p.x - rad + HM_HALF) / HM_STEP));
    const gx1 = Math.min(n - 1, Math.ceil((p.x + rad + HM_HALF) / HM_STEP));
    const gz0 = Math.max(0, Math.floor((p.z - rad + HM_HALF) / HM_STEP));
    const gz1 = Math.min(n - 1, Math.ceil((p.z + rad + HM_HALF) / HM_STEP));
    for (let gz = gz0; gz <= gz1; gz++) {
      const wz = -HM_HALF + gz * HM_STEP;
      for (let gx = gx0; gx <= gx1; gx++) {
        const wx = -HM_HALF + gx * HM_STEP;
        const ex = Math.abs(wx - p.x) / p.rx;
        const ez = Math.abs(wz - p.z) / p.rz;
        const e = Math.max(ex, ez);
        if (e > 1 + p.blend / Math.max(p.rx, p.rz)) continue;
        const k = 1 - smoothstep(0.86, 1 + p.blend / Math.max(p.rx, p.rz), e);
        const i = gz * n + gx;
        this.height[i] = lerp(this.height[i], target, k * 0.94);
      }
    }
  }

  /** Grade a road corridor: flatten a crown, cut/fill the shoulders. */
  _gradeRoad(road) {
    const pts = this._resample(road.points, 4);
    const n = this.n;
    const w = road.width;
    const shoulder = w * 2.1;

    // Elevation profile along the centreline, smoothed so roads climb gently.
    const elev = new Float32Array(pts.length);
    for (let p = 0; p < pts.length; p++) elev[p] = this.heightAt(pts[p].x, pts[p].z);
    for (let pass = 0; pass < 26; pass++) {
      for (let p = 1; p < pts.length - 1; p++) {
        elev[p] = (elev[p - 1] + elev[p] * 2 + elev[p + 1]) * 0.25;
      }
    }

    for (let p = 0; p < pts.length; p++) {
      const { x, z } = pts[p];
      const y = elev[p];
      const gx0 = Math.max(0, Math.floor((x - shoulder + HM_HALF) / HM_STEP));
      const gx1 = Math.min(n - 1, Math.ceil((x + shoulder + HM_HALF) / HM_STEP));
      const gz0 = Math.max(0, Math.floor((z - shoulder + HM_HALF) / HM_STEP));
      const gz1 = Math.min(n - 1, Math.ceil((z + shoulder + HM_HALF) / HM_STEP));
      for (let gz = gz0; gz <= gz1; gz++) {
        const wz = -HM_HALF + gz * HM_STEP;
        for (let gx = gx0; gx <= gx1; gx++) {
          const wx = -HM_HALF + gx * HM_STEP;
          const d = Math.hypot(wx - x, wz - z);
          if (d > shoulder) continue;
          const i = gz * n + gx;
          const k = 1 - smoothstep(w * 0.5, shoulder, d);
          // Slight crown so water sheds off the carriageway.
          const crown = d < w * 0.5 ? (1 - (d / (w * 0.5)) ** 2) * 0.12 : 0;
          this.height[i] = lerp(this.height[i], y + crown, k * 0.93);
          if (d < w * 0.62) {
            const m = (255 * (1 - smoothstep(w * 0.34, w * 0.62, d))) | 0;
            if (m > this.road[i]) this.road[i] = m;
          }
        }
      }
    }
  }

  /** Catmull-ish polyline resampling at fixed spacing, with smoothing. */
  _resample(points, spacing) {
    const out = [];
    const P = points;
    const get = (i) => P[clamp(i, 0, P.length - 1)];
    for (let s = 0; s < P.length - 1; s++) {
      const p0 = get(s - 1), p1 = get(s), p2 = get(s + 1), p3 = get(s + 2);
      const segLen = Math.hypot(p2.x - p1.x, p2.z - p1.z);
      const steps = Math.max(2, Math.ceil(segLen / spacing));
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const t2 = t * t, t3 = t2 * t;
        const x = 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t
          + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2
          + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
        const z = 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t
          + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2
          + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3);
        out.push({ x, z });
      }
    }
    out.push({ x: P[P.length - 1].x, z: P[P.length - 1].z });
    return out;
  }

  // --------------------------------------------------------------- H: derive

  _derive() {
    const n = this.n, H = this.height;
    let lo = Infinity, hi = -Infinity;
    const inv = 1 / (2 * HM_STEP);
    for (let y = 0; y < n; y++) {
      const ym = y > 0 ? y - 1 : 0, yp = y < n - 1 ? y + 1 : n - 1;
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        const v = H[i];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
        const xm = x > 0 ? x - 1 : 0, xp = x < n - 1 ? x + 1 : n - 1;
        const dzdx = (H[y * n + xp] - H[y * n + xm]) * inv;
        const dzdy = (H[yp * n + x] - H[ym * n + x]) * inv;
        const g = Math.hypot(dzdx, dzdy);
        // slope stored as sin(angle) * 255 => 0 flat, 255 vertical
        this.slope[i] = Math.min(255, ((g / Math.sqrt(1 + g * g)) * 255) | 0);
        // Laplacian -> curvature. Convex ridges > 128, concave hollows < 128.
        const lap = (H[y * n + xp] + H[y * n + xm] + H[yp * n + x] + H[ym * n + x] - 4 * v);
        this.curve[i] = clamp(128 - lap * 70, 0, 255) | 0;
      }
    }
    this.minHeight = lo;
    this.maxHeight = hi;
  }

  // ---------------------------------------------------------------- queries

  /** Bilinear sample of the source heightmap. No raycasts, no allocation. */
  heightAt(x, z) {
    const n = this.n;
    let gx = (x + HM_HALF) / HM_STEP;
    let gz = (z + HM_HALF) / HM_STEP;
    if (gx < 0) gx = 0; else if (gx > n - 1.001) gx = n - 1.001;
    if (gz < 0) gz = 0; else if (gz > n - 1.001) gz = n - 1.001;
    const x0 = gx | 0, z0 = gz | 0;
    const fx = gx - x0, fz = gz - z0;
    const r0 = z0 * n + x0, r1 = r0 + n;
    const H = this.height;
    const a = H[r0], b = H[r0 + 1], c = H[r1], d = H[r1 + 1];
    const t = a + (b - a) * fx;
    return t + ((c + (d - c) * fx) - t) * fz;
  }

  /** Central-difference normal. `out` is mutated and returned. */
  normalAt(x, z, out) {
    const e = HM_STEP;
    const hl = this.heightAt(x - e, z);
    const hr = this.heightAt(x + e, z);
    const hd = this.heightAt(x, z - e);
    const hu = this.heightAt(x, z + e);
    const nx = hl - hr;
    const nz = hd - hu;
    const ny = 2 * e;
    const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    out.x = nx * inv; out.y = ny * inv; out.z = nz * inv;
    return out;
  }

  /** 0 = flat, 1 = vertical. */
  slopeAt(x, z) {
    return this._sampleU8(this.slope, x, z) / 255;
  }

  radiationAt(x, z) {
    return this._sampleU8(this.rads, x, z) / 255;
  }

  roadAt(x, z) { return this._sampleU8(this.road, x, z) / 255; }
  riverAt(x, z) { return this._sampleU8(this.river, x, z) / 255; }
  flowAt(x, z) { return this._sampleU8(this.flow, x, z) / 255; }

  _sampleU8(arr, x, z) {
    const n = this.n;
    let gx = (x + HM_HALF) / HM_STEP;
    let gz = (z + HM_HALF) / HM_STEP;
    if (gx < 0) gx = 0; else if (gx > n - 1.001) gx = n - 1.001;
    if (gz < 0) gz = 0; else if (gz > n - 1.001) gz = n - 1.001;
    return bilinearSample(arr, n, gx, gz);
  }

  /**
   * Ray-march the heightfield. Bullets and AI line-of-sight use this instead of
   * a mesh raycast — the terrain has no triangles registered with the collision
   * world, and marching a 1024^2 array is an order of magnitude cheaper anyway.
   */
  raycast(origin, dir, far = 400, out = null) {
    let t = 0;
    let stepLen = Math.max(0.6, HM_STEP * 0.55);
    let prevT = 0;
    let prevDiff = origin.y - this.heightAt(origin.x, origin.z);
    if (prevDiff < 0) return null;
    while (t < far) {
      t += stepLen;
      const x = origin.x + dir.x * t;
      const y = origin.y + dir.y * t;
      const z = origin.z + dir.z * t;
      const diff = y - this.heightAt(x, z);
      if (diff < 0) {
        // Binary refine between prevT and t.
        let a = prevT, b = t;
        for (let k = 0; k < 12; k++) {
          const m = (a + b) * 0.5;
          const d = (origin.y + dir.y * m) - this.heightAt(origin.x + dir.x * m, origin.z + dir.z * m);
          if (d < 0) b = m; else a = m;
        }
        const hit = out ?? { point: { x: 0, y: 0, z: 0 }, distance: 0 };
        hit.distance = b;
        hit.point.x = origin.x + dir.x * b;
        hit.point.y = origin.y + dir.y * b;
        hit.point.z = origin.z + dir.z * b;
        return hit;
      }
      prevT = t;
      prevDiff = diff;
      // March in bigger strides once we are high above the ground.
      stepLen = clamp(prevDiff * 0.6, HM_STEP * 0.55, 12);
    }
    return null;
  }
}

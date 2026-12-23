import * as THREE from 'three';
import { Simplex, clamp, smoothstep, lerp } from '../../core/Noise.js';
import { HM_N, HM_STEP, HM_HALF } from './HeightField.js';
import { SURFACE_LAYERS, SURFACE_CONTRACT_ID, LANDMARKS } from './Layout.js';

/**
 * Surface classification.
 *
 * Blend weights are *derived*, never painted from a random mask: slope decides
 * where talus and gravel sit, curvature decides where fines collect, altitude
 * and the flow map decide where the playa crusts and the grass clings, distance
 * to ground zero decides ash and vitrification, and the road/river rasters
 * decide asphalt and cracked bed. Two 1024^2 RGBA textures carry the eight
 * weights to the GPU; the CPU keeps the dominant index for `world.surfaceAt`.
 */

export const LAYER_COUNT = 8;

export async function buildSplatMaps(hf, seed = 4242, yieldFn = null, camp = null) {
  const n = HM_N;
  const w0 = new Uint8Array(n * n * 4);
  const w1 = new Uint8Array(n * n * 4);
  const dominant = new Uint8Array(n * n);

  // Low-frequency macro fields, evaluated coarse and sampled bilinearly — the
  // patch scale is 60-300 m, so per-texel simplex would be wasted work.
  const MN = 256;
  const sx = new Simplex(seed);
  const sy = new Simplex(seed ^ 0x9e37);
  const sz = new Simplex(seed ^ 0x51a3);
  const mA = new Float32Array(MN * MN);
  const mB = new Float32Array(MN * MN);
  const mC = new Float32Array(MN * MN);
  const mstep = (HM_HALF * 2) / (MN - 1);
  for (let j = 0; j < MN; j++) {
    const z = -HM_HALF + j * mstep;
    for (let i = 0; i < MN; i++) {
      const x = -HM_HALF + i * mstep;
      const k = j * MN + i;
      mA[k] = sx.noise2(x * 0.0042, z * 0.0042) * 0.6 + sx.noise2(x * 0.0135, z * 0.0135) * 0.4;
      mB[k] = sy.noise2(x * 0.0031, z * 0.0031) * 0.65 + sy.noise2(x * 0.0098, z * 0.0098) * 0.35;
      mC[k] = sz.noise2(x * 0.0068, z * 0.0068);
    }
  }
  const sampleM = (arr, gx, gz) => {
    const fx = gx * ((MN - 1) / (n - 1));
    const fz = gz * ((MN - 1) / (n - 1));
    const x0 = fx | 0, z0 = fz | 0;
    const x1 = Math.min(MN - 1, x0 + 1), z1 = Math.min(MN - 1, z0 + 1);
    const tx = fx - x0, tz = fz - z0;
    const a = arr[z0 * MN + x0], b = arr[z0 * MN + x1];
    const c = arr[z1 * MN + x0], d = arr[z1 * MN + x1];
    const t = a + (b - a) * tx;
    return t + ((c + (d - c) * tx) - t) * tz;
  };

  const hRange = Math.max(1, hf.maxHeight - hf.minHeight);
  const crater = LANDMARKS.crater;
  const wt = new Float32Array(LAYER_COUNT);

  // Sliced so a million-texel classification never blocks the boot terminal.
  const SLICE = 128;
  for (let gz = 0; gz < n; gz++) {
    if (yieldFn && gz > 0 && gz % SLICE === 0) await yieldFn();
    const wz = -HM_HALF + gz * HM_STEP;
    for (let gx = 0; gx < n; gx++) {
      const i = gz * n + gx;
      const wx = -HM_HALF + gx * HM_STEP;

      const h = hf.height[i];
      const s = hf.slope[i] / 255;
      const cur = (hf.curve[i] - 128) / 128;          // + convex, - concave
      const rad = hf.rads[i] / 255;
      const road = hf.road[i] / 255;
      const river = hf.river[i] / 255;
      const flow = hf.flow[i] / 255;
      const alt = (h - hf.minHeight) / hRange;

      const m1 = sampleM(mA, gx, gz) * 0.5 + 0.5;
      const m2 = sampleM(mB, gx, gz) * 0.5 + 0.5;
      const m3 = sampleM(mC, gx, gz) * 0.5 + 0.5;

      // Downwind ash plume — the prevailing wind ran east-north-east.
      const dxc = wx - crater.x, dzc = wz - crater.z;
      const dc = Math.hypot(dxc, dzc);
      const downwind = dc > 1
        ? clamp((dxc * 0.86 + dzc * 0.51) / dc, 0, 1) * smoothstep(900, 200, dc)
        : 0;

      // ---- dirt: the default. Slightly favoured on mid slopes.
      wt[0] = 0.62 + 0.5 * m2 + 0.25 * smoothstep(0.06, 0.30, s);

      // ---- cracked earth: river bed, and flat playa in the low basins.
      wt[1] = 2.25 * river
        + 1.05 * smoothstep(0.13, 0.02, s) * smoothstep(0.34, 0.10, alt) * smoothstep(0.35, 0.7, m1)
        + 0.55 * flow * smoothstep(0.18, 0.04, s);

      // ---- wind-drifted sand: flat ground, patchy, pooling in hollows.
      wt[2] = (1.45 * smoothstep(0.26, 0.03, s) * smoothstep(0.42, 0.82, m1)
        + 0.7 * smoothstep(0.0, -0.5, cur) * smoothstep(0.34, 0.06, s))
        * (1 - 0.75 * river) * (1 - 0.6 * rad);

      // ---- gravel / talus: steep faces, convex breaks, and the apron that
      // collects at the foot of a slope (concave + moderate slope).
      wt[3] = 1.85 * smoothstep(0.24, 0.55, s)
        + 1.25 * smoothstep(0.48, 0.78, s)
        + 0.85 * smoothstep(0.1, 0.6, cur) * smoothstep(0.12, 0.4, s)
        + 0.5 * smoothstep(-0.15, -0.65, cur) * smoothstep(0.34, 0.16, s) * smoothstep(0.2, 0.45, m2);

      // ---- fallout ash: blast zone and its downwind plume, plus hollows where
      // twenty years of it has drifted and packed.
      wt[4] = 2.9 * smoothstep(0.05, 0.52, rad)
        + 1.5 * downwind * (0.4 + 0.6 * m3)
        + 0.35 * smoothstep(-0.1, -0.6, cur) * smoothstep(0.25, 0.05, s) * smoothstep(0.5, 0.85, m2);

      // ---- asphalt: the graded road corridors.
      wt[5] = 5.2 * road * road;

      // ---- dead grass: low slope, off the road, out of the hot zone, and
      // markedly denser along the old water line.
      // Dead grass is the only saturated hue in the ground, so it has to reach
      // the open valley floor rather than clinging to the river banks — a flat
      // plain of three buff tints is what made the terrain read as one surface.
      wt[6] = (1.9 * smoothstep(0.22, 0.62, m3) * smoothstep(0.34, 0.06, s)
        + 1.45 * smoothstep(0.06, 0.42, river) * (1 - smoothstep(0.42, 0.75, river))
        + 0.8 * smoothstep(0.55, 0.85, m1) * smoothstep(0.20, 0.04, s))
        * clamp(1 - rad * 2.6, 0, 1) * (1 - road);

      // ---- vitrified glass: the crater pan only.
      wt[7] = 3.4 * smoothstep(0.66, 0.93, rad);

      // Twenty years of boots: the settlement stands on beaten dirt.
      if (camp) {
        const dc2 = Math.hypot(wx - camp.x, wz - camp.z) + (m3 - 0.5) * 16;
        const worn = smoothstep(37, 24, dc2);
        if (worn > 0) { wt[0] += 3.2 * worn; wt[3] += 0.45 * worn * m2; wt[6] *= 1 - 0.97 * worn; wt[2] *= 1 - worn; wt[1] *= 1 - worn; }
      }

      // Roads and glass are hard surfaces: they suppress everything they cover.
      const hard = clamp(wt[5] * 0.32 + wt[7] * 0.34, 0, 1);
      for (let k = 0; k < LAYER_COUNT; k++) {
        if (k === 5 || k === 7) continue;
        wt[k] *= 1 - hard * 0.94;
      }

      let sum = 0;
      for (let k = 0; k < LAYER_COUNT; k++) { if (wt[k] < 0) wt[k] = 0; sum += wt[k]; }
      const invSum = sum > 1e-5 ? 255 / sum : 0;

      let best = 0, bestV = -1;
      for (let k = 0; k < LAYER_COUNT; k++) {
        if (wt[k] > bestV) { bestV = wt[k]; best = k; }
        const v = (wt[k] * invSum) | 0;
        if (k < 4) w0[i * 4 + k] = v > 255 ? 255 : v;
        else w1[i * 4 + (k - 4)] = v > 255 ? 255 : v;
      }
      dominant[i] = best;
    }
  }

  const mk = (data, name) => {
    const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.colorSpace = THREE.NoColorSpace;
    t.name = name;
    t.needsUpdate = true;
    return t;
  };

  return {
    splat0: mk(w0, 'world:splat0'),
    splat1: mk(w1, 'world:splat1'),
    dominant,
    layerNames: SURFACE_LAYERS,
    contractIds: SURFACE_CONTRACT_ID,
    /** Contract surface id at a world position. */
    surfaceAt(x, z) {
      let gx = Math.round((x + HM_HALF) / HM_STEP);
      let gz = Math.round((z + HM_HALF) / HM_STEP);
      gx = clamp(gx, 0, n - 1);
      gz = clamp(gz, 0, n - 1);
      return SURFACE_CONTRACT_ID[dominant[gz * n + gx]] ?? 'dirt';
    },
    dispose() {
      this.splat0.dispose();
      this.splat1.dispose();
    },
  };
}

/** Palette per layer: [base colour, variant colour, roughness, detail mix]. */
export function defaultLayerPalette(THREEns = THREE) {
  const C = (hex) => new THREEns.Color(hex);
  // Albedos are chosen in *linear* terms: dry desert dirt sits around 0.28,
  // bleached playa crust nearer 0.45, tar down at 0.05. Under a 17-degree sun
  // the cosine term already costs two thirds of the light, so the ground has
  // to be genuinely bright or the whole map reads as mud at midnight.
  return [
    // 0 dirt — warm ochre-brown. The base note everything else contrasts with.
    { a: C(0xa8865c), b: C(0x7f6543), rough: 0.94, mix: [0.55, 0.05, 0.30, 0.55], scale: 0.16, macro: 1.0 },
    // 1 cracked earth — cool pale grey crust. Deliberately the *coldest* of the
    // three ground layers so the riverbed and playa separate from the dirt.
    { a: C(0xc9c8bc), b: C(0x9c9c94), rough: 0.88, mix: [0.20, 0.95, 0.05, 0.35], scale: 0.055, macro: 0.7 },
    // 2 sand — bleached bone. Lightest value on the map after the salt flats.
    { a: C(0xdfd6bd), b: C(0xbdb096), rough: 0.99, mix: [0.85, 0.02, 0.10, 0.45], scale: 0.42, macro: 1.2 },
    // 3 gravel / talus — cold grey aggregate, low roughness so stones catch sun.
    { a: C(0x8f8a84), b: C(0x66625c), rough: 0.78, mix: [0.30, 0.05, 0.95, 0.35], scale: 0.30, macro: 0.6 },
    // 4 ash — dead neutral, faintly blue.
    { a: C(0x9a9894), b: C(0x76746f), rough: 0.99, mix: [0.75, 0.05, 0.12, 0.60], scale: 0.22, macro: 0.8 },
    // 5 asphalt — tar, bleached toward the crown.
    { a: C(0x555350), b: C(0x736f68), rough: 0.72, mix: [0.35, 0.55, 0.35, 0.45], scale: 0.11, macro: 0.2 },
    // 6 dead grass — olive drab straw. The one saturated hue in the ground and
    // the reason a valley floor is not one colour.
    { a: C(0x8f8a4a), b: C(0x63612f), rough: 0.97, mix: [0.55, 0.10, 0.25, 0.70], scale: 0.34, macro: 1.4 },
    // 7 vitrified glass — dark green-black, slick.
    { a: C(0x3c443a), b: C(0x5d6a54), rough: 0.34, mix: [0.35, 0.45, 0.20, 0.55], scale: 0.09, macro: 0.3 },
  ];
}

export { lerp };

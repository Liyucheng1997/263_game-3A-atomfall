import * as THREE from 'three';

/**
 * Map-scale macro variation: slow, tileable drift fields the ground shader uses
 * to pick texture offsets, bend sedimentary bands and tint whole hillsides.
 * Close-range surface detail lives in `GroundForge.js`.
 */

function makeHash(seed) {
  return (x, y) => {
    let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + seed) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
}

const wrap = (a, p) => ((a % p) + p) % p;

function pvalue(hash, x, y, period) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const x0 = wrap(xi, period), x1 = wrap(xi + 1, period);
  const y0 = wrap(yi, period), y1 = wrap(yi + 1, period);
  const a = hash(x0, y0), b = hash(x1, y0), c = hash(x0, y1), d = hash(x1, y1);
  const t = a + (b - a) * u;
  return t + ((c + (d - c) * u) - t) * v;
}

function pfbm(hash, x, y, period, octaves, gain = 0.5) {
  let amp = 1, sum = 0, norm = 0, p = period, f = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * pvalue(hash, x * f, y * f, p);
    norm += amp;
    amp *= gain;
    f *= 2;
    p *= 2;
  }
  return sum / norm;
}

/** @returns {{ macro: THREE.DataTexture }} */
export async function createTerrainTextures(seed = 991) {
  const hB = makeHash(seed ^ 0x51ed);
  const hC = makeHash(seed ^ 0x2f19);
  const hD = makeHash(seed ^ 0x77a3);

  // ---------------------------------------------------------------- macro
  // One tile stretched over the whole 1600 m map: large-scale colour drift so
  // no two hillsides are the same hue. Sampled with world UVs, never repeated.
  const ms = 256;
  const mdata = new Uint8Array(ms * ms * 4);
  for (let y = 0; y < ms; y++) {
    for (let x = 0; x < ms; x++) {
      const u = (x / ms) * 4, v = (y / ms) * 4;
      const a = pfbm(hB, u, v, 4, 5, 0.55);
      const b = pfbm(hC, u * 1.9 + 7, v * 1.9 - 3, 8, 4, 0.55);
      const c = pfbm(hD, u * 0.55 - 2, v * 0.55 + 9, 2, 3, 0.6);
      const i = (y * ms + x) * 4;
      mdata[i] = (a * 255) | 0;
      mdata[i + 1] = (b * 255) | 0;
      mdata[i + 2] = (c * 255) | 0;
      mdata[i + 3] = (((a + b) * 0.5) * 255) | 0;
    }
  }
  const macro = new THREE.DataTexture(mdata, ms, ms, THREE.RGBAFormat);
  macro.wrapS = macro.wrapT = THREE.RepeatWrapping;
  macro.minFilter = THREE.LinearMipmapLinearFilter;
  macro.magFilter = THREE.LinearFilter;
  macro.generateMipmaps = true;
  macro.colorSpace = THREE.NoColorSpace;
  macro.name = 'world:terrainMacro';
  macro.needsUpdate = true;

  return { macro };
}

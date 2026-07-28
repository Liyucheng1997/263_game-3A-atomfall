import * as THREE from 'three';
import { mulberry32, hashSeed } from '../core/Noise.js';

/**
 * Seamless procedural noise, baked once into a DataTexture.
 *
 * Cloud shape is the difference between "sky" and "flat gradient", and it has
 * to tile — a skydome samples the same texture out to the horizon. Value noise
 * on a wrapped integer lattice tiles exactly as long as every octave frequency
 * divides the lattice size, which is why the octave table below is powers of
 * two ending at the texture resolution.
 */

/** Wrapped value-noise lattice lookup with smoothstep interpolation. */
function latticeSample(lat, n, x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const i0 = ((xi % n) + n) % n;
  const j0 = ((yi % n) + n) % n;
  const i1 = (i0 + 1) % n;
  const j1 = (j0 + 1) % n;
  const a = lat[j0 * n + i0];
  const b = lat[j0 * n + i1];
  const c = lat[j1 * n + i0];
  const d = lat[j1 * n + i1];
  const top = a + (b - a) * u;
  const bot = c + (d - c) * u;
  return top + (bot - top) * v;
}

function makeLattice(n, rand) {
  const a = new Float32Array(n * n);
  for (let i = 0; i < a.length; i++) a[i] = rand();
  return a;
}

/**
 * Tiling fBm in [0,1]. `base` is the lowest octave frequency in cells across
 * the whole texture; octaves double from there.
 */
function tilingFbm(lattices, base, octaves, u, v, gain = 0.5) {
  let amp = 1;
  let freq = base;
  let sum = 0;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    const lat = lattices[o];
    sum += amp * latticeSample(lat, freq, u * freq, v * freq);
    norm += amp;
    amp *= gain;
    freq *= 2;
  }
  return sum / norm;
}

let _cloudTex = null;

/**
 * RGBA cloud/atmosphere noise atlas, 256².
 *   R — broad stratus mass (low frequency, 4 octaves)
 *   G — fine cirrus streaks (higher frequency, 5 octaves)
 *   B — domain-warp field X
 *   A — domain-warp field Y
 */
export function cloudNoiseTexture(size = 256) {
  if (_cloudTex) return _cloudTex;

  const rand = mulberry32(hashSeed('atomfall-sky-clouds'));
  const bandsR = [];
  const bandsG = [];
  const bandsW = [];
  let f = 4;
  for (let o = 0; o < 6; o++) {
    bandsR.push(makeLattice(f, rand));
    bandsG.push(makeLattice(Math.min(f * 2, size), rand));
    bandsW.push(makeLattice(f, rand));
    f = Math.min(f * 2, size);
  }

  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const wx = tilingFbm(bandsW, 4, 3, u, v) - 0.5;
      const wy = tilingFbm(bandsW, 4, 3, u + 0.37, v + 0.71) - 0.5;

      const r = tilingFbm(bandsR, 4, 5, u + wx * 0.22, v + wy * 0.22);
      const g = tilingFbm(bandsG, 8, 5, u + wx * 0.10, v + wy * 0.10, 0.56);

      const i = (y * size + x) * 4;
      data[i] = Math.max(0, Math.min(255, Math.round(r * 255)));
      data[i + 1] = Math.max(0, Math.min(255, Math.round(g * 255)));
      data[i + 2] = Math.round((wx + 0.5) * 255);
      data[i + 3] = Math.round((wy + 0.5) * 255);
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.name = 'atomfall.cloudNoise';
  tex.needsUpdate = true;
  _cloudTex = tex;
  return tex;
}

/** Frees the module-level cache. Only the render pipeline should call this. */
export function disposeNoiseTextures() {
  _cloudTex?.dispose();
  _cloudTex = null;
}

import * as THREE from 'three';

/**
 * Procedural terrain detail textures.
 *
 * The ground shader deliberately uses a *single* tileable detail texture rather
 * than one albedo per layer: layer colour comes from uniforms, and layer
 * *structure* comes from mixing this texture's four channels. That means eight
 * blended surface types cost one sampler and no atlas seams, and — more
 * importantly — height-based blending has a real per-layer heightmap to blend
 * on instead of cross-dissolving.
 *
 * Channels:
 *   R  fine grain      — sand/dust micro-structure
 *   G  cracks          — dried mud polygon network (periodic Worley F2-F1)
 *   B  aggregate       — pebbles and gravel lumps
 *   A  coarse mottle   — patchy weathering at the metre scale
 *
 * Everything is *periodic* (hashed on a wrapped lattice) so it tiles exactly.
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

function pworley(hash, x, y, period) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const cx = xi + ox, cy = yi + oy;
      const wx = wrap(cx, period), wy = wrap(cy, period);
      const px = cx + hash(wx, wy);
      const py = cy + hash(wx + 911, wy + 733);
      const dx = px - x, dy = py - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
    }
  }
  return f2 - f1;
}

/**
 * @returns {{ detail: THREE.DataTexture, macro: THREE.DataTexture }}
 */
/**
 * Bake one detail tile.
 *
 * `variant` shifts the Worley cell counts and the channel emphasis, because
 * sampling *one* texture at three zoom levels produces three perfectly
 * correlated signals — which adds contrast but no shape, and is exactly why
 * the ground read as a single stippled carpet. The mid octave gets its own
 * tile so the two scales can actually decorrelate.
 */
async function bakeDetail(seed, size, variant, yieldFn) {
  const hA = makeHash(seed);
  const hB = makeHash(seed ^ 0x51ed);
  const hC = makeHash(seed ^ 0x2f19);
  const hD = makeHash(seed ^ 0x77a3);

  const data = new Uint8Array(size * size * 4);
  const P = 8;                       // base lattice period across the tile
  const inv = P / size;
  // Incommensurate cell counts between variants: 10 and 7 share no factor, so
  // the two tiles never line up at any relative scale.
  const cellP = variant === 0 ? 10 : 7;
  const pebP = variant === 0 ? 22 : 15;
  const crackSharp = variant === 0 ? 4.2 : 3.1;

  /**
   * Octave budget.
   *
   * An fBm octave whose lattice cell lands on fewer than about six texels is
   * not detail, it is white noise: it cannot be resolved, it cannot be
   * mip-filtered coherently, and once it reaches the screen it aliases into
   * salt-and-pepper stipple that no amount of distance fading in the shader
   * will rescue. So the bake refuses to write any octave finer than that.
   */
  const MIN_TEXELS_PER_CELL = 6;
  const octavesFor = (cellsAcrossTile) => {
    let o = 1;
    while (size / (cellsAcrossTile * Math.pow(2, o)) >= MIN_TEXELS_PER_CELL) o++;
    return Math.max(1, Math.min(5, o));
  };
  const grainOct = octavesFor(P * 5);     // 40 cells -> 12.8 texels, 2 octaves
  const crackOct = octavesFor(P * 5);
  const aggOct = octavesFor(P * 6);
  const motOct = octavesFor(P);

  for (let y = 0; y < size; y++) {
    if (yieldFn && y > 0 && (y & 63) === 0) await yieldFn();
    for (let x = 0; x < size; x++) {
      const u = x * inv, v = y * inv;

      // R — grain. Deliberately gentle: this channel modulates albedo and
      // roughness everywhere, so its contrast is the contrast of the whole
      // wasteland's micro-surface. Half the previous swing, no sub-texel
      // octaves, centred on 0.5.
      let grain = pfbm(hA, u * 5, v * 5, P * 5, grainOct, 0.55);
      grain = 0.5 + (grain - 0.5) * 0.85;

      // G — cracked mud. Worley edges, sharpened, plus a coarse relief.
      const w1 = pworley(hB, (x / size) * cellP, (y / size) * cellP, cellP);
      const w2n = pfbm(hC, u * 5, v * 5, P * 5, crackOct, 0.5);
      let crack = Math.min(1, Math.pow(Math.max(0, 1 - w1 * crackSharp), 1.4)
        + 0.30 * Math.pow(Math.max(0, w2n - 0.56) * 3.2, 1.5));
      // Slabs between cracks are slightly domed, so the layer heightmap has body.
      crack = crack * 0.92 + (1 - Math.min(1, w1 * 2.2)) * 0.08;

      // B — aggregate. Blobby pebbles: one Worley scale plus a soft fill.
      const peb1 = pworley(hD, (x / size) * pebP, (y / size) * pebP, pebP);
      const peb2 = pfbm(hD, u * 6, v * 6, P * 6, aggOct, 0.5);
      let agg = Math.pow(Math.max(0, 1 - peb1 * 2.6), 0.7) * 0.72 + peb2 * 0.3;

      // A — coarse mottle. Slow patchy weathering.
      const mot = pfbm(hA, u * 0.9 + 13.7, v * 0.9 - 4.1, P, motOct, 0.55);

      const i = (y * size + x) * 4;
      data[i] = Math.max(0, Math.min(255, grain * 255)) | 0;
      data[i + 1] = Math.max(0, Math.min(255, crack * 255)) | 0;
      data[i + 2] = Math.max(0, Math.min(255, agg * 255)) | 0;
      data[i + 3] = Math.max(0, Math.min(255, mot * 255)) | 0;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.name = `world:terrainDetail${variant}`;
  tex.needsUpdate = true;
  return tex;
}

/**
 * @returns {{ detail, detailB, macro }}
 */
export async function createTerrainTextures(seed = 991, size = 512, yieldFn = null) {
  const hB = makeHash(seed ^ 0x51ed);
  const hC = makeHash(seed ^ 0x2f19);
  const hD = makeHash(seed ^ 0x77a3);

  const detail = await bakeDetail(seed, size, 0, yieldFn);
  const detailB = await bakeDetail(seed ^ 0x9e3d, size, 1, yieldFn);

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

  return { detail, detailB, macro };
}

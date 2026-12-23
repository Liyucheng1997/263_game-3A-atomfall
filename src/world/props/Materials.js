import * as THREE from 'three';
import { mulberry32 } from '../../core/Noise.js';
import { archMaterial } from './ArchForge.js';

/**
 * Shared prop materials.
 *
 * Ten materials cover the whole built environment. Colour variation comes from
 * baked *vertex colours*, not from more materials — one brick material paints
 * a dozen storefronts in a dozen faded shades, which is what keeps the merged
 * town down to single-digit draw calls.
 *
 * If the ART module is online we take its library; otherwise we generate an
 * equivalent set here so WORLD runs standalone.
 */

const CANVAS_SIZE = 256;

function canvas(size = CANVAS_SIZE) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

function tex(cv, repeat = 1, srgb = true) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

/** Additive value noise splattered straight into the pixel buffer. */
function speckle(ctx, size, rnd, amount, scale = 1) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  const grid = Math.max(2, Math.round(size / scale));
  const field = new Float32Array(grid * grid);
  for (let i = 0; i < field.length; i++) field[i] = rnd();
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = (x / size) * grid, gy = (y / size) * grid;
      const x0 = gx | 0, y0 = gy | 0;
      const x1 = (x0 + 1) % grid, y1 = (y0 + 1) % grid;
      const fx = gx - x0, fy = gy - y0;
      const a = field[y0 * grid + x0], b = field[y0 * grid + x1];
      const c = field[y1 * grid + x0], e = field[y1 * grid + x1];
      const t = a + (b - a) * fx;
      const v = (t + ((c + (e - c) * fx) - t) * fy - 0.5) * amount;
      const i = (y * size + x) * 4;
      d[i] += v; d[i + 1] += v; d[i + 2] += v;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function grungeStreaks(ctx, size, rnd, count, color, alpha) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rnd() * size;
    const w = 1 + rnd() * 5;
    const y = rnd() * size * 0.5;
    const h = size * (0.2 + rnd() * 0.8);
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgba(${color},${alpha})`);
    g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/* ------------------------------------------------------------- generators */

function concreteMap(seed) {
  const size = CANVAS_SIZE;
  const cv = canvas(size);
  const c = cv.getContext('2d');
  const rnd = mulberry32(seed);
  c.fillStyle = '#9a9689';
  c.fillRect(0, 0, size, size);
  speckle(c, size, rnd, 46, 3);
  speckle(c, size, rnd, 30, 22);
  // form-work board lines
  c.strokeStyle = 'rgba(60,58,52,0.30)';
  c.lineWidth = 1;
  for (let y = 0; y < size; y += 42) {
    c.beginPath(); c.moveTo(0, y + rnd() * 3); c.lineTo(size, y + rnd() * 3); c.stroke();
  }
  // aggregate blown out of the surface
  for (let i = 0; i < 260; i++) {
    const x = rnd() * size, y = rnd() * size, r = 0.6 + rnd() * 2.4;
    c.fillStyle = rnd() < 0.5 ? 'rgba(70,66,60,0.55)' : 'rgba(178,172,158,0.5)';
    c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill();
  }
  grungeStreaks(c, size, rnd, 22, '58,50,40', 0.32);
  return cv;
}

function brickMap(seed) {
  const size = CANVAS_SIZE;
  const cv = canvas(size);
  const c = cv.getContext('2d');
  const rnd = mulberry32(seed);
  c.fillStyle = '#8d8577';           // mortar
  c.fillRect(0, 0, size, size);
  speckle(c, size, rnd, 22, 3);
  const rows = 16, bh = size / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (size / 16);
    for (let b = -1; b < 8; b++) {
      const x = b * (size / 8) + off + 1.5;
      const y = r * bh + 1.5;
      const w = size / 8 - 3, h = bh - 3;
      const t = rnd();
      // Faded red-brown range with the occasional pale, spalled brick.
      const rr = 118 + t * 44, gg = 66 + t * 34, bb = 52 + t * 26;
      c.fillStyle = t > 0.9 ? '#a09585' : `rgb(${rr | 0},${gg | 0},${bb | 0})`;
      c.fillRect(x, y, w, h);
      if (rnd() < 0.22) {
        c.fillStyle = 'rgba(40,30,24,0.25)';
        c.fillRect(x, y + h * (0.4 + rnd() * 0.4), w * (0.3 + rnd() * 0.6), h * 0.25);
      }
    }
  }
  speckle(c, size, rnd, 26, 2);
  grungeStreaks(c, size, rnd, 26, '40,32,24', 0.30);
  return cv;
}

function rustMap(seed) {
  const size = CANVAS_SIZE;
  const cv = canvas(size);
  const c = cv.getContext('2d');
  const rnd = mulberry32(seed);
  c.fillStyle = '#8e7e6e';
  c.fillRect(0, 0, size, size);
  speckle(c, size, rnd, 34, 5);
  // rust blooms
  for (let i = 0; i < 90; i++) {
    const x = rnd() * size, y = rnd() * size, r = 3 + rnd() * 26;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const dark = rnd() < 0.5;
    g.addColorStop(0, dark ? 'rgba(96,44,20,0.85)' : 'rgba(158,84,34,0.8)');
    g.addColorStop(0.6, 'rgba(126,66,28,0.35)');
    g.addColorStop(1, 'rgba(126,66,28,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill();
  }
  grungeStreaks(c, size, rnd, 40, '92,44,18', 0.42);
  speckle(c, size, rnd, 24, 2);
  return cv;
}

function woodMap(seed) {
  const size = CANVAS_SIZE;
  const cv = canvas(size);
  const c = cv.getContext('2d');
  const rnd = mulberry32(seed);
  c.fillStyle = '#8b8172';
  c.fillRect(0, 0, size, size);
  // planks running vertically
  const planks = 6, pw = size / planks;
  for (let p = 0; p < planks; p++) {
    const t = rnd();
    const v = 96 + t * 58;
    c.fillStyle = `rgb(${(v * 1.06) | 0},${(v * 0.97) | 0},${(v * 0.82) | 0})`;
    c.fillRect(p * pw, 0, pw - 1, size);
    // grain
    c.strokeStyle = `rgba(52,44,34,${0.10 + rnd() * 0.16})`;
    for (let g = 0; g < 16; g++) {
      c.lineWidth = 0.5 + rnd();
      c.beginPath();
      let x = p * pw + rnd() * pw;
      c.moveTo(x, 0);
      for (let y = 0; y < size; y += 16) { x += (rnd() - 0.5) * 2.4; c.lineTo(x, y); }
      c.stroke();
    }
  }
  // gaps between boards
  c.fillStyle = 'rgba(24,20,16,0.6)';
  for (let p = 1; p < planks; p++) c.fillRect(p * pw - 1, 0, 1.6, size);
  speckle(c, size, rnd, 20, 3);
  grungeStreaks(c, size, rnd, 14, '46,38,28', 0.24);
  return cv;
}

function asphaltMap(seed) {
  const size = CANVAS_SIZE;
  const cv = canvas(size);
  const c = cv.getContext('2d');
  const rnd = mulberry32(seed);
  c.fillStyle = '#54524e';
  c.fillRect(0, 0, size, size);
  speckle(c, size, rnd, 40, 2);
  speckle(c, size, rnd, 26, 14);
  for (let i = 0; i < 420; i++) {
    const x = rnd() * size, y = rnd() * size;
    c.fillStyle = rnd() < 0.5 ? 'rgba(30,29,27,0.6)' : 'rgba(120,116,108,0.4)';
    c.fillRect(x, y, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // cracks
  c.strokeStyle = 'rgba(24,22,20,0.75)';
  for (let i = 0; i < 14; i++) {
    c.lineWidth = 0.6 + rnd() * 1.6;
    c.beginPath();
    let x = rnd() * size, y = rnd() * size;
    c.moveTo(x, y);
    for (let s = 0; s < 8; s++) { x += (rnd() - 0.5) * 46; y += (rnd() - 0.5) * 46; c.lineTo(x, y); }
    c.stroke();
  }
  return cv;
}

function plasterMap(seed) {
  const size = CANVAS_SIZE;
  const cv = canvas(size);
  const c = cv.getContext('2d');
  const rnd = mulberry32(seed);
  c.fillStyle = '#b3ab98';
  c.fillRect(0, 0, size, size);
  speckle(c, size, rnd, 30, 6);
  // water staining from the missing roof
  for (let i = 0; i < 26; i++) {
    const x = rnd() * size, y = rnd() * size * 0.4, r = 12 + rnd() * 50;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(96,84,60,0.42)');
    g.addColorStop(1, 'rgba(96,84,60,0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill();
  }
  // spalled patches showing lath
  for (let i = 0; i < 12; i++) {
    const x = rnd() * size, y = rnd() * size, w = 12 + rnd() * 46, h = 10 + rnd() * 40;
    c.fillStyle = 'rgba(88,74,56,0.65)';
    c.fillRect(x, y, w, h);
    c.fillStyle = 'rgba(60,50,38,0.5)';
    for (let l = 0; l < h; l += 4) c.fillRect(x, y + l, w, 1.5);
  }
  grungeStreaks(c, size, rnd, 20, '70,58,42', 0.28);
  return cv;
}

function roughFromColor(cv, invert = false, base = 0.85, range = 0.25) {
  const size = cv.width;
  const out = canvas(size);
  const oc = out.getContext('2d');
  const sc = cv.getContext('2d');
  const src = sc.getImageData(0, 0, size, size).data;
  const img = oc.createImageData(size, size);
  const d = img.data;
  for (let i = 0; i < size * size; i++) {
    const l = (src[i * 4] * 0.299 + src[i * 4 + 1] * 0.587 + src[i * 4 + 2] * 0.114) / 255;
    let v = base + (invert ? (1 - l) : l) * range - range * 0.5;
    v = Math.max(0, Math.min(1, v)) * 255;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v;
    d[i * 4 + 3] = 255;
  }
  oc.putImageData(img, 0, 0);
  return out;
}

/* ---------------------------------------------------------------- factory */

/**
 * Our ten slots mapped onto ART's material library. Prop geometry is
 * box-projected at one UV unit per metre (see `GeoKit.projectUV`), so we ask
 * ART for the one-metre repeat of each id and its texel density comes out
 * right on a 0.4 m crate and a 14 m wall alike.
 */
const ART_IDS = {
  concrete: 'concrete_cracked',
  brick: 'brick_scorched',
  metal: 'rusted_steel',
  chrome: 'chrome_pitted',
  wood: 'weathered_plank',
  asphalt: 'asphalt_cracked',
  plaster: 'concrete_stained',
  glass: 'glass_dirty',
  fabric: 'canvas_tarp',
  emissive: 'neon_tube',
};

export function createPropMaterials(ctx, { seed = 7331, arch = null } = {}) {
  const art = ctx?.get?.('art');
  const cache = new Map();
  const owned = [];

  const fromArt = (id) => {
    const artId = ART_IDS[id];
    if (!art?.material || !artId) return null;
    // `materialInfo` returns null for ids ART does not actually carry, which
    // is the only reliable way to avoid its silent concrete fallback.
    if (art.materialInfo && !art.materialInfo(artId)) return null;
    try {
      // White base colour: hue comes from our baked vertex tints, so the same
      // ART steel serves a turquoise diner and a rusted pier.
      const overrides = { vertexColors: true, color: 0xffffff };
      const m = art.materialForSize
        ? art.materialForSize(artId, 1, 1, overrides)
        : art.material(artId, overrides);
      if (m && m.isMaterial) {
        if (!m.vertexColors) { m.vertexColors = true; m.needsUpdate = true; }
        return m;
      }
    } catch (e) { /* ART not ready for this id — fall through */ }
    return null;
  };

  /** Forged surfaces win over both ART's library and the canvas fallbacks. */
  const FORGED = { concrete: 'concrete', brick: 'brick', metal: 'metal', wood: 'wood', plaster: 'plaster', fabric: 'fabric' };
  const fromForge = (id) => (arch && FORGED[id]
    ? archMaterial(arch, FORGED[id], id === 'fabric' ? { params: { side: THREE.DoubleSide } } : {}) : null);

  const std = (id, opts) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...opts });
    m.name = `world:${id}`;
    owned.push(m);
    return m;
  };

  // Repeats are "tiles per metre" because prop UVs are box-projected in
  // metres: 0.34 means one texture tile covers roughly three metres of wall.
  const defs = {
    concrete: () => {
      const cm = concreteMap(seed + 1);
      return std('concrete', {
        map: tex(cm, 0.34), roughnessMap: tex(roughFromColor(cm, true, 0.92, 0.2), 0.34, false),
        color: 0xffffff, roughness: 1, metalness: 0,
      });
    },
    brick: () => {
      const cm = brickMap(seed + 2);
      return std('brick', {
        map: tex(cm, 0.72), roughnessMap: tex(roughFromColor(cm, true, 0.95, 0.16), 0.72, false),
        roughness: 1, metalness: 0,
      });
    },
    metal: () => {
      const cm = rustMap(seed + 3);
      return std('metal', {
        map: tex(cm, 0.5), roughnessMap: tex(roughFromColor(cm, true, 0.74, 0.42), 0.5, false),
        roughness: 1, metalness: 0.42,
      });
    },
    chrome: () => std('chrome', { color: 0xa8aeb2, roughness: 0.30, metalness: 0.95 }),
    wood: () => {
      const cm = woodMap(seed + 4);
      return std('wood', {
        map: tex(cm, 0.55), roughnessMap: tex(roughFromColor(cm, true, 0.94, 0.16), 0.55, false),
        roughness: 1, metalness: 0,
      });
    },
    asphalt: () => {
      const cm = asphaltMap(seed + 5);
      return std('asphalt', {
        map: tex(cm, 0.28), roughnessMap: tex(roughFromColor(cm, true, 0.88, 0.2), 0.28, false),
        roughness: 1, metalness: 0,
      });
    },
    plaster: () => {
      const cm = plasterMap(seed + 6);
      return std('plaster', { map: tex(cm, 0.4), roughness: 0.96, metalness: 0 });
    },
    glass: () => std('glass', {
      color: 0x6d7d78, roughness: 0.18, metalness: 0.05,
      transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false,
    }),
    fabric: () => std('fabric', { color: 0xffffff, roughness: 1, metalness: 0, side: THREE.DoubleSide }),
    emissive: () => std('emissive', {
      color: 0x201c18, roughness: 0.5, metalness: 0.2,
      emissive: 0xff5a2a, emissiveIntensity: 1.4,
    }),
  };

  const api = {
    ids: Object.keys(defs),
    get(id) {
      if (cache.has(id)) return cache.get(id);
      const m = fromForge(id) ?? fromArt(id) ?? (defs[id] ?? defs.concrete)();
      cache.set(id, m);
      return m;
    },
    register(id, material) { cache.set(id, material); return material; },
    /** Bake every id up front so nothing stalls mid-play, yielding between. */
    async warm(yieldFn) {
      for (const id of api.ids) {
        api.get(id);
        if (yieldFn) await yieldFn();
      }
      return api;
    },
    dispose() {
      for (const m of owned) {
        m.map?.dispose();
        m.roughnessMap?.dispose();
        m.dispose();
      }
      cache.clear();
    },
  };
  return api;
}

/** 1950s palette used for baked vertex tinting across the props. */
export const PROP_PALETTE = {
  boneWhite: 0xd8d0bc,
  dustOchre: 0xb59a6c,
  rustOrange: 0x9c4f26,
  oliveDrab: 0x5f6440,
  fadedTurquoise: 0x6fa6a0,
  pastelPink: 0xc08b86,
  cometRed: 0xa33228,
  creamYellow: 0xd7bf80,
  gunmetal: 0x4a4c4e,
  charcoal: 0x2e2c29,
  paleSky: 0x93a6ae,
};

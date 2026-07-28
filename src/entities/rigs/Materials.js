import * as THREE from 'three';
import { Simplex, mulberry32 } from '../../core/Noise.js';

/**
 * Three materials for every living thing in the wasteland.
 *
 * All identity lives in vertex colour, so a raider, a settler and a brute all
 * render through the same `body` material and a scene full of them costs two
 * or three draw calls per character instead of ten. Textures are generated
 * once into CanvasTextures and tiled — nothing is fetched, ever.
 *
 * Palette is the ATOMFALL brief: bleached bone, rust orange, olive drab, dust
 * ochre, faded appliance turquoise. The only saturated colour in the whole
 * library is the phosphor accent, and it is reserved for robot optics.
 */

export const PAL = {
  skin: 0x9a7a5e,
  skinPale: 0xb09274,
  skinTan: 0x8a6845,
  skinGhoul: 0x6f5b45,
  skinGhoulRaw: 0x8a4636,
  skinBrute: 0x8d9472,
  skinBrutePale: 0xa2a583,

  clothOlive: 0x565842,
  clothOliveDark: 0x3c3e2e,
  clothRust: 0x7a4830,
  clothOchre: 0x8a6e3c,
  clothBone: 0xa79b83,
  clothDenim: 0x4a5460,
  clothMaroon: 0x5d3230,
  clothTurq: 0x54807c,
  clothLab: 0xc3c0b1,
  clothGrey: 0x6a6a63,

  leather: 0x4d3c2d,
  leatherDark: 0x322a20,
  rubber: 0x2c2c2a,
  canvasBag: 0x7d6f4f,

  steel: 0x86898b,
  steelDark: 0x4b4d4e,
  chrome: 0xb6bac0,
  rust: 0x77492f,
  rustDeep: 0x59341f,
  brass: 0x9d7d3e,
  copper: 0x8a5a37,

  glowGreen: 0x8dff52,
  glowAmber: 0xffb03a,
  glowRed: 0xff4326,
  glowBlue: 0x59c9ff,

  bloodDark: 0x4a1010,
  bone: 0xcabf9f,
  hair: 0x3a2e24,
  gore: 0x7a1c18,
};

export function col(hex, out = new THREE.Color()) {
  return out.setHex(hex);
}

/** hex -> Color, jittered in HSL. Two raiders from one variant never match. */
export function jitter(hex, rng, h = 0.02, s = 0.12, l = 0.16, out = new THREE.Color()) {
  out.setHex(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  out.getHSL(hsl);
  out.setHSL(
    (hsl.h + (rng() - 0.5) * h + 1) % 1,
    THREE.MathUtils.clamp(hsl.s + (rng() - 0.5) * s, 0, 1),
    THREE.MathUtils.clamp(hsl.l + (rng() - 0.5) * l, 0.03, 0.92)
  );
  return out;
}

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return c;
}

/** Fabric/skin grain + grime in the crevices. Tiles seamlessly enough. */
function grimeCanvas(size = 256, seed = 7331) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const sx = new Simplex(seed);
  const img = g.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size;
      // toroidal sampling keeps the tile seamless
      const a = u * Math.PI * 2, b = v * Math.PI * 2;
      const n1 = sx.noise3(Math.cos(a) * 2.2, Math.sin(a) * 2.2, v * 4.4);
      const n2 = sx.noise3(Math.cos(b) * 6.1 + 30, Math.sin(b) * 6.1, u * 12.2);
      const n3 = sx.noise3(Math.cos(a) * 13 + 60, Math.sin(a) * 13, v * 26);
      // low contrast on purpose: this is grime in the weave, not lizard scales
      let k = 0.80 + n1 * 0.10 + n2 * 0.06 + n3 * 0.035;
      k = Math.max(0.55, Math.min(1.12, k));
      const i = (y * size + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = Math.round(k * 235);
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}

/** Brushed steel with rust bleeding downward from fastener rows. */
function metalCanvas(size = 256, seed = 4242) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const rng = mulberry32(seed);
  const sx = new Simplex(seed + 3);
  const img = g.createImageData(size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = (x / size) * Math.PI * 2;
      const n = sx.noise3(Math.cos(a) * 3, Math.sin(a) * 3, y / size * 9);
      const brush = Math.sin(y * 1.7 + n * 6) * 0.03;
      let k = 0.72 + n * 0.16 + brush;
      const i = (y * size + x) * 4;
      const rustAmt = Math.max(0, sx.noise3(Math.cos(a) * 1.3 + 90, Math.sin(a) * 1.3, y / size * 2.2)) ** 1.6;
      const r = k * (1 - rustAmt * 0.25) + rustAmt * 0.32;
      const gg = k * (1 - rustAmt * 0.55) + rustAmt * 0.13;
      const bb = k * (1 - rustAmt * 0.72) + rustAmt * 0.06;
      d[i] = Math.min(255, r * 255);
      d[i + 1] = Math.min(255, gg * 255);
      d[i + 2] = Math.min(255, bb * 255);
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // rivet rows
  g.globalAlpha = 0.5;
  for (let ry = 0; ry < 4; ry++) {
    const yy = 20 + ry * 64 + rng() * 12;
    for (let rx = 0; rx < 10; rx++) {
      const xx = 12 + rx * 25 + rng() * 4;
      g.fillStyle = '#d8d4c8';
      g.beginPath(); g.arc(xx, yy, 2.1, 0, 6.2832); g.fill();
      g.fillStyle = '#2b2018';
      g.beginPath(); g.arc(xx + 0.7, yy + 1.1, 1.6, 0, 6.2832); g.fill();
    }
  }
  g.globalAlpha = 1;
  return c;
}

function bloodCanvas(size = 128, seed = 991) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const rng = mulberry32(seed);
  g.clearRect(0, 0, size, size);
  const cx = size / 2, cy = size / 2;
  // dried-blood maroon, not arterial red — the palette stays desaturated
  g.fillStyle = 'rgba(46,10,9,0.92)';
  for (let i = 0; i < 34; i++) {
    const a = rng() * 6.2832;
    const r = Math.pow(rng(), 0.55) * size * 0.44;
    const rad = (1 - r / (size * 0.5)) * size * 0.13 + 1.5;
    g.beginPath();
    g.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, rad, 0, 6.2832);
    g.fill();
  }
  g.fillStyle = 'rgba(58,16,13,0.8)';
  g.beginPath(); g.arc(cx, cy, size * 0.17, 0, 6.2832); g.fill();
  // feather the rim so the decal never shows a hard circle
  const grad = g.createRadialGradient(cx, cy, size * 0.30, cx, cy, size * 0.5);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  g.globalCompositeOperation = 'source-over';
  return c;
}

function sparkCanvas(size = 64) {
  const c = canvas(size);
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,230,190,0.75)');
  grad.addColorStop(1, 'rgba(255,200,150,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return c;
}

let _lib = null;

/** Lazily built, shared by every entity. Disposed by EntityManager. */
export function materials() {
  if (_lib) return _lib;

  const mk = (cv, repeat = 3) => {
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    t.anisotropy = 4;
    t.generateMipmaps = true;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };

  const grime = mk(grimeCanvas(256, 7331), 2);
  const metalTex = mk(metalCanvas(256, 4242), 2);
  const bloodTex = new THREE.CanvasTexture(bloodCanvas(128));
  bloodTex.colorSpace = THREE.SRGBColorSpace;
  const sparkTex = new THREE.CanvasTexture(sparkCanvas(64));
  sparkTex.colorSpace = THREE.SRGBColorSpace;

  const body = new THREE.MeshStandardMaterial({
    vertexColors: true, map: grime, roughness: 0.93, metalness: 0.015,
    dithering: true,
  });
  // Deliberately low metalness: twenty-year-old scrap is oxidised and painted,
  // and a high-metalness material with no environment map renders near-black.
  const metal = new THREE.MeshStandardMaterial({
    vertexColors: true, map: metalTex, roughness: 0.58, metalness: 0.30,
    dithering: true,
  });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

  const hitbox = new THREE.MeshBasicMaterial({
    color: 0x00ff88, wireframe: true, visible: false, depthTest: false, transparent: true, opacity: 0.7,
  });

  const decal = new THREE.MeshBasicMaterial({
    map: bloodTex, transparent: true, depthWrite: false, opacity: 0.82,
    color: 0x8a6a62, toneMapped: true,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  });

  const particle = new THREE.PointsMaterial({
    size: 0.085, map: sparkTex, transparent: true, depthWrite: false,
    vertexColors: true, sizeAttenuation: true, blending: THREE.NormalBlending,
  });

  _lib = {
    body, metal, glow, hitbox, decal, particle,
    array: [body, metal, glow],
    textures: [grime, metalTex, bloodTex, sparkTex],
    dispose() {
      for (const m of [body, metal, glow, hitbox, decal, particle]) m.dispose();
      for (const t of this.textures) t.dispose();
      _lib = null;
    },
  };
  return _lib;
}

import * as THREE from 'three';
import { SculptBuilder } from '../../../entities/sculpt/SculptBuilder.js';
import { sculpt, MAT } from '../../../entities/sculpt/Clay.js';
import { SculptPool } from '../../../entities/sculpt/SculptPool.js';
import { compileSkeleton } from '../../../entities/rigs/Skeletons.js';
import { characterMaterial } from '../../../entities/sculpt/CharacterMaterial.js';

/**
 * First-person hands and sleeves, sculpted rather than assembled.
 *
 * Fingers are chains of tapered capsules laid around the thing being held,
 * blended at the knuckles, under a worn leather work glove with a stitched
 * back and a buckled cuff. These are the most-looked-at polygons in the game,
 * so they get a two-millimetre voxel.
 */
const SPEC = () => {
  const s = compileSkeleton([{ name: 'root', parent: null, pos: [0, 0, 0], tip: [0, 1, 0] }], { height: 1 });
  s.metrics = { S: 1 };
  return s;
};
const GLOVE = 0x35281c, SEAM = 0x6b5434, CUFF = 0x2a1f16, SLEEVE = 0x4a5650, LINING = 0x8a7f68;

function toGeometry(l) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(l.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(l.nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(l.col, 3));
  g.setAttribute('aSur', new THREE.BufferAttribute(l.sur, 2));
  g.setIndex(new THREE.BufferAttribute(l.idx, 1));
  g.computeBoundingSphere();
  return g;
}

/** Finger through a list of joints, with a knuckle swell and a seam. */
function finger(b, js, r, o) {
  for (let i = 0; i < js.length - 1; i++) b.cap('root', js[i], js[i + 1], r[i], r[i + 1], { ...o, k: 0.0045 });
  for (let i = 1; i < js.length - 1; i++) b.ell('root', ...js[i], r[i] * 1.10, r[i] * 1.10, r[i] * 1.10, { ...o, k: 0.006 });
}

function sculptHand(side, pose, triggerFinger) {
  const S = side, b = new SculptBuilder(SPEC());
  b.layer('glove', 0.0025, { soft: 0.0012 }).layer('trim', 0.0022, { soft: 0.001 });
  const g = { layer: 'glove', mat: MAT.leather, color: GLOVE, k: 0.010, d: [1, 0.0011, 95] }, t = { layer: 'trim', mat: MAT.leather, color: SEAM, k: 0.0025 };
  const X = (p) => [p[0] * S, p[1], p[2]];
  let wrist;
  if (pose === 'pistol') {
    // Palm behind and to the outside of the grip, web of the thumb high.
    b.box('root', 0.0275 * S, -0.0060, 0.0150, 0.0105, 0.0420, 0.0245, 0.0095, { ...g, rot: [-0.26, 0, 0] });
    b.cap('root', X([0.0235, 0.0290, 0.0290]), X([0.0040, 0.0345, 0.0380]), 0.0145, 0.0115, g);
    b.ell('root', 0.0250 * S, -0.0390, 0.0290, 0.0150, 0.0180, 0.0170, g);
    b.ell('root', 0.0130 * S, 0.0050, 0.0390, 0.0140, 0.0290, 0.0100, g);
    [[0.0270, 0.0096], [0.0065, 0.0099], [-0.0135, 0.0094], [-0.0320, 0.0084]].forEach(([y, r], i) => {
      const z = 0;                                         // the grip pose carries the rake
      if (i === 0 && triggerFinger) finger(b, [X([0.0310, y + 0.001, z + 0.002]), X([0.0235, y - 0.003, -0.0330]), X([0.0110, y - 0.011, -0.0440]), X([-0.0020, y - 0.0135, -0.0445])], [r, r * 0.94, r * 0.86, r * 0.74], g);
      else finger(b, [X([0.0310, y, z + 0.001]), X([0.0225, y - 0.002, z - 0.0320]), X([0.0010, y - 0.004, z - 0.0370]), X([-0.0170, y - 0.004, z - 0.0265])], [r, r * 0.95, r * 0.88, r * 0.76], g);
      b.ell('root', 0.0385 * S, y, z + 0.0015, 0.0034, r * 0.80, 0.0080, { ...t, color: CUFF, k: 0.003 });
      // Stitching down the back of each finger.
      for (let q = 0; q < 4; q++) b.ell('root', (0.0402 - q * 0.0014) * S, y + r * 0.55, -0.006 - q * 0.0058, 0.0009, 0.0009, 0.0017, { ...t, k: 0.0004 });
    });
    finger(b, [X([0.0110, 0.0360, 0.0370]), X([-0.0105, 0.0390, 0.0200]), X([-0.0180, 0.0340, -0.0060]), X([-0.0175, 0.0310, -0.0170])], [0.0118, 0.0108, 0.0096, 0.0080], g);
    wrist = [0.0290 * S, -0.0510, 0.0300];
    b.cap('root', X([0.0230, -0.0220, 0.0240]), [wrist[0], wrist[1] - 0.006, wrist[2] + 0.006], 0.0225, 0.0245, { ...g, k: 0.016 });
  } else {
    // Palm cradles the forend from below; fingers come up the far side.
    const Q = -S;
    b.box('root', Q * 0.0020, -0.0325, 0.0040, 0.0265, 0.0105, 0.0395, 0.0095, g);
    b.ell('root', -Q * 0.0190, -0.0300, 0.0190, 0.0150, 0.0125, 0.0230, g);
    [[-0.0300, 0.0092], [-0.0105, 0.0098], [0.0090, 0.0095], [0.0275, 0.0084]].forEach(([z, r]) => {
      finger(b, [[Q * 0.0240, -0.0310, z], [Q * 0.0350, -0.0110, z - 0.002], [Q * 0.0325, 0.0090, z - 0.003], [Q * 0.0235, 0.0200, z - 0.003]], [r, r * 0.95, r * 0.88, r * 0.76], g);
      b.ell('root', Q * 0.0335, -0.0300, z, 0.0060, 0.0050, r * 0.84, { ...t, k: 0.003, rot: [0, 0, Q * 0.7] });
    });
    finger(b, [[-Q * 0.0225, -0.0300, 0.0160], [-Q * 0.0350, -0.0140, -0.0060], [-Q * 0.0335, 0.0050, -0.0230], [-Q * 0.0310, 0.0110, -0.0330]], [0.0122, 0.0110, 0.0097, 0.0080], g);
    wrist = [-0.0060 * S, -0.0520, 0.0430];
    b.cap('root', [0, -0.0340, 0.0260], [wrist[0], wrist[1] - 0.002, wrist[2] + 0.008], 0.0215, 0.0245, { ...g, k: 0.016 });
  }
  // Gauntlet cuff along the direction the forearm arrives from.
  const w = new THREE.Vector3(...wrist), d = (pose === 'pistol' ? new THREE.Vector3(0.10 * S, -0.78, 0.62) : new THREE.Vector3(-0.10 * S, -0.62, 0.78)).normalize();
  const at = (k) => w.clone().addScaledVector(d, k);
  b.capW('root', at(-0.004), at(0.030), 0.0262, 0.0300, { ...g, color: CUFF, k: 0.006 });
  b.capW('root', at(0.0125), at(0.0145), 0.0300, 0.0300, { ...t, k: 0.002 });
  b.capW('root', at(0.0330), at(0.0350), 0.0318, 0.0318, { ...t, color: LINING, k: 0.002 });
  const bk = at(0.013).add(new THREE.Vector3(0.0285 * S, 0.004, 0.006));
  b.box('root', bk.x, bk.y, bk.z, 0.0040, 0.0075, 0.0070, 0.002, { ...t, mat: MAT.metal, color: 0xa88a4a, k: 0.001 });
  return { layers: b.data(), wrist };
}

/** Sleeve segments along +Y from their own joint. */
function sculptSleeve(part, side, L) {
  const b = new SculptBuilder(SPEC()); b.layer('cloth', 0.0052).layer('trim', 0.0042);
  const c = { layer: 'cloth', mat: MAT.cloth, color: SLEEVE, k: 0.02, d: [5, 0.0026, 150] };
  if (part === 'upper') { b.cap('root', [0, 0.0, 0], [0, L, 0], 0.0600, 0.0480, c); b.ell('root', 0, 0.02, 0, 0.066, 0.075, 0.066, c); } else {
    b.cap('root', [0, 0.0, 0], [0, L * 0.80, 0], 0.0480, 0.0345, c); b.ell('root', 0, L * 0.26, 0.004, 0.0480, L * 0.24, 0.0465, c);
    b.tube('root', L * 0.76, L * 0.885, 0.0370, 0.0370, 0.0355, 0.0355, { ...c, d: [1, 0.0016, 60], k: 0.004, round: 0.006, color: 0x4a534d });
    b.tube('root', L * 0.44, L * 0.53, 0.0475, 0.0465, 0.0440, 0.0432, { layer: 'trim', mat: MAT.leather, color: CUFF, k: 0.002, round: 0.004 });
    b.box('root', side * 0.044, L * 0.485, 0.008, 0.0050, 0.0120, 0.0110, 0.003, { layer: 'trim', mat: MAT.metal, color: 0xa88a4a, k: 0.001 });
  }
  return b.data();
}

const _cache = new Map();
const handKey = (s, p, t) => `${s}|${p}|${!!t}`, sleeveKey = (p, s, L) => `${p}|${s}|${L}`;

/** Mesh every hand and sleeve on the worker pool. Call early, await late. */
export async function prebakeHands() {
  const pool = new SculptPool(3), jobs = [], seen = new Set();
  const run = (key, layers, extra) => jobs.push(pool.run(layers, [1]).then(([l]) => _cache.set(key, { geometry: toGeometry(l), ...extra })));
  for (const s of [1, -1]) {
    for (const [p, t] of [['pistol', s > 0], ['pistol', false], ['support', true]]) {
      const k = handKey(s, p, p === 'support' ? true : t);
      if (seen.has(k)) continue;
      seen.add(k);
      const h = sculptHand(s, p, t);
      run(k, h.layers, { wrist: h.wrist });
    }
    run(sleeveKey('upper', s, 0.310), sculptSleeve('upper', s, 0.310)); run(sleeveKey('fore', s, 0.285), sculptSleeve('fore', s, 0.285));
  }
  await Promise.all(jobs);
  pool.close();
}

export function handGeometry(side, pose, triggerFinger) {
  const k = handKey(side, pose, pose === 'support' ? true : triggerFinger);
  if (!_cache.has(k)) { const h = sculptHand(side, pose, triggerFinger); _cache.set(k, { geometry: toGeometry(sculpt(h.layers, 1)), wrist: h.wrist }); }
  return _cache.get(k);
}
export function sleeveGeometry(part, side, L) {
  const k = sleeveKey(part, side, L);
  if (!_cache.has(k)) _cache.set(k, { geometry: toGeometry(sculpt(sculptSleeve(part, side, L), 1)) });
  return _cache.get(k).geometry;
}

let _mat = null;
/** Shared FP skin; registered with the combat library so it tracks the sky probe. */
export function handMaterial(mats) {
  if (_mat) return _mat;
  _mat = characterMaterial(mats.ctx?.get?.('world')?.surfaces?.arch);
  _mat.name = 'combat:hands';
  _mat.defines = { ...(_mat.defines ?? {}), CH_FP: '' };
  _mat.userData.baseEnvIntensity = 1.0;
  mats.adopt('sculptedHands', _mat);
  return _mat;
}

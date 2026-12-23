import * as THREE from 'three';
import { SculptBuilder } from '../../../entities/sculpt/SculptBuilder.js';
import { MAT } from '../../../entities/sculpt/Clay.js';
import { SculptPool } from '../../../entities/sculpt/SculptPool.js';
import { compileSkeleton } from '../../../entities/rigs/Skeletons.js';

/**
 * The two arms that operate the Armlink, sculpted in the device's own frame
 * and dressed exactly like the hands that hold the guns.
 *
 * Mount frame: +X toward the hand, +Y away from the arm, +Z out of the screen.
 * The wearer looks at the back of the wrist, thumb nearest the body (−Y).
 */
const GLOVE = 0x35281c, SEAM = 0x6b5434, CUFF = 0x2a1f16, SLEEVE = 0x4a5650, LINING = 0x8a7f68;

const spec = () => {
  const s = compileSkeleton([{ name: 'root', parent: null, pos: [0, 0, 0], tip: [0, 1, 0] }], { height: 1 });
  s.metrics = { S: 1 };
  return s;
};
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function finger(b, js, r, o) {
  for (let i = 0; i < js.length - 1; i++) b.cap('root', js[i], js[i + 1], r[i], r[i + 1], { ...o, k: 0.0045 });
  for (let i = 1; i < js.length - 1; i++) b.ell('root', ...js[i], r[i] * 1.10, r[i] * 1.10, r[i] * 1.10, { ...o, k: 0.006 });
}

const glove = { layer: 'glove', mat: MAT.leather, color: GLOVE, k: 0.010, d: [1, 0.0011, 95] };
const trim = { layer: 'trim', mat: MAT.leather, color: SEAM, k: 0.0025 };
const cloth = { layer: 'cloth', mat: MAT.cloth, color: SLEEVE, k: 0.02, d: [5, 0.0030, 130] };

/** Sleeve, wrist and a relaxed fist, running under the clamshell along +X. */
function wearerArm(Y, Z) {
  const b = new SculptBuilder(spec());
  b.layer('cloth', 0.0048).layer('glove', 0.0025, { soft: 0.0012 }).layer('trim', 0.0024, { soft: 0.001 });
  b.capW('root', V(-0.420, Y - 0.012, Z - 0.014), V(-0.130, Y, Z), 0.0560, 0.0450, cloth);
  b.capW('root', V(-0.130, Y, Z), V(0.070, Y, Z), 0.0450, 0.0350, { ...cloth, k: 0.012 });
  // Cloth rucked up where the clamshell bites.
  [[-0.104, 0.0485], [-0.122, 0.0500], [-0.146, 0.0495]].forEach(([x, r], i) =>
    b.capW('root', V(x, Y, Z), V(x + 0.006, Y + (i - 1) * 0.002, Z), r, r - 0.002, { ...cloth, k: 0.010, d: [1, 0.0016, 90] }));
  // Gauntlet, with its rolled hem and buckle.
  b.capW('root', V(0.074, Y, Z), V(0.106, Y, Z), 0.0345, 0.0300, { ...glove, color: CUFF, k: 0.006 });
  b.capW('root', V(0.0725, Y, Z), V(0.0750, Y, Z), 0.0365, 0.0365, { ...trim, color: LINING, k: 0.002 });
  b.capW('root', V(0.0930, Y, Z), V(0.0950, Y, Z), 0.0342, 0.0340, { ...trim, k: 0.002 });
  b.box('root', 0.0940, Y + 0.0060, Z + 0.0330, 0.0070, 0.0075, 0.0040, 0.002, { ...trim, mat: MAT.metal, color: 0xa88a4a, k: 0.001 });
  // Back of the hand, tendons and knuckles.
  b.box('root', 0.1390, Y + 0.0010, Z + 0.0020, 0.0360, 0.0385, 0.0135, 0.0125, { ...glove, k: 0.016, rot: [0, 0.10, 0] });
  b.ell('root', 0.1230, Y - 0.0280, Z - 0.0100, 0.0290, 0.0170, 0.0180, glove);
  [[0.0290, 0.0088], [0.0100, 0.0098], [-0.0095, 0.0102], [-0.0285, 0.0096]].forEach(([dy, r], i) => {
    const y = Y + dy, x = 0.1700 + [-0.006, 0.0015, 0.004, 0][i];
    b.cap('root', [0.1250, Y + dy * 0.62, Z + 0.0100], [x, y, Z + 0.0050], 0.0050, 0.0062, { ...glove, k: 0.008 });
    finger(b, [[x, y, Z - 0.0005], [x + 0.0290, y - 0.001, Z - 0.0170], [x + 0.0260, y - 0.002, Z - 0.0430], [x + 0.0040, y - 0.002, Z - 0.0500]], [r, r * 0.95, r * 0.88, r * 0.78], glove);
    b.ell('root', x + 0.0040, y, Z + 0.0075, 0.0080, r * 0.80, 0.0036, { ...trim, color: CUFF, k: 0.003, rot: [0, 0.45, 0] });
    for (let q = 0; q < 5; q++) b.ell('root', 0.1280 + q * 0.0075, Y + dy * (0.66 + q * 0.055) + 0.0045, Z + 0.0158 - q * 0.0008, 0.0017, 0.0008, 0.0008, { ...trim, k: 0.0004 });
  });
  finger(b, [[0.1180, Y - 0.0380, Z - 0.0140], [0.1480, Y - 0.0480, Z - 0.0280], [0.1780, Y - 0.0420, Z - 0.0400], [0.1930, Y - 0.0330, Z - 0.0460]], [0.0130, 0.0115, 0.0102, 0.0084], glove);
  return b.data();
}

/** Working hand: fingers along +X, back of the hand up, index on its own. */
function workingHand() {
  const b = new SculptBuilder(spec());
  b.layer('cloth', 0.0050).layer('glove', 0.0025, { soft: 0.0012 }).layer('trim', 0.0024, { soft: 0.001 });
  b.box('root', -0.0060, 0.0180, 0.0480, 0.0360, 0.0130, 0.0380, 0.0120, { ...glove, k: 0.016 });
  b.ell('root', -0.0200, 0.0060, 0.0240, 0.0270, 0.0160, 0.0170, glove);
  [[0.0400, 0.0100, 0.004], [0.0590, 0.0095, 0], [0.0770, 0.0085, -0.007]].forEach(([z, r, dx]) => {
    finger(b, [[0.0240 + dx, 0.0190, z], [0.0520 + dx, 0.0060, z], [0.0500 + dx, -0.0200, z], [0.0290 + dx, -0.0270, z]], [r, r * 0.95, r * 0.88, r * 0.78], glove);
    b.ell('root', 0.0270 + dx, 0.0270, z, 0.0080, 0.0036, r * 0.80, { ...trim, color: CUFF, k: 0.003 });
  });
  finger(b, [[-0.0180, 0.0060, 0.0140], [0.0080, -0.0060, 0.0040], [0.0330, -0.0130, 0.0100], [0.0460, -0.0150, 0.0190]], [0.0130, 0.0115, 0.0102, 0.0084], glove);
  b.capW('root', V(-0.0360, 0.0150, 0.0480), V(-0.0760, 0.0130, 0.0490), 0.0290, 0.0325, { ...glove, color: CUFF, k: 0.008 });
  b.capW('root', V(-0.0780, 0.0130, 0.0490), V(-0.0800, 0.0130, 0.0490), 0.0350, 0.0350, { ...trim, color: LINING, k: 0.002 });
  b.capW('root', V(-0.0800, 0.0130, 0.0490), V(-0.3600, 0.0000, 0.0560), 0.0370, 0.0540, cloth);
  return b.data();
}
function workingIndex() {
  const b = new SculptBuilder(spec());
  b.layer('glove', 0.0022, { soft: 0.0012 }).layer('trim', 0.0022, { soft: 0.001 });
  finger(b, [[-0.0060, -0.0085, 0], [0.0300, -0.0075, 0], [0.0540, -0.0120, 0], [0.0720, -0.0180, 0]], [0.0100, 0.0095, 0.0088, 0.0074], glove);
  b.ell('root', 0.0030, 0.0000, 0, 0.0080, 0.0036, 0.0080, { ...trim, color: CUFF, k: 0.003 });
  return b.data();
}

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

/** @returns {Promise<{arm, hand, index}>} geometries, meshed off-thread. */
export async function bakeArms(y, z) {
  const pool = new SculptPool(3);
  try {
    const [arm, hand, index] = await Promise.all([wearerArm(y, z), workingHand(), workingIndex()].map((l) => pool.run(l, [1]).then(([g]) => toGeometry(g))));
    return { arm, hand, index };
  } finally { pool.close(); }
}

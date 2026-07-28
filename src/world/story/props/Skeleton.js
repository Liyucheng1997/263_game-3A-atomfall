import * as THREE from 'three';
import { C, cyl, sph, box, tor, cone, put, rot, scl, grp, DEG, Rng } from '../StoryKit.js';

/**
 * A posable procedural skeleton.
 *
 * Roughly seventy percent of the vignettes in this module contain one of these,
 * and in every single case *the pose is the sentence*. So this is a real
 * articulated rig, not a pile of bones: joints are laid out at anatomically
 * plausible offsets, bones hang along local -Y from their joint, and a pose is
 * a table of Euler angles in degrees.
 *
 * Because rotations on a limb chain are X-dominant, angles add along the chain,
 * which makes poses readable as data: `hip: -85` swings the thigh forward to
 * horizontal, `knee: +85` brings the shin back to vertical — that is "sitting".
 *
 * The root of the returned group is the **pelvis**, not the feet. Vignettes
 * place the pelvis directly (on a chair seat, in a bathtub, on a mattress),
 * which is exactly the control an author wants. `PELVIS_Y` is the standing
 * height of the pelvis above the floor.
 */

export const PELVIS_Y = 0.91;

const BONE = C.bone;
const BONE_D = C.boneShadow;

// ---------------------------------------------------------------------------
// rig construction
// ---------------------------------------------------------------------------

function joint(parent, name, x, y, z) {
  const j = new THREE.Object3D();
  j.name = name;
  j.position.set(x, y, z);
  parent.add(j);
  return j;
}

/** A long bone hanging along -Y from its joint, with knuckles at both ends. */
function shaft(j, len, rTop, rBot, color = BONE) {
  j.add(put(cyl(rTop, rBot, len, 6, color), 0, -len / 2, 0));
  j.add(put(sph(rTop * 1.55, color, 'matte', 6, 4), 0, 0, 0));
  j.add(put(sph(rBot * 1.6, color, 'matte', 6, 4), 0, -len, 0));
  return j;
}

/** A bone standing along +Y (spine segments). */
function riser(j, len, rTop, rBot, color = BONE) {
  j.add(put(cyl(rTop, rBot, len, 6, color), 0, len / 2, 0));
  j.add(put(sph(rBot * 1.5, color, 'matte', 6, 4), 0, 0, 0));
  return j;
}

function buildSkull(j, headScale) {
  const g = new THREE.Group();
  scl(g, headScale);
  j.add(g);

  const cranium = put(sph(0.088, BONE, 'matte', 10, 8), 0, 0.10, 0);
  scl(cranium, 0.94, 1.0, 1.08);
  g.add(cranium);

  // brow ridge + cheek plate: what actually makes a sphere read as a skull
  g.add(put(box(0.135, 0.026, 0.035, BONE_D), 0, 0.122, 0.078));
  g.add(put(box(0.115, 0.062, 0.03, C.boneShadow), 0, 0.062, 0.078));

  // orbits — dark voids, the single most legible feature at distance
  for (const s of [-1, 1]) {
    const eye = put(sph(0.027, C.soot, 'matte', 7, 5), s * 0.035, 0.104, 0.072);
    scl(eye, 1, 0.92, 0.7);
    g.add(eye);
  }
  // nasal aperture
  g.add(put(cone(0.017, 0.036, 5, C.soot), 0, 0.062, 0.086));

  // jaw + teeth
  const jaw = grp();
  put(jaw, 0, 0.028, 0.012);
  jaw.add(put(box(0.104, 0.046, 0.098, BONE_D), 0, 0, 0));
  jaw.add(put(box(0.086, 0.015, 0.012, C.boneWhite), 0, 0.024, 0.046));
  g.add(jaw);
  g.add(put(box(0.088, 0.016, 0.012, C.boneWhite), 0, 0.046, 0.046));

  return g;
}

function buildRibcage(chest) {
  // Eight ovals of decreasing radius. Closed rings read from every angle and
  // cost a fraction of a modelled ribcage.
  const rows = [
    [0.240, 0.089], [0.212, 0.101], [0.184, 0.106], [0.156, 0.106],
    [0.128, 0.101], [0.100, 0.093], [0.074, 0.081], [0.050, 0.066],
  ];
  for (let i = 0; i < rows.length; i++) {
    const [y, r] = rows[i];
    const rib = tor(r, 0.0092, i % 2 ? BONE_D : BONE, 'matte', 4, 11);
    rot(rib, -Math.PI / 2, 0, 0);
    scl(rib, 1, 1, 0.74);
    put(rib, 0, y, -0.004);
    chest.add(rib);
  }
  // sternum + vertebral column behind it
  chest.add(put(box(0.048, 0.185, 0.016, C.boneWhite), 0, 0.155, 0.064));
  chest.add(put(cyl(0.024, 0.03, 0.26, 6, BONE_D), 0, 0.13, -0.052));
  // clavicles
  for (const s of [-1, 1]) {
    const cl = cyl(0.0115, 0.0115, 0.17, 5, BONE);
    rot(cl, 0, 0, s * (Math.PI / 2 - 0.22));
    put(cl, s * 0.083, 0.243, 0.03);
    chest.add(cl);
    chest.add(put(sph(0.026, BONE_D, 'matte', 6, 5), s * 0.163, 0.228, 0.006));
  }
}

function buildHand(j) {
  j.add(put(box(0.062, 0.021, 0.075, BONE), 0, -0.038, 0.006));
  for (let i = 0; i < 4; i++) {
    const f = cyl(0.0065, 0.0055, 0.058, 4, BONE_D);
    rot(f, 0.18, 0, 0);
    put(f, -0.022 + i * 0.0145, -0.098, 0.018);
    j.add(f);
  }
  const thumb = cyl(0.008, 0.007, 0.044, 4, BONE_D);
  rot(thumb, 0.2, 0, 0.9);
  put(thumb, 0.031, -0.058, 0.022);
  j.add(thumb);
}

function buildFoot(j) {
  j.add(put(box(0.078, 0.036, 0.2, BONE), 0, -0.028, 0.062));
  j.add(put(box(0.086, 0.022, 0.05, BONE_D), 0, -0.038, 0.145));
  j.add(put(sph(0.032, BONE_D, 'matte', 6, 5), 0, -0.012, -0.026));
}

function buildPelvis(root) {
  root.add(put(box(0.155, 0.1, 0.115, BONE_D), 0, -0.012, 0));
  for (const s of [-1, 1]) {
    const wing = box(0.075, 0.135, 0.028, BONE);
    rot(wing, 0.22, s * 0.32, s * 0.24);
    put(wing, s * 0.098, 0.028, -0.012);
    root.add(wing);
    root.add(put(sph(0.033, BONE_D, 'matte', 6, 5), s * 0.085, -0.042, 0));
  }
  root.add(put(cyl(0.03, 0.036, 0.075, 6, BONE_D), 0, 0.05, -0.032));
}

// ---------------------------------------------------------------------------
// accessories — a hat and a tie do more character work than any amount of bone
// ---------------------------------------------------------------------------

const ACCESSORIES = {
  fedora(rig) {
    const g = grp();
    g.add(put(cyl(0.165, 0.172, 0.012, 12, C.leatherDark), 0, 0, 0));
    g.add(put(cyl(0.093, 0.104, 0.098, 10, C.leatherDark), 0, 0.052, 0));
    g.add(put(cyl(0.096, 0.107, 0.022, 10, C.woodDeep), 0, 0.022, 0));
    rot(g, -0.18, 0.3, 0.1);
    put(g, 0.006, 0.176, -0.004);
    rig.head.add(g);
  },
  hardHat(rig) {
    const g = grp();
    const dome = sph(0.115, C.dinerYellow, 'gloss', 10, 6);
    scl(dome, 1, 0.78, 1.05);
    g.add(dome);
    g.add(put(cyl(0.155, 0.155, 0.014, 12, C.dinerYellow, 'gloss'), 0, -0.006, 0.012));
    g.add(put(box(0.03, 0.055, 0.2, C.dinerYellow, 'gloss'), 0, 0.055, 0));
    put(g, 0, 0.158, 0);
    rig.head.add(g);
  },
  helmet(rig) {
    const g = grp();
    const dome = sph(0.125, C.oliveDrab, 'matte', 10, 6);
    scl(dome, 1, 0.84, 1.06);
    g.add(dome);
    g.add(put(tor(0.128, 0.014, C.oliveDeep, 'matte', 4, 12), 0, -0.012, 0));
    rot(g, 0.12, 0, 0.08);
    put(g, 0, 0.15, 0.006);
    rig.head.add(g);
  },
  cap(rig) {
    const g = grp();
    const dome = sph(0.1, C.dieselBlue, 'matte', 9, 5);
    scl(dome, 1, 0.66, 1);
    g.add(dome);
    g.add(put(box(0.16, 0.012, 0.11, C.dieselDeep), 0, -0.006, 0.105));
    rot(g, 0, 0.24, 0);
    put(g, 0, 0.165, 0);
    rig.head.add(g);
  },
  nurseCap(rig) {
    const g = grp();
    g.add(put(box(0.15, 0.075, 0.012, C.applianceCream, 'matte'), 0, 0, 0));
    g.add(put(box(0.048, 0.014, 0.014, C.vinylRed), 0, 0.014, -0.008));
    rot(g, -0.5, 0, 0);
    put(g, 0, 0.185, -0.05);
    rig.head.add(g);
  },
  headphones(rig) {
    const band = tor(0.115, 0.013, C.bakeliteBrown, 'gloss', 5, 12, Math.PI);
    rot(band, 0, Math.PI / 2, 0);
    put(band, 0, 0.108, 0);
    rig.head.add(band);
    for (const s of [-1, 1]) {
      const can = cyl(0.045, 0.045, 0.03, 10, C.bakeliteBrown, 'gloss');
      rot(can, 0, 0, Math.PI / 2);
      put(can, s * 0.098, 0.09, 0);
      rig.head.add(can);
    }
    const cord = cyl(0.006, 0.006, 0.34, 4, C.bakeliteBrown);
    rot(cord, 0.5, 0, 0.4);
    put(cord, 0.11, -0.06, -0.06);
    rig.head.add(cord);
  },
  glasses(rig) {
    for (const s of [-1, 1]) {
      const r = tor(0.032, 0.005, C.gunmetal, 'metal', 4, 10);
      put(r, s * 0.036, 0.104, 0.086);
      rig.head.add(r);
    }
    rig.head.add(put(box(0.026, 0.004, 0.004, C.gunmetal, 'metal'), 0, 0.104, 0.09));
  },
  tie(rig, color = C.vinylRedDeep) {
    rig.chest.add(put(box(0.038, 0.05, 0.012, color), 0, 0.225, 0.076));
    const blade = box(0.052, 0.19, 0.012, color);
    put(blade, 0, 0.125, 0.078);
    rig.chest.add(blade);
    rig.chest.add(put(box(0.03, 0.03, 0.012, color), 0, 0.03, 0.072));
  },
  apron(rig, color = C.applianceCream) {
    const a = box(0.28, 0.34, 0.02, color);
    rot(a, 0.06, 0, 0);
    put(a, 0, 0.11, 0.088);
    rig.chest.add(a);
    rig.root.add(put(box(0.3, 0.24, 0.02, color), 0, -0.11, 0.085));
  },
  labcoat(rig, color = C.applianceCream) {
    const shell = cyl(0.155, 0.175, 0.36, 10, color);
    put(shell, 0, 0.12, 0.006);
    rig.chest.add(shell);
    rig.root.add(put(cyl(0.175, 0.16, 0.3, 10, color), 0, -0.15, 0.006));
  },
  scarf(rig, color = C.vinylRed) {
    const s = tor(0.075, 0.026, color, 'matte', 4, 10);
    rot(s, -Math.PI / 2, 0, 0);
    put(s, 0, 0.27, 0.01);
    rig.chest.add(s);
    const tail = box(0.06, 0.22, 0.018, color);
    rot(tail, 0.2, 0, 0.25);
    put(tail, 0.05, 0.17, 0.06);
    rig.chest.add(tail);
  },
  gasMask(rig) {
    const g = grp();
    const face = sph(0.1, C.rubberBlack, 'matte', 9, 6);
    scl(face, 0.95, 1, 0.9);
    g.add(face);
    for (const s of [-1, 1]) {
      g.add(put(cyl(0.03, 0.03, 0.02, 9, C.glassGrime, 'gloss'), s * 0.04, 0.012, 0.085));
    }
    g.add(put(cyl(0.042, 0.042, 0.075, 9, C.oliveDrab, 'metal'), 0, -0.06, 0.07));
    put(g, 0, 0.09, 0.012);
    rig.head.add(g);
  },
  boots(rig) {
    for (const f of [rig.ankleL, rig.ankleR]) {
      f.add(put(box(0.096, 0.075, 0.235, C.leatherDark), 0, -0.03, 0.062));
      f.add(put(box(0.1, 0.03, 0.245, C.rubberBlack), 0, -0.062, 0.062));
    }
  },
  shoes(rig, color = C.leatherDark) {
    for (const f of [rig.ankleL, rig.ankleR]) {
      f.add(put(box(0.088, 0.056, 0.215, color), 0, -0.026, 0.058));
    }
  },
};

// ---------------------------------------------------------------------------
// poses — degrees, applied joint by joint. Unlisted joints stay at rest.
// ---------------------------------------------------------------------------

export const POSES = {
  /** Anatomical rest, arms slightly clear of the body. */
  stand: {
    shoulderL: [4, 0, -7], shoulderR: [4, 0, 7],
    elbowL: [-12, 0, 0], elbowR: [-12, 0, 0],
    hipL: [0, 0, -2], hipR: [0, 0, 2],
  },

  /** Queuing: upright, patient, hands down. The line never moved. */
  queue: {
    spine1: [3, 0, 0], neck: [-2, 0, 0],
    shoulderL: [2, 0, -6], shoulderR: [2, 0, 6],
    elbowL: [-18, 0, 0], elbowR: [-18, 0, 0],
    hipL: [1, 0, -3], hipR: [1, 0, 3],
    kneeL: [-2, 0, 0], kneeR: [-2, 0, 0],
  },

  /** Hand flat on the door that never opened. */
  reachDoor: {
    spine1: [-4, 0, 0], neck: [-8, 0, 0], head: [-6, 0, 0],
    shoulderR: [-96, 0, 12], elbowR: [-16, 0, 0], wristR: [40, 0, 0],
    shoulderL: [6, 0, -8], elbowL: [-24, 0, 0],
    hipL: [2, 0, -3], hipR: [-4, 0, 3], kneeR: [4, 0, 0],
  },

  /** Ordinary sitting: chair, bench, cinema seat, car seat. */
  seated: {
    spine1: [6, 0, 0], spine2: [7, 0, 0], chest: [3, 0, 0],
    neck: [-4, 0, 0], head: [9, 0, 0],
    shoulderL: [6, 0, -9], shoulderR: [6, 0, 9],
    elbowL: [-72, 0, 0], elbowR: [-72, 0, 0],
    hipL: [-83, 0, -6], hipR: [-83, 0, 6],
    kneeL: [79, 0, 0], kneeR: [79, 0, 0],
    ankleL: [6, 0, 0], ankleR: [6, 0, 0],
  },

  /** Sitting up straight, hands in the lap, chin level. Still waiting. */
  waiting: {
    spine1: [1, 0, 0], neck: [-3, 0, 0], head: [2, 0, 0],
    shoulderL: [10, 0, -7], shoulderR: [10, 0, 7],
    elbowL: [-84, 0, 4], elbowR: [-84, 0, -4],
    hipL: [-86, 0, -5], hipR: [-86, 0, 5],
    kneeL: [84, 0, 0], kneeR: [84, 0, 0],
  },

  /**
   * Reclined in a bathtub: knees up, heels on the tub floor, arms over the rim.
   * Pelvis sits ~0.16 above the tub floor.
   */
  bath: {
    spine1: [-13, 0, 0], spine2: [-11, 0, 0], chest: [-5, 0, 0],
    neck: [16, 0, 0], head: [10, 0, 12],
    shoulderL: [-6, 0, -46], shoulderR: [-6, 0, 46],
    elbowL: [-28, 0, -12], elbowR: [-28, 0, 12],
    hipL: [-108, 0, -11], hipR: [-104, 0, 11],
    kneeL: [68, 0, 0], kneeR: [62, 0, 0],
    ankleL: [-22, 0, 0], ankleR: [-18, 0, 0],
  },

  /**
   * Slid down a wall, legs out along the floor, head fallen onto the shoulder.
   * Pelvis sits ~0.25 above the ground; heels rest on it.
   */
  slumped: {
    spine1: [-7, 0, 4], spine2: [-5, 0, 3], chest: [-3, 0, 2],
    neck: [16, 0, 14], head: [8, 0, 12],
    shoulderL: [4, 0, -16], shoulderR: [6, 0, 14],
    elbowL: [-32, 0, 0], elbowR: [-40, 0, 0],
    hipL: [-84, 0, -13], hipR: [-79, 0, 15],
    kneeL: [17, 0, 0], kneeR: [27, 0, 0],
    ankleL: [-24, 0, 0], ankleR: [-20, 0, 0],
  },

  /** Face down on a desk, arms still out across it. */
  deskSlump: {
    spine1: [34, 0, 0], spine2: [26, 0, 0], chest: [12, 0, 0],
    neck: [22, 0, 8], head: [10, 0, 6],
    shoulderL: [-64, 0, -18], shoulderR: [-66, 0, 16],
    elbowL: [-46, 0, 0], elbowR: [-44, 0, 0],
    hipL: [-84, 0, -7], hipR: [-84, 0, 7],
    kneeL: [80, 0, 0], kneeR: [80, 0, 0],
  },

  /** Hands forward on a steering wheel. */
  driving: {
    spine1: [-3, 0, 0], neck: [2, 0, 0], head: [6, 0, 10],
    shoulderL: [-52, 0, -20], shoulderR: [-52, 0, 20],
    elbowL: [-56, 0, 0], elbowR: [-56, 0, 0],
    hipL: [-84, 0, -8], hipR: [-84, 0, 8],
    kneeL: [72, 0, 0], kneeR: [72, 0, 0],
  },

  /**
   * Duck and cover, exactly as the poster instructed: tucked over the knees,
   * both arms folded across the back of the skull. Pelvis ~0.24 above ground
   * at adult scale, ~0.15 at child scale.
   */
  duckCover: {
    spine1: [26, 0, 0], spine2: [22, 0, 0], chest: [14, 0, 0],
    neck: [16, 0, 0], head: [6, 0, 0],
    shoulderL: [-152, 0, -26], shoulderR: [-152, 0, 26],
    elbowL: [108, 0, 0], elbowR: [108, 0, 0],
    hipL: [-96, 0, -14], hipR: [-96, 0, 14],
    kneeL: [148, 0, 0], kneeR: [148, 0, 0],
    ankleL: [-26, 0, 0], ankleR: [-26, 0, 0],
  },

  /** Lying flat. Rotate the group -90° about X to lay it out. */
  supine: {
    shoulderL: [0, 0, -26], shoulderR: [0, 0, 24],
    elbowL: [-18, 0, 0], elbowR: [-22, 0, 0],
    hipL: [2, 0, -11], hipR: [4, 0, 9],
    kneeL: [-8, 0, 0], kneeR: [-14, 0, 0],
    neck: [4, 0, 0], head: [0, 0, 18],
  },

  /** Curled on one side. Rotate the group about Z to lay it down. */
  curled: {
    spine1: [24, 0, 0], spine2: [20, 0, 0], chest: [10, 0, 0],
    neck: [18, 0, 0], head: [10, 0, 0],
    shoulderL: [-72, 0, -14], shoulderR: [-78, 0, 12],
    elbowL: [-92, 0, 0], elbowR: [-96, 0, 0],
    hipL: [-104, 0, -8], hipR: [-98, 0, 8],
    kneeL: [116, 0, 0], kneeR: [122, 0, 0],
  },

  /** Kneeling, working at floor level. */
  kneeling: {
    spine1: [16, 0, 0], spine2: [10, 0, 0],
    neck: [12, 0, 0],
    shoulderL: [-48, 0, -14], shoulderR: [-48, 0, 14],
    elbowL: [-58, 0, 0], elbowR: [-58, 0, 0],
    hipL: [-88, 0, -12], hipR: [-88, 0, 12],
    kneeL: [156, 0, 0], kneeR: [156, 0, 0],
    ankleL: [-24, 0, 0], ankleR: [-24, 0, 0],
  },

  /** Both arms up, working on something above head height. */
  reachUp: {
    spine1: [-8, 0, 0], neck: [-16, 0, 0], head: [-10, 0, 0],
    shoulderL: [-158, 0, -18], shoulderR: [-158, 0, 18],
    elbowL: [26, 0, 0], elbowR: [26, 0, 0],
    hipL: [2, 0, -3], hipR: [2, 0, 3],
  },
};

const JOINT_ORDER = [
  'spine1', 'spine2', 'chest', 'neck', 'head',
  'shoulderL', 'elbowL', 'wristL', 'shoulderR', 'elbowR', 'wristR',
  'hipL', 'kneeL', 'ankleL', 'hipR', 'kneeR', 'ankleR',
];

/** Apply a pose table (degrees) to a rig, optionally jittered by a seed. */
export function applyPose(rig, pose, { jitter = 0, seed = 1 } = {}) {
  const table = typeof pose === 'string' ? (POSES[pose] ?? POSES.stand) : (pose ?? POSES.stand);
  const rng = new Rng(seed);
  for (const name of JOINT_ORDER) {
    const j = rig[name];
    if (!j) continue;
    const a = table[name];
    const jx = jitter ? rng.jit(jitter) : 0;
    const jy = jitter ? rng.jit(jitter * 0.6) : 0;
    const jz = jitter ? rng.jit(jitter) : 0;
    if (a) j.rotation.set((a[0] + jx) * DEG, (a[1] + jy) * DEG, (a[2] + jz) * DEG);
    else if (jitter) j.rotation.set(jx * DEG, jy * DEG, jz * DEG);
  }
  return rig;
}

// ---------------------------------------------------------------------------
// public builder
// ---------------------------------------------------------------------------

/**
 * @param {object} o
 * @param {string|object} o.pose      key from POSES, or a raw angle table
 * @param {number} o.seed             deterministic jitter seed
 * @param {number} o.jitter           degrees of per-joint noise (default 2.5)
 * @param {string[]} o.wear           accessory ids, see ACCESSORIES
 * @param {boolean} o.child           child proportions (shorter, bigger head)
 * @param {number} o.scale            extra uniform scale
 * @returns {THREE.Group}  root = pelvis; `group.userData.rig` holds the joints
 */
export function makeSkeleton(o = {}) {
  const {
    pose = 'stand', seed = 1, jitter = 2.5, wear = [],
    child = false, scale = 1,
  } = o;

  const root = new THREE.Group();
  root.name = 'skeleton';
  const rig = { root };

  buildPelvis(root);

  rig.spine1 = riser(joint(root, 'spine1', 0, 0.058, -0.005), 0.125, 0.024, 0.03);
  rig.spine2 = riser(joint(rig.spine1, 'spine2', 0, 0.125, 0.004), 0.125, 0.023, 0.026);
  rig.chest = joint(rig.spine2, 'chest', 0, 0.125, 0.004);
  buildRibcage(rig.chest);

  rig.neck = riser(joint(rig.chest, 'neck', 0, 0.255, -0.012), 0.075, 0.021, 0.025);
  rig.head = joint(rig.neck, 'head', 0, 0.075, 0.004);
  buildSkull(rig.head, child ? 1.24 : 1);

  for (const s of [['L', -1], ['R', 1]]) {
    const [k, sx] = s;
    rig[`shoulder${k}`] = shaft(joint(rig.chest, `shoulder${k}`, sx * 0.172, 0.226, 0.004), 0.275, 0.023, 0.019);
    rig[`elbow${k}`] = shaft(joint(rig[`shoulder${k}`], `elbow${k}`, 0, -0.275, 0), 0.245, 0.019, 0.016);
    rig[`wrist${k}`] = joint(rig[`elbow${k}`], `wrist${k}`, 0, -0.245, 0);
    buildHand(rig[`wrist${k}`]);

    rig[`hip${k}`] = shaft(joint(root, `hip${k}`, sx * 0.086, -0.044, 0), 0.42, 0.031, 0.024);
    rig[`knee${k}`] = shaft(joint(rig[`hip${k}`], `knee${k}`, 0, -0.42, 0), 0.4, 0.026, 0.02);
    rig[`ankle${k}`] = joint(rig[`knee${k}`], `ankle${k}`, 0, -0.4, 0);
    buildFoot(rig[`ankle${k}`]);
  }

  applyPose(rig, pose, { jitter, seed });

  for (const w of wear) {
    const fn = typeof w === 'string' ? ACCESSORIES[w] : ACCESSORIES[w?.id];
    if (fn) fn(rig, typeof w === 'object' ? w.color : undefined);
  }

  const s = scale * (child ? 0.62 : 1);
  if (s !== 1) root.scale.setScalar(s);

  root.userData.rig = rig;
  root.userData.pelvisY = PELVIS_Y * s;
  return root;
}

/** Where the pelvis of a standing skeleton belongs, for a given scale. */
export function standingPelvis(scale = 1, child = false) {
  return PELVIS_Y * scale * (child ? 0.62 : 1);
}

/**
 * A dog. Twenty years of nobody coming home.
 * Root is the shoulder/withers point; `pose: 'curled'` lays it down.
 */
export function makeDogSkeleton({ pose = 'curled', seed = 3 } = {}) {
  const g = new THREE.Group();
  g.name = 'dog-skeleton';
  const curled = pose === 'curled';

  // spine
  const spine = grp();
  g.add(spine);
  const segs = 7;
  for (let i = 0; i < segs; i++) {
    const t = i / (segs - 1);
    const bend = curled ? t * 1.5 : t * 0.12;
    const v = put(cyl(0.019, 0.017, 0.072, 5, C.bone), Math.sin(bend) * 0.24, 0, -t * 0.36 + (curled ? Math.sin(bend) * 0.1 : 0));
    rot(v, Math.PI / 2, bend, 0);
    spine.add(v);
  }
  // ribs
  for (let i = 0; i < 5; i++) {
    const rib = tor(0.062 - i * 0.004, 0.007, C.boneShadow, 'matte', 4, 9);
    rot(rib, -Math.PI / 2, 0, Math.PI / 2);
    put(rib, 0.006 + i * 0.012, -0.028, -0.03 - i * 0.055);
    spine.add(rib);
  }
  // skull — muzzle forward, resting on the ground when curled
  const head = grp();
  const cran = sph(0.058, C.bone, 'matte', 8, 6);
  scl(cran, 1, 0.92, 1.1);
  head.add(cran);
  head.add(put(cone(0.03, 0.11, 6, C.bone), 0, -0.012, 0.078));
  rot(head.children[1], Math.PI / 2, 0, 0);
  for (const s of [-1, 1]) head.add(put(sph(0.014, C.soot, 'matte', 5, 4), s * 0.026, 0.014, 0.04));
  put(head, curled ? 0.3 : 0.02, curled ? -0.03 : 0.12, curled ? -0.18 : 0.16);
  rot(head, 0, curled ? 2.5 : 0, 0);
  g.add(head);
  // legs — folded under when curled
  for (const sx of [-1, 1]) {
    for (const sz of [0, -0.3]) {
      const leg = grp();
      leg.add(put(cyl(0.013, 0.011, 0.14, 5, C.bone), 0, -0.07, 0));
      leg.add(put(cyl(0.011, 0.009, 0.12, 5, C.boneShadow), 0.03, -0.185, 0.03));
      put(leg, sx * 0.055, -0.05, sz);
      rot(leg, curled ? 1.5 : 0, 0, curled ? sx * 0.4 : 0);
      g.add(leg);
    }
  }
  if (curled) rot(g, 0, 0, 0);
  return g;
}

export { ACCESSORIES };

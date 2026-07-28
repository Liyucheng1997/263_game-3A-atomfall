import * as THREE from 'three';

/**
 * Skeleton specifications.
 *
 * A spec is a flat, parents-first list of joints in **bind world space**
 * (character standing at the origin, facing +Z — the same forward convention
 * the player controller uses). From that list we derive:
 *
 *   - a bind basis per bone whose local +Y points at the bone's aim child,
 *     local +Z is the character's forward. Authoring geometry in bone space
 *     therefore means "extrude along +Y", which is what GeoBuilder assumes.
 *   - THREE.Bone locals (parentBind⁻¹ · bind)
 *   - bone lengths, which the ragdoll reuses verbatim as distance constraints
 *
 * Everything is parameterised. A 1.4m scavenger, a 2.5m brute and a hunched
 * ghoul are the same twenty-one joints with different numbers.
 */

const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _x = new THREE.Vector3();
const _ref = new THREE.Vector3();
const _tmp = new THREE.Vector3();

/**
 * @typedef {{name:string, parent:string|null, pos:number[], aim?:string,
 *            tip?:number[], radius?:number, limb?:string, mass?:number}} JointSpec
 */

/** Finalise a raw joint list: resolve aims, build bind matrices, index it. */
export function compileSkeleton(joints, opts = {}) {
  const byName = new Map();
  for (let i = 0; i < joints.length; i++) byName.set(joints[i].name, i);

  const bones = joints.map((j, i) => ({
    index: i,
    name: j.name,
    parent: j.parent == null ? -1 : byName.get(j.parent),
    limb: j.limb ?? 'torso',
    radius: j.radius ?? 0.08,
    mass: j.mass ?? 1,
    pin: !!j.pin,
    pos: new THREE.Vector3(j.pos[0], j.pos[1], j.pos[2]),
    dir: new THREE.Vector3(0, 1, 0),
    length: 0.1,
    bind: new THREE.Matrix4(),
    bindInv: new THREE.Matrix4(),
    local: new THREE.Matrix4(),
    localPos: new THREE.Vector3(),
    localQuat: new THREE.Quaternion(),
    children: [],
    aimChild: -1,
  }));

  for (const b of bones) if (b.parent >= 0) bones[b.parent].children.push(b.index);

  for (let i = 0; i < bones.length; i++) {
    const b = bones[i];
    const j = joints[i];
    let target = null;
    if (j.aim && byName.has(j.aim)) {
      b.aimChild = byName.get(j.aim);
      target = bones[b.aimChild].pos;
    } else if (j.tip) {
      target = _tmp.set(j.tip[0], j.tip[1], j.tip[2]);
    } else if (b.children.length) {
      b.aimChild = b.children[0];
      target = bones[b.aimChild].pos;
    }
    if (target) {
      b.dir.copy(target).sub(b.pos);
      b.length = Math.max(0.02, b.dir.length());
      b.dir.divideScalar(b.length);
    } else {
      b.dir.set(0, 1, 0);
      b.length = 0.1;
    }
    b.tip = b.pos.clone().addScaledVector(b.dir, b.length);
  }

  // Bind bases. +Y down the bone, +Z as close to character-forward as possible.
  const front = opts.front ?? new THREE.Vector3(0, 0, 1);
  for (const b of bones) {
    _y.copy(b.dir);
    _ref.copy(front);
    if (Math.abs(_ref.dot(_y)) > 0.94) _ref.set(0, 1, 0);
    if (Math.abs(_ref.dot(_y)) > 0.94) _ref.set(1, 0, 0);
    _z.copy(_ref).addScaledVector(_y, -_ref.dot(_y)).normalize();
    _x.crossVectors(_y, _z).normalize();
    b.bind.makeBasis(_x, _y, _z);
    b.bind.setPosition(b.pos);
    b.bindInv.copy(b.bind).invert();
  }

  for (const b of bones) {
    if (b.parent >= 0) b.local.multiplyMatrices(bones[b.parent].bindInv, b.bind);
    else b.local.copy(b.bind);
    b.local.decompose(b.localPos, b.localQuat, _tmp);
  }

  return {
    bones,
    byName,
    index: (name) => byName.get(name) ?? -1,
    get: (name) => bones[byName.get(name) ?? -1],
    height: opts.height ?? bones.reduce((m, b) => Math.max(m, b.tip.y), 0),
    kind: opts.kind ?? 'humanoid',
  };
}

/** Instantiate live THREE.Bone objects for one entity from a compiled spec. */
export function instantiateBones(spec) {
  const bones = spec.bones.map((b) => {
    const bone = new THREE.Bone();
    bone.name = b.name;
    bone.position.copy(b.localPos);
    bone.quaternion.copy(b.localQuat);
    return bone;
  });
  for (let i = 0; i < bones.length; i++) {
    const p = spec.bones[i].parent;
    if (p >= 0) bones[p].add(bones[i]);
  }
  return bones;
}

// ---------------------------------------------------------------- humanoid

export const HUMANOID_DEFAULTS = {
  height: 1.8,
  broad: 1,        // lateral scale — shoulders, hips, stance width
  legLen: 1,
  torsoLen: 1,
  armLen: 1,
  armSpread: 0.34, // radians off vertical in bind pose. Never a T-pose.
  headScale: 1,
  neck: 1,
};

export function humanoidSkeleton(p = {}) {
  const q = { ...HUMANOID_DEFAULTS, ...p };
  const S = q.height / 1.8;
  const B = q.broad;

  const footY = 0.085 * S;
  const shinLen = 0.415 * S * q.legLen;
  const thighLen = 0.42 * S * q.legLen;
  const kneeY = footY + shinLen;
  const hipY = kneeY + thighLen;

  // Canonical human proportions: shoulders at ~0.81H, chin at ~0.87H.
  const tl = S * q.torsoLen;
  const spine1Y = hipY + 0.135 * tl;
  const spine2Y = spine1Y + 0.150 * tl;
  const spine3Y = spine2Y + 0.150 * tl;
  const neckY = spine3Y + 0.130 * tl;
  const headY = neckY + 0.075 * S * q.neck;
  const headTip = headY + 0.235 * S * q.headScale;

  const shoulderY = spine3Y + 0.105 * S;
  const clavX = 0.048 * S * B;
  const armX = 0.202 * S * B;
  const uaLen = 0.300 * S * q.armLen;
  const faLen = 0.255 * S * q.armLen;
  const th = q.armSpread;
  const th2 = th * 0.74;

  const hipX = 0.096 * S * B;
  const j = [];
  const mk = (name, parent, pos, extra = {}) => { j.push({ name, parent, pos, ...extra }); };

  mk('pelvis', null, [0, hipY, 0], { aim: 'spine1', limb: 'torso', radius: 0.15 * S, mass: 3 });
  mk('spine1', 'pelvis', [0, spine1Y, 0.004 * S], { aim: 'spine2', limb: 'torso', radius: 0.15 * S, mass: 2 });
  mk('spine2', 'spine1', [0, spine2Y, 0.006 * S], { aim: 'spine3', limb: 'torso', radius: 0.16 * S, mass: 2 });
  mk('spine3', 'spine2', [0, spine3Y, 0.004 * S], { aim: 'neck', limb: 'torso', radius: 0.16 * S, mass: 2 });
  mk('neck', 'spine3', [0, neckY, 0], { aim: 'head', limb: 'head', radius: 0.06 * S, mass: 0.6 });
  mk('head', 'neck', [0, headY, 0.004 * S], { tip: [0, headTip, 0.012 * S], limb: 'head', radius: 0.12 * S, mass: 1.4 });

  for (const s of [1, -1]) {
    const side = s > 0 ? 'R' : 'L';
    const limbA = s > 0 ? 'rightArm' : 'leftArm';
    const limbL = s > 0 ? 'rightLeg' : 'leftLeg';

    const ua = [s * armX, shoulderY - 0.022 * S, 0];
    const fa = [ua[0] + s * Math.sin(th) * uaLen, ua[1] - Math.cos(th) * uaLen, 0.02 * S];
    const hd = [fa[0] + s * Math.sin(th2) * faLen, fa[1] - Math.cos(th2) * faLen, 0.045 * S];
    const hdTip = [hd[0] + s * 0.025 * S, hd[1] - 0.115 * S, 0.055 * S];

    mk(`clav${side}`, 'spine3', [s * clavX, shoulderY, 0.012 * S],
      { aim: `upperArm${side}`, limb: 'torso', radius: 0.07 * S, mass: 0.6 });
    mk(`upperArm${side}`, `clav${side}`, ua, { aim: `foreArm${side}`, limb: limbA, radius: 0.062 * S, mass: 1.1 });
    mk(`foreArm${side}`, `upperArm${side}`, fa, { aim: `hand${side}`, limb: limbA, radius: 0.05 * S, mass: 0.8 });
    mk(`hand${side}`, `foreArm${side}`, hd, { tip: hdTip, limb: limbA, radius: 0.05 * S, mass: 0.4 });

    mk(`thigh${side}`, 'pelvis', [s * hipX, hipY, 0], { aim: `shin${side}`, limb: limbL, radius: 0.095 * S, mass: 1.8 });
    mk(`shin${side}`, `thigh${side}`, [s * hipX * 1.04, kneeY, 0.012 * S],
      { aim: `foot${side}`, limb: limbL, radius: 0.07 * S, mass: 1.3 });
    mk(`foot${side}`, `shin${side}`, [s * hipX * 1.04, footY, -0.03 * S],
      { tip: [s * hipX * 1.04, 0.026 * S, 0.135 * S], limb: limbL, radius: 0.06 * S, mass: 0.6 });
  }

  const spec = compileSkeleton(j, { height: headTip, kind: 'humanoid' });
  spec.params = q;
  spec.metrics = { S, hipY, kneeY, footY, thighLen, shinLen, headY, headTip, spine3Y, armX, uaLen, faLen, hipX };
  return spec;
}

// ---------------------------------------------------------------- quadruped

export function dogSkeleton(p = {}) {
  const S = (p.height ?? 0.78) / 0.78;
  const L = p.long ?? 1;
  const backY = 0.62 * S;
  const j = [];
  const mk = (name, parent, pos, extra = {}) => { j.push({ name, parent, pos, ...extra }); };

  mk('pelvis', null, [0, backY, -0.30 * S * L], { aim: 'spine1', limb: 'torso', radius: 0.13 * S, mass: 2.4 });
  mk('spine1', 'pelvis', [0, backY + 0.02 * S, -0.06 * S * L], { aim: 'spine2', limb: 'torso', radius: 0.14 * S, mass: 2 });
  mk('spine2', 'spine1', [0, backY + 0.02 * S, 0.16 * S * L], { aim: 'neck', limb: 'torso', radius: 0.13 * S, mass: 2 });
  mk('neck', 'spine2', [0, backY + 0.06 * S, 0.34 * S * L], { aim: 'head', limb: 'head', radius: 0.075 * S, mass: 0.8 });
  mk('head', 'neck', [0, backY + 0.10 * S, 0.50 * S * L], { tip: [0, backY + 0.05 * S, 0.72 * S * L], limb: 'head', radius: 0.10 * S, mass: 1.2 });
  mk('tail', 'pelvis', [0, backY + 0.02 * S, -0.42 * S * L], { tip: [0, backY + 0.16 * S, -0.66 * S * L], limb: 'torso', radius: 0.035 * S, mass: 0.3 });

  for (const s of [1, -1]) {
    const side = s > 0 ? 'R' : 'L';
    const limbF = s > 0 ? 'rightArm' : 'leftArm';
    const limbB = s > 0 ? 'rightLeg' : 'leftLeg';
    const x = s * 0.115 * S;
    // front legs
    mk(`upperArm${side}`, 'spine2', [x, backY - 0.06 * S, 0.30 * S * L], { aim: `foreArm${side}`, limb: limbF, radius: 0.055 * S, mass: 0.9 });
    mk(`foreArm${side}`, `upperArm${side}`, [x, backY - 0.30 * S, 0.28 * S * L], { aim: `hand${side}`, limb: limbF, radius: 0.042 * S, mass: 0.6 });
    mk(`hand${side}`, `foreArm${side}`, [x, 0.055 * S, 0.30 * S * L], { tip: [x, 0.02 * S, 0.40 * S * L], limb: limbF, radius: 0.045 * S, mass: 0.3 });
    // back legs
    mk(`thigh${side}`, 'pelvis', [x, backY - 0.04 * S, -0.30 * S * L], { aim: `shin${side}`, limb: limbB, radius: 0.065 * S, mass: 1.1 });
    mk(`shin${side}`, `thigh${side}`, [x, backY - 0.28 * S, -0.38 * S * L], { aim: `foot${side}`, limb: limbB, radius: 0.045 * S, mass: 0.7 });
    mk(`foot${side}`, `shin${side}`, [x, 0.055 * S, -0.28 * S * L], { tip: [x, 0.02 * S, -0.18 * S * L], limb: limbB, radius: 0.045 * S, mass: 0.3 });
  }

  const spec = compileSkeleton(j, { height: backY + 0.28 * S, kind: 'quadruped' });
  spec.metrics = { S, backY };
  return spec;
}

// ------------------------------------------------------------------- roach

export function roachSkeleton(p = {}) {
  const S = p.scale ?? 1;
  const bodyY = 0.16 * S;
  const j = [];
  const mk = (name, parent, pos, extra = {}) => { j.push({ name, parent, pos, ...extra }); };
  mk('pelvis', null, [0, bodyY, -0.16 * S], { aim: 'spine1', limb: 'torso', radius: 0.09 * S, mass: 1.4 });
  mk('spine1', 'pelvis', [0, bodyY, 0.02 * S], { aim: 'head', limb: 'torso', radius: 0.10 * S, mass: 1.2 });
  mk('head', 'spine1', [0, bodyY, 0.20 * S], { tip: [0, bodyY - 0.02 * S, 0.32 * S], limb: 'head', radius: 0.07 * S, mass: 0.6 });
  mk('antennaR', 'head', [0.04 * S, bodyY + 0.03 * S, 0.28 * S], { tip: [0.20 * S, bodyY + 0.18 * S, 0.46 * S], limb: 'head', radius: 0.012 * S, mass: 0.05 });
  mk('antennaL', 'head', [-0.04 * S, bodyY + 0.03 * S, 0.28 * S], { tip: [-0.20 * S, bodyY + 0.18 * S, 0.46 * S], limb: 'head', radius: 0.012 * S, mass: 0.05 });
  for (const s of [1, -1]) {
    const side = s > 0 ? 'R' : 'L';
    const limb = s > 0 ? 'rightLeg' : 'leftLeg';
    for (let k = 0; k < 3; k++) {
      const z = (0.13 - k * 0.13) * S;
      mk(`leg${side}${k}`, k === 2 ? 'pelvis' : 'spine1', [s * 0.08 * S, bodyY - 0.02 * S, z],
        { tip: [s * 0.26 * S, 0.005 * S, z - 0.05 * S], limb, radius: 0.016 * S, mass: 0.1 });
    }
  }
  const spec = compileSkeleton(j, { height: 0.3 * S, kind: 'insect' });
  spec.metrics = { S, bodyY };
  return spec;
}

// ------------------------------------------------------------------- robot

export function eyebotSkeleton(p = {}) {
  const S = p.scale ?? 1;
  // Authored around the origin: the hover height lives on the entity root, so
  // the body must not carry it a second time.
  const y = 0;
  const j = [];
  const mk = (name, parent, pos, extra = {}) => { j.push({ name, parent, pos, ...extra }); };
  mk('pelvis', null, [0, y, 0], { tip: [0, y + 0.30 * S, 0], limb: 'torso', radius: 0.26 * S, mass: 4 });
  mk('head', 'pelvis', [0, y + 0.06 * S, 0.16 * S], { tip: [0, y + 0.06 * S, 0.40 * S], limb: 'head', radius: 0.10 * S, mass: 0.8 });
  mk('thruster', 'pelvis', [0, y - 0.24 * S, 0], { tip: [0, y - 0.48 * S, 0], limb: 'torso', radius: 0.10 * S, mass: 0.5 });
  const arms = [
    { n: 'armA', a: 0.35, l: 'rightArm' },
    { n: 'armB', a: 2.44, l: 'leftArm' },
    { n: 'armC', a: 4.36, l: 'torso' },
  ];
  for (const a of arms) {
    const cx = Math.sin(a.a) * 0.24 * S;
    const cz = Math.cos(a.a) * 0.24 * S;
    mk(a.n, 'pelvis', [cx, y - 0.04 * S, cz],
      { aim: `${a.n}Tip`, limb: a.l, radius: 0.045 * S, mass: 0.4 });
    mk(`${a.n}Tip`, a.n, [cx * 2.4, y - 0.30 * S, cz * 2.4],
      { tip: [cx * 3.1, y - 0.46 * S, cz * 3.1], limb: a.l, radius: 0.04 * S, mass: 0.25 });
  }
  const spec = compileSkeleton(j, { height: 0.62 * S, kind: 'hover' });
  spec.metrics = { S, hoverY: y };
  return spec;
}

// ------------------------------------------------------------------ turret

export function turretSkeleton(p = {}) {
  const S = p.scale ?? 1;
  const j = [];
  const mk = (name, parent, pos, extra = {}) => { j.push({ name, parent, pos, ...extra }); };
  mk('pelvis', null, [0, 0.02 * S, 0], { aim: 'spine1', limb: 'torso', radius: 0.30 * S, mass: 8, pin: true });
  mk('spine1', 'pelvis', [0, 0.42 * S, 0], { aim: 'head', limb: 'torso', radius: 0.16 * S, mass: 3 });
  mk('head', 'spine1', [0, 0.74 * S, 0], { tip: [0, 0.74 * S, 0.34 * S], limb: 'head', radius: 0.16 * S, mass: 2 });
  mk('barrelR', 'head', [0.10 * S, 0.74 * S, 0.18 * S], { tip: [0.10 * S, 0.74 * S, 0.62 * S], limb: 'rightArm', radius: 0.045 * S, mass: 0.5 });
  mk('barrelL', 'head', [-0.10 * S, 0.74 * S, 0.18 * S], { tip: [-0.10 * S, 0.74 * S, 0.62 * S], limb: 'leftArm', radius: 0.045 * S, mass: 0.5 });
  const spec = compileSkeleton(j, { height: 1.0 * S, kind: 'turret' });
  spec.metrics = { S };
  return spec;
}

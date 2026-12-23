import * as THREE from 'three';
import { mulberry32, hashSeed } from '../../core/Noise.js';
import { materials } from './Materials.js';
import {
  humanoidSkeleton, dogSkeleton, roachSkeleton, eyebotSkeleton, turretSkeleton,
  instantiateBones,
} from './Skeletons.js';
import { buildEyebot, buildTurret } from './Bodies.js';
import { sculptHumanoid, sculptDog, sculptRoach } from '../sculpt/Anatomy.js';
import { sculpt } from '../sculpt/Clay.js';
import { SculptPool } from '../sculpt/SculptPool.js';
import { characterMaterial } from '../sculpt/CharacterMaterial.js';

/**
 * Builds and caches one skinned geometry per archetype *variant*, then stamps
 * out instances that share it. Twelve raiders on screen means one geometry
 * upload, twelve skeletons, and two draw calls each — the skeleton is the only
 * per-instance cost, and it is small.
 *
 * Hitboxes are real meshes registered with `ctx.collision.raycastGroup` so
 * COMBAT and V.A.T.S. hit the same volumes the player sees. They are kept
 * `object.visible === true` (CollisionWorld skips invisible hits) but their
 * shared material has `visible = false`, so they cost zero draw calls until
 * `__entityDebug__.showHitboxes(true)` flips it.
 */

/** limb -> damage multiplier. VATS reads these; keep the names exact. */
export const LIMB_MULTIPLIER = {
  head: 3.0,
  torso: 1.0,
  leftArm: 0.65,
  rightArm: 0.65,
  leftLeg: 0.7,
  rightLeg: 0.7,
};

export const LIMB_ORDER = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];

const SKELETON_BUILDERS = {
  humanoid: humanoidSkeleton,
  dog: dogSkeleton,
  roach: roachSkeleton,
  eyebot: eyebotSkeleton,
  turret: turretSkeleton,
};

/** Hard-surface machines are still turned on the lathe… */
const BODY_BUILDERS = {
  eyebot: buildEyebot,
  turret: buildTurret,
};
/** …everything with a pulse is sculpted. */
const SCULPTORS = {
  humanoid: (spec, style, rng, def) => sculptHumanoid(spec, style, rng,
    def.id === 'ghoul' && !style.posture ? 'ghoul' : def.id === 'ghoul' ? 'ghoul' : def.id === 'brute' ? 'brute' : 'human'),
  dog: sculptDog,
  roach: sculptRoach,
};
/** Voxel scale per level of detail, and the distance the coarse one takes over. */
const LOD_SCALES = [1, 2.6];

/** Hitbox volumes in bone-local space, per skeleton kind. */
function hitboxLayout(kind, spec) {
  const m = spec.metrics ?? {};
  const S = m.S ?? 1;
  const out = [];
  const push = (limb, bone, cy, sx, sy, sz, cz = 0) => {
    if (!spec.get(bone)) return;
    out.push({ limb, bone, offset: [0, cy, cz], size: [sx, sy, sz], multiplier: LIMB_MULTIPLIER[limb] });
  };

  if (kind === 'humanoid') {
    const hs = S;
    push('head', 'head', 0.105 * hs, 0.25 * hs, 0.30 * hs, 0.27 * hs);
    push('torso', 'spine2', 0.055 * hs, 0.46 * hs, 0.62 * hs, 0.34 * hs);
    for (const [limb, bone] of [['leftArm', 'upperArmL'], ['rightArm', 'upperArmR']]) {
      const b = spec.get(bone);
      push(limb, bone, b.length * 0.62, 0.20 * hs, b.length * 1.85, 0.20 * hs);
    }
    for (const [limb, bone] of [['leftLeg', 'thighL'], ['rightLeg', 'thighR']]) {
      const b = spec.get(bone);
      push(limb, bone, b.length * 0.82, 0.24 * hs, b.length * 1.95, 0.24 * hs);
    }
  } else if (kind === 'dog') {
    push('head', 'head', 0.10 * S, 0.20 * S, 0.30 * S, 0.20 * S);
    push('torso', 'spine1', 0.10 * S, 0.32 * S, 0.52 * S, 0.30 * S);
    push('leftArm', 'upperArmL', 0.14 * S, 0.14 * S, 0.42 * S, 0.14 * S);
    push('rightArm', 'upperArmR', 0.14 * S, 0.14 * S, 0.42 * S, 0.14 * S);
    push('leftLeg', 'thighL', 0.14 * S, 0.16 * S, 0.46 * S, 0.16 * S);
    push('rightLeg', 'thighR', 0.14 * S, 0.16 * S, 0.46 * S, 0.16 * S);
  } else if (kind === 'roach') {
    push('head', 'head', 0.05 * S, 0.14 * S, 0.16 * S, 0.14 * S);
    push('torso', 'pelvis', 0.10 * S, 0.26 * S, 0.34 * S, 0.20 * S);
    push('leftArm', 'legL0', 0.06 * S, 0.10 * S, 0.14 * S, 0.10 * S);
    push('rightArm', 'legR0', 0.06 * S, 0.10 * S, 0.14 * S, 0.10 * S);
    push('leftLeg', 'legL2', 0.06 * S, 0.10 * S, 0.14 * S, 0.10 * S);
    push('rightLeg', 'legR2', 0.06 * S, 0.10 * S, 0.14 * S, 0.10 * S);
  } else if (kind === 'eyebot') {
    push('head', 'head', 0.20 * S, 0.18 * S, 0.18 * S, 0.16 * S);
    push('torso', 'pelvis', 0, 0.52 * S, 0.52 * S, 0.52 * S);
    push('leftArm', 'armBTip', 0.12 * S, 0.14 * S, 0.30 * S, 0.14 * S);
    push('rightArm', 'armATip', 0.12 * S, 0.14 * S, 0.30 * S, 0.14 * S);
    push('leftLeg', 'thruster', 0.14 * S, 0.24 * S, 0.24 * S, 0.24 * S);
    push('rightLeg', 'armCTip', 0.12 * S, 0.14 * S, 0.30 * S, 0.14 * S);
  } else if (kind === 'turret') {
    push('head', 'head', 0, 0.38 * S, 0.28 * S, 0.34 * S, 0.02 * S);
    push('torso', 'spine1', 0.16 * S, 0.34 * S, 0.36 * S, 0.34 * S);
    push('leftArm', 'barrelL', 0.24 * S, 0.12 * S, 0.46 * S, 0.12 * S);
    push('rightArm', 'barrelR', 0.24 * S, 0.12 * S, 0.46 * S, 0.12 * S);
    push('leftLeg', 'pelvis', 0.16 * S, 0.60 * S, 0.34 * S, 0.60 * S);
    push('rightLeg', 'pelvis', 0.16 * S, 0.60 * S, 0.34 * S, 0.60 * S);
  }
  return out;
}

export class RigFactory {
  constructor() {
    this.mats = materials();
    this.material = characterMaterial(null);
    this.pool = null;
    this.specs = new Map();
    this.geoms = new Map();
    this.hitGeo = new THREE.BoxGeometry(1, 1, 1);
    this.stats = { geometries: 0, triangles: 0 };
  }

  /** WORLD owns the forged surfaces and lands after sculpting has started. */
  setSurfaces(arch) {
    if (!arch) return;
    this.material.dispose();
    this.material = characterMaterial(arch);
  }

  key(def, vi) {
    return `${def.id}#${vi}`;
  }

  /**
   * A variant index is either a number into `def.variants` (the wardrobe sets
   * the spawn director rolls between) or a **string** key into `def.looks` —
   * a named one-off wardrobe for a scripted character. Both are cached by the
   * same `defId#key`, so a named speaker costs exactly one extra geometry and
   * nothing per frame.
   */
  variantOf(def, vi) {
    if (typeof vi === 'string') return def.looks?.[vi] ?? {};
    return def.variants?.[vi] ?? {};
  }

  hasLook(def, name) {
    return !!(def && def.looks && def.looks[name]);
  }

  spec(def, vi) {
    const k = this.key(def, vi);
    let s = this.specs.get(k);
    if (s) return s;
    const kind = def.rig.kind;
    const variant = this.variantOf(def, vi);
    const params = { ...(def.rig.params ?? {}), ...(variant.rigParams ?? {}) };
    s = SKELETON_BUILDERS[kind](params);
    s.kindId = kind;
    s.hitboxes = hitboxLayout(kind, s);
    // a named look may override the archetype's constant lean (a lucid ghoul
    // must not walk like a feral one); the animator prefers this when present
    if (variant.posture) s.posture = variant.posture;
    this.specs.set(k, s);
    return s;
  }

  _rng(k) { return mulberry32(hashSeed(k) ^ 0x9e3779b9); }

  _pack(l, spec) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(l.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(l.nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(l.col, 3));
    g.setAttribute('aSur', new THREE.BufferAttribute(l.sur, 2));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(l.si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(l.sw, 4));
    g.setIndex(new THREE.BufferAttribute(l.idx, 1));
    const h = spec.height;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, h * 0.5, 0), Math.max(1.1, h * 0.95));
    return g;
  }

  _store(k, spec, lods) {
    const g = this._pack(lods[0], spec);
    g.userData.far = lods[1] ? this._pack(lods[1], spec) : g;
    g.userData.triangles = lods[0].idx.length / 3;
    this.stats.geometries++; this.stats.triangles += g.userData.triangles;
    this.geoms.set(k, g);
    return g;
  }

  /** Mesh a batch of rigs across the worker pool. Resolves when all are cached. */
  async prebake(list) {
    this.pool ??= new SculptPool();
    await Promise.all(list.map(async ([def, vi]) => {
      const k = this.key(def, vi), kind = def.rig.kind;
      if (this.geoms.has(k)) return;
      if (!SCULPTORS[kind]) { this.geometry(def, vi); return; }
      const spec = this.spec(def, vi);
      const layers = SCULPTORS[kind](spec, this.variantOf(def, vi), this._rng(k), def).data();
      const lods = await this.pool.run(layers, LOD_SCALES);
      this._store(k, spec, lods);
    }));
    this.pool.close(); this.pool = null;
  }

  geometry(def, vi) {
    const k = this.key(def, vi);
    let g = this.geoms.get(k);
    if (g) return g;
    const spec = this.spec(def, vi), kind = def.rig.kind, variant = this.variantOf(def, vi);
    if (SCULPTORS[kind]) {
      const layers = SCULPTORS[kind](spec, variant, this._rng(k), def).data();
      return this._store(k, spec, LOD_SCALES.map((s) => sculpt(layers, s)));
    }
    const builder = BODY_BUILDERS[kind](spec, variant, this._rng(k));
    const h = spec.height;
    g = builder.finish({
      skinned: true,
      boundingRadius: Math.max(1.1, h * 0.95),
      boundingCenter: new THREE.Vector3(0, h * 0.5, 0),
    });
    g.userData.far = g;
    g.userData.triangles = builder.triangles;
    this.stats.geometries++;
    this.stats.triangles += builder.triangles;
    this.geoms.set(k, g);
    return g;
  }

  /** One live character: root group, skinned mesh, bones, hitbox meshes. */
  create(def, vi, collision) {
    const spec = this.spec(def, vi);
    const geom = this.geometry(def, vi);
    const bones = instantiateBones(spec);

    const mesh = new THREE.SkinnedMesh(geom, this.material);
    mesh.userData.near = geom;
    mesh.userData.far = geom.userData.far ?? geom;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = true;
    mesh.add(bones[0]);
    mesh.updateMatrixWorld(true);
    const skeleton = new THREE.Skeleton(bones);
    mesh.bind(skeleton);

    const root = new THREE.Group();
    root.name = `entity:${def.id}`;
    root.add(mesh);

    const boneByName = new Map();
    for (let i = 0; i < bones.length; i++) boneByName.set(spec.bones[i].name, bones[i]);

    const hitboxes = [];
    for (const h of spec.hitboxes) {
      const hm = new THREE.Mesh(this.hitGeo, this.mats.hitbox);
      hm.scale.set(h.size[0], h.size[1], h.size[2]);
      hm.frustumCulled = false;
      hm.matrixAutoUpdate = true;
      hm.renderOrder = 999;
      hm.userData.isHitbox = true;
      hm.userData.limb = h.limb;
      hm.userData.multiplier = h.multiplier;
      hm.name = `hitbox:${def.id}:${h.limb}`;
      collision.raycastGroup.add(hm);
      hitboxes.push({
        limb: h.limb,
        mesh: hm,
        multiplier: h.multiplier,
        bone: boneByName.get(h.bone),
        offset: new THREE.Vector3(h.offset[0], h.offset[1], h.offset[2]),
      });
    }

    return { root, mesh, bones, skeleton, spec, boneByName, hitboxes };
  }

  dispose() {
    for (const g of this.geoms.values()) { g.userData.far?.dispose(); g.dispose(); }
    this.material.dispose();
    this.pool?.close();
    this.geoms.clear();
    this.specs.clear();
    this.hitGeo.dispose();
  }
}

import * as THREE from 'three';
import { LIMB_FRACTION } from './Archetypes.js';
import { LIMB_ORDER } from './rigs/RigFactory.js';

/**
 * One living (or recently living) thing.
 *
 * This is the object the rest of the game sees through the `entities` service,
 * so its public shape is fixed by CONTRACTS: `id`, `defId`, `faction`,
 * `isHostile`, `isAlive`, `root`, `health`, `maxHealth`, `hitboxes`,
 * `headPosition(out)` and `state`. Everything else is internal.
 */

const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

let _nextId = 1;

export class Entity {
  constructor(def, variantIndex, rig, mgr) {
    this.id = `${def.id}_${_nextId++}`;
    this.defId = def.id;
    this.def = def;
    this.variant = variantIndex;
    this.faction = def.faction;
    this.isHostile = !!def.hostile;
    this.isAlive = true;
    this.mgr = mgr;

    this.rig = rig;
    this.root = rig.root;
    this.mesh = rig.mesh;
    this.hitboxes = rig.hitboxes;

    this.maxHealth = def.health;
    this.health = def.health;

    this.limbHealth = {};
    this.limbMax = {};
    this.limbCondition = {};
    this.limbSevered = {};
    for (const l of LIMB_ORDER) {
      const m = Math.max(6, def.health * (LIMB_FRACTION[l] ?? 0.3));
      this.limbMax[l] = m;
      this.limbHealth[l] = m;
      this.limbCondition[l] = 1;
      this.limbSevered[l] = false;
    }

    // --- movement / AI blackboard (preallocated: update() never allocates) ---
    this.yaw = 0;
    this.yawRate = 0;
    this.speed = 0;
    this.moveSign = 1;
    this.desiredSpeed = 0;
    this.arriveRadius = 1;
    this.moveTarget = null;
    this.faceTarget = null;
    this.lookTarget = null;
    this.aimPoint = new THREE.Vector3();
    this.aiming = false;
    this.crouching = false;
    this.dormant = !!def.ai?.dormant;
    this.hurry = false;
    this.state = 'idle';
    this.turretYaw = 0;
    this.turretPitch = 0;

    // --- scripted-NPC fields (see EntityManager.spawnNpc) --------------------
    /** Rooted in place: no patrol, no wander, no flee, no combat. */
    this.stationary = false;
    /** Turn head/torso toward the player when they come within `lookRange`. */
    this.lookAtPlayer = false;
    this.lookRange = 12;
    this.turnRange = 4.6;
    /** Authored heading to return to when nobody is talking to them. */
    this.homeYaw = null;
    this.homeFacing = new THREE.Vector3();
    /** Never removed by the debug hooks' bulk kill/clear. */
    this.essential = false;
    /** Display name, when a scripted NPC is more than its archetype. */
    this.displayName = null;

    this.idleLook = new THREE.Vector3();
    this.searchPoint = new THREE.Vector3();
    this.fleePoint = new THREE.Vector3();
    this.strafePoint = new THREE.Vector3();
    this.coverPoint = new THREE.Vector3();
    this.backoff = new THREE.Vector3();
    this.packPoint = new THREE.Vector3();

    this.distance = 0;
    this.lod = 0;
    this.corpse = false;
    this.corpseAge = 0;
    this.spawnRecord = null;
    this.severedBones = [];
    this._animAcc = 0;
    this._settled = false;
    this._lastDamageAt = -99;

    this.animator = null;
    this.brain = null;
    this.locomotion = null;
    this.ragdollBody = null;

    const headBone = rig.boneByName.get('head') ?? rig.boneByName.get('spine3') ?? rig.bones[0];
    this._headBone = headBone;
    this._eyeOffset = (def.rig.kind === 'humanoid') ? 0.10 * (rig.spec.metrics?.S ?? 1) : 0.05;
  }

  /** Eye-level world position — perception, LOS and V.A.T.S. all use this. */
  headPosition(out = new THREE.Vector3()) {
    if (this._headBone) {
      out.setFromMatrixPosition(this._headBone.matrixWorld);
      out.y += this._eyeOffset;
      return out;
    }
    return out.copy(this.root.position).addScaledVector(_v.set(0, 1, 0), 1.6);
  }

  /** Muzzle / attack origin. Falls back to the head if the bone is missing. */
  muzzlePosition(out = new THREE.Vector3()) {
    const name = this.def.combat?.muzzle;
    const bone = name ? this.rig.boneByName.get(name) : null;
    if (bone) {
      _m.copy(bone.matrixWorld);
      out.setFromMatrixPosition(_m);
      // push out along the bone so shots do not start inside the shooter
      _v.set(_m.elements[4], _m.elements[5], _m.elements[6]).normalize();
      out.addScaledVector(_v, 0.2);
      return out;
    }
    return this.headPosition(out);
  }

  hitboxFor(limb) {
    for (let i = 0; i < this.hitboxes.length; i++) if (this.hitboxes[i].limb === limb) return this.hitboxes[i];
    return null;
  }

  /** Hitboxes live under `collision.raycastGroup`, so they carry world transforms. */
  syncHitboxes() {
    for (let i = 0; i < this.hitboxes.length; i++) {
      const h = this.hitboxes[i];
      const bone = h.bone;
      if (!bone) continue;
      if (this.limbSevered[h.limb]) {
        if (h.mesh.visible) h.mesh.visible = false;
        continue;
      }
      if (!h.mesh.visible) h.mesh.visible = true;
      _v.copy(h.offset).applyMatrix4(bone.matrixWorld);
      h.mesh.position.copy(_v);
      _q.setFromRotationMatrix(bone.matrixWorld);
      h.mesh.quaternion.copy(_q);
    }
  }

  setHitboxesActive(on) {
    for (let i = 0; i < this.hitboxes.length; i++) {
      this.hitboxes[i].mesh.visible = on && !this.limbSevered[this.hitboxes[i].limb];
    }
  }

  setVisible(v) {
    if (this.root.visible !== v) this.root.visible = v;
  }

  get isDead() { return !this.isAlive; }

  /** COMBAT reads this for the sneak-attack multiplier. False = unaware. */
  get isAlert() {
    const b = this.brain;
    if (!b || !this.isAlive) return false;
    if (b.state === 'combat' || b.state === 'search' || b.state === 'investigate') return true;
    return b.perception.level !== 'hidden';
  }

  /** Detection readout for HUD/VATS, without reaching into the brain. */
  get detection() {
    return this.brain ? this.brain.perception.level : 'hidden';
  }
}

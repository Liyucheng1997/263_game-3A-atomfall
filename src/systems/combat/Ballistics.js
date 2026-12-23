import * as THREE from 'three';
import { clamp, lerp } from '../../core/Noise.js';

/**
 * Spread, hitscan and hit attribution.
 *
 * The spread cone is the single number that carries stance, movement, skill,
 * weapon condition, crippled arms and accumulated muzzle climb. Everything that
 * should make you less accurate multiplies into it, which means the player can
 * *feel* every one of those states without a UI element telling them.
 *
 * `computeHit` resolves world geometry and entity limb hitboxes in the same
 * pass and returns whichever is nearer, so a raider standing in a doorway is
 * hit, not the doorframe behind them.
 */

const ROBOT_HINTS = /robot|handy|sentry|protect|turret|eyebot|servo/i;

const NOT_HITBOX = (h) => !h.object.userData.isHitbox;

export class Ballistics {
  constructor(ctx) {
    this.ctx = ctx;
    this._ray = new THREE.Raycaster();
    this._ray.firstHitOnly = true;
    this._dir = new THREE.Vector3();
    this._tan = new THREE.Vector3();
    this._bit = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._hbMeshes = [];
    this._hbOwner = new Map();
    this._hits = [];
    this._result = {
      point: new THREE.Vector3(), normal: new THREE.Vector3(),
      distance: 0, entity: null, limb: null, multiplier: 1,
      surface: 'concrete', object: null, isEntity: false,
    };
  }

  // ------------------------------------------------------------ the cone

  /**
   * @param {import('./WeaponInstance.js').WeaponInstance} weapon
   * @param {{aiming?:boolean, climb?:number, chargeMul?:number}} state
   * @returns {number} half-angle of the spread cone, radians
   */
  currentSpread(weapon, state = {}) {
    if (!weapon) return 0.05;
    const st = this.ctx.state;
    const player = this.ctx.get('player');
    const s = weapon.stats;
    let spread = s.spread;

    // --- skill: a novice's cone is over half again as wide as an expert's
    const skillKey = weapon.def.skill === 'energyWeapons' ? 'energyWeapons' : 'smallGuns';
    const skill = st.player.skills[skillKey] ?? 25;
    spread *= lerp(1.25, 0.60, clamp(skill / 100, 0, 1));

    // --- SPECIAL: perception and agility steady the hold
    spread *= clamp(st.derived().steadiness, 0.35, 1.4);

    // --- condition
    spread *= weapon.conditionSpreadMul;

    // --- stance
    if (player) {
      const speed = player.speed ?? 0;
      if (player.isCrouching) spread *= 0.68 * (s.crouchSpread ?? 1);
      if (!player.isGrounded) spread *= 2.4;
      if (player.isSprinting) spread *= 2.6;
      else spread *= 1 + clamp(speed / 5.2, 0, 1.35) * 0.65;
    }

    // --- aiming
    if (state.aiming) spread *= s.adsSpread ?? 0.3;

    // --- crippled arms: the single most legible injury in a shooter
    const arms = Math.min(st.player.limbs.leftArm ?? 1, st.player.limbs.rightArm ?? 1);
    spread *= lerp(2.4, 1.0, clamp(arms, 0, 1));

    // --- accumulated muzzle climb from sustained fire
    spread += (state.climb ?? 0) * 0.16;

    // --- a charged plasma bolt is tighter than a tapped one
    if (state.chargeMul) spread *= state.chargeMul;

    return clamp(spread, 0.00025, 0.55);
  }

  /**
   * Sample a direction inside the cone. Uses sqrt-distributed radius so hits
   * cluster toward the centre the way a real group does, rather than a uniform
   * disc that reads as random.
   */
  jitter(dir, spread, out, rng = Math.random) {
    out.copy(dir).normalize();
    if (spread <= 1e-6) return out;
    // build a basis around dir
    this._tan.set(0, 1, 0);
    if (Math.abs(out.y) > 0.94) this._tan.set(1, 0, 0);
    this._bit.crossVectors(out, this._tan).normalize();
    this._tan.crossVectors(this._bit, out).normalize();
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * spread;
    out.addScaledVector(this._tan, Math.sin(a) * r);
    out.addScaledVector(this._bit, Math.cos(a) * r);
    return out.normalize();
  }

  // ------------------------------------------------------------- hitscan

  _gatherHitboxes() {
    const entities = this.ctx.get('entities');
    this._hbMeshes.length = 0;
    this._hbOwner.clear();
    if (!entities?.all) return;
    const all = entities.all();
    for (let i = 0; i < all.length; i++) {
      const e = all[i];
      if (!e || e.isAlive === false || !e.hitboxes) continue;
      for (let h = 0; h < e.hitboxes.length; h++) {
        const hb = e.hitboxes[h];
        if (!hb?.mesh) continue;
        this._hbMeshes.push(hb.mesh);
        this._hbOwner.set(hb.mesh, { entity: e, limb: hb.limb, multiplier: hb.multiplier ?? 1 });
      }
    }
  }

  /**
   * @param {THREE.Vector3} origin
   * @param {THREE.Vector3} dir already jittered and normalised
   * @param {number} spread only used for reporting
   * @param {number} far
   * @returns {object|null} shared result object — copy anything you keep
   */
  computeHit(origin, dir, spread = 0, far = 300) {
    const res = this._result;
    res.entity = null; res.limb = null; res.multiplier = 1;
    res.isEntity = false; res.object = null; res.surface = 'concrete';
    res.distance = Infinity;

    // Limb hitboxes are registered with the collision world too. Without this
    // filter the *world* ray strikes them first, reports "concrete" at exactly
    // the distance the limb pass is about to find, and every aimed shot at an
    // enemy is discarded as a wall hit.
    const worldHit = this.ctx.collision.raycast(origin, dir, far, NOT_HITBOX);
    if (worldHit) {
      res.distance = worldHit.distance;
      res.point.copy(worldHit.point);
      res.normal.copy(worldHit.face?.normal ?? UP);
      if (worldHit.object?.matrixWorld) {
        // face normals are object-local; rotate into world
        NORMAL_MAT.getNormalMatrix(worldHit.object.matrixWorld);
        res.normal.applyMatrix3(NORMAL_MAT).normalize();
      }
      res.object = worldHit.object;
      res.surface = this.classifySurface(worldHit.object, res.point, res.normal);
    }

    this._gatherHitboxes();
    if (this._hbMeshes.length) {
      this._ray.set(origin, dir);
      this._ray.far = Math.min(far, res.distance === Infinity ? far : res.distance);
      this._hits.length = 0;
      this._ray.intersectObjects(this._hbMeshes, false, this._hits);
      for (let i = 0; i < this._hits.length; i++) {
        const h = this._hits[i];
        if (!h.object.visible) continue;
        if (h.distance >= res.distance) break;
        const owner = this._hbOwner.get(h.object);
        if (!owner) continue;
        res.distance = h.distance;
        res.point.copy(h.point);
        res.normal.copy(h.face?.normal ?? UP);
        NORMAL_MAT.getNormalMatrix(h.object.matrixWorld);
        res.normal.applyMatrix3(NORMAL_MAT).normalize();
        res.object = h.object;
        res.entity = owner.entity;
        res.limb = owner.limb;
        res.multiplier = owner.multiplier;
        res.isEntity = true;
        res.surface = ROBOT_HINTS.test(owner.entity.defId ?? '') ? 'metal' : 'flesh';
        break;
      }
    }

    if (res.distance === Infinity) return null;
    res.spread = spread;
    return res;
  }

  /**
   * What did we just hit? Checked in order of confidence: an explicit tag from
   * whoever built the geometry, then the material's identity, then the terrain
   * surface under the impact.
   */
  classifySurface(object, point, normal) {
    if (!object) return 'concrete';
    const ud = object.userData;
    if (ud) {
      if (ud.surface) return ud.surface;
      if (ud.material) return ud.material;
      if (ud.combatSurface) return ud.combatSurface;
    }

    const mat = Array.isArray(object.material) ? object.material[0] : object.material;
    const name = (mat?.name ?? object.name ?? '').toLowerCase();
    if (name.includes('glass')) return 'glass';
    if (name.includes('wood') || name.includes('plank') || name.includes('timber')) return 'wood';
    if (name.includes('water')) return 'water';
    if (name.includes('flesh') || name.includes('skin') || name.includes('body')) return 'flesh';
    if (name.includes('metal') || name.includes('steel') || name.includes('iron')
        || name.includes('rust') || name.includes('chrome')) return 'metal';
    if (name.includes('concrete') || name.includes('asphalt') || name.includes('road')) return 'concrete';
    if (name.includes('dirt') || name.includes('sand') || name.includes('ground') || name.includes('terrain')) {
      return this.ctx.get('world')?.surfaceAt?.(point.x, point.z) ?? 'dirt';
    }
    if (mat?.metalness !== undefined && mat.metalness > 0.6) return 'metal';

    // Flat-ish and sitting on the heightfield: it's the ground.
    if (normal.y > 0.72) {
      const ground = this.ctx.collision.heightAt(point.x, point.z);
      if (Math.abs(point.y - ground) < 0.35) {
        return this.ctx.get('world')?.surfaceAt?.(point.x, point.z) ?? 'dirt';
      }
    }
    return 'concrete';
  }

  /**
   * Pick the aim point on an entity's limb, for VATS shots and for AI. Falls
   * back through hitbox -> head helper -> root position.
   */
  aimPointFor(entity, limb, out) {
    if (!entity) return null;
    if (limb && entity.hitboxes) {
      const hb = entity.hitboxes.find((h) => h.limb === limb);
      if (hb?.mesh) {
        hb.mesh.getWorldPosition(out);
        return out;
      }
    }
    if (limb === 'head' && entity.headPosition) return entity.headPosition(out);
    if (entity.root) {
      entity.root.getWorldPosition(out);
      out.y += 1.0;
      return out;
    }
    return null;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const NORMAL_MAT = new THREE.Matrix3();

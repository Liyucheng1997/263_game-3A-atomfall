import * as THREE from 'three';
import { clamp, mulberry32, hashSeed } from '../core/Noise.js';
import { DEFS, DEF_IDS } from './Archetypes.js';
import { materials, PAL } from './rigs/Materials.js';
import { RigFactory, LIMB_ORDER, LIMB_MULTIPLIER } from './rigs/RigFactory.js';
import { Animator } from './anim/Animator.js';
import { Ragdoll } from './ragdoll/Ragdoll.js';
import { GoreSystem } from './ragdoll/Gore.js';
import { NavGrid } from './ai/NavGrid.js';
import { Brain } from './ai/Brain.js';
import { Locomotion } from './ai/Locomotion.js';
import { losFilter, DANGER, CAUTION, HIDDEN } from './ai/Perception.js';
import { Entity } from './Entity.js';
import { SpawnDirector } from './spawn/SpawnDirector.js';

/**
 * ENTITIES — every living and unliving thing in the wasteland.
 *
 * Provides the `entities` service. Owns character generation (procedural
 * skinned rigs), animation, AI, combat response, ragdoll death and gore.
 *
 * Frame shape:
 *   update()      perception + decisions + steering + ragdoll physics
 *   lateUpdate()  pose, IK, hitbox sync — after everything has moved
 *
 * Nothing here allocates per frame; every vector the loops touch is a field.
 */

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _origin = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _imp = new THREE.Vector3();
const _cov = new THREE.Vector3();
const _covBest = new THREE.Vector3();
const _nrm = new THREE.Vector3();

/** Where a limb comes off. Arms detach at the elbow, legs below the knee. */
const SEVER_BONE = {
  head: 'head',
  leftArm: 'foreArmL',
  rightArm: 'foreArmR',
  leftLeg: 'shinL',
  rightLeg: 'shinR',
};

/** Player hit volumes for NPC fire, relative to the feet. */
const PLAYER_SPHERES = [
  { y: 1.66, r: 0.17, limb: 'head' },
  { y: 1.30, r: 0.29, limb: 'torso' },
  { y: 1.00, r: 0.27, limb: 'torso' },
  { y: 1.32, r: 0.15, limb: 'rightArm' },
  { y: 0.62, r: 0.21, limb: 'leftLeg' },
  { y: 0.34, r: 0.18, limb: 'rightLeg' },
];

export class EntityManager {
  constructor() {
    this.name = 'entities';
    this.label = 'THAWING INHABITANTS';
    this.order = 30;

    this.entities = [];
    this.corpses = [];
    this.byIdMap = new Map();
    this.maxCorpses = 12;
    this.detectionEnabled = true;
    this.stealthMul = 1;
    this.time = 0;
    this.playerThreatening = 0;
    this.difficultySpread = 1;

    this.player = {
      position: new THREE.Vector3(),
      eye: new THREE.Vector3(0, 1.7, 0),
      velocity: new THREE.Vector3(),
      crouching: false,
      sprinting: false,
      moving: false,
      dead: false,
      height: 1.82,
    };

    this._avoid = [];
    this._stealthLevel = HIDDEN;
    this._rng = mulberry32(hashSeed('atomfall:entities'));
    this._unsub = [];
    this._packCounters = new Map();

    // Start sculpting the cast the moment the module exists. It runs on a
    // worker pool, so it overlaps the whole of world generation.
    this.factory = new RigFactory();
    const batch = [];
    for (const id of DEF_IDS) {
      const def = DEFS[id];
      for (let v = 0; v < (def.variants?.length ?? 1); v++) batch.push([def, v]);
      // Named one-off wardrobes: DIALOGUE spawns these during its own init.
      for (const look of Object.keys(def.looks ?? {})) batch.push([def, look]);
    }
    const t0 = performance.now();
    this._warm = this.factory.prebake(batch).then(() => { this._sculptMs = Math.round(performance.now() - t0); });
  }

  // ------------------------------------------------------------------ boot

  async init(ctx) {
    this.ctx = ctx;
    this.mats = materials();
    this.factory.setSurfaces(ctx.get('world')?.surfaces?.arch);

    const world = ctx.get('world');
    this.env = {
      heightAt: (x, z) => (world?.heightAt ? world.heightAt(x, z) : ctx.collision.heightAt(x, z)),
      normalAt: (x, z, out) => {
        if (world?.normalAt) {
          const n = world.normalAt(x, z, out);
          if (n && n !== out) out.copy(n);
        } else {
          ctx.collision.normalAt(x, z, out);
        }
        return out;
      },
    };

    this.nav = new NavGrid(this.env, ctx.collision, { cell: 2.2, maxSlope: 0.62 });
    this.gore = new GoreSystem(ctx.scene, this.mats);
    this.spawner = new SpawnDirector(this);

    this._bind(ctx);

    // Pre-bake one geometry per archetype variant so the first raider the
    // player meets does not cost a hitch. Yield so the boot terminal paints.
    await this._warm;
    const built = this.factory.stats.geometries;

    this._updatePlayer(ctx);
    this.spawner.plan(ctx);

    ctx.provide('entities', this._api());
    this._installDebug();

    console.info(`[entities] ${built} rigs sculpted in ${this._sculptMs}ms (${this.factory.stats.triangles} tris total), `
      + `${this.spawner.stats.planned} spawn points planned`);
  }

  /**
   * Put the gun they are shooting you with in their hand. COMBAT boots after
   * this module, so early spawns are armed on the first frame it exists.
   */
  _arm(def, rig) {
    if (def.combat?.kind !== 'ranged' && !def.combat?.prop) return;
    if (def.rig.kind !== 'humanoid') return;
    const combat = this.ctx.get('combat');
    if (!combat?.createWorldModel) { (this._unarmed ??= []).push([def, rig]); return; }
    const hand = rig.boneByName.get('handR');
    const gun = combat.createWorldModel(def.combat.prop ?? 'pistol10mm');
    if (!hand || !gun) return;
    const S = rig.spec.metrics?.S ?? 1;
    // The hand bone runs down the fingers; a pistol's bore runs along −Z and
    // its grip along −Y, so the gun is laid across the palm, muzzle forward.
    gun.position.set(0.012 * S, 0.072 * S, 0.010 * S);
    gun.rotation.set(-Math.PI / 2, 0, Math.PI, 'YXZ');
    gun.scale.setScalar(1.08);
    gun.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    hand.add(gun);
    rig.gun = gun;
  }

  _bind(ctx) {
    {
      const done = ctx.bus.on('engine:booted', () => {
        for (const [def, rig] of this._unarmed ?? []) this._arm(def, rig);
        this._unarmed = null;
        done?.();
      });
      this._unsub.push(done);
    }
    const on = (ch, fn) => this._unsub.push(ctx.bus.on(ch, fn));

    on('player:footstep', ({ position, intensity = 0.7 }) => {
      if (position) this._noise(position, 0.32 + intensity * 0.5);
    });
    on('player:jump', () => this._noise(this.player.position, 0.4));
    on('player:land', ({ impact = 0.5 }) => this._noise(this.player.position, 0.4 + impact * 0.6));
    on('combat:fire', ({ origin }) => {
      this.playerThreatening = 2.0;
      this._noise(origin ?? this.player.position, 1.9);
    });
    on('combat:explosion', ({ position, radius = 6 }) => {
      this._noise(position ?? this.player.position, 3.2);
      // COMBAT resolves its own splash; only fill in when it is not loaded
      if (!ctx.get('combat')) this._splashDamage(position, radius);
    });
    on('player:died', () => { this.player.dead = true; });

    // COMBAT may either call applyDamage() or just emit combat:hit. Accept both
    // without double-applying: a hit that arrives within a frame of our own
    // bookkeeping is the same hit.
    on('combat:hit', (p) => {
      if (!p || !p.entity || !p.damage) return;
      const e = p.entity;
      if (!this.byIdMap.has(e.id)) return;
      if (this.time - (e._lastDamageAt ?? -99) < 0.06) return;
      e._lastBusHitAt = this.time;
      this.applyDamage(e, p.damage, {
        limb: p.limb, crit: p.crit, source: p.source ?? 'player',
        point: p.point, normal: p.normal, preMultiplied: true, fromBus: true,
      });
    });
  }

  _api() {
    return {
      /** Planned population, for bounties and saves. */
      spawnRecords: () => this.spawner.records,
      spawn: (defId, position, opts) => this.spawn(defId, position, opts),
      spawnNpc: (defId, position, opts) => this.spawnNpc(defId, position, opts),
      faceNpc: (entity, point) => this.faceNpc(entity, point),
      makeHostile: (entity, alert) => this.makeHostile(entity, alert),
      despawn: (entity) => this.despawn(entity),
      all: () => this.entities,
      byId: (id) => this.byIdMap.get(id),
      hostilesNear: (pos, radius) => this.hostilesNear(pos, radius),
      nearestHostile: (pos, maxDist) => this.nearestHostile(pos, maxDist),
      applyDamage: (entity, amount, opts) => this.applyDamage(entity, amount, opts),
      ragdoll: (entity, impulse, limb) => this.forceRagdoll(entity, impulse, limb),
      defs: DEFS,
      setDetectionEnabled: (v) => { this.detectionEnabled = !!v; },
      detectionLevel: () => this._stealthLevel,
      limbs: LIMB_ORDER,
      limbMultipliers: () => ({ ...LIMB_MULTIPLIER }),
    };
  }

  // --------------------------------------------------------------- spawning

  /** Resolve `opts.variant` — a wardrobe index, or a named `def.looks` key. */
  _variantIndex(def, want) {
    if (typeof want === 'string') {
      if (this.factory.hasLook(def, want)) return want;
      console.warn(`[entities] "${def.id}" has no look "${want}" — using variant 0`);
      return 0;
    }
    const n = def.variants?.length ?? 1;
    if (want != null) return clamp(want, 0, n - 1);
    return Math.floor(this._rng() * n) % n;
  }

  spawn(defId, position, opts = {}) {
    const def = DEFS[defId];
    if (!def) { console.warn(`[entities] unknown archetype "${defId}"`); return null; }
    const vi = this._variantIndex(def, opts.variant);

    const rig = this.factory.create(def, vi, this.ctx.collision);
    this._arm(def, rig);
    const e = new Entity(def, vi, rig, this);
    // A caller may claim a stable id (DIALOGUE keys its speakers by npcId and
    // looks them up through `byId`). Never let it collide with a live entity.
    if (opts.id && !this.byIdMap.has(opts.id)) e.id = opts.id;
    for (const h of e.hitboxes) h.mesh.userData.entityId = e.id;
    e.severedBones = [];
    e._animAcc = 0;
    e._lastDamageAt = -99;

    const px = position?.x ?? 0;
    const pz = position?.z ?? 0;
    e.root.position.set(px, this.env.heightAt(px, pz), pz);
    e.yaw = opts.yaw ?? this._rng() * Math.PI * 2;
    e.root.rotation.y = e.yaw;
    e.idleLook.set(px + Math.sin(e.yaw) * 8, e.root.position.y + 1.5, pz + Math.cos(e.yaw) * 8);

    e.animator = new Animator(rig, def);
    e.locomotion = new Locomotion(def);
    e.brain = new Brain(e, def, this);
    if (opts.route) e.brain.route = opts.route;
    if (opts.dormant) { e.brain.state = 'dormant'; e.state = 'dormant'; e.dormant = true; }
    if (opts.pack) {
      const n = (this._packCounters.get(opts.pack) ?? 0);
      this._packCounters.set(opts.pack, n + 1);
      e.brain.packSlot = n;
    }
    if (opts.hostile != null) e.isHostile = !!opts.hostile;

    this.ctx.scene.add(e.root);
    this.entities.push(e);
    this.byIdMap.set(e.id, e);

    // settle the pose immediately so nothing is ever seen in bind pose
    e.animator.update(e, this.env, 0.016, 0);
    e.root.updateMatrixWorld(true);
    e.syncHitboxes();

    this.ctx.bus.emit('entity:spawned', { entity: e });
    return e;
  }

  /**
   * A peaceful, stationary, scripted character — the thing DIALOGUE needs for
   * a speaker and the spawn director must never touch.
   *
   * ```js
   * entities.spawnNpc('settler', pos, {
   *   id: 'voight', name: 'Doctor Ilsa Voight', look: 'voight',
   *   faction: 'settlers', yaw: 2.4, stationary: true, lookAtPlayer: true,
   * })
   * ```
   *
   * The rig, animation, IK, hitboxes and ragdoll are the ordinary ones — this
   * only changes who is driving. The result is non-hostile (so V.A.T.S., which
   * targets through `hostilesNear`, will not offer it as an enemy), rooted to
   * the spot, and flagged `essential` so the debug bulk kill/clear leaves it
   * standing.
   */
  spawnNpc(defId, position, opts = {}) {
    const def = DEFS[defId];
    if (!def) { console.warn(`[entities] spawnNpc: unknown archetype "${defId}"`); return null; }

    const look = opts.look ?? opts.variant;
    const e = this.spawn(defId, position, {
      id: opts.id,
      variant: look != null ? look : (this.factory.hasLook(def, opts.id) ? opts.id : undefined),
      yaw: opts.yaw ?? 0,
      hostile: false,
    });
    if (!e) return null;

    e.isHostile = false;
    e.peaceful = true;
    // A ghoul archetype spawns prone and dormant by default; a lucid ghoul who
    // is there to talk to you must not be lying in the dirt playing dead.
    e.dormant = false;
    e.essential = opts.essential !== false;
    e.stationary = opts.stationary !== false;
    e.lookAtPlayer = opts.lookAtPlayer !== false;
    if (opts.lookRange != null) e.lookRange = opts.lookRange;
    if (opts.turnRange != null) e.turnRange = opts.turnRange;
    if (opts.faction) e.faction = opts.faction;
    if (opts.name) e.displayName = opts.name;
    e.homeYaw = e.yaw;
    e.idleLook.set(
      e.root.position.x + Math.sin(e.yaw) * 9,
      e.root.position.y + 1.55,
      e.root.position.z + Math.cos(e.yaw) * 9
    );

    if (e.brain) {
      e.brain.route = null;
      e.brain.state = 'idle';
      e.state = 'idle';
    }
    // never dragged off station by the flee/patrol paths
    if (e.locomotion) e.locomotion.clearPath();

    // settle one frame of pose so the first sight of them is never a bind pose
    e.animator.update(e, this.env, 0.016, 0);
    e.root.updateMatrixWorld(true);
    e.syncHitboxes();
    return e;
  }

  /**
   * A scripted NPC stops being scripted.
   *
   * DIALOGUE's `hostile` effect used to just flip `isHostile`, which on a
   * rooted speaker produced an enemy that stood still and did nothing. Clearing
   * `stationary` hands the actor back to the ordinary brain, so a raider
   * lieutenant you have just insulted actually comes at you.
   */
  makeHostile(entity, alert = true) {
    if (!entity || !entity.isAlive) return;
    entity.isHostile = true;
    entity.peaceful = false;
    entity.stationary = false;
    entity.essential = false;
    entity.homeYaw = null;
    if (entity.brain) {
      entity.brain.state = entity.def.combat ? 'combat' : 'flee';
      entity.state = entity.brain.state;
      if (alert) entity.brain.perception.forceAlert(this.player.position);
    }
    this.ctx.bus.emit('ai:state', { entity, state: entity.state });
  }

  /** Turn a scripted NPC's body toward a world point (or release, with null). */
  faceNpc(entity, point) {
    if (!entity || !entity.isAlive) return;
    if (!point) { entity.homeYaw = entity.homeYaw ?? entity.yaw; return; }
    entity.homeYaw = Math.atan2(point.x - entity.root.position.x, point.z - entity.root.position.z);
    entity.homeFacing.copy(point);
    entity.faceTarget = entity.homeFacing;
  }

  despawn(entity) {
    if (!entity) return;
    const i = this.entities.indexOf(entity);
    if (i >= 0) this.entities.splice(i, 1);
    const c = this.corpses.indexOf(entity);
    if (c >= 0) this.corpses.splice(c, 1);
    this.byIdMap.delete(entity.id);
    this.spawner.notifyDespawn(entity);
    for (const h of entity.hitboxes) {
      if (h.mesh.parent) h.mesh.parent.remove(h.mesh);
    }
    if (entity.root.parent) entity.root.parent.remove(entity.root);
    entity.rig.skeleton?.dispose?.();
    entity.isAlive = false;
    this.ctx.bus.emit('entity:despawned', { entity });
  }

  // ---------------------------------------------------------------- queries

  hostilesNear(pos, radius) {
    const out = [];
    const r2 = radius * radius;
    for (const e of this.entities) {
      if (!e.isAlive || !e.isHostile) continue;
      const dx = e.root.position.x - pos.x;
      const dz = e.root.position.z - pos.z;
      const dy = e.root.position.y - pos.y;
      if (dx * dx + dy * dy + dz * dz <= r2) out.push(e);
    }
    return out;
  }

  nearestHostile(pos, maxDist = 60) {
    let best = null;
    let bd = maxDist * maxDist;
    for (const e of this.entities) {
      if (!e.isAlive || !e.isHostile) continue;
      const dx = e.root.position.x - pos.x;
      const dz = e.root.position.z - pos.z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  allies(entity) { return this.entities; }

  alertAllies(entity, radius) {
    const p = entity.root.position;
    const r2 = radius * radius;
    for (const o of this.entities) {
      if (o === entity || !o.isAlive || !o.brain) continue;
      if (o.faction !== entity.faction) continue;
      const dx = o.root.position.x - p.x;
      const dz = o.root.position.z - p.z;
      if (dx * dx + dz * dz > r2) continue;
      const per = entity.brain.perception;
      o.brain.perception.forceAlert(per.hasLastSeen ? per.lastSeen : this.player.position);
      if (o.brain.state === 'dormant') o.brain._beginRise(o);
    }
  }

  findCover(entity, threatEye) {
    const pos = entity.root.position;
    let best = null;
    let bestD = 1e9;
    const cell = this.nav.cell;
    for (let i = 0; i < 12; i++) {
      const a = i * 2.399963;
      const r = 2.4 + (i / 12) * 7.5;
      const x = pos.x + Math.sin(a) * r;
      const z = pos.z + Math.cos(a) * r;
      if (this.nav.cellBlocked(Math.floor(x / cell), Math.floor(z / cell), entity.locomotion.radius)) continue;
      _cov.set(x, this.env.heightAt(x, z), z);
      if (!Brain.isCover(this.ctx.collision, _cov, 1.15, threatEye)) continue;
      const d = _cov.distanceToSquared(pos);
      if (d < bestD) { bestD = d; best = _covBest.copy(_cov); }
    }
    return best;
  }

  _noise(position, loudness) {
    for (const e of this.entities) {
      if (!e.isAlive || !e.brain) continue;
      if (e.brain.perception.hear(position, loudness, e.root.position)) {
        if (e.brain.state === 'dormant' && loudness > 0.8) e.brain._beginRise(e);
      }
    }
  }

  // ----------------------------------------------------------------- damage

  /**
   * COMBAT owns the damage formula when it is loaded: by the time it calls us
   * it has already applied the limb multiplier, rolled the crit and subtracted
   * resistance, and it emits `combat:kill` and awards XP itself. Doing any of
   * that again here would double every number, so when the number is already
   * final we only book it. Standalone (no COMBAT) we do the whole formula.
   */
  _isFinalDamage(opts) {
    if (opts.final === true) return true;
    if (opts.raw === true) return false;
    return opts.source === 'player' && !!this.ctx.get('combat');
  }

  applyDamage(entity, amount, opts = {}) {
    if (!entity || !entity.isAlive || amount <= 0) return 0;
    // a bus-delivered hit and a direct call within one frame are the same hit
    if (!opts.fromBus && this.time - (entity._lastBusHitAt ?? -99) < 0.06) return 0;

    const def = entity.def;
    let limb = opts.limb;
    if (!limb || entity.limbMax[limb] === undefined) limb = 'torso';
    if (entity.limbSevered[limb]) limb = 'torso';

    const final = this._isFinalDamage(opts);
    let dmg;
    if (final) {
      dmg = amount;
    } else {
      const hb = entity.hitboxFor(limb);
      const mult = opts.preMultiplied ? 1 : (hb ? hb.multiplier : 1);
      let res = null;
      try { res = this.ctx.get('combat')?.damageResistanceOf?.(entity); } catch { res = null; }
      if (!res) res = def.resist;
      const dr = res?.[opts.energy ? 'energy' : 'ballistic'] ?? 0;
      dmg = Math.max(amount * 0.18, amount - dr) * mult;
      if (opts.crit) dmg *= 2.1;
    }

    entity.health -= dmg;
    entity.limbHealth[limb] -= dmg;
    entity.limbCondition[limb] = clamp(entity.limbHealth[limb] / entity.limbMax[limb], 0, 1);
    entity._lastDamageAt = this.time;

    // directional flinch
    if (entity.animator) {
      _dir.set(0, 0, 0);
      if (opts.impulse) _dir.copy(opts.impulse);
      else if (opts.point) _dir.copy(entity.root.position).sub(opts.point).multiplyScalar(-1);
      else _dir.copy(entity.root.position).sub(this.player.position).multiplyScalar(-1);
      _dir.y = 0;
      if (_dir.lengthSq() > 1e-6) _dir.normalize();
      entity.animator.flinch(clamp(dmg / (entity.maxHealth * 0.25), 0.2, 1), _dir.x, _dir.z, entity.yaw);
    }

    if (entity.brain) {
      entity.brain.perception.forceAlert(opts.point ?? this.player.position);
      this.alertAllies(entity, (def.ai?.alertRadius ?? 24) * 0.7);
    }

    const dead = entity.health <= 0;
    const organic = def.organic !== false;
    if (organic) {
      const point = opts.point ?? this._limbPoint(entity, limb, _v3);
      this.gore.burst(point, opts.impulse ? _v1.copy(opts.impulse).normalize() : null,
        Math.min(10, 3 + Math.round(dmg / 6)), def.gibColor ?? PAL.gore, 2.6);
    }

    // limb loss
    if (limb !== 'torso' && entity.limbHealth[limb] <= 0 && def.dismember !== false) {
      const heavy = opts.crit || dmg >= entity.maxHealth * 0.20 || dead;
      if (heavy && !entity.limbSevered[limb]) {
        this._severLimb(entity, limb, opts.impulse);
        if (limb === 'head' || limb === 'leftLeg' || limb === 'rightLeg') entity.health = Math.min(entity.health, 0);
      }
    }

    this.ctx.bus.emit('entity:damaged', {
      entity, amount: dmg, limb, crit: !!opts.crit, source: opts.source ?? 'player',
      health: entity.health, maxHealth: entity.maxHealth,
    });

    if (entity.health <= 0) this._kill(entity, opts);
    return dmg;
  }

  _limbPoint(entity, limb, out) {
    const hb = entity.hitboxFor(limb);
    if (hb && hb.bone) return out.copy(hb.offset).applyMatrix4(hb.bone.matrixWorld);
    return entity.headPosition(out);
  }

  _severLimb(entity, limb, impulse) {
    if (entity.limbSevered[limb]) return;
    const boneName = SEVER_BONE[limb];
    const bone = entity.rig.boneByName.get(boneName);
    entity.limbSevered[limb] = true;
    entity.limbCondition[limb] = 0;

    const hb = entity.hitboxFor(limb);
    if (hb) hb.mesh.visible = false;

    if (bone) {
      entity.severedBones.push(bone);
      bone.updateWorldMatrix(true, false);
      _v1.setFromMatrixPosition(bone.matrixWorld);
    } else {
      entity.headPosition(_v1);
    }

    const def = entity.def;
    const organic = def.organic !== false;
    _v2.set(0, 3.2, 0);
    if (impulse) _v2.addScaledVector(_imp.copy(impulse).normalize(), 4.5);
    _v2.x += (Math.random() - 0.5) * 3;
    _v2.z += (Math.random() - 0.5) * 3;
    this.gore.gib(_v1, _v2, organic ? (def.gibColor ?? PAL.gore) : PAL.steel,
      limb === 'head' ? 0.7 : 1);
    this.gore.burst(_v1, null, organic ? 16 : 10,
      organic ? (def.gibColor ?? PAL.gore) : PAL.glowAmber, organic ? 4.2 : 5.5);
    this.env.normalAt(_v1.x, _v1.z, _nrm);
    _v3.set(_v1.x, this.env.heightAt(_v1.x, _v1.z), _v1.z);
    if (organic) this.gore.decal(_v3, _nrm, 1.1);

    this.ctx.bus.emit('entity:dismembered', { entity, limb, position: _v1.clone() });
  }

  _kill(entity, opts = {}) {
    if (!entity.isAlive) return;
    entity.isAlive = false;
    entity.corpse = true;
    entity.corpseAge = 0;
    entity.state = 'dead';
    entity.moveTarget = null;
    entity.faceTarget = null;
    entity.lookTarget = null;
    entity.aiming = false;
    entity.health = 0;

    _imp.set(0, 0, 0);
    if (opts.impulse) _imp.copy(opts.impulse);
    else {
      _imp.copy(entity.root.position).sub(this.player.position);
      _imp.y = 0;
      if (_imp.lengthSq() < 1e-6) _imp.set(0, 0, 1);
      _imp.normalize().multiplyScalar(120);
    }
    _imp.y += 55;
    this._startRagdoll(entity, _imp, opts.limb);

    const def = entity.def;
    if (def.organic !== false) {
      _v1.copy(entity.root.position); _v1.y += 1.0;
      this.gore.burst(_v1, null, 10, def.gibColor ?? PAL.gore, 3.0);
    } else {
      _v1.copy(entity.root.position); _v1.y += 0.8;
      this.gore.burst(_v1, null, 14, PAL.glowAmber, 5.5);
    }

    this.spawner.notifyDeath(entity);
    this.corpses.push(entity);
    while (this.corpses.length > this.maxCorpses) {
      const old = this.corpses.shift();
      if (old && old !== entity) this.despawn(old);
    }

    // COMBAT announces and scores its own kills; only score the ones it cannot
    // see (NPC crossfire, explosions we resolved, the debug hook).
    if (!this._isFinalDamage(opts)) {
      this.ctx.bus.emit('combat:kill', {
        entity, weapon: opts.source ?? opts.weapon ?? null, limb: opts.limb ?? 'torso',
      });
      if (def.xp > 0) {
        try {
          this.ctx.state.awardXp(def.xp, `killed ${def.name}`);
          this.ctx.state.stats.kills++;
        } catch (err) { console.warn('[entities] xp award failed', err); }
      }
      this.ctx.bus.emit('ui:notify', { text: `${def.name.toUpperCase()} KILLED`, kind: 'kill' });
    }
  }

  _startRagdoll(entity, impulse, limb) {
    if (!entity.ragdollBody) entity.ragdollBody = new Ragdoll(entity.rig.spec);
    entity.ragdollBody.activate(entity.rig, impulse, limb, entity.limbSevered);
    entity._settled = false;
  }

  /** Public: `entities.ragdoll(entity, impulse, limb)`. */
  forceRagdoll(entity, impulse, limb) {
    if (!entity) return;
    if (entity.isAlive) {
      this.applyDamage(entity, entity.health + 5, { limb, impulse, source: 'ragdoll', final: true });
    } else if (entity.ragdollBody) {
      entity.ragdollBody.addImpulse(impulse ?? _imp.set(0, 60, 0), limb, 1);
      entity._settled = false;
    }
  }

  _splashDamage(position, radius) {
    if (!position) return;
    for (const e of this.entities) {
      if (!e.isAlive) continue;
      const d = e.root.position.distanceTo(position);
      if (d > radius) continue;
      const k = 1 - d / radius;
      _imp.copy(e.root.position).sub(position);
      _imp.y = Math.abs(_imp.y) + 1.5;
      _imp.normalize().multiplyScalar(180 * k);
      this.applyDamage(e, 55 * k * k, { limb: 'torso', impulse: _imp, source: 'explosion' });
    }
  }

  // ------------------------------------------------------------ NPC attacks

  npcFire(entity, brain) {
    const ctx = this.ctx;
    const c = entity.def.combat;
    entity.muzzlePosition(_origin);
    _dir.copy(this.player.eye).sub(_origin);
    _dir.y -= 0.25;
    const dist = _dir.length();
    if (dist < 0.01) return;
    _dir.divideScalar(dist);

    const settle = clamp(brain.perception.visibleFor / 0.9, 0, 1);
    const spread = (c.spread ?? 0.05) * (2.3 - settle * 1.3) * this.difficultySpread
      * (entity.limbCondition.rightArm < 0.35 ? 1.9 : 1);
    _dir.x += (Math.random() - 0.5) * spread * 2;
    _dir.y += (Math.random() - 0.5) * spread * 2;
    _dir.z += (Math.random() - 0.5) * spread * 2;
    _dir.normalize();

    entity.animator?.recoil(1);
    this.gore.burst(_origin, _dir, 3, c.energy ? PAL.glowRed : PAL.glowAmber, 2.4);
    ctx.bus.emit('npc:fire', {
      entity, origin: _origin.clone(), direction: _dir.clone(),
      weapon: c.caliber ?? 'small', energy: !!c.energy,
    });

    const range = c.range ?? 40;
    const worldHit = ctx.collision.raycast(_origin, _dir, range, losFilter);
    const wallDist = worldHit ? worldHit.distance : Infinity;
    const pr = this._rayHitsPlayer(_origin, _dir, Math.min(range, wallDist));

    if (pr) {
      const dmg = c.damage * (0.82 + Math.random() * 0.36);
      try {
        ctx.state.damage(dmg, { limb: pr.limb, source: entity.def.name });
      } catch (err) { console.warn('[entities] player damage failed', err); }
      ctx.bus.emit('combat:impact', {
        point: pr.point.clone(), normal: _v2.copy(_dir).negate().clone(),
        surface: 'flesh', caliber: c.caliber ?? 'small',
      });
    } else if (worldHit) {
      ctx.bus.emit('combat:impact', {
        point: worldHit.point.clone(),
        normal: worldHit.face ? worldHit.face.normal.clone() : _v2.set(0, 1, 0).clone(),
        surface: 'concrete', caliber: c.caliber ?? 'small',
      });
    }
  }

  npcMelee(entity) {
    const c = entity.def.combat;
    if (!c || !entity.isAlive) return;
    const p = this.player.position;
    const pos = entity.root.position;
    const dx = p.x - pos.x, dz = p.z - pos.z;
    const d = Math.hypot(dx, dz);
    const reach = (c.reach ?? 1.8) + 0.45;
    if (d > reach) return;
    const fx = Math.sin(entity.yaw), fz = Math.cos(entity.yaw);
    if ((dx * fx + dz * fz) / Math.max(0.001, d) < 0.35) return;

    const limbs = ['torso', 'torso', 'leftArm', 'rightArm', 'head', 'leftLeg'];
    const limb = limbs[Math.floor(Math.random() * limbs.length)];
    const dmg = c.damage * (0.85 + Math.random() * 0.4);
    try {
      this.ctx.state.damage(dmg, { limb, source: entity.def.name });
    } catch (err) { console.warn('[entities] player damage failed', err); }
    _v1.copy(p); _v1.y += 1.2;
    this.ctx.bus.emit('combat:impact', {
      point: _v1.clone(), normal: _v2.set(-fx, 0, -fz).clone(), surface: 'flesh', caliber: 'melee',
    });
    this.ctx.bus.emit('npc:hit', { entity, damage: dmg, limb });
  }

  /** Ray against the player's stacked hit spheres. Returns {limb, point} or null. */
  _rayHitsPlayer(origin, dir, maxDist) {
    if (this.player.dead) return null;
    const base = this.player.position;
    const scale = this.player.crouching ? 0.66 : 1;
    let bestT = maxDist;
    let bestLimb = null;
    for (let i = 0; i < PLAYER_SPHERES.length; i++) {
      const s = PLAYER_SPHERES[i];
      _v1.set(base.x, base.y + s.y * scale, base.z).sub(origin);
      const t = _v1.dot(dir);
      if (t < 0 || t > bestT) continue;
      const perp2 = _v1.lengthSq() - t * t;
      if (perp2 > s.r * s.r) continue;
      bestT = t;
      bestLimb = s.limb;
    }
    if (!bestLimb) return null;
    _v3.copy(origin).addScaledVector(dir, bestT);
    return { limb: bestLimb, point: _v3 };
  }

  // ------------------------------------------------------------------ frame

  update(ctx) {
    const dt = ctx.time.dt;
    if (dt <= 0 || this._frozen) return;
    this.time += dt;
    this.playerThreatening = Math.max(0, this.playerThreatening - dt);

    this._updatePlayer(ctx);
    this.spawner.update(ctx, ctx.time.rawDt);

    const P = this.player.position;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      const dx = e.root.position.x - P.x;
      const dz = e.root.position.z - P.z;
      e.distance = Math.sqrt(dx * dx + dz * dz);
      e.lod = e.distance < 40 ? 0 : e.distance < 78 ? 1 : 2;
      const wantGeo = e.distance < 18 ? e.mesh.userData.near : e.mesh.userData.far;
      if (wantGeo && e.mesh.geometry !== wantGeo) e.mesh.geometry = wantGeo;
      e.setVisible(e.distance < 165);

      if (e.isAlive) {
        e.brain.update(e, ctx, dt);
        e.locomotion.update(e, ctx, this.nav, dt, this._avoidFor(e));
      } else {
        e.corpseAge += dt;
        if (e.ragdollBody && e.ragdollBody.active && !e.ragdollBody.sleeping) {
          e.ragdollBody.step(dt, this.env, ctx.collision);
        }
      }
    }

    this.gore.update(dt, this.env);
    this._emitStealth(ctx);
  }

  lateUpdate(ctx) {
    const dt = ctx.time.rawDt;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (!e.root.visible) continue;

      if (e.isAlive) {
        if (e.lod >= 2) {
          e._animAcc += dt;
          if (e._animAcc >= 0.09) { e.animator.update(e, this.env, e._animAcc, e.lod); e._animAcc = 0; }
        } else {
          e.animator.update(e, this.env, dt, e.lod);
        }
      } else if (e.ragdollBody && e.ragdollBody.active) {
        if (!e.ragdollBody.sleeping || !e._settled) {
          e.ragdollBody.applyToBones(e.rig);
          if (e.ragdollBody.sleeping) e._settled = true;
        } else continue;
      }

      for (let s = 0; s < e.severedBones.length; s++) e.severedBones[s].scale.setScalar(0.0001);
      e.root.updateMatrixWorld(true);
      e.syncHitboxes();
    }
  }

  _avoidFor(entity) {
    const list = this._avoid;
    list.length = 0;
    if (entity.def.ai?.profile !== 'pack' && entity.distance > 26) return list;
    const p = entity.root.position;
    for (let i = 0; i < this.entities.length && list.length < 5; i++) {
      const o = this.entities[i];
      if (o === entity || !o.isAlive) continue;
      const dx = o.root.position.x - p.x;
      const dz = o.root.position.z - p.z;
      if (dx * dx + dz * dz < 16) list.push(o.root.position);
    }
    return list;
  }

  _updatePlayer(ctx) {
    const ps = ctx.get('player');
    const P = this.player;
    if (ps) {
      P.position.copy(ps.position);
      P.eye.copy(ps.eyePosition);
      P.velocity.copy(ps.velocity);
      P.crouching = !!ps.isCrouching;
      P.sprinting = !!ps.isSprinting;
      P.moving = ps.speed > 0.7;
    } else {
      P.eye.copy(ctx.camera.position);
      P.position.set(ctx.camera.position.x, ctx.camera.position.y - 1.68, ctx.camera.position.z);
      P.moving = false;
    }
    P.dead = ctx.state.player.hp <= 0;
  }

  _emitStealth(ctx) {
    let level = HIDDEN;
    let meter = 0;
    for (let i = 0; i < this.entities.length; i++) {
      const e = this.entities[i];
      if (!e.isAlive || !e.isHostile || !e.brain) continue;
      const per = e.brain.perception;
      if (per.meter > meter) meter = per.meter;
      if (per.level === DANGER) level = DANGER;
      else if (per.level === CAUTION && level !== DANGER) level = CAUTION;
    }
    if (level !== this._stealthLevel) {
      this._stealthLevel = level;
      ctx.bus.emit('ai:stealthState', { level, meter });
    }
  }

  // ------------------------------------------------------------------ debug

  _installDebug() {
    const mgr = this;
    window.__entityDebug__ = {
      defs: DEF_IDS,
      last: null,

      spawn(defId = 'raider', dist = 6, variant = null) {
        const ctx = mgr.ctx;
        ctx.camera.getWorldDirection(_dir);
        _dir.y = 0;
        if (_dir.lengthSq() < 1e-5) _dir.set(0, 0, 1);
        _dir.normalize();
        _v1.copy(mgr.player.position).addScaledVector(_dir, dist);
        const e = mgr.spawn(defId, _v1, variant != null ? { variant } : {});
        if (e) {
          e.yaw = Math.atan2(-_dir.x, -_dir.z);
          e.root.rotation.y = e.yaw;
          this.last = e;
        }
        return e;
      },

      /** One of every archetype, in an arc in front of the player. */
      spawnAll(radius = 9) {
        const ctx = mgr.ctx;
        ctx.camera.getWorldDirection(_dir);
        _dir.y = 0; _dir.normalize();
        const base = Math.atan2(_dir.x, _dir.z);
        const out = [];
        DEF_IDS.forEach((id, i) => {
          const a = base + (i - (DEF_IDS.length - 1) / 2) * 0.28;
          _v1.set(mgr.player.position.x + Math.sin(a) * radius, 0,
            mgr.player.position.z + Math.cos(a) * radius);
          const e = mgr.spawn(id, _v1, {});
          if (e) { e.yaw = a + Math.PI; e.root.rotation.y = e.yaw; out.push(e); }
        });
        this.last = out[out.length - 1] ?? null;
        return out;
      },

      /** Every visual variant of one archetype, side by side. */
      variants(defId = 'raider', radius = 8) {
        const def = DEFS[defId];
        if (!def) return [];
        const ctx = mgr.ctx;
        ctx.camera.getWorldDirection(_dir);
        _dir.y = 0; _dir.normalize();
        const base = Math.atan2(_dir.x, _dir.z);
        const n = def.variants?.length ?? 1;
        const out = [];
        for (let i = 0; i < n; i++) {
          const a = base + (i - (n - 1) / 2) * 0.3;
          _v1.set(mgr.player.position.x + Math.sin(a) * radius, 0,
            mgr.player.position.z + Math.cos(a) * radius);
          const e = mgr.spawn(defId, _v1, { variant: i });
          if (e) { e.yaw = a + Math.PI; e.root.rotation.y = e.yaw; out.push(e); }
        }
        return out;
      },

      target(id) {
        return id ? mgr.byIdMap.get(id) : (this.last ?? mgr.nearestHostile(mgr.player.position, 200));
      },

      kill(id) {
        const e = this.target(id);
        if (!e) return null;
        mgr.applyDamage(e, e.health + 999, { limb: 'torso', source: 'debug' });
        return e.id;
      },

      ragdoll(id, force = 260) {
        const e = this.target(id);
        if (!e) return null;
        mgr.ctx.camera.getWorldDirection(_dir);
        _imp.copy(_dir).multiplyScalar(force);
        _imp.y += force * 0.45;
        mgr.forceRagdoll(e, _imp, 'torso');
        return e.id;
      },

      damage(id, amount = 25, limb = 'torso', crit = false) {
        const e = this.target(id);
        if (!e) return null;
        mgr.ctx.camera.getWorldDirection(_dir);
        _imp.copy(_dir).multiplyScalar(amount * 6);
        return mgr.applyDamage(e, amount, { limb, crit, source: 'debug', impulse: _imp });
      },

      dismember(id, limb = 'rightArm') {
        const e = this.target(id);
        if (!e) return null;
        mgr.applyDamage(e, e.limbMax[limb] + 5, { limb, crit: true, source: 'debug' });
        return e.id;
      },

      /**
       * Hostiles only, by default.
       *
       * The review harness resets the world before every shot with
       * `killAll()` + `clear()`. When those also took out the civilians and
       * DIALOGUE's speakers, every capture opened with a stack of
       * "SETTLER KILLED" banners and an empty town — a reset artefact
       * masquerading as content. Pass `true` to mean literally everything.
       */
      killAll(everything = false) {
        for (const e of [...mgr.entities]) {
          if (!e.isAlive) continue;
          if (!everything && (e.essential || !e.isHostile)) continue;
          mgr.applyDamage(e, e.health + 999, { source: 'debug' });
        }
      },

      /** Despawns everything except `essential` scripted NPCs. */
      clear(everything = false) {
        for (const e of [...mgr.entities]) {
          if (e.essential && !everything) continue;
          mgr.despawn(e);
        }
        mgr.gore.clear();
      },

      /** Spawn a peaceful, stationary NPC in front of the player. */
      spawnNpc(defId = 'settler', look = null, dist = 5) {
        const ctx = mgr.ctx;
        ctx.camera.getWorldDirection(_dir);
        _dir.y = 0;
        if (_dir.lengthSq() < 1e-5) _dir.set(0, 0, 1);
        _dir.normalize();
        _v1.copy(mgr.player.position).addScaledVector(_dir, dist);
        const e = mgr.spawnNpc(defId, _v1, {
          look, yaw: Math.atan2(-_dir.x, -_dir.z), essential: false,
        });
        if (e) this.last = e;
        return e;
      },

      /** Every named speaker look this project ships, in an arc. */
      looks(radius = 9) {
        const ctx = mgr.ctx;
        ctx.camera.getWorldDirection(_dir);
        _dir.y = 0; _dir.normalize();
        const base = Math.atan2(_dir.x, _dir.z);
        const all = [];
        for (const id of DEF_IDS) {
          for (const look of Object.keys(DEFS[id].looks ?? {})) all.push([id, look]);
        }
        return all.map(([id, look], i) => {
          const a = base + (i - (all.length - 1) / 2) * 0.30;
          _v1.set(mgr.player.position.x + Math.sin(a) * radius, 0,
            mgr.player.position.z + Math.cos(a) * radius);
          return mgr.spawnNpc(id, _v1, { look, yaw: a + Math.PI, essential: false });
        });
      },

      showHitboxes(on = true) { mgr.mats.hitbox.visible = !!on; },
      gore(on = true) { mgr.gore.enabled = !!on; },
      detection(on = true) { mgr.detectionEnabled = !!on; },
      freeze(on = true) { mgr._frozen = !!on; },

      list() {
        return mgr.entities.map((e) => ({
          id: e.id, def: e.defId, look: typeof e.variant === 'string' ? e.variant : '',
          name: e.displayName ?? '', state: e.state, hp: Math.round(e.health),
          dist: +e.distance.toFixed(1), lod: e.lod, alive: e.isAlive,
          npc: !!e.stationary,
        }));
      },

      info() {
        return {
          live: mgr.entities.length,
          corpses: mgr.corpses.length,
          spawnPoints: mgr.spawner.stats.planned,
          rigs: mgr.factory.stats.geometries,
          triangles: mgr.factory.stats.triangles,
          stealth: mgr._stealthLevel,
          nav: { ...mgr.nav.stats, cached: mgr.nav._h.size },
        };
      },
    };
  }

  // ---------------------------------------------------------------- cleanup

  dispose() {
    for (const u of this._unsub) { try { u(); } catch { /* ignore */ } }
    this._unsub.length = 0;
    for (const e of [...this.entities]) this.despawn(e);
    this.gore?.dispose();
    this.factory?.dispose();
    this.mats?.dispose();
    if (window.__entityDebug__) delete window.__entityDebug__;
  }
}

export { DEFS, LIMB_ORDER };

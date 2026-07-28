import * as THREE from 'three';
import { clamp } from '../../core/Noise.js';
import { Perception, DANGER, CAUTION, losFilter } from './Perception.js';

/**
 * Hierarchical state machine, one instance per actor, specialised by profile.
 *
 * States: dormant · idle · patrol · investigate · search · combat · flee · dead
 * Combat is itself a small machine — advance, hold, strafe, cover, reload,
 * melee — chosen by the archetype's profile so a shotgun raider, a charging
 * brute and a dog pack all read differently in a fight.
 *
 * Perception ticks at 8Hz on a per-actor stagger; steering and weapon timers
 * run every frame so nothing feels laggy.
 */

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _eye = new THREE.Vector3();
const _probe = new THREE.Vector3();

export class Brain {
  constructor(entity, def, mgr) {
    this.def = def;
    this.mgr = mgr;
    this.profile = def.ai?.profile ?? 'melee';
    this.perception = new Perception(def);

    this.state = def.ai?.dormant ? 'dormant' : (def.ai?.patrol ? 'patrol' : 'idle');
    this.sub = 'advance';
    this.t = 0;
    this.tick = 0;
    this.tickRate = 0.125;
    this.tickOffset = Math.random() * 0.125;

    this.route = null;
    this.routeIndex = 0;
    this.waitTimer = 0;

    this.fireCooldown = 0.6 + Math.random() * 0.8;
    this.burstLeft = 0;
    this.ammo = def.combat?.magazine ?? 8;
    this.reloadTimer = 0;
    this.swingTimer = 0;
    this.swingWindup = 0;
    this.strafeTimer = 0;
    this.strafeDir = Math.random() < 0.5 ? 1 : -1;
    this.coverTimer = 0;
    this.coverPoint = null;
    this.calledHelp = false;
    this.riseTimer = 0;
    this.wanderTimer = Math.random() * 4;
    this.idleLookTimer = 0;
    this.packSlot = 0;

    this.turretYaw = 0;
    this.turretPitch = 0;
    entity.state = this.state;
  }

  setState(entity, s) {
    if (this.state === s) return;
    this.state = s;
    this.t = 0;
    entity.state = s;
    entity.locomotion.clearPath();
    this.mgr.ctx.bus.emit('ai:state', { entity, state: s });
  }

  // -------------------------------------------------------------- main loop

  update(entity, ctx, dt) {
    // Scripted, stationary speakers run a completely separate, tiny loop: no
    // perception, no detection meter, no combat, no flee, no wander. They are
    // props that breathe, and the moment they can enter any other state a
    // conversation partner can walk out of the conversation.
    if (entity.stationary) {
      this.t += dt;
      this.idleLookTimer -= dt;
      this._stationary(entity, dt);
      return;
    }

    this.t += dt;
    this.fireCooldown -= dt;
    this.reloadTimer -= dt;
    this.swingTimer -= dt;
    this.strafeTimer -= dt;
    this.coverTimer -= dt;
    this.wanderTimer -= dt;
    this.idleLookTimer -= dt;

    this.tick += dt;
    if (this.tick >= this.tickRate + this.tickOffset) {
      this._perceive(entity, ctx, this.tick);
      this.tick = 0;
      this.tickOffset = 0;
    }

    // pending melee hit lands mid-swing, not on the button press
    if (this.swingWindup > 0) {
      this.swingWindup -= dt;
      if (this.swingWindup <= 0) this.mgr.npcMelee(entity);
    }

    switch (this.state) {
      case 'dormant': this._dormant(entity, dt); break;
      case 'rise': this._rise(entity, dt); break;
      case 'idle': this._idle(entity, dt); break;
      case 'patrol': this._patrol(entity, dt); break;
      case 'investigate': this._investigate(entity, dt); break;
      case 'search': this._search(entity, dt); break;
      case 'combat': this._combat(entity, ctx, dt); break;
      case 'flee': this._flee(entity, dt); break;
      default: break;
    }
  }

  _perceive(entity, ctx, dt) {
    const p = this.mgr.player;
    this.perception.update(entity, ctx, dt, p.eye, {
      enabled: this.mgr.detectionEnabled && entity.isHostile,
      playerDead: p.dead,
      playerPos: p.position,
      playerVel: p.velocity,
      crouching: p.crouching,
      sprinting: p.sprinting,
      moving: p.moving,
      stealthMul: this.mgr.stealthMul,
    });

    const per = this.perception;
    if (this.state === 'dead') return;

    if (this.state === 'dormant') {
      const near = per.distance < (this.def.ai.wakeRange ?? 9) && per.sees;
      if (near || per.meter > 0.5 || per.alerted) this._beginRise(entity);
      return;
    }

    const canFight = entity.isHostile && this.def.combat;
    if (canFight && (per.level === DANGER || per.alerted)) {
      if (this.state !== 'combat' && this.state !== 'flee') {
        this.setState(entity, 'combat');
        if (!this.calledHelp) {
          this.calledHelp = true;
          this.mgr.alertAllies(entity, this.def.ai.alertRadius ?? 26);
          this.mgr.ctx.bus.emit('ai:alert', { entity, position: entity.root.position });
        }
      }
    } else if (canFight && per.level === CAUTION && this.state !== 'combat') {
      if (per.hasLastSeen && this.state !== 'search') this.setState(entity, 'search');
      else if (per.hasNoise && per.noiseAge < 6 && this.state !== 'investigate') this.setState(entity, 'investigate');
    } else if (!entity.isHostile && per.hasNoise && per.noiseAge < 3 && this.mgr.playerThreatening) {
      this.setState(entity, 'flee');
    }

    const fleeAt = this.def.ai?.fleeAt ?? 0;
    if (fleeAt > 0 && entity.health / entity.maxHealth < fleeAt && this.state === 'combat') {
      if (Math.random() < 0.6) this.setState(entity, 'flee');
    }
  }

  // ------------------------------------------------------------- behaviours

  _beginRise(entity) {
    this.setState(entity, 'rise');
    this.riseTimer = 0.85;
    entity.dormant = false;
    this.mgr.ctx.bus.emit('ai:ghoulRise', { entity, position: entity.root.position });
    this.mgr.alertAllies(entity, 14);
  }

  _dormant(entity, dt) {
    entity.dormant = true;
    entity.moveTarget = null;
    entity.faceTarget = null;
    entity.lookTarget = null;
    entity.desiredSpeed = 0;
  }

  _rise(entity, dt) {
    this.riseTimer -= dt;
    entity.dormant = false;
    entity.faceTarget = this.mgr.player.position;
    entity.lookTarget = this.mgr.player.eye;
    entity.desiredSpeed = 0;
    if (this.riseTimer <= 0) {
      this.perception.forceAlert(this.mgr.player.position);
      this.setState(entity, 'combat');
    }
  }

  /**
   * Stand your ground, breathe, look around — and turn toward the player when
   * they are close enough to talk to.
   *
   * `lookAtPlayer` drives two separate things: the head/eye IK (`lookTarget`,
   * clamped to ±72° by the animator) at conversational distance, and the body
   * yaw (`faceTarget`) only once the player is genuinely addressing them, so a
   * street of NPCs does not swivel in unison as you walk past.
   */
  _stationary(entity, dt) {
    entity.moveTarget = null;
    entity.desiredSpeed = 0;
    entity.aiming = false;
    entity.crouching = false;
    entity.hurry = false;
    entity.dormant = false;
    if (entity.state !== 'idle') { entity.state = 'idle'; this.state = 'idle'; }

    const p = this.mgr.player;
    const pos = entity.root.position;
    const dx = p.position.x - pos.x;
    const dz = p.position.z - pos.z;
    const dist = Math.hypot(dx, dz);

    const lookRange = entity.lookRange ?? 12;
    const turnRange = entity.turnRange ?? 4.6;

    if (entity.lookAtPlayer && !p.dead && dist < lookRange) {
      entity.lookTarget = p.eye;
      // face them once they are close, otherwise hold the authored heading
      if (dist < turnRange) {
        entity.faceTarget = p.position;
      } else {
        this._holdHeading(entity);
      }
      this.idleLookTimer = 1.2 + Math.random() * 1.6;
      return;
    }

    // out of range: an occasional glance somewhere else in the world, anchored
    // on the heading DIALOGUE placed them with so they never drift off-station
    if (this.idleLookTimer <= 0) {
      this.idleLookTimer = 3.0 + Math.random() * 4.5;
      const a = (entity.homeYaw ?? entity.yaw) + (Math.random() - 0.5) * 1.9;
      entity.idleLook.set(pos.x + Math.sin(a) * 9, pos.y + 1.55, pos.z + Math.cos(a) * 9);
    }
    entity.lookTarget = entity.idleLook;
    this._holdHeading(entity);
  }

  _holdHeading(entity) {
    if (entity.homeYaw == null) { entity.faceTarget = null; return; }
    const pos = entity.root.position;
    entity.homeFacing.set(
      pos.x + Math.sin(entity.homeYaw) * 6, pos.y, pos.z + Math.cos(entity.homeYaw) * 6
    );
    entity.faceTarget = entity.homeFacing;
  }

  _idle(entity, dt) {
    entity.moveTarget = null;
    entity.desiredSpeed = 0;
    entity.aiming = false;
    if (this.idleLookTimer <= 0) {
      this.idleLookTimer = 2.5 + Math.random() * 3.5;
      const a = entity.yaw + (Math.random() - 0.5) * 2.4;
      _v.set(entity.root.position.x + Math.sin(a) * 8, entity.root.position.y + 1.5,
        entity.root.position.z + Math.cos(a) * 8);
      entity.idleLook.copy(_v);
    }
    entity.lookTarget = entity.idleLook;
    entity.faceTarget = entity.idleLook;
    if (this.route && this.wanderTimer <= 0) {
      this.wanderTimer = 3 + Math.random() * 5;
      this.setState(entity, 'patrol');
    }
  }

  _patrol(entity, dt) {
    entity.aiming = false;
    if (!this.route || !this.route.length) { this.setState(entity, 'idle'); return; }
    if (this.waitTimer > 0) {
      this.waitTimer -= dt;
      entity.moveTarget = null;
      entity.desiredSpeed = 0;
      entity.lookTarget = null;
      return;
    }
    const wp = this.route[this.routeIndex % this.route.length];
    entity.moveTarget = wp;
    entity.arriveRadius = 1.4;
    entity.desiredSpeed = this.def.speed.walk;
    entity.faceTarget = null;
    entity.lookTarget = null;
    if (entity.root.position.distanceTo(wp) < 1.6) {
      this.routeIndex++;
      this.waitTimer = 1.2 + Math.random() * 3.4;
    }
  }

  _investigate(entity, dt) {
    const per = this.perception;
    entity.aiming = this.def.combat?.kind === 'ranged';
    if (!per.hasNoise) { this.setState(entity, this.route ? 'patrol' : 'idle'); return; }
    entity.moveTarget = per.noise;
    entity.arriveRadius = 2.0;
    entity.desiredSpeed = this.def.speed.walk * 1.15;
    entity.lookTarget = per.noise;
    entity.aimPoint = per.noise;
    if (entity.root.position.distanceTo(per.noise) < 2.6 || this.t > 12) {
      per.hasNoise = false;
      this.setState(entity, 'search');
    }
  }

  _search(entity, dt) {
    const per = this.perception;
    entity.aiming = this.def.combat?.kind === 'ranged';
    if (!per.hasLastSeen) { this.setState(entity, this.route ? 'patrol' : 'idle'); return; }
    entity.desiredSpeed = this.def.speed.walk * 1.25;
    if (!entity.moveTarget || this.t % 4 < dt) {
      _v.copy(per.lastSeen);
      _v.x += (Math.random() - 0.5) * 7;
      _v.z += (Math.random() - 0.5) * 7;
      entity.searchPoint.copy(_v);
      entity.moveTarget = entity.searchPoint;
      entity.arriveRadius = 1.8;
    }
    entity.lookTarget = entity.searchPoint;
    entity.aimPoint = entity.searchPoint;
    if (this.t > (this.def.ai.searchTime ?? 16)) {
      per.hasLastSeen = false;
      per.alerted = false;
      this.setState(entity, this.route ? 'patrol' : 'idle');
    }
  }

  _flee(entity, dt) {
    entity.aiming = false;
    entity.hurry = true;
    const p = this.mgr.player.position;
    if (!entity.moveTarget) {
      _v.copy(entity.root.position).sub(p);
      _v.y = 0;
      if (_v.lengthSq() < 0.01) _v.set(1, 0, 0);
      _v.normalize().multiplyScalar(18 + Math.random() * 10);
      _v.add(entity.root.position);
      this.mgr.nav.findStandable(_v.x, _v.z, entity.locomotion.radius, 8, 5, entity.fleePoint);
      entity.moveTarget = entity.fleePoint;
      entity.arriveRadius = 2.2;
    }
    entity.desiredSpeed = this.def.speed.sprint ?? this.def.speed.run;
    entity.faceTarget = null;
    entity.lookTarget = null;
    if (this.t > 9 && entity.root.position.distanceTo(p) > 32) {
      entity.hurry = false;
      this.setState(entity, this.route ? 'patrol' : 'idle');
    }
  }

  // ----------------------------------------------------------------- combat

  _combat(entity, ctx, dt) {
    const per = this.perception;
    const p = this.mgr.player;
    const pos = entity.root.position;
    const target = per.sees ? p.position : per.lastSeen;
    entity.lookTarget = per.sees ? p.eye : per.lastSeen;
    entity.faceTarget = target;
    entity.hurry = true;

    if (!per.sees && per.lostFor > (this.def.ai.forgetTime ?? 9)) {
      this.setState(entity, 'search');
      return;
    }

    const dist = Math.hypot(pos.x - target.x, pos.z - target.z);
    switch (this.profile) {
      case 'ranged': this._combatRanged(entity, ctx, dt, dist, target); break;
      case 'turret': this._combatTurret(entity, ctx, dt, dist, target); break;
      case 'pack': this._combatPack(entity, ctx, dt, dist, target); break;
      default: this._combatMelee(entity, ctx, dt, dist, target); break;
    }
  }

  _combatRanged(entity, ctx, dt, dist, target) {
    const c = this.def.combat;
    const per = this.perception;
    const pos = entity.root.position;
    entity.aiming = true;
    entity.aimPoint = per.sees ? this.mgr.player.eye : per.lastSeen;

    const low = entity.health / entity.maxHealth < 0.42;
    const wantCover = (this.reloadTimer > 0 || low) && this.def.ai.usesCover !== false;

    if (wantCover && this.coverTimer <= 0) {
      this.coverTimer = 2.2;
      const cp = this.mgr.findCover(entity, this.mgr.player.eye);
      if (cp) { entity.coverPoint.copy(cp); this.coverPoint = entity.coverPoint; }
      else this.coverPoint = null;
    }

    if (wantCover && this.coverPoint) {
      entity.moveTarget = this.coverPoint;
      entity.arriveRadius = 1.1;
      entity.desiredSpeed = this.def.speed.run;
      entity.crouching = pos.distanceTo(this.coverPoint) < 1.6;
    } else {
      this.coverPoint = null;
      entity.crouching = false;
      const min = c.minRange ?? 6;
      const max = c.range * 0.78;
      if (!per.sees) {
        // no shot — go to the last known position and try to regain the angle
        entity.moveTarget = per.lastSeen;
        entity.arriveRadius = 2.5;
        entity.desiredSpeed = this.def.speed.run;
      } else if (dist < min) {
        _v.copy(pos).sub(target); _v.y = 0; _v.normalize().multiplyScalar(min + 2.5).add(target);
        entity.backoff.copy(_v);
        entity.moveTarget = entity.backoff;
        entity.arriveRadius = 1.2;
        entity.desiredSpeed = this.def.speed.run;
      } else if (dist > max) {
        entity.moveTarget = target;
        entity.arriveRadius = max * 0.8;
        entity.desiredSpeed = this.def.speed.run;
      } else if (this.strafeTimer <= 0) {
        this.strafeTimer = 1.1 + Math.random() * 1.9;
        if (Math.random() < 0.35) this.strafeDir *= -1;
        _v.copy(target).sub(pos); _v.y = 0; _v.normalize();
        _v2.set(-_v.z, 0, _v.x).multiplyScalar(this.strafeDir * (2.5 + Math.random() * 3.5));
        _v2.add(pos);
        this.mgr.nav.findStandable(_v2.x, _v2.z, entity.locomotion.radius, 6, 3, entity.strafePoint);
        entity.moveTarget = entity.strafePoint;
        entity.arriveRadius = 1.0;
        entity.desiredSpeed = this.def.speed.walk * 1.5;
      }
    }

    // weapon cycle
    if (this.reloadTimer > 0) return;
    if (this.ammo <= 0) {
      this.reloadTimer = c.reloadTime ?? 2.2;
      this.ammo = c.magazine ?? 8;
      entity.animator?.reload();
      this.mgr.ctx.bus.emit('npc:reload', { entity });
      return;
    }
    if (!per.sees || dist > c.range) return;
    if (this.fireCooldown > 0) return;

    if (this.burstLeft <= 0) this.burstLeft = c.burst ?? 1;
    this.mgr.npcFire(entity, this);
    this.ammo--;
    this.burstLeft--;
    this.fireCooldown = this.burstLeft > 0
      ? (c.burstDelay ?? 0.09)
      : (c.fireDelay ?? 1.1) * (0.75 + Math.random() * 0.7);
  }

  _combatMelee(entity, ctx, dt, dist, target) {
    const c = this.def.combat;
    entity.aiming = false;
    entity.crouching = false;
    const reach = c.reach ?? 1.9;

    if (this.swingTimer > 0.35) {
      // recovery — give ground briefly so it does not read as a blender
      _v.copy(entity.root.position).sub(target); _v.y = 0;
      if (_v.lengthSq() < 0.01) _v.set(1, 0, 0);
      _v.normalize().multiplyScalar(reach + 1.4).add(target);
      entity.backoff.copy(_v);
      entity.moveTarget = entity.backoff;
      entity.arriveRadius = 0.9;
      entity.desiredSpeed = this.def.speed.walk;
      return;
    }

    if (dist > reach * 0.92) {
      entity.moveTarget = target;
      entity.arriveRadius = reach * 0.85;
      entity.desiredSpeed = dist > 8 ? (this.def.speed.sprint ?? this.def.speed.run) : this.def.speed.run;
    } else {
      entity.moveTarget = null;
      entity.desiredSpeed = 0;
      if (this.swingTimer <= 0) {
        this.swingTimer = c.swingDelay ?? 1.25;
        this.swingWindup = c.windup ?? 0.32;
        entity.animator?.melee(Math.random() < 0.5 ? 'R' : 'L');
        this.mgr.ctx.bus.emit('npc:melee', { entity });
      }
    }
  }

  _combatPack(entity, ctx, dt, dist, target) {
    const c = this.def.combat;
    const reach = c.reach ?? 1.6;
    entity.aiming = false;
    // circle the target on an assigned slot so a pack surrounds instead of queueing
    if (dist > reach * 0.95) {
      const a = this.packSlot * 1.05 + this.mgr.time * 0.55;
      const ring = Math.min(dist * 0.6, 3.2);
      _v.set(target.x + Math.sin(a) * ring, target.y, target.z + Math.cos(a) * ring);
      entity.packPoint.copy(_v);
      entity.moveTarget = dist > 9 ? target : entity.packPoint;
      entity.arriveRadius = 0.9;
      entity.desiredSpeed = this.def.speed.sprint ?? this.def.speed.run;
    } else {
      entity.moveTarget = null;
      entity.desiredSpeed = 0;
      if (this.swingTimer <= 0) {
        this.swingTimer = c.swingDelay ?? 1.0;
        this.swingWindup = c.windup ?? 0.22;
        entity.animator?.melee('R');
      }
    }
  }

  _combatTurret(entity, ctx, dt, dist, target) {
    const per = this.perception;
    const c = this.def.combat;
    entity.moveTarget = null;
    entity.desiredSpeed = 0;
    entity.aiming = true;
    entity.aimPoint = per.sees ? this.mgr.player.eye : per.lastSeen;

    entity.headPosition(_eye);
    _v.copy(entity.aimPoint).sub(_eye);
    const wantYaw = Math.atan2(_v.x, _v.z) - entity.yaw;
    const wantPitch = -Math.atan2(_v.y, Math.hypot(_v.x, _v.z));
    let d = wantYaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    const rate = (c.traverse ?? 1.9) * dt;
    this.turretYaw += clamp(d - this.turretYaw, -rate, rate);
    this.turretPitch += clamp(wantPitch - this.turretPitch, -rate, rate);
    entity.turretYaw = this.turretYaw;
    entity.turretPitch = clamp(this.turretPitch, -0.7, 0.5);

    if (!per.sees || dist > c.range) return;
    if (Math.abs(d - this.turretYaw) > 0.18) return;
    if (this.fireCooldown > 0) return;
    if (this.burstLeft <= 0) this.burstLeft = c.burst ?? 3;
    this.mgr.npcFire(entity, this);
    this.burstLeft--;
    this.fireCooldown = this.burstLeft > 0 ? (c.burstDelay ?? 0.11) : (c.fireDelay ?? 1.6);
  }

  /** Ask the world whether `point` breaks line of sight to the threat. */
  static isCover(collision, point, eyeHeight, threatEye) {
    _probe.set(point.x, point.y + eyeHeight, point.z);
    return !collision.hasLineOfSight(_probe, threatEye, losFilter);
  }
}

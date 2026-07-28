import * as THREE from 'three';
import { clamp } from '../../core/Noise.js';

/**
 * Perception and the detection meter.
 *
 * Fallout's three-state stealth readout — HIDDEN, CAUTION, DANGER — is not a
 * binary "has seen you" flag; it is a meter that fills at a rate set by
 * distance, viewing angle, your stance and how much noise you are making, and
 * drains when line of sight breaks. That ramp is what makes sneaking feel like
 * a system rather than a dice roll, so it is modelled here directly and
 * published on the bus for the HUD.
 */

export const HIDDEN = 'hidden';
export const CAUTION = 'caution';
export const DANGER = 'danger';

const _eye = new THREE.Vector3();
const _to = new THREE.Vector3();
const _fwd = new THREE.Vector3();

/** LOS should be blocked by the world, never by another character's hitbox. */
export function losFilter(hit) {
  return !hit.object.userData.isHitbox;
}

export class Perception {
  constructor(def) {
    const ai = def.ai ?? {};
    this.fovCos = Math.cos((ai.fov ?? 2.05) * 0.5);
    this.range = ai.sightRange ?? 55;
    this.closeRange = ai.closeSense ?? 5.5;
    this.hearRange = ai.hearRange ?? 26;
    this.gain = ai.detectGain ?? 1;

    this.meter = 0;
    this.level = HIDDEN;
    this.sees = false;
    this.everSeen = false;
    this.visibleFor = 0;
    this.lostFor = 999;

    this.lastSeen = new THREE.Vector3();
    this.hasLastSeen = false;
    this.lastSeenAge = 999;
    this.lastSeenVel = new THREE.Vector3();

    this.noise = new THREE.Vector3();
    this.hasNoise = false;
    this.noiseAge = 999;

    this.alerted = false;
    this.distance = 999;
  }

  /** An ally shouted, or the player shot us in the back. Skip straight to DANGER. */
  forceAlert(position) {
    this.meter = Math.max(this.meter, 1.05);
    this.alerted = true;
    this.everSeen = true;
    if (position) {
      this.lastSeen.copy(position);
      this.hasLastSeen = true;
      this.lastSeenAge = 0;
    }
  }

  hear(position, loudness, entityPos) {
    const d = entityPos.distanceTo(position);
    const r = this.hearRange * loudness;
    if (d > r) return false;
    const k = 1 - d / r;
    this.meter = Math.min(1.4, this.meter + 0.45 * k * this.gain);
    this.noise.copy(position);
    this.hasNoise = true;
    this.noiseAge = 0;
    return true;
  }

  update(entity, ctx, dt, playerEye, opts) {
    this.lastSeenAge += dt;
    this.noiseAge += dt;

    if (!opts.enabled || opts.playerDead) {
      this.sees = false;
      this.meter = Math.max(0, this.meter - dt * 0.5);
      this._level(entity, ctx);
      return;
    }

    entity.headPosition(_eye);
    _to.copy(playerEye).sub(_eye);
    const dist = _to.length();
    this.distance = dist;

    let sees = false;
    if (dist < this.range) {
      _to.divideScalar(Math.max(1e-4, dist));
      _fwd.set(Math.sin(entity.yaw), 0, Math.cos(entity.yaw));
      const dot = _fwd.x * _to.x + _fwd.z * _to.z;
      const inCone = dot > this.fovCos || dist < this.closeRange;
      if (inCone) {
        sees = ctx.collision.hasLineOfSight(_eye, playerEye, losFilter);
      }
    }

    this.sees = sees;
    if (sees) {
      this.visibleFor += dt;
      this.lostFor = 0;
      this.lastSeen.copy(opts.playerPos);
      this.lastSeenVel.copy(opts.playerVel);
      this.hasLastSeen = true;
      this.lastSeenAge = 0;
      this.everSeen = true;

      const distK = Math.pow(clamp(1 - dist / this.range, 0, 1), 0.75);
      let stealth = 1;
      if (opts.crouching) stealth *= 0.42;
      if (opts.sprinting) stealth *= 2.1;
      else if (opts.moving) stealth *= 1.15;
      else stealth *= 0.6;
      if (dist < this.closeRange) stealth *= 3.2;
      stealth *= opts.stealthMul ?? 1;
      this.meter = Math.min(1.4, this.meter + dt * 1.35 * this.gain * distK * stealth);
    } else {
      this.visibleFor = 0;
      this.lostFor += dt;
      const drain = this.meter > 1 ? 0.16 : 0.34;
      this.meter = Math.max(0, this.meter - dt * drain);
    }

    this._level(entity, ctx);
  }

  _level(entity, ctx) {
    const prev = this.level;
    const next = this.meter >= 0.85 ? DANGER : this.meter >= 0.28 ? CAUTION : HIDDEN;
    if (next === DANGER) this.alerted = true;
    if (next === HIDDEN && this.lostFor > 12) this.alerted = false;
    if (next !== prev) {
      this.level = next;
      ctx.bus.emit('ai:detection', { entity, level: next, meter: this.meter, previous: prev });
    }
  }
}

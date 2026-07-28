import * as THREE from 'three';
import { clamp, lerp } from '../../core/Noise.js';

/**
 * Movement for everything that walks, hovers or is bolted to the floor.
 *
 * The brain never touches the transform. It sets a destination, a speed and
 * (optionally) a facing, and this converts that into steered, terrain-following,
 * collision-resolved motion with a limited turn rate — so nobody pivots on the
 * spot like a turret or clips a corner of a building.
 */

const _dir = new THREE.Vector3();
const _tmp = new THREE.Vector3();

export function turnToward(cur, target, maxDelta) {
  let d = target - cur;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return cur + clamp(d, -maxDelta, maxDelta);
}

export class Locomotion {
  constructor(def) {
    this.radius = def.body?.radius ?? 0.42;
    this.height = def.body?.height ?? 1.8;
    this.turnRate = def.speed?.turn ?? 4.6;
    this.accel = def.speed?.accel ?? 11;
    this.flying = !!def.body?.flying;
    this.hoverHeight = def.body?.hoverHeight ?? 1.4;
    this.static = !!def.body?.static;

    this.path = [];
    this.pathIndex = 0;
    this.repathCooldown = 0;
    this.stuck = 0;
    this.speed = 0;
    this.bobT = Math.random() * 10;
  }

  clearPath() { this.path.length = 0; this.pathIndex = 0; }

  update(entity, ctx, nav, dt, avoid) {
    const pos = entity.root.position;
    entity.yawRate = 0;

    if (this.static) {
      entity.speed = 0;
      pos.y = ctx.collision.heightAt(pos.x, pos.z);
      return;
    }

    let want = 0;
    if (entity.moveTarget) {
      const dx = entity.moveTarget.x - pos.x;
      const dz = entity.moveTarget.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist <= (entity.arriveRadius ?? 0.8)) {
        entity.moveTarget = null;
        this.clearPath();
      } else {
        want = entity.desiredSpeed;
        let tx = entity.moveTarget.x, tz = entity.moveTarget.z;

        if (this.path.length) {
          const wp = this.path[this.pathIndex];
          if (wp) {
            const wd = Math.hypot(wp.x - pos.x, wp.z - pos.z);
            if (wd < nav.cell * 0.85) {
              this.pathIndex++;
              if (this.pathIndex >= this.path.length) this.clearPath();
            } else { tx = wp.x; tz = wp.z; }
          } else this.clearPath();
        }

        const conf = nav.steer(pos.x, pos.z, tx, tz, this.radius, _dir, avoid);
        this.stuck = conf < 0.22 || this.speed < want * 0.22 ? this.stuck + dt : 0;
        this.repathCooldown -= dt;
        if (this.stuck > 0.7 && this.repathCooldown <= 0 && !this.flying) {
          this.repathCooldown = 1.4 + Math.random() * 0.6;
          this.stuck = 0;
          if (nav.findPath(pos.x, pos.z, entity.moveTarget.x, entity.moveTarget.z, this.path)) {
            this.pathIndex = Math.min(1, this.path.length - 1);
          } else {
            this.clearPath();
          }
        }

        const desiredYaw = Math.atan2(_dir.x, _dir.z);
        const face = entity.faceTarget
          ? Math.atan2(entity.faceTarget.x - pos.x, entity.faceTarget.z - pos.z)
          : desiredYaw;
        const prevYaw = entity.yaw;
        entity.yaw = turnToward(entity.yaw, face, this.turnRate * dt * (entity.hurry ? 1.5 : 1));
        entity.yawRate = (entity.yaw - prevYaw) / Math.max(1e-4, dt);

        // move along the steered direction, not the facing — allows strafing
        this.speed = lerp(this.speed, want, 1 - Math.pow(0.0002, dt));
        pos.x += _dir.x * this.speed * dt;
        pos.z += _dir.z * this.speed * dt;

        const fwdX = Math.sin(entity.yaw), fwdZ = Math.cos(entity.yaw);
        entity.moveSign = (_dir.x * fwdX + _dir.z * fwdZ) >= -0.2 ? 1 : -1;
      }
    }

    if (!entity.moveTarget) {
      this.speed = lerp(this.speed, 0, 1 - Math.pow(0.00005, dt));
      if (this.speed < 0.05) this.speed = 0;
      if (entity.faceTarget) {
        const face = Math.atan2(entity.faceTarget.x - pos.x, entity.faceTarget.z - pos.z);
        const prevYaw = entity.yaw;
        entity.yaw = turnToward(entity.yaw, face, this.turnRate * dt);
        entity.yawRate = (entity.yaw - prevYaw) / Math.max(1e-4, dt);
      }
      this.clearPath();
    }

    entity.speed = this.speed;

    // hard safety net: never end a frame inside geometry
    if (!this.flying) {
      ctx.collision.resolveCapsule(pos, this.radius, this.height);
      const g = ctx.collision.heightAt(pos.x, pos.z);
      pos.y = Math.max(pos.y, g);
      if (pos.y - g > 0.02) pos.y = lerp(pos.y, g, 1 - Math.pow(0.0005, dt));
    } else {
      this.bobT += dt;
      const g = ctx.collision.heightAt(pos.x, pos.z);
      pos.y = lerp(pos.y, g + this.hoverHeight, 1 - Math.pow(0.02, dt));
    }

    const limit = ctx.get('world')?.halfExtent ?? 900;
    pos.x = clamp(pos.x, -limit + 2, limit - 2);
    pos.z = clamp(pos.z, -limit + 2, limit - 2);
    entity.root.rotation.y = entity.yaw;
    void _tmp;
  }
}

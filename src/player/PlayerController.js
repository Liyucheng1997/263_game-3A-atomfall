import * as THREE from 'three';
import { clamp, lerp } from '../core/Noise.js';

const UP = new THREE.Vector3(0, 1, 0);

/**
 * First-person locomotion, camera and interaction probe.
 *
 * Movement is deliberately weighty rather than twitchy — acceleration curves,
 * crouch/sprint transitions and a layered head-bob that reads as "person in
 * heavy boots and salvaged armour", not "floating camera".
 *
 * Publishes service `player`:
 *   { object, position, velocity, eyePosition, isCrouching, isSprinting,
 *     isGrounded, isAiming, lookDirection(out), addRecoil(pitch, yaw),
 *     addTrauma(amount), teleport(x,z) }
 */
export class PlayerController {
  constructor() {
    this.name = 'player';
    this.label = 'CALIBRATING MOTOR SERVOS';
    this.order = 20;

    this.object = new THREE.Object3D();       // feet position
    this.velocity = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;

    this.radius = 0.42;
    this.standHeight = 1.82;
    this.crouchHeight = 1.05;
    this.currentHeight = this.standHeight;
    this.eyeOffset = -0.14;                    // eyes sit below the crown

    this.isGrounded = false;
    this.isCrouching = false;
    this.isSprinting = false;
    this.isAiming = false;
    /** Movement input. Dialogue and death clear this. */
    this.canControl = true;
    /** Look input, gated separately — V.A.T.S. freezes the feet but not the eyes. */
    this.canLook = true;

    this.walkSpeed = 4.15;
    this.sprintSpeed = 7.3;
    this.crouchSpeed = 1.85;
    this.airControl = 0.24;
    this.gravity = -22.5;
    this.jumpVelocity = 7.2;

    this._bob = 0;
    this._bobAmount = 0;
    this._stepDistance = 0;
    this._landImpact = 0;
    this._recoil = new THREE.Vector2();
    this._recoilVel = new THREE.Vector2();
    this._trauma = 0;
    this._leanRoll = 0;
    this._breath = Math.random() * 100;

    this._tmp = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._eye = new THREE.Vector3();
  }

  init(ctx) {
    this.ctx = ctx;
    const spawn = ctx.get('world')?.spawnPoint ?? new THREE.Vector3(0, 0, 0);
    this.object.position.copy(spawn);
    this.yaw = ctx.get('world')?.spawnYaw ?? 0;
    ctx.scene.add(this.object);

    ctx.renderer.domElement.addEventListener('click', () => {
      if (!ctx.input.locked && this.canControl) ctx.input.requestLock();
    });

    // `look` defaults to following `frozen`, so existing callers are unchanged.
    // Pass `look: false` to freeze the feet while leaving the camera free —
    // V.A.T.S. needs exactly that, and was previously driving yaw/pitch by hand
    // to work around look being gated on movement.
    ctx.bus.on('player:freeze', ({ frozen, look }) => {
      this.canControl = !frozen;
      this.canLook = look !== undefined ? !look : !frozen;
    });
    ctx.bus.on('player:teleport', ({ x, z, y }) => this.teleport(x, z, y));
    ctx.bus.on('combat:recoil', ({ pitch = 0, yaw = 0, trauma = 0 }) => {
      this.addRecoil(pitch, yaw);
      this.addTrauma(trauma);
    });
    ctx.bus.on('player:died', () => { this.canControl = false; });

    // The HUD's death screen offers [R]; without this, death is terminal.
    ctx.bus.on('game:reload', () => {
      const spawn = ctx.get('world')?.spawnPoint ?? new THREE.Vector3(0, 0, 0);
      ctx.state.respawn();
      this.teleport(spawn.x, spawn.z);
      this.yaw = ctx.get('world')?.spawnYaw ?? 0;
      this.pitch = 0;
      this._recoil.set(0, 0);
      this._recoilVel.set(0, 0);
      this._trauma = 0;
      this.canControl = true;
      this.canLook = true;
      ctx.bus.emit('game:reloaded');
    });

    ctx.provide('player', {
      object: this.object,
      position: this.object.position,
      velocity: this.velocity,
      eyePosition: this._eye,
      get isCrouching() { return this.__c.isCrouching; },
      get isSprinting() { return this.__c.isSprinting; },
      get isGrounded() { return this.__c.isGrounded; },
      get isAiming() { return this.__c.isAiming; },
      get yaw() { return this.__c.yaw; },
      get speed() { return Math.hypot(this.__c.velocity.x, this.__c.velocity.z); },
      lookDirection: (out = new THREE.Vector3()) => ctx.camera.getWorldDirection(out),
      addRecoil: (p, y) => this.addRecoil(p, y),
      addTrauma: (t) => this.addTrauma(t),
      teleport: (x, z, y) => this.teleport(x, z, y),
      setAiming: (v) => { this.isAiming = v; },
      __c: this,
    });
  }

  teleport(x, z, y = null) {
    const ground = y ?? this.ctx.collision.heightAt(x, z);
    this.object.position.set(x, ground + 0.1, z);
    this.velocity.set(0, 0, 0);
  }

  addRecoil(pitch, yaw) {
    this._recoilVel.x += pitch;
    this._recoilVel.y += yaw;
  }

  addTrauma(amount) {
    this._trauma = clamp(this._trauma + amount, 0, 1);
  }

  update(ctx) {
    const dt = ctx.time.dt;
    const rawDt = ctx.time.rawDt;
    if (dt <= 0) return;

    this._look(ctx, rawDt);
    this._move(ctx, dt);
    this._stance(ctx, dt);
    this._applyCamera(ctx, dt, rawDt);

    ctx.state.regenAp(dt * (this.isSprinting ? 0.25 : 1));
  }

  // -------------------------------------------------------------------- look

  _look(ctx, rawDt) {
    const { dx, dy } = ctx.input.consumeLook();
    if (this.canLook && ctx.input.locked) {
      // Aiming down sights slows the turn rate, as it should.
      const scale = this.isAiming ? 0.42 : 1;
      this.yaw -= dx * scale;
      this.pitch -= dy * scale;
      this.pitch = clamp(this.pitch, -Math.PI * 0.495, Math.PI * 0.495);
    }

    // Spring recoil back toward centre.
    this._recoil.x += this._recoilVel.x;
    this._recoil.y += this._recoilVel.y;
    this._recoilVel.multiplyScalar(Math.pow(0.0008, rawDt));
    const recover = Math.pow(0.0009, rawDt);
    this._recoil.multiplyScalar(recover);

    this._trauma = Math.max(0, this._trauma - rawDt * 1.35);
  }

  // ------------------------------------------------------------------- move

  _move(ctx, dt) {
    const input = ctx.input;
    const move = this.canControl && input.locked ? input.moveVector() : { x: 0, z: 0 };

    const crippledLegs = Math.min(ctx.state.player.limbs.leftLeg, ctx.state.player.limbs.rightLeg);
    const legPenalty = lerp(0.45, 1, crippledLegs);

    const wantsSprint = input.action('sprint') && move.z > 0.1 && !this.isCrouching && !this.isAiming;
    this.isSprinting = wantsSprint && ctx.state.player.ap > 1;
    if (this.isSprinting) ctx.state.player.ap = Math.max(0, ctx.state.player.ap - dt * 9);

    const overloaded = ctx.state.player.carryWeight > ctx.state.player.maxCarryWeight;
    let target = this.isCrouching ? this.crouchSpeed : this.isSprinting ? this.sprintSpeed : this.walkSpeed;
    if (this.isAiming) target *= 0.55;
    if (overloaded) target *= 0.5;
    target *= legPenalty;

    // A Three.js camera looks down its local −Z, so at `rotation.y = yaw` its
    // world forward is (−sin yaw, 0, −cos yaw). The movement basis must match
    // that convention or W drives the player backwards relative to the view.
    // `right` is then cross(forward, up) directly — at yaw 0 that is +X, which
    // is correct, and the previous `.negate()` was compensating for the flipped
    // forward rather than being right on its own.
    this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    this._right.crossVectors(this._forward, UP).normalize();

    const wishX = this._right.x * move.x + this._forward.x * move.z;
    const wishZ = this._right.z * move.x + this._forward.z * move.z;
    const wishLen = Math.hypot(wishX, wishZ);

    const accel = this.isGrounded ? 52 : 52 * this.airControl;
    const friction = this.isGrounded ? 14 : 0.8;

    if (wishLen > 0.001) {
      this.velocity.x += (wishX / wishLen) * target * accel * dt;
      this.velocity.z += (wishZ / wishLen) * target * accel * dt;
    }

    // Horizontal damping + hard speed cap keeps diagonal strafing honest.
    const damp = Math.pow(0.5, friction * dt * 0.35);
    this.velocity.x *= wishLen > 0.001 ? Math.pow(0.5, dt * 1.2) : damp;
    this.velocity.z *= wishLen > 0.001 ? Math.pow(0.5, dt * 1.2) : damp;
    const hSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (hSpeed > target) {
      const k = target / hSpeed;
      this.velocity.x *= k;
      this.velocity.z *= k;
    }

    // Gravity + jump
    this.velocity.y += this.gravity * dt;
    if (this.canControl && input.pressed('jump') && this.isGrounded && ctx.state.player.ap > 12) {
      this.velocity.y = this.jumpVelocity * legPenalty;
      ctx.state.spendAp(12);
      this.isGrounded = false;
      ctx.bus.emit('player:jump');
    }

    const pos = this.object.position;
    const prevY = this.velocity.y;
    pos.x += this.velocity.x * dt;
    pos.z += this.velocity.z * dt;
    pos.y += this.velocity.y * dt;

    // World bounds — the wasteland is big but not infinite.
    const limit = ctx.get('world')?.halfExtent ?? 900;
    pos.x = clamp(pos.x, -limit, limit);
    pos.z = clamp(pos.z, -limit, limit);

    // Resolve against static geometry, then against the terrain heightfield.
    const res = ctx.collision.resolveCapsule(pos, this.radius, this.currentHeight);
    const ground = ctx.collision.heightAt(pos.x, pos.z);
    const wasGrounded = this.isGrounded;

    if (pos.y <= ground + 0.001) {
      pos.y = ground;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.isGrounded = true;
    } else if (res.grounded) {
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.isGrounded = true;
    } else {
      this.isGrounded = false;
    }

    if (!wasGrounded && this.isGrounded) {
      const impact = Math.min(1, Math.abs(prevY) / 16);
      this._landImpact = impact;
      this.addTrauma(impact * 0.35);
      ctx.bus.emit('player:land', { impact, position: pos });
      if (impact > 0.62) {
        ctx.state.damage((impact - 0.62) * 130, { limb: Math.random() < 0.5 ? 'leftLeg' : 'rightLeg', source: 'fall' });
      }
    }

    // Footsteps driven by distance travelled, not a timer — feels grounded.
    const travelled = Math.hypot(this.velocity.x, this.velocity.z) * dt;
    ctx.state.stats.distanceWalked += travelled;
    if (this.isGrounded && travelled > 0) {
      this._stepDistance += travelled;
      const stride = this.isCrouching ? 1.15 : this.isSprinting ? 2.05 : 1.62;
      if (this._stepDistance >= stride) {
        this._stepDistance = 0;
        ctx.bus.emit('player:footstep', {
          position: pos.clone(),
          surface: ctx.get('world')?.surfaceAt?.(pos.x, pos.z) ?? 'dirt',
          intensity: this.isSprinting ? 1 : this.isCrouching ? 0.35 : 0.7,
        });
      }
    }
  }

  // ------------------------------------------------------------------ stance

  _stance(ctx, dt) {
    const wantCrouch = this.canControl && ctx.input.action('crouch');
    if (wantCrouch !== this.isCrouching) {
      // Refuse to stand up under a low ceiling.
      if (!wantCrouch) {
        const head = this._tmp.copy(this.object.position);
        head.y += this.crouchHeight;
        const blocked = ctx.collision.raycast(head, UP, this.standHeight - this.crouchHeight + 0.1);
        if (!blocked) this.isCrouching = false;
      } else {
        this.isCrouching = true;
      }
      ctx.bus.emit('player:stance', { crouching: this.isCrouching });
    }

    const targetH = this.isCrouching ? this.crouchHeight : this.standHeight;
    this.currentHeight = lerp(this.currentHeight, targetH, 1 - Math.pow(0.0006, dt));
  }

  // ------------------------------------------------------------------ camera

  _applyCamera(ctx, dt, rawDt) {
    const cam = ctx.camera;
    const pos = this.object.position;

    const hSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    const moving = this.isGrounded && hSpeed > 0.35;

    // Layered bob: vertical at 2x the horizontal frequency = figure-eight gait.
    const bobSpeed = this.isSprinting ? 11.2 : this.isCrouching ? 5.0 : 7.6;
    if (moving) this._bob += rawDt * bobSpeed;
    const targetBob = moving ? clamp(hSpeed / this.sprintSpeed, 0, 1) : 0;
    this._bobAmount = lerp(this._bobAmount, targetBob, 1 - Math.pow(0.002, rawDt));
    const bobScale = this._bobAmount * (this.isAiming ? 0.22 : 1) * 0.045;

    const bobY = Math.sin(this._bob * 2) * bobScale;
    const bobX = Math.cos(this._bob) * bobScale * 1.35;
    const bobRoll = Math.cos(this._bob) * bobScale * 0.5;

    // Idle breathing so the frame is never perfectly static.
    this._breath += rawDt * 1.15;
    const breathY = Math.sin(this._breath) * 0.0075 * (1 - this._bobAmount);

    // Landing dip
    this._landImpact = Math.max(0, this._landImpact - rawDt * 3.4);
    const landDip = -this._landImpact * 0.22;

    // Strafe lean
    const strafe = this._right.dot(this._tmp.set(this.velocity.x, 0, this.velocity.z)) / (this.sprintSpeed);
    this._leanRoll = lerp(this._leanRoll, -strafe * 0.055, 1 - Math.pow(0.005, rawDt));

    // Trauma shake — squared falloff reads as an impulse, not a wobble.
    const t2 = this._trauma * this._trauma;
    const st = ctx.time.elapsed * 34;
    const shakeX = Math.sin(st * 1.7) * t2 * 0.055;
    const shakeY = Math.sin(st * 2.3 + 1.7) * t2 * 0.055;
    const shakeR = Math.sin(st * 1.3 + 3.1) * t2 * 0.05;

    const eyeY = pos.y + this.currentHeight + this.eyeOffset;
    this._eye.set(pos.x + this._right.x * bobX, eyeY + bobY + breathY + landDip, pos.z + this._right.z * bobX);
    cam.position.copy(this._eye);

    cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw + this._recoil.y + shakeX;
    cam.rotation.x = this.pitch + this._recoil.x + shakeY;
    cam.rotation.z = bobRoll + this._leanRoll + shakeR;

    // FOV breathes with sprint and clamps down when aiming.
    const baseFov = 68;
    const targetFov = this.isAiming ? 44 : this.isSprinting ? baseFov + 6.5 : baseFov;
    if (Math.abs(cam.fov - targetFov) > 0.01) {
      cam.fov = lerp(cam.fov, targetFov, 1 - Math.pow(0.002, rawDt));
      cam.updateProjectionMatrix();
    }

    ctx.viewCamera.position.copy(cam.position);
    ctx.viewCamera.rotation.copy(cam.rotation);
    ctx.viewCamera.fov = lerp(52, 40, (baseFov - cam.fov) / (baseFov - 44));
    ctx.viewCamera.updateProjectionMatrix();
  }
}

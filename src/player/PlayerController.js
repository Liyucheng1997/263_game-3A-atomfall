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

    this.walkSpeed = 4.6;
    this.sprintSpeed = 7.6;
    this.crouchSpeed = 2.3;
    /** Seconds to reach ~63% of a new ground velocity. Feel lives here. */
    this.accelTime = 0.055;
    this.stopTime = 0.045;
    this.airTime = 0.42;
    this.gravity = -21;
    this.fallGravity = -29;          // heavier on the way down: jumps feel shot, not floated
    this.jumpVelocity = 7.0;
    this.coyoteTime = 0.11;          // still counts as grounded just after a ledge
    this.jumpBuffer = 0.13;          // a press just before landing still jumps

    this._coyote = 0;
    this._jumpWant = 0;
    this._crouchToggle = false;
    /** Active slide: remaining seconds, and the direction it was thrown. */
    this._slide = 0;
    this._slideCd = 0;
    this._slideDir = new THREE.Vector3();
    /** Active mantle: { from, to, t, dur }. */
    this._mantle = null;
    this._stepOffset = 0;            // eye smoothing over steps and curbs
    this._lastFeetY = null;
    this._fire = 0;                  // recent trigger pull; breaks a sprint

    /** Player preferences, driven by the settings panel. */
    this.baseFov = 78;
    this.bobScale = 0.55;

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
    ctx.bus.on('combat:fire', () => { this._fire = 0.35; });
    ctx.bus.on('settings:changed', (s) => {
      if (s.fov) this.baseFov = s.fov;
      if (s.bob !== undefined) this.bobScale = s.bob;
    });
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
      get isSliding() { return this.__c._slide > 0; },
      get isMantling() { return !!this.__c._mantle; },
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
    this._mantle = null; this._slide = 0; this._stepOffset = 0; this._lastFeetY = null;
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

    ctx.state.regenAp(dt * (this.isSprinting ? 0.5 : 1));
  }

  // -------------------------------------------------------------------- look

  _look(ctx, rawDt) {
    const { dx, dy } = ctx.input.consumeLook();
    if (this.canLook && ctx.input.locked) {
      // Aiming down sights slows the turn rate, as it should.
      // Scaling by the ratio of view-plane sizes keeps hand travel per screen
      // distance constant, so aim muscle memory survives the zoom.
      const scale = this.isAiming
        ? Math.tan((ctx.camera.fov * Math.PI) / 360) / Math.tan((this.baseFov * Math.PI) / 360) * 0.92
        : 1;
      this.yaw -= dx * scale;
      this.pitch -= dy * scale;
      this.pitch = clamp(this.pitch, -Math.PI * 0.495, Math.PI * 0.495);
    }

    // Spring recoil back toward centre.
    // Integrated in time, not in frames: this used to add the impulse once per
    // rendered frame, so a 200 Hz monitor kicked three times as hard as a 60.
    const n = rawDt * 60;
    this._recoil.x += this._recoilVel.x * n;
    this._recoil.y += this._recoilVel.y * n;
    this._recoilVel.multiplyScalar(Math.pow(0.0008, rawDt));
    // Part of every kick is permanent, so sustained fire has to be fought down
    // with the mouse; the rest settles by itself.
    const keep = 0.30 * rawDt * 9;
    this.pitch = clamp(this.pitch + this._recoil.x * keep, -Math.PI * 0.495, Math.PI * 0.495);
    this.yaw += this._recoil.y * keep;
    this._recoil.multiplyScalar(Math.pow(0.0009, rawDt));

    this._trauma = Math.max(0, this._trauma - rawDt * 1.35);
  }

  // ------------------------------------------------------------------- move

  _move(ctx, dt) {
    const input = ctx.input;
    const move = this.canControl && input.locked ? input.moveVector() : { x: 0, z: 0 };

    const crippledLegs = Math.min(ctx.state.player.limbs.leftLeg, ctx.state.player.limbs.rightLeg);
    const legPenalty = lerp(0.45, 1, crippledLegs);

    this._fire = Math.max(0, this._fire - dt);
    this._slideCd = Math.max(0, this._slideCd - dt);
    if (this._mantle) { this._updateMantle(ctx, dt); return; }

    const trigger = input.locked && input.mouse.left;
    const wantsSprint = input.action('sprint') && move.z > 0.1 && !this.isAiming && !trigger && this._fire <= 0;
    // Sprinting stands you up; it never costs action points. AP belongs to V.A.T.S.
    if (wantsSprint && this.isCrouching && this._slide <= 0) this._crouchToggle = false;
    this.isSprinting = wantsSprint && !this.isCrouching && this._slide <= 0;

    const overloaded = ctx.state.player.carryWeight > ctx.state.player.maxCarryWeight;
    let target = this.isCrouching ? this.crouchSpeed : this.isSprinting ? this.sprintSpeed : this.walkSpeed;
    if (move.z < -0.1) target *= 0.82;
    if (this.isAiming) target *= 0.62;
    if (overloaded) target *= 0.65;
    target *= legPenalty;

    // A Three.js camera looks down its local −Z, so at `rotation.y = yaw` its
    // world forward is (−sin yaw, 0, −cos yaw). The movement basis must match
    // that convention or W drives the player backwards relative to the view.
    this._forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    this._right.crossVectors(this._forward, UP).normalize();

    let wishX = (this._right.x * move.x + this._forward.x * move.z) * target;
    let wishZ = (this._right.z * move.x + this._forward.z * move.z) * target;
    const moving = Math.abs(move.x) + Math.abs(move.z) > 0.01;

    // Uphill costs, downhill pays — a little.
    if (moving && this.isGrounded) {
      const nr = ctx.collision.normalAt(this.object.position.x, this.object.position.z, this._tmp);
      const grade = (nr.x * wishX + nr.z * wishZ) / Math.max(0.01, target);
      const k = clamp(1 + grade * 0.55, 0.55, 1.12);
      wishX *= k; wishZ *= k;
    }

    if (this._slide > 0) {
      // Slide: committed direction, bleeding speed, steerable by a hair.
      this._slide -= dt;
      const nr = ctx.collision.normalAt(this.object.position.x, this.object.position.z, this._tmp);
      const down = nr.x * this._slideDir.x + nr.z * this._slideDir.z;
      this._slideDir.addScaledVector(this._right, move.x * dt * 1.1).normalize();
      const speed = Math.max(this.crouchSpeed, Math.hypot(this.velocity.x, this.velocity.z) - (6.8 - down * 26) * dt);
      this.velocity.x = this._slideDir.x * speed;
      this.velocity.z = this._slideDir.z * speed;
      if (down > 0.12) this._slide = Math.max(this._slide, 0.12);
      if (speed <= this.crouchSpeed + 0.1 || !this.isGrounded) this._slide = 0;
    } else {
      // Exponential approach to the wished velocity: same response at any
      // frame rate, no terminal overshoot, stops where you let go.
      const tau = this.isGrounded ? (moving ? this.accelTime : this.stopTime) : this.airTime;
      const k = 1 - Math.exp(-dt / tau);
      if (this.isGrounded || moving) {
        this.velocity.x += (wishX - this.velocity.x) * k;
        this.velocity.z += (wishZ - this.velocity.z) * k;
      }
    }

    // Jump: buffered on the way down, forgiven just after an edge, and free.
    this._coyote = this.isGrounded ? this.coyoteTime : Math.max(0, this._coyote - dt);
    this._jumpWant = this.canControl && input.pressed('jump') ? this.jumpBuffer : Math.max(0, this._jumpWant - dt);
    if (this._jumpWant > 0 && move.z > -0.1 && this._tryMantle(ctx)) { this._jumpWant = 0; return; }
    if (this._jumpWant > 0 && this._coyote > 0) {
      this.velocity.y = this.jumpVelocity * lerp(0.75, 1, legPenalty);
      this._jumpWant = 0; this._coyote = 0;
      this.isGrounded = false;
      this._crouchToggle = false;
      this._slide = 0;
      ctx.bus.emit('player:jump');
    }
    this.velocity.y += (this.velocity.y < 0 ? this.fallGravity : this.gravity) * dt;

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

    // Stick to the ground walking downhill instead of skipping off every bump.
    const snap = wasGrounded && this.velocity.y <= 0 && pos.y - ground < 0.34 && !res.grounded;
    if (pos.y <= ground + 0.001 || snap) {
      pos.y = ground;
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.isGrounded = true;
    } else if (res.grounded) {
      if (this.velocity.y < 0) this.velocity.y = 0;
      this.isGrounded = true;
    } else {
      this.isGrounded = false;
    }

    // Curbs and rubble: feet snap, eyes glide.
    if (this._lastFeetY !== null && this.isGrounded && wasGrounded) {
      const step = pos.y - this._lastFeetY;
      if (Math.abs(step) > 0.10 && Math.abs(step) < 0.7) this._stepOffset -= step;
    }
    this._lastFeetY = pos.y;

    // Airborne into a ledge at chest height: climb it without being asked twice.
    if (!this.isGrounded && move.z > 0.4 && this.velocity.y < 2.5) this._tryMantle(ctx);

    if (!wasGrounded && this.isGrounded) {
      const impact = Math.min(1, Math.abs(prevY) / 21);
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

  /**
   * Ledge climb. Finds the nearest obstacle ahead whose top is between knee and
   * overhead, checks there is room to stand on it, and carries the body up in
   * a third of a second. Half of what makes a ruin fun is going over it.
   */
  _tryMantle(ctx) {
    if (this._mantle || !this.canControl) return false;
    const pos = this.object.position, f = this._forward;
    let best = null;
    for (const { box } of ctx.collision.nearby(pos.x + f.x, pos.z + f.z, 1.6)) {
      const top = box.max.y - pos.y;
      if (top < 0.6 || top > 2.15) continue;
      const px = pos.x + f.x * 0.95, pz = pos.z + f.z * 0.95;
      if (px < box.min.x - 0.12 || px > box.max.x + 0.12 || pz < box.min.z - 0.12 || pz > box.max.z + 0.12) continue;
      if (!best || box.max.y > best) best = box.max.y;
    }
    if (best === null) return false;
    const tx = pos.x + f.x * 1.15, tz = pos.z + f.z * 1.15;
    for (const { box } of ctx.collision.nearby(tx, tz, 0.6)) {
      if (box.max.y <= best + 0.05 || box.min.y > best + 1.15) continue;
      if (tx > box.min.x - 0.3 && tx < box.max.x + 0.3 && tz > box.min.z - 0.3 && tz < box.max.z + 0.3) return false;
    }
    const rise = best - pos.y;
    this._mantle = { from: pos.clone(), to: new THREE.Vector3(tx, best + 0.02, tz), t: 0, dur: 0.24 + rise * 0.13, rise };
    this.velocity.set(0, 0, 0);
    this._slide = 0;
    ctx.bus.emit('player:mantle', { height: rise });
    ctx.bus.emit('player:footstep', { position: pos.clone(), surface: 'rubble', intensity: 0.8 });
    return true;
  }

  _updateMantle(ctx, dt) {
    const m = this._mantle;
    m.t = Math.min(1, m.t + dt / m.dur);
    // Up first, then over.
    const up = 1 - (1 - Math.min(1, m.t / 0.72)) ** 2.2, over = clamp((m.t - 0.32) / 0.68, 0, 1) ** 1.5;
    const p = this.object.position;
    p.set(lerp(m.from.x, m.to.x, over), lerp(m.from.y, m.to.y, up), lerp(m.from.z, m.to.z, over));
    this._lastFeetY = null;
    this._stepOffset = 0;
    this.isGrounded = false;
    if (m.t >= 1) {
      this._mantle = null;
      this.isGrounded = true;
      this.velocity.copy(this._forward).multiplyScalar(this.walkSpeed * 0.7);
      ctx.bus.emit('player:land', { impact: 0.12, position: p });
    }
  }

  _stance(ctx, dt) {
    // C toggles. Never Ctrl: Ctrl+W closes the tab, and W is how you walk.
    if (this.canControl && ctx.input.pressed('crouch')) {
      const speed = Math.hypot(this.velocity.x, this.velocity.z);
      if (this.isSprinting && this.isGrounded && this._slideCd <= 0 && speed > this.walkSpeed) {
        this._slide = 0.85;
        this._slideCd = 0.9;
        this._slideDir.set(this.velocity.x, 0, this.velocity.z).normalize();
        const boost = Math.min(speed * 1.28, 10.4);
        this.velocity.x = this._slideDir.x * boost;
        this.velocity.z = this._slideDir.z * boost;
        this._crouchToggle = true;
        this.isSprinting = false;
        ctx.bus.emit('player:slide', { position: this.object.position });
        this.addTrauma(0.10);
      } else this._crouchToggle = !this._crouchToggle;
    }
    const wantCrouch = this._crouchToggle || this._slide > 0;
    if (wantCrouch !== this.isCrouching) {
      // Refuse to stand up under a low ceiling.
      if (!wantCrouch) {
        const head = this._tmp.copy(this.object.position);
        head.y += this.crouchHeight;
        const blocked = ctx.collision.raycast(head, UP, this.standHeight - this.crouchHeight + 0.1);
        if (!blocked) this.isCrouching = false;
        else this._crouchToggle = true;
      } else {
        this.isCrouching = true;
      }
      ctx.bus.emit('player:stance', { crouching: this.isCrouching });
    }

    const targetH = this.isCrouching ? this.crouchHeight : this.standHeight;
    this.currentHeight = lerp(this.currentHeight, targetH, 1 - Math.exp(-dt / 0.075));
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
    const bobScale = this._bobAmount * (this.isAiming ? 0.15 : 1) * 0.045 * this.bobScale;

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
    const mantleTilt = this._mantle ? Math.sin(this._mantle.t * Math.PI) : 0;
    this._leanRoll = lerp(this._leanRoll, -strafe * 0.022 + (this._slide > 0 ? 0.045 : 0) + mantleTilt * 0.05, 1 - Math.pow(0.005, rawDt));

    // Trauma shake — squared falloff reads as an impulse, not a wobble.
    const t2 = this._trauma * this._trauma;
    const st = ctx.time.elapsed * 34;
    const shakeX = Math.sin(st * 1.7) * t2 * 0.055;
    const shakeY = Math.sin(st * 2.3 + 1.7) * t2 * 0.055;
    const shakeR = Math.sin(st * 1.3 + 3.1) * t2 * 0.05;

    this._stepOffset *= Math.exp(-rawDt / 0.07);
    const eyeY = pos.y + this.currentHeight + this.eyeOffset;
    this._eye.set(pos.x + this._right.x * bobX, eyeY + bobY + breathY + landDip + this._stepOffset, pos.z + this._right.z * bobX);
    cam.position.copy(this._eye);

    cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw + this._recoil.y + shakeX;
    cam.rotation.x = this.pitch + this._recoil.x + shakeY - mantleTilt * 0.10;
    cam.rotation.z = bobRoll + this._leanRoll + shakeR;

    // FOV breathes with sprint and clamps down when aiming.
    const baseFov = this.baseFov;
    const aimFov = clamp(baseFov * 0.70, 40, 66);
    const targetFov = this.isAiming ? aimFov : this._slide > 0 ? baseFov + 9 : this.isSprinting ? baseFov + 6 : baseFov;
    if (Math.abs(cam.fov - targetFov) > 0.01) {
      cam.fov = lerp(cam.fov, targetFov, 1 - Math.exp(-rawDt / (this.isAiming ? 0.055 : 0.10)));
      cam.updateProjectionMatrix();
    }

    ctx.viewCamera.position.copy(cam.position);
    ctx.viewCamera.rotation.copy(cam.rotation);
    ctx.viewCamera.fov = lerp(52, 40, clamp((baseFov - cam.fov) / (baseFov - aimFov), 0, 1));
    ctx.viewCamera.updateProjectionMatrix();
  }
}

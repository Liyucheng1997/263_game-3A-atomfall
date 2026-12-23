import * as THREE from 'three';

/**
 * Conversation framing.
 *
 * When a conversation opens the camera eases off the player's eye line and
 * settles into a three-quarter portrait of whoever is talking — close enough
 * that a face fills the frame, angled enough that it doesn't read as a mugshot,
 * with a very slow drift so the shot is never mechanically still.
 *
 * The blend is computed against whatever pose the player controller wrote this
 * frame, so no state has to be stashed and restored: at blend 0 the director is
 * mathematically invisible. It runs in `lateUpdate`, after the controller.
 */
export class CameraDirector {
  constructor(ctx) {
    this.ctx = ctx;
    // Lights exist from boot at intensity 0: adding one mid-conversation would
    // change the light count and recompile every material in view.
    this._ensureLight();
    this.active = false;
    this.blend = 0;
    this.speed = 2.9;

    this.target = new THREE.Vector3();      // head position we frame on
    this.subjectYaw = 0;                    // which way the subject faces

    this._framedPos = new THREE.Vector3();
    this._freePos = new THREE.Vector3();
    this._freeQuat = new THREE.Quaternion();
    this._framedQuat = new THREE.Quaternion();
    this._look = new THREE.Matrix4();
    this._up = new THREE.Vector3(0, 1, 0);
    this._toPlayer = new THREE.Vector3();
    this._side = new THREE.Vector3();
    this._anchor = new THREE.Vector3();
    this._offset = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._clear = 1;
    this.subject = null;
    this._subjectHits = null;
    this._naturalFov = 68;
    this._drift = 0;
    this._portraitFov = 42;
  }

  /** @param {THREE.Vector3} headPos world-space head of the speaker */
  focus(headPos, { fov = 42, distance = 1.95, subject = null, hitboxes = null } = {}) {
    this.target.copy(headPos);
    this._portraitFov = fov;
    this._distance = distance;
    this.subject = subject;
    // ENTITIES parents a rig's limb volumes to `collision.raycastGroup`, not to
    // the rig — so they are not in the subject's parent chain and the scene
    // graph test below cannot see them. Keep them as an explicit set.
    this._subjectHits = null;
    if (hitboxes && hitboxes.length) {
      this._subjectHits = new Set();
      for (const h of hitboxes) if (h?.mesh) this._subjectHits.add(h.mesh);
    }
    if (!this.active) {
      this._naturalFov = this.ctx.camera.fov;
      // Freeze the shot's axis at open time so the framing does not swim when
      // the player's own look direction is still settling.
      this._toPlayer.copy(this.ctx.camera.position).sub(headPos);
      this._toPlayer.y = 0;
      if (this._toPlayer.lengthSq() < 1e-4) this._toPlayer.set(0, 0, 1);
      this._toPlayer.normalize();
      this._clear = 1;
    }
    this.active = true;
  }

  /**
   * A single conversation key light.
   *
   * Twenty years after the bombs the wasteland is lit by one hard low sun and
   * not much else, which is correct for a vista and useless for a face: stand
   * anyone in front of a wall and they read as a silhouette. This is the
   * practical fix every game with a dialogue camera uses — a small warm lamp
   * on the camera's shoulder, alive only while someone is talking.
   *
   * It casts no shadows, so it costs nothing against the project's
   * three-shadow-caster budget (CONTRACTS §6) and adds no draw calls.
   */
  _ensureLight() {
    if (this.key) return this.key;
    this.key = new THREE.PointLight(0xffe0b4, 0, 7.5, 2);
    this.key.castShadow = false;
    this.key.name = 'dialogue:keyLight';
    this.ctx.scene.add(this.key);
    this.fill = new THREE.PointLight(0x9fc3d8, 0, 6.5, 2);
    this.fill.castShadow = false;
    this.fill.name = 'dialogue:fillLight';
    this.ctx.scene.add(this.fill);
    return this.key;
  }

  release() { this.active = false; }

  /**
   * Fraction of `offset` the camera may travel before it hits something.
   *
   * Cast from the subject's head outward; a hit clamps us to just short of it,
   * with a floor so we never end up inside the person we're talking to. Held
   * on a slow follow so a passer-by crossing the ray doesn't snap the shot.
   */
  _clearDistance(offset) {
    const len = offset.length();
    if (len < 1e-4) return 1;
    this._dir.copy(offset).divideScalar(len);
    let allowed = 1;
    // The ray starts inside the person we are framing, so their own hitboxes
    // are the first thing it finds. Skipping the subject's tree is the whole
    // trick — without it the shot clamps to arm's length and you spend the
    // conversation looking at an unlit shoulder.
    const hit = this.ctx.collision?.raycast?.(
      this.target, this._dir, len + 0.28, (h) => !this._isSubject(h.object)
    );
    if (hit) allowed = Math.max(0.42, (hit.distance - 0.28) / len);
    // Ease toward the new limit; snap in fast, drift back out slowly.
    const k = allowed < this._clear ? 0.5 : 0.06;
    this._clear += (allowed - this._clear) * k;
    return this._clear;
  }

  _isSubject(obj) {
    if (!obj) return false;
    if (this._subjectHits && this._subjectHits.has(obj)) return true;
    if (!this.subject) return false;
    for (let o = obj; o; o = o.parent) if (o === this.subject) return true;
    return false;
  }

  /** Re-aim mid-conversation (a second speaker cuts in, the subject moves). */
  retarget(headPos) { this.target.copy(headPos); }

  update(rawDt) {
    const goal = this.active ? 1 : 0;
    const k = 1 - Math.pow(0.0009, rawDt * this.speed * 0.35);
    this.blend += (goal - this.blend) * k;
    if (this.blend < 0.0015) {
      this.blend = 0;
      if (this.key) { this.key.intensity = 0; this.fill.intensity = 0; }
      if (!this.active) this._naturalFov = this.ctx.camera.fov;
      return;
    }
    this._drift += rawDt;

    const cam = this.ctx.camera;
    this._freePos.copy(cam.position);
    this._freeQuat.copy(cam.quaternion);

    // Three-quarter: back off along the player-facing axis, then swing a little
    // to the subject's left and lift slightly above their eye line.
    this._side.crossVectors(this._up, this._toPlayer).normalize();
    const swing = 0.44 + Math.sin(this._drift * 0.21) * 0.045;
    const wanted = this._distance ?? 1.95;

    // Compose the full offset once, then pull the camera in along it until it
    // is clear of geometry. Without this the shot happily sets up inside a
    // wall, an overpass pier or a shipping container and the player spends the
    // whole conversation looking at the inside of a polygon.
    this._offset.set(0, 0, 0)
      .addScaledVector(this._toPlayer, wanted)
      .addScaledVector(this._side, swing)
      .addScaledVector(this._up, 0.10 + Math.sin(this._drift * 0.29) * 0.014);

    const dist = this._clearDistance(this._offset);
    this._framedPos.copy(this.target).addScaledVector(this._offset, dist);

    this._anchor.copy(this.target).addScaledVector(this._up, -0.16);
    this._look.lookAt(this._framedPos, this._anchor, this._up);
    this._framedQuat.setFromRotationMatrix(this._look);

    const e = smoothstep(this.blend);
    cam.position.lerpVectors(this._freePos, this._framedPos, e);
    cam.quaternion.slerpQuaternions(this._freeQuat, this._framedQuat, e);
    cam.rotation.setFromQuaternion(cam.quaternion, 'YXZ');

    const fov = this._naturalFov + (this._portraitFov - this._naturalFov) * e;
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }

    // Key light rides just off the camera's shoulder, aimed across the face;
    // a cooler fill on the far side stops the shadow side going to pure black.
    this._ensureLight();
    const lift = e * 2.35;
    this.key.position.copy(this._framedPos)
      .addScaledVector(this._side, 0.55)
      .addScaledVector(this._up, 0.42);
    this.key.intensity = lift;
    this.fill.position.copy(this.target)
      .addScaledVector(this._side, -1.5)
      .addScaledVector(this._toPlayer, 0.5)
      .addScaledVector(this._up, 0.25);
    this.fill.intensity = e * 0.7;

    // Keep the viewmodel pass glued to the framed camera so a first-person
    // weapon does not get left standing where the player's body is.
    const vc = this.ctx.viewCamera;
    vc.position.copy(cam.position);
    vc.quaternion.copy(cam.quaternion);
    vc.rotation.setFromQuaternion(vc.quaternion, 'YXZ');
  }

  dispose() {
    if (this.key) { this.ctx.scene.remove(this.key); this.key.dispose?.(); this.key = null; }
    if (this.fill) { this.ctx.scene.remove(this.fill); this.fill.dispose?.(); this.fill = null; }
  }
}

function smoothstep(t) { return t * t * (3 - 2 * t); }

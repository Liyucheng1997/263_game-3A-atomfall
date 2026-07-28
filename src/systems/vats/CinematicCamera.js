import * as THREE from 'three';

/**
 * The V.A.T.S. camera rig.
 *
 * Rules of the rig, in the order they matter:
 *
 *  1. **Cut on the shot, never between them.** A new angle is chosen and
 *     snapped into place on the exact frame the trigger is pulled. Everything
 *     in between is one continuous move.
 *  2. **Every move eases.** A shot is a dolly from A to B on an
 *     ease-in-out-sine over the whole beat. Nothing whips, nothing arrives.
 *  3. **Both bodies in frame.** The over-shoulder, hero and profile setups are
 *     all solved from the shooter-target axis so the shooter's silhouette and
 *     the target are composed together. Only the impact setup drops the
 *     shooter, and only because the limb is the subject.
 *  4. **Never clip.** Every solved position is swept back along the ray from
 *     its pivot and floored above the terrain.
 *  5. **Blend home.** Coming out of V.A.T.S. is a 450ms ease back onto the
 *     player's own eye, never a cut.
 *
 * The rig owns `ctx.camera` only between `begin()` and `end()`, and writes the
 * transform in `lateUpdate`, after the player controller has had its say.
 */

const UP = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

export const SETUPS = ['overShoulder', 'heroLow', 'profile', 'impactTight'];

const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class CinematicCamera {
  constructor() {
    this.active = false;
    this.setup = 'overShoulder';

    this._from = new THREE.Vector3();
    this._to = new THREE.Vector3();
    this._pos = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._pivot = new THREE.Vector3();

    this._fwd = new THREE.Vector3();
    this._side = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this._dir = new THREE.Vector3();

    this._fovFrom = 46;
    this._fovTo = 46;
    this.fov = 46;

    this._t = 0;
    this._dur = 1;
    this._roll = 0;
    this._rollTo = 0;
    this._noise = Math.random() * 100;
    this._side3 = 1;

    /** Live subject the rig tracks; the ragdoll keeps moving under the lens. */
    this._trackObject = null;
    this._trackOffset = new THREE.Vector3();

    // blend-home state
    this._blend = 0;
    this._blendDur = 0.45;
    this._blendFromPos = new THREE.Vector3();
    this._blendFromQuat = new THREE.Quaternion();
    this._quat = new THREE.Quaternion();
    this._solveQuat = new THREE.Quaternion();
    this._rollQuat = new THREE.Quaternion();
    /**
     * `Matrix4.lookAt`, not `Object3D.lookAt`. The Object3D helper points an
     * object's **+Z** at the target; a camera looks down **−Z**, so using it
     * here aims the rig 180 degrees away from the action.
     */
    this._m = new THREE.Matrix4();

    this._lastSetup = null;
    this._shotIndex = 0;
  }

  begin() {
    this.active = true;
    this._blend = 0;
    this._shotIndex = 0;
    this._lastSetup = null;
  }

  end() {
    this.active = false;
    this._trackObject = null;
  }

  /** Start the 450ms ease back onto the player's own camera. */
  startBlendHome(camera, seconds = 0.45) {
    this._blendFromPos.copy(camera.position);
    this._blendFromQuat.copy(camera.quaternion);
    this._blendDur = seconds;
    this._blend = 1e-6;
  }

  get blending() { return this._blend > 0; }

  /**
   * Cut to a new angle. Called on the frame a shot fires.
   *
   * @param {object} o
   * @param {THREE.Vector3} o.shooter    shooter eye position
   * @param {THREE.Vector3} o.target     the limb being shot
   * @param {number} o.duration          seconds (unscaled) the move spans
   * @param {string} [o.prefer]          force a setup
   * @param {THREE.Object3D} [o.track]   object to keep framed as it moves
   */
  cutTo(ctx, o) {
    const shooter = o.shooter;
    const target = o.target;

    this._fwd.copy(target).sub(shooter);
    const span = Math.max(0.8, this._fwd.length());
    this._fwd.divideScalar(span);
    this._side.crossVectors(this._fwd, UP);
    if (this._side.lengthSq() < 1e-5) this._side.set(1, 0, 0);
    this._side.normalize();

    let setup = o.prefer ?? this._pickSetup(span);
    this._lastSetup = setup;
    this.setup = setup;

    // Alternate which side of the axis we sit on so consecutive cuts read as
    // two cameras covering the action, not one camera hopping about.
    this._side3 = (this._shotIndex++ % 2 === 0) ? 1 : -1;
    const s = this._side3;

    this._trackObject = o.track ?? null;
    this._pivot.copy(target);

    switch (setup) {
      case 'overShoulder': {
        this._from.copy(shooter)
          .addScaledVector(this._fwd, -1.45)
          .addScaledVector(this._side, 0.66 * s)
          .addScaledVector(UP, 0.38);
        this._to.copy(shooter)
          .addScaledVector(this._fwd, -1.10)
          .addScaledVector(this._side, 0.86 * s)
          .addScaledVector(UP, 0.30);
        this._lookTarget.copy(target).addScaledVector(this._fwd, -span * 0.30);
        this._fovFrom = 52; this._fovTo = 47;
        this._rollTo = -0.020 * s;
        this._pivot.copy(shooter);
        break;
      }
      case 'heroLow': {
        this._tmp.copy(shooter).lerp(target, 0.62);
        const floor = Math.min(shooter.y, target.y);
        this._from.copy(this._tmp)
          .addScaledVector(this._side, 2.75 * s)
          .addScaledVector(this._fwd, -0.35);
        this._from.y = floor - 0.62;
        this._to.copy(this._tmp)
          .addScaledVector(this._side, 2.15 * s)
          .addScaledVector(this._fwd, 0.30);
        this._to.y = floor - 0.34;
        this._lookTarget.copy(target).addScaledVector(UP, 0.12);
        this._fovFrom = 41; this._fovTo = 38;
        this._rollTo = 0.034 * s;
        break;
      }
      case 'profile': {
        this._tmp.copy(shooter).lerp(target, 0.5);
        this._from.copy(this._tmp)
          .addScaledVector(this._side, 3.6 * s)
          .addScaledVector(UP, 0.95)
          .addScaledVector(this._fwd, -0.9);
        this._to.copy(this._tmp)
          .addScaledVector(this._side, 3.1 * s)
          .addScaledVector(UP, 0.72)
          .addScaledVector(this._fwd, 0.9);
        this._lookTarget.copy(this._tmp).addScaledVector(UP, 0.25);
        this._fovFrom = 50; this._fovTo = 46;
        this._rollTo = -0.014 * s;
        break;
      }
      case 'impactTight':
      default: {
        this._from.copy(target)
          .addScaledVector(this._side, 1.02 * s)
          .addScaledVector(this._fwd, -0.62)
          .addScaledVector(UP, 0.30);
        this._to.copy(target)
          .addScaledVector(this._side, 0.74 * s)
          .addScaledVector(this._fwd, -0.34)
          .addScaledVector(UP, 0.16);
        this._lookTarget.copy(target);
        this._fovFrom = 36; this._fovTo = 32;
        this._rollTo = 0.026 * s;
        break;
      }
    }

    if (o.track) {
      this._trackOffset.copy(this._lookTarget).sub(o.track.getWorldPosition(this._tmp2));
    }

    this._sweep(ctx, this._from);
    this._sweep(ctx, this._to);
    this._floor(ctx, this._from);
    this._floor(ctx, this._to);

    this._t = 0;
    this._dur = Math.max(0.12, o.duration ?? 0.75);
    this._roll = this._rollTo;
    this._look.copy(this._lookTarget);
    this._pos.copy(this._from);
    this.fov = this._fovFrom;
  }

  /**
   * The kill cam: a slow push-in that orbits ~20 degrees around the body while
   * it falls. It is a separate solve because it tracks a moving ragdoll and has
   * to stay legible while the subject is tumbling.
   */
  killCam(ctx, { shooter, target, track, duration = 1.2 }) {
    this._fwd.copy(target).sub(shooter);
    if (this._fwd.lengthSq() < 1e-5) this._fwd.set(0, 0, -1);
    this._fwd.normalize();
    this._side.crossVectors(this._fwd, UP).normalize();
    const s = this._side3;

    this.setup = 'killcam';
    this._trackObject = track ?? null;
    this._pivot.copy(target);

    this._from.copy(target)
      .addScaledVector(this._side, 2.05 * s)
      .addScaledVector(this._fwd, -1.55)
      .addScaledVector(UP, 0.95);
    this._to.copy(target)
      .addScaledVector(this._side, 0.86 * s)
      .addScaledVector(this._fwd, -0.92)
      .addScaledVector(UP, 0.34);

    this._lookTarget.copy(target);
    if (track) this._trackOffset.copy(target).sub(track.getWorldPosition(this._tmp2));

    this._sweep(ctx, this._from);
    this._sweep(ctx, this._to);
    this._floor(ctx, this._from);
    this._floor(ctx, this._to);

    this._fovFrom = 40; this._fovTo = 30;
    this._rollTo = 0.045 * s;
    this._t = 0;
    this._dur = Math.max(0.4, duration);
    this._pos.copy(this._from);
    this.fov = this._fovFrom;
  }

  /**
   * Write the rig transform onto the camera. `homePos`/`homeQuat` are the
   * player's own camera for the blend home.
   */
  apply(ctx, rawDt, homePos, homeQuat) {
    const cam = ctx.camera;
    this._t = Math.min(1, this._t + rawDt / this._dur);
    const u = easeInOutSine(this._t);

    // Track a moving subject so a ragdoll never slides out of frame.
    if (this._trackObject) {
      this._trackObject.getWorldPosition(this._tmp2).add(this._trackOffset);
      this._lookTarget.lerp(this._tmp2, 1 - Math.pow(0.0006, rawDt));
    }

    this._pos.copy(this._from).lerp(this._to, u);

    // Handheld: two out-of-phase sines, tiny, so the frame breathes without
    // reading as camera shake.
    this._noise += rawDt;
    const n = this._noise;
    this._pos.x += Math.sin(n * 1.31) * 0.012 + Math.sin(n * 0.47) * 0.008;
    this._pos.y += Math.sin(n * 1.07 + 1.9) * 0.010;
    this._pos.z += Math.cos(n * 1.19 + 0.6) * 0.012;

    this._look.lerp(this._lookTarget, 1 - Math.pow(0.0015, rawDt));
    this.fov = this._fovFrom + (this._fovTo - this._fovFrom) * u;

    this._m.lookAt(this._pos, this._look, UP);
    this._solveQuat.setFromRotationMatrix(this._m);
    this._rollQuat.setFromAxisAngle(Z_AXIS, this._roll + Math.sin(n * 0.83) * 0.004);
    this._solveQuat.multiply(this._rollQuat);

    if (this._blend > 0) {
      // Ease home: position and orientation land exactly on the player's eye.
      this._blend = Math.min(this._blendDur, this._blend + rawDt);
      const b = easeInOutCubic(this._blend / this._blendDur);
      cam.position.copy(this._blendFromPos).lerp(homePos, b);
      this._quat.copy(this._blendFromQuat).slerp(homeQuat, b);
      cam.quaternion.copy(this._quat);
      const targetFov = 68;
      cam.fov = this.fov + (targetFov - this.fov) * b;
      cam.updateProjectionMatrix();
      if (this._blend >= this._blendDur) {
        this._blend = 0;
        this.active = false;
        return true;                       // rig released
      }
      return false;
    }

    cam.position.copy(this._pos);
    cam.quaternion.copy(this._solveQuat);
    if (Math.abs(cam.fov - this.fov) > 0.01) {
      cam.fov = this.fov;
      cam.updateProjectionMatrix();
    }
    return false;
  }

  // ------------------------------------------------------------------ solves

  _pickSetup(span) {
    // Tight spaces cannot hold a 3.5m profile shot; pick from what fits.
    const pool = span < 4
      ? ['overShoulder', 'impactTight', 'heroLow']
      : SETUPS;
    let pick = pool[(this._shotIndex + 1) % pool.length];
    if (pick === this._lastSetup) pick = pool[(this._shotIndex + 2) % pool.length];
    return pick;
  }

  /** Pull a solved position back toward its pivot if geometry is in the way. */
  _sweep(ctx, pos) {
    const col = ctx.collision;
    if (!col?.raycast) return pos;
    this._dir.copy(pos).sub(this._pivot);
    const dist = this._dir.length();
    if (dist < 0.05) return pos;
    this._dir.divideScalar(dist);
    let hit = null;
    try { hit = col.raycast(this._pivot, this._dir, dist + 0.25, null); } catch { hit = null; }
    if (hit && hit.distance < dist) {
      pos.copy(this._pivot).addScaledVector(this._dir, Math.max(0.45, hit.distance - 0.22));
    }
    return pos;
  }

  _floor(ctx, pos) {
    let g = 0;
    try { g = ctx.collision?.heightAt?.(pos.x, pos.z) ?? 0; } catch { g = 0; }
    if (pos.y < g + 0.28) pos.y = g + 0.28;
    return pos;
  }
}

export { easeInOutSine, easeInOutCubic, easeOutCubic, clamp as cineClamp };

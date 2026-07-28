import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/Noise.js';
import { basisQuat, setWorldQuat, solveTwoBone } from './IK.js';

/**
 * Procedural, layered animation. There are no clips anywhere in this project.
 *
 * Every frame the pose is rebuilt from scratch:
 *
 *   1. bind reset
 *   2. posture      — constant archetype lean (ghoul hunch, brute shoulders)
 *   3. locomotion   — gait driven by *distance travelled*, not by a timer, so
 *                     the stride always matches the ground speed
 *   4. additive     — breathing, flinch, recoil, reload, melee, limp, stagger
 *   5. IK           — foot planting on the heightfield, head look-at, arm aim
 *
 * Step 3 plus foot planting in step 5 is what removes skating; without both,
 * characters glide like they are on ice and the whole thing reads as fake.
 * Beyond 40m the IK pass is dropped (LOD 1) and beyond 70m the gait runs at a
 * third rate (LOD 2), which is invisible at that distance and nearly free.
 */

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _hip = new THREE.Vector3();
const _fk = new THREE.Vector3();
const _target = new THREE.Vector3();
const _knee = new THREE.Vector3();
const _end = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _nrm = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _rq = new THREE.Quaternion();
const _local = new THREE.Vector3();
const _chestInv = new THREE.Quaternion();
const _chestQ = new THREE.Quaternion();

function rot(bone, x, y, z) {
  if (!bone) return;
  _e.set(x, y, z);
  _rq.setFromEuler(_e);
  bone.quaternion.multiply(_rq);
}

function worldQuatOf(obj, out) {
  return out.setFromRotationMatrix(obj.matrixWorld);
}

export class Animator {
  constructor(rig, def) {
    this.rig = rig;
    this.def = def;
    this.kind = rig.spec.kindId;
    this.bones = rig.bones;
    this.spec = rig.spec;

    this.bindQ = this.bones.map((b) => b.quaternion.clone());
    this.bindP = this.bones.map((b) => b.position.clone());

    const B = (n) => rig.boneByName.get(n) ?? null;
    this.B = {
      pelvis: B('pelvis'), spine1: B('spine1'), spine2: B('spine2'), spine3: B('spine3'),
      neck: B('neck'), head: B('head'), tail: B('tail'), thruster: B('thruster'),
    };
    this.pelvisIndex = 0;

    this.legs = [];
    this.arms = [];
    if (this.kind === 'humanoid' || this.kind === 'dog') {
      const pairs = this.kind === 'humanoid'
        ? [['R', 'thighR', 'shinR', 'footR', 0], ['L', 'thighL', 'shinL', 'footL', Math.PI]]
        : [['R', 'thighR', 'shinR', 'footR', 0], ['L', 'thighL', 'shinL', 'footL', Math.PI],
           ['FR', 'upperArmR', 'foreArmR', 'handR', Math.PI], ['FL', 'upperArmL', 'foreArmL', 'handL', 0]];
      for (const [side, a, b, c, off] of pairs) {
        const ja = this.spec.get(a), jb = this.spec.get(b), jc = this.spec.get(c);
        if (!ja || !jb || !jc) continue;
        this.legs.push({
          side, offset: off,
          thigh: B(a), shin: B(b), foot: B(c),
          thighLen: ja.length, shinLen: jb.length,
          ankleH: jc.pos.y,
          limb: ja.limb,
          plant: new THREE.Vector3(), planted: false, stance: 0, wasStance: false,
        });
      }
      if (this.kind === 'humanoid') {
        for (const side of ['R', 'L']) {
          this.arms.push({
            side,
            upper: B(`upperArm${side}`), fore: B(`foreArm${side}`), hand: B(`hand${side}`),
            upperLen: this.spec.get(`upperArm${side}`).length,
            foreLen: this.spec.get(`foreArm${side}`).length,
            limb: side === 'R' ? 'rightArm' : 'leftArm',
          });
        }
      }
    }

    this.phase = Math.random();
    this.idleT = Math.random() * 10;
    this.gait = 0;
    this.pelvisDrop = 0;
    this.leanX = 0;
    this.leanZ = 0;
    this.turnBlend = 0;
    this.crouchBlend = 0;
    this.slump = 0;

    // additive impulses
    this.flinchT = 0; this.flinchDur = 0.42; this.flinchX = 0; this.flinchZ = 0; this.flinchPower = 0;
    this.recoilT = 0; this.recoilPower = 0;
    this.reloadT = 0;
    this.meleeT = 0; this.meleeSide = 'R';
    this.staggerT = 0;
    this.hover = Math.random() * 6.283;
    this.spin = 0;
    this.limpR = 0; this.limpL = 0;
  }

  reset() {
    for (let i = 0; i < this.bones.length; i++) {
      this.bones[i].position.copy(this.bindP[i]);
      this.bones[i].quaternion.copy(this.bindQ[i]);
      this.bones[i].scale.set(1, 1, 1);
    }
  }

  // ------------------------------------------------------------- impulses

  flinch(power, worldDirX, worldDirZ, yaw) {
    const s = Math.sin(-yaw), c = Math.cos(-yaw);
    this.flinchX = worldDirX * c - worldDirZ * s;
    this.flinchZ = worldDirX * s + worldDirZ * c;
    this.flinchPower = Math.min(1, power);
    this.flinchT = this.flinchDur;
    if (power > 0.55) this.staggerT = 0.5;
  }

  recoil(power = 1) { this.recoilT = 0.24; this.recoilPower = power; }
  reload() { this.reloadT = 1.5; }
  melee(side = 'R') { this.meleeT = 0.62; this.meleeSide = side; }

  // ---------------------------------------------------------------- main

  update(entity, env, dt, lod) {
    this.reset();
    this.idleT += dt;

    const speed = entity.speed;
    const runSpeed = Math.max(0.6, this.def.speed?.run ?? 4);
    const norm = clamp(speed / runSpeed, 0, 1.6);
    this.gait = lerp(this.gait, norm, 1 - Math.pow(0.0007, dt));

    const strideBase = (this.def.stride ?? 1.65) * (this.spec.metrics?.S ?? 1);
    const stride = strideBase * (0.72 + 0.42 * clamp(norm, 0, 1.4));
    if (speed > 0.03) this.phase += (speed * dt) / Math.max(0.3, stride);
    else {
      // turn-in-place shuffle keeps idle characters from being statues
      const turn = Math.abs(entity.yawRate ?? 0);
      this.phase += turn * dt * 0.26;
    }
    this.phase %= 1;

    this.crouchBlend = lerp(this.crouchBlend, entity.crouching ? 1 : 0, 1 - Math.pow(0.002, dt));
    this.slump = lerp(this.slump, entity.dormant ? 1 : 0, 1 - Math.pow(0.004, dt));

    const legs = entity.limbCondition;
    if (legs) {
      this.limpR = lerp(this.limpR, legs.rightLeg <= 0 ? 1 : 0, 1 - Math.pow(0.01, dt));
      this.limpL = lerp(this.limpL, legs.leftLeg <= 0 ? 1 : 0, 1 - Math.pow(0.01, dt));
    }

    this.flinchT = Math.max(0, this.flinchT - dt);
    this.recoilT = Math.max(0, this.recoilT - dt);
    this.reloadT = Math.max(0, this.reloadT - dt);
    this.meleeT = Math.max(0, this.meleeT - dt);
    this.staggerT = Math.max(0, this.staggerT - dt);

    switch (this.kind) {
      case 'humanoid': this._humanoid(entity, dt); break;
      case 'dog': this._dog(entity, dt); break;
      case 'roach': this._roach(entity, dt); break;
      case 'eyebot': this._eyebot(entity, dt); break;
      case 'turret': this._turret(entity, dt); break;
      default: break;
    }

    if (lod === 0 && env && this.kind !== 'eyebot' && this.kind !== 'turret') {
      this.rig.root.updateMatrixWorld(true);
      this._footIK(entity, env, dt);
    }
    if (lod === 0 && this.kind === 'humanoid') {
      this.rig.root.updateMatrixWorld(true);
      if (entity.aiming && entity.aimPoint) this._armAim(entity);
    }
  }

  // ------------------------------------------------------------ humanoid

  _humanoid(entity, dt) {
    const B = this.B;
    // a named look (RigFactory `def.looks`) may carry its own constant lean
    const post = this.spec.posture ?? this.def.rig.posture ?? {};
    const amp = clamp(this.gait, 0, 1.35);
    const p = this.phase * Math.PI * 2;
    const crouch = this.crouchBlend;
    const slump = this.slump;

    // --- posture (constant archetype lean) ------------------------------
    const hunch = (post.hunch ?? 0) + slump * 0.95 + crouch * 0.28;
    rot(B.pelvis, (post.pelvisTilt ?? 0) + slump * 0.25, 0, 0);
    rot(B.spine1, hunch * 0.34 + amp * 0.06, 0, 0);
    rot(B.spine2, hunch * 0.36 + amp * 0.05, 0, 0);
    rot(B.spine3, hunch * 0.30 + amp * 0.04, 0, 0);
    // the head levels itself against the hunch, but only partly — a ghoul
    // stares up from under its brow, it does not crane its neck backwards
    rot(B.neck, -hunch * 0.24 + (post.headForward ?? 0), 0, 0);
    rot(B.head, -hunch * 0.20, 0, 0);
    if (post.shoulderDrop) {
      rot(this.rig.boneByName.get('clavR'), 0, 0, -post.shoulderDrop);
      rot(this.rig.boneByName.get('clavL'), 0, 0, post.shoulderDrop);
    }

    // --- idle breathing / weight shift ---------------------------------
    const idleAmt = 1 - clamp(amp * 2.2, 0, 1);
    const breath = Math.sin(this.idleT * (1.15 + (this.def.breathRate ?? 0))) * 0.5 + 0.5;
    rot(B.spine2, idleAmt * (0.018 + breath * 0.026), 0, 0);
    rot(B.spine3, idleAmt * -0.012 * breath, 0, 0);
    const shift = Math.sin(this.idleT * 0.31) * idleAmt;
    rot(B.pelvis, 0, shift * 0.035, shift * 0.03);
    rot(B.head, idleAmt * Math.sin(this.idleT * 0.73 + 1.2) * 0.05,
      idleAmt * Math.sin(this.idleT * 0.41) * 0.13, 0);

    // --- gait ------------------------------------------------------------
    const legSwing = 0.62 * amp;
    const kneeAmp = 1.25 * amp;
    for (const leg of this.legs) {
      const lp = p + leg.offset;
      const limp = leg.limb === 'rightLeg' ? this.limpR : this.limpL;
      const swing = Math.sin(lp) * legSwing * (1 - limp * 0.55);
      const flex = Math.max(0, -Math.sin(lp + 0.62)) * kneeAmp + 0.06 + crouch * 0.85 + slump * 0.7 + limp * 0.45;
      rot(leg.thigh, swing - crouch * 0.55 - slump * 0.35, 0, 0);
      rot(leg.shin, -flex, 0, 0);
      rot(leg.foot, -swing * 0.42 + flex * 0.36 + crouch * 0.18, 0, 0);
      leg.gaitPhase = lp;
    }

    // pelvis bob + counter-rotation
    const bob = -Math.abs(Math.sin(p)) * 0.055 * amp * (this.spec.metrics?.S ?? 1);
    const crouchDrop = -crouch * 0.34 * (this.spec.metrics?.S ?? 1);
    B.pelvis.position.y = this.bindP[0].y + bob + crouchDrop + this.pelvisDrop
      - slump * 0.45 * (this.spec.metrics?.S ?? 1);
    rot(B.pelvis, 0, -Math.sin(p) * 0.11 * amp, Math.cos(p) * 0.05 * amp);
    rot(B.spine3, 0, Math.sin(p) * 0.14 * amp, 0);

    // arms counter-swing
    const armAmp = 0.78 * amp;
    for (const arm of this.arms) {
      const ap = p + (arm.side === 'R' ? Math.PI : 0);
      const swing = Math.sin(ap) * armAmp;
      const elbow = 0.22 + Math.max(0, Math.sin(ap)) * 0.42 * amp + crouch * 0.3 + slump * 0.55;
      rot(arm.upper, swing, 0, (arm.side === 'R' ? -1 : 1) * (0.06 + amp * 0.1 + slump * 0.25));
      rot(arm.fore, elbow, 0, 0);
      rot(arm.hand, 0, 0, 0);
    }

    // --- additive: flinch / stagger / recoil / reload / melee -----------
    if (this.flinchT > 0) {
      const k = this.flinchT / this.flinchDur;
      const e = k * k * this.flinchPower;
      rot(B.spine1, -this.flinchZ * e * 0.5, 0, this.flinchX * e * 0.42);
      rot(B.spine2, -this.flinchZ * e * 0.42, 0, this.flinchX * e * 0.34);
      rot(B.neck, -this.flinchZ * e * 0.5, this.flinchX * e * 0.4, 0);
      rot(B.head, -this.flinchZ * e * 0.4, this.flinchX * e * 0.3, 0);
      for (const arm of this.arms) rot(arm.upper, -e * 0.5, 0, 0);
    }
    if (this.staggerT > 0) {
      const k = this.staggerT / 0.5;
      const w = Math.sin(k * Math.PI) * this.flinchPower;
      rot(B.pelvis, -this.flinchZ * w * 0.2, 0, this.flinchX * w * 0.18);
      B.pelvis.position.y -= w * 0.06;
    }
    if (this.recoilT > 0) {
      const k = this.recoilT / 0.24;
      const e = k * k * this.recoilPower;
      rot(B.spine3, -e * 0.14, 0, 0);
      for (const arm of this.arms) rot(arm.upper, -e * 0.30, 0, 0);
      rot(this.arms[0]?.fore, e * 0.24, 0, 0);
    }
    if (this.reloadT > 0) {
      const k = 1 - this.reloadT / 1.5;
      const s = Math.sin(k * Math.PI);
      const wob = Math.sin(k * Math.PI * 3);
      const left = this.arms.find((a) => a.side === 'L');
      const right = this.arms.find((a) => a.side === 'R');
      rot(left?.upper, s * 0.7, 0, s * 0.35);
      rot(left?.fore, s * 1.15 + wob * 0.2, 0, 0);
      rot(right?.fore, s * 0.35, 0, 0);
      rot(B.neck, s * 0.22, 0, 0);
    }
    if (this.meleeT > 0) {
      const k = 1 - this.meleeT / 0.62;
      // 0-0.45 wind up, 0.45-0.7 strike, then recover
      const wind = smoothstep(0, 0.45, k);
      const strike = smoothstep(0.45, 0.68, k);
      const rec = smoothstep(0.68, 1, k);
      const s = (wind - strike * 1.9 + rec * 0.9);
      const arm = this.arms.find((a) => a.side === this.meleeSide) ?? this.arms[0];
      const sign = this.meleeSide === 'R' ? 1 : -1;
      rot(arm?.upper, -s * 1.6, 0, -sign * (0.5 - strike * 0.9));
      rot(arm?.fore, Math.max(0, 1.4 - strike * 2.4), 0, 0);
      rot(B.spine2, 0, -sign * s * 0.55, 0);
      rot(B.spine3, 0, -sign * s * 0.4, 0);
      rot(B.pelvis, 0, -sign * s * 0.18, 0);
    }

    // --- head look-at ---------------------------------------------------
    if (entity.lookTarget && this.slump < 0.5) {
      this._lookAt(entity.lookTarget, entity, 0.35, 0.65);
    }
  }

  _lookAt(target, entity, neckW, headW) {
    const chest = this.B.spine3 ?? this.B.spine2;
    if (!chest || !this.B.head) return;
    chest.updateMatrixWorld(true);
    worldQuatOf(chest, _chestQ);
    _chestInv.copy(_chestQ).invert();
    _v1.setFromMatrixPosition(this.B.head.matrixWorld);
    _local.copy(target).sub(_v1);
    const d = _local.length();
    if (d < 0.05) return;
    _local.divideScalar(d).applyQuaternion(_chestInv);
    let yaw = Math.atan2(_local.x, _local.z);
    let pitch = -Math.asin(clamp(_local.y, -1, 1));
    if (Math.abs(yaw) > 2.1) return;              // behind — do not snap the neck
    yaw = clamp(yaw, -1.25, 1.25);
    pitch = clamp(pitch, -0.7, 0.55);
    rot(this.B.neck, pitch * neckW, yaw * neckW, 0);
    rot(this.B.head, pitch * headW, yaw * headW, 0);
  }

  // ------------------------------------------------------------ foot IK

  _footIK(entity, env, dt) {
    const fwd = _fwd.set(Math.sin(entity.yaw), 0, Math.cos(entity.yaw));
    let maxExcess = 0;
    const idle = this.gait < 0.06;

    for (const leg of this.legs) {
      if (entity.limbSevered && entity.limbSevered[leg.limb]) continue;
      _hip.setFromMatrixPosition(leg.thigh.matrixWorld);
      _fk.setFromMatrixPosition(leg.foot.matrixWorld);

      const stance = idle ? 1 : clamp(-Math.cos(leg.gaitPhase ?? 0) * 2.6, 0, 1);
      const entering = stance > 0.35 && !leg.wasStance;
      if (entering || !leg.planted) {
        leg.plant.set(_fk.x, 0, _fk.z);
        leg.planted = true;
      }
      leg.wasStance = stance > 0.35;

      let tx = lerp(_fk.x, leg.plant.x, stance);
      let tz = lerp(_fk.z, leg.plant.z, stance);
      // if the body has outrun the planted foot, let it go rather than stretch
      const dx = tx - _hip.x, dz = tz - _hip.z;
      const reach = (leg.thighLen + leg.shinLen);
      if (dx * dx + dz * dz > reach * reach * 0.82) {
        leg.planted = false;
        tx = _fk.x; tz = _fk.z;
      }

      const gy = env.heightAt(tx, tz);
      const ty = Math.max(gy + leg.ankleH, Math.min(_fk.y, gy + leg.ankleH + 0.9));
      _target.set(tx, ty, tz);

      const need = _target.distanceTo(_hip) - reach * 0.985;
      if (need > maxExcess) maxExcess = need;

      _pole.copy(fwd);
      if (this.kind === 'dog' && (leg.side === 'FR' || leg.side === 'FL')) _pole.negate();
      solveTwoBone(_hip, _target, leg.thighLen, leg.shinLen, _pole, _knee, _end);

      _dir.copy(_knee).sub(_hip);
      basisQuat(_dir, fwd, _q1);
      setWorldQuat(leg.thigh, _q1);
      leg.thigh.updateMatrixWorld(true);

      _dir.copy(_end).sub(_knee);
      basisQuat(_dir, fwd, _q1);
      setWorldQuat(leg.shin, _q1);
      leg.shin.updateMatrixWorld(true);

      if (stance > 0.02 && leg.foot) {
        env.normalAt(_end.x, _end.z, _nrm);
        if (_nrm.lengthSq() < 0.2) _nrm.set(0, 1, 0);
        _v2.copy(fwd).addScaledVector(_nrm, -fwd.dot(_nrm));
        if (_v2.lengthSq() > 1e-6) {
          _v2.normalize();
          basisQuat(_v2, _nrm, _q1);
          worldQuatOf(leg.foot, _q2);
          _q2.slerp(_q1, stance * 0.85);
          setWorldQuat(leg.foot, _q2);
          leg.foot.updateMatrixWorld(true);
        }
      }
    }

    const targetDrop = -clamp(maxExcess, 0, 0.5);
    this.pelvisDrop = lerp(this.pelvisDrop, targetDrop, 1 - Math.pow(0.0001, dt));
  }

  // ------------------------------------------------------------- arm aim

  _armAim(entity) {
    const arm = this.arms.find((a) => a.side === 'R');
    if (!arm || (entity.limbSevered && entity.limbSevered.rightArm)) return;
    _hip.setFromMatrixPosition(arm.upper.matrixWorld);
    _dir.copy(entity.aimPoint).sub(_hip);
    const d = _dir.length();
    if (d < 0.2) return;
    _dir.divideScalar(d);
    const reach = (arm.upperLen + arm.foreLen) * 0.94;
    _target.copy(_hip).addScaledVector(_dir, reach);
    _fwd.set(Math.sin(entity.yaw), 0, Math.cos(entity.yaw));
    _pole.set(0, -1, 0).addScaledVector(_fwd, -0.55);
    _pole.x += Math.sin(entity.yaw + Math.PI * 0.5) * 0.35;
    _pole.z += Math.cos(entity.yaw + Math.PI * 0.5) * 0.35;

    solveTwoBone(_hip, _target, arm.upperLen, arm.foreLen, _pole, _knee, _end);
    _v3.copy(_knee).sub(_hip);
    basisQuat(_v3, _fwd, _q1);
    setWorldQuat(arm.upper, _q1);
    arm.upper.updateMatrixWorld(true);
    _v3.copy(_end).sub(_knee);
    basisQuat(_v3, _fwd, _q1);
    setWorldQuat(arm.fore, _q1);
    arm.fore.updateMatrixWorld(true);

    // support hand comes across to the fore-grip
    const left = this.arms.find((a) => a.side === 'L');
    if (left && !(entity.limbSevered && entity.limbSevered.leftArm)) {
      _hip.setFromMatrixPosition(left.upper.matrixWorld);
      _target.copy(_end).addScaledVector(_dir, 0.12);
      _pole.set(0, -1, 0).addScaledVector(_fwd, -0.3);
      solveTwoBone(_hip, _target, left.upperLen, left.foreLen, _pole, _knee, _v1);
      _v3.copy(_knee).sub(_hip);
      basisQuat(_v3, _fwd, _q1);
      setWorldQuat(left.upper, _q1);
      left.upper.updateMatrixWorld(true);
      _v3.copy(_v1).sub(_knee);
      basisQuat(_v3, _fwd, _q1);
      setWorldQuat(left.fore, _q1);
      left.fore.updateMatrixWorld(true);
    }
  }

  // ----------------------------------------------------------------- dog

  _dog(entity, dt) {
    const B = this.B;
    const amp = clamp(this.gait, 0, 1.4);
    const p = this.phase * Math.PI * 2;
    rot(B.pelvis, 0.02 + Math.sin(p * 2) * 0.05 * amp, 0, 0);
    rot(B.spine1, Math.sin(p * 2 + 0.6) * 0.07 * amp, Math.sin(p) * 0.06 * amp, 0);
    rot(B.spine2, Math.sin(p * 2 + 1.1) * 0.06 * amp, Math.sin(p) * 0.05 * amp, 0);
    rot(B.neck, -0.15 - amp * 0.18 + Math.sin(p * 2) * 0.05, 0, 0);
    rot(B.head, 0.10 + amp * 0.1, 0, 0);
    if (B.tail) rot(B.tail, -0.3 + Math.sin(this.idleT * 5.5) * 0.12, Math.sin(this.idleT * 7.2) * 0.35 * (0.3 + amp), 0);

    for (const leg of this.legs) {
      const lp = p + leg.offset;
      const swing = Math.sin(lp) * 0.75 * amp;
      const flex = Math.max(0, -Math.sin(lp + 0.7)) * 1.1 * amp + 0.35;
      const front = leg.side === 'FR' || leg.side === 'FL';
      rot(leg.thigh, swing, 0, 0);
      rot(leg.shin, front ? flex : -flex, 0, 0);
      rot(leg.foot, front ? -flex * 0.5 : flex * 0.5, 0, 0);
      leg.gaitPhase = lp;
    }
    B.pelvis.position.y = this.bindP[0].y + this.pelvisDrop - Math.abs(Math.sin(p)) * 0.03 * amp;
    if (this.flinchT > 0) {
      const k = this.flinchT / this.flinchDur;
      rot(B.spine1, -this.flinchZ * k * 0.4, this.flinchX * k * 0.4, 0);
    }
    if (this.meleeT > 0) {
      const k = 1 - this.meleeT / 0.62;
      const s = Math.sin(k * Math.PI);
      rot(B.neck, -s * 0.5, 0, 0);
      rot(B.head, -s * 0.6, 0, 0);
    }
    if (entity.lookTarget) this._lookAt(entity.lookTarget, entity, 0.4, 0.55);
  }

  // --------------------------------------------------------------- roach

  _roach(entity, dt) {
    const B = this.B;
    const amp = clamp(this.gait, 0.15, 1.6);
    const p = this.phase * Math.PI * 2 * 3;
    rot(B.pelvis, Math.sin(p * 0.5) * 0.05, Math.sin(p * 0.33) * 0.12, Math.sin(p) * 0.06 * amp);
    rot(B.spine1, 0, Math.sin(p * 0.5 + 1) * 0.1 * amp, 0);
    for (const s of ['R', 'L']) {
      for (let k = 0; k < 3; k++) {
        const bone = this.rig.boneByName.get(`leg${s}${k}`);
        if (!bone) continue;
        const tri = ((k + (s === 'R' ? 0 : 1)) % 2) * Math.PI;
        const a = Math.sin(p + tri) * 0.55 * amp;
        rot(bone, a, 0, Math.max(0, Math.cos(p + tri)) * 0.4 * amp);
      }
    }
    for (const n of ['antennaR', 'antennaL']) {
      const bone = this.rig.boneByName.get(n);
      rot(bone, Math.sin(this.idleT * 6 + (n === 'antennaR' ? 0 : 1.6)) * 0.25, 0,
        Math.cos(this.idleT * 5 + 0.7) * 0.2);
    }
    B.pelvis.position.y = this.bindP[0].y + Math.abs(Math.sin(p)) * 0.012 * amp;
  }

  // -------------------------------------------------------------- eyebot

  _eyebot(entity, dt) {
    const B = this.B;
    this.hover += dt * 1.6;
    const bobY = Math.sin(this.hover) * 0.075 + Math.sin(this.hover * 2.3) * 0.025;
    B.pelvis.position.y = this.bindP[0].y + bobY;
    const tilt = clamp(entity.speed * 0.09, 0, 0.32);
    rot(B.pelvis, tilt, Math.sin(this.hover * 0.7) * 0.09, Math.sin(this.hover * 0.53) * 0.07);
    this.spin += dt * (0.6 + entity.speed * 0.2);
    for (const n of ['armA', 'armB', 'armC']) {
      const bone = this.rig.boneByName.get(n);
      const tip = this.rig.boneByName.get(`${n}Tip`);
      const k = n === 'armA' ? 0 : n === 'armB' ? 2.1 : 4.2;
      rot(bone, Math.sin(this.spin + k) * 0.16, 0, Math.cos(this.spin * 0.8 + k) * 0.12);
      rot(tip, Math.sin(this.spin * 1.3 + k) * 0.2, 0, 0);
    }
    if (B.thruster) rot(B.thruster, Math.sin(this.hover * 3) * 0.05, this.spin * 2, 0);
    if (entity.lookTarget && B.head) {
      _v1.setFromMatrixPosition(B.pelvis.matrixWorld);
      _local.copy(entity.lookTarget).sub(_v1).normalize();
      const yaw = Math.atan2(_local.x, _local.z) - entity.yaw;
      rot(B.head, -Math.asin(clamp(_local.y, -1, 1)) * 0.8, clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -1.1, 1.1), 0);
    }
    if (this.flinchT > 0) {
      const k = this.flinchT / this.flinchDur;
      rot(B.pelvis, -this.flinchZ * k * 0.5, 0, this.flinchX * k * 0.5);
    }
  }

  // -------------------------------------------------------------- turret

  _turret(entity, dt) {
    const B = this.B;
    const yawTo = entity.turretYaw ?? 0;
    const pitchTo = entity.turretPitch ?? 0;
    rot(B.pelvis, 0, yawTo, 0);
    rot(B.spine1, 0, 0, 0);
    if (B.head) rot(B.head, pitchTo, 0, 0);
    const kick = this.recoilT > 0 ? (this.recoilT / 0.24) ** 2 : 0;
    for (const n of ['barrelR', 'barrelL']) {
      const i = this.spec.index(n);
      const bone = this.bones[i];
      if (bone) bone.position.y = this.bindP[i].y - kick * 0.07;
    }
    if (B.head) rot(B.head, -kick * 0.08, 0, 0);
    rot(B.spine1, Math.sin(this.idleT * 2.1) * 0.008, 0, 0);
  }
}

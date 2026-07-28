import * as THREE from 'three';
import { clamp } from '../../core/Noise.js';

/**
 * Inverse-kinematics helpers shared by the animator.
 *
 * Every bone in ATOMFALL is authored with local +Y running down the bone and
 * local +Z pointing along the character's forward, so "aim this bone at that
 * point" is just a basis construction — no per-rig special cases.
 */

const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const _d = new THREE.Vector3();
const _perp = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _pq = new THREE.Quaternion();
const _iq = new THREE.Quaternion();

/** Quaternion whose local +Y is `dir` and local +Z is as close to `front` as possible. */
export function basisQuat(dir, front, out) {
  _y.copy(dir);
  const len = _y.length();
  if (len < 1e-6) return out.identity();
  _y.divideScalar(len);
  _z.copy(front);
  if (Math.abs(_z.dot(_y)) > 0.94) _z.set(0, 1, 0);
  if (Math.abs(_z.dot(_y)) > 0.94) _z.set(1, 0, 0);
  _z.addScaledVector(_y, -_z.dot(_y));
  if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1);
  _z.normalize();
  _x.crossVectors(_y, _z).normalize();
  _m.makeBasis(_x, _y, _z);
  return out.setFromRotationMatrix(_m);
}

/** Write a world-space orientation onto a bone by cancelling its parent. */
export function setWorldQuat(bone, worldQuat) {
  if (!bone.parent) { bone.quaternion.copy(worldQuat); return; }
  bone.parent.getWorldQuaternion(_pq);
  _iq.copy(_pq).invert();
  bone.quaternion.copy(_iq).multiply(worldQuat);
}

/**
 * Analytic two-bone IK. Returns the joint (knee/elbow) position in `outKnee`
 * and the clamped end-effector position in `outEnd`. `pole` biases which way
 * the joint folds — forward for knees, backward-and-out for elbows.
 */
export function solveTwoBone(root, target, l1, l2, pole, outKnee, outEnd) {
  _d.copy(target).sub(root);
  let dist = _d.length();
  const min = Math.abs(l1 - l2) + 1e-3;
  const max = l1 + l2 - 1e-3;
  if (dist < 1e-5) { _d.set(0, -1, 0); dist = min; }
  else _d.divideScalar(dist);
  const cd = clamp(dist, min, max);
  outEnd.copy(root).addScaledVector(_d, cd);

  _perp.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_perp.lengthSq() < 1e-8) {
    _perp.set(_d.z, 0, -_d.x);
    if (_perp.lengthSq() < 1e-8) _perp.set(0, 0, 1);
  }
  _perp.normalize();

  const cosA = clamp((l1 * l1 + cd * cd - l2 * l2) / (2 * l1 * cd), -1, 1);
  const a = Math.acos(cosA);
  outKnee.copy(root)
    .addScaledVector(_d, Math.cos(a) * l1)
    .addScaledVector(_perp, Math.sin(a) * l1);
  return outKnee;
}

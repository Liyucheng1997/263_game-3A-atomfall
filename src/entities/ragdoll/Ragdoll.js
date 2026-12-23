import * as THREE from 'three';
import { clamp } from '../../core/Noise.js';
import { basisQuat } from '../anim/IK.js';

/**
 * Verlet particle-and-constraint ragdoll.
 *
 * One particle per skeleton joint, distance constraints for every bone, a
 * stiff brace lattice across the torso so the spine cannot fold like a noodle,
 * and hinge-plane limits so elbows and knees only bend the way they should.
 * The killing blow's impulse is injected into the particles nearest the hit
 * limb, which is why a shotgun to the chest throws a raider off his feet and a
 * leg shot just drops him.
 *
 * The three rules that keep this from turning into spaghetti:
 *   - clamp per-substep displacement (nothing may move more than ~18cm/step)
 *   - fixed 1/60 substeps, at most three per frame
 *   - eight constraint iterations, then sleep the whole body once it settles
 *
 * Once asleep the body is left exactly where it lies as a persistent corpse.
 */

const GRAVITY = -19.5;
/** What an impulse pushes against, kg. A rifle hit (120) is a 2 m/s shove. */
const BODY_MASS = 52;
const SUBSTEP = 1 / 60;
const ITERATIONS = 8;
const MAX_STEP = 0.19;

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _up = new THREE.Vector3();
const _right = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _pq = new THREE.Quaternion();
const _iq = new THREE.Quaternion();
const _m = new THREE.Matrix4();

export class Ragdoll {
  /** @param {object} spec compiled skeleton spec */
  constructor(spec) {
    this.spec = spec;
    const bones = spec.bones;
    this.boneCount = bones.length;

    // particle index per bone origin; leaf bones also get a tip particle
    this.tipOf = new Int16Array(bones.length).fill(-1);
    let n = bones.length;
    for (let i = 0; i < bones.length; i++) {
      if (bones[i].aimChild < 0) { this.tipOf[i] = n++; }
    }
    this.count = n;

    this.pos = new Float32Array(n * 3);
    this.prev = new Float32Array(n * 3);
    this.radius = new Float32Array(n);
    this.invMass = new Float32Array(n);
    this.rest = new Float32Array(n * 3);   // bind-space layout, for activation

    for (let i = 0; i < bones.length; i++) {
      const b = bones[i];
      this.radius[i] = clamp(b.radius * 0.85, 0.05, 0.3);
      this.invMass[i] = b.pin ? 0 : 1 / Math.max(0.2, b.mass);
      this.rest[i * 3] = b.pos.x; this.rest[i * 3 + 1] = b.pos.y; this.rest[i * 3 + 2] = b.pos.z;
      const t = this.tipOf[i];
      if (t >= 0) {
        this.radius[t] = clamp(b.radius * 0.7, 0.04, 0.24);
        this.invMass[t] = b.pin ? 0 : 1 / Math.max(0.15, b.mass * 0.6);
        this.rest[t * 3] = b.tip.x; this.rest[t * 3 + 1] = b.tip.y; this.rest[t * 3 + 2] = b.tip.z;
      }
    }

    /** @type {Array<{a:number,b:number,rest:number,stiff:number,min:number,max:number}>} */
    this.links = [];
    const link = (a, b, stiff = 1, minK = 1, maxK = 1) => {
      if (a < 0 || b < 0 || a >= n || b >= n) return;
      const d = Math.hypot(
        this.rest[a * 3] - this.rest[b * 3],
        this.rest[a * 3 + 1] - this.rest[b * 3 + 1],
        this.rest[a * 3 + 2] - this.rest[b * 3 + 2]
      );
      this.links.push({ a, b, rest: d, stiff, min: d * minK, max: d * maxK });
    };
    this.link = link;

    for (let i = 0; i < bones.length; i++) {
      const b = bones[i];
      if (b.parent >= 0) link(b.parent, i, 1);
      if (this.tipOf[i] >= 0) link(i, this.tipOf[i], 1);
    }

    // brace lattice — the torso behaves as a near-rigid shell
    const ix = (name) => spec.index(name);
    const braces = [
      ['pelvis', 'spine2'], ['spine1', 'spine3'], ['spine2', 'neck'], ['spine3', 'head'],
      ['clavR', 'clavL'], ['clavR', 'pelvis'], ['clavL', 'pelvis'],
      ['clavR', 'spine1'], ['clavL', 'spine1'], ['thighR', 'thighL'],
      ['thighR', 'spine1'], ['thighL', 'spine1'], ['pelvis', 'head'],
      ['pelvis', 'spine3'],
    ];
    for (const [x, y] of braces) {
      const a = ix(x), c = ix(y);
      if (a >= 0 && c >= 0) link(a, c, 0.55);
    }

    // hinge planes: joint must stay on one side of the parent-child line
    this.hinges = [];
    const hinge = (a, b, c, sign) => {
      const ia = ix(a), ib = ix(b), ic = ix(c);
      if (ia < 0 || ib < 0 || ic < 0) return;
      this.hinges.push({ a: ia, b: ib, c: ic, sign });
    };
    if (spec.kindId === 'humanoid') {
      hinge('thighR', 'shinR', 'footR', 1);
      hinge('thighL', 'shinL', 'footL', 1);
      hinge('upperArmR', 'foreArmR', 'handR', -1);
      hinge('upperArmL', 'foreArmL', 'handL', -1);
    } else if (spec.kindId === 'dog') {
      hinge('thighR', 'shinR', 'footR', -1);
      hinge('thighL', 'shinL', 'footL', -1);
      hinge('upperArmR', 'foreArmR', 'handR', 1);
      hinge('upperArmL', 'foreArmL', 'handL', 1);
    }

    this.iPelvis = ix('pelvis');
    this.iSpine3 = ix('spine3') >= 0 ? ix('spine3') : ix('spine1');
    this.iClavR = ix('clavR'); this.iClavL = ix('clavL');
    this.iThighR = ix('thighR'); this.iThighL = ix('thighL');

    this.twist = new Int16Array(bones.length * 2).fill(-1);
    const setTwist = (name, a, b) => {
      const i = ix(name);
      if (i < 0 || a < 0 || b < 0) return;
      this.twist[i * 2] = a; this.twist[i * 2 + 1] = b;
    };
    setTwist('pelvis', this.iThighL, this.iThighR);
    setTwist('spine1', this.iThighL, this.iThighR);
    setTwist('spine2', this.iClavL, this.iClavR);
    setTwist('spine3', this.iClavL, this.iClavR);
    setTwist('neck', this.iClavL, this.iClavR);
    setTwist('head', this.iClavL, this.iClavR);

    this.active = false;
    this.sleeping = false;
    this._accum = 0;
    this._still = 0;
    this._age = 0;
    this._worldQ = [];
    for (let i = 0; i < bones.length; i++) this._worldQ.push(new THREE.Quaternion());
    this._meshInv = new THREE.Matrix4();
    this._meshQ = new THREE.Quaternion();
    this._scale = 1;
    this.severed = null;
  }

  /** Snapshot the live pose into particles and hand over to physics. */
  activate(rig, impulse, limbHint, severed) {
    const bones = rig.bones;
    rig.root.updateMatrixWorld(true);
    for (let i = 0; i < this.boneCount; i++) {
      _v.setFromMatrixPosition(bones[i].matrixWorld);
      this.pos[i * 3] = _v.x; this.pos[i * 3 + 1] = _v.y; this.pos[i * 3 + 2] = _v.z;
      const t = this.tipOf[i];
      if (t >= 0) {
        const sp = this.spec.bones[i];
        _dir.set(0, sp.length, 0).applyMatrix4(bones[i].matrixWorld);
        this.pos[t * 3] = _dir.x; this.pos[t * 3 + 1] = _dir.y; this.pos[t * 3 + 2] = _dir.z;
      }
    }
    this.prev.set(this.pos);

    this._meshInv.copy(rig.mesh.matrixWorld).invert();
    this._meshQ.setFromRotationMatrix(rig.mesh.matrixWorld);
    this.severed = severed ?? null;

    if (impulse) this.addImpulse(impulse, limbHint, 1);

    // a small random spin so two bodies never fall identically
    for (let i = 0; i < this.count; i++) {
      if (this.invMass[i] === 0) continue;
      this.prev[i * 3] -= (Math.random() - 0.5) * 0.012;
      this.prev[i * 3 + 1] -= (Math.random() - 0.5) * 0.006;
      this.prev[i * 3 + 2] -= (Math.random() - 0.5) * 0.012;
    }

    this.active = true;
    this.sleeping = false;
    this._still = 0;
    this._accum = 0;
    this._age = 0;
  }

  /** Inject velocity. `limbHint` concentrates it where the shot landed. */
  addImpulse(impulse, limbHint, scale = 1) {
    const dt = SUBSTEP;
    for (let i = 0; i < this.boneCount; i++) {
      if (this.invMass[i] === 0) continue;
      const b = this.spec.bones[i];
      // Shared out over the whole body. Dividing by each bone's own mass gave
      // hands and feet 20 m/s and they towed the corpse over the horizon.
      const w = !limbHint ? 1 : b.limb === limbHint ? 1.9 : 0.8;
      const k = w * scale * dt / BODY_MASS;
      const vx = clamp(impulse.x * k, -0.55, 0.55);
      const vy = clamp(impulse.y * k, -0.55, 0.55);
      const vz = clamp(impulse.z * k, -0.55, 0.55);
      this.prev[i * 3] -= vx; this.prev[i * 3 + 1] -= vy; this.prev[i * 3 + 2] -= vz;
      const t = this.tipOf[i];
      if (t >= 0) {
        this.prev[t * 3] -= vx; this.prev[t * 3 + 1] -= vy; this.prev[t * 3 + 2] -= vz;
      }
    }
    this.sleeping = false;
    this._still = 0;
  }

  step(dt, env, collision) {
    if (!this.active || this.sleeping) return;
    this._accum = Math.min(this._accum + dt, SUBSTEP * 3);
    let steps = 0;
    while (this._accum >= SUBSTEP && steps < 3) {
      this._accum -= SUBSTEP;
      this._age += SUBSTEP;
      steps++;
      this._integrate(SUBSTEP);
      this._frame();
      // Joint limits only matter while the body is still tumbling. Left on for
      // a settled corpse they fight the ground contact forever and the body
      // never sleeps — the pose is already decided by then anyway.
      const limits = this._age < 2.2;
      for (let it = 0; it < ITERATIONS; it++) {
        this._solveLinks();
        if (limits && it % 2 === 1) this._solveHinges(env);
        this._collide(env, collision, it === ITERATIONS - 1);
      }
    }
    if (steps > 0) this._checkSleep(dt);
  }

  _integrate(dt) {
    const g = GRAVITY * dt * dt;
    const damp = 0.992;
    for (let i = 0; i < this.count; i++) {
      if (this.invMass[i] === 0) continue;
      const i3 = i * 3;
      let vx = (this.pos[i3] - this.prev[i3]) * damp;
      let vy = (this.pos[i3 + 1] - this.prev[i3 + 1]) * damp;
      let vz = (this.pos[i3 + 2] - this.prev[i3 + 2]) * damp;
      const sp = Math.hypot(vx, vy, vz);
      if (sp > MAX_STEP) {
        const k = MAX_STEP / sp;
        vx *= k; vy *= k; vz *= k;
      }
      this.prev[i3] = this.pos[i3];
      this.prev[i3 + 1] = this.pos[i3 + 1];
      this.prev[i3 + 2] = this.pos[i3 + 2];
      this.pos[i3] += vx;
      this.pos[i3 + 1] += vy + g;
      this.pos[i3 + 2] += vz;
    }
  }

  /** Body frame from the particles — drives hinge sides and bone twist. */
  _frame() {
    if (this.iPelvis < 0 || this.iSpine3 < 0) { _fwd.set(0, 0, 1); return; }
    _up.set(
      this.pos[this.iSpine3 * 3] - this.pos[this.iPelvis * 3],
      this.pos[this.iSpine3 * 3 + 1] - this.pos[this.iPelvis * 3 + 1],
      this.pos[this.iSpine3 * 3 + 2] - this.pos[this.iPelvis * 3 + 2]
    );
    if (_up.lengthSq() < 1e-6) _up.set(0, 1, 0); else _up.normalize();
    const a = this.iClavL >= 0 ? this.iClavL : this.iThighL;
    const b = this.iClavR >= 0 ? this.iClavR : this.iThighR;
    if (a >= 0 && b >= 0) {
      _right.set(
        this.pos[b * 3] - this.pos[a * 3],
        this.pos[b * 3 + 1] - this.pos[a * 3 + 1],
        this.pos[b * 3 + 2] - this.pos[a * 3 + 2]
      );
      if (_right.lengthSq() < 1e-6) _right.set(1, 0, 0); else _right.normalize();
    } else _right.set(1, 0, 0);
    _fwd.crossVectors(_right, _up);
    if (_fwd.lengthSq() < 1e-6) _fwd.set(0, 0, 1); else _fwd.normalize();
  }

  _solveLinks() {
    const links = this.links;
    for (let i = 0; i < links.length; i++) {
      const l = links[i];
      const a3 = l.a * 3, b3 = l.b * 3;
      const dx = this.pos[b3] - this.pos[a3];
      const dy = this.pos[b3 + 1] - this.pos[a3 + 1];
      const dz = this.pos[b3 + 2] - this.pos[a3 + 2];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
      const diff = (d - l.rest) / d * l.stiff;
      const wa = this.invMass[l.a], wb = this.invMass[l.b];
      const sum = wa + wb;
      if (sum <= 0) continue;
      const ka = (wa / sum) * diff;
      const kb = (wb / sum) * diff;
      this.pos[a3] += dx * ka; this.pos[a3 + 1] += dy * ka; this.pos[a3 + 2] += dz * ka;
      this.pos[b3] -= dx * kb; this.pos[b3 + 1] -= dy * kb; this.pos[b3 + 2] -= dz * kb;
    }
  }

  _solveHinges(env) {
    for (let i = 0; i < this.hinges.length; i++) {
      const h = this.hinges[i];
      const a3 = h.a * 3, b3 = h.b * 3, c3 = h.c * 3;
      // never argue with the floor
      if (env && this.pos[b3 + 1] - env.heightAt(this.pos[b3], this.pos[b3 + 2]) < this.radius[h.b] + 0.02) continue;
      const mx = (this.pos[a3] + this.pos[c3]) * 0.5;
      const my = (this.pos[a3 + 1] + this.pos[c3 + 1]) * 0.5;
      const mz = (this.pos[a3 + 2] + this.pos[c3 + 2]) * 0.5;
      const ox = this.pos[b3] - mx, oy = this.pos[b3 + 1] - my, oz = this.pos[b3 + 2] - mz;
      const d = (ox * _fwd.x + oy * _fwd.y + oz * _fwd.z) * h.sign;
      const want = 0.045;
      if (d < want) {
        const corr = (want - d) * h.sign * 0.6;
        if (this.invMass[h.b] > 0) {
          this.pos[b3] += _fwd.x * corr;
          this.pos[b3 + 1] += _fwd.y * corr;
          this.pos[b3 + 2] += _fwd.z * corr;
        }
      }
    }
  }

  _collide(env, collision, doBoxes) {
    const bounce = 0.14;
    const friction = 0.58;
    for (let i = 0; i < this.count; i++) {
      if (this.invMass[i] === 0) continue;
      const i3 = i * 3;
      const r = this.radius[i];
      const gy = env.heightAt(this.pos[i3], this.pos[i3 + 2]) + r;
      if (this.pos[i3 + 1] < gy) {
        const vy = this.pos[i3 + 1] - this.prev[i3 + 1];
        this.pos[i3 + 1] = gy;
        this.prev[i3 + 1] = gy + vy * bounce;
        // tangential friction
        this.prev[i3] += (this.pos[i3] - this.prev[i3]) * friction;
        this.prev[i3 + 2] += (this.pos[i3 + 2] - this.prev[i3 + 2]) * friction;
      }
      if (!doBoxes || !collision) continue;
      const near = collision.nearby(this.pos[i3], this.pos[i3 + 2], r + 0.4);
      for (const entry of near) {
        const box = entry.box;
        const px = this.pos[i3], py = this.pos[i3 + 1], pz = this.pos[i3 + 2];
        if (px < box.min.x - r || px > box.max.x + r) continue;
        if (py < box.min.y - r || py > box.max.y + r) continue;
        if (pz < box.min.z - r || pz > box.max.z + r) continue;
        const dxMin = px - (box.min.x - r), dxMax = (box.max.x + r) - px;
        const dyMin = py - (box.min.y - r), dyMax = (box.max.y + r) - py;
        const dzMin = pz - (box.min.z - r), dzMax = (box.max.z + r) - pz;
        const m = Math.min(dxMin, dxMax, dyMin, dyMax, dzMin, dzMax);
        if (m === dyMax) {
          this.pos[i3 + 1] = box.max.y + r;
          this.prev[i3 + 1] = this.pos[i3 + 1];
          this.prev[i3] += (this.pos[i3] - this.prev[i3]) * friction;
          this.prev[i3 + 2] += (this.pos[i3 + 2] - this.prev[i3 + 2]) * friction;
        } else if (m === dyMin) this.pos[i3 + 1] = box.min.y - r;
        else if (m === dxMin) this.pos[i3] = box.min.x - r;
        else if (m === dxMax) this.pos[i3] = box.max.x + r;
        else if (m === dzMin) this.pos[i3 + 2] = box.min.z - r;
        else this.pos[i3 + 2] = box.max.z + r;
      }
    }
  }

  _checkSleep(dt) {
    let move = 0;
    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      move += Math.abs(this.pos[i3] - this.prev[i3])
        + Math.abs(this.pos[i3 + 1] - this.prev[i3 + 1])
        + Math.abs(this.pos[i3 + 2] - this.prev[i3 + 2]);
    }
    if (move / this.count < 0.0016) this._still += dt;
    else this._still = 0;
    if (this._still > 0.55) {
      this.sleeping = true;
      this.prev.set(this.pos);
    }
  }

  /** Drive the live skeleton from the particle cloud, parents first. */
  applyToBones(rig) {
    if (!this.active) return;
    const bones = rig.bones;
    const spec = this.spec;

    // pelvis position in mesh space
    const p0 = this.iPelvis >= 0 ? this.iPelvis : 0;
    _v.set(this.pos[p0 * 3], this.pos[p0 * 3 + 1], this.pos[p0 * 3 + 2]);
    _v.applyMatrix4(this._meshInv);
    bones[p0].position.copy(_v);

    this._frame();

    for (let i = 0; i < this.boneCount; i++) {
      const b = spec.bones[i];
      const target = b.aimChild >= 0 ? b.aimChild : this.tipOf[i];
      if (target < 0) { this._worldQ[i].copy(this._worldQ[b.parent >= 0 ? b.parent : 0]); continue; }
      _dir.set(
        this.pos[target * 3] - this.pos[i * 3],
        this.pos[target * 3 + 1] - this.pos[i * 3 + 1],
        this.pos[target * 3 + 2] - this.pos[i * 3 + 2]
      );
      const ta = this.twist[i * 2], tb = this.twist[i * 2 + 1];
      if (ta >= 0 && tb >= 0) {
        _right.set(
          this.pos[tb * 3] - this.pos[ta * 3],
          this.pos[tb * 3 + 1] - this.pos[ta * 3 + 1],
          this.pos[tb * 3 + 2] - this.pos[ta * 3 + 2]
        ).normalize();
        _up.copy(_dir).normalize();
        _b.crossVectors(_right, _up);
        if (_b.lengthSq() > 1e-6) basisQuat(_dir, _b.normalize(), this._worldQ[i]);
        else basisQuat(_dir, _fwd, this._worldQ[i]);
      } else {
        basisQuat(_dir, _fwd, this._worldQ[i]);
      }
      const pq = b.parent >= 0 ? this._worldQ[b.parent] : this._meshQ;
      _iq.copy(pq).invert();
      bones[i].quaternion.copy(_iq).multiply(this._worldQ[i]);
    }
  }

  /** World position of a joint — used by gore to place decals and gibs. */
  jointPosition(name, out) {
    const i = this.spec.index(name);
    if (i < 0) return out.set(0, 0, 0);
    return out.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
  }

  reset() {
    this.active = false;
    this.sleeping = false;
    this._accum = 0;
    this._still = 0;
  }
}

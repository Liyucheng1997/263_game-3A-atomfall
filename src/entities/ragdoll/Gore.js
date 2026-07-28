import * as THREE from 'three';
import { PAL } from '../rigs/Materials.js';

/**
 * Dismemberment dressing: a capped particle burst, ground decals, and detached
 * limb chunks that tumble and settle.
 *
 * Hard budgets on purpose — this is a game effect, not a fluid sim. Three pooled
 * objects total (one Points, one InstancedMesh of decals, one InstancedMesh of
 * gibs) so the whole gore system costs three draw calls no matter how many
 * raiders come apart.
 */

const MAX_PARTICLES = 256;
const MAX_DECALS = 40;
const MAX_GIBS = 20;

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

function chunkGeometry() {
  // lumpy tapered capsule — reads as "part of a person" without being explicit
  const g = new THREE.CylinderGeometry(0.075, 0.05, 0.30, 6, 2, false);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = 1 + (Math.sin(i * 12.9898) * 0.5 + 0.5) * 0.28;
    pos.setX(i, pos.getX(i) * k);
    pos.setZ(i, pos.getZ(i) * k * 0.85);
  }
  g.computeVertexNormals();
  const col = new Float32Array(pos.count * 3).fill(1);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export class GoreSystem {
  constructor(scene, mats) {
    this.scene = scene;
    this.mats = mats;
    this.enabled = true;

    const pg = new THREE.BufferGeometry();
    this.pPos = new Float32Array(MAX_PARTICLES * 3);
    this.pCol = new Float32Array(MAX_PARTICLES * 3);
    this.pVel = new Float32Array(MAX_PARTICLES * 3);
    this.pLife = new Float32Array(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i++) this.pPos[i * 3 + 1] = -9999;
    pg.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    pg.setAttribute('color', new THREE.BufferAttribute(this.pCol, 3));
    pg.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.points = new THREE.Points(pg, mats.particle);
    this.points.frustumCulled = false;
    this.points.name = 'entities:gore-particles';
    scene.add(this.points);
    this._pNext = 0;

    const dg = new THREE.PlaneGeometry(1, 1);
    dg.rotateX(-Math.PI / 2);
    this.decals = new THREE.InstancedMesh(dg, mats.decal, MAX_DECALS);
    this.decals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.decals.frustumCulled = false;
    this.decals.count = MAX_DECALS;
    this.decals.name = 'entities:gore-decals';
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_DECALS; i++) this.decals.setMatrixAt(i, _m);
    this.decals.instanceMatrix.needsUpdate = true;
    scene.add(this.decals);
    this._dNext = 0;

    this.gibGeo = chunkGeometry();
    this.gibs = new THREE.InstancedMesh(this.gibGeo, mats.body, MAX_GIBS);
    this.gibs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.gibs.frustumCulled = false;
    this.gibs.castShadow = true;
    this.gibs.name = 'entities:gore-gibs';
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_GIBS; i++) {
      this.gibs.setMatrixAt(i, _m);
      this.gibs.setColorAt(i, _c.setHex(PAL.gore));
    }
    this.gibs.instanceMatrix.needsUpdate = true;
    if (this.gibs.instanceColor) this.gibs.instanceColor.needsUpdate = true;
    scene.add(this.gibs);

    this.gibState = [];
    for (let i = 0; i < MAX_GIBS; i++) {
      this.gibState.push({
        alive: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(),
        quat: new THREE.Quaternion(), spin: new THREE.Vector3(),
        scale: new THREE.Vector3(1, 1, 1), rest: 0, age: 0, ttl: 90,
      });
    }
    this._gNext = 0;
  }

  burst(position, dir, count = 12, colorHex = PAL.gore, speed = 3.4) {
    if (!this.enabled) return;
    _c.setHex(colorHex);
    const n = Math.min(count, 22);
    for (let k = 0; k < n; k++) {
      const i = this._pNext;
      this._pNext = (this._pNext + 1) % MAX_PARTICLES;
      const i3 = i * 3;
      this.pPos[i3] = position.x;
      this.pPos[i3 + 1] = position.y;
      this.pPos[i3 + 2] = position.z;
      const sp = speed * (0.35 + Math.random() * 0.9);
      this.pVel[i3] = (dir ? dir.x : 0) * sp + (Math.random() - 0.5) * sp * 1.1;
      this.pVel[i3 + 1] = (dir ? dir.y : 0.4) * sp + Math.random() * sp * 0.85 + 1.1;
      this.pVel[i3 + 2] = (dir ? dir.z : 0) * sp + (Math.random() - 0.5) * sp * 1.1;
      const j = 0.75 + Math.random() * 0.5;
      this.pCol[i3] = _c.r * j;
      this.pCol[i3 + 1] = _c.g * j;
      this.pCol[i3 + 2] = _c.b * j;
      this.pLife[i] = 0.9 + Math.random() * 0.9;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  decal(position, normal, scale = 0.9) {
    if (!this.enabled) return;
    const i = this._dNext;
    this._dNext = (this._dNext + 1) % MAX_DECALS;
    _n.copy(normal ?? _up);
    if (_n.lengthSq() < 0.2) _n.copy(_up);
    _q.setFromUnitVectors(_up, _n.normalize());
    _v.copy(position).addScaledVector(_n, 0.022);
    _s.set(scale, 1, scale);
    _m.compose(_v, _q, _s);
    this.decals.setMatrixAt(i, _m);
    this.decals.instanceMatrix.needsUpdate = true;
  }

  /** A detached limb. Colour comes from the archetype so it matches the body. */
  gib(position, velocity, colorHex = PAL.gore, size = 1) {
    if (!this.enabled) return null;
    const i = this._gNext;
    this._gNext = (this._gNext + 1) % MAX_GIBS;
    const g = this.gibState[i];
    g.alive = true;
    g.age = 0;
    g.rest = 0;
    g.pos.copy(position);
    g.vel.copy(velocity);
    g.quat.set(Math.random(), Math.random(), Math.random(), Math.random()).normalize();
    g.spin.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
    g.scale.set(size * (0.8 + Math.random() * 0.3), size, size * (0.8 + Math.random() * 0.3));
    this.gibs.setColorAt(i, _c.setHex(colorHex));
    if (this.gibs.instanceColor) this.gibs.instanceColor.needsUpdate = true;
    return g;
  }

  update(dt, env) {
    // particles
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.pLife[i] <= 0) continue;
      dirty = true;
      const i3 = i * 3;
      this.pLife[i] -= dt;
      this.pVel[i3 + 1] -= 15 * dt;
      const drag = Math.pow(0.14, dt);
      this.pVel[i3] *= drag;
      this.pVel[i3 + 2] *= drag;
      this.pPos[i3] += this.pVel[i3] * dt;
      this.pPos[i3 + 1] += this.pVel[i3 + 1] * dt;
      this.pPos[i3 + 2] += this.pVel[i3 + 2] * dt;
      const gy = env.heightAt(this.pPos[i3], this.pPos[i3 + 2]);
      if (this.pPos[i3 + 1] <= gy + 0.02) {
        if (Math.random() < 0.28) {
          _v.set(this.pPos[i3], gy, this.pPos[i3 + 2]);
          env.normalAt(_v.x, _v.z, _n);
          this.decal(_v, _n, 0.35 + Math.random() * 0.5);
        }
        this.pLife[i] = 0;
        this.pPos[i3 + 1] = -9999;
        continue;
      }
      if (this.pLife[i] <= 0) this.pPos[i3 + 1] = -9999;
    }
    if (dirty) this.points.geometry.attributes.position.needsUpdate = true;

    // gibs
    let gDirty = false;
    for (let i = 0; i < MAX_GIBS; i++) {
      const g = this.gibState[i];
      if (!g.alive) continue;
      gDirty = true;
      g.age += dt;
      if (g.rest < 1) {
        g.vel.y -= 17 * dt;
        g.pos.addScaledVector(g.vel, dt);
        const gy = env.heightAt(g.pos.x, g.pos.z) + 0.07;
        if (g.pos.y <= gy) {
          g.pos.y = gy;
          if (g.vel.lengthSq() > 1.4) {
            g.vel.y = Math.abs(g.vel.y) * 0.22;
            g.vel.x *= 0.5; g.vel.z *= 0.5;
            g.spin.multiplyScalar(0.5);
            if (Math.random() < 0.5) {
              env.normalAt(g.pos.x, g.pos.z, _n);
              this.decal(g.pos, _n, 0.5 + Math.random() * 0.4);
            }
          } else {
            g.rest = 1;
            g.vel.set(0, 0, 0);
            g.spin.set(0, 0, 0);
            env.normalAt(g.pos.x, g.pos.z, _n);
            this.decal(g.pos, _n, 0.7);
          }
        }
        _q.set(g.spin.x * dt * 0.5, g.spin.y * dt * 0.5, g.spin.z * dt * 0.5, 1).normalize();
        g.quat.multiply(_q).normalize();
      }
      if (g.age > g.ttl) {
        g.alive = false;
        _m.makeScale(0, 0, 0);
        this.gibs.setMatrixAt(i, _m);
        continue;
      }
      _m.compose(g.pos, g.quat, g.scale);
      this.gibs.setMatrixAt(i, _m);
    }
    if (gDirty) this.gibs.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (let i = 0; i < MAX_PARTICLES; i++) { this.pLife[i] = 0; this.pPos[i * 3 + 1] = -9999; }
    this.points.geometry.attributes.position.needsUpdate = true;
    _m.makeScale(0, 0, 0);
    for (let i = 0; i < MAX_GIBS; i++) { this.gibState[i].alive = false; this.gibs.setMatrixAt(i, _m); }
    for (let i = 0; i < MAX_DECALS; i++) this.decals.setMatrixAt(i, _m);
    this.gibs.instanceMatrix.needsUpdate = true;
    this.decals.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.scene.remove(this.points, this.decals, this.gibs);
    this.points.geometry.dispose();
    this.decals.geometry.dispose();
    this.gibs.geometry.dispose();
    this.decals.dispose();
    this.gibs.dispose();
  }
}

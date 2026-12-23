import * as THREE from 'three';
import { MAT, surfaceDistance } from './Clay.js';

/**
 * Authoring front end for `Clay`: place primitives in bone space, get plain
 * records out. Also speaks the old lathe/sphere/box/limb dialect, so every
 * wardrobe piece written for the polygon builder sculpts without a rewrite.
 */
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _c = new THREE.Color();

const rows = (m) => { const e = m.elements; return [e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]]; };

export class SculptBuilder {
  constructor(spec) {
    this.spec = spec;
    this.S = spec.metrics?.S ?? 1;
    this.layers = new Map();
    this.defaults = { layer: 'gear', mat: MAT.cloth, k: 0.004 };
  }

  /** Declare a layer: voxel size in metres, colour softness, LOD-droppable. */
  layer(name, h, o = {}) { this.layers.set(name, { name, h: h * Math.max(0.8, Math.min(1.35, this.S)), prims: [], ...o }); return this; }

  color(c) { return typeof c === 'number' ? [_c.setHex(c).r, _c.g, _c.b] : c?.isColor ? [c.r, c.g, c.b] : c ?? [0.4, 0.38, 0.34]; }

  skin(bone, o) {
    const b = typeof bone === 'string' ? this.spec.get(bone) : this.spec.bones[bone];
    const rigid = o.rigid;
    return [b.index, rigid || o.noParent ? -1 : b.parent, rigid || o.noChild ? -1 : b.aimChild, o.low ?? 0.36, o.high ?? 0.34, b.length];
  }

  _push(t, m, p, bone, o) {
    const l = this.layers.get(o.layer ?? this.defaults.layer);
    const inv = _m.copy(m).invert();
    const w = this.skin(bone, o), bb = this.spec.bones[w[0]].bindInv;
    l.prims.push({ t, m: rows(inv), p, k: o.k ?? this.defaults.k, s: o.carve ? -1 : 1, c: this.color(o.color), mat: o.mat ?? this.defaults.mat, d: o.d ?? null, w, wm: rows(bb) });
    return this;
  }

  /** Bone-space placement. */
  at(bone, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const b = this.spec.get(bone);
    return new THREE.Matrix4().multiplyMatrices(b.bind, _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _one));
  }

  ell(bone, x, y, z, rx, ry, rz, o = {}) { return this._push(0, this.at(bone, x, y, z, ...(o.rot ?? [])), [rx, ry, rz], bone, o); }
  box(bone, x, y, z, hx, hy, hz, r, o = {}) {
    if (bone?.isMatrix4) return this._compatBox(bone, x, y, z, hx, hy, hz, r ?? {});
    return this._push(2, this.at(bone, x, y, z, ...(o.rot ?? [])), [hx, hy, hz, Math.min(r, hx, hy, hz)], bone, o);
  }

  /** Tapered capsule between two bone-space points. */
  cap(bone, p0, p1, r0, r1, o = {}) {
    const b = this.spec.get(bone);
    return this.capW(bone, _a.set(...p0).applyMatrix4(b.bind).clone(), _b.set(...p1).applyMatrix4(b.bind).clone(), r0, r1, o);
  }
  /** Tapered capsule between two mesh-space points. */
  capW(bone, A, B, r0, r1, o = {}) {
    const d = B.clone().sub(A), h = Math.max(1e-4, d.length()); d.divideScalar(h);
    const zref = _p.set(0, 0, 1); const q = new THREE.Quaternion().setFromUnitVectors(_up, d);
    // Keep local Z toward character-front so the squash axis is predictable.
    const z = new THREE.Vector3(0, 0, 1).applyQuaternion(q), want = zref.clone().addScaledVector(d, -zref.dot(d));
    if (want.lengthSq() > 1e-4) { want.normalize(); const ang = Math.atan2(new THREE.Vector3().crossVectors(z, want).dot(d), z.dot(want)); q.premultiply(new THREE.Quaternion().setFromAxisAngle(d, ang)); }
    // A round cone degenerates when one sphere swallows the other.
    const lim = h * 0.96; if (Math.abs(r0 - r1) > lim) r1 = r0 - Math.sign(r0 - r1) * lim;
    return this._push(1, new THREE.Matrix4().compose(A, q, _one), [r0, r1, h, o.zs ?? 1], bone, o);
  }
  /** Elliptic frustum along bone +Y. `shell` > 0 makes it a hollow sleeve. */
  tube(bone, y0, y1, rx0, rz0, rx1, rz1, o = {}) {
    // A sheet thinner than a voxel tears; never let one be authored.
    const lh = this.layers.get(o.layer ?? this.defaults.layer).h;
    if (o.shell) o = { ...o, shell: Math.max(o.shell, lh * 0.74) };
    return this._push(3, this.at(bone, o.x ?? 0, o.y ?? 0, o.z ?? 0, ...(o.rot ?? [])), [y0, y1, rx0, rz0, rx1, rz1, o.shell ?? 0, o.round ?? 0.004], bone, o);
  }

  /**
   * A strap that lies on the body. Points are mesh-space hints; each is pushed
   * in from outside until it meets the clothing, then the run is laid flat.
   * @param {Array<[string, number, number, number]>} hints [bone, x, y, z]
   */
  strap(hints, width, o = {}) {
    const under = ['flesh', 'shirt', 'pants', 'coat', 'plate'].map((n) => this.layers.get(n)).filter((l) => l?.prims.length && l.name !== o.layer)
      // Straps lie on the trunk; the arms are not part of it.
      .map((l) => ({ prims: l.prims.filter((q) => !/Arm|hand|thigh|shin/.test(this.spec.bones[q.w[0]].name)) }));
    const pts = hints.map(([bone, x, y, z]) => {
      const p = new THREE.Vector3(x, y, z), c = new THREE.Vector3(x * 0.25, y, 0), d = p.clone().sub(c).normalize();
      p.copy(c).addScaledVector(d, 0.45 * this.S);
      for (let i = 0; i < 40; i++) { const s = surfaceDistance(under, p.x, p.y, p.z); if (s < 0.002) break; p.addScaledVector(d, -Math.min(s, 0.03) * 0.8); }
      return { bone, p: p.addScaledVector(d, 0.0035 * this.S), n: d };
    });
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], t = b.p.clone().sub(a.p).normalize();
      const sa = new THREE.Vector3().crossVectors(t, a.n).normalize(), sb = new THREE.Vector3().crossVectors(t, b.n).normalize(), r = (o.thick ?? 0.0075) * this.S;
      for (const k of width > 0.02 ? [-1, 0, 1] : [-0.6, 0.6]) this.capW(a.bone, a.p.clone().addScaledVector(sa, k * width * 0.36 * this.S), b.p.clone().addScaledVector(sb, k * width * 0.36 * this.S), r, r, { layer: 'gear', mat: MAT.leather, k: 0.006 * this.S, ...o });
    }
    return pts;
  }

  // ------------------------------------------------ legacy dialect
  _o(opts) {
    const g = opts.group ?? 0, sk = opts.skin ?? { bone: 0, rigid: true };
    return { bone: sk.bone, o: { color: opts.color, mat: opts.mat ?? (g === 1 ? MAT.metal : g === 2 ? MAT.glow : this.defaults.mat), layer: opts.layer, k: opts.k, d: opts.d, rigid: sk.rigid || sk.parent == null && sk.child == null, low: sk.low, high: sk.high } };
  }
  _compatBox(m, cx, cy, cz, sx, sy, sz, opts) {
    const { bone, o } = this._o(opts), M = m.clone().multiply(new THREE.Matrix4().makeTranslation(cx, cy, cz));
    const r = Math.min(sx, sy, sz) * 0.32;
    return this._push(2, M, [sx / 2, sy / 2, sz / 2, r], bone, o);
  }
  sphere(m, cx, cy, cz, rx, ry, rz, opts = {}) {
    const { bone, o } = this._o(opts);
    return this._push(0, m.clone().multiply(new THREE.Matrix4().makeTranslation(cx, cy, cz)), [rx, ry, rz], bone, o);
  }
  lathe(m, rings, opts = {}) {
    const { bone, o } = this._o(opts), M = m.clone(), open = opts.capTop === false && opts.capBottom === false;
    if (rings[rings.length - 1].y < rings[0].y) rings = [...rings].reverse();
    for (let i = 0; i < rings.length - 1; i++) {
      const a = rings[i], b = rings[i + 1]; if (b.y - a.y < 1e-4) continue;
      this._push(3, M, [a.y, b.y, Math.max(a.rx, 0.002), Math.max(a.rz, 0.002), Math.max(b.rx, 0.002), Math.max(b.rz, 0.002), open ? Math.max(0.0065 * this.S, this.layers.get(o.layer ?? this.defaults.layer).h * 0.74) : 0, Math.min(0.004, (b.y - a.y) * 0.3)], bone, { ...o, k: o.k ?? 0.008 });
    }
    return this;
  }
  limb(m, y0, y1, r0, r1, opts = {}) { return this.lathe(m, [{ y: y0, rx: r0, rz: r0 * (opts.zSquash ?? 1) }, { y: y1, rx: r1, rz: r1 * (opts.zSquash ?? 1) }], opts); }

  data() { return [...this.layers.values()].filter((l) => l.prims.some((p) => p.s > 0)); }
}

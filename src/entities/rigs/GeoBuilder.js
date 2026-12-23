import * as THREE from 'three';

/**
 * Skinned geometry accumulator.
 *
 * Every character in ATOMFALL is generated here — there are no model files and
 * there never will be. The builder writes positions, uvs, vertex colours and
 * 4-influence skin weights into flat arrays and emits a single indexed
 * BufferGeometry with up to three material groups:
 *
 *   0 BODY   flesh + cloth, matte, vertex-coloured
 *   1 METAL  scrap plate, rivets, chrome — same mesh, different group
 *   2 GLOW   lenses, thruster wash, phosphor dials (unlit)
 *
 * Two material slots per character keeps draw calls at 2–3 while vertex colour
 * carries all of the per-archetype identity, so 24 raiders share one material.
 *
 * Normals are computed once at `finish()` — lathes share ring vertices so they
 * smooth, boxes get their own four verts per face so they stay hard-edged.
 * That is the whole shading strategy and it costs nothing at runtime.
 */

export const G_BODY = 0;
export const G_METAL = 1;
export const G_GLOW = 2;

/** Polygon group -> `Clay.MAT` surface class. */
const GROUP_SURFACE = [2, 3, 6];

const _v = new THREE.Vector3();
const _si = [0, 0, 0, 0];
const _sw = [1, 0, 0, 0];

/** Blend a vertex between its own bone and the neighbour it is closest to. */
function resolveSkin(skin, t) {
  const b = skin.bone | 0;
  _si[0] = b; _si[1] = b; _si[2] = 0; _si[3] = 0;
  _sw[0] = 1; _sw[1] = 0; _sw[2] = 0; _sw[3] = 0;
  if (skin.rigid) return;
  const low = skin.low ?? 0.38;
  const high = skin.high ?? 0.34;
  if (skin.parent != null && t < low) {
    const k = 0.5 * (1 - t / low);
    _si[1] = skin.parent | 0; _sw[1] = k; _sw[0] = 1 - k;
  } else if (skin.child != null && t > 1 - high) {
    const k = 0.45 * ((t - (1 - high)) / high);
    _si[1] = skin.child | 0; _sw[1] = k; _sw[0] = 1 - k;
  }
}

// Face bases: u x v == n, so corners (-u-v, u-v, u+v, -u+v) wind CCW outward.
const BOX_FACES = [
  { u: [0, 0, -1], v: [0, 1, 0], a: 0, b: 1 },   // +X
  { u: [0, 0, 1], v: [0, 1, 0], a: 0, b: 1 },    // -X
  { u: [1, 0, 0], v: [0, 0, -1], a: 1, b: 2 },   // +Y
  { u: [1, 0, 0], v: [0, 0, 1], a: 1, b: 2 },    // -Y
  { u: [1, 0, 0], v: [0, 1, 0], a: 0, b: 1 },    // +Z
  { u: [-1, 0, 0], v: [0, 1, 0], a: 0, b: 1 },   // -Z
];
const BOX_NORMAL_AXIS = [0, 0, 1, 1, 2, 2];
const BOX_NORMAL_SIGN = [1, -1, 1, -1, 1, -1];

const _FALLBACK = new THREE.Color(0x8a8375);

export class SkinGeoBuilder {
  constructor() {
    this.pos = [];
    this.uv = [];
    this.col = [];
    this.si = [];
    this.sw = [];
    this.idx = [[], [], []];
    this._c = new THREE.Color();
    this._resolved = new THREE.Color();
  }

  get count() {
    return this.pos.length / 3;
  }

  /**
   * Coerce whatever a body builder handed us into a real `THREE.Color`.
   *
   * Half the wardrobe passes `jitter(...)` (a Color) and half passes a raw
   * `PAL.*` hex **number**. `vert()` reads `.r/.g/.b`, and a Number has none of
   * those — so every raw-hex part used to push three `undefined`s, which
   * `Float32BufferAttribute` turns into **NaN**. NaN vertex colours become NaN
   * fragments, and one NaN pixel in the HDR target is smeared by the bloom
   * blur into a screen-sized black rectangle. That is what made every rig
   * render as a single flat unlit slab.
   *
   * Resolved once per primitive, never per vertex.
   */
  color(c) {
    if (c && c.isColor) return c;
    if (typeof c === 'number' && Number.isFinite(c)) return this._resolved.setHex(c);
    if (typeof c === 'string') return this._resolved.set(c);
    return _FALLBACK;
  }

  /** Push one vertex, transformed from part space into mesh space by `m`. */
  vert(m, x, y, z, u, vv, color) {
    _v.set(x, y, z);
    if (m) _v.applyMatrix4(m);
    this.pos.push(_v.x, _v.y, _v.z);
    this.uv.push(u, vv);
    this.col.push(color.r, color.g, color.b);
    this.si.push(_si[0], _si[1], _si[2], _si[3]);
    this.sw.push(_sw[0], _sw[1], _sw[2], _sw[3]);
    return this.pos.length / 3 - 1;
  }

  quad(g, a, b, c, d) {
    const arr = this.idx[g];
    arr.push(a, b, d, b, c, d);
  }

  tri(g, a, b, c) {
    this.idx[g].push(a, b, c);
  }

  /**
   * Surface of revolution along +Y in part space. `rings` is an array of
   * `{ y, rx, rz, t, ox, oz }` — elliptical cross sections so a torso can be
   * wider than it is deep, which is most of what makes a body read as a body.
   */
  lathe(m, rings, opts = {}) {
    const radial = Math.min(48, (opts.radial ?? 8) * 3);
    const g = opts.group ?? G_BODY;
    const color = this.color(opts.color);
    const skin = opts.skin;
    const uScale = opts.uScale ?? 1;
    const vScale = opts.vScale ?? 1;
    const start = this.count;
    const row = radial + 1;

    for (let r = 0; r < rings.length; r++) {
      const ring = rings[r];
      resolveSkin(skin, ring.t);
      const ox = ring.ox ?? 0;
      const oz = ring.oz ?? 0;
      for (let i = 0; i <= radial; i++) {
        const a = (i / radial) * Math.PI * 2;
        this.vert(
          m,
          Math.cos(a) * ring.rx + ox, ring.y, Math.sin(a) * ring.rz + oz,
          (i / radial) * uScale, ring.t * vScale, color
        );
      }
    }
    for (let r = 0; r < rings.length - 1; r++) {
      for (let i = 0; i < radial; i++) {
        const a = start + r * row + i;
        this.quad(g, a, a + row, a + row + 1, a + 1);
      }
    }
    if (opts.capBottom !== false) this._cap(m, rings[0], radial, g, color, skin, false);
    if (opts.capTop !== false) this._cap(m, rings[rings.length - 1], radial, g, color, skin, true);
    return this;
  }

  _cap(m, ring, radial, g, color, skin, top) {
    resolveSkin(skin, ring.t);
    const ox = ring.ox ?? 0;
    const oz = ring.oz ?? 0;
    const c = this.vert(m, ox, ring.y, oz, 0.5, 0.5, color);
    const start = this.count;
    for (let i = 0; i <= radial; i++) {
      const a = (i / radial) * Math.PI * 2;
      this.vert(m, Math.cos(a) * ring.rx + ox, ring.y, Math.sin(a) * ring.rz + oz,
        0.5 + Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5, color);
    }
    for (let i = 0; i < radial; i++) {
      if (top) this.tri(g, c, start + i + 1, start + i);
      else this.tri(g, c, start + i, start + i + 1);
    }
  }

  /** Hard-edged box. Every face gets its own verts so normals stay crisp. */
  box(m, cx, cy, cz, sx, sy, sz, opts = {}) {
    const g = opts.group ?? G_BODY;
    const color = this.color(opts.color);
    const skin = opts.skin;
    const t = opts.t ?? 0.5;
    resolveSkin(skin, t);
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const half = [hx, hy, hz];
    for (let f = 0; f < 6; f++) {
      const face = BOX_FACES[f];
      const start = this.count;
      const su = [face.u[0] * hx, face.u[1] * hy, face.u[2] * hz];
      const sv = [face.v[0] * hx, face.v[1] * hy, face.v[2] * hz];
      const n = BOX_NORMAL_AXIS[f];
      const nOff = BOX_NORMAL_SIGN[f] * half[n];
      const base = [cx, cy, cz];
      const corner = (su0, sv0, u, vv) => {
        const p = [base[0], base[1], base[2]];
        p[0] += su[0] * su0 + sv[0] * sv0;
        p[1] += su[1] * su0 + sv[1] * sv0;
        p[2] += su[2] * su0 + sv[2] * sv0;
        p[n] = base[n] + nOff;
        this.vert(m, p[0], p[1], p[2], u, vv, color);
      };
      corner(-1, -1, 0, 0);
      corner(1, -1, 1, 0);
      corner(1, 1, 1, 1);
      corner(-1, 1, 0, 1);
      this.quad(g, start, start + 1, start + 2, start + 3);
    }
    return this;
  }

  /** Squashable sphere — heads, shoulder caps, robot bodies. */
  sphere(m, cx, cy, cz, rx, ry, rz, opts = {}) {
    const seg = opts.seg ?? 8;
    const rings = (opts.rings ?? 6) * 3;
    const list = [];
    for (let i = 0; i <= rings; i++) {
      const a = (i / rings) * Math.PI;
      list.push({
        y: cy - Math.cos(a) * ry,
        rx: Math.max(0.0006, Math.sin(a) * rx),
        rz: Math.max(0.0006, Math.sin(a) * rz),
        t: opts.t ?? (i / rings),
        ox: cx,
        oz: cz,
      });
    }
    return this.lathe(m, list, { ...opts, radial: seg, capTop: false, capBottom: false });
  }

  /** Tapered tube between two t values along a bone — the limb workhorse. */
  limb(m, y0, y1, r0, r1, opts = {}) {
    const steps = opts.steps ?? 2;
    const rings = [];
    const zSquash = opts.zSquash ?? 1;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const r = r0 + (r1 - r0) * (opts.ease ? k * k * (3 - 2 * k) : k);
      rings.push({ y: y0 + (y1 - y0) * k, rx: r, rz: r * zSquash, t: k });
    }
    return this.lathe(m, rings, opts);
  }

  /**
   * Last line of defence. A single non-finite float anywhere in a vertex
   * stream does not produce a local artefact — it produces NaN fragments that
   * the bloom blur spreads across a large rectangle of the frame. Scrub once,
   * loudly, rather than shipping a black screen.
   */
  _scrub(name, arr, fallback) {
    let bad = 0;
    for (let i = 0; i < arr.length; i++) {
      if (!Number.isFinite(arr[i])) { arr[i] = fallback; bad++; }
    }
    if (bad) console.warn(`[entities] SkinGeoBuilder: ${bad} non-finite value(s) in "${name}" scrubbed`);
    return bad;
  }

  finish({ skinned = true, boundingRadius = 2.2, boundingCenter = null } = {}) {
    this._scrub('color', this.col, 0.5);
    this._scrub('position', this.pos, 0);
    this._scrub('uv', this.uv, 0);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    if (skinned) {
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    }
    // Surface class + occlusion, matching the sculpted rigs' vertex layout.
    const sur = new Float32Array((this.pos.length / 3) * 2).fill(1);
    const flat = [];
    for (let g = 0; g < 3; g++) {
      const arr = this.idx[g];
      if (!arr.length) continue;
      for (let i = 0; i < arr.length; i++) { flat.push(arr[i]); sur[arr[i] * 2] = GROUP_SURFACE[g]; }
    }
    geo.setAttribute('aSur', new THREE.BufferAttribute(sur, 2));
    geo.setIndex(flat);
    geo.computeVertexNormals();
    geo.boundingSphere = new THREE.Sphere(
      boundingCenter ? boundingCenter.clone() : new THREE.Vector3(0, 1, 0),
      boundingRadius
    );
    geo.boundingBox = null;
    return geo;
  }

  get triangles() {
    return (this.idx[0].length + this.idx[1].length + this.idx[2].length) / 3;
  }
}

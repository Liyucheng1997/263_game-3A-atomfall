import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries as _merge } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * GeoKit — the machinist's toolbox.
 *
 * Every weapon in ATOMFALL is milled out of these primitives. The rule that
 * matters: **nothing is a naked box**. `bevelBox` chamfers all twelve edges for
 * 44 triangles (a RoundedBoxGeometry costs 108 and reads softer), which is what
 * makes a slab-sided receiver catch a highlight along its edge instead of
 * looking like a placeholder.
 *
 * All builders return an un-indexed BufferGeometry in model space so
 * `mergeGeometries` can fuse a whole sub-assembly into one draw call.
 */

/** `aEdge` marks chamfers for edge wear; parts without any get zeros. */
function withEdges(geo) {
  if (!geo.attributes.aEdge) geo.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count), 1));
  return geo;
}
const mergeGeometries = (list, groups) => _merge(list.map(withEdges), groups);

const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();

// --------------------------------------------------------------------- boxes

/**
 * Chamfered box: 6 faces + 12 edge bevels + 8 corner triangles.
 * @param {number} w @param {number} h @param {number} d
 * @param {number} c chamfer width (clamped to a third of the shortest side)
 */
export function bevelBox(w, h, d, c = 0.006) {
  const hx = w * 0.5, hy = h * 0.5, hz = d * 0.5;
  c = Math.min(c, hx * 0.66, hy * 0.66, hz * 0.66);
  const H = [hx, hy, hz];

  // corner[sx][sy][sz][axis] -> the vertex belonging to the face normal `axis`
  const pos = [];
  const nrm = [];

  const pt = (s, axis) => {
    const p = [s[0] * (H[0] - c), s[1] * (H[1] - c), s[2] * (H[2] - c)];
    p[axis] = s[axis] * H[axis];
    return p;
  };

  const push = (p, n) => { pos.push(p[0], p[1], p[2]); nrm.push(n[0], n[1], n[2]); };
  const quad = (a, b, cc, dd, n) => {
    push(a, n); push(b, n); push(cc, n);
    push(a, n); push(cc, n); push(dd, n);
  };
  const tri = (a, b, cc, n) => { push(a, n); push(b, n); push(cc, n); };

  const S = [-1, 1];

  // --- 6 main faces
  for (let axis = 0; axis < 3; axis++) {
    for (const s of S) {
      const u = (axis + 1) % 3;
      const v = (axis + 2) % 3;
      const n = [0, 0, 0]; n[axis] = s;
      const corner = (su, sv) => {
        const sg = [0, 0, 0];
        sg[axis] = s; sg[u] = su; sg[v] = sv;
        return pt(sg, axis);
      };
      // wind CCW as seen from outside
      if (s > 0) quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), n);
      else quad(corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1), n);
    }
  }

  // --- 12 edge chamfers
  const INV = 1 / Math.SQRT2;
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3;
    const e = (a + 2) % 3; // edge runs along this axis
    for (const sa of S) {
      for (const sb of S) {
        const n = [0, 0, 0];
        n[a] = sa * INV; n[b] = sb * INV;
        const sgn = (se) => { const s = [0, 0, 0]; s[a] = sa; s[b] = sb; s[e] = se; return s; };
        const A = pt(sgn(-1), a), B = pt(sgn(-1), b);
        const C = pt(sgn(1), b), D = pt(sgn(1), a);
        // orientation flips with the handedness of (a,b,e)
        if (sa * sb * ((e - a + 3) % 3 === 2 ? -1 : 1) > 0) quad(A, D, C, B, n);
        else quad(A, B, C, D, n);
      }
    }
  }

  // --- 8 corner triangles
  const K = 1 / Math.sqrt(3);
  for (const sx of S) for (const sy of S) for (const sz of S) {
    const s = [sx, sy, sz];
    const n = [sx * K, sy * K, sz * K];
    const A = pt(s, 0), B = pt(s, 1), C = pt(s, 2);
    if (sx * sy * sz > 0) tri(A, B, C, n);
    else tri(A, C, B, n);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  // 36 face vertices first, then chamfers and corners: those are the edges.
  const edge = new Float32Array(pos.length / 3).fill(1);
  edge.fill(0, 0, 36);
  g.setAttribute('aEdge', new THREE.BufferAttribute(edge, 1));
  g.userData.box = [w, h, d];
  return g;
}

/** A wedge/taper: box whose +Z face is scaled by `k`. Good for slide noses. */
export function taperBox(w, h, d, k = 0.7, c = 0.005) {
  const g = bevelBox(w, h, d, c);
  g.userData = {};
  const p = g.attributes.position;
  const hz = d * 0.5;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const t = (z + hz) / d;            // 0 at -Z, 1 at +Z
    const s = 1 + (k - 1) * t;
    p.setX(i, p.getX(i) * s);
    p.setY(i, p.getY(i) * s);
  }
  g.computeVertexNormals();
  return g;
}

// ----------------------------------------------------------------- revolutes

/** Cylinder with chamfered rims — a lathe of a chamfered rectangle. */
export function machinedCyl(r, h, seg = 16, chamfer = 0.0035, hollow = 0) {
  const c = Math.min(chamfer, r * 0.4, h * 0.4);
  const pts = [];
  if (hollow > 0) {
    pts.push(new THREE.Vector2(hollow, -h / 2));
    pts.push(new THREE.Vector2(r - c, -h / 2));
  } else {
    pts.push(new THREE.Vector2(0.0001, -h / 2));
    pts.push(new THREE.Vector2(r - c, -h / 2));
  }
  pts.push(new THREE.Vector2(r, -h / 2 + c));
  pts.push(new THREE.Vector2(r, h / 2 - c));
  pts.push(new THREE.Vector2(r - c, h / 2));
  pts.push(new THREE.Vector2(hollow > 0 ? hollow : 0.0001, h / 2));
  const g = new THREE.LatheGeometry(pts, seg);
  return g.toNonIndexed();
}

/** Lathe from a 2D profile: array of [radius, y]. */
export function lathe(profile, seg = 18) {
  const pts = profile.map(([x, y]) => new THREE.Vector2(Math.max(x, 0.00005), y));
  return new THREE.LatheGeometry(pts, seg).toNonIndexed();
}

/** Open tube wall (no caps) — barrels, shrouds, jackets. */
export function tubeWall(r, h, seg = 18, thickness = 0) {
  if (thickness <= 0) {
    return new THREE.CylinderGeometry(r, r, h, seg, 1, true).toNonIndexed();
  }
  return lathe([
    [r, -h / 2], [r, h / 2], [r - thickness, h / 2], [r - thickness, -h / 2], [r, -h / 2],
  ], seg);
}

/**
 * Knurled / fluted cylinder. Radial modulation reads as machined grip texture
 * at 30cm without a normal map doing the work alone.
 */
export function knurled(r, h, teeth = 20, depth = 0.0012, seg = null) {
  const rad = seg ?? Math.max(24, teeth * 3);
  const g = new THREE.CylinderGeometry(r, r, h, rad, 2, false);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const d = Math.hypot(x, z);
    if (d < 1e-5) continue;
    const a = Math.atan2(z, x);
    const k = 1 + (depth / r) * (Math.cos(a * teeth) * 0.5 + 0.5) * (d / r);
    p.setX(i, x * k);
    p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}

/**
 * Circumferential cooling fins — WWII water jacket, laser heat sink.
 *
 * Fins are the densest motif in the arsenal (nine of them on the assault
 * rifle's jacket alone), so this uses a four-point profile rather than
 * `machinedCyl`'s six: a fin's inner bore is never visible, and the chamfer
 * that sells it is on the outer rim.
 */
export function finStack(r, finR, count, spacing, thickness = 0.0025, seg = 12) {
  const parts = [];
  const y0 = -((count - 1) * spacing) * 0.5;
  const c = Math.min(thickness * 0.35, (finR - r) * 0.3);
  for (let i = 0; i < count; i++) {
    const g = lathe([
      [r * 0.98, -thickness / 2], [finR - c, -thickness / 2],
      [finR, -thickness / 2 + c], [finR, thickness / 2 - c],
      [finR - c, thickness / 2], [r * 0.98, thickness / 2],
    ], seg);
    g.translate(0, y0 + i * spacing, 0);
    parts.push(g);
  }
  return mergeGeometries(parts, false);
}

/** Hex bolt head with a chamfered crown. */
export function hexBolt(r, h) {
  const body = new THREE.CylinderGeometry(r, r, h, 6, 1, false).toNonIndexed();
  const crown = new THREE.CylinderGeometry(r * 0.72, r * 0.95, h * 0.28, 6, 1, false).toNonIndexed();
  crown.translate(0, h * 0.55, 0);
  return mergeGeometries([body, crown], false);
}

/** Domed rivet. Six segments is plenty at 2 mm across. */
export function rivet(r = 0.0022) {
  const g = new THREE.SphereGeometry(r, 6, 3, 0, Math.PI * 2, 0, Math.PI * 0.62);
  return g.toNonIndexed();
}

/** A line of rivets along +X, centred. */
export function rivetRow(count, spacing, r = 0.0022) {
  const parts = [];
  const x0 = -((count - 1) * spacing) * 0.5;
  for (let i = 0; i < count; i++) {
    const g = rivet(r);
    g.translate(x0 + i * spacing, 0, 0);
    parts.push(g);
  }
  return mergeGeometries(parts, false);
}

/** Slotted screw: chamfered disc with a recessed slot. */
export function screw(r = 0.003, h = 0.0016) {
  const head = machinedCyl(r, h, 12, h * 0.4);
  const slot = bevelBox(r * 1.85, h * 0.5, r * 0.35, 0.0002);
  slot.translate(0, h * 0.35, 0);
  return mergeGeometries([head, slot], false);
}

// ------------------------------------------------------------------- curves

/** Torus arc — trigger guards, lever loops, strap bands, carry handles. */
export function torusArc(r, tubeR, arc = Math.PI, radial = 5, tubular = 14) {
  return new THREE.TorusGeometry(r, tubeR, radial, tubular, arc).toNonIndexed();
}

/**
 * Copper coil / spring: helix swept as a tube.
 *
 * Coils are everywhere on the energy weapons (three per laser rifle, three
 * more on the plasma accelerator), so the sweep is deliberately coarse — ten
 * samples per turn on a five-sided tube. At 2 mm wire thickness nothing finer
 * survives the first mip.
 */
export function helix(r, turns, height, wireR = 0.0022, seg = null) {
  const n = seg ?? Math.max(20, Math.round(turns * 10));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const a = t * turns * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, -height / 2 + t * height, Math.sin(a) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, n, wireR, 5, false).toNonIndexed();
}

/** Cable / hose routed through waypoints. */
export function cable(points, radius = 0.0035, tubular = 14, radial = 5) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
  return new THREE.TubeGeometry(curve, tubular, radius, radial, false).toNonIndexed();
}

export function sphere(r, wSeg = 14, hSeg = 10) {
  return new THREE.SphereGeometry(r, wSeg, hSeg).toNonIndexed();
}

export function dome(r, wSeg = 14, hSeg = 7, phi = Math.PI * 0.5) {
  return new THREE.SphereGeometry(r, wSeg, hSeg, 0, Math.PI * 2, 0, phi).toNonIndexed();
}

export function cone(r, h, seg = 14, open = false) {
  return new THREE.ConeGeometry(r, h, seg, 1, open).toNonIndexed();
}

export function plane(w, h) {
  return new THREE.PlaneGeometry(w, h, 1, 1).toNonIndexed();
}

/** Rounded slab for stocks / grips — a bevel box squeezed along a curve. */
export function stockBlock(len, h, w, opts = {}) {
  const { combRise = 0.012, toeDrop = 0.02, taper = 0.78, c = 0.006 } = opts;
  // Rounded, not chamfered: this is the part of a gun a cheek goes on.
  void c;
  const g = new RoundedBoxGeometry(len, h, w, 5, Math.min(h, w) * 0.40);
  const p = g.attributes.position;
  const hl = len * 0.5;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const t = (x + hl) / len;                       // 0 = front, 1 = butt
    const y = p.getY(i);
    const s = 1 + (taper - 1) * (1 - t);
    p.setZ(i, p.getZ(i) * s);
    if (y > 0) p.setY(i, y + combRise * Math.sin(t * Math.PI) * 1.0);
    else p.setY(i, y - toeDrop * t * t);
  }
  g.computeVertexNormals();
  return g;
}

// ---------------------------------------------------------------------- uvs

/**
 * Triplanar UVs in model space. Every ATOMFALL weapon texture is
 * non-directional grunge, so projecting by dominant normal axis gives uniform
 * texel density across boxes, lathes and tubes with no visible seam — and
 * without hand-unwrapping thirty parts per gun.
 */
export function triplanarUV(geo, scale = 7) {
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const uv = geo.attributes.uv ?? new THREE.BufferAttribute(new Float32Array(p.count * 2), 2);
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    let u, v;
    if (nx >= ny && nx >= nz) { u = p.getZ(i); v = p.getY(i); }
    else if (ny >= nz) { u = p.getX(i); v = p.getZ(i); }
    else { u = p.getX(i); v = p.getY(i); }
    uv.setXY(i, u * scale, v * scale);
  }
  geo.setAttribute('uv', uv);
  uv.needsUpdate = true;
  return geo;
}

export function transformGeo(geo, { p, r, s } = {}) {
  if (s !== undefined) {
    if (typeof s === 'number') geo.scale(s, s, s);
    else geo.scale(s[0], s[1], s[2]);
  }
  if (r !== undefined) {
    _e.set(r[0] || 0, r[1] || 0, r[2] || 0, 'XYZ');
    _q.setFromEuler(_e);
    _m4.makeRotationFromQuaternion(_q);
    geo.applyMatrix4(_m4);
  }
  if (p !== undefined) geo.translate(p[0] || 0, p[1] || 0, p[2] || 0);
  return geo;
}

export function triCount(geo) {
  return (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
}

// ------------------------------------------------------------------ builder

/**
 * PartBuilder — author a weapon in one model space, get back a rig.
 *
 * Parts are declared against named *nodes* (`slide`, `magazine`, `drum`…).
 * On build, every node's parts are merged per material into a single mesh, so a
 * forty-piece rifle draws in five or six calls while the bolt, magazine and
 * charging handle stay independently animatable.
 */
export class PartBuilder {
  constructor(materials, { uvScale = 7 } = {}) {
    this.mats = materials;
    this.uvScale = uvScale;
    this._nodes = new Map();
    this._empties = [];
    this.node('root', { parent: null, pivot: [0, 0, 0] });
    this._cur = 'root';
    this.tris = 0;
  }

  /** Declare (or select) an animatable node. `pivot` is its rotation origin. */
  node(name, { parent = 'root', pivot = [0, 0, 0] } = {}) {
    if (!this._nodes.has(name)) {
      this._nodes.set(name, { name, parent, pivot, parts: [] });
    }
    this._cur = name;
    return this;
  }

  /** Switch the active node without redeclaring it. */
  use(name) {
    this._cur = name;
    return this;
  }

  /**
   * @param {THREE.BufferGeometry} geo
   * @param {string} matKey material library key
   * @param {{p?:number[], r?:number[], s?:number|number[], uv?:number, keepUv?:boolean}} [t]
   */
  add(geo, matKey, t = undefined) {
    // Steel is milled, timber is rasped: the same block in wood gets a hand's
    // worth of radius instead of a machinist's chamfer.
    if (geo.userData.box && (matKey === 'wood' || matKey === 'oldWood')) {
      const [w, h, d] = geo.userData.box;
      geo.dispose();
      geo = new RoundedBoxGeometry(w, h, d, 5, Math.min(w, h, d) * 0.36);
    }
    transformGeo(geo, t);
    if (!t?.keepUv) triplanarUV(geo, t?.uv ?? this.uvScale);
    if (geo.index) {
      const ni = geo.toNonIndexed();
      geo.dispose();
      geo = ni;
    }
    withEdges(geo);
    this.tris += triCount(geo);
    this._nodes.get(this._cur).parts.push({ geo, matKey });
    return this;
  }

  /** Convenience: same geometry, mirrored across X. */
  addMirrored(geoFactory, matKey, t = {}) {
    this.add(geoFactory(), matKey, t);
    const p = (t.p ?? [0, 0, 0]).slice();
    p[0] = -p[0];
    const r = (t.r ?? [0, 0, 0]).slice();
    r[1] = -r[1]; r[2] = -r[2];
    this.add(geoFactory(), matKey, { ...t, p, r });
    return this;
  }

  /** Anchor point (muzzle, sight, hand grip, eject port). Zero cost. */
  empty(name, p = [0, 0, 0], r = [0, 0, 0], parent = null) {
    this._empties.push({ name, p, r, parent: parent ?? this._cur });
    return this;
  }

  build() {
    const root = new THREE.Group();
    root.name = 'weaponRoot';
    const nodes = { root };

    // Nodes in declaration order; parents always precede children in practice,
    // but resolve lazily so authoring order stays free.
    const pending = [...this._nodes.values()];
    let guard = 0;
    while (pending.length && guard++ < 200) {
      for (let i = pending.length - 1; i >= 0; i--) {
        const nd = pending[i];
        if (nd.name === 'root') { pending.splice(i, 1); continue; }
        const parent = nodes[nd.parent];
        if (!parent) continue;
        const obj = new THREE.Group();
        obj.name = nd.name;
        obj.position.set(nd.pivot[0], nd.pivot[1], nd.pivot[2]);
        parent.add(obj);
        nodes[nd.name] = obj;
        pending.splice(i, 1);
      }
    }

    for (const nd of this._nodes.values()) {
      const obj = nodes[nd.name];
      if (!obj || nd.parts.length === 0) continue;
      const byMat = new Map();
      for (const part of nd.parts) {
        if (!byMat.has(part.matKey)) byMat.set(part.matKey, []);
        byMat.get(part.matKey).push(part.geo);
      }
      // Nested pivots accumulate, so subtract the full chain back to root.
      const off = [0, 0, 0];
      let walk = nd;
      while (walk) {
        off[0] += walk.pivot[0]; off[1] += walk.pivot[1]; off[2] += walk.pivot[2];
        walk = walk.parent ? this._nodes.get(walk.parent) : null;
      }
      for (const [matKey, geos] of byMat) {
        for (const g of geos) g.translate(-off[0], -off[1], -off[2]);
        const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
        if (!merged) continue;
        if (geos.length > 1) for (const g of geos) g.dispose();
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, this.mats.get(matKey));
        mesh.name = `${nd.name}:${matKey}`;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        obj.add(mesh);
      }
    }

    const anchors = {};
    for (const e of this._empties) {
      const parent = nodes[e.parent] ?? root;
      const o = new THREE.Object3D();
      o.name = `@${e.name}`;
      const off = [0, 0, 0];
      let walk = this._nodes.get(e.parent);
      while (walk) {
        off[0] += walk.pivot[0]; off[1] += walk.pivot[1]; off[2] += walk.pivot[2];
        walk = walk.parent ? this._nodes.get(walk.parent) : null;
      }
      o.position.set(e.p[0] - off[0], e.p[1] - off[1], e.p[2] - off[2]);
      o.rotation.set(e.r[0] || 0, e.r[1] || 0, e.r[2] || 0);
      parent.add(o);
      anchors[e.name] = o;
    }

    return { root, nodes, anchors, tris: this.tris };
  }
}

export function disposeTree(obj) {
  obj.traverse?.((o) => {
    if (o.geometry) o.geometry.dispose();
  });
}

export { _v as _scratchVec };

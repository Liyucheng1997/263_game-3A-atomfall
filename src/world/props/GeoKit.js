import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, smoothstep } from '../../core/Noise.js';

/**
 * Geometry toolkit for the built environment.
 *
 * Two ideas do most of the work here:
 *
 *  1. **MeshBuilder** accumulates hundreds of primitives tagged by material and
 *     merges them into one mesh per material at the end. A twelve-building town
 *     with interiors comes out as ~8 draw calls.
 *  2. **Structural damage, not texture damage.** `wall()` builds a wall as a
 *     run of columns whose individual heights are driven by a damage profile,
 *     so a ruined wall genuinely *is* missing its top-left corner, drops rubble
 *     where the masonry went, and leaves rebar standing where the concrete
 *     spalled off. Openings split their columns, and lintels sag.
 */

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();

/** Give a geometry the exact attribute set the merger requires. */
function normalize(geo) {
  if (!geo.index) {
    const count = geo.attributes.position.count;
    const idx = count > 65535 ? new Uint32Array(count) : new Uint16Array(count);
    for (let i = 0; i < count; i++) idx[i] = i;
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  if (!geo.attributes.normal) geo.computeVertexNormals();
  if (!geo.attributes.uv) {
    const n = geo.attributes.position.count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  }
  for (const key of Object.keys(geo.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'color') {
      geo.deleteAttribute(key);
    }
  }
  geo.morphAttributes = {};
  return geo;
}

/**
 * Bake grime into vertex colours: a tint, downward-darkening where dirt
 * collects, upward bleaching on sun-facing tops, and per-vertex jitter so no
 * two merged pieces read as the same slab of colour.
 */
export function tint(geo, color, opts = {}) {
  const {
    groundY = null, grime = 0.42, span = 2.6, jitter = 0.09,
    bleach = 0.13, rnd = Math.random, boost = 1.0, ao = 1,
  } = opts;
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const n = pos.count;
  const arr = new Float32Array(n * 3);
  _c.set(color);   // Color.set() already lands in linear working space
  const base = [_c.r * boost, _c.g * boost, _c.b * boost];
  const jr = 1 + (rnd() - 0.5) * jitter;   // per-piece variance
  for (let i = 0; i < n; i++) {
    const y = pos.getY(i);
    let k = jr * ao;
    if (groundY !== null) {
      // Rust and dirt bleed downward from every fastener and every edge.
      k *= 1 - grime * clamp(1 - (y - groundY) / span, 0, 1);
    }
    if (nrm && bleach > 0) {
      const ny = nrm.getY(i);
      k *= 1 + bleach * clamp(ny, 0, 1);
    }
    k *= 1 + (rnd() - 0.5) * jitter * 0.6;
    arr[i * 3] = base[0] * k;
    arr[i * 3 + 1] = base[1] * k;
    arr[i * 3 + 2] = base[2] * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/**
 * Box-projected UVs in metres.
 *
 * Primitive UVs run 0..1 per face, which stretches one brick tile across a
 * fourteen-metre wall and squeezes it onto a crate. Projecting from world
 * position onto the dominant normal axis gives every surface in the world the
 * same texel density for free, and lets one material serve every scale of
 * object. One UV unit is one metre; the material's `repeat` sets the tile size.
 */
export function projectUV(geo, scale = 1) {
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  if (!pos || !nrm) return geo;
  const n = pos.count;
  const uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const ax = Math.abs(nrm.getX(i)), ay = Math.abs(nrm.getY(i)), az = Math.abs(nrm.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = z; }
    else if (ax >= az) { u = z; v = y; }
    else { u = x; v = y; }
    uv[i * 2] = u * scale;
    uv[i * 2 + 1] = v * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function place(geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _m.compose(_v.set(x, y, z), _q, new THREE.Vector3(sx, sy, sz));
  geo.applyMatrix4(_m);
  return geo;
}

/* ------------------------------------------------------------- primitives */

export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
export const cyl = (rt, rb, h, seg = 10, open = false) =>
  new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
export const cone = (r, h, seg = 8) => new THREE.ConeGeometry(r, h, seg);
export const sphere = (r, ws = 10, hs = 7) => new THREE.SphereGeometry(r, ws, hs);
export const torus = (r, t, rs = 8, ts = 12) => new THREE.TorusGeometry(r, t, rs, ts);
export const plane = (w, h) => new THREE.PlaneGeometry(w, h);

/**
 * A swept body: rings of a rounded-rectangle cross-section whose dimensions
 * vary along the sweep. This is what gives the period cars their bulbous
 * pontoon fenders and tapering decks — a shape no stack of boxes reaches.
 *
 * @param {(t:number)=>{hw:number, y0:number, y1:number, round:number}} profile
 */
export function sweptBody(profile, length, segments = 14, ring = 10) {
  const cols = segments + 1;
  const verts = [];
  const norms = [];
  const idxs = [];
  for (let s = 0; s < cols; s++) {
    const t = s / segments;
    const p = profile(t);
    const x = (t - 0.5) * length;
    const cy = (p.y0 + p.y1) * 0.5;
    const hh = (p.y1 - p.y0) * 0.5;
    for (let r = 0; r < ring; r++) {
      const a = (r / ring) * Math.PI * 2;
      // Superellipse -> rounded box in cross-section.
      const n = lerp(6.0, 2.0, p.round);
      const ca = Math.cos(a), sa = Math.sin(a);
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 2 / n);
      const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 2 / n);
      verts.push(x, cy + sy * hh, sx * p.hw);
      norms.push(0, sy, sx);
    }
  }
  for (let s = 0; s < segments; s++) {
    for (let r = 0; r < ring; r++) {
      const r2 = (r + 1) % ring;
      const a = s * ring + r, b = s * ring + r2;
      const c = (s + 1) * ring + r, d = (s + 1) * ring + r2;
      idxs.push(a, c, b, b, c, d);
    }
  }
  // caps
  const capStart = verts.length / 3;
  const p0 = profile(0), p1 = profile(1);
  verts.push(-length / 2, (p0.y0 + p0.y1) * 0.5, 0); norms.push(-1, 0, 0);
  verts.push(length / 2, (p1.y0 + p1.y1) * 0.5, 0); norms.push(1, 0, 0);
  for (let r = 0; r < ring; r++) {
    const r2 = (r + 1) % ring;
    idxs.push(capStart, r2, r);
    const last = segments * ring;
    idxs.push(capStart + 1, last + r, last + r2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(norms), 3));
  g.setIndex(idxs);
  g.computeVertexNormals();
  return g;
}

/** An irregular lump — rocks, rubble, ash piles. */
export function lump(radius, detail = 1, rnd = Math.random, squash = 0.6, rough = 0.42) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  const pos = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) { k = 1 + (rnd() - 0.5) * rough * 2; seen.set(key, k); }
    pos.setXYZ(i, x * k, y * k * squash, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** A sagging cable between two points, as a thin tube. */
export function catenary(ax, ay, az, bx, by, bz, sag, segs = 10, radius = 0.045) {
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const s = Math.sin(t * Math.PI);
    pts.push(new THREE.Vector3(
      lerp(ax, bx, t),
      lerp(ay, by, t) - sag * s,
      lerp(az, bz, t)
    ));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, segs, radius, 4, false);
}

/* ----------------------------------------------------------- MeshBuilder */

export class MeshBuilder {
  constructor(name = 'props', rnd = Math.random) {
    this.name = name;
    this.rnd = rnd;
    this.groups = new Map();
    /** @type {Array<{box: THREE.Box3, meta: object}>} */
    this.colliders = [];
    this.count = 0;
  }

  /** @param {THREE.BufferGeometry} geo already positioned in district space */
  add(matId, geo, color = 0xffffff, tintOpts = null) {
    if (!geo.attributes.color) {
      tint(geo, color, { rnd: this.rnd, ...(tintOpts || {}) });
    }
    projectUV(geo, 1);
    normalize(geo);
    let list = this.groups.get(matId);
    if (!list) this.groups.set(matId, (list = []));
    list.push(geo);
    this.count++;
    return geo;
  }

  /** Convenience: an axis-aligned or yaw-rotated box. */
  boxAt(matId, w, h, d, x, y, z, color = 0xffffff, rot = null, tintOpts = null) {
    const g = box(w, h, d);
    if (rot) place(g, x, y, z, rot.x || 0, rot.y || 0, rot.z || 0);
    else place(g, x, y, z);
    return this.add(matId, g, color, tintOpts);
  }

  /** Register a collision AABB in district space. */
  collide(cx, cy, cz, hw, hh, hd, meta = {}) {
    this.colliders.push({
      box: new THREE.Box3(
        new THREE.Vector3(cx - hw, cy - hh, cz - hd),
        new THREE.Vector3(cx + hw, cy + hh, cz + hd)
      ),
      meta,
    });
  }

  /**
   * Merge without building meshes — used for instancing prototypes, where the
   * same geometry is stamped hundreds of times by an InstancedMesh.
   * @returns {Map<string, THREE.BufferGeometry>}
   */
  mergeToGeometries() {
    const out = new Map();
    for (const [matId, list] of this.groups) {
      if (!list.length) continue;
      const merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!merged) continue;
      if (list.length > 1) for (const g of list) g.dispose();
      merged.computeBoundingBox();
      merged.computeBoundingSphere();
      out.set(matId, merged);
    }
    this.groups.clear();
    return out;
  }

  /**
   * Merge and emit. Returns a Group; the caller positions it and registers the
   * colliders (which are in the same local space).
   */
  build(materials, { castShadow = true, receiveShadow = true, tileSize = 0 } = {}) {
    const group = new THREE.Group();
    group.name = this.name;

    // Spatial tiling.
    //
    // Merging a district into one mesh per material is what keeps draw calls
    // low, but a district that spans hundreds of metres becomes one bounding
    // sphere that always passes the frustum test — so its entire triangle
    // count is submitted every frame no matter where the player is looking.
    // Bucketing by the piece's centroid before merging gives the frustum
    // something to reject, at the cost of a few more (mostly culled) meshes.
    const buckets = new Map();
    if (tileSize > 0) {
      const c = new THREE.Vector3();
      for (const [matId, list] of this.groups) {
        for (const g of list) {
          g.computeBoundingBox();
          g.boundingBox.getCenter(c);
          const key = `${matId}|${Math.floor(c.x / tileSize)}|${Math.floor(c.z / tileSize)}`;
          let b = buckets.get(key);
          if (!b) buckets.set(key, (b = { matId, list: [] }));
          b.list.push(g);
        }
      }
    } else {
      for (const [matId, list] of this.groups) {
        buckets.set(matId, { matId, list });
      }
    }

    for (const [key, { matId, list }] of buckets) {
      if (!list.length) continue;
      let merged;
      try {
        merged = list.length === 1 ? list[0] : mergeGeometries(list, false);
      } catch (err) {
        merged = null;
      }
      if (!merged) {
        // Extremely defensive: fall back to one mesh per piece rather than
        // dropping the structure entirely.
        for (const g of list) {
          const m = new THREE.Mesh(g, materials.get(matId));
          m.castShadow = castShadow; m.receiveShadow = receiveShadow;
          group.add(m);
        }
        continue;
      }
      if (list.length > 1) for (const g of list) g.dispose();
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, materials.get(matId));
      mesh.name = `${this.name}:${key}`;
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      group.add(mesh);
    }
    this.groups.clear();
    return group;
  }
}

/* ------------------------------------------------------- damaged surfaces */

/**
 * A wall built as a run of columns. Damage removes material from the top down
 * with a coherent profile (so a corner collapses rather than a random dither),
 * openings split their columns, and the debris lands at the foot of the wall.
 *
 * Local space: wall runs along +X centred on `x`, thickness along Z.
 */
export function wall(B, matId, o) {
  const {
    x = 0, y = 0, z = 0, w = 8, h = 4, t = 0.3, yaw = 0,
    cols = Math.max(6, Math.round(w / 0.55)),
    damage = 0.35, collapseFrom = null, openings = [], color = 0xffffff,
    rnd = B.rnd, rebar = false, rubble = true, groundY = y, sill = 0,
    collide = true, meta = {},
  } = o;

  const cw = w / cols;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const toWorld = (lx, lz) => ({ x: x + lx * cos - lz * sin, z: z + lx * sin + lz * cos });

  // Coherent damage profile: a smooth random walk plus an optional collapsing
  // corner, so the top edge reads as masonry that fell, not as noise.
  const prof = new Float32Array(cols);
  let v = 0;
  for (let i = 0; i < cols; i++) {
    v = clamp(v + (rnd() - 0.5) * 0.34, -1, 1);
    prof[i] = v;
  }
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 1; i < cols - 1; i++) prof[i] = (prof[i - 1] + prof[i] * 2 + prof[i + 1]) * 0.25;
  }
  const cf = collapseFrom;
  const heights = new Float32Array(cols);
  for (let i = 0; i < cols; i++) {
    const tt = cols > 1 ? i / (cols - 1) : 0;
    let loss = clamp(prof[i] * 0.5 + 0.5, 0, 1) * damage * 0.85;
    if (cf !== null && cf !== undefined) {
      const dir = cf >= 0 ? smoothstep(Math.abs(cf) - 0.42, 1.02, tt)
        : smoothstep(Math.abs(cf) - 0.42, 1.02, 1 - tt);
      loss = clamp(loss + dir * 0.95, 0, 0.99);
    }
    heights[i] = Math.max(h * 0.06, h * (1 - loss));
  }

  // The wall is one extruded solid. Its skyline is the damage profile walked
  // in masonry-sized steps, openings below it are true holes, and openings the
  // collapse has reached become notches — so a shell reads as something that
  // was built and then broken, not as a fence of posts.
  const step = matId === 'brick' ? [0.21, 0.072] : matId === 'wood' ? [0.16, 0.0] : [0.13, 0.0];
  const hAt = (lx) => {
    const g = clamp(lx / cw - 0.5, 0, cols - 1.001), i = g | 0, k = g - i;
    return lerp(heights[i], heights[Math.min(cols - 1, i + 1)], k * k * (3 - 2 * k));
  };
  const nTop = Math.max(6, Math.round(w / step[0]));
  const top = [];
  for (let i = 0; i <= nTop; i++) {
    const lx = (i / nTop) * w;
    let y1 = hAt(lx);
    const broken = y1 < h * 0.985;
    if (broken) y1 += (rnd() - 0.5) * (matId === 'wood' ? 0.55 : 0.17);
    if (step[1] && broken) y1 = Math.round(y1 / step[1]) * step[1];
    top.push([lx, clamp(y1, 0.08, h)]);
  }
  const topAt = (lx) => top[clamp(Math.round((lx / w) * nTop), 0, nTop)][1];
  const holes = [], notches = [];
  for (const op of openings) {
    const x0 = Math.max(0.06, op.x), x1 = Math.min(w - 0.06, op.x + op.w), y1 = op.y + op.h;
    if (x1 - x0 < 0.1) continue;
    let low = Infinity;
    for (let q = 0; q <= 6; q++) low = Math.min(low, topAt(lerp(x0, x1, q / 6)));
    if (low > y1 + 0.12 && op.y > sill + 0.05) holes.push([x0, x1, op.y, y1]);
    else notches.push([x0, x1, op.y, y1, low]);
  }
  const shape = new THREE.Shape();
  shape.moveTo(0, sill);
  // Floor-level openings bite the bottom edge; walk it left to right.
  const doors = notches.filter((q) => q[2] <= sill + 0.05).sort((a, b) => a[0] - b[0]);
  const isGate = (lx) => doors.find((q) => lx > q[0] && lx < q[1]);
  let at = 0;
  for (const q of doors) {
    if (q[0] <= at + 0.02) continue;
    if (q[4] > q[3] + 0.12) {          // lintel survives: a doorway
      shape.lineTo(q[0], sill); shape.lineTo(q[0], q[3]); shape.lineTo(q[1], q[3]); shape.lineTo(q[1], sill);
      at = q[1];
    }
  }
  shape.lineTo(w, sill);
  for (let i = nTop; i >= 0; i--) {
    let [lx, y1] = top[i];
    const g = isGate(lx);
    if (g && g[4] <= g[3] + 0.12) y1 = sill + 0.05;                       // collapsed through the door
    for (const q of notches) if (q[2] > sill + 0.05 && lx > q[0] && lx < q[1]) y1 = Math.min(y1, q[2]);
    if (matId === 'brick' && i < nTop) shape.lineTo(clamp(lx + w / nTop, 0, w), y1);
    shape.lineTo(lx, y1);
  }
  shape.closePath();
  for (const [x0, x1, y0, y1] of holes) {
    const p = new THREE.Path();
    p.moveTo(x0, y0); p.lineTo(x0, y1); p.lineTo(x1, y1); p.lineTo(x1, y0); p.closePath();
    shape.holes.push(p);
  }
  {
    const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 1 });
    g.translate(-w * 0.5, 0, -t * 0.5);
    // `toWorld` turns the opposite way to Euler Y.
    place(g, x, y, z, 0, -yaw, 0);
    B.add(matId, g, color, { groundY, rnd, grime: 0.42, span: h * 0.5, jitter: 0.03 });
  }
  // Joinery: frames, sills and a mullion or two that outlived the glass.
  const frameCol = [0xb9ae96, 0x7d9a94, 0x9a8a70, 0x8c7a62][(rnd() * 4) | 0];
  const bar = (lx, ly, bw, bh, bd, col = frameCol, lz = 0, mat = 'wood', rz = 0) => {
    const p = toWorld(lx - w * 0.5, lz);
    const g = box(bw, bh, bd); place(g, p.x, y + ly, p.z, 0, -yaw, rz);
    B.add(mat, g, col, { rnd, grime: 0.25, span: 2, jitter: 0.1 });
  };
  for (const [x0, x1, y0, y1] of holes) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hw = x1 - x0, hh = y1 - y0, fw = 0.075;
    if (matId === 'metal') continue;
    bar(cx, y0 - 0.05, hw + 0.24, 0.10, t + 0.16, 0xa9a294, 0, 'concrete');
    bar(cx, y1 + 0.09, hw + 0.30, 0.18, t + 0.07, 0xa9a294, 0, 'concrete');
    bar(x0 + fw / 2, cy, fw, hh, 0.12); bar(x1 - fw / 2, cy, fw, hh, 0.12);
    bar(cx, y1 - fw / 2, hw, fw, 0.12); bar(cx, y0 + fw / 2, hw, fw, 0.12);
    const nm = hw > 1.6 ? 2 : 1;
    for (let q = 1; q <= nm; q++) if (rnd() < 0.72) bar(x0 + (hw * q) / (nm + 1), cy, 0.045, hh, 0.06);
    if (rnd() < 0.6) bar(cx, y0 + hh * 0.52, hw, 0.045, 0.06);
    if (rnd() < 0.30) for (let q = 0; q < 3; q++) if (rnd() < 0.75) bar(cx, y0 + hh * (0.2 + q * 0.3), hw + 0.22, 0.17, 0.035, 0x8f8169, -t * 0.5 - 0.03, 'wood', (rnd() - 0.5) * 0.16);
  }
  for (const q of doors) {
    if (q[4] <= q[3] + 0.12 || matId === 'metal') continue;
    bar(q[0] + 0.05, (q[3] + sill) / 2, 0.10, q[3] - sill, t + 0.05); bar(q[1] - 0.05, (q[3] + sill) / 2, 0.10, q[3] - sill, t + 0.05);
    bar((q[0] + q[1]) / 2, q[3] - 0.05, q[1] - q[0], 0.10, t + 0.05);
  }
  if (rebar) for (let i = 0; i < cols; i++) {
    if (heights[i] > h * 0.92 || rnd() > 0.42) continue;
    const lx = (i + rnd()) * cw, p = toWorld(lx - w * 0.5, (rnd() - 0.5) * t * 0.6), len = 0.3 + rnd() * 0.9;
    const g = cyl(0.012, 0.012, len, 5);
    place(g, p.x, y + topAt(lx) + len * 0.42, p.z, (rnd() - 0.5) * 0.7, rnd() * 3.14, (rnd() - 0.5) * 0.7);
    B.add('metal', g, 0x7a4a2c, { rnd, grime: 0 });
  }

  // Lintels above openings — sagging, occasionally fallen.
  for (const op of openings) {
    if (op.lintel === false) continue;
    const lx = op.x + op.w * 0.5 - w * 0.5;
    const oy = op.y + op.h;
    if (op.y > sill + 0.05 || topAt(op.x + op.w * 0.5) < oy + 0.12) continue;
    const p = toWorld(lx, 0);
    const g = box(op.w + 0.3, 0.18, t * 1.25);
    place(g, p.x, y + oy + 0.09, p.z, 0, -yaw, (rnd() - 0.5) * 0.03);
    B.add(matId === 'brick' ? 'concrete' : matId, g, color, { groundY, rnd });
  }

  // Rubble where the wall went.
  if (rubble) {
    for (let i = 0; i < cols; i++) {
      const lost = h - heights[i];
      if (lost < h * 0.22 || rnd() > 0.42) continue;
      const n = matId === 'brick' ? 5 + (rnd() * 7) | 0 : 1 + (rnd() * 2.4) | 0;
      for (let k = 0; k < n; k++) {
        const lx = (i + rnd()) * cw - w * 0.5;
        const lz = (rnd() - 0.5) * 1.9 + Math.sign(rnd() - 0.5) * 0.35;
        const p = toWorld(lx, lz);
        const s = 0.10 + rnd() * 0.22;
        const g = matId === 'brick' ? box(0.21, 0.065, 0.10) : lump(s * 0.8, 1, rnd, 0.7, 0.3);
        place(g, p.x, y + s * 0.2, p.z, rnd() * 0.9, rnd() * 3.14, rnd() * 0.9);
        B.add(matId, g, color, { groundY, rnd, grime: 0.55, span: 0.8 });
      }
    }
  }

  if (collide) {
    // One AABB per quarter of the run, sized to that quarter's tallest column.
    const q = 4;
    for (let s = 0; s < q; s++) {
      const i0 = Math.floor((s / q) * cols), i1 = Math.max(i0 + 1, Math.floor(((s + 1) / q) * cols));
      let hh = 0;
      for (let i = i0; i < i1; i++) hh = Math.max(hh, heights[i]);
      if (hh < 0.35) continue;
      const lx = ((i0 + i1) * 0.5) * cw - w * 0.5;
      const lw = (i1 - i0) * cw * 0.5;
      const p = toWorld(lx, 0);
      // Axis-aligned box that covers the rotated slab.
      const ax = Math.abs(lw * cos) + Math.abs(t * 0.5 * sin);
      const az = Math.abs(lw * sin) + Math.abs(t * 0.5 * cos);
      B.collide(p.x, y + hh * 0.5, p.z, ax, hh * 0.5, az, { kind: 'wall', ...meta });
    }
  }

  return heights;
}

/**
 * A roof or floor deck built from planks/panels with missing sections and
 * exposed framing beneath them.
 */
export function deck(B, matId, o) {
  const {
    x = 0, y = 0, z = 0, w = 8, d = 6, yaw = 0, pitch = 0,
    thickness = 0.12, panels = null, missing = 0.28, joistMat = 'wood',
    color = 0xffffff, rnd = B.rnd, joists = true, seedHole = null,
  } = o;
  const nx = panels?.x ?? Math.max(4, Math.round(w / 0.9));
  const nz = panels?.z ?? Math.max(3, Math.round(d / 0.9));
  const pw = w / nx, pd = d / nz;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);

  // Coherent hole field — one or two big collapses, not confetti.
  const holeCx = seedHole?.x ?? (rnd() * 0.8 + 0.1);
  const holeCz = seedHole?.z ?? (rnd() * 0.8 + 0.1);
  const holeR = 0.18 + missing * 0.55;

  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const u = (i + 0.5) / nx, v = (j + 0.5) / nz;
      const dh = Math.hypot(u - holeCx, v - holeCz) / holeR;
      const gone = dh < 1 - rnd() * 0.5 || rnd() < missing * 0.20;
      if (gone) continue;
      const lx = (i + 0.5) * pw - w * 0.5;
      const lz = (j + 0.5) * pd - d * 0.5;
      const ly = lz * sp;
      const wx = x + lx * cos - (lz * cp) * sin;
      const wz = z + lx * sin + (lz * cp) * cos;
      const g = box(pw * 0.99, thickness, pd * 0.99);
      const sagK = smoothstep(1.9, 1.0, dh) * 0.28;
      place(g, wx, y + ly - sagK, wz, pitch, yaw, (rnd() - 0.5) * 0.05 * (1 + sagK * 4));
      B.add(matId, g, color, { rnd, grime: 0.12, bleach: 0.2 });
    }
  }

  if (joists) {
    const nj = Math.max(3, Math.round(w / 1.4));
    for (let i = 0; i < nj; i++) {
      const lx = (i + 0.5) * (w / nj) - w * 0.5;
      const g = box(0.09, 0.17, d);
      const wx = x + lx * cos;
      const wz = z + lx * sin;
      place(g, wx, y - thickness - 0.09, wz, pitch, yaw, 0);
      B.add(joistMat, g, 0x6d6350, { rnd, grime: 0.3, span: 1.5 });
    }
  }
}

export { clamp, lerp, smoothstep };

import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Simplex, clamp, lerp, smoothstep } from '../../core/Noise.js';

/** Natural forms with real silhouettes: chiselled stone, dead timber, sage. */

const fbm3 = (n, x, y, z, o) => {
  let a = 0.5, s = 0;
  for (let i = 0; i < o; i++) { s += a * n(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
  return s;
};
/** 3-D noise from three 2-D slices — plenty for displacement. */
function noise3(seed) {
  const a = new Simplex(seed), b = new Simplex(seed ^ 0x5a5a), c = new Simplex(seed ^ 0x1234);
  return (x, y, z) => (a.noise2(x + z * 0.71, y - z * 0.33) + b.noise2(y + x * 0.37, z + x * 0.59) + c.noise2(z - y * 0.47, x + y * 0.81)) / 2.2;
}

function paint(g, color, fn) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = fn ? fn(i) : 1; a[i * 3] = c.r * k; a[i * 3 + 1] = c.g * k; a[i * 3 + 2] = c.b * k; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/**
 * A boulder: a sphere clipped by random fracture planes, then weathered.
 * The planes give it faces and edges; the noise only ages them.
 */
export function rockGeometry(rnd, radius, detail, { squash = 0.72, planes = 15, ledges = 0.5, seed = (rnd() * 1e9) | 0, shape = null } = {}) {
  const n3 = noise3(seed);
  shape ??= makeRockShape(rnd, planes);
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const p = g.attributes.position, v = new THREE.Vector3();
  const amp = [];
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1.35, r2 = 1.35;
    for (const pl of shape) {
      const d = v.x * pl.x + v.y * pl.y + v.z * pl.z;
      if (d > 0.05) { const q = pl.d / d; if (q < r) { r2 = r; r = q; } else if (q < r2) r2 = q; }
    }
    // Edges chip: where two faces meet, round and roughen.
    const edge = smoothstep(0.10, 0.0, r2 - r);
    const w = fbm3(n3, v.x * 1.7, v.y * 1.7, v.z * 1.7, 5);
    r *= 1 + w * 0.10 - edge * (0.035 + 0.05 * Math.abs(n3(v.x * 6, v.y * 6, v.z * 6)));
    r += fbm3(n3, v.x * 7 + 9, v.y * 7, v.z * 7, 3) * 0.035;
    if (ledges > 0) {
      const y = v.y * r * 5.5 + w * 1.2, f = y - Math.floor(y);
      r -= ledges * 0.05 * smoothstep(0.62, 0.95, f) * (1 - Math.abs(v.y));
    }
    p.setXYZ(i, v.x * r * radius, Math.max(v.y * r * squash, -0.42) * radius, v.z * r * radius);
    amp.push(clamp(0.92 + w * 0.35 - edge * 0.05, 0.6, 1.2));
  }
  g.computeVertexNormals();
  paint(g, 0xffffff, (i) => 0.55 * amp[i] * lerp(0.62, 1, smoothstep(-0.35, 0.25, p.getY(i) / radius)));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
  return g;
}
export function makeRockShape(rnd, planes = 15) {
  const out = [];
  for (let i = 0; i < planes; i++) {
    const a = rnd() * 6.283, y = rnd() * 2 - 1, s = Math.sqrt(1 - y * y);
    out.push({ x: Math.cos(a) * s, y, z: Math.sin(a) * s, d: 0.62 + rnd() * 0.36 });
  }
  return out;
}

/** Same stone at several resolutions — silhouettes match across a LOD swap. */
export function rockLevels(rnd, radius, { near = 13, mid = 5, far = 2, d0 = 34, d1 = 120, d2 = Infinity, rubble = 3, ...o } = {}) {
  const seed = (rnd() * 1e9) | 0, shape = makeRockShape(rnd, o.planes ?? 15);
  const kids = Array.from({ length: rubble }, () => ({ s: (rnd() * 1e9) | 0, sh: makeRockShape(rnd, 11), r: radius * (0.12 + rnd() * 0.24), a: rnd() * 6.28, d: radius * (0.95 + rnd() * 0.6), y: rnd() * 6.28 }));
  const mk = (det) => {
    const list = [rockGeometry(rnd, radius, det, { ...o, seed, shape })];
    if (det > 2) for (const k of kids) {
      const g = rockGeometry(rnd, k.r, Math.max(1, det >> 1), { ...o, seed: k.s, shape: k.sh });
      g.rotateY(k.y); g.translate(Math.cos(k.a) * k.d, k.r * 0.18, Math.sin(k.a) * k.d);
      list.push(g);
    }
    const g = list.length > 1 ? mergeGeometries(list, false) : list[0];
    return new Map([['rock', g]]);
  };
  return [
    { geos: mk(near), far: d0 / Math.max(0.6, 1), shadow: true },
    { geos: mk(mid), far: d1, shadow: true },
    { geos: mk(far), far: d2, shadow: false },
  ];
}

/** A stack of split slabs with an overhang. */
export function outcropLevels(rnd, scale) {
  const slabs = [];
  let y = 0;
  const n = 4 + ((rnd() * 3) | 0);
  for (let i = 0; i < n; i++) {
    const t = i / n, h = scale * (0.42 + rnd() * 0.5);
    slabs.push({ seed: (rnd() * 1e9) | 0, sh: makeRockShape(rnd, 14), r: scale * (2.0 - t * 0.85) * (0.8 + rnd() * 0.4), h, y: y + h * 0.45, x: (rnd() - 0.5) * scale * 0.9, z: (rnd() - 0.5) * scale * 0.9, a: rnd() * 6.28, tx: (rnd() - 0.5) * 0.10, tz: (rnd() - 0.5) * 0.10 });
    y += h * 0.92;
  }
  const mk = (det) => new Map([['rock', mergeGeometries(slabs.map((s) => {
    const g = rockGeometry(rnd, s.r, det, { seed: s.seed, shape: s.sh, squash: (s.h / s.r) * 0.95, ledges: 0.7 });
    g.rotateZ(s.tz); g.rotateX(s.tx); g.rotateY(s.a); g.translate(s.x, s.y, s.z);
    return g;
  }), false)]]);
  return [{ geos: mk(9), far: 42, shadow: true }, { geos: mk(4), far: 160, shadow: true }, { geos: mk(1), far: Infinity, shadow: false }];
}

// ------------------------------------------------------------------- timber

/** Sweep a tapered tube through points, UVs in metres. */
export function sweep(points, radii, sides, { cap = true, wobble = 0, rnd = Math.random } = {}) {
  const n = points.length, pos = [], uv = [], idx = [];
  const T = new THREE.Vector3(), N = new THREE.Vector3(), B = new THREE.Vector3(), prev = new THREE.Vector3(0.31, 0.2, 0.93);
  let len = 0;
  for (let i = 0; i < n; i++) {
    T.subVectors(points[Math.min(n - 1, i + 1)], points[Math.max(0, i - 1)]).normalize();
    N.copy(prev).addScaledVector(T, -prev.dot(T)).normalize(); prev.copy(N);
    B.crossVectors(T, N);
    if (i) len += points[i].distanceTo(points[i - 1]);
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2, r = radii[i] * (1 + (s === sides ? 0 : wobble * Math.sin(a * 3 + i * 0.7)));
      pos.push(points[i].x + (N.x * Math.cos(a) + B.x * Math.sin(a)) * r, points[i].y + (N.y * Math.cos(a) + B.y * Math.sin(a)) * r, points[i].z + (N.z * Math.cos(a) + B.z * Math.sin(a)) * r);
      uv.push((s / sides) * Math.max(1, Math.round(radii[0] * 6.28)) , len);
    }
  }
  const w = sides + 1;
  for (let i = 0; i < n - 1; i++) for (let s = 0; s < sides; s++) {
    const a = i * w + s, b = a + 1, c = a + w, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  if (cap) {
    const e = pos.length / 3, l = points[n - 1];
    pos.push(l.x + T.x * radii[n - 1] * 0.6, l.y + T.y * radii[n - 1] * 0.6, l.z + T.z * radii[n - 1] * 0.6); uv.push(0.5, len);
    for (let s = 0; s < sides; s++) idx.push((n - 1) * w + s, (n - 1) * w + s + 1, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** A dead cottonwood: crooked limbs, snapped leaders, exposed root flare. */
export function treeLevels(rnd, height, gnarl) {
  const limbs = [];
  const grow = (p, dir, len, r, depth) => {
    const segs = depth >= 3 ? 7 : depth === 2 ? 5 : 3, pts = [p.clone()], rad = [r], d = dir.clone(), at = p.clone();
    const snapped = depth < 3 && rnd() < 0.18;
    for (let i = 1; i <= segs; i++) {
      d.x += (rnd() - 0.5) * 0.42 * gnarl; d.z += (rnd() - 0.5) * 0.42 * gnarl; d.y += (rnd() - 0.42) * 0.20;
      d.normalize(); at.addScaledVector(d, len / segs); pts.push(at.clone());
      rad.push(r * lerp(1, snapped ? 0.55 : depth === 0 ? 0.12 : 0.42, i / segs));
    }
    limbs.push({ pts, rad, depth });
    if (depth === 0 || snapped) return;
    const kids = depth === 3 ? 4 + ((rnd() * 2) | 0) : 3;
    for (let k = 0; k < kids; k++) {
      const t = k === 0 ? 1 : 0.42 + rnd() * 0.55, i = Math.min(segs, Math.max(1, Math.round(t * segs)));
      const a = rnd() * 6.283, sp = (0.55 + rnd() * 0.65) * gnarl;
      const nd = new THREE.Vector3(d.x * 0.6 + Math.cos(a) * sp, Math.max(0.05, d.y) * (0.75 + rnd() * 0.4), d.z * 0.6 + Math.sin(a) * sp).normalize();
      grow(pts[i], nd, len * (0.48 + rnd() * 0.26), rad[i] * (k === 0 ? 0.86 : 0.62), depth - 1);
    }
  };
  grow(new THREE.Vector3(0, -0.3, 0), new THREE.Vector3((rnd() - 0.5) * 0.2, 1, (rnd() - 0.5) * 0.2), height * 0.42, height * 0.036, 3);
  const trunk = limbs[0]; trunk.rad[0] *= 1.75; trunk.rad[1] *= 1.12;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * 6.283 + rnd(), L = height * (0.07 + rnd() * 0.06), r = height * 0.017;
    limbs.push({ depth: 2, pts: [new THREE.Vector3(Math.cos(a) * r, 0.42, Math.sin(a) * r), new THREE.Vector3(Math.cos(a) * L * 0.5, 0.16, Math.sin(a) * L * 0.5), new THREE.Vector3(Math.cos(a + 0.3) * L, -0.18, Math.sin(a + 0.3) * L)], rad: [r * 1.2, r * 0.9, r * 0.35] });
  }
  const mk = (sides, minDepth) => {
    const g = mergeGeometries(limbs.filter((l) => l.depth >= minDepth).map((l) => {
      const step = sides[l.depth] < 4 ? 2 : 1;
      const pts = l.pts.filter((_, i) => i % step === 0 || i === l.pts.length - 1), rad = l.rad.filter((_, i) => i % step === 0 || i === l.pts.length - 1);
      return sweep(pts, rad, sides[l.depth], { wobble: 0.10, rnd });
    }), false);
    paint(g, 0xffffff, (i) => lerp(0.62, 1.0, smoothstep(0, height * 0.35, g.attributes.position.getY(i))));
    return new Map([['bark', g]]);
  };
  return [
    { geos: mk([3, 4, 6, 11], 0), far: 48, shadow: true },
    { geos: mk([3, 3, 4, 6], 1), far: 150, shadow: true },
    { geos: mk([3, 3, 3, 4], 2), far: 620, shadow: false },
  ];
}

// -------------------------------------------------------------- sage & brush

function quads(list) {
  const pos = [], nor = [], col = [], uv = [], idx = [];
  for (const q of list) {
    const b = pos.length / 3;
    q.p.forEach((v, i) => { pos.push(v.x, v.y, v.z); nor.push(q.n.x, q.n.y, q.n.z); col.push(...q.c[i]); uv.push(0, 0); });
    if (q.p.length === 4) idx.push(b, b + 1, b + 2, b, b + 2, b + 3); else idx.push(b, b + 1, b + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

/** Sagebrush: woody crown, hundreds of small blades massed on the outside. */
export function sageLevels(rnd, r, { leafy = 1 } = {}) {
  const make = (stems, leaves, size) => {
    const out = [], up = new THREE.Vector3(0, 1, 0), sd = rnd;
    const wood = new THREE.Color(0x5e5244), leafA = new THREE.Color(0x6f7355), leafB = new THREE.Color(0x9a9a78);
    for (let i = 0; i < stems; i++) {
      const a = sd() * 6.283, tilt = 0.25 + sd() * 0.95, L = r * (0.7 + sd() * 0.55);
      const dir = new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
      const side = new THREE.Vector3().crossVectors(dir, up).normalize().multiplyScalar(0.012 + r * 0.008);
      const base = new THREE.Vector3(Math.cos(a) * r * 0.08, -0.05, Math.sin(a) * r * 0.08);
      const mid = base.clone().addScaledVector(dir, L * 0.5); mid.y -= L * 0.05;
      const tip = base.clone().addScaledVector(dir, L); tip.y += L * 0.08;
      const n = new THREE.Vector3(dir.x, 0.7, dir.z).normalize(), dk = [wood.r * 0.5, wood.g * 0.5, wood.b * 0.5], lt = [wood.r, wood.g, wood.b];
      out.push({ n, p: [base.clone().sub(side), base.clone().add(side), mid.clone().addScaledVector(side, 0.7), mid.clone().addScaledVector(side, -0.7)], c: [dk, dk, lt, lt] });
      out.push({ n, p: [mid.clone().addScaledVector(side, -0.7), mid.clone().addScaledVector(side, 0.7), tip], c: [lt, lt, lt] });
      const m = Math.round((leaves / stems) * leafy);
      for (let k = 0; k < m; k++) {
        const t = 0.35 + 0.65 * Math.sqrt(sd());
        const c = base.clone().lerp(tip, t).add(new THREE.Vector3((sd() - 0.5), (sd() - 0.35), (sd() - 0.5)).multiplyScalar(r * 0.30));
        const la = sd() * 6.283, ln = new THREE.Vector3(Math.cos(la), 0.9 + sd(), Math.sin(la)).normalize();
        const w = new THREE.Vector3(-Math.sin(la), 0, Math.cos(la)).multiplyScalar(size * 0.26), h = ln.clone().multiplyScalar(size * (0.7 + sd() * 0.7));
        const col = leafA.clone().lerp(leafB, sd()), sh = lerp(0.42, 1.0, t) * (0.8 + sd() * 0.4), q = [col.r * sh, col.g * sh, col.b * sh], q0 = q.map((x) => x * 0.6);
        const nn = c.clone().setY(c.y + r * 0.35).normalize();
        out.push({ n: nn, p: [c.clone().sub(w), c.clone().add(w), c.clone().add(h)], c: [q0, q0, q] });
      }
    }
    return new Map([['foliage', quads(out)]]);
  };
  return [
    { geos: make(16, 420, r * 0.20), far: 32, shadow: true },
    { geos: make(8, 90, r * 0.40), far: 90, shadow: true },
    { geos: make(4, 22, r * 0.72), far: 260, shadow: false },
  ];
}

export function tumbleweedLevels(rnd, r) {
  const mk = (n, seg, w) => {
    const list = [];
    for (let i = 0; i < n; i++) {
      const ax = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), q = new THREE.Quaternion().setFromAxisAngle(ax, rnd() * 6.28);
      const a0 = rnd() * 6.28, arc = 1.4 + rnd() * 2.2, rr = r * (0.55 + rnd() * 0.45), pts = [], rad = [];
      for (let s = 0; s <= seg; s++) { const a = a0 + (s / seg) * arc; pts.push(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, (rnd() - 0.5) * r * 0.16).applyQuaternion(q).add(new THREE.Vector3(0, r * 0.86, 0))); rad.push(w * lerp(1, 0.4, s / seg)); }
      list.push(sweep(pts, rad, 3, { cap: false, rnd }));
    }
    const g = mergeGeometries(list, false); paint(g, 0xc9b083); return new Map([['bark', g]]);
  };
  return [{ geos: mk(60, 6, 0.007), far: 34, shadow: true }, { geos: mk(20, 4, 0.014), far: 140, shadow: false }];
}

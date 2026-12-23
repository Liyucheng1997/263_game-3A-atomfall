/**
 * Clay — signed-distance sculpting to skinned meshes.
 *
 * Pure JavaScript, no three.js, so it runs identically in a worker and on the
 * main thread. A sculpt is a list of layers (skin, shirt, boots, gear…), each
 * a list of primitives blended with a smooth union. Every layer is meshed on
 * its own grid with surface nets and the results are concatenated: cloth sits
 * *over* skin with real thickness, and each layer picks the resolution it
 * needs — 4 mm for a face, 13 mm for a coat.
 *
 * Primitive record (plain data, transferable):
 *   t      0 ellipsoid | 1 round cone | 2 round box | 3 elliptic frustum
 *   m      12 floats, mesh space -> primitive space (rigid, row-major 3x4)
 *   p      parameters, k blend radius, s sign (+1 add, -1 carve)
 *   c      linear rgb, mat surface class, d displacement [kind, amp, freq]
 *   w      skinning [bone, parent, child, low, high, length] (-1 = none)
 */

export const MAT = { skin: 0, cloth: 1, leather: 2, metal: 3, hair: 4, eye: 5, glow: 6, chitin: 7 };

// ---------------------------------------------------------------- noise
const PERM = new Uint8Array(512);
{ let s = 1337; const p = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; } for (let i = 0; i < 512; i++) PERM[i] = p[i & 255]; }
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const grad = (h, x, y, z) => { h &= 15; const u = h < 8 ? x : y, v = h < 4 ? y : h === 12 || h === 14 ? x : z; return ((h & 1) ? -u : u) + ((h & 2) ? -v : v); };
export function noise3(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); x -= X; y -= Y; z -= Z;
  const a = X & 255, b = Y & 255, c = Z & 255, u = fade(x), v = fade(y), w = fade(z);
  const A = PERM[a] + b, AA = PERM[A & 255] + c, AB = PERM[(A + 1) & 255] + c, B = PERM[(a + 1) & 255] + b, BA = PERM[B & 255] + c, BB = PERM[(B + 1) & 255] + c;
  const L = (p, q, t) => p + t * (q - p);
  return L(L(L(grad(PERM[AA], x, y, z), grad(PERM[BA], x - 1, y, z), u), L(grad(PERM[AB], x, y - 1, z), grad(PERM[BB], x - 1, y - 1, z), u), v),
    L(L(grad(PERM[AA + 1], x, y, z - 1), grad(PERM[BA + 1], x - 1, y, z - 1), u), L(grad(PERM[AB + 1], x, y - 1, z - 1), grad(PERM[BB + 1], x - 1, y - 1, z - 1), u), v), w);
}

/** Displacement kinds, evaluated in mesh space. */
function displace(d, x, y, z) {
  const a = d[1], f = d[2];
  switch (d[0]) {
    case 1: { // cloth: broad drapes with sharper diagonal creases
      const n = noise3(x * f, y * f * 0.55, z * f);
      const q = noise3(x * f * 1.3 + y * f * 1.7 + 7, y * f * 0.9 - x * f * 0.8, z * f * 1.1);
      return a * (n * 0.8 + (1 - Math.abs(q) * 2.6) * 0.5 - 0.25);
    }
    case 2: { // matted hair: vertical strands
      const n = noise3(x * f, y * f * 0.18, z * f) + 0.5 * noise3(x * f * 2.1, y * f * 0.4, z * f * 2.1);
      return a * n;
    }
    case 3: { // rotten flesh: pits and ropes
      const n = noise3(x * f, y * f, z * f), q = noise3(x * f * 2.3 + 3, y * f * 2.3, z * f * 2.3);
      return a * (n + 0.5 * q - Math.max(0, Math.abs(n) - 0.28) * 1.8);
    }
    case 4: { // beaten metal
      return a * noise3(x * f, y * f, z * f);
    }
    case 5: { // compression wrinkles around a joint: horizontal rolls
      const q = noise3(x * 9, y * 9, z * 9);
      return a * Math.sin(y * f + q * 5.0) * (0.6 + 0.4 * noise3(x * 14, y * 5, z * 14));
    }
    default: return 0;
  }
}

// ---------------------------------------------------------------- distance
function dist(pr, x, y, z) {
  const m = pr.m, p = pr.p;
  const X = m[0] * x + m[1] * y + m[2] * z + m[3], Y = m[4] * x + m[5] * y + m[6] * z + m[7], Z = m[8] * x + m[9] * y + m[10] * z + m[11];
  let d;
  if (pr.t === 0) {
    const a = X / p[0], b = Y / p[1], c = Z / p[2], k0 = Math.sqrt(a * a + b * b + c * c);
    if (k0 < 1e-6) d = -Math.min(p[0], p[1], p[2]);
    else { const e = X / (p[0] * p[0]), g = Y / (p[1] * p[1]), h = Z / (p[2] * p[2]); d = (k0 * (k0 - 1)) / Math.sqrt(e * e + g * g + h * h); }
  } else if (pr.t === 1) {
    // round cone along +Y: p = [r0, r1, h, zScale]
    const zs = p[3], q = Math.hypot(X, Z / zs), r1 = p[0], r2 = p[1], h = p[2];
    const b = (r1 - r2) / h, a = Math.sqrt(Math.max(1e-6, 1 - b * b)), k = -b * q + a * Y;
    if (k < 0) d = Math.hypot(q, Y) - r1; else if (k > a * h) d = Math.hypot(q, Y - h) - r2; else d = q * a + Y * b - r1;
    if (zs < 1) d *= 0.5 + 0.5 * zs;
  } else if (pr.t === 2) {
    const r = p[3], a = Math.abs(X) - p[0] + r, b = Math.abs(Y) - p[1] + r, c = Math.abs(Z) - p[2] + r;
    d = Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - r;
  } else {
    // elliptic frustum: p = [y0, y1, rx0, rz0, rx1, rz1, shellThickness, round]
    const t = Math.min(1, Math.max(0, (Y - p[0]) / (p[1] - p[0])));
    const rx = p[2] + (p[4] - p[2]) * t, rz = p[3] + (p[5] - p[3]) * t;
    const a = X / rx, c = Z / rz, k0 = Math.sqrt(a * a + c * c);
    let s;
    if (k0 < 1e-5) s = -Math.min(rx, rz); else { const e = X / (rx * rx), h = Z / (rz * rz); s = (k0 * (k0 - 1)) / Math.sqrt(e * e + h * h); }
    if (p[6] > 0) s = Math.abs(s) - p[6];
    const r = p[7], yy = Math.max(p[0] - Y, Y - p[1]) + r; s += r;
    d = Math.hypot(Math.max(s, 0), Math.max(yy, 0)) + Math.min(Math.max(s, yy), 0) - r;
  }
  if (pr.d && d < 0.09) d += displace(pr.d, x, y, z);
  return d;
}

/** Mesh-space AABB of a primitive, from its local extents. */
function bounds(pr, pad) {
  const p = pr.p; let lo, hi;
  if (pr.t === 0) { lo = [-p[0], -p[1], -p[2]]; hi = [p[0], p[1], p[2]]; }
  else if (pr.t === 1) { const r = Math.max(p[0], p[1]); lo = [-r, -p[0], -r * Math.max(1, p[3])]; hi = [r, p[2] + p[1], r * Math.max(1, p[3])]; }
  else if (pr.t === 2) { lo = [-p[0], -p[1], -p[2]]; hi = [p[0], p[1], p[2]]; }
  else { const rx = Math.max(p[2], p[4]) + p[6], rz = Math.max(p[3], p[5]) + p[6]; lo = [-rx, p[0], -rz]; hi = [rx, p[1], rz]; }
  // rigid transform: inverse is the transpose
  const m = pr.m, out = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (let i = 0; i < 8; i++) {
    const a = (i & 1 ? hi : lo)[0] - m[3], b = (i & 2 ? hi : lo)[1] - m[7], c = (i & 4 ? hi : lo)[2] - m[11];
    const q = [m[0] * a + m[4] * b + m[8] * c, m[1] * a + m[5] * b + m[9] * c, m[2] * a + m[6] * b + m[10] * c];
    for (let j = 0; j < 3; j++) { out[j] = Math.min(out[j], q[j] - pad); out[j + 3] = Math.max(out[j + 3], q[j] + pad); }
  }
  return out;
}

const FAR = 0.25;

function meshLayer(layer, all, h, out) {
  const prims = layer.prims;
  if (!prims.length) return;
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const pr of prims) {
    pr.b = bounds(pr, 0);
    if (pr.s > 0) for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], pr.b[j]); hi[j] = Math.max(hi[j], pr.b[j + 3]); }
  }
  const pad = h * 3 + 0.012;
  const nx = Math.ceil((hi[0] - lo[0] + pad * 2) / h) + 1, ny = Math.ceil((hi[1] - lo[1] + pad * 2) / h) + 1, nz = Math.ceil((hi[2] - lo[2] + pad * 2) / h) + 1;
  const ox = lo[0] - pad, oy = lo[1] - pad, oz = lo[2] - pad, sy = nx, sz = nx * ny;
  const F = new Float32Array(nx * ny * nz).fill(FAR);

  for (const pr of prims) {
    const amp = pr.d ? Math.abs(pr.d[1]) * 1.6 : 0, g = pr.k + amp + h * 2.6 + 0.004, b = pr.b;
    const x0 = Math.max(0, Math.floor((b[0] - g - ox) / h)), x1 = Math.min(nx - 1, Math.ceil((b[3] + g - ox) / h));
    const y0 = Math.max(0, Math.floor((b[1] - g - oy) / h)), y1 = Math.min(ny - 1, Math.ceil((b[4] + g - oy) / h));
    const z0 = Math.max(0, Math.floor((b[2] - g - oz) / h)), z1 = Math.min(nz - 1, Math.ceil((b[5] + g - oz) / h));
    const k = Math.max(pr.k, 1e-5);
    for (let z = z0; z <= z1; z++) for (let y = y0; y <= y1; y++) {
      let i = z * sz + y * sy + x0;
      const py = oy + y * h, pz = oz + z * h;
      for (let x = x0; x <= x1; x++, i++) {
        let d = dist(pr, ox + x * h, py, pz);
        const f = F[i];
        if (pr.s > 0) { const e = Math.max(k - Math.abs(f - d), 0) / k; F[i] = Math.min(f, d) - e * e * k * 0.25; }
        else { d = -d; const e = Math.max(k - Math.abs(f - d), 0) / k; F[i] = Math.max(f, d) + e * e * k * 0.25; }
      }
    }
  }

  // --- surface nets
  const vid = new Int32Array(nx * ny * nz).fill(-1), P = [];
  const cell = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1];
  const ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const i = z * sz + y * sy + x;
    let mask = 0;
    for (let c = 0; c < 8; c++) if (F[i + cell[c]] < 0) mask |= 1 << c;
    if (mask === 0 || mask === 255) continue;
    let ax = 0, ay = 0, az = 0, n = 0;
    for (const [a, b] of ED) {
      if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
      const fa = F[i + cell[a]], t = fa / (fa - F[i + cell[b]]);
      ax += (a & 1) + ((b & 1) - (a & 1)) * t; ay += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; az += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++;
    }
    vid[i] = P.length / 3;
    P.push(ox + (x + ax / n) * h, oy + (y + ay / n) * h, oz + (z + az / n) * h);
  }
  const base = out.pos.length / 3, I = out.idx, hid = new Uint8Array(P.length / 3);
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    a += base; b += base; c += base; d += base;
    if (hid[a - base] && hid[b - base] && hid[c - base] && hid[d - base]) return;      // buried under another layer
    if (flip) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c);
  };
  // --- attributes
  const samp = (x, y, z) => {
    let gx = (x - ox) / h, gy = (y - oy) / h, gz = (z - oz) / h;
    gx = Math.min(nx - 1.001, Math.max(0, gx)); gy = Math.min(ny - 1.001, Math.max(0, gy)); gz = Math.min(nz - 1.001, Math.max(0, gz));
    const a = gx | 0, b = gy | 0, c = gz | 0, u = gx - a, v = gy - b, w = gz - c, i = c * sz + b * sy + a;
    const L = (p, q, t) => p + (q - p) * t;
    return L(L(L(F[i], F[i + 1], u), L(F[i + sy], F[i + sy + 1], u), v), L(L(F[i + sz], F[i + sz + 1], u), L(F[i + sz + sy], F[i + sz + sy + 1], u), v), w);
  };
  const adds = prims.filter((q) => q.s > 0), e = h * 0.75;
  const bw = new Map();
  for (let v = 0; v < P.length; v += 3) {
    const x = P[v], y = P[v + 1], z = P[v + 2];
    let gx = samp(x + e, y, z) - samp(x - e, y, z), gy = samp(x, y + e, z) - samp(x, y - e, z), gz = samp(x, y, z + e) - samp(x, y, z - e);
    const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
    out.pos.push(x, y, z); out.nor.push(gx, gy, gz);

    let dm = 1e9; const near = [];
    for (const q of adds) {
      const b = q.b, g = q.k + 0.045;
      if (x < b[0] - g || y < b[1] - g || z < b[2] - g || x > b[3] + g || y > b[4] + g || z > b[5] + g) continue;
      const d = dist(q, x, y, z); near.push(q, d); if (d < dm) dm = d;
    }
    let r = 0, gg = 0, b = 0, cw = 0, mat = 0, best = 1e9; bw.clear();
    for (let n = 0; n < near.length; n += 2) {
      const q = near[n], d = near[n + 1] - dm;
      if (d < best) { best = d; mat = q.mat; }
      const wc = Math.exp(-d / (layer.soft ?? 0.004)); r += q.c[0] * wc; gg += q.c[1] * wc; b += q.c[2] * wc; cw += wc;
      const wb = Math.exp(-d / 0.016), W = q.w;
      const t = (q.wm[4] * x + q.wm[5] * y + q.wm[6] * z + q.wm[7]) / (W[5] || 1);
      const smooth = (a) => a * a * (3 - 2 * a);
      let self = 1;
      if (W[1] >= 0 && t < W[3]) { const kk = 0.5 * smooth(Math.min(1, 1 - Math.max(t, -0.0) / W[3])); bw.set(W[1], (bw.get(W[1]) ?? 0) + kk * wb); self -= kk; }
      if (W[2] >= 0 && t > 1 - W[4]) { const kk = 0.5 * smooth(Math.min(1, (t - 1 + W[4]) / W[4])); bw.set(W[2], (bw.get(W[2]) ?? 0) + kk * wb); self -= kk; }
      bw.set(W[0], (bw.get(W[0]) ?? 0) + self * wb);
    }
    if (!near.length) { bw.set(adds[0].w[0], 1); cw = 1; }
    // Occlusion against the whole figure: armpits, under straps, behind plates.
    let occ = 0;
    for (const [dd, ww] of AO_STEPS) {
      const f = figure(all, null, x + gx * dd, y + gy * dd, z + gz * dd, dd);
      occ += Math.max(0, Math.min(1.4, (dd - f) / dd)) * ww;
    }
    if (figure(all, layer, x + gx * 0.002, y + gy * 0.002, z + gz * 0.002, 0.01) < -0.0045) hid[v / 3] = 1;
    const ao = Math.max(0.28, 1 - occ);
    if (mat === MAT.eye) {
      // iris and pupil by facing; the socket's own geometry shades the rest
      const f = gz; const q = f > 0.975 ? 0.02 : f > 0.90 ? 0.12 : 0.62;
      r = q * (f > 0.90 ? 0.8 : 1); gg = q * (f > 0.90 ? 0.9 : 0.95); b = q * 0.88; cw = 1;
    }
    out.col.push(r / cw, gg / cw, b / cw);
    out.sur.push(mat, ao);
    const top = [...bw].sort((p, q) => q[1] - p[1]).slice(0, 4); let s = 0; for (const t of top) s += t[1];
    for (let n = 0; n < 4; n++) { out.si.push(top[n]?.[0] ?? 0); out.sw.push(top[n] ? top[n][1] / s : 0); }
  }
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const i = z * sz + y * sy + x, s = F[i] < 0;
    if (s !== F[i + 1] < 0) quad(vid[i], vid[i - sy], vid[i - sy - sz], vid[i - sz], s);
    if (s !== F[i + sy] < 0) quad(vid[i], vid[i - sz], vid[i - 1 - sz], vid[i - 1], s);
    if (s !== F[i + sz] < 0) quad(vid[i], vid[i - 1], vid[i - 1 - sy], vid[i - sy], s);
  }
}
/**
 * Distance to the finished figure, layer by layer, honouring each layer's
 * carves — a face inside a hood is open to the air, not buried in cloth.
 */
function figure(layers, skip, x, y, z, reach) {
  let best = reach;
  for (const l of layers) {
    if (l === skip) continue;
    let f = reach;
    for (const q of l.add) {
      const b = q.b; if (x < b[0] - reach || y < b[1] - reach || z < b[2] - reach || x > b[3] + reach || y > b[4] + reach || z > b[5] + reach) continue;
      const d = dist(q, x, y, z); if (d < f) f = d;
    }
    if (f >= best) continue;
    for (const q of l.cut) {
      const b = q.b; if (x < b[0] || y < b[1] || z < b[2] || x > b[3] || y > b[4] || z > b[5]) continue;
      const d = -dist(q, x, y, z); if (d > f) f = d;
    }
    if (f < best) best = f;
  }
  return best;
}
const AO_STEPS = [[0.014, 0.22], [0.035, 0.30], [0.08, 0.34]];

/** Distance from a point to the blended surface of some layers. */
export function surfaceDistance(layers, x, y, z) {
  let best = 1;
  for (const l of layers) {
    let f = 1;
    for (const q of l.prims) { const d = dist(q, x, y, z); if (q.s > 0) { const k = Math.max(q.k, 1e-5), e = Math.max(k - Math.abs(f - d), 0) / k; f = Math.min(f, d) - e * e * k * 0.25; } else f = Math.max(f, -d); }
    if (f < best) best = f;
  }
  return best;
}

/** @returns transferable typed arrays for one level of detail */
export function sculpt(layers, scale = 1) {
  const out = { pos: [], nor: [], col: [], sur: [], si: [], sw: [], idx: [] };
  for (const l of layers) { for (const q of l.prims) q.b = bounds(q, 0); l.add = l.prims.filter((q) => q.s > 0); l.cut = l.prims.filter((q) => q.s < 0); }
  for (const l of layers) {
    if (scale > 1.5 && l.tiny) continue;
    meshLayer(l, layers, l.h * scale, out);
  }
  const n = out.pos.length / 3, map = new Int32Array(n).fill(-1); let m = 0;
  for (let i = 0; i < out.idx.length; i++) { const v = out.idx[i]; if (map[v] < 0) map[v] = m++; out.idx[i] = map[v]; }
  const pick = (a, w) => { const o = new Float32Array(m * w); for (let v = 0; v < n; v++) if (map[v] >= 0) for (let c = 0; c < w; c++) o[map[v] * w + c] = a[v * w + c]; return o; };
  return {
    pos: pick(out.pos, 3), nor: pick(out.nor, 3), col: pick(out.col, 3), sur: pick(out.sur, 2),
    si: Uint16Array.from(pick(out.si, 4)), sw: pick(out.sw, 4), idx: new Uint32Array(out.idx),
  };
}

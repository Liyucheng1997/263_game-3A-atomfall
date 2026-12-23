import * as THREE from 'three';
import { box, cyl, sphere, place, lump, catenary } from './GeoKit.js';
import { sweep } from './Sculpt.js';

/**
 * KETTLE SPRING — forty people under an interstate.
 *
 * Every speaker used to stand alone in open grass. This builds the place they
 * are talking about around the marks DIALOGUE already puts them on: a clinic
 * behind the doctor, a counter in front of the trader, the pump house and its
 * tank, a radio shack, bunks, a fire everyone ends up at, and a scrap wall with
 * two gates. Offsets are metres from the spawn point, the same frame the NPC
 * definitions use.
 */
const RUST = 0x9a5a36, TIN = 0xb7b1a2, OLIVE = 0x6f7552, PLANK = 0x9b8a6c, BONE = 0xd9d0b8, TURQ = 0x76a8a0, RED = 0x9d3c2c;

/** Corrugated sheet, both faces. */
function tin(w, l, waves = Math.max(3, Math.round(w / 0.115))) {
  const nx = waves * 6, g = new THREE.PlaneGeometry(w, l, nx, 1).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(((p.getX(i) + w / 2) / w) * waves * Math.PI * 2) * 0.018);
  g.computeVertexNormals();
  const back = g.clone(), ix = back.index.array; for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
  const n = back.attributes.normal; for (let i = 0; i < n.array.length; i++) n.array[i] *= -1;
  return [g, back];
}

export function buildSettlement(B, { hf, origin, rnd }) {
  const X = (x) => origin.x + x, Z = (z) => origin.z + z, Y = (x, z) => hf.heightAt(X(x), Z(z));
  const o = { rnd, grime: 0.35, span: 1.6, jitter: 0.08 };
  const put = (mat, g, x, y, z, color, yaw = 0, rx = 0, rz = 0) => { place(g, X(x), y, Z(z), rx, yaw, rz); B.add(mat, g, color, o); return g; };
  const sheet = (x, y, z, w, l, color, yaw, rx, rz = 0) => { for (const g of tin(w, l)) put('metal', g, x, y, z, color, yaw, rx, rz); };
  const post = (x, z, h, r = 0.055, color = PLANK) => put('wood', cyl(r * 0.85, r, h + 0.4, 9), x, Y(x, z) + h / 2 - 0.2, z, color, rnd() * 6);

  /** Local frame helper: +z is the open front. */
  const frame = (cx, cz, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (lx, lz) => [cx + lx * c + lz * s, cz - lx * s + lz * c]; };

  const shack = (cx, cz, yaw, w, d, { h = 2.35, roof = RUST, wall = [PLANK, TIN, OLIVE], open = true, canvas = false } = {}) => {
    const L = frame(cx, cz, yaw), y = Y(cx, cz);
    for (const [px, pz, ph] of [[-w / 2, d / 2, h + 0.35], [w / 2, d / 2, h + 0.35], [-w / 2, -d / 2, h], [w / 2, -d / 2, h]]) { const [a, b] = L(px, pz); post(a, b, ph); }
    const pitch = Math.atan2(0.35, d);
    const n = Math.round(w / 0.85);
    for (let i = 0; i < n; i++) { const [a, b] = L(-w / 2 + (i + 0.5) * (w / n), 0.05); sheet(a, y + h + 0.24 + (i % 2) * 0.02, b, w / n + 0.10, d + 0.75 + rnd() * 0.25, rnd() < 0.7 ? roof : TIN, yaw + (rnd() - 0.5) * 0.03, -pitch); }
    const panel = (lx, lz, pw, turn) => {
      const m = wall[(rnd() * wall.length) | 0], [a, b] = L(lx, lz), ph = h - 0.1 - rnd() * 0.25;
      if (m === PLANK) { const k = Math.max(2, Math.round(pw / 0.19)); for (let i = 0; i < k; i++) { const off = -pw / 2 + (i + 0.5) * (pw / k), [q, r] = L(lx + (turn ? 0 : off), lz + (turn ? off : 0)); put('wood', box(turn ? 0.026 : pw / k - 0.012, ph - rnd() * 0.12, turn ? pw / k - 0.012 : 0.026), q, y + ph / 2, r, m, yaw, 0, (rnd() - 0.5) * 0.018); } } else {
        for (const g of tin(pw + 0.06, ph)) { g.rotateX(Math.PI / 2); if (turn) g.rotateY(Math.PI / 2); put('metal', g, a, y + ph / 2, b, m, yaw); }
      }
    };
    const nb = Math.round(w / 0.95), ns = Math.round(d / 0.95);
    for (let i = 0; i < nb; i++) panel(-w / 2 + (i + 0.5) * (w / nb), -d / 2, w / nb, false);
    for (let i = 0; i < ns; i++) for (const s of [-1, 1]) if (!(open && i === ns - 1 && s > 0)) panel(s * w / 2, -d / 2 + (i + 0.5) * (d / ns), d / ns, true);
    for (let i = 0; i < 5; i++) { const [a, b] = L(-w / 2 + 0.3 + i * ((w - 0.6) / 4), 0); put('wood', box((w - 0.6) / 4 - 0.02, 0.05, d - 0.2), a, y + 0.045, b, 0x7d6d54, yaw); }
    if (canvas) { const [a, b] = L(0, d / 2 + 0.75); put('fabric', box(w + 0.1, 0.02, 1.5), a, y + h + 0.05, b, canvas, yaw, 0.30); for (const s of [-1, 1]) { const [q, r] = L(s * w / 2, d / 2 + 1.4); post(q, r, h - 0.35, 0.03); } }
    const wx = Math.abs(Math.cos(yaw)) * w / 2 + Math.abs(Math.sin(yaw)) * 0.1, wz = Math.abs(Math.sin(yaw)) * w / 2 + Math.abs(Math.cos(yaw)) * 0.1, [bx, bz] = L(0, -d / 2);
    B.collide(X(bx), y + h / 2, Z(bz), wx, h / 2, wz, { kind: 'wall' });
    for (const s of [-1, 1]) { const [sx, sz] = L(s * w / 2, 0); B.collide(X(sx), y + h / 2, Z(sz), Math.abs(Math.sin(yaw)) * d / 2 + 0.08, h / 2, Math.abs(Math.cos(yaw)) * d / 2 + 0.08, { kind: 'wall' }); }
    return L;
  };
  const crate = (x, z, s = 0.5, y = Y(x, z), c = PLANK) => { put('wood', box(s, s * 0.8, s), x, y + s * 0.4, z, c, rnd() * 3); };
  const drum = (x, z, c = RUST, y = Y(x, z)) => { const g = cyl(0.29, 0.29, 0.86, 20); put('metal', g, x, y + 0.43, z, c, rnd() * 6); for (const k of [0.28, 0.58]) put('metal', cyl(0.302, 0.302, 0.03, 20), x, y + k, z, c); };
  const bottle = (x, y, z, c, r = 0.035, h = 0.2) => { put('metal', cyl(r, r, h, 9), x, y + h / 2, z, c); put('metal', cyl(r * 0.4, r * 0.55, h * 0.4, 7), x, y + h * 1.15, z, c); };
  const cot = (L, y, lx, lz, yaw, c) => { const [a, b] = L(lx, lz); put('metal', box(0.78, 0.04, 1.85), a, y + 0.42, b, 0x5a5c58, yaw); put('fabric', box(0.74, 0.12, 1.8), a, y + 0.50, b, BONE, yaw); const [e, f] = L(lx, lz + 0.25); put('fabric', box(0.80, 0.07, 1.25), e, y + 0.575, f, c, yaw, 0, 0.02); const [g, h] = L(lx, lz - 0.72); put('fabric', box(0.5, 0.13, 0.32), g, y + 0.60, h, BONE, yaw, 0.12); for (const s of [-1, 1]) for (const t of [-1, 1]) { const [q, r] = L(lx + s * 0.35, lz + t * 0.85); put('metal', box(0.03, 0.42, 0.03), q, y + 0.21, r, 0x5a5c58, yaw); } };

  // ------------------------------------------------------------ the clinic
  { const L = shack(7.2, -14.6, 0, 5.6, 4.4, { roof: TIN, wall: [BONE, TIN, TURQ], canvas: BONE }), y = Y(7.2, -14.6);
    cot(L, y, -1.9, -0.7, 0, OLIVE); cot(L, y, -0.7, -0.7, 0, TURQ); cot(L, y, 0.5, -0.7, 0, RED);
    for (const [dx, k] of [[0, 1]]) { const [a, b] = L(2.2 + dx, -1.4); put('metal', box(0.9, 1.7, 0.42), a, y + 0.85, b, BONE, 0); for (let s = 0; s < 3; s++) { put('metal', box(0.8, 0.03, 0.44), a, y + 0.4 + s * 0.45, b + 0.22, TIN); for (let i = 0; i < 5; i++) bottle(a - 0.3 + i * 0.15, y + 0.42 + s * 0.45, b + 0.30, [TURQ, RED, BONE, 0x7a5a2c][(rnd() * 4) | 0], 0.022 + rnd() * 0.014, 0.10 + rnd() * 0.08); } void k; }
    const [sx, sz] = L(0, 2.25); put('fabric', box(1.05, 1.05, 0.03), sx, y + 2.25, sz + 0.03, 0xe8e2d0, 0); put('metal', box(0.76, 0.22, 0.02), sx, y + 2.25, sz + 0.06, 0xa82a20); put('metal', box(0.22, 0.76, 0.02), sx, y + 2.25, sz + 0.06, 0xa82a20); }

  // --------------------------------------------------------- trader's counter
  { const yaw = 0.35, L = shack(-9.2, -20.2, yaw, 4.6, 3.2, { roof: RUST, wall: [PLANK, OLIVE], canvas: RED }), y = Y(-9.2, -20.2);
    const [a, b] = L(0, 1.35); put('wood', box(4.2, 0.07, 0.75), a, y + 1.0, b, PLANK, yaw); put('metal', tin(4.0, 0.95)[0].rotateX(Math.PI / 2), a + Math.sin(yaw) * 0.34, y + 0.5, b + Math.cos(yaw) * 0.34, OLIVE, yaw); B.collide(X(a), y + 0.5, Z(b), 2.1, 0.5, 0.75, { kind: 'counter' });
    for (let i = 0; i < 14; i++) { const [q, r] = L(-1.9 + i * 0.29, 1.25 + (rnd() - 0.5) * 0.35); if (rnd() < 0.6) bottle(q, y + 1.035, r, [TURQ, RED, 0x7a5a2c, BONE, OLIVE][(rnd() * 5) | 0], 0.03 + rnd() * 0.02, 0.14 + rnd() * 0.12); else put('metal', box(0.14 + rnd() * 0.16, 0.10 + rnd() * 0.14, 0.14), q, y + 1.1, r, [OLIVE, RUST, TIN][(rnd() * 3) | 0], rnd() * 3); }
    for (let i = 0; i < 4; i++) { const [q, r] = L(-1.7 + i * 1.1, -1.1); crate(q, r, 0.5 + rnd() * 0.2, y + 0.07); if (rnd() < 0.6) crate(q + 0.05, r, 0.4, y + 0.55, OLIVE); } }

  // ------------------------------------------------ pump house, tank and well
  { const L = shack(1.0, 24.4, Math.PI, 5.4, 4.0, { h: 2.6, roof: TIN, wall: [PLANK, RUST, TIN] }), y = Y(1, 24.4); void L;
    const tx = 6.4, tz = 25.2, ty = Y(tx, tz);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { put('metal', box(0.13, 5.2, 0.13), tx + a * 1.15, ty + 2.4, tz + b * 1.15, RUST, 0, b * 0.05, -a * 0.05); B.collide(X(tx + a * 1.15), ty + 2.4, Z(tz + b * 1.15), 0.12, 2.5, 0.12, { kind: 'post' }); }
    for (const h of [1.6, 3.4]) for (const [dx, dz, w, d] of [[0, -1.12, 2.3, 0.05], [0, 1.12, 2.3, 0.05], [-1.12, 0, 0.05, 2.3], [1.12, 0, 0.05, 2.3]]) put('metal', box(w, 0.08, d), tx + dx, ty + h, tz + dz, RUST);
    put('metal', cyl(1.55, 1.55, 2.2, 36), tx, ty + 6.05, tz, TURQ); put('metal', new THREE.ConeGeometry(1.72, 0.75, 36), tx, ty + 7.5, tz, RUST); for (const h of [5.1, 6.05, 7.0]) put('metal', cyl(1.575, 1.575, 0.07, 36), tx, ty + h, tz, RUST);
    const pipe = sweep([new THREE.Vector3(X(tx), ty + 5, Z(tz)), new THREE.Vector3(X(tx), ty + 0.6, Z(tz)), new THREE.Vector3(X(tx - 1.2), ty + 0.35, Z(tz - 2)), new THREE.Vector3(X(3.4), Y(3.4, 16.8) + 0.35, Z(16.8))], [0.075, 0.075, 0.075, 0.075], 12); B.add('metal', pipe, RUST, o);
    for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, x = 3 + Math.cos(a) * 1.25, z = 16.4 + Math.sin(a) * 1.25; put('concrete', lump(0.26, 2, rnd, 0.7, 0.18), x, Y(x, z) + 0.16, z, 0x9a9284, rnd() * 6); }
    drum(-2.6, 21.6); drum(-3.2, 22.0, TURQ); crate(-2.9, 22.8, 0.6); void y; }

  // ---------------------------------------------------------- the wash-o-rama
  { const yaw = Math.PI * 0.62, L = shack(-22.4, 17.6, yaw, 6.4, 3.6, { roof: RUST, wall: [TIN, RUST, OLIVE], canvas: OLIVE }), y = Y(-22.4, 17.6);
    for (let i = 0; i < 5; i++) { const [a, b] = L(-2.4 + i * 1.15, -1.1); put('metal', box(0.72, 0.95, 0.68), a, y + 0.54, b, i % 2 ? BONE : TURQ, yaw + (rnd() - 0.5) * 0.12); const [c, d] = L(-2.4 + i * 1.15, -0.74); const g = new THREE.TorusGeometry(0.21, 0.035, 10, 26); put('chrome', g, c, y + 0.52, d, 0xb8bab4, yaw); }
    for (const [dx, dz] of [[-3.6, 3.4], [-1.4, 4.0], [1.6, 4.0], [3.8, 3.3]]) { const [a, b] = L(dx, dz), yy = Y(a, b); for (let k = 0; k < 3; k++) for (let i = 0; i < 3 - k; i++) { const g = new THREE.CapsuleGeometry(0.16, 0.42, 4, 10); g.rotateZ(Math.PI / 2); g.scale(1, 0.72, 1.15); const [q, r] = L(dx + (i - (2 - k) / 2) * 0.62, dz); put('fabric', g, q, yy + 0.12 + k * 0.21, r, 0x9a8a68, yaw + (rnd() - 0.5) * 0.15); } B.collide(X(a), yy + 0.3, Z(b), 0.8, 0.36, 0.5, { kind: 'sandbag' }); } }

  // -------------------------------------------------------------- radio shack
  { const yaw = -0.8, L = shack(26.4, -25.6, yaw, 3.8, 3.2, { roof: TIN, wall: [PLANK, TIN] }), y = Y(26.4, -25.6), [ax, az] = L(-1.6, -2.2);
    for (let k = 0; k < 9; k++) { const s = 0.42 - k * 0.036, h = y + k * 1.15; for (const [a, b] of [[-1, -1], [1, -1], [0, 1]]) put('metal', cyl(0.022, 0.022, 1.2, 6), ax + a * s, h + 0.6, az + b * s, RUST, 0, 0, 0); put('metal', box(s * 2.1, 0.03, 0.03), ax, h + 1.15, az - s, RUST); put('metal', box(0.03, 0.03, s * 2.1), ax + s * 0.5, h + 1.15, az, RUST, 0.45); }
    put('metal', cyl(0.012, 0.018, 3.4, 6), ax, y + 11.9, az, TIN); for (const h of [8.2, 9.0, 9.7]) put('metal', box(1.7 - (h - 8) * 0.4, 0.025, 0.025), ax, y + h, az, TIN, 0.4);
    const [bx, bz] = L(0.4, -1.0); put('metal', box(1.6, 0.8, 0.55), bx, y + 0.45, bz, OLIVE, yaw); for (let i = 0; i < 3; i++) { const [q, r] = L(-0.1 + i * 0.5, -0.95); put('metal', box(0.44, 0.36, 0.40), q, y + 1.04, r, [TIN, OLIVE, RUST][i], yaw); } }

  // --------------------------------------------------- bunks round the edge
  for (const [x, z, yaw, w, d, cv] of [[-15.5, 3.2, 1.45, 4.2, 3.4, OLIVE], [17.5, 7.2, -1.7, 4.4, 3.4, false], [18.8, -7.4, -1.35, 4.0, 3.2, TURQ], [-14.6, -8.2, 1.2, 4.2, 3.2, false], [15.2, 25.8, -2.5, 4.0, 3.2, BONE]]) {
    const L = shack(x, z, yaw, w, d, { roof: rnd() < 0.5 ? RUST : TIN, canvas: cv }), y = Y(x, z) + 0.06; cot(L, y, -w / 2 + 0.6, -0.4, yaw, [OLIVE, RED, TURQ][(rnd() * 3) | 0]); if (w > 4) cot(L, y, w / 2 - 0.6, -0.4, yaw, 0x7a6a4c);
    const [a, b] = L(0, -d / 2 + 0.5); crate(a, b, 0.55, y); bottle(a, y + 0.45, b, RED); const [c, e] = L(w / 2 + 0.6, d / 2 - 0.4); drum(c, e, rnd() < 0.5 ? RUST : OLIVE);
  }

  // ------------------------------------------------------------ the fire
  const fx = -2.6, fz = 3.4, fy = Y(fx, fz);
  for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283; put('concrete', lump(0.17 + rnd() * 0.05, 2, rnd, 0.75, 0.2), fx + Math.cos(a) * 0.62, fy + 0.10, fz + Math.sin(a) * 0.62, 0x7d7468, rnd() * 6); }
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283, g = cyl(0.045, 0.06, 0.85, 8); put('wood', g, fx + Math.cos(a) * 0.20, fy + 0.26, fz + Math.sin(a) * 0.20, 0x2a211a, -a + Math.PI / 2, 0.95); }
  for (const s of [-1, 1]) put('metal', cyl(0.018, 0.018, 1.35, 7), fx + s * 0.75, fy + 0.62, fz, RUST, 0, 0, s * 0.10); put('metal', cyl(0.016, 0.016, 1.5, 7), fx, fy + 1.24, fz, RUST, 0, 0, Math.PI / 2);
  { const k = sphere(0.17, 20, 14); k.scale(1, 0.85, 1); put('metal', k, fx, fy + 0.86, fz, 0x2d2c2b); put('metal', cyl(0.012, 0.012, 0.24, 6), fx, fy + 1.12, fz, RUST); }
  for (const [a, r, c] of [[0.4, 2.2, PLANK], [2.2, 2.3, PLANK], [3.6, 2.1, OLIVE], [5.2, 2.4, PLANK]]) { const x = fx + Math.cos(a) * r, z = fz + Math.sin(a) * r, y = Y(x, z); const g = cyl(0.19, 0.21, 1.7, 14); put(c === PLANK ? 'wood' : 'fabric', g, x, y + 0.20, z, c, Math.PI / 2 - a, Math.PI / 2); B.collide(X(x), y + 0.2, Z(z), 0.55, 0.2, 0.55, { kind: 'log' }); }

  // ------------------------------------------------------- lights on wires
  const bulbs = [], poles = [[-8, -3], [4, -5.5], [10.5, 3], [8.5, 13], [-3.5, 13.5], [-11.5, 8]];
  for (const [x, z] of poles) { post(x, z, 3.7, 0.07); B.collide(X(x), Y(x, z) + 1.8, Z(z), 0.09, 1.9, 0.09, { kind: 'post' }); }
  poles.forEach(([x, z], i) => {
    const [u, w] = poles[(i + 1) % poles.length], a = [X(x), Y(x, z) + 3.6, Z(z)], b = [X(u), Y(u, w) + 3.6, Z(w)];
    B.add('metal', catenary(...a, ...b, 0.55, 14, 0.009), 0x26231f, o);
    for (let k = 1; k < 6; k++) { const t = k / 6, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.55 * Math.sin(t * Math.PI) - 0.09, a[2] + (b[2] - a[2]) * t]; const g = sphere(0.038, 10, 8); g.translate(...p); B.add('bulb', g, 0xffffff, { rnd, grime: 0, jitter: 0, bleach: 0 }); bulbs.push(p); }
  });

  // --------------------------------------------------------- the scrap wall
  const R = 40, gates = [0.15, 3.6];
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * 6.283; if (gates.some((g) => Math.abs(((a - g + 9.42) % 6.283) - 3.1415) < 0.12)) continue;
    const x = Math.cos(a) * R, z = Math.sin(a) * R, y = Y(x, z), h = 2.0 + rnd() * 0.9, w = 2.72, yaw = -a + Math.PI / 2;
    if (Math.abs(Y(x + 1, z) - Y(x - 1, z)) > 2.2 || Math.abs(Y(x, z) - origin.y) > 3.6) continue;
    if (rnd() < 0.72) for (const g of tin(w, h)) { g.rotateX(Math.PI / 2); put('metal', g, x, y + h / 2 - 0.15, z, [RUST, TIN, OLIVE, TURQ][(rnd() * 4) | 0], yaw, 0, (rnd() - 0.5) * 0.06); } else for (let k = 0; k < 8; k++) { const s = (k - 3.5) * 0.33; put('wood', box(0.30, h + rnd() * 0.4, 0.045), x - Math.sin(a) * s, y + h / 2 - 0.1, z + Math.cos(a) * s, PLANK, yaw, 0, (rnd() - 0.5) * 0.05); }
    post(x * 1.012, z * 1.012, h + 0.35, 0.08); B.collide(X(x), y + h / 2, Z(z), Math.abs(Math.sin(a)) * w / 2 + 0.12, h / 2, Math.abs(Math.cos(a)) * w / 2 + 0.12, { kind: 'wall' });
  }
  return { fire: new THREE.Vector3(X(fx), fy + 0.25, Z(fz)), bulbs };
}

/** Flames: three crossed cards of scrolling noise. Billboards read flat. */
export function createFire(at) {
  const u = { uT: { value: 0 } }, g = new THREE.Group(), geo = new THREE.PlaneGeometry(0.95, 1.35).translate(0, 0.62, 0);
  const m = new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 v; varying vec3 w; void main(){ v = uv; w = (modelMatrix * vec4(position,1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w,1.); }',
    fragmentShader: `varying vec2 v; varying vec3 w; uniform float uT;
      float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec2 p=vec2((v.x-.5)*2.,v.y); float s=w.x*3.1+w.z*2.7;
        float t=n(vec2(p.x*2.6+s,p.y*3.2-uT*2.9))*.6+n(vec2(p.x*6.+s,p.y*7.-uT*4.6))*.4;
        float b=1.-abs(p.x)*(1.25+p.y*1.6); float f=clamp(b*1.15-p.y*1.05+(t-.5)*1.25*(.35+p.y),0.,1.);
        f*=smoothstep(0.,.07,p.y); vec3 c=mix(vec3(1.,.16,.02),vec3(1.,.72,.28),smoothstep(.25,.85,f));
        gl_FragColor=vec4(c*f*f*3.4,1.); }`,
  });
  for (let i = 0; i < 3; i++) { const q = new THREE.Mesh(geo, m); q.rotation.y = (i / 3) * Math.PI; g.add(q); }
  g.position.copy(at);
  const light = new THREE.PointLight(0xff8a3c, 16, 15, 1.7);
  light.position.set(0, 0.8, 0); g.add(light);
  return { group: g, update(t) { u.uT.value = t; light.intensity = 15 + Math.sin(t * 11) * 2 + Math.sin(t * 17.3 + 1) * 2.2 + Math.sin(t * 5.1) * 1.4; light.position.x = Math.sin(t * 7) * 0.05; } };
}

import * as THREE from 'three';
import { SculptBuilder } from './SculptBuilder.js';
import { MAT } from './Clay.js';
import { PAL, jitter } from '../rigs/Materials.js';
import { LAYERS } from '../rigs/Bodies.js';

/**
 * Figure sculpts. Anatomy first — skull, cheekbone, brow, deltoid, calf — then
 * clothing as separate volumes over it, then hardware strapped on top.
 */
const { skin, cloth, leather, metal, hair, eye } = MAT;
const SIDES = [['R', 1], ['L', -1]];
const C = (hex, rng, h = 0.012, s = 0.08, l = 0.07) => jitter(hex, rng, h, s, l).clone();
const mul = (c, k) => c.clone().multiplyScalar(k);

function head(b, spec, style, rng, kind) {
  const u = b.S * (style.headScale ?? spec.params?.headScale ?? 1);
  const o = (x = {}) => ({ layer: 'face', mat: skin, color: sk, k: 0.016 * u, rigid: true, ...x });
  const sk = C(style.skin, rng), dark = mul(sk, 0.72), H = 'head';
  const gh = kind === 'ghoul', br = kind === 'brute';
  const jaw = (br ? 1.28 : 1) * (0.94 + rng() * 0.14), wid = 0.95 + rng() * 0.10, brow = br ? 1.6 : gh ? 1.25 : 0.85 + rng() * 0.4, nose = 0.85 + rng() * 0.35;
  const rot = gh ? [3, 0.0045 * u, 34 / u] : null;
  const e = (x, y, z, rx, ry, rz, q = {}) => b.ell(H, x * u, y * u, z * u, rx * u, ry * u, rz * u, o({ d: rot, ...q }));
  const c = (p0, p1, r0, r1, q = {}) => b.cap(H, p0.map((v) => v * u), p1.map((v) => v * u), r0 * u, r1 * u, o({ ...q }));

  e(0, 0.142, -0.012, 0.076 * wid, 0.088, 0.096);                                  // cranium
  e(0, 0.120, 0.018, 0.069 * wid, 0.080, 0.074, { k: 0.03 * u });                  // forehead
  e(0, 0.066, 0.028, 0.054 * jaw, 0.062, 0.058, { k: 0.03 * u });                  // maxilla
  for (const s of [1, -1]) {
    c([s * 0.060 * jaw, 0.072, 0.000], [s * 0.030 * jaw, 0.012, 0.060], 0.019, 0.015, { k: 0.026 * u }); // mandible
    e(s * 0.046 * wid, 0.082, 0.056, 0.022, 0.015, 0.020, { k: 0.022 * u });       // cheekbone
    if (gh) e(s * 0.050, 0.050, 0.052, 0.014, 0.026, 0.020, { carve: true, k: 0.02 * u });
    c([s * 0.012, 0.118, 0.083], [s * 0.050 * wid, 0.118, 0.063], 0.0095 * brow, 0.0085 * brow, { k: 0.016 * u }); // brow
    e(s * 0.031, 0.099, 0.090, 0.0185, 0.0130, 0.016, { carve: true, k: 0.014 * u }); // socket
    b.ell(H, s * 0.031 * u, 0.0985 * u, 0.0695 * u, 0.0128 * u, 0.0128 * u, 0.0128 * u, { layer: 'eyes', mat: eye, color: 0xd8d0c0, rigid: true, k: 0 });
    c([s * 0.017, 0.1035, 0.0800], [s * 0.046, 0.1012, 0.0715], 0.0056, 0.0050, { k: 0.004 * u, color: dark });  // upper lid
    c([s * 0.019, 0.0905, 0.0785], [s * 0.044, 0.0915, 0.0710], 0.0044, 0.0040, { k: 0.006 * u });               // lower lid
    if (!gh) {
      e(s * 0.0745 * wid, 0.092, -0.010, 0.0075, 0.030, 0.019, { rot: [0.12, s * 0.42, s * -0.10], k: 0.006 * u });
      e(s * 0.0800 * wid, 0.096, -0.005, 0.0060, 0.017, 0.0095, { rot: [0.1, s * 0.42, 0], carve: true, k: 0.005 * u });
    } else e(s * 0.073, 0.092, -0.008, 0.009, 0.013, 0.012, { k: 0.006 * u });
  }
  if (gh) { e(0, 0.080, 0.092, 0.011, 0.016, 0.014, { carve: true, k: 0.008 * u, color: dark }); } else {
    c([0, 0.108, 0.080], [0, 0.073, 0.098], 0.0075, 0.0112 * nose, { k: 0.010 * u });                            // nose
    for (const s of [1, -1]) { e(s * 0.0108 * nose, 0.0685, 0.092, 0.0078, 0.0068, 0.0092, { k: 0.006 * u }); e(s * 0.0062, 0.0615, 0.0985, 0.0034, 0.0040, 0.0042, { carve: true, k: 0.003 * u }); }
  }
  const lip = new THREE.Color(0x8a4a3c).lerp(sk, gh ? 0.85 : 0.48);
  for (const s of [1, -1]) {
    c([0, 0.0475, 0.0905], [s * 0.021, 0.0430, 0.0800], 0.0056, 0.0030, { k: 0.007 * u, color: lip });
    c([0, 0.0345, 0.0880], [s * 0.019, 0.0385, 0.0785], 0.0066, 0.0030, { k: 0.007 * u, color: lip });
    c([0, 0.0415, 0.0975], [s * 0.022, 0.0405, 0.0855], 0.0020, 0.0016, { carve: true, k: 0.003 * u });
  }
  e(0, 0.013, 0.066, 0.021 * jaw, 0.017, 0.017, { k: 0.018 * u });                 // chin
  const nk = spec.get('neck'), nr = br ? 1.55 : 1;
  b.cap('neck', [0, -0.055 * b.S, -0.006 * u], [0, nk.length + 0.045 * u, -0.004 * u], 0.056 * u * nr, 0.052 * u * nr, o({ k: 0.03 * u, rigid: false, d: rot }));
  for (const s of [1, -1]) b.cap('neck', [s * 0.022 * u, -0.045 * b.S, 0.036 * u], [s * 0.050 * u, nk.length + 0.045 * u, -0.012 * u], 0.0125 * u, 0.013 * u, o({ k: 0.014 * u, rigid: false }));
  if (br) for (const s of [1, -1]) c([s * 0.020, 0.030, 0.080], [s * 0.024, 0.062, 0.096], 0.0065, 0.0025, { k: 0.003 * u, color: PAL.bone });   // tusks

  // Hair. Skipped under anything that covers the crown.
  const L = style.layers ?? [], covered = ['potHelmet', 'hood', 'brimHat', 'homburg'].some((n) => L.includes(n));
  const hc = C(style.hair ?? PAL.hair, rng, 0.02, 0.1, 0.06), ho = (x) => ({ layer: 'hair', mat: hair, color: hc, k: 0.014 * u, rigid: true, d: [2, 0.011 * u, 46 / u], ...x });
  if (L.includes('mohawk')) {
    for (let i = 0; i < 9; i++) { const t = i / 8, a = -0.55 + t * 2.3; const y = 0.142 + Math.cos(a) * 0.080, z = -0.012 - Math.sin(a) * 0.088 + 0.004; const h = 0.032 + Math.sin(t * Math.PI) * 0.050; b.cap(H, [0, y * u, z * u], [0, (y + Math.cos(a) * h) * u, (z - Math.sin(a) * h) * u], 0.0125 * u, 0.0045 * u, ho({ k: 0.010 * u, d: [2, 0.006 * u, 70 / u] })); }
  } else if (L.includes('hair')) {
    b.ell(H, 0, 0.152 * u, -0.022 * u, 0.086 * u, 0.090 * u, 0.098 * u, ho());
    b.ell(H, 0, 0.100 * u, -0.058 * u, 0.074 * u, 0.066 * u, 0.056 * u, ho());
    for (const s of [1, -1]) b.ell(H, s * 0.070 * u, 0.112 * u, 0.004 * u, 0.017 * u, 0.034 * u, 0.026 * u, ho());
    b.box(H, 0, 0.070 * u, 0.112 * u, 0.070 * u, 0.088 * u, 0.056 * u, 0.02 * u, { ...ho({ d: [2, 0.010 * u, 60 / u] }), carve: true });
  } else if (!covered && !gh && !br) b.ell(H, 0, 0.150 * u, -0.016 * u, 0.0785 * u, 0.0830 * u, 0.0955 * u, { ...ho({ d: null }), color: hc.clone().lerp(sk, 0.55) });
  if ((covered || rng() < 0.5) && !gh && !br && !L.includes('labCoat')) {            // beard
    b.ell(H, 0, 0.022 * u, 0.056 * u, 0.045 * jaw * u, 0.032 * u, 0.040 * u, ho({ layer: 'hair', k: 0.01 * u }));
    for (const s of [1, -1]) b.cap(H, [s * 0.004 * u, 0.0565 * u, 0.0890 * u], [s * 0.025 * u, 0.0475 * u, 0.0770 * u], 0.0065 * u, 0.0048 * u, ho({ k: 0.004 * u, d: [2, 0.004 * u, 70 / u] }));
    b.ell(H, 0, 0.040 * u, 0.098 * u, 0.016 * u, 0.0075 * u, 0.014 * u, { ...ho({ d: null }), carve: true });
  }
}

function hand(b, spec, side, s, col, mat, grip) {
  const H = `hand${side}`, S = b.S;   // the palm faces the body
  const pal = side === 'R' ? 1 : -1, o = (x = {}) => ({ layer: 'hands', mat, color: col, k: 0.010 * S, rigid: true, ...x });
  b.box(H, 0, 0.040 * S, 0.004 * S, 0.0155 * S, 0.044 * S, 0.040 * S, 0.014 * S, o({ k: 0.012 * S }));
  b.cap(`foreArm${side}`, [0, spec.get(`foreArm${side}`).length - 0.02 * S, 0], [0, spec.get(`foreArm${side}`).length + 0.02 * S, 0], 0.0265 * S, 0.0255 * S, o({ rigid: false, k: 0.014 * S }));
  const curl = grip ? [0.95, 1.55, 1.05] : [0.28, 0.42, 0.34];
  [[0.030, 1.0], [0.0105, 1.08], [-0.0095, 1.0], [-0.0275, 0.82]].forEach(([z, L], i) => {
    let x = 0, y = 0.080 * S, a = i === 0 && grip ? 0.35 : 0; const r = [0.0098, 0.0090, 0.0082, 0.0070].map((q) => q * S * (i === 3 ? 0.88 : 1));
    [0.040, 0.027, 0.021].forEach((len, j) => {
      a += curl[j] * (i === 0 && grip ? 0.45 : 1);
      const nx = x + Math.sin(a) * len * L * S * pal, ny = y + Math.cos(a) * len * L * S;
      b.cap(H, [x, y, z * S], [nx, ny, z * S * (1 - 0.04 * j)], r[j], r[j + 1], o({ k: 0.006 * S })); x = nx; y = ny;
    });
  });
  const t = grip ? [[pal * 0.006, 0.018, 0.034], [pal * 0.030, 0.050, 0.046], [pal * 0.046, 0.074, 0.026]] : [[pal * 0.004, 0.016, 0.036], [pal * 0.014, 0.050, 0.056], [pal * 0.018, 0.080, 0.058]];
  b.cap(H, t[0].map((v) => v * S), t[1].map((v) => v * S), 0.0145 * S, 0.0110 * S, o()); b.cap(H, t[1].map((v) => v * S), t[2].map((v) => v * S), 0.0108 * S, 0.0082 * S, o({ k: 0.006 * S }));

}

export function sculptHumanoid(spec, style, rng, kind = 'human') {
  const b = new SculptBuilder(spec), S = b.S, B = style.bulk ?? 1;
  const gh = kind === 'ghoul', br = kind === 'brute', L = new Set(style.layers ?? []);
  b.layer('face', 0.0046).layer('eyes', 0.0034, { tiny: true, soft: 0.001 }).layer('hair', 0.0066).layer('flesh', 0.0125).layer('hands', 0.0066)
    .layer('shirt', 0.0155).layer('pants', 0.0160).layer('boots', 0.0110).layer('gear', 0.0092).layer('plate', 0.0092);
  const sk = C(style.skin, rng), shirt = C(style.shirt, rng, 0.02, 0.12, 0.09), pants = C(style.pants, rng, 0.02, 0.12, 0.09), boots = C(style.boots ?? PAL.leatherDark, rng);
  const r = (v) => v * B * S, bare = style.sleeves === false || gh, short = style.sleeves === 'short';
  const rot = gh ? [3, 0.007 * S, 26] : null, fold = [1, 0.0085 * S, 10.5 / S];

  head(b, spec, style, rng, kind);

  // ------------------------------------------------------------- torso
  const T = { layer: 'shirt', mat: cloth, color: shirt, k: 0.05 * S, d: fold }, slim = gh ? 0.86 : 1;
  b.ell('pelvis', 0, 0.045 * S, 0.004 * S, r(0.146), 0.115 * S, r(0.108), T);
  b.ell('spine1', 0, 0.045 * S, 0.008 * S, r(0.146 * slim), 0.150 * S, r(0.104 * slim) * (br ? 1.15 : 1), T);
  b.ell('spine2', 0, 0.070 * S, 0.002 * S, r(0.168), 0.170 * S, r(0.114), T);
  for (const [side, s] of SIDES) {
    b.ell('spine3', s * r(0.070), -0.012 * S, r(0.056), r(0.082), 0.066 * S, r(0.054), { ...T, k: 0.04 * S });          // pectoral
    b.ell('spine2', s * r(0.088), 0.100 * S, -r(0.062), r(0.080), 0.120 * S, r(0.055), { ...T, k: 0.045 * S });         // lat / scapula
    b.cap('spine3', [s * 0.022 * S, 0.128 * S, -0.018 * S], [s * r(0.150), 0.086 * S, -0.008 * S], r(0.047), r(0.050), { ...T, k: 0.045 * S }); // trapezius
    void side;
  }
  if (gh) for (let i = 0; i < 5; i++) for (const s of [1, -1]) b.cap('spine2', [s * 0.030 * S, (0.105 - i * 0.042) * S, 0.112 * S * B], [s * 0.135 * S * B, (0.075 - i * 0.040) * S, 0.050 * S], 0.0085 * S, 0.007 * S, { ...T, layer: 'flesh', mat: skin, color: sk, k: 0.012 * S, d: rot });
  // Collar: a rolled band, open at the throat.
  if (!L.has('hood')) b.tube('neck', -0.038 * S, 0.018 * S, 0.075 * S * Math.max(1, B * 0.9), 0.072 * S * Math.max(1, B * 0.9), 0.066 * S * Math.max(1, B), 0.063 * S * Math.max(1, B), { layer: 'shirt', mat: cloth, color: mul(shirt, 0.86), k: 0.012 * S, shell: 0.0075 * S, round: 0.005, rot: [0.16, 0, 0], d: [1, 0.004 * S, 16] });
  // Placket and buttons.
  if (!bare && !gh) { b.box('spine2', 0, 0.035 * S, r(0.116), 0.014 * S, 0.160 * S, 0.010 * S, 0.004 * S, { ...T, k: 0.012 * S, color: mul(shirt, 0.92), d: null });
    for (let i = 0; i < 4; i++) b.ell('spine2', 0, (0.125 - i * 0.072) * S, r(0.1265), 0.0058 * S, 0.0058 * S, 0.004 * S, { layer: 'gear', mat: leather, color: PAL.bone, k: 0.001 }); }

  // -------------------------------------------------------------- arms
  for (const [side, s] of SIDES) {
    const U = `upperArm${side}`, F = `foreArm${side}`, u = spec.get(U), f = spec.get(F), m = br ? 1.12 : gh ? 0.88 : 1;
    const flesh = (x = {}) => ({ layer: 'flesh', mat: skin, color: sk, k: 0.028 * S, d: rot, ...x });
    if (bare || short || gh) {
      if (bare || gh) b.ell(U, 0, 0.018 * S, 0, r(0.060 * m), 0.082 * S, r(0.062 * m), flesh({ high: 0.6 }));
      b.cap(U, [0, 0.02 * S, 0], [0, u.length, 0], r(0.049 * m), r(0.038 * m), flesh());
      b.ell(U, 0, u.length * 0.52, r(0.016), r(0.040 * m), u.length * 0.30, r(0.040 * m), flesh());                         // biceps
      b.ell(U, 0, u.length * 0.46, -r(0.018), r(0.037 * m), u.length * 0.32, r(0.036 * m), flesh());                        // triceps
      b.cap(F, [0, 0, 0], [0, f.length, 0], r(0.037 * m), r(0.0245 * m), flesh({ zs: 0.94 }));
      b.ell(F, r(0.007) * s, f.length * 0.27, r(0.004), r(0.040 * m), f.length * 0.27, r(0.037 * m), flesh());
    }
    if (!bare) {
      const Z = { ...T, k: 0.032 * S };
      b.ell(U, 0, 0.012 * S, 0, r(0.069), 0.086 * S, r(0.071), { ...Z, high: 0.6, k: 0.05 * S });
      const end = short ? u.length * 0.72 : u.length;
      b.cap(U, [0, 0.02 * S, 0], [0, end, 0], r(0.058), r(short ? 0.062 : 0.049), Z);
      if (!short) {
        b.cap(F, [0, 0, 0], [0, f.length - 0.022 * S, 0], r(0.049), r(0.036), { ...Z, d: [5, 0.0040 * S, 120 / S] });
        b.tube(F, f.length - 0.050 * S, f.length - 0.006 * S, r(0.036), r(0.036), r(0.034), r(0.034), { ...Z, k: 0.005, d: null, color: mul(shirt, 0.85), round: 0.006 });
      } else b.tube(U, end - 0.012 * S, end + 0.030 * S, r(0.066), r(0.066), r(0.065), r(0.065), { ...Z, k: 0.006, color: mul(shirt, 0.88), round: 0.008, d: null });
    }
    hand(b, spec, side, s, style.gloves ? C(style.gloves, rng) : sk, style.gloves ? leather : skin, kind === 'human' && side === 'R' && style.armed !== false);
    if (gh) for (let i = 0; i < 4; i++) b.cap(`hand${side}`, [(side === 'R' ? 1 : -1) * 0.040 * S, 0.142 * S, (0.028 - i * 0.019) * S], [(side === 'R' ? 1 : -1) * 0.056 * S, 0.164 * S, (0.028 - i * 0.019) * S], 0.0055 * S, 0.0012 * S, { layer: 'hands', mat: hair, color: 0x2a2118, k: 0.002, rigid: true });
  }

  // -------------------------------------------------------------- legs
  const P = { layer: 'pants', mat: cloth, color: pants, k: 0.045 * S, d: [1, 0.0095 * S, 9 / S] };
  b.ell('pelvis', 0, -0.012 * S, -0.006 * S, r(0.152), 0.112 * S, r(0.116), P);
  for (const [side, s] of SIDES) {
    const TH = `thigh${side}`, SH = `shin${side}`, FT = `foot${side}`, t = spec.get(TH), h = spec.get(SH);
    b.ell('pelvis', s * r(0.062), -0.055 * S, -r(0.052), r(0.078), 0.086 * S, r(0.070), P);
    b.cap(TH, [0, 0.0, 0], [0, t.length, 0], r(0.083), r(0.060), { ...P, zs: 1.04 });
    b.ell(TH, 0, t.length * 0.40, r(0.020), r(0.070), t.length * 0.34, r(0.066), P);
    b.ell(SH, 0, 0.0, r(0.010), r(0.058), 0.062 * S, r(0.060), { ...P, k: 0.03 * S });                                       // knee
    b.cap(SH, [0, 0, 0], [0, h.length * 0.80, 0], r(0.058), r(0.056), { ...P, d: [5, 0.0062 * S, 74 / S] });
    b.ell(SH, 0, h.length * 0.30, -r(0.018), r(0.056), h.length * 0.27, r(0.054), P);
    // Boots: shaft, vamp, welt, lugged sole, heel block, toe cap.
    const Q = { layer: 'boots', mat: leather, color: boots, k: 0.018 * S };
    b.tube(SH, h.length * 0.56, h.length * 0.98, r(0.060), r(0.064), r(0.050), r(0.054), { ...Q, round: 0.012, d: [5, 0.0030 * S, 95 / S] });
    b.tube(SH, h.length * 0.535, h.length * 0.590, r(0.066), r(0.070), r(0.064), r(0.068), { ...Q, k: 0.006, round: 0.012, color: mul(boots, 0.8) });
    const A = spec.get(SH).tip, y0 = 0.036 * S, w = (dx, y, z) => new THREE.Vector3(A.x + dx * S, y, A.z + z * S), kb = Math.sqrt(B);
    b.capW(FT, w(0, y0 + 0.028 * S, 0.005), w(s * 0.006, y0 + 0.004 * S, 0.128), 0.044 * S * kb, 0.037 * S * kb, { ...Q, rigid: true });
    b.capW(FT, w(0, y0 + 0.036 * S, -0.022), w(0, y0 + 0.010 * S, -0.028), 0.040 * S * kb, 0.038 * S * kb, { ...Q, rigid: true });
    b.capW(FT, w(s * 0.004, y0 + 0.002 * S, 0.142), w(s * 0.006, y0 - 0.002 * S, 0.160), 0.0405 * S * kb, 0.034 * S * kb, { ...Q, k: 0.008, rigid: true, color: mul(boots, 0.85) });
    const sole = (z, hz, hx) => b._push(2, new THREE.Matrix4().makeTranslation(A.x + s * 0.004 * S, 0.0115 * S, A.z + z * S), [hx * S * kb, 0.0125 * S, hz * S, 0.008 * S], FT, { ...Q, color: 0x1c1a18, k: 0.004, rigid: true });
    sole(0.105, 0.088, 0.044); sole(-0.030, 0.034, 0.039);
    for (let i = 0; i < 4; i++) b.capW(FT, w(-0.020, y0 + (0.062 - i * 0.013) * S, 0.030 + i * 0.020), w(0.020, y0 + (0.062 - i * 0.013) * S, 0.030 + i * 0.020), 0.0036 * S, 0.0036 * S, { ...Q, color: 0x6a5a44, k: 0.001, rigid: true });
  }
  // Belt, buckle, loops.
  const BL = { layer: 'gear', mat: leather, color: C(PAL.leather, rng), k: 0.003 };
  b.tube('pelvis', 0.040 * S, 0.082 * S, r(0.157), r(0.121), r(0.156), r(0.119), { ...BL, shell: 0.006 * S, round: 0.003 });
  b.box('pelvis', 0, 0.061 * S, r(0.1235), 0.026 * S, 0.022 * S, 0.006 * S, 0.004 * S, { ...BL, mat: metal, color: PAL.brass });
  b.box('pelvis', 0, 0.061 * S, r(0.1295), 0.015 * S, 0.012 * S, 0.006 * S, 0.002 * S, { ...BL, mat: metal, color: PAL.brass, carve: true });

  // ---------------------------------------------------------- wardrobe
  for (const n of style.layers ?? []) {
    if (n === 'hair' || n === 'mohawk') continue;
    const f = OUTFIT[n];
    if (f) f(b, spec, S, style, rng, r); else LAYERS[n]?.(b, spec, S, style, rng);
  }
  return b;
}

/** Sculpted replacements for wardrobe pieces that were stacks of boxes. */
const OUTFIT = {
  scrapPlate(b, spec, S, style, rng, r) {
    const m = C(rng() < 0.5 ? PAL.rust : PAL.steel, rng, 0.02, 0.12, 0.08), o = { layer: 'plate', mat: metal, color: m, k: 0.003, d: [4, 0.006 * S, 13 / S], low: 0.1, high: 0.1 };
    // A car door, cut down and beaten round a chest.
    b.tube('spine2', -0.055 * S, 0.168 * S, r(0.176), r(0.142), r(0.188), r(0.150), { ...o, shell: 0.0065 * S });
    b.box('spine2', 0, 0.05 * S, -0.16 * S, 0.30 * S, 0.24 * S, 0.120 * S, 0.02 * S, { ...o, carve: true, d: null });
    for (const s of [1, -1]) b.box('spine2', s * 0.215 * S, 0.165 * S, 0.04 * S, 0.105 * S, 0.105 * S, 0.26 * S, 0.05 * S, { ...o, carve: true, d: null });
    b.tube('spine1', -0.050 * S, 0.030 * S, r(0.162), r(0.128), r(0.166), r(0.132), { ...o, color: mul(m, 0.75), shell: 0.0065 * S });
    b.box('spine1', 0, 0, -0.17 * S, 0.30 * S, 0.12 * S, 0.120 * S, 0.02 * S, { ...o, carve: true, d: null });
    for (const [x, y] of [[-0.10, 0.13], [0.10, 0.13], [-0.13, 0.0], [0.13, 0.0], [-0.05, -0.035], [0.05, -0.035]]) b.ell('spine2', x * S, y * S, Math.sqrt(Math.max(0.02, 1 - (x / 0.18) ** 2)) * 0.155 * S * (style.bulk ?? 1), 0.0095 * S, 0.0095 * S, 0.007 * S, { ...o, layer: 'gear', d: null, color: PAL.steelDark });
    for (const s of [1, -1]) b.strap([['spine3', s * 0.098 * S, 1.34 * S, 0.13 * S], ['spine3', s * 0.100 * S, 1.42 * S, 0.11 * S], ['spine3', s * 0.098 * S, 1.475 * S, 0.03 * S], ['spine3', s * 0.092 * S, 1.44 * S, -0.08 * S], ['spine3', s * 0.085 * S, 1.32 * S, -0.13 * S]], 0.032, { color: PAL.leatherDark });
  },
  pauldron(b, spec, S, style, rng, r) {
    const side = style.pauldronSide ?? 'R', U = `upperArm${side}`, s = side === 'R' ? 1 : -1, m = C(PAL.rust, rng, 0.02, 0.12, 0.08), o = { layer: 'plate', mat: metal, color: m, k: 0.003, d: [4, 0.005 * S, 15 / S], rigid: true };
    for (let i = 0; i < 3; i++) { const y = -0.030 + i * 0.044, R = 0.098 - i * 0.007; b.ell(U, 0, y * S, 0, R * S * 1.02, 0.074 * S, R * S * 1.06, { ...o, color: mul(m, 1 - i * 0.12) }); b.ell(U, 0, (y + 0.016) * S, 0, (R - 0.009) * S, 0.074 * S, (R - 0.009) * S * 1.05, { ...o, carve: true, d: null }); }
    const n = style.spikes ?? 3;
    for (let i = 0; i < n; i++) { const a = -0.85 + (i / Math.max(1, n - 1)) * 1.7; const d = [-s * 0.55 * Math.cos(a), -0.62, Math.sin(a) * 0.85], l = Math.hypot(...d); const p = d.map((v) => (v / l) * 0.080 * S), q = d.map((v) => (v / l) * 0.175 * S); b.cap(U, p, q, 0.0135 * S, 0.0016 * S, { ...o, layer: 'gear', color: PAL.steel, d: null }); }
    b.strap([['spine3', s * 0.140 * S, 1.44 * S, 0.06 * S], ['spine3', s * 0.085 * S, 1.39 * S, 0.12 * S], ['spine2', 0, 1.31 * S, 0.13 * S], ['spine2', -s * 0.095 * S, 1.22 * S, 0.11 * S], ['spine2', -s * 0.155 * S, 1.17 * S, 0.02 * S]], 0.030, { color: PAL.leatherDark });
    void r;
  },
  medicalSatchel(b, spec, S, style, rng, r) {
    b.strap([['spine3', 0.12 * S, 1.45 * S, 0.02 * S], ['spine3', 0.09 * S, 1.40 * S, 0.11 * S], ['spine2', 0.01 * S, 1.27 * S, 0.13 * S], ['spine1', -0.09 * S, 1.12 * S, 0.12 * S], ['pelvis', -0.16 * S, 0.98 * S, 0.06 * S]], 0.036, { color: C(PAL.leather, rng) });
    b.box('pelvis', -r(0.205), -0.045 * S, 0.020 * S, 0.040 * S, 0.075 * S, 0.075 * S, 0.018 * S, { layer: 'gear', mat: leather, color: C(PAL.leather, rng), k: 0.004, noChild: true }); b.box('pelvis', -r(0.212), -0.008 * S, 0.020 * S, 0.041 * S, 0.042 * S, 0.079 * S, 0.014 * S, { layer: 'gear', mat: leather, color: PAL.leatherDark, k: 0.002, noChild: true });
    const u = S * (style.headScale ?? 1), o = { layer: 'gear', mat: leather, color: PAL.leatherDark, k: 0.003, rigid: true };
    b.tube('head', 0.156 * u, 0.174 * u, 0.0900 * u, 0.1040 * u, 0.0860 * u, 0.1000 * u, { ...o, shell: 0.004 * u, z: -0.018 * u }); b.cap('head', [0, 0.178 * u, 0.082 * u], [0, 0.184 * u, 0.094 * u], 0.0290 * u, 0.0285 * u, { ...o, mat: metal, color: PAL.chrome });
  },
  gasMask(b, spec, S, style, rng) {
    const u = S * (style.headScale ?? 1), o = { layer: 'gear', mat: leather, color: 0x3a3833, k: 0.012 * u, rigid: true }, m = { ...o, mat: metal, color: PAL.steelDark, k: 0.003 };
    b.ell('head', 0, 0.082 * u, 0.044 * u, 0.074 * u, 0.082 * u, 0.066 * u, o); b.cap('head', [0, 0.050 * u, 0.075 * u], [0, 0.044 * u, 0.112 * u], 0.034 * u, 0.024 * u, o);
    for (const s of [1, -1]) {
      b.cap('head', [s * 0.034 * u, 0.104 * u, 0.082 * u], [s * 0.037 * u, 0.105 * u, 0.112 * u], 0.0265 * u, 0.0270 * u, { ...m, color: PAL.brass }); b.ell('head', s * 0.0375 * u, 0.105 * u, 0.122 * u, 0.0215 * u, 0.0215 * u, 0.0120 * u, { ...m, mat: MAT.glow, color: 0xc88a2c });
      b.cap('head', [s * 0.030 * u, 0.036 * u, 0.090 * u], [s * 0.060 * u, 0.024 * u, 0.112 * u], 0.0230 * u, 0.0260 * u, m); b.cap('head', [s * 0.058 * u, 0.025 * u, 0.111 * u], [s * 0.068 * u, 0.021 * u, 0.119 * u], 0.0285 * u, 0.0285 * u, { ...m, color: 0x595a4c });
    }
    b.tube('head', 0.112 * u, 0.134 * u, 0.0905 * u, 0.106 * u, 0.0900 * u, 0.105 * u, { ...o, k: 0.002, shell: 0.004 * u, z: -0.010 * u, color: PAL.leatherDark });
  },
  weldingGoggles(b, spec, S, style, rng) {
    const u = S * (style.headScale ?? 1), up = style.gogglesUp ? 0.055 : 0, o = { layer: 'gear', mat: leather, color: PAL.leatherDark, k: 0.006 * u, rigid: true };
    b.tube('head', (0.090 + up) * u, (0.114 + up) * u, 0.0855 * u, 0.1025 * u, 0.0855 * u, 0.1020 * u, { ...o, shell: 0.0045 * u, z: -0.010 * u });
    for (const s of [1, -1]) { b.cap('head', [s * 0.033 * u, (0.101 + up) * u, 0.066 * u], [s * 0.035 * u, (0.102 + up) * u, 0.104 * u], 0.0270 * u, 0.0265 * u, { ...o, mat: metal, color: PAL.brass, k: 0.003 }); b.ell('head', s * 0.0355 * u, (0.102 + up) * u, 0.1165 * u, 0.0205 * u, 0.0205 * u, 0.0120 * u, { ...o, mat: metal, color: 0x14231c, k: 0.001 }); }
    b.cap('head', [-0.014 * u, (0.103 + up) * u, 0.100 * u], [0.014 * u, (0.103 + up) * u, 0.100 * u], 0.006 * u, 0.006 * u, { ...o, mat: metal, color: PAL.brass });
  },
  hood(b, spec, S, style, rng) {
    const u = S * (style.headScale ?? 1), c = C(style.hoodColor ?? PAL.clothOliveDark, rng), o = { layer: 'shirt', mat: cloth, color: c, k: 0.03 * u, d: [1, 0.009 * S, 14 / S] };
    b.ell('head', 0, 0.128 * u, -0.022 * u, 0.104 * u, 0.128 * u, 0.128 * u, { ...o, rigid: true }); b.cap('head', [0, 0.215 * u, -0.045 * u], [0, 0.205 * u, -0.105 * u], 0.050 * u, 0.026 * u, { ...o, rigid: true });
    b.ell('head', 0, 0.092 * u, 0.060 * u, 0.080 * u, 0.108 * u, 0.098 * u, { ...o, carve: true, k: 0.012 * u, d: null, rigid: true });
    b.tube('spine3', 0.055 * S, 0.165 * S, 0.182 * S, 0.142 * S, 0.092 * S, 0.092 * S, { ...o, k: 0.04 * S, round: 0.02 });
    b.cap('neck', [0, -0.02 * S, -0.055 * S], [0, 0.07 * S, -0.045 * S], 0.066 * S, 0.074 * S, o);
  },
  potHelmet(b, spec, S, style, rng) {
    const u = S * (style.headScale ?? 1), o = { layer: 'plate', mat: metal, color: C(PAL.steelDark, rng), k: 0.004, rigid: true, d: [4, 0.004 * u, 22 / u] };
    b.ell('head', 0, 0.142 * u, -0.014 * u, 0.0995 * u, 0.1080 * u, 0.1160 * u, o); b.tube('head', 0.108 * u, 0.122 * u, 0.1220 * u, 0.1380 * u, 0.1010 * u, 0.1175 * u, { ...o, z: -0.012 * u });
    b.box('head', 0, 0.020 * u, 0, 0.2 * u, 0.090 * u, 0.2 * u, 0.004 * u, { ...o, carve: true, d: null }); b.ell('head', 0, 0.132 * u, -0.014 * u, 0.0890 * u, 0.0990 * u, 0.1050 * u, { ...o, carve: true, d: null });
    for (const s of [1, -1]) b.cap('head', [s * 0.088 * u, 0.110 * u, 0.010 * u], [s * 0.040 * u, 0.000, 0.058 * u], 0.0052 * u, 0.0052 * u, { ...o, layer: 'gear', mat: leather, color: PAL.leatherDark, d: null });
  },
  longCoat(b, spec, S, style, rng, r) {
    const len = (style.coatLength ?? 0.6) * S, c = C(style.coatColor ?? PAL.clothOliveDark, rng), o = { layer: 'coat', mat: cloth, color: c, k: 0.03 * S, d: [1, 0.013 * S, 7 / S] };
    b.layer('coat', 0.0118);
    // The sheet must stay thicker than its own folds are deep, or it tears.
    b.tube('pelvis', -len, 0.10 * S, r(0.236), r(0.220), r(0.186), r(0.166), { ...o, shell: 0.0190 * S, d: [1, 0.0065 * S, 5.5 / S], noChild: true });
    b.tube('spine1', -0.05 * S, 0.16 * S, r(0.182), r(0.150), r(0.192), r(0.152), { ...o, shell: 0.0150 * S, d: [1, 0.0050 * S, 9 / S] }); b.tube('spine2', -0.02 * S, 0.19 * S, r(0.192), r(0.152), r(0.198), r(0.152), { ...o, shell: 0.0150 * S, d: [1, 0.0050 * S, 9 / S] });
    b.box('pelvis', 0, -len * 0.5, 0.24 * S, 0.030 * S, len * 0.62, 0.14 * S, 0.01 * S, { ...o, carve: true, d: null, k: 0.004 }); b.box('spine2', 0, 0.02 * S, 0.21 * S, 0.034 * S, 0.24 * S, 0.12 * S, 0.01 * S, { ...o, carve: true, d: null, k: 0.004 });
    for (const [side, s] of SIDES) {
      const U = `upperArm${side}`, F = `foreArm${side}`, u = spec.get(U), f = spec.get(F);
      b.cap('spine3', [s * 0.03 * S, 0.125 * S, -0.02 * S], [s * r(0.165), 0.092 * S, -0.004 * S], r(0.056), r(0.060), { ...o, k: 0.045 * S }); b.ell(U, 0, 0.014 * S, 0, r(0.078), 0.090 * S, r(0.080), { ...o, high: 0.6, k: 0.05 * S });
      b.cap(U, [0, 0.02 * S, 0], [0, u.length, 0], r(0.067), r(0.058), o); b.cap(F, [0, 0, 0], [0, f.length - 0.03 * S, 0], r(0.058), r(0.050), { ...o, d: [5, 0.005 * S, 90 / S] });
      b.tube(F, f.length - 0.075 * S, f.length - 0.012 * S, r(0.056), r(0.056), r(0.056), r(0.056), { ...o, k: 0.006, d: null, color: mul(c, 0.8), round: 0.008 });
      b.box('spine3', s * r(0.062), -0.050 * S, r(0.130), 0.036 * S, 0.125 * S, 0.0075 * S, 0.006 * S, { ...o, k: 0.008, d: null, color: mul(c, 0.84), rot: [-0.10, s * 0.42, s * 0.20] });
      b.box('pelvis', s * r(0.150), -0.115 * S, r(0.105), 0.050 * S, 0.018 * S, 0.012 * S, 0.006 * S, { ...o, k: 0.006, d: null, color: mul(c, 0.84), rot: [0, s * 0.8, 0], noChild: true });
    }
    b.tube('neck', -0.055 * S, 0.030 * S, 0.108 * S, 0.100 * S, 0.084 * S, 0.080 * S, { ...o, shell: 0.0095 * S, k: 0.01, d: null, color: mul(c, 0.84), rot: [0.22, 0, 0] });
  },
  labCoat(b, spec, S, style, rng, r) { OUTFIT.longCoat(b, spec, S, { ...style, coatColor: PAL.clothLab, coatLength: 0.44 }, rng, r); },
  backpack(b, spec, S, style, rng) {
    const c = C(PAL.canvasBag, rng), o = { layer: 'gear', mat: cloth, color: c, k: 0.022 * S, d: [1, 0.008 * S, 13 / S] };
    b.box('spine2', 0, 0.045 * S, -0.195 * S, 0.128 * S, 0.165 * S, 0.066 * S, 0.045 * S, o); b.box('spine2', 0, 0.190 * S, -0.190 * S, 0.118 * S, 0.038 * S, 0.070 * S, 0.030 * S, { ...o, color: mul(c, 0.86) });
    b.box('spine2', 0, -0.030 * S, -0.272 * S, 0.074 * S, 0.062 * S, 0.026 * S, 0.018 * S, { ...o, k: 0.012 * S });
    b.cap('spine2', [-0.150 * S, 0.262 * S, -0.180 * S], [0.150 * S, 0.258 * S, -0.180 * S], 0.050 * S, 0.050 * S, { ...o, k: 0.006, color: C(PAL.clothOlive, rng) });
    for (const s of [1, -1]) { for (const [y, z] of [[0.262, -0.126]]) b.tube('spine2', -0.010 * S, 0.010 * S, 0.054 * S, 0.054 * S, 0.054 * S, 0.054 * S, { layer: 'gear', mat: leather, color: PAL.leatherDark, k: 0.002, shell: 0.004 * S, x: s * 0.085 * S, y: y * S, z: -0.180 * S, rot: [0, 0, Math.PI / 2] }); 
      b.strap([['spine2', s * 0.150 * S, 1.13 * S, 0.02 * S], ['spine2', s * 0.125 * S, 1.23 * S, 0.10 * S], ['spine3', s * 0.105 * S, 1.36 * S, 0.12 * S], ['spine3', s * 0.105 * S, 1.45 * S, 0.06 * S], ['spine3', s * 0.105 * S, 1.475 * S, -0.02 * S], ['spine3', s * 0.095 * S, 1.42 * S, -0.10 * S]], 0.038, { color: PAL.leather }); }
    b.cap('spine2', [0.142 * S, -0.06 * S, -0.190 * S], [0.142 * S, 0.045 * S, -0.190 * S], 0.030 * S, 0.030 * S, { layer: 'gear', mat: metal, color: PAL.clothTurq, k: 0.003 });
  },
  webbing(b, spec, S, style, rng, r) {
    const c = C(PAL.clothOlive, rng), o = { layer: 'gear', mat: cloth, color: c, k: 0.005 };
    for (const s of [1, -1]) b.strap([['pelvis', s * 0.100 * S, 1.00 * S, 0.11 * S], ['spine1', s * 0.095 * S, 1.12 * S, 0.12 * S], ['spine2', s * 0.088 * S, 1.24 * S, 0.12 * S], ['spine3', s * 0.082 * S, 1.36 * S, 0.12 * S], ['spine3', s * 0.082 * S, 1.45 * S, 0.07 * S], ['spine3', s * 0.080 * S, 1.475 * S, 0.0], ['spine3', s * 0.070 * S, 1.42 * S, -0.09 * S], ['spine2', s * 0.045 * S, 1.27 * S, -0.12 * S], ['spine1', s * 0.030 * S, 1.09 * S, -0.11 * S]], 0.036, { mat: cloth, color: c });
    b.strap([['spine2', -0.14 * S, 1.26 * S, 0.06 * S], ['spine2', -0.07 * S, 1.27 * S, 0.12 * S], ['spine2', 0.07 * S, 1.27 * S, 0.12 * S], ['spine2', 0.14 * S, 1.26 * S, 0.06 * S]], 0.028, { mat: cloth, color: c });
    for (const [x, z, a] of [[-0.105, 0.100, -0.65], [-0.040, 0.128, -0.15], [0.058, 0.126, 0.25], [0.135, 0.070, 1.05]]) { b.box('pelvis', x * r(1), -0.005 * S, z * r(1), 0.031 * S, 0.044 * S, 0.020 * S, 0.012 * S, { ...o, k: 0.004, rot: [0, a, 0], noChild: true, d: [1, 0.004, 22] }); b.box('pelvis', x * r(1.07), 0.026 * S, z * r(1.07), 0.033 * S, 0.018 * S, 0.018 * S, 0.008 * S, { ...o, color: mul(c, 0.78), rot: [0, a, 0], noChild: true }); }
  },
  bandolier(b, spec, S, style, rng, r) {
    const n = 13, hints = [];
    for (let i = 0; i <= n; i++) { const t = i / n, x = 0.155 - t * 0.31, y = 1.43 - t * 0.33; hints.push([y > 1.34 ? 'spine3' : y > 1.19 ? 'spine2' : 'spine1', x * S, y * S, 0.13 * Math.sqrt(Math.max(0.05, 1 - (x / 0.17) ** 2)) * S]); }
    const P = b.strap(hints, 0.046, { color: PAL.leather });
    for (let i = 1; i < n; i++) { const q = P[i], t = P[i + 1].p.clone().sub(P[i - 1].p).normalize(), up = new THREE.Vector3().crossVectors(q.n, t).normalize(), c = q.p.clone().addScaledVector(q.n, 0.0115 * S); b.capW(q.bone, c.clone().addScaledVector(up, -0.021 * S), c.clone().addScaledVector(up, 0.021 * S), 0.0078 * S, 0.0062 * S, { layer: 'gear', mat: metal, color: PAL.brass, k: 0.001 }); }
    b.strap([['spine3', 0.150 * S, 1.44 * S, 0.02 * S], ['spine3', 0.10 * S, 1.42 * S, -0.10 * S], ['spine2', 0, 1.28 * S, -0.12 * S], ['spine1', -0.12 * S, 1.12 * S, -0.08 * S]], 0.046, { color: PAL.leather });
    void r;
  },
  bracers(b, spec, S, style, rng, r) {
    for (const [side] of SIDES) { const F = `foreArm${side}`, f = spec.get(F); b.tube(F, f.length * 0.36, f.length * 0.92, r(0.046), r(0.045), r(0.036), r(0.036), { layer: 'gear', mat: leather, color: C(PAL.leather, rng), k: 0.004, round: 0.008 }); for (const t of [0.46, 0.64, 0.82]) { const R = 0.0475 - (t - 0.36) * 0.0175; b.tube(F, f.length * t, f.length * t + 0.015 * S, r(R + 0.002), r(R + 0.002), r(R + 0.001), r(R + 0.001), { layer: 'gear', mat: leather, color: PAL.leatherDark, k: 0.002, round: 0.003 }); b.box(F, 0, f.length * t + 0.0075 * S, r(R + 0.003), 0.008 * S, 0.009 * S, 0.004 * S, 0.002, { layer: 'gear', mat: metal, color: PAL.steel, k: 0.001 }); } }
  },
  kneepads(b, spec, S, style, rng, r) {
    for (const [side] of SIDES) { const H = `shin${side}`; const o = { layer: 'plate', mat: metal, color: C(PAL.steelDark, rng), k: 0.004, d: [4, 0.004 * S, 20 / S], rigid: true }; b.ell(H, 0, 0.012 * S, r(0.030), r(0.060), 0.074 * S, r(0.055), o); b.ell(H, 0, 0.012 * S, r(0.012), r(0.062), 0.090 * S, r(0.056), { ...o, carve: true, d: null }); for (const y of [-0.035, 0.050]) b.tube(H, (y - 0.009) * S, (y + 0.009) * S, r(0.066), r(0.068), r(0.066), r(0.068), { layer: 'gear', mat: leather, color: PAL.leatherDark, k: 0.002, shell: 0.0035 * S }); }
  },
  rags(b, spec, S, style, rng, r) {
    b.layer('rag', 0.0115);
    const c = C(style.ragColor ?? PAL.clothOliveDark, rng), o = { layer: 'rag', mat: cloth, color: c, k: 0.006, d: [1, 0.018 * S, 12 / S], noChild: true };
    b.tube('pelvis', -0.24 * S, 0.075 * S, r(0.215), r(0.175), r(0.166), r(0.130), { ...o, shell: 0.0065 * S });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283 + rng() * 0.4, w = 0.018 + rng() * 0.040, h = 0.05 + rng() * 0.14; b.ell('pelvis', Math.sin(a) * r(0.205), (-0.25 + h * 0.3) * S, Math.cos(a) * r(0.170), w * S, h * S, w * S, { ...o, carve: true, d: null }); }
    b.strap([['spine3', 0.12 * S, 1.45 * S, 0.02 * S], ['spine3', 0.08 * S, 1.38 * S, 0.12 * S], ['spine2', -0.02 * S, 1.25 * S, 0.13 * S], ['spine1', -0.12 * S, 1.12 * S, 0.10 * S], ['pelvis', -0.16 * S, 1.0 * S, 0.0]], 0.075, { mat: cloth, color: c, thick: 0.011, d: [1, 0.012 * S, 20 / S] });
  },
  ghoulLesions(b, spec, S, style, rng, r) {
    const raw = C(PAL.skinGhoulRaw, rng, 0.02, 0.15, 0.1);
    for (const [bone, R, n] of [['spine2', 0.150, 3], ['upperArmR', 0.046, 2], ['upperArmL', 0.046, 2], ['foreArmR', 0.034, 1], ['foreArmL', 0.034, 1]]) { const q = spec.get(bone); for (let i = 0; i < n; i++) { const a = rng() * 6.28; b.ell(bone, Math.sin(a) * r(R), q.length * (0.15 + rng() * 0.7), Math.cos(a) * r(R) * 0.78, 0.024 * S, (0.025 + rng() * 0.03) * S, 0.020 * S, { layer: 'flesh', mat: skin, color: raw, k: 0.012 * S, d: [3, 0.008 * S, 48] }); } }
    b.ell('head', 0.045 * S, 0.165 * S, 0.040 * S, 0.030 * S, 0.030 * S, 0.030 * S, { layer: 'face', mat: skin, color: raw, k: 0.02 * S, rigid: true, d: [3, 0.005 * S, 60] });
  },
  brimHat(b, spec, S, style, rng) {
    const u = S * (style.headScale ?? 1), c = C(PAL.clothOchre, rng), o = { layer: 'gear', mat: leather, color: c, k: 0.010 * u, rigid: true };
    b.ell('head', 0, 0.158 * u, -0.012 * u, 0.200 * u, 0.0105 * u, 0.190 * u, { ...o, d: [4, 0.020 * u, 7 / u] }); b.tube('head', 0.150 * u, 0.262 * u, 0.0960 * u, 0.1080 * u, 0.0800 * u, 0.0920 * u, { ...o, z: -0.012 * u, round: 0.018 });
    b.cap('head', [0, 0.278 * u, 0.060 * u], [0, 0.278 * u, -0.090 * u], 0.0200 * u, 0.0200 * u, { ...o, carve: true, k: 0.018 * u }); b.tube('head', 0.160 * u, 0.186 * u, 0.0985 * u, 0.1105 * u, 0.0965 * u, 0.1085 * u, { ...o, z: -0.012 * u, k: 0.001, color: PAL.leatherDark });
    b.tube('head', 0.02 * u, 0.150 * u, 0.085 * u, 0.098 * u, 0.086 * u, 0.100 * u, { ...o, carve: true, z: -0.012 * u });
  },
  homburg(b, spec, S, style, rng) {
    const u = S * (style.headScale ?? 1), c = C(style.hatColor ?? 0x4a4438, rng), o = { layer: 'gear', mat: cloth, color: c, k: 0.008 * u, rigid: true };
    b.ell('head', 0, 0.150 * u, -0.012 * u, 0.142 * u, 0.0110 * u, 0.158 * u, o); b.tube('head', 0.146 * u, 0.250 * u, 0.0930 * u, 0.1070 * u, 0.0820 * u, 0.0950 * u, { ...o, z: -0.012 * u, round: 0.024 }); b.cap('head', [0, 0.268 * u, 0.060 * u], [0, 0.268 * u, -0.090 * u], 0.018 * u, 0.018 * u, { ...o, carve: true, k: 0.018 * u }); b.tube('head', 0.156 * u, 0.184 * u, 0.0955 * u, 0.1095 * u, 0.0940 * u, 0.1080 * u, { ...o, z: -0.012 * u, k: 0.001, color: PAL.leatherDark });
    b.tube('head', 0.02 * u, 0.144 * u, 0.082 * u, 0.096 * u, 0.082 * u, 0.096 * u, { ...o, carve: true, z: -0.012 * u });
  },
  apron(b, spec, S, style, rng, r) {
    const c = C(style.apronColor ?? PAL.canvasBag, rng), o = { layer: 'coat', mat: cloth, color: c, k: 0.012 * S, d: [1, 0.012 * S, 8 / S], noChild: true }; b.layer('coat', 0.0115);
    b.tube('pelvis', -0.36 * S, 0.070 * S, r(0.192), r(0.170), r(0.176), r(0.144), { ...o, shell: 0.006 * S }); b.box('pelvis', 0, -0.15 * S, -0.20 * S, 0.30 * S, 0.30 * S, 0.215 * S, 0.01, { ...o, carve: true, d: null });
    b.tube('spine1', -0.06 * S, 0.24 * S, r(0.178), r(0.145), r(0.188), r(0.150), { ...o, noChild: false, shell: 0.006 * S, k: 0.02 * S, d: [1, 0.005 * S, 9 / S] }); b.box('spine1', 0, 0.08 * S, -0.20 * S, 0.30 * S, 0.30 * S, 0.255 * S, 0.01, { ...o, carve: true, d: null });
  },
  bruteHarness(b, spec, S, style, rng, r) {
    const m = C(PAL.steelDark, rng), o = { layer: 'plate', mat: metal, color: m, k: 0.004, d: [4, 0.007 * S, 10 / S], low: 0.1, high: 0.1 };
    b.tube('spine2', -0.08 * S, 0.150 * S, r(0.176), r(0.138), r(0.184), r(0.146), { ...o, shell: 0.0085 * S }); for (const s of [1, -1]) b.box('spine2', s * 0.255 * S * 1.2, 0.05 * S, 0, 0.115 * S, 0.24 * S, 0.12 * S, 0.03 * S, { ...o, carve: true, d: null });
    for (let i = 0; i < 6; i++) b.ell('spine2', (-0.15 + (i % 3) * 0.15) * S, (i < 3 ? 0.11 : -0.045) * S, r(0.150) * Math.sqrt(1 - ((i % 3) - 1) ** 2 * 0.35), 0.013 * S, 0.013 * S, 0.010 * S, { ...o, layer: 'gear', d: null, color: PAL.steel });
    for (const [side, s] of SIDES) { const U = `upperArm${side}`; b.ell(U, 0, 0.0, 0, r(0.082), 0.105 * S, r(0.084), { ...o, color: C(PAL.rust, rng), rigid: true }); b.ell(U, 0, 0.035 * S, 0, r(0.074), 0.105 * S, r(0.076), { ...o, carve: true, d: null, rigid: true }); b.cap('spine3', [s * 0.10 * S, 0.10 * S, 0.17 * S], [s * 0.13 * S, 0.13 * S, -0.02 * S], 0.022 * S, 0.022 * S, { layer: 'gear', mat: leather, color: PAL.leather, k: 0.006 });
      const F = `foreArm${side}`, f = spec.get(F); for (let i = 0; i < 4; i++) b.tube(F, f.length * (0.42 + i * 0.13), f.length * (0.42 + i * 0.13) + 0.018 * S, r(0.047 - i * 0.003), r(0.046 - i * 0.003), r(0.046 - i * 0.003), r(0.045 - i * 0.003), { layer: 'gear', mat: metal, color: PAL.rustDeep, k: 0.002, shell: 0.006 * S }); }
  },
};

// ---------------------------------------------------------------- creatures

export function sculptDog(spec, style, rng) {
  const b = new SculptBuilder(spec), S = b.S;
  b.layer('body', 0.0098).layer('face', 0.0055).layer('eyes', 0.0032, { tiny: true }).layer('gear', 0.006);
  const fur = C(style.fur ?? 0x55483a, rng, 0.03, 0.15, 0.1), dk = mul(fur, 0.55), pale = fur.clone().lerp(new THREE.Color(0x9a8464), 0.35), mange = C(PAL.skinGhoul, rng);
  const o = (x = {}) => ({ layer: 'body', mat: hair, color: fur, k: 0.05 * S, d: [2, 0.010 * S, 38], ...x });
  b.ell('pelvis', 0, 0.02 * S, 0, 0.088 * S, 0.125 * S, 0.108 * S, o({ color: dk }));
  b.ell('spine1', 0, 0.02 * S, -0.012 * S, 0.092 * S, 0.165 * S, 0.108 * S, o()); b.ell('spine2', 0, 0.03 * S, -0.030 * S, 0.104 * S, 0.165 * S, 0.150 * S, o()); b.ell('spine2', 0, 0.10 * S, -0.075 * S, 0.074 * S, 0.095 * S, 0.095 * S, o({ color: pale }));
  for (let i = 0; i < 5; i++) for (const s of [1, -1]) b.cap('spine1', [s * 0.080 * S, (0.10 + i * 0.036) * S, 0.05 * S], [s * 0.072 * S, (0.085 + i * 0.036) * S, -0.100 * S], 0.0095 * S, 0.0075 * S, o({ k: 0.018 * S, d: null, color: mange }));
  for (let i = 0; i < 7; i++) b.ell(i < 3 ? 'pelvis' : 'spine1', 0, (i < 3 ? 0.04 + i * 0.07 : (i - 3) * 0.06) * S, 0.112 * S, 0.012 * S, 0.020 * S, 0.016 * S, o({ k: 0.02 * S, color: dk }));
  const nk = spec.get('neck'); b.cap('neck', [0, -0.05 * S, -0.018 * S], [0, nk.length + 0.01 * S, 0], 0.092 * S, 0.066 * S, o()); b.cap('neck', [0, 0, 0.055 * S], [0, nk.length * 0.8, 0.052 * S], 0.040 * S, 0.028 * S, o({ color: dk, d: [2, 0.018 * S, 30] }));
  const f = (x = {}) => ({ layer: 'face', mat: hair, color: fur, k: 0.022 * S, rigid: true, d: [2, 0.004 * S, 60], ...x }), H = 'head';
  b.ell(H, 0, 0.020 * S, 0.010 * S, 0.064 * S, 0.078 * S, 0.060 * S, f()); b.cap(H, [0, 0.060 * S, -0.006 * S], [0, 0.172 * S, -0.016 * S], 0.040 * S, 0.0235 * S, f({ color: pale }));
  b.cap(H, [0, 0.050 * S, -0.045 * S], [0, 0.152 * S, -0.058 * S], 0.025 * S, 0.0140 * S, f({ k: 0.006 * S, color: dk })); b.ell(H, 0, 0.192 * S, -0.004 * S, 0.0165 * S, 0.0135 * S, 0.0130 * S, f({ mat: leather, color: 0x1a1512, k: 0.004 * S, d: null }));
  for (const s of [1, -1]) {
    b.ell(H, s * 0.044 * S, 0.040 * S, 0.004 * S, 0.026 * S, 0.034 * S, 0.028 * S, f()); b.ell(H, s * 0.037 * S, 0.070 * S, 0.026 * S, 0.0145 * S, 0.0130 * S, 0.0130 * S, f({ carve: true, k: 0.008 * S })); b.ell(H, s * 0.031 * S, 0.066 * S, 0.0215 * S, 0.0120 * S, 0.0120 * S, 0.0120 * S, { layer: 'eyes', mat: MAT.glow, color: 0x6a4a10, rigid: true, k: 0 });
    b.cap(H, [s * 0.042 * S, -0.010 * S, 0.045 * S], [s * 0.066 * S, -0.038 * S, 0.112 * S], 0.0230 * S, 0.0045 * S, f({ zs: 0.8, color: dk, k: 0.014 * S }));
    for (let i = 0; i < 4; i++) { b.cap(H, [s * 0.0165 * S, (0.165 - i * 0.022) * S, -0.030 * S], [s * 0.0175 * S, (0.167 - i * 0.022) * S, (i === 0 ? -0.056 : -0.043) * S], 0.0046 * S, 0.0010 * S, f({ mat: skin, color: PAL.bone, k: 0.001, d: null })); }
  }
  const t = spec.get('tail'); b.cap('tail', [0, 0, 0], [0, t.length * 0.55, 0.012 * S], 0.030 * S, 0.022 * S, o({ color: dk })); b.cap('tail', [0, t.length * 0.5, 0.010 * S], [0, t.length, -0.01 * S], 0.022 * S, 0.006 * S, o({ color: dk }));
  for (const [side, s] of SIDES) {
    for (const [a, r0, r1, m] of [[`upperArm${side}`, 0.056, 0.036, 0.052], [`foreArm${side}`, 0.034, 0.0215, 0], [`thigh${side}`, 0.070, 0.040, 0.066], [`shin${side}`, 0.040, 0.0205, 0]]) { const q = spec.get(a); b.cap(a, [0, 0, 0], [0, q.length, 0], r0 * S, r1 * S, o({ k: 0.03 * S, d: [2, 0.006 * S, 40] })); if (m) b.ell(a, s * 0.004 * S, q.length * 0.18, 0, m * 0.72 * S, q.length * 0.50, m * 1.15 * S, o()); }
    for (const p of [`hand${side}`, `foot${side}`]) { const q = spec.get(p); b.cap(p, [0, 0, 0], [0, q.length * 0.72, 0], 0.0245 * S, 0.0225 * S, o({ k: 0.02 * S, d: null, rigid: true })); for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.0125 * S; b.cap(p, [x, q.length * 0.62, 0.002 * S], [x * 1.25, q.length * 0.98, -0.004 * S], 0.0105 * S, 0.0085 * S, o({ k: 0.005 * S, d: null, rigid: true })); b.cap(p, [x * 1.25, q.length * 1.0, 0], [x * 1.3, q.length * 1.16, -0.006 * S], 0.0040 * S, 0.0010 * S, o({ mat: leather, color: 0x1a1512, k: 0.001, d: null, rigid: true })); } }
  }
  b.tube('neck', nk.length * 0.24, nk.length * 0.48, 0.092 * S, 0.092 * S, 0.088 * S, 0.088 * S, { layer: 'gear', mat: leather, color: PAL.leatherDark, k: 0.002, shell: 0.006 * S });
  for (let i = 0; i < 9; i++) { const a = (i / 9) * 6.283; b.cap('neck', [Math.sin(a) * 0.092 * S, nk.length * 0.36, Math.cos(a) * 0.092 * S], [Math.sin(a) * 0.132 * S, nk.length * 0.36, Math.cos(a) * 0.132 * S], 0.0085 * S, 0.0014 * S, { layer: 'gear', mat: metal, color: PAL.steel, k: 0.001 }); }
  return b;
}

export function sculptRoach(spec, style, rng) {
  const b = new SculptBuilder(spec), S = b.S;
  b.layer('body', 0.0052).layer('legs', 0.0038).layer('eyes', 0.004, { tiny: true });
  const c = C(style.shell ?? 0x5a3a24, rng, 0.02, 0.15, 0.1), dk = mul(c, 0.45), li = c.clone().lerp(new THREE.Color(0x8a5a30), 0.18);
  const o = (x = {}) => ({ layer: 'body', mat: MAT.chitin, color: c, k: 0.006 * S, ...x }), P = spec.get('pelvis'), T = spec.get('spine1'), H = spec.get('head');
  b.ell('pelvis', 0, P.length * 0.35, 0, 0.106 * S, 0.155 * S, 0.050 * S, o({ color: dk, rigid: true }));
  for (let i = 0; i < 6; i++) b.ell('pelvis', 0, (P.length * 0.35 - 0.135 * S) + i * 0.046 * S, 0.012 * S, (0.112 - Math.abs(i - 3) * 0.010) * S, 0.031 * S, (0.056 - Math.abs(i - 3) * 0.004) * S, o({ k: 0.003 * S, rigid: true, color: i % 2 ? c : mul(c, 0.8) }));
  for (const s of [1, -1]) { b.ell('pelvis', s * 0.047 * S, P.length * 0.30, 0.040 * S, 0.058 * S, 0.168 * S, 0.024 * S, o({ k: 0.004 * S, color: li, rot: [-0.06, s * 0.30, s * 0.03], rigid: true })); }
  b.ell('spine1', 0, T.length * 0.42, 0.022 * S, 0.102 * S, 0.074 * S, 0.052 * S, o({ color: li })); b.ell('spine1', 0, T.length * 0.42, 0, 0.082 * S, 0.066 * S, 0.044 * S, o({ color: dk }));
  b.ell('head', 0, H.length * 0.42, 0, 0.050 * S, 0.046 * S, 0.038 * S, o({ color: dk, rigid: true }));
  for (const s of [1, -1]) { b.ell('head', s * 0.036 * S, H.length * 0.62, 0.014 * S, 0.0165 * S, 0.019 * S, 0.0165 * S, { layer: 'eyes', mat: MAT.glow, color: 0x5a1408, rigid: true, k: 0 }); b.cap('head', [s * 0.018 * S, H.length * 0.8, -0.008 * S], [s * 0.004 * S, H.length * 0.8 + 0.044 * S, -0.012 * S], 0.0095 * S, 0.0020 * S, o({ layer: 'legs', color: dk, rigid: true })); }
  for (const n of ['antennaR', 'antennaL']) { const q = spec.get(n); b.cap(n, [0, 0, 0], [0, q.length, 0.012 * S], 0.0052 * S, 0.0032 * S, o({ layer: 'legs', color: dk, rigid: true })); }
  for (const s of ['R', 'L']) for (let k = 0; k < 3; k++) { const n = `leg${s}${k}`, q = spec.get(n); b.cap(n, [0, 0, 0], [0, q.length * 0.46, 0.022 * S], 0.0140 * S, 0.0100 * S, o({ layer: 'legs', rigid: true })); b.cap(n, [0, q.length * 0.46, 0.022 * S], [0, q.length * 0.84, 0.002 * S], 0.0088 * S, 0.0055 * S, o({ layer: 'legs', color: dk, rigid: true })); b.cap(n, [0, q.length * 0.84, 0.002 * S], [0, q.length, 0], 0.0050 * S, 0.0028 * S, o({ layer: 'legs', color: dk, rigid: true })); for (let i = 0; i < 4; i++) b.cap(n, [0, q.length * (0.50 + i * 0.09), 0.018 * S], [0, q.length * (0.53 + i * 0.09), 0.040 * S], 0.0034 * S, 0.0010 * S, o({ layer: 'legs', color: dk, rigid: true, k: 0.002 })); }
  return b;
}

import * as THREE from 'three';
import {
  MeshBuilder, wall, deck, box, cyl, cone, sphere, plane, place, lump, tint,
} from './GeoKit.js';
import { PROP_PALETTE } from './Materials.js';
import { clamp, lerp, smoothstep, mulberry32 } from '../../core/Noise.js';

/**
 * Parameterised building builders.
 *
 * Six functions produce the whole town. Each takes a seed and an options bag,
 * so a dozen storefronts differ in width, storey count, parapet profile,
 * signage, which corner collapsed and what is left inside — without a dozen
 * hand-authored meshes.
 *
 * All builders write into a shared `MeshBuilder` in **world space** and push
 * their collision AABBs onto it, so the entire town merges to ~9 draw calls.
 *
 * Structural damage rules used throughout:
 *  - Walls lose their tops from one end (`collapseFrom`), never uniformly.
 *  - Whatever the wall lost lands at its foot as rubble.
 *  - Concrete leaves rebar; timber leaves studs; brick leaves a spill.
 *  - Roofs collapse around one hole, and the joists under them stay.
 */

const SIGN_WORDS = [
  'ATOM-COLA', 'FIVE & DIME', 'HARDWARE', 'DRUG STORE', 'GROCER',
  'BARBER', 'FEED & SEED', 'APPLIANCE', 'SHOE REPAIR', 'LAUNDRY',
  'DINETTE', 'RADIO REPAIR',
];

const FACADE_COLORS = [
  0xa2745a, 0x9a8e78, 0x8d6a52, 0xa89076, 0x7d6f5e, 0xb0a186,
];

const TRIM_COLORS = [
  PROP_PALETTE.fadedTurquoise, PROP_PALETTE.cometRed, PROP_PALETTE.creamYellow,
  PROP_PALETTE.oliveDrab, PROP_PALETTE.pastelPink,
];

/* --------------------------------------------------------------- helpers */

function slab(B, matId, x, y, z, w, d, t, color, rnd, yaw = 0) {
  const g = box(w, t, d);
  place(g, x, y + t * 0.5, z, 0, yaw, 0);
  B.add(matId, g, color, { rnd, grime: 0.25, span: 0.6 });
}

/** Scatter interior junk so every enterable space tells one small story. */
function interiorJunk(B, x, y, z, w, d, rnd, kind, yaw = 0) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const put = (lx, lz) => ({ x: x + lx * cos - lz * sin, z: z + lx * sin + lz * cos });
  const n = 6 + (rnd() * 7) | 0;
  for (let i = 0; i < n; i++) {
    const p = put((rnd() - 0.5) * w * 0.82, (rnd() - 0.5) * d * 0.82);
    const r = rnd();
    if (r < 0.30) {
      // Fallen ceiling plaster and lath.
      const g = box(0.3 + rnd() * 0.9, 0.05, 0.3 + rnd() * 0.8);
      place(g, p.x, y + 0.03, p.z, (rnd() - 0.5) * 0.2, rnd() * 3.14, (rnd() - 0.5) * 0.2);
      B.add('plaster', g, 0x9a917e, { rnd, grime: 0.3, span: 0.4 });
    } else if (r < 0.52) {
      // Splintered furniture.
      const g = box(0.5 + rnd() * 0.7, 0.08, 0.22 + rnd() * 0.3);
      place(g, p.x, y + 0.05 + rnd() * 0.2, p.z, (rnd() - 0.5) * 0.9, rnd() * 3.14, (rnd() - 0.5) * 0.9);
      B.add('wood', g, 0x7a6a53, { rnd, grime: 0.4, span: 0.5 });
    } else if (r < 0.68) {
      const g = cyl(0.16, 0.17, 0.5, 8);
      place(g, p.x, y + 0.25, p.z, Math.PI / 2 * (rnd() < 0.6 ? 1 : 0), rnd() * 3.14, 0);
      B.add('metal', g, rnd() < 0.5 ? 0x6a4a30 : PROP_PALETTE.fadedTurquoise, { rnd, grime: 0.5, span: 0.6 });
    } else if (r < 0.84) {
      const g = lump(0.14 + rnd() * 0.16, 0, rnd, 0.55, 0.5);
      place(g, p.x, y + 0.08, p.z, 0, rnd() * 3.14, 0);
      B.add('concrete', g, 0x8d8677, { rnd, grime: 0.4, span: 0.4 });
    } else {
      // Paper — twenty years of it, drifted into the corners.
      const g = box(0.22 + rnd() * 0.2, 0.012, 0.3 + rnd() * 0.2);
      place(g, p.x, y + 0.012, p.z, 0, rnd() * 3.14, 0);
      B.add('plaster', g, 0xbdb49c, { rnd, grime: 0.2, span: 0.3 });
    }
  }
  if (kind === 'shop') {
    // A counter, because a shop without one is a box.
    const p = put(0, -d * 0.28);
    const c1 = box(w * 0.5, 1.0, 0.62);
    place(c1, p.x, y + 0.5, p.z, 0, yaw, 0);
    B.add('wood', c1, 0x8a7150, { rnd, grime: 0.45, span: 1 });
    const c2 = box(w * 0.52, 0.06, 0.7);
    place(c2, p.x, y + 1.02, p.z, 0, yaw, 0);
    B.add('metal', c2, PROP_PALETTE.boneWhite, { rnd, grime: 0.3, span: 1 });
    B.collide(p.x, y + 0.5, p.z, w * 0.26, 0.5, 0.35, { kind: 'counter' });
    // Shelving along the back wall, half of it toppled.
    for (let s = 0; s < 3; s++) {
      const q = put(-w * 0.3 + s * w * 0.3, d * 0.38);
      const fell = rnd() < 0.4;
      const g = box(1.5, fell ? 0.1 : 1.9, 0.4);
      place(g, q.x, y + (fell ? 0.05 : 0.95), q.z, fell ? 0 : 0, yaw + (fell ? rnd() : 0), fell ? 0 : 0.02);
      B.add('wood', g, 0x6f6350, { rnd, grime: 0.4, span: 1.2 });
    }
  }
}

/* ------------------------------------------------------------ storefront */

/**
 * A gutted main-street storefront: brick party walls, a big plate-glass
 * display bay long since blown out, a parapet with a painted sign board, and
 * a steel awning frame with most of its canvas gone.
 */
export function buildStorefront(B, o) {
  const rnd = o.rnd ?? B.rnd;
  const {
    x, z, y, yaw = 0, w = 10 + rnd() * 5, d = 9 + rnd() * 4,
    storeys = rnd() < 0.4 ? 2 : 1, damage = 0.3 + rnd() * 0.45,
    enterable = false, label = 'STOREFRONT',
  } = o;
  const sh = 4.0;                         // storey height
  const h = sh * storeys;
  const brickColor = FACADE_COLORS[(rnd() * FACADE_COLORS.length) | 0];
  const trim = TRIM_COLORS[(rnd() * TRIM_COLORS.length) | 0];
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const fwd = (lz) => ({ x: x - sin * lz, z: z + cos * lz });
  const collapse = rnd() < 0.6 ? (rnd() < 0.5 ? 0.55 : -0.55) : null;

  // Slab.
  slab(B, 'concrete', x, y - 0.15, z, w + 0.6, d + 0.6, 0.2, 0x8f8a7c, rnd, yaw);

  // Front wall: shop window + door on the ground floor, sash windows above.
  const openings = [];
  const doorW = 1.35;
  const doorX = w * 0.5 - doorW * 0.5 + (rnd() - 0.5) * w * 0.3;
  openings.push({ x: doorX, y: 0, w: doorW, h: 2.35 });
  const bayW = (w - doorW) * 0.42;
  openings.push({ x: 0.7, y: 0.55, w: bayW, h: 2.0 });
  if (doorX > w * 0.55) openings.push({ x: w - bayW - 0.7, y: 0.55, w: bayW, h: 2.0 });
  if (storeys === 2) {
    const win = 3 + ((rnd() * 2) | 0);
    for (let i = 0; i < win; i++) {
      openings.push({ x: (i + 0.5) * (w / win) - 0.45, y: sh + 1.05, w: 0.9, h: 1.6 });
    }
  }
  const frontZ = fwd(-d * 0.5);
  wall(B, 'brick', {
    x: frontZ.x, y, z: frontZ.z, w, h, t: 0.36, yaw, damage: damage * 0.75,
    collapseFrom: collapse, openings, color: brickColor, rnd, groundY: y,
    meta: { label },
  });

  // Party walls and back wall.
  const leftP = { x: x + cos * (-w * 0.5), z: z + sin * (-w * 0.5) };
  const rightP = { x: x + cos * (w * 0.5), z: z + sin * (w * 0.5) };
  for (const [p, sgn] of [[leftP, -1], [rightP, 1]]) {
    wall(B, 'brick', {
      x: p.x, y, z: p.z, w: d, h, t: 0.34, yaw: yaw + Math.PI / 2,
      damage: damage, collapseFrom: sgn * 0.45, color: brickColor, rnd, groundY: y,
      openings: storeys === 2 ? [{ x: d * 0.55, y: sh + 1.1, w: 0.8, h: 1.4 }] : [],
      meta: { label },
    });
  }
  const backZ = fwd(d * 0.5);
  wall(B, 'brick', {
    x: backZ.x, y, z: backZ.z, w, h, t: 0.34, yaw, damage: damage * 1.15,
    collapseFrom: collapse !== null ? -collapse : 0.6,
    openings: [{ x: w * 0.45, y: 0, w: 1.0, h: 2.1 }],
    color: brickColor, rnd, groundY: y,
    meta: { label },
  });

  // Parapet + sign board — the silhouette that says "main street".
  const parapetTop = h + 0.85;
  wall(B, 'brick', {
    x: frontZ.x, y: y + h, z: frontZ.z, w, h: 0.85, t: 0.44, yaw,
    damage: damage * 1.4, collapseFrom: collapse, color: brickColor, rnd,
    groundY: y + h, rubble: false, collide: false,
  });
  if (rnd() < 0.85) {
    const sw = w * (0.5 + rnd() * 0.32);
    const sp = fwd(-d * 0.5 - 0.30);
    const sg = box(sw, 1.05, 0.10);
    place(sg, sp.x, y + h + 0.15, sp.z, 0, yaw, (rnd() - 0.5) * 0.09);
    B.add('metal', sg, trim, { rnd, grime: 0.25, span: 1.4, bleach: 0.3 });
    // Bracket letters — abstract slab shapes read as signage at distance.
    const word = SIGN_WORDS[(rnd() * SIGN_WORDS.length) | 0];
    const letters = Math.min(9, word.length);
    for (let i = 0; i < letters; i++) {
      if (rnd() < 0.22) continue;              // letters have fallen off
      const lx = -sw * 0.42 + (i + 0.5) * (sw * 0.84 / letters);
      const lp = { x: sp.x + cos * lx, z: sp.z + sin * lx };
      const lg = box(sw * 0.055, 0.5, 0.06);
      place(lg, lp.x, y + h + 0.20, lp.z + 0, 0, yaw, 0);
      B.add('metal', lg, PROP_PALETTE.boneWhite, { rnd, grime: 0.1, span: 1 });
    }
    o.signWord = word;
  }

  // Awning frame, canvas mostly gone.
  if (rnd() < 0.7) {
    const ap = fwd(-d * 0.5 - 0.9);
    for (let i = 0; i < 4; i++) {
      const lx = -w * 0.36 + i * (w * 0.24);
      const p = { x: ap.x + cos * lx, z: ap.z + sin * lx };
      const g = cyl(0.035, 0.035, 1.9, 5);
      place(g, p.x, y + 2.6, p.z, 0.52, yaw, 0);
      B.add('metal', g, 0x5b4c3c, { rnd, grime: 0.4, span: 1.5 });
    }
    if (rnd() < 0.5) {
      const canvas = box(w * 0.5, 0.04, 1.6);
      place(canvas, ap.x, y + 3.0, ap.z, -0.42, yaw, 0);
      B.add('fabric', canvas, rnd() < 0.5 ? PROP_PALETTE.cometRed : PROP_PALETTE.creamYellow,
        { rnd, grime: 0.35, span: 2 });
    }
  }

  // Floors and roof.
  if (storeys === 2) {
    deck(B, 'wood', {
      x, y: y + sh, z, w: w - 0.7, d: d - 0.7, yaw, missing: 0.35 + damage * 0.4,
      color: 0x8a7a60, rnd,
    });
  }
  deck(B, 'wood', {
    x, y: y + h, z, w: w - 0.6, d: d - 0.6, yaw, missing: 0.4 + damage * 0.5,
    color: 0x6f6552, rnd, thickness: 0.1,
  });

  if (enterable) {
    slab(B, 'concrete', x, y - 0.02, z, w - 0.75, d - 0.75, 0.06, 0x8d8878, rnd, yaw);
    interiorJunk(B, x, y + 0.04, z, w - 1.4, d - 1.4, rnd, 'shop', yaw);
  }

  return {
    interior: enterable ? {
      id: `int_${label.toLowerCase().replace(/\W+/g, '')}_${(x | 0)}`,
      label,
      bounds: new THREE.Box3(
        new THREE.Vector3(x - w * 0.6, y, z - d * 0.6),
        new THREE.Vector3(x + w * 0.6, y + sh, z + d * 0.6)
      ),
    } : null,
    footprint: { x, z, w, d, yaw, height: parapetTop - y },
  };
}

/* ----------------------------------------------------------------- diner */

/**
 * Streamline-moderne diner: a chrome-banded barrel body, a wrap of ribbon
 * windows, a checkerboard floor, stools and booths, and a dead neon sign on a
 * pole. It is the most legible building in the town from a distance, so it
 * takes the corner lot.
 */
export function buildDiner(B, o) {
  const rnd = o.rnd ?? B.rnd;
  const { x, z, y, yaw = 0, w = 15, d = 8.4, label = 'THE ATOMIC GRILL' } = o;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const L = (lx, lz) => ({ x: x + lx * cos - lz * sin, z: z + lx * sin + lz * cos });
  const h = 3.5;

  slab(B, 'concrete', x, y - 0.2, z, w + 2.4, d + 2.4, 0.24, 0x8b8779, rnd, yaw);

  // Body: cream porcelain panels below, chrome band, ribbon windows above.
  const front = L(0, -d * 0.5);
  const back = L(0, d * 0.5);
  wall(B, 'metal', {
    x: front.x, y, z: front.z, w, h: 1.15, t: 0.22, yaw, damage: 0.12,
    color: PROP_PALETTE.boneWhite, rnd, groundY: y, rubble: false,
    openings: [{ x: w * 0.5 - 0.8, y: 0, w: 1.6, h: 1.15, lintel: false }],
  });
  wall(B, 'metal', {
    x: back.x, y, z: back.z, w, h, t: 0.22, yaw, damage: 0.34,
    collapseFrom: -0.6, color: PROP_PALETTE.boneWhite, rnd, groundY: y,
  });
  for (const sgn of [-1, 1]) {
    const s = L(sgn * w * 0.5, 0);
    wall(B, 'metal', {
      x: s.x, y, z: s.z, w: d, h, t: 0.2, yaw: yaw + Math.PI / 2, damage: 0.3,
      collapseFrom: sgn * 0.6, color: PROP_PALETTE.boneWhite, rnd, groundY: y,
    });
  }

  // Chrome sill band and the ribbon window mullions.
  for (const [lz, len] of [[-d * 0.5, w], [d * 0.5, w]]) {
    const p = L(0, lz);
    const g = box(len + 0.2, 0.14, 0.30);
    place(g, p.x, y + 1.22, p.z, 0, yaw, 0);
    B.add('chrome', g, 0xa8aaa6, { rnd, grime: 0.35, span: 1.4 });
    const g2 = box(len + 0.2, 0.12, 0.28);
    place(g2, p.x, y + 2.62, p.z, 0, yaw, 0);
    B.add('chrome', g2, 0xa8aaa6, { rnd, grime: 0.2, span: 2.6 });
  }
  const mull = 11;
  for (let i = 0; i < mull; i++) {
    const lx = -w * 0.5 + (i + 0.5) * (w / mull);
    const p = L(lx, -d * 0.5);
    const g = box(0.07, 1.4, 0.16);
    place(g, p.x, y + 1.92, p.z, 0, yaw, 0);
    B.add('chrome', g, 0x9ea09c, { rnd, grime: 0.3, span: 2 });
    if (rnd() < 0.45) {
      const gl = box(w / mull - 0.12, 1.32, 0.03);
      place(gl, p.x, y + 1.92, p.z, 0, yaw, 0);
      B.add('glass', gl, 0x8fa6a0, { rnd, grime: 0 });
    }
  }

  // Barrel roof — half of it peeled back in a curl.
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    if (i > segs * 0.62 && rnd() < 0.6) continue;
    const t = (i + 0.5) / segs;
    const a = (t - 0.5) * Math.PI * 0.86;
    const lz = Math.sin(a) * d * 0.52;
    const ly = h + Math.cos(a) * 0.62 - 0.30;
    const p = L(0, lz);
    const g = box(w + 0.3, 0.10, (d / segs) * 1.25);
    place(g, p.x, y + ly, p.z, -a * 0.9, yaw, 0);
    B.add('metal', g, PROP_PALETTE.boneWhite, { rnd, grime: 0.1, span: 3, bleach: 0.35 });
  }
  // The peeled sheet, hanging.
  const peel = box(w * 0.42, 0.06, 2.4);
  const pp = L(w * 0.2, d * 0.55);
  place(peel, pp.x, y + h - 0.6, pp.z, -1.05, yaw, 0.15);
  B.add('metal', peel, PROP_PALETTE.boneWhite, { rnd, grime: 0.3, span: 3 });

  // Interior: checkerboard floor, counter, stools, booths.
  const tiles = 10;
  for (let i = 0; i < tiles; i++) {
    for (let j = 0; j < Math.round(tiles * d / w); j++) {
      const lx = -w * 0.5 + (i + 0.5) * (w / tiles);
      const lz = -d * 0.5 + (j + 0.5) * (d / Math.round(tiles * d / w));
      const p = L(lx, lz);
      const g = box(w / tiles - 0.03, 0.04, d / Math.round(tiles * d / w) - 0.03);
      place(g, p.x, y + 0.02, p.z, 0, yaw, 0);
      B.add('plaster', g, (i + j) % 2 ? 0x2f2d2b : 0xb9b2a0, { rnd, grime: 0.35, span: 0.3, jitter: 0.05 });
    }
  }
  const ctr = L(0, 0.4);
  const cg = box(w * 0.72, 1.05, 0.72);
  place(cg, ctr.x, y + 0.52, ctr.z, 0, yaw, 0);
  B.add('metal', cg, PROP_PALETTE.boneWhite, { rnd, grime: 0.4, span: 1 });
  const ctop = box(w * 0.74, 0.07, 0.86);
  place(ctop, ctr.x, y + 1.08, ctr.z, 0, yaw, 0);
  B.add('chrome', ctop, 0x9c9e9a, { rnd, grime: 0.3, span: 1 });
  B.collide(ctr.x, y + 0.55, ctr.z, w * 0.36, 0.55, 0.45, { kind: 'counter' });

  for (let i = 0; i < 7; i++) {
    if (rnd() < 0.18) continue;
    const lx = -w * 0.32 + i * (w * 0.106);
    const p = L(lx, -0.45);
    const post = cyl(0.05, 0.06, 0.68, 8);
    place(post, p.x, y + 0.34, p.z);
    B.add('chrome', post, 0x9a9c98, { rnd, grime: 0.4, span: 0.7 });
    const seat = cyl(0.19, 0.19, 0.09, 10);
    place(seat, p.x, y + 0.72, p.z, (rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3);
    B.add('fabric', seat, PROP_PALETTE.cometRed, { rnd, grime: 0.3, span: 0.8 });
  }
  for (let i = 0; i < 3; i++) {
    const lx = -w * 0.38 + i * (w * 0.30);
    for (const sgn of [-1, 1]) {
      const p = L(lx, -d * 0.30 + sgn * 0.5);
      const bench = box(1.5, 0.95, 0.42);
      place(bench, p.x, y + 0.48, p.z, 0, yaw, 0);
      B.add('fabric', bench, PROP_PALETTE.fadedTurquoise, { rnd, grime: 0.45, span: 1 });
    }
    const p = L(lx, -d * 0.30);
    const table = box(1.3, 0.06, 0.72);
    place(table, p.x, y + 0.74, p.z, 0, yaw, rnd() < 0.3 ? 0.35 : 0);
    B.add('plaster', table, PROP_PALETTE.boneWhite, { rnd, grime: 0.3, span: 0.8 });
  }

  // Neon sign on a pole — dead tubes, cracked can, one arrow.
  const sp = L(-w * 0.5 - 2.6, -d * 0.5 - 1.2);
  const pole = cyl(0.14, 0.18, 8.2, 8);
  place(pole, sp.x, y + 4.1, sp.z);
  B.add('metal', pole, 0x6a5a48, { rnd, grime: 0.5, span: 3 });
  B.collide(sp.x, y + 4.1, sp.z, 0.2, 4.1, 0.2, { kind: 'pole' });
  const can = box(0.4, 3.2, 2.2);
  place(can, sp.x, y + 6.6, sp.z, 0, yaw + 0.35, 0.06);
  B.add('metal', can, PROP_PALETTE.cometRed, { rnd, grime: 0.3, span: 3.5, bleach: 0.25 });
  for (let i = 0; i < 4; i++) {
    const g = box(0.06, 0.42, 1.5);
    place(g, sp.x + 0.24 * Math.cos(yaw + 0.35), y + 5.5 + i * 0.72,
      sp.z + 0.24 * Math.sin(yaw + 0.35), 0, yaw + 0.35, 0);
    B.add(i === 1 ? 'emissive' : 'chrome', g, i === 1 ? 0xffffff : 0x8f9490, { rnd, grime: 0.2, span: 4 });
  }
  // Broken tube fragments below the sign.
  for (let i = 0; i < 5; i++) {
    const g = cyl(0.02, 0.02, 0.2 + rnd() * 0.5, 4);
    place(g, sp.x + (rnd() - 0.5) * 2.2, y + 0.06, sp.z + (rnd() - 0.5) * 2.2,
      Math.PI / 2, rnd() * 3.14, 0);
    B.add('glass', g, 0xa8bcb4, { rnd, grime: 0 });
  }

  return {
    interior: {
      id: 'int_diner', label,
      bounds: new THREE.Box3(
        new THREE.Vector3(x - w * 0.6, y, z - d * 0.6),
        new THREE.Vector3(x + w * 0.6, y + h, z + d * 0.6)
      ),
    },
    footprint: { x, z, w, d, yaw, height: h + 0.7 },
  };
}

/* ---------------------------------------------------------- timber house */

/**
 * A collapsed timber house. Where the cladding is gone the studs, top plate
 * and rafters are exposed, and one corner of the structure has actually come
 * down — the roof plane follows it.
 */
export function buildHouse(B, o) {
  const rnd = o.rnd ?? B.rnd;
  const {
    x, z, y, yaw = 0, w = 8 + rnd() * 3, d = 7 + rnd() * 3,
    damage = 0.4 + rnd() * 0.45, enterable = false, label = 'HOUSE',
  } = o;
  const h = 2.9;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const L = (lx, lz) => ({ x: x + lx * cos - lz * sin, z: z + lx * sin + lz * cos });
  const paint = [PROP_PALETTE.boneWhite, PROP_PALETTE.paleSky, 0xa9a08a, PROP_PALETTE.creamYellow][(rnd() * 4) | 0];
  const collapse = rnd() < 0.5 ? 0.5 : -0.5;

  slab(B, 'concrete', x, y - 0.35, z, w + 0.4, d + 0.4, 0.4, 0x8a8578, rnd, yaw);

  // Stud frame, always present.
  const studs = Math.round(w / 0.62);
  for (let i = 0; i <= studs; i++) {
    const lx = -w * 0.5 + i * (w / studs);
    for (const lz of [-d * 0.5, d * 0.5]) {
      const p = L(lx, lz);
      const fall = clamp((collapse > 0 ? (lx / w + 0.5) : (0.5 - lx / w)) - (1 - damage), 0, 1);
      const sh = h * (1 - fall * 0.9);
      if (sh < 0.2) continue;
      const g = box(0.09, sh, 0.09);
      place(g, p.x, y + sh * 0.5, p.z, 0, yaw, 0);
      B.add('wood', g, 0x7c7059, { rnd, grime: 0.45, span: 1.2 });
    }
  }
  const studsD = Math.round(d / 0.62);
  for (let i = 0; i <= studsD; i++) {
    const lz = -d * 0.5 + i * (d / studsD);
    for (const lx of [-w * 0.5, w * 0.5]) {
      const p = L(lx, lz);
      const fall = clamp((collapse > 0 ? (lx / w + 0.5) : (0.5 - lx / w)) - (1 - damage), 0, 1);
      const sh = h * (1 - fall * 0.9);
      if (sh < 0.2) continue;
      const g = box(0.09, sh, 0.09);
      place(g, p.x, y + sh * 0.5, p.z, 0, yaw, 0);
      B.add('wood', g, 0x7c7059, { rnd, grime: 0.45, span: 1.2 });
    }
  }

  // Clapboard cladding over the frame, torn away in sheets.
  const openings = [
    { x: w * 0.5 - 0.55, y: 0, w: 1.1, h: 2.15 },
    { x: w * 0.16, y: 1.0, w: 1.05, h: 1.15 },
    { x: w * 0.74, y: 1.0, w: 1.05, h: 1.15 },
  ];
  const f = L(0, -d * 0.5);
  wall(B, 'wood', {
    x: f.x, y, z: f.z, w, h, t: 0.10, yaw, damage: damage * 1.25,
    collapseFrom: collapse, openings, color: paint, rnd, groundY: y,
    cols: Math.round(w / 0.32), meta: { label },
  });
  const bk = L(0, d * 0.5);
  wall(B, 'wood', {
    x: bk.x, y, z: bk.z, w, h, t: 0.10, yaw, damage: damage * 1.3,
    collapseFrom: collapse, color: paint, rnd, groundY: y,
    openings: [{ x: w * 0.3, y: 1.05, w: 1.0, h: 1.1 }],
    cols: Math.round(w / 0.32), meta: { label },
  });
  for (const sgn of [-1, 1]) {
    const s = L(sgn * w * 0.5, 0);
    wall(B, 'wood', {
      x: s.x, y, z: s.z, w: d, h, t: 0.10, yaw: yaw + Math.PI / 2,
      damage: damage * (sgn === Math.sign(collapse) ? 1.5 : 1.0),
      collapseFrom: sgn * collapse > 0 ? 0.35 : null,
      color: paint, rnd, groundY: y, cols: Math.round(d / 0.32), meta: { label },
    });
  }

  // Gable roof: rafters plus what shingles remain, sagging into the collapse.
  const rafters = Math.round(w / 0.7);
  const ridge = h + d * 0.28;
  for (let i = 0; i <= rafters; i++) {
    const lx = -w * 0.5 + i * (w / rafters);
    const fall = clamp((collapse > 0 ? (lx / w + 0.5) : (0.5 - lx / w)) - (1 - damage) - 0.1, 0, 1);
    if (fall > 0.75) continue;
    const drop = fall * 2.2;
    for (const sgn of [-1, 1]) {
      const p = L(lx, sgn * d * 0.25);
      const len = Math.hypot(d * 0.5, ridge - h);
      const g = box(0.08, 0.16, len);
      place(g, p.x, y + (h + ridge) * 0.5 - drop, p.z,
        sgn * Math.atan2(ridge - h, d * 0.5) * -1, yaw, 0);
      B.add('wood', g, 0x6d6250, { rnd, grime: 0.3, span: 1.6 });
    }
  }
  for (const sgn of [-1, 1]) {
    deck(B, 'wood', {
      x: x - sin * (sgn * d * 0.25), y: y + (h + ridge) * 0.5 + 0.16,
      z: z + cos * (sgn * d * 0.25),
      w: w * 0.98, d: Math.hypot(d * 0.5, ridge - h),
      yaw, pitch: sgn * Math.atan2(ridge - h, d * 0.5) * -1,
      missing: 0.35 + damage * 0.55, joists: false, thickness: 0.06,
      color: 0x5f5a4c, rnd,
    });
  }

  // Brick chimney, usually the last thing standing.
  const cp = L(w * 0.5 - 0.9, d * 0.5 - 1.1);
  const chH = ridge + 1.1 - (rnd() < 0.35 ? 1.6 : 0);
  const ch = box(0.85, chH, 0.72);
  place(ch, cp.x, y + chH * 0.5, cp.z, 0, yaw, 0);
  B.add('brick', ch, 0x8b6a52, { rnd, grime: 0.4, span: 2 });
  B.collide(cp.x, y + chH * 0.5, cp.z, 0.5, chH * 0.5, 0.45, { kind: 'chimney' });

  // Porch.
  if (rnd() < 0.6) {
    const pp = L(0, -d * 0.5 - 1.3);
    slab(B, 'wood', pp.x, y - 0.05, pp.z, w * 0.7, 2.4, 0.12, 0x776c58, rnd, yaw);
    for (let i = 0; i < 3; i++) {
      const q = L(-w * 0.26 + i * (w * 0.26), -d * 0.5 - 2.3);
      if (rnd() < 0.3) continue;
      const g = cyl(0.07, 0.08, 2.5, 6);
      place(g, q.x, y + 1.25, q.z, (rnd() - 0.5) * 0.12, 0, (rnd() - 0.5) * 0.12);
      B.add('wood', g, paint, { rnd, grime: 0.5, span: 1.2 });
    }
  }

  if (enterable) {
    slab(B, 'wood', x, y - 0.02, z, w - 0.5, d - 0.5, 0.08, 0x7a6f5a, rnd, yaw);
    interiorJunk(B, x, y + 0.06, z, w - 1.2, d - 1.2, rnd, 'home', yaw);
  }

  return {
    interior: enterable ? {
      id: `int_house_${x | 0}_${z | 0}`, label,
      bounds: new THREE.Box3(
        new THREE.Vector3(x - w * 0.6, y, z - d * 0.6),
        new THREE.Vector3(x + w * 0.6, y + h, z + d * 0.6)
      ),
    } : null,
    footprint: { x, z, w, d, yaw, height: ridge - y },
  };
}

/* ---------------------------------------------------------------- church */

/** Clapboard church with a leaning steeple — the town's vertical accent. */
export function buildChurch(B, o) {
  const rnd = o.rnd ?? B.rnd;
  const { x, z, y, yaw = 0, w = 11, d = 20, label = 'FIRST CHURCH OF COLD SPRING' } = o;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const L = (lx, lz) => ({ x: x + lx * cos - lz * sin, z: z + lx * sin + lz * cos });
  const h = 6.4;
  const ridge = h + 3.4;
  const paint = PROP_PALETTE.boneWhite;

  slab(B, 'concrete', x, y - 0.3, z, w + 0.8, d + 0.8, 0.36, 0x8b8579, rnd, yaw);

  // Nave walls with tall arched windows (approximated by tall openings with a
  // stepped head, which reads correctly in silhouette).
  const winCount = 5;
  const sideOpenings = [];
  for (let i = 0; i < winCount; i++) {
    sideOpenings.push({ x: (i + 0.5) * (d / winCount) - 0.6, y: 1.7, w: 1.2, h: 3.0 });
  }
  for (const sgn of [-1, 1]) {
    const s = L(sgn * w * 0.5, 0);
    wall(B, 'wood', {
      x: s.x, y, z: s.z, w: d, h, t: 0.18, yaw: yaw + Math.PI / 2,
      damage: 0.34, collapseFrom: sgn > 0 ? 0.62 : null,
      openings: sideOpenings, color: paint, rnd, groundY: y,
      cols: Math.round(d / 0.34), meta: { label },
    });
    // Arch heads.
    for (const op of sideOpenings) {
      const p = L(sgn * w * 0.5, op.x + op.w * 0.5 - d * 0.5);
      const g = cyl(op.w * 0.5, op.w * 0.5, 0.2, 10, false);
      place(g, p.x, y + op.y + op.h, p.z, 0, 0, Math.PI / 2, 1, 1, 0.55);
      B.add('wood', g, paint, { rnd, grime: 0.2, span: 3 });
    }
  }
  const f = L(0, -d * 0.5);
  wall(B, 'wood', {
    x: f.x, y, z: f.z, w, h, t: 0.2, yaw, damage: 0.22,
    openings: [{ x: w * 0.5 - 1.0, y: 0, w: 2.0, h: 3.2 }],
    color: paint, rnd, groundY: y, cols: Math.round(w / 0.34), meta: { label },
  });
  const bk = L(0, d * 0.5);
  wall(B, 'wood', {
    x: bk.x, y, z: bk.z, w, h, t: 0.2, yaw, damage: 0.55, collapseFrom: 0.4,
    color: paint, rnd, groundY: y, cols: Math.round(w / 0.34), meta: { label },
  });

  // Gable ends + roof.
  for (const sgn of [-1, 1]) {
    const p = L(0, sgn * d * 0.5);
    const steps = 6;
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const gw = w * (1 - t);
      const g = box(gw, (ridge - h) / steps, 0.2);
      place(g, p.x, y + h + (i + 0.5) * ((ridge - h) / steps), p.z, 0, yaw, 0);
      B.add('wood', g, paint, { rnd, grime: 0.2, span: 3 });
    }
  }
  for (const sgn of [-1, 1]) {
    deck(B, 'wood', {
      x: x + cos * (sgn * w * 0.25), y: y + (h + ridge) * 0.5 + 0.1,
      z: z + sin * (sgn * w * 0.25),
      w: d * 0.98, d: Math.hypot(w * 0.5, ridge - h),
      yaw: yaw + Math.PI / 2, pitch: sgn * Math.atan2(ridge - h, w * 0.5),
      missing: 0.42, joists: true, thickness: 0.07, color: 0x554f44, rnd,
    });
  }

  // Steeple — leaning, which is the whole point of it.
  const lean = 0.16 + rnd() * 0.08;
  const sp = L(0, -d * 0.5 + 2.2);
  const towerH = 7.0;
  const tower = box(3.0, towerH, 3.0);
  place(tower, sp.x + Math.sin(lean) * towerH * 0.5, y + h + towerH * 0.5, sp.z, 0, yaw, lean);
  B.add('wood', tower, paint, { rnd, grime: 0.25, span: 3, bleach: 0.25 });
  B.collide(sp.x, y + h + towerH * 0.5, sp.z, 1.8, towerH * 0.5, 1.8, { kind: 'steeple' });
  // Belfry openings implied by a darker recessed band.
  const belf = box(2.6, 1.5, 2.6);
  place(belf, sp.x + Math.sin(lean) * (h + towerH * 0.9 - h), y + h + towerH * 0.86, sp.z, 0, yaw, lean);
  B.add('wood', belf, 0x3b372f, { rnd, grime: 0.1, span: 2 });
  const spire = cone(2.1, 4.6, 4);
  place(spire, sp.x + Math.sin(lean) * (towerH + 2.3), y + h + towerH + 2.3, sp.z, 0, yaw + Math.PI / 4, lean);
  B.add('wood', spire, 0x5d5748, { rnd, grime: 0.15, span: 4, bleach: 0.3 });
  // The cross, bent.
  const cv = box(0.1, 1.5, 0.1);
  place(cv, sp.x + Math.sin(lean) * (towerH + 5.3), y + h + towerH + 5.4, sp.z, 0, 0, lean + 0.25);
  B.add('metal', cv, 0x5c5348, { rnd, grime: 0.1 });
  const chz = box(0.7, 0.1, 0.1);
  place(chz, sp.x + Math.sin(lean) * (towerH + 5.6), y + h + towerH + 5.7, sp.z, 0, 0, lean + 0.25);
  B.add('metal', chz, 0x5c5348, { rnd, grime: 0.1 });

  // Pews, mostly toppled, and a fallen bell.
  slab(B, 'wood', x, y - 0.02, z, w - 0.6, d - 0.6, 0.08, 0x6f6553, rnd, yaw);
  for (let i = 0; i < 9; i++) {
    for (const sgn of [-1, 1]) {
      if (rnd() < 0.25) continue;
      const p = L(sgn * w * 0.22, -d * 0.36 + i * (d * 0.08));
      const fell = rnd() < 0.35;
      const g = box(w * 0.34, fell ? 0.12 : 0.9, 0.42);
      place(g, p.x, y + (fell ? 0.06 : 0.45), p.z, 0, yaw + (fell ? (rnd() - 0.5) : 0), fell ? 1.4 : 0);
      B.add('wood', g, 0x7a6b52, { rnd, grime: 0.4, span: 1 });
    }
  }
  const bell = cyl(0.42, 0.62, 0.75, 10);
  const bp = L(1.6, -d * 0.5 + 4.2);
  place(bell, bp.x, y + 0.36, bp.z, 1.35, rnd() * 3, 0);
  B.add('metal', bell, 0x7a6a3e, { rnd, grime: 0.4, span: 1 });

  return {
    interior: {
      id: 'int_church', label,
      bounds: new THREE.Box3(
        new THREE.Vector3(x - w * 0.6, y, z - d * 0.6),
        new THREE.Vector3(x + w * 0.6, y + h, z + d * 0.6)
      ),
    },
    footprint: { x, z, w, d, yaw, height: ridge + towerH + 6 - y },
  };
}

/* ----------------------------------------------------------- gas station */

/** RED COMET FUEL: canopy on four poles (one buckled), two pumps, a toppled sign. */
export function buildGasStation(B, o) {
  const rnd = o.rnd ?? B.rnd;
  const { x, z, y, yaw = 0, label = 'RED COMET FUEL' } = o;
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const L = (lx, lz) => ({ x: x + lx * cos - lz * sin, z: z + lx * sin + lz * cos });

  // Apron.
  slab(B, 'asphalt', x, y - 0.12, z, 26, 20, 0.14, 0x8c8a86, rnd, yaw);

  // Service building: two bays, one with the roll-up door still down.
  const bx = L(0, 6.2);
  const bw = 12, bd = 7, bh = 3.9;
  wall(B, 'concrete', {
    x: bx.x - sin * -bd * 0.5, y, z: bx.z + cos * -bd * 0.5, w: bw, h: bh, t: 0.26, yaw,
    damage: 0.28,
    openings: [
      { x: 0.9, y: 0, w: 3.2, h: 3.0 },
      { x: 4.9, y: 0, w: 3.2, h: 3.0 },
      { x: 9.2, y: 0, w: 1.1, h: 2.2 },
    ],
    color: PROP_PALETTE.boneWhite, rnd, groundY: y, rebar: true, meta: { label },
  });
  wall(B, 'concrete', {
    x: bx.x - sin * bd * 0.5, y, z: bx.z + cos * bd * 0.5, w: bw, h: bh, t: 0.26, yaw,
    damage: 0.42, collapseFrom: -0.5, color: PROP_PALETTE.boneWhite, rnd,
    groundY: y, rebar: true, meta: { label },
  });
  for (const sgn of [-1, 1]) {
    const s = L(sgn * bw * 0.5, 6.2);
    wall(B, 'concrete', {
      x: s.x, y, z: s.z, w: bd, h: bh, t: 0.24, yaw: yaw + Math.PI / 2,
      damage: 0.34, collapseFrom: sgn * 0.55, color: PROP_PALETTE.boneWhite,
      rnd, groundY: y, rebar: true, meta: { label },
    });
  }
  deck(B, 'metal', {
    x: bx.x, y: y + bh, z: bx.z, w: bw - 0.4, d: bd - 0.4, yaw,
    missing: 0.42, color: 0x8b8175, rnd, thickness: 0.09,
  });
  // Roll-up door, half open, corrugated.
  for (let i = 0; i < 8; i++) {
    const p = L(-bw * 0.5 + 2.5, 6.2 - bd * 0.5 - 0.16);
    const g = box(3.1, 0.18, 0.06);
    place(g, p.x, y + 1.5 + i * 0.19, p.z, 0, yaw, 0);
    B.add('metal', g, PROP_PALETTE.fadedTurquoise, { rnd, grime: 0.45, span: 2 });
  }
  slab(B, 'concrete', bx.x, y - 0.02, bx.z, bw - 0.6, bd - 0.6, 0.06, 0x86827a, rnd, yaw);
  interiorJunk(B, bx.x, y + 0.05, bx.z, bw - 1.6, bd - 1.6, rnd, 'shop', yaw);

  // Canopy.
  const cw = 15, cd = 9.5, ch = 4.6;
  const legs = [[-cw * 0.42, -cd * 0.38], [cw * 0.42, -cd * 0.38], [-cw * 0.42, cd * 0.38], [cw * 0.42, cd * 0.38]];
  const buckled = 1;
  for (let i = 0; i < 4; i++) {
    const p = L(legs[i][0], legs[i][1] - 2.5);
    const bent = i === buckled;
    const g = box(0.42, bent ? ch * 0.55 : ch, 0.42);
    place(g, p.x, y + (bent ? ch * 0.27 : ch * 0.5), p.z, bent ? 0.28 : 0, yaw, bent ? 0.22 : 0);
    B.add('metal', g, PROP_PALETTE.boneWhite, { rnd, grime: 0.5, span: 2 });
    B.collide(p.x, y + ch * 0.5, p.z, 0.3, ch * 0.5, 0.3, { kind: 'pillar' });
  }
  // Fascia + deck, sagging toward the buckled leg.
  const cp = L(0, -2.5);
  const tilt = 0.10;
  deck(B, 'metal', {
    x: cp.x, y: y + ch, z: cp.z, w: cw, d: cd, yaw, pitch: 0,
    missing: 0.22, color: PROP_PALETTE.boneWhite, rnd, thickness: 0.14, joists: true,
    joistMat: 'metal',
  });
  for (const [lz, sgn] of [[-cd * 0.5, -1], [cd * 0.5, 1]]) {
    const p = L(0, lz - 2.5);
    const g = box(cw, 0.95, 0.16);
    place(g, p.x, y + ch + 0.4, p.z, 0, yaw, tilt * 0.3);
    B.add('metal', g, PROP_PALETTE.cometRed, { rnd, grime: 0.35, span: 5, bleach: 0.3 });
    // The comet: a chrome swoosh across the fascia.
    for (let i = 0; i < 5; i++) {
      const q = L(-cw * 0.3 + i * 1.7, lz - 2.5 + sgn * 0.10);
      const s = box(1.3 - i * 0.18, 0.14 - i * 0.015, 0.05);
      place(s, q.x, y + ch + 0.42 + i * 0.06, q.z, 0, yaw, -0.12);
      B.add('chrome', s, 0xb2b4b0, { rnd, grime: 0.25, span: 5 });
    }
  }

  // Pumps: bulbous bodies, glass globes, one knocked flat with its hose out.
  for (let i = 0; i < 2; i++) {
    const down = i === 1 && rnd() < 0.6;
    const p = L(-2.6 + i * 5.2, -2.5);
    const bodyH = 1.55;
    const body = box(0.7, bodyH, 0.52);
    place(body, p.x, y + (down ? 0.3 : bodyH * 0.5), p.z, down ? 1.4 : 0, yaw, 0);
    B.add('metal', body, i ? PROP_PALETTE.cometRed : PROP_PALETTE.creamYellow,
      { rnd, grime: 0.45, span: 1.4 });
    const head = box(0.78, 0.55, 0.6);
    place(head, p.x + (down ? 0.7 : 0), y + (down ? 0.35 : bodyH + 0.28), p.z, down ? 1.4 : 0, yaw, 0);
    B.add('chrome', head, 0xa4a6a2, { rnd, grime: 0.4, span: 1.6 });
    const globe = sphere(0.26, 10, 8);
    place(globe, p.x + (down ? 1.25 : 0), y + (down ? 0.3 : bodyH + 0.78), p.z);
    B.add('glass', globe, 0xd8cf9a, { rnd, grime: 0 });
    if (!down) B.collide(p.x, y + bodyH * 0.5, p.z, 0.42, bodyH * 0.5, 0.35, { kind: 'pump' });
    // Concrete island.
    const isl = box(2.2, 0.18, 1.1);
    place(isl, p.x, y + 0.09, p.z, 0, yaw, 0);
    B.add('concrete', isl, 0x8f8a7c, { rnd, grime: 0.35, span: 0.5 });
  }

  // Toppled price sign — the readable landmark for the lot.
  const sp = L(-cw * 0.5 - 4.5, -9.5);
  const fallen = true;
  const poleH = 7.5;
  const pole = cyl(0.16, 0.2, poleH, 8);
  place(pole, sp.x + (fallen ? poleH * 0.42 : 0), y + (fallen ? 0.35 : poleH * 0.5), sp.z,
    fallen ? 0 : 0, yaw, fallen ? Math.PI / 2 * 0.92 : 0);
  B.add('metal', pole, 0x6d5c48, { rnd, grime: 0.5, span: 2 });
  const boardW = 3.2, boardH = 4.2;
  const board = box(boardW, boardH, 0.22);
  place(board, sp.x + (fallen ? poleH * 0.85 : 0), y + (fallen ? 0.5 : poleH * 0.9), sp.z + 0.4,
    fallen ? Math.PI / 2 * 0.94 : 0, yaw + 0.2, 0);
  B.add('metal', board, PROP_PALETTE.cometRed, { rnd, grime: 0.4, span: 2, bleach: 0.3 });
  const star = cone(1.5, 0.3, 5);
  place(star, sp.x + (fallen ? poleH * 0.85 : 0), y + (fallen ? 0.75 : poleH * 0.9 + 2.4), sp.z + 0.4,
    fallen ? Math.PI / 2 : 0, yaw, 0);
  B.add('chrome', star, 0xb6b8b4, { rnd, grime: 0.35, span: 2 });
  B.collide(sp.x + poleH * 0.6, y + 0.5, sp.z + 0.2, 3.4, 0.5, 2.0, { kind: 'sign' });

  return {
    interior: {
      id: 'int_gasstation', label: 'RED COMET SERVICE BAY',
      bounds: new THREE.Box3(
        new THREE.Vector3(bx.x - bw * 0.6, y, bx.z - bd * 0.6),
        new THREE.Vector3(bx.x + bw * 0.6, y + bh, bx.z + bd * 0.6)
      ),
    },
    footprint: { x, z, w: 26, d: 22, yaw, height: ch + 1.4 },
  };
}

/* -------------------------------------------------------- generic shells */

/** A two-storey gutted brick shell — filler that still has structure. */
export function buildBrickShell(B, o) {
  const rnd = o.rnd ?? B.rnd;
  const {
    x, z, y, yaw = 0, w = 9 + rnd() * 6, d = 8 + rnd() * 5,
    storeys = 1 + ((rnd() * 2) | 0), damage = 0.45 + rnd() * 0.45, label = 'RUIN',
  } = o;
  const sh = 3.8;
  const h = sh * storeys;
  const color = FACADE_COLORS[(rnd() * FACADE_COLORS.length) | 0];
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const L = (lx, lz) => ({ x: x + lx * cos - lz * sin, z: z + lx * sin + lz * cos });
  const collapse = rnd() < 0.5 ? 0.45 : -0.45;

  slab(B, 'concrete', x, y - 0.18, z, w + 0.5, d + 0.5, 0.22, 0x8d8779, rnd, yaw);

  const mkOpenings = (len) => {
    const out = [];
    const n = Math.max(2, Math.round(len / 3.4));
    for (let s = 0; s < storeys; s++) {
      for (let i = 0; i < n; i++) {
        out.push({ x: (i + 0.5) * (len / n) - 0.6, y: s * sh + 1.0, w: 1.2, h: 1.7 });
      }
    }
    return out;
  };
  const f = L(0, -d * 0.5);
  wall(B, 'brick', {
    x: f.x, y, z: f.z, w, h, t: 0.34, yaw, damage, collapseFrom: collapse,
    openings: [...mkOpenings(w), { x: w * 0.5 - 0.6, y: 0, w: 1.2, h: 2.2 }],
    color, rnd, groundY: y, rebar: true, meta: { label },
  });
  const bk = L(0, d * 0.5);
  wall(B, 'brick', {
    x: bk.x, y, z: bk.z, w, h, t: 0.34, yaw, damage: damage * 1.2,
    collapseFrom: -collapse, openings: mkOpenings(w), color, rnd, groundY: y,
    rebar: true, meta: { label },
  });
  for (const sgn of [-1, 1]) {
    const s = L(sgn * w * 0.5, 0);
    wall(B, 'brick', {
      x: s.x, y, z: s.z, w: d, h, t: 0.32, yaw: yaw + Math.PI / 2,
      damage: damage * 1.1, collapseFrom: sgn * 0.5, openings: mkOpenings(d),
      color, rnd, groundY: y, rebar: true, meta: { label },
    });
  }
  for (let s = 1; s <= storeys; s++) {
    deck(B, 'wood', {
      x, y: y + s * sh, z, w: w - 0.7, d: d - 0.7, yaw,
      missing: 0.4 + damage * 0.5, color: 0x776b56, rnd, thickness: 0.11,
    });
  }
  // The pile where the collapsed corner landed.
  const cp = L(collapse * w * 0.42, 0);
  for (let i = 0; i < 14; i++) {
    const g = lump(0.22 + rnd() * 0.4, 0, rnd, 0.5, 0.5);
    place(g, cp.x + (rnd() - 0.5) * 5, y + 0.1 + rnd() * 0.5, cp.z + (rnd() - 0.5) * 5,
      rnd(), rnd() * 3.14, rnd());
    B.add('brick', g, color, { rnd, grime: 0.5, span: 0.9 });
  }

  return { interior: null, footprint: { x, z, w, d, yaw, height: h } };
}

export { SIGN_WORDS };

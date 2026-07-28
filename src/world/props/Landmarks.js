import * as THREE from 'three';
import { box, cyl, cone, sphere, torus, lump, catenary, place } from './GeoKit.js';
import { PROP_PALETTE } from './Materials.js';
import { lerp, clamp } from '../../core/Noise.js';

/**
 * Readable silhouettes.
 *
 * Everything in this file exists to be recognised at eight hundred metres:
 * a tank on legs, a lattice mast, a drive-in screen, a billboard. Between them
 * they guarantee the composition rule that from any spawn or any ridge the
 * player can see at least one thing worth walking toward.
 *
 * A lattice tower is built from four battered legs plus X-bracing per bay,
 * which is cheap (a few hundred boxes) and, crucially, reads as *lattice*
 * against the sky rather than as a solid pole.
 */

/** Four battered legs with X-bracing. Returns the top half-width. */
function lattice(B, x, y, z, height, baseHalf, topHalf, bays, memberR, color, rnd, mat = 'metal') {
  const bh = height / bays;
  const halfAt = (t) => lerp(baseHalf, topHalf, t);
  for (let b = 0; b < bays; b++) {
    const t0 = b / bays, t1 = (b + 1) / bays;
    const h0 = halfAt(t0), h1 = halfAt(t1);
    const y0 = y + b * bh, y1 = y0 + bh;
    for (let c = 0; c < 4; c++) {
      const ax = c < 2 ? -1 : 1;
      const az = c % 2 === 0 ? -1 : 1;
      // Leg segment.
      const dx = ax * (h1 - h0), dz = az * (h1 - h0);
      const len = Math.hypot(bh, dx, dz);
      const g = box(memberR * 2, len, memberR * 2);
      const tilt = Math.atan2(Math.hypot(dx, dz), bh);
      place(g, x + ax * (h0 + h1) * 0.5, (y0 + y1) * 0.5, z + az * (h0 + h1) * 0.5,
        az !== 0 ? -Math.atan2(dz, bh) : 0, 0, ax !== 0 ? Math.atan2(dx, bh) : 0);
      B.add(mat, g, color, { rnd, grime: 0.35, span: height * 0.4 });
    }
    // Horizontal ring + X braces on each face.
    for (const [sx, sz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const cxp = x + sx * h1, czp = z + sz * h1;
      const w = h1 * 2;
      const g = box(sz ? w : memberR * 1.6, memberR * 1.6, sx ? w : memberR * 1.6);
      place(g, cxp, y1, czp);
      B.add(mat, g, color, { rnd, grime: 0.35, span: height * 0.4 });
      if (b % 1 === 0) {
        const dgLen = Math.hypot(h0 * 2, bh);
        for (const dir of [1, -1]) {
          const dg = box(sz ? dgLen : memberR * 1.4, memberR * 1.4, sx ? dgLen : memberR * 1.4);
          const ang = Math.atan2(bh, h0 * 2) * dir;
          place(dg, x + sx * (h0 + h1) * 0.5, (y0 + y1) * 0.5, z + sz * (h0 + h1) * 0.5,
            sx ? ang : 0, 0, sz ? -ang : 0);
          B.add(mat, dg, color, { rnd, grime: 0.35, span: height * 0.4 });
        }
      }
    }
  }
  return halfAt(1);
}

/* ----------------------------------------------------------- water tower */

export function buildWaterTower(B, { x, z, y, rnd, label = 'SADDLEBACK TANK' }) {
  const legH = 13.5;
  const tankR = 4.4, tankH = 6.4;
  lattice(B, x, y, z, legH, 4.6, 2.9, 5, 0.16, 0x7d5a3e, rnd);

  const tank = cyl(tankR, tankR, tankH, 18);
  place(tank, x, y + legH + tankH * 0.5, z);
  B.add('metal', tank, PROP_PALETTE.boneWhite, { rnd, grime: 0.28, span: 8, bleach: 0.3 });
  const roof = cone(tankR * 1.06, 2.3, 18);
  place(roof, x, y + legH + tankH + 1.15, z);
  B.add('metal', roof, 0x8a7f6c, { rnd, grime: 0.2, span: 4 });
  const belly = cone(tankR * 1.02, 1.9, 18);
  place(belly, x, y + legH - 0.95, z, Math.PI, 0, 0);
  B.add('metal', belly, PROP_PALETTE.boneWhite, { rnd, grime: 0.4, span: 4 });
  // Hoop bands.
  for (let i = 0; i < 3; i++) {
    const g = torus(tankR + 0.06, 0.1, 5, 20);
    place(g, x, y + legH + 1.2 + i * 2.2, z, Math.PI / 2, 0, 0);
    B.add('metal', g, 0x7a6a54, { rnd, grime: 0.35, span: 8 });
  }
  // The town name, painted on and mostly weathered off.
  for (let i = 0; i < 9; i++) {
    if (rnd() < 0.3) continue;
    const a = -0.85 + i * 0.19;
    const g = box(0.34, 1.5, 0.1);
    place(g, x + Math.sin(a) * (tankR + 0.06), y + legH + tankH * 0.55, z + Math.cos(a) * (tankR + 0.06), 0, a, 0);
    B.add('metal', g, PROP_PALETTE.charcoal, { rnd, grime: 0.3, span: 8 });
  }
  // Ladder + catwalk.
  for (let i = 0; i < 24; i++) {
    const g = box(0.6, 0.05, 0.05);
    place(g, x + 4.2, y + 1 + i * 0.62, z);
    B.add('metal', g, 0x6b5238, { rnd, grime: 0.3, span: 6 });
  }
  const rail = torus(tankR + 0.8, 0.06, 4, 22);
  place(rail, x, y + legH + tankH + 0.3, z, Math.PI / 2, 0, 0);
  B.add('metal', rail, 0x6b5238, { rnd, grime: 0.3, span: 8 });
  // Downpipe, snapped.
  const pipe = cyl(0.22, 0.22, legH * 0.6, 8);
  place(pipe, x - 3.6, y + legH * 0.42, z + 1.2, 0.1, 0, 0.06);
  B.add('metal', pipe, 0x7d5a3e, { rnd, grime: 0.45, span: 6 });

  B.collide(x, y + legH * 0.5, z, 4.9, legH * 0.5, 4.9, { kind: 'tower', label });
  B.collide(x, y + legH + tankH * 0.5, z, tankR, tankH * 0.5, tankR, { kind: 'tank', label });
  return { height: legH + tankH + 3.5 };
}

/* ------------------------------------------------------------ radio mast */

export function buildRadioMast(B, { x, z, y, rnd, label = 'RELAY STATION AX-9' }) {
  const h = 52;
  lattice(B, x, y, z, h, 3.4, 0.85, 16, 0.11, 0x8a5f3c, rnd);
  // Dishes and yagis.
  for (let i = 0; i < 3; i++) {
    const ly = y + h * (0.45 + i * 0.17);
    const a = i * 2.1;
    const dish = cyl(1.5, 1.5, 0.28, 14);
    place(dish, x + Math.cos(a) * 2.2, ly, z + Math.sin(a) * 2.2, Math.PI / 2, 0, a);
    B.add('metal', dish, PROP_PALETTE.boneWhite, { rnd, grime: 0.35, span: 6 });
    const boom = box(2.6, 0.07, 0.07);
    place(boom, x + Math.cos(a) * 1.2, ly + 0.9, z + Math.sin(a) * 1.2, 0, a, 0);
    B.add('metal', boom, 0x7a5a3e, { rnd, grime: 0.3 });
    for (let k = 0; k < 5; k++) {
      const el = box(0.05, 0.05, 1.4 - k * 0.16);
      place(el, x + Math.cos(a) * (0.2 + k * 0.5), ly + 0.9, z + Math.sin(a) * (0.2 + k * 0.5), 0, a, 0);
      B.add('metal', el, 0x7a5a3e, { rnd, grime: 0.3 });
    }
  }
  // Aircraft-warning lamp housing at the top.
  const lamp = sphere(0.45, 8, 6);
  place(lamp, x, y + h + 0.6, z);
  B.add('metal', lamp, 0x8a3630, { rnd, grime: 0.3 });
  // Guy wires to three anchors.
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const ax = x + Math.cos(a) * 26, az = z + Math.sin(a) * 26;
    for (const frac of [0.55, 0.88]) {
      const g = catenary(x + Math.cos(a) * 1.2, y + h * frac, z + Math.sin(a) * 1.2,
        ax, y, az, 1.4, 8, 0.05);
      B.add('metal', g, 0x6a5344, { rnd, grime: 0.2 });
    }
    const anch = box(1.1, 0.7, 1.1);
    place(anch, ax, y + 0.35, az);
    B.add('concrete', anch, 0x8b8578, { rnd, grime: 0.5, span: 0.8 });
  }
  // Equipment hut at the base.
  const hut = box(6.5, 3.1, 4.6);
  place(hut, x + 8, y + 1.55, z + 3);
  B.add('concrete', hut, 0x9a9182, { rnd, grime: 0.5, span: 2 });
  B.collide(x + 8, y + 1.55, z + 3, 3.25, 1.55, 2.3, { kind: 'hut', label });
  const hutRoof = box(7.1, 0.24, 5.2);
  place(hutRoof, x + 8, y + 3.2, z + 3, 0, 0, 0.03);
  B.add('metal', hutRoof, 0x76705f, { rnd, grime: 0.35, span: 3 });
  B.collide(x, y + h * 0.5, z, 3.6, h * 0.5, 3.6, { kind: 'mast', label });
  return { height: h + 1.5 };
}

/* --------------------------------------------------------------- drive-in */

export function buildDriveIn(B, { x, z, y, rnd, yaw = 0, label = 'STARLITE DRIVE-IN' }) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  const L = (lx, lz) => ({ x: x + lx * cos - lz * sin, z: z + lx * sin + lz * cos });
  const w = 30, h = 17;

  // Screen: a huge white billboard on a braced back frame — the single most
  // readable landmark in the east of the map.
  const scr = L(0, -22);
  const face = box(w, h, 0.5);
  place(face, scr.x, y + h * 0.5 + 1.5, scr.z, 0, yaw, 0);
  B.add('plaster', face, PROP_PALETTE.boneWhite, { rnd, grime: 0.32, span: 6, bleach: 0.3 });
  // Torn panels along the top edge.
  for (let i = 0; i < 14; i++) {
    if (rnd() < 0.55) continue;
    const lx = -w * 0.5 + (i + 0.5) * (w / 14);
    const p = L(lx, -22);
    const g = box(w / 14 * 0.95, 0.5 + rnd() * 2.2, 0.4);
    place(g, p.x, y + h + 1.5 + 0.4, p.z, 0, yaw, 0);
    B.add('plaster', g, PROP_PALETTE.boneWhite, { rnd, grime: 0.25, span: 6 });
  }
  // Frame and raking struts.
  for (let i = 0; i < 7; i++) {
    const lx = -w * 0.5 + (i + 0.5) * (w / 7);
    const p = L(lx, -21.5);
    const g = box(0.28, h + 2, 0.28);
    place(g, p.x, y + (h + 2) * 0.5, p.z, 0, yaw, 0);
    B.add('metal', g, 0x7d5a3e, { rnd, grime: 0.4, span: 6 });
    const q = L(lx, -18.5);
    const strut = box(0.2, Math.hypot(h * 0.8, 4), 0.2);
    place(strut, (p.x + q.x) * 0.5, y + h * 0.42, (p.z + q.z) * 0.5,
      Math.atan2(4, h * 0.8), yaw, 0);
    B.add('metal', strut, 0x7d5a3e, { rnd, grime: 0.4, span: 6 });
  }
  B.collide(scr.x, y + h * 0.5, scr.z,
    Math.abs(w * 0.5 * cos) + 1, h * 0.5, Math.abs(w * 0.5 * sin) + 1, { kind: 'screen', label });

  // Marquee at the entrance: STARLITE, with an arrow.
  const mq = L(-18, 24);
  const pole = cyl(0.3, 0.36, 8, 8);
  place(pole, mq.x, y + 4, mq.z);
  B.add('metal', pole, 0x6d5a46, { rnd, grime: 0.5, span: 3 });
  const boardW = 7.5;
  const board = box(boardW, 3.2, 0.4);
  place(board, mq.x, y + 8.4, mq.z, 0, yaw + 0.3, 0.04);
  B.add('metal', board, PROP_PALETTE.fadedTurquoise, { rnd, grime: 0.35, span: 4, bleach: 0.3 });
  const star = cone(1.6, 0.35, 5);
  place(star, mq.x, y + 10.9, mq.z, Math.PI / 2, yaw + 0.3, 0);
  B.add('metal', star, PROP_PALETTE.creamYellow, { rnd, grime: 0.3, span: 4 });
  for (let i = 0; i < 8; i++) {
    if (rnd() < 0.25) continue;
    const g = box(0.55, 1.3, 0.12);
    place(g, mq.x + Math.cos(yaw + 0.3) * (-boardW * 0.4 + i * 0.95), y + 8.4,
      mq.z + Math.sin(yaw + 0.3) * (-boardW * 0.4 + i * 0.95) - 0.22, 0, yaw + 0.3, 0);
    B.add('metal', g, PROP_PALETTE.charcoal, { rnd, grime: 0.25, span: 4 });
  }
  B.collide(mq.x, y + 4, mq.z, 0.4, 4, 0.4, { kind: 'pole' });

  // Speaker posts in ranks across the ramped lot.
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 12; c++) {
      if (rnd() < 0.22) continue;
      const p = L(-24 + c * 4.3, -8 + r * 7.5);
      const ph = 1.0 + rnd() * 0.25;
      const g = cyl(0.055, 0.07, ph, 6);
      place(g, p.x, y + ph * 0.5, p.z, (rnd() - 0.5) * 0.25, 0, (rnd() - 0.5) * 0.25);
      B.add('metal', g, 0x6e5a44, { rnd, grime: 0.5, span: 1 });
      if (rnd() < 0.6) {
        const sp = box(0.2, 0.26, 0.14);
        place(sp, p.x, y + ph + 0.1, p.z, 0, rnd() * 3.14, 0);
        B.add('metal', sp, 0x8a8172, { rnd, grime: 0.45, span: 1 });
      }
    }
  }
  // Projection booth.
  const bp = L(0, 26);
  const booth = box(7, 3.4, 5.2);
  place(booth, bp.x, y + 1.7, bp.z, 0, yaw, 0);
  B.add('concrete', booth, 0x9b9384, { rnd, grime: 0.5, span: 2 });
  B.collide(bp.x, y + 1.7, bp.z, 3.5, 1.7, 2.6, { kind: 'booth', label });
  const bRoof = box(7.6, 0.22, 5.8);
  place(bRoof, bp.x, y + 3.5, bp.z, 0, yaw, 0.02);
  B.add('metal', bRoof, 0x74705f, { rnd, grime: 0.35, span: 3 });

  return { height: h + 3 };
}

/* -------------------------------------------------------------- billboard */

const BILLBOARD_COPY = [
  { bg: PROP_PALETTE.cometRed, fg: PROP_PALETTE.creamYellow, bars: 3 },
  { bg: PROP_PALETTE.fadedTurquoise, fg: PROP_PALETTE.boneWhite, bars: 2 },
  { bg: PROP_PALETTE.creamYellow, fg: PROP_PALETTE.charcoal, bars: 4 },
  { bg: PROP_PALETTE.boneWhite, fg: PROP_PALETTE.cometRed, bars: 2 },
];

export function buildBillboard(B, { x, z, y, yaw = 0, rnd, scale = 1 }) {
  const w = 11 * scale, h = 4.6 * scale, legH = 5.2 * scale;
  const style = BILLBOARD_COPY[(rnd() * BILLBOARD_COPY.length) | 0];
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  for (const sgn of [-1, 1]) {
    const g = box(0.3, legH + h, 0.3);
    place(g, x + cos * sgn * w * 0.32, y + (legH + h) * 0.5, z + sin * sgn * w * 0.32);
    B.add('metal', g, 0x6f5540, { rnd, grime: 0.5, span: 3 });
  }
  // Panel, with a few slats blown out.
  const slats = 8;
  for (let i = 0; i < slats; i++) {
    if (rnd() < 0.16) continue;
    const g = box(w, h / slats * 0.98, 0.14);
    place(g, x, y + legH + (i + 0.5) * (h / slats), z, 0, yaw, 0);
    B.add('metal', g, style.bg, { rnd, grime: 0.28, span: 5, bleach: 0.3 });
  }
  // Abstract copy: heavy slab bars that read as text at range.
  for (let i = 0; i < style.bars; i++) {
    const bw = w * (0.34 + rnd() * 0.42);
    const g = box(bw, h * 0.14, 0.06);
    place(g, x + cos * (rnd() - 0.5) * w * 0.2, y + legH + h * (0.72 - i * 0.19),
      z + sin * (rnd() - 0.5) * w * 0.2 - 0.11 * Math.cos(yaw), 0, yaw, 0);
    B.add('metal', g, style.fg, { rnd, grime: 0.2, span: 5 });
  }
  // Bracing behind.
  for (const sgn of [-1, 1]) {
    const g = box(0.16, Math.hypot(legH, 2.6), 0.16);
    place(g, x + cos * sgn * w * 0.32 + sin * 1.3, y + legH * 0.55, z + sin * sgn * w * 0.32 - cos * 1.3,
      Math.atan2(2.6, legH), yaw, 0);
    B.add('metal', g, 0x6f5540, { rnd, grime: 0.5, span: 3 });
  }
  B.collide(x, y + (legH + h) * 0.5, z,
    Math.abs(w * 0.4 * cos) + 0.4, (legH + h) * 0.5, Math.abs(w * 0.4 * sin) + 0.4,
    { kind: 'billboard' });
  return { height: legH + h };
}

/* ------------------------------------------------------------ power lines */

/** Telephone poles with sagging wire, following a polyline over the terrain. */
export function buildPowerLine(B, hf, points, { rnd, spacing = 42, crossarms = 2 }) {
  const poles = [];
  for (let s = 0; s < points.length - 1; s++) {
    const a = points[s], b = points[s + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(len / spacing));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const x = lerp(a.x, b.x, t) + (rnd() - 0.5) * 2;
      const z = lerp(a.z, b.z, t) + (rnd() - 0.5) * 2;
      poles.push({ x, z, y: hf.heightAt(x, z), yaw: Math.atan2(b.x - a.x, b.z - a.z) });
    }
  }
  const last = points[points.length - 1];
  poles.push({ x: last.x, z: last.z, y: hf.heightAt(last.x, last.z), yaw: poles.length ? poles[poles.length - 1].yaw : 0 });

  for (let i = 0; i < poles.length; i++) {
    const p = poles[i];
    const down = rnd() < 0.10;
    const h = 8.6 + rnd() * 1.4;
    if (down) {
      const g = cyl(0.13, 0.19, h, 7);
      place(g, p.x + Math.sin(p.yaw + 1.57) * h * 0.42, p.y + 0.35,
        p.z + Math.cos(p.yaw + 1.57) * h * 0.42, Math.PI / 2 * 0.9, p.yaw + 1.57, 0.1);
      B.add('wood', g, 0x6a5c47, { rnd, grime: 0.5, span: 1 });
      p.down = true;
      continue;
    }
    const g = cyl(0.13, 0.19, h, 7);
    place(g, p.x, p.y + h * 0.5, p.z, (rnd() - 0.5) * 0.07, 0, (rnd() - 0.5) * 0.07);
    B.add('wood', g, 0x6a5c47, { rnd, grime: 0.55, span: 2.5 });
    B.collide(p.x, p.y + h * 0.5, p.z, 0.22, h * 0.5, 0.22, { kind: 'pole' });
    p.h = h;
    for (let c = 0; c < crossarms; c++) {
      const cy = p.y + h - 0.5 - c * 1.1;
      const arm = box(2.4, 0.12, 0.12);
      place(arm, p.x, cy, p.z, 0, p.yaw + Math.PI / 2, 0);
      B.add('wood', arm, 0x6a5c47, { rnd, grime: 0.4, span: 2 });
      for (const sgn of [-1, 1]) {
        const ins = cyl(0.07, 0.09, 0.16, 6);
        place(ins, p.x + Math.cos(p.yaw + Math.PI / 2) * sgn * 1.0, cy + 0.14,
          p.z - Math.sin(p.yaw + Math.PI / 2) * sgn * 1.0);
        B.add('glass', ins, 0x8fa89a, { rnd, grime: 0 });
      }
    }
  }
  // Wires between consecutive standing poles.
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i], b = poles[i + 1];
    if (a.down || b.down) continue;
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    const sag = clamp(span * 0.045, 0.5, 2.6);
    for (let c = 0; c < crossarms; c++) {
      for (const sgn of [-1, 1]) {
        if (rnd() < 0.12) continue;      // downed lines
        const ay = a.y + a.h - 0.36 - c * 1.1;
        const by = b.y + b.h - 0.36 - c * 1.1;
        const ox = Math.cos(a.yaw + Math.PI / 2) * sgn * 1.0;
        const oz = -Math.sin(a.yaw + Math.PI / 2) * sgn * 1.0;
        const g = catenary(a.x + ox, ay, a.z + oz, b.x + ox, by, b.z + oz, sag, 7, 0.035);
        B.add('metal', g, 0x4e4640, { rnd, grime: 0.1 });
      }
    }
  }
  return poles;
}

/* ------------------------------------------------------------ fence lines */

export function buildFenceLine(B, hf, points, { rnd, spacing = 2.6, height = 1.25, wires = 3 }) {
  const posts = [];
  for (let s = 0; s < points.length - 1; s++) {
    const a = points[s], b = points[s + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(len / spacing));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const x = lerp(a.x, b.x, t), z = lerp(a.z, b.z, t);
      posts.push({ x, z, y: hf.heightAt(x, z) });
    }
  }
  for (let i = 0; i < posts.length; i++) {
    const p = posts[i];
    const lean = (rnd() - 0.5) * 0.5;
    const down = rnd() < 0.13;
    const h = height * (0.85 + rnd() * 0.3);
    const g = cyl(0.055, 0.07, h, 5);
    if (down) {
      place(g, p.x, p.y + 0.06, p.z, Math.PI / 2, rnd() * 3.14, 0);
    } else {
      place(g, p.x, p.y + h * 0.5, p.z, lean * 0.6, 0, lean);
    }
    B.add('wood', g, 0x6d5f4a, { rnd, grime: 0.55, span: 0.9 });
    p.h = down ? 0 : h;
  }
  for (let i = 0; i < posts.length - 1; i++) {
    const a = posts[i], b = posts[i + 1];
    if (!a.h || !b.h) continue;
    for (let w = 0; w < wires; w++) {
      if (rnd() < 0.22) continue;
      const f = 0.32 + w * (0.62 / Math.max(1, wires - 1));
      const g = catenary(a.x, a.y + a.h * f, a.z, b.x, b.y + b.h * f, b.z, 0.09, 4, 0.014);
      B.add('metal', g, 0x584e44, { rnd, grime: 0.1 });
    }
  }
  return posts;
}

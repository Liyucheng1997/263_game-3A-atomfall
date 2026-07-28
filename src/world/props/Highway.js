import * as THREE from 'three';
import { MeshBuilder, box, cyl, lump, place } from './GeoKit.js';
import { PROP_PALETTE } from './Materials.js';
import { HIGHWAY, HIGHWAY_BREAK, LANDMARKS } from '../terrain/Layout.js';
import { clamp, lerp, smoothstep } from '../../core/Noise.js';

/**
 * The elevated interstate.
 *
 * It exists for composition first: a hard, straight, man-made line laid across
 * an eroded landscape reads instantly as scale and as direction, and this one
 * points from the north-west corner straight into the crater. The collapsed
 * span in the middle of the valley is the map's second-strongest silhouette
 * after ground zero.
 *
 * Structure is honest: box girders under a deck, pier caps on tapered columns,
 * expansion joints every bay, jersey barriers with the reflectors long gone.
 * Where the span failed, the deck ends in a ragged edge with reinforcement bar
 * curling out of it and one whole slab lying in the wash below.
 */

export const HIGHWAY_TUNING = {
  deckWidth: 15.5,
  deckThickness: 0.72,
  clearance: 12.5,        // metres of air under the deck at the valley floor
  bay: 7.6,               // deck segment length
  pierSpacing: 30.4,      // = 4 bays
  barrierHeight: 1.05,
  rampEnds: 60,           // metres of the ends that sink back into the terrain
};

function resample(points, spacing) {
  const out = [];
  const get = (i) => points[clamp(i, 0, points.length - 1)];
  for (let s = 0; s < points.length - 1; s++) {
    const p0 = get(s - 1), p1 = get(s), p2 = get(s + 1), p3 = get(s + 2);
    const len = Math.hypot(p2.x - p1.x, p2.z - p1.z);
    const steps = Math.max(1, Math.round(len / spacing));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t;
      out.push({
        x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t
          + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2
          + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        z: 0.5 * (2 * p1.z + (-p0.z + p2.z) * t
          + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2
          + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3),
        seg: s + t,
      });
    }
  }
  const last = points[points.length - 1];
  out.push({ x: last.x, z: last.z, seg: points.length - 1 });
  // Tangents.
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
    out[i].yaw = Math.atan2(b.x - a.x, b.z - a.z);
  }
  return out;
}

/**
 * @param {object} deps { hf, materials, instancer, rnd }
 * @returns {{ group: THREE.Group, colliders: Array, deckPoints: Array }}
 */
export function buildHighway({ hf, materials, instancer, rnd, carKinds = [], tileSize = 0 }) {
  const T = HIGHWAY_TUNING;
  const B = new MeshBuilder('highway', rnd);
  const pts = resample(HIGHWAY, T.bay);

  // ------------------------------------------------- vertical alignment
  // A road never follows the ground; it follows a smooth grade above the
  // ground's running maximum, so it stays clear of every rise it crosses.
  const ground = new Float32Array(pts.length);
  for (let i = 0; i < pts.length; i++) {
    let m = -Infinity;
    for (let s = -1; s <= 1; s++) {
      const j = clamp(i + s * 2, 0, pts.length - 1);
      m = Math.max(m, hf.heightAt(pts[j].x, pts[j].z));
    }
    ground[i] = m;
  }
  const deckY = new Float32Array(pts.length);
  for (let i = 0; i < pts.length; i++) deckY[i] = ground[i] + T.clearance;
  for (let pass = 0; pass < 90; pass++) {
    for (let i = 1; i < pts.length - 1; i++) {
      deckY[i] = Math.max(
        (deckY[i - 1] + deckY[i] * 1.4 + deckY[i + 1]) / 3.4,
        ground[i] + 4.5
      );
    }
  }
  // Ends sink back into the terrain so the road does not stop in mid-air.
  const bayCount = pts.length;
  const rampBays = Math.round(T.rampEnds / T.bay);
  for (let i = 0; i < rampBays; i++) {
    const k = smoothstep(0, 1, i / rampBays);
    deckY[i] = lerp(ground[i] + 1.2, deckY[i], k);
    const j = bayCount - 1 - i;
    deckY[j] = lerp(ground[j] + 1.2, deckY[j], k);
  }

  const isBroken = (seg) => seg > HIGHWAY_BREAK.from && seg < HIGHWAY_BREAK.to;
  const half = T.deckWidth * 0.5;
  const deckPoints = [];

  // -------------------------------------------------------------- the deck
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1];
    const broken = isBroken(p.seg);
    const y = deckY[i];
    const yaw = p.yaw;
    const len = Math.hypot(q.x - p.x, q.z - p.z);
    const mx = (p.x + q.x) * 0.5, mz = (p.z + q.z) * 0.5;
    const my = (deckY[i] + deckY[i + 1]) * 0.5;
    const pitch = Math.atan2(deckY[i + 1] - deckY[i], len);

    deckPoints.push({ x: mx, y: my, z: mz, yaw, broken, seg: p.seg });
    if (broken) continue;

    // Slab.
    const g = box(T.deckWidth, T.deckThickness, len * 1.02);
    place(g, mx, my, mz, -pitch, yaw, 0);
    B.add('concrete', g, 0x938d80, { rnd, grime: 0.35, span: 2.5, jitter: 0.06 });
    // Wearing course, darker and cracked.
    const wc = box(T.deckWidth - 0.9, 0.07, len * 1.0);
    place(wc, mx, my + T.deckThickness * 0.5 + 0.035, mz, -pitch, yaw, 0);
    B.add('asphalt', wc, 0xa09a90, { rnd, grime: 0.15, span: 1, jitter: 0.08 });

    // Box girders under the slab.
    for (const off of [-half * 0.62, -half * 0.2, half * 0.2, half * 0.62]) {
      const gg = box(0.42, 1.15, len * 1.02);
      place(gg, mx + Math.cos(yaw) * off, my - T.deckThickness * 0.5 - 0.575, mz - Math.sin(yaw) * off,
        -pitch, yaw, 0);
      B.add('concrete', gg, 0x847e72, { rnd, grime: 0.5, span: 3 });
    }

    // Jersey barriers, with gaps where vehicles went through them.
    for (const sgn of [-1, 1]) {
      if (rnd() < 0.11) continue;
      const bx = mx + Math.cos(yaw) * sgn * (half - 0.25);
      const bz = mz - Math.sin(yaw) * sgn * (half - 0.25);
      const bb = box(0.42, T.barrierHeight, len * 1.02);
      place(bb, bx, my + T.deckThickness * 0.5 + T.barrierHeight * 0.5, bz, -pitch, yaw, 0);
      B.add('concrete', bb, 0x9c968a, { rnd, grime: 0.4, span: 1.4 });
      B.collide(bx, my + T.deckThickness * 0.5 + T.barrierHeight * 0.5, bz,
        Math.abs(0.35 * Math.cos(yaw)) + Math.abs(len * 0.5 * Math.sin(yaw)),
        T.barrierHeight * 0.5,
        Math.abs(0.35 * Math.sin(yaw)) + Math.abs(len * 0.5 * Math.cos(yaw)),
        { kind: 'barrier' });
    }

    // Deck as a walkable surface.
    B.collide(mx, my - 0.2, mz,
      Math.abs(half * Math.cos(yaw)) + Math.abs(len * 0.5 * Math.sin(yaw)),
      T.deckThickness * 0.5 + 0.2,
      Math.abs(half * Math.sin(yaw)) + Math.abs(len * 0.5 * Math.cos(yaw)),
      { kind: 'deck', walkable: true });

    // Lane markings, faded, skipped at random.
    if (i % 2 === 0 && rnd() < 0.7) {
      const ln = box(0.16, 0.02, len * 0.55);
      place(ln, mx, my + T.deckThickness * 0.5 + 0.08, mz, -pitch, yaw, 0);
      B.add('plaster', ln, 0xbcb49c, { rnd, grime: 0.5, span: 0.5 });
    }
  }

  // ------------------------------------------------------------- the piers
  const pierEvery = Math.max(2, Math.round(T.pierSpacing / T.bay));
  for (let i = pierEvery; i < pts.length - pierEvery; i += pierEvery) {
    const p = pts[i];
    const gy = hf.heightAt(p.x, p.z);
    const top = deckY[i] - T.deckThickness * 0.5 - 1.15;
    const hgt = top - gy;
    if (hgt < 2.2) continue;
    const broken = isBroken(p.seg);
    const toppled = broken && rnd() < 0.75;

    if (toppled) {
      // The pier that failed, lying in the wash with its cap snapped off.
      const len = hgt * 0.86;
      const g = box(2.0, len, 1.5);
      place(g, p.x + Math.cos(p.yaw) * 6, gy + 1.0, p.z - Math.sin(p.yaw) * 6,
        Math.PI / 2 * 0.94, p.yaw + 0.4, 0.08);
      B.add('concrete', g, 0x8d8779, { rnd, grime: 0.55, span: 2 });
      for (let k = 0; k < 10; k++) {
        const r = lump(0.3 + rnd() * 0.7, 0, rnd, 0.55, 0.5);
        place(r, p.x + (rnd() - 0.5) * 14, gy + 0.2 + rnd() * 0.5, p.z + (rnd() - 0.5) * 14,
          rnd(), rnd() * 3.14, rnd());
        B.add('concrete', r, 0x8a8478, { rnd, grime: 0.55, span: 1 });
      }
      continue;
    }

    // Tapered column + hammerhead pier cap.
    const col = box(2.2, hgt, 1.7);
    place(col, p.x, gy + hgt * 0.5, p.z, 0, p.yaw, 0);
    B.add('concrete', col, 0x8f8a7d, { rnd, grime: 0.55, span: 4, jitter: 0.07 });
    B.collide(p.x, gy + hgt * 0.5, p.z, 1.4, hgt * 0.5, 1.4, { kind: 'pier' });
    const cap = box(T.deckWidth * 0.82, 1.15, 2.1);
    place(cap, p.x, top + 0.575, p.z, 0, p.yaw, 0);
    B.add('concrete', cap, 0x8f8a7d, { rnd, grime: 0.45, span: 2 });
    // Base flare.
    const flare = box(3.0, 0.9, 2.5);
    place(flare, p.x, gy + 0.45, p.z, 0, p.yaw, 0);
    B.add('concrete', flare, 0x89836f, { rnd, grime: 0.6, span: 1.4 });
  }

  // -------------------------------------------------------- the broken span
  let breakA = null, breakB = null;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = isBroken(pts[i].seg), b = isBroken(pts[i + 1].seg);
    if (!a && b) breakA = i;
    if (a && !b) breakB = i + 1;
  }
  const ragged = (i, dir) => {
    if (i === null) return;
    const p = pts[i];
    const y = deckY[i];
    // Ragged concrete teeth.
    for (let k = 0; k < 11; k++) {
      const off = -half + (k + 0.5) * (T.deckWidth / 11);
      const d = (rnd() * 1.5 + 0.1) * dir;
      const g = box(T.deckWidth / 11 * 0.94, T.deckThickness * (0.6 + rnd() * 0.5), 0.6 + rnd() * 1.6);
      place(g, p.x + Math.cos(p.yaw) * off + Math.sin(p.yaw) * d,
        y - 0.1 - rnd() * 0.35,
        p.z - Math.sin(p.yaw) * off + Math.cos(p.yaw) * d,
        (rnd() - 0.5) * 0.3, p.yaw, (rnd() - 0.5) * 0.25);
      B.add('concrete', g, 0x958f82, { rnd, grime: 0.3, span: 2 });
      // Reinforcement bar curling out of the break.
      if (rnd() < 0.65) {
        const n = 1 + ((rnd() * 3) | 0);
        for (let r = 0; r < n; r++) {
          const len = 0.8 + rnd() * 2.4;
          const rb = cyl(0.017, 0.017, len, 4);
          place(rb, p.x + Math.cos(p.yaw) * off + Math.sin(p.yaw) * (d + len * 0.4 * dir),
            y - 0.25 - rnd() * 0.4,
            p.z - Math.sin(p.yaw) * off + Math.cos(p.yaw) * (d + len * 0.4 * dir),
            Math.PI / 2 + (rnd() - 0.5) * 0.7, p.yaw + (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.6);
          B.add('metal', rb, 0x7d4a2c, { rnd, grime: 0.2 });
        }
      }
    }
  };
  ragged(breakA, 1);
  ragged(breakB, -1);

  // The fallen slab, nose-down in the wash.
  if (breakA !== null && breakB !== null) {
    const mid = Math.floor((breakA + breakB) / 2);
    const p = pts[mid];
    const gy = hf.heightAt(p.x, p.z);
    const slabLen = 22;
    const g = box(T.deckWidth * 0.92, T.deckThickness * 1.1, slabLen);
    place(g, p.x + Math.sin(p.yaw) * 4, gy + 4.6, p.z + Math.cos(p.yaw) * 4,
      -0.62, p.yaw + 0.22, 0.09);
    B.add('concrete', g, 0x8e8878, { rnd, grime: 0.5, span: 6 });
    // Barrier still attached to the fallen slab.
    for (const sgn of [-1, 1]) {
      const bb = box(0.4, T.barrierHeight, slabLen * 0.9);
      place(bb, p.x + Math.sin(p.yaw) * 4 + Math.cos(p.yaw) * sgn * (half - 0.3),
        gy + 5.2, p.z + Math.cos(p.yaw) * 4 - Math.sin(p.yaw) * sgn * (half - 0.3),
        -0.62, p.yaw + 0.22, 0.09);
      B.add('concrete', bb, 0x999386, { rnd, grime: 0.45, span: 3 });
    }
    B.collide(p.x + Math.sin(p.yaw) * 4, gy + 4.0, p.z + Math.cos(p.yaw) * 4,
      9, 4.0, 9, { kind: 'rubble' });
    // Debris field.
    for (let k = 0; k < 26; k++) {
      const r = lump(0.35 + rnd() * 1.1, 0, rnd, 0.5, 0.55);
      place(r, p.x + (rnd() - 0.5) * 34, gy + 0.25 + rnd() * 0.8, p.z + (rnd() - 0.5) * 34,
        rnd(), rnd() * 3.14, rnd());
      B.add('concrete', r, 0x8b8578, { rnd, grime: 0.55, span: 1.2 });
    }
  }

  // ------------------------------------------------------------ the traffic
  // Twenty years of a jam that never cleared.
  if (instancer && carKinds.length) {
    let placed = 0;
    for (let i = 3; i < deckPoints.length - 3; i++) {
      const dp = deckPoints[i];
      if (dp.broken) continue;
      if (rnd() > 0.34) continue;
      const lanes = [-half * 0.62, -half * 0.22, half * 0.22, half * 0.62];
      const lane = lanes[(rnd() * lanes.length) | 0];
      const kind = carKinds[(rnd() * carKinds.length) | 0];
      const jam = rnd() < 0.5 ? 0 : (rnd() - 0.5) * 0.8;
      instancer.place(kind,
        dp.x + Math.cos(dp.yaw) * lane,
        dp.y + 0.36,
        dp.z - Math.sin(dp.yaw) * lane,
        dp.yaw + Math.PI / 2 + jam + (rnd() < 0.35 ? Math.PI : 0),
        1, { color: 0xffffff });
      placed++;
    }
    // Cars that went over the edge at the break.
    if (breakA !== null) {
      const p = pts[breakA];
      const gy = hf.heightAt(p.x, p.z);
      for (let k = 0; k < 5; k++) {
        const kind = carKinds[(rnd() * carKinds.length) | 0];
        instancer.place(kind,
          p.x + (rnd() - 0.5) * 30, gy + 0.4, p.z + (rnd() - 0.5) * 30,
          rnd() * 6.28, 1, { pitch: (rnd() - 0.5) * 0.5, roll: (rnd() - 0.5) * 0.9 });
      }
    }
    B.userDataCarCount = placed;
  }

  const group = B.build(materials, { tileSize });
  group.name = 'world:highway';
  return { group, colliders: B.colliders, deckPoints, deckY, pts };
}

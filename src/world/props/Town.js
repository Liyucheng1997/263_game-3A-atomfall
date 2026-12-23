import * as THREE from 'three';
import { MeshBuilder, box, place, lump } from './GeoKit.js';
import {
  buildStorefront, buildDiner, buildHouse, buildChurch, buildGasStation, buildBrickShell,
} from './Buildings.js';
import { buildBillboard, buildPowerLine, buildFenceLine } from './Landmarks.js';
import { LANDMARKS, ROADS } from '../terrain/Layout.js';
import { lerp, clamp } from '../../core/Noise.js';

/**
 * COLD SPRING — the ruined town.
 *
 * Buildings are laid along the graded main street rather than on a grid, so
 * they inherit the road's curve and face it. Lots alternate sides and vary in
 * frontage width, with a couple of gaps where a building burned out entirely
 * (leaving only its slab and a scorch of rubble) — a solid row of ruins reads
 * as a wall, and gaps are what make a street read as a street.
 *
 * The diner takes the east corner because it is the most legible silhouette
 * and that is the direction the player arrives from; the church anchors the
 * west end with the only tall vertical in the district.
 */

function polyPoints(points, spacing) {
  const out = [];
  for (let s = 0; s < points.length - 1; s++) {
    const a = points[s], b = points[s + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.round(len / spacing));
    for (let i = 0; i < n; i++) {
      const t = i / n;
      out.push({
        x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t),
        yaw: Math.atan2(b.x - a.x, b.z - a.z),
      });
    }
  }
  return out;
}

export function buildTown({ hf, materials, rnd, instancer, carKinds = [], tileSize = 0 }) {
  const B = new MeshBuilder('town', rnd);
  const street = polyPoints(ROADS.find((r) => r.id === 'mainstreet').points, 4);
  const interiors = [];
  const footprints = [];
  const T = LANDMARKS.town;

  // Restrict to the lots inside the graded pad.
  const lots = street.filter((p) => Math.abs(p.x - T.x) < 165 && Math.abs(p.z - T.z) < 95);

  /** Place a building set back from the street on the given side. */
  const along = (frac, side, setback, builder, opts = {}) => {
    const i = clamp(Math.round(frac * (lots.length - 1)), 0, lots.length - 1);
    const p = lots[i];
    // Street normal.
    const nx = Math.cos(p.yaw), nz = -Math.sin(p.yaw);
    const x = p.x + nx * side * setback;
    const z = p.z + nz * side * setback;
    const y = hf.heightAt(x, z);
    // Face the street.
    const yaw = p.yaw + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
    const res = builder(B, { x, z, y, yaw, rnd, ...opts });
    if (res?.interior) interiors.push(res.interior);
    if (res?.footprint) footprints.push(res.footprint);
    return res;
  };

  // ------------------------------------------------------------ main street
  along(0.07, -1, 26, buildChurch, { w: 11, d: 21 });
  along(0.21, 1, 13, buildStorefront, { w: 12.5, d: 10, storeys: 2, enterable: true, label: 'FIVE & DIME' });
  along(0.31, 1, 12.5, buildStorefront, { w: 10.5, d: 9.5, storeys: 1, damage: 0.55, label: 'BARBER' });
  along(0.30, -1, 13, buildBrickShell, { w: 13, d: 10, storeys: 2, damage: 0.7, label: 'BANK' });
  along(0.43, -1, 12.5, buildStorefront, { w: 14, d: 11, storeys: 2, enterable: true, label: 'HARDWARE' });
  along(0.44, 1, 12.5, buildStorefront, { w: 11, d: 9, storeys: 1, damage: 0.35, label: 'DRUG STORE' });
  along(0.57, 1, 13, buildBrickShell, { w: 11, d: 9, storeys: 1, damage: 0.85, label: 'RUIN' });
  along(0.58, -1, 13, buildStorefront, { w: 12, d: 10, storeys: 1, enterable: true, label: 'GROCER' });
  along(0.72, -1, 15, buildBrickShell, { w: 15, d: 12, storeys: 2, damage: 0.6, label: 'HOTEL' });
  along(0.87, 1, 16, buildDiner, { w: 15, d: 8.4 });

  // A burned-out gap: slab and scorch only.
  {
    const p = lots[Math.round(0.66 * (lots.length - 1))];
    const nx = Math.cos(p.yaw), nz = -Math.sin(p.yaw);
    const x = p.x + nx * 13, z = p.z + nz * 13;
    const y = hf.heightAt(x, z);
    const g = box(12, 0.22, 10);
    place(g, x, y + 0.05, z, 0, p.yaw + Math.PI / 2, 0);
    B.add('concrete', g, 0x6d675c, { rnd, grime: 0.55, span: 0.5 });
    for (let i = 0; i < 30; i++) {
      const l = lump(0.15 + rnd() * 0.5, 0, rnd, 0.5, 0.5);
      place(l, x + (rnd() - 0.5) * 11, y + 0.15 + rnd() * 0.4, z + (rnd() - 0.5) * 9,
        rnd(), rnd() * 3.14, rnd());
      B.add(rnd() < 0.5 ? 'brick' : 'concrete', l, 0x5c5148, { rnd, grime: 0.6, span: 0.8 });
    }
    // The chimney is all that stands.
    const ch = box(0.9, 5.4, 0.8);
    place(ch, x + 3.5, y + 2.7, z + 3, 0, p.yaw, 0.03);
    B.add('brick', ch, 0x8a6a52, { rnd, grime: 0.5, span: 2.5 });
    B.collide(x + 3.5, y + 2.7, z + 3, 0.55, 2.7, 0.5, { kind: 'chimney' });
  }

  // ------------------------------------------------------------- back lane
  const laneDir = lots.length > 2 ? lots[Math.round(lots.length * 0.5)].yaw : 0;
  const lnx = Math.cos(laneDir), lnz = -Math.sin(laneDir);
  for (let i = 0; i < 5; i++) {
    const base = lots[Math.round((0.18 + i * 0.16) * (lots.length - 1))];
    for (const side of [-1, 1]) {
      if (rnd() < 0.35) continue;
      const dist = 40 + rnd() * 22;
      const x = base.x + lnx * side * dist;
      const z = base.z + lnz * side * dist;
      if (Math.abs(x - T.x) > 158 || Math.abs(z - T.z) > 92) continue;
      const y = hf.heightAt(x, z);
      const res = buildHouse(B, {
        x, z, y, yaw: laneDir + (side > 0 ? Math.PI / 2 : -Math.PI / 2) + (rnd() - 0.5) * 0.18,
        rnd, enterable: i === 1 && side === 1, label: 'HOUSE',
      });
      if (res.interior) interiors.push(res.interior);
      footprints.push(res.footprint);
      // Yard fence.
      const fx = x + lnx * side * 9, fz = z + lnz * side * 9;
      buildFenceLine(B, hf, [
        { x: fx - Math.sin(laneDir) * 7, z: fz - Math.cos(laneDir) * 7 },
        { x: fx + Math.sin(laneDir) * 7, z: fz + Math.cos(laneDir) * 7 },
      ], { rnd, spacing: 2.2, height: 1.05, wires: 2 });
    }
  }

  // ------------------------------------------------- street furniture, cars
  for (let i = 0; i < lots.length; i += 3) {
    const p = lots[i];
    for (const side of [-1, 1]) {
      if (rnd() < 0.55) continue;
      const nx = Math.cos(p.yaw), nz = -Math.sin(p.yaw);
      const x = p.x + nx * side * 7.2, z = p.z + nz * side * 7.2;
      const y = hf.heightAt(x, z);
      // Lamp standard, most of them snapped.
      const h = rnd() < 0.3 ? 1.4 : 4.6;
      const g = box(0.16, h, 0.16);
      place(g, x, y + h * 0.5, z, (rnd() - 0.5) * 0.1, 0, (rnd() - 0.5) * 0.1);
      B.add('metal', g, 0x5f5a50, { rnd, grime: 0.5, span: 1.5 });
      B.collide(x, y + h * 0.5, z, 0.2, h * 0.5, 0.2, { kind: 'post' });
      if (h > 3) {
        const arm = box(1.2, 0.12, 0.12);
        place(arm, x + nx * side * 0.6, y + h, z + nz * side * 0.6, 0, p.yaw + Math.PI / 2, -0.12);
        B.add('metal', arm, 0x5f5a50, { rnd, grime: 0.4, span: 2 });
        const head = box(0.5, 0.2, 0.34);
        place(head, x + nx * side * 1.2, y + h - 0.1, z + nz * side * 1.2, 0, p.yaw, 0);
        B.add('metal', head, 0x8b8578, { rnd, grime: 0.4, span: 2 });
      }
    }
  }
  // Abandoned traffic in the street.
  if (instancer && carKinds.length) {
    for (let i = 2; i < lots.length - 2; i += 2) {
      if (rnd() > 0.42) continue;
      const p = lots[i];
      const nx = Math.cos(p.yaw), nz = -Math.sin(p.yaw);
      const side = rnd() < 0.5 ? -1 : 1;
      const off = side * (2.4 + rnd() * 1.4);
      const x = p.x + nx * off, z = p.z + nz * off;
      const yaw = p.yaw + Math.PI / 2 + (side > 0 ? 0 : Math.PI) + (rnd() - 0.5) * 0.5, y = hf.heightAt(x, z);
      instancer.place(carKinds[(rnd() * carKinds.length) | 0], x, y - 0.03, z, yaw, 1);
      // Cover: a wreck you can put between yourself and a rifle.
      const c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
      B.collide(x, y + 0.5, z, c * 2.45 + s * 0.85, 0.5, s * 2.45 + c * 0.85, { kind: 'car' });
      B.collide(x, y + 1.15, z, c * 1.0 + s * 0.6, 0.3, s * 1.0 + c * 0.6, { kind: 'car' });
    }
  }

  // Billboards on the approach.
  for (const [bx, bz, byaw] of [
    [T.x - 195, T.z + 34, 1.35], [T.x + 168, T.z - 26, -1.5],
  ]) {
    buildBillboard(B, { x: bx, z: bz, y: hf.heightAt(bx, bz), yaw: byaw, rnd, scale: 1 });
  }

  const group = B.build(materials, { tileSize });
  group.name = 'world:town';
  return { group, colliders: B.colliders, interiors, footprints };
}

import * as THREE from 'three';
import { MeshBuilder, box, cyl, cone, torus, lump, place } from './GeoKit.js';
import { PROP_PALETTE } from './Materials.js';
import { LANDMARKS } from '../terrain/Layout.js';

/**
 * VAULT-COR 12 — a blast door cut into a hillside.
 *
 * The composition is deliberate: you approach down a graded cutting between
 * two rock shoulders, the concrete portal grows out of the hill, and the cog
 * door sits at the end rolled a third of the way open on its track, jammed.
 * A rusted maintenance gantry cantilevers over the approach, and the yellow
 * chevrons on the portal are the only saturated colour for four hundred metres.
 */

export const VAULT_TUNING = {
  doorRadius: 5.4,
  doorThickness: 1.5,
  teeth: 14,
  portalWidth: 17,
  portalHeight: 12.5,
  tunnelDepth: 13,
  openFraction: 0.34,     // how far the cog has rolled off its seat
};

export function buildVault({ hf, materials, rnd, tileSize = 0 }) {
  const T = VAULT_TUNING;
  const L = LANDMARKS.vault;
  const B = new MeshBuilder('vault', rnd);

  // Face the portal down the approach road (which comes from the north).
  const yaw = Math.atan2(0 - 0, 1) + Math.PI * 0.0;   // portal normal = -Z
  const cx = L.x, cz = L.z;
  const groundY = hf.heightAt(cx, cz);
  const floorY = groundY - 0.4;

  const F = (lx, lz) => ({ x: cx + lx, z: cz + lz });   // portal faces -Z

  // ------------------------------------------------------- graded forecourt
  const apron = box(30, 0.3, 22);
  place(apron, cx, floorY + 0.15, cz - 9);
  B.add('concrete', apron, 0x8f8a7d, { rnd, grime: 0.4, span: 1 });
  // Retaining walls on the cutting.
  for (const sgn of [-1, 1]) {
    const w = box(1.2, 6.5, 22);
    place(w, cx + sgn * 15, floorY + 3.25, cz - 9);
    B.add('concrete', w, 0x8b8578, { rnd, grime: 0.55, span: 3 });
    B.collide(cx + sgn * 15, floorY + 3.25, cz - 9, 0.7, 3.25, 11, { kind: 'wall' });
  }

  // ----------------------------------------------------------- the portal
  const pw = T.portalWidth, ph = T.portalHeight;
  const openW = T.doorRadius * 2 + 1.2;
  const openH = T.doorRadius * 2 + 1.0;

  // Massive blast-hardened surround: a stepped concrete mass, battered inward.
  // It is built as jambs and a header around the opening, never as a solid
  // slab — a solid one walls the vault shut and turns the whole landmark into
  // a black rectangle, which is exactly what the first pass did.
  for (let i = 0; i < 4; i++) {
    const w = pw + 9 - i * 1.9;
    const h = ph + 3.4 - i * 1.1;
    const d = 3.4 - i * 0.55;
    const z = cz - 1.2 - i * 0.9;
    const jamb = (w - openW) * 0.5;
    for (const sgn of [-1, 1]) {
      const g = box(jamb, h, d);
      place(g, cx + sgn * (openW + jamb) * 0.5, floorY + h * 0.5, z);
      B.add('concrete', g, 0xb8b2a2, { rnd, grime: 0.32, span: 4, jitter: 0.05, bleach: 0.28 });
    }
    const header = h - openH;
    if (header > 0.2) {
      const g = box(w, header, d);
      place(g, cx, floorY + openH + header * 0.5, z);
      B.add('concrete', g, 0xb8b2a2, { rnd, grime: 0.28, span: 4, jitter: 0.05, bleach: 0.3 });
    }
  }
  for (const sgn of [-1, 1]) {
    const g = box((pw - openW) * 0.5, ph, 4.2);
    place(g, cx + sgn * (openW + (pw - openW) * 0.5) * 0.5, floorY + ph * 0.5, cz + 1.4);
    B.add('concrete', g, 0xa8a292, { rnd, grime: 0.4, span: 4, bleach: 0.25 });
    B.collide(cx + sgn * (openW + (pw - openW) * 0.5) * 0.5, floorY + ph * 0.5, cz + 1.4,
      (pw - openW) * 0.25, ph * 0.5, 2.1, { kind: 'wall' });
  }
  const lintel = box(pw, ph - openH, 4.2);
  place(lintel, cx, floorY + openH + (ph - openH) * 0.5, cz + 1.4);
  B.add('concrete', lintel, 0xa8a292, { rnd, grime: 0.35, span: 4, bleach: 0.3 });
  B.collide(cx, floorY + openH + (ph - openH) * 0.5, cz + 1.4, pw * 0.5, (ph - openH) * 0.5, 2.1, { kind: 'wall' });

  // Hazard chevrons flanking the opening — the only saturated colour here.
  for (const sgn of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      const g = box(0.9, 0.55, 0.1);
      place(g, cx + sgn * (openW * 0.5 + 1.4), floorY + 1.2 + i * 1.5, cz - 0.72, 0, 0, 0.62);
      B.add('metal', g, i % 2 ? PROP_PALETTE.creamYellow : PROP_PALETTE.charcoal,
        { rnd, grime: 0.4, span: 2.5 });
    }
  }

  // Stencilled designation plate.
  const plate = box(6.2, 2.0, 0.12);
  place(plate, cx, floorY + openH + 1.5, cz - 0.75);
  B.add('metal', plate, PROP_PALETTE.creamYellow, { rnd, grime: 0.35, span: 3, bleach: 0.3 });
  // "12" as two slab glyphs so it reads at range.
  const glyph = (gx, bars) => {
    for (const [bx, by, bw, bh] of bars) {
      const g = box(bw, bh, 0.08);
      place(g, cx + gx + bx, floorY + openH + 1.5 + by, cz - 0.84);
      B.add('metal', g, PROP_PALETTE.charcoal, { rnd, grime: 0.2, span: 2 });
    }
  };
  glyph(-0.9, [[0, 0, 0.18, 1.3], [-0.22, 0.5, 0.3, 0.16]]);
  glyph(0.8, [[0, 0.55, 0.72, 0.2], [0.26, 0.2, 0.2, 0.55], [0, -0.15, 0.72, 0.2], [-0.26, -0.42, 0.2, 0.4], [0, -0.62, 0.72, 0.2]]);

  // ------------------------------------------------------------ the tunnel
  const td = T.tunnelDepth;
  const tunnelFloor = box(openW - 0.6, 0.3, td);
  place(tunnelFloor, cx, floorY + 0.15, cz + 3.5 + td * 0.5);
  B.add('concrete', tunnelFloor, 0x7f7a6e, { rnd, grime: 0.6, span: 1 });
  for (const sgn of [-1, 1]) {
    const g = box(0.5, openH, td);
    place(g, cx + sgn * (openW * 0.5 - 0.25), floorY + openH * 0.5, cz + 3.5 + td * 0.5);
    B.add('concrete', g, 0x827c70, { rnd, grime: 0.5, span: 4 });
    B.collide(cx + sgn * (openW * 0.5 - 0.25), floorY + openH * 0.5, cz + 3.5 + td * 0.5,
      0.3, openH * 0.5, td * 0.5, { kind: 'wall' });
  }
  const tunnelRoof = box(openW, 0.5, td);
  place(tunnelRoof, cx, floorY + openH, cz + 3.5 + td * 0.5);
  B.add('concrete', tunnelRoof, 0x5a554c, { rnd, grime: 0.5, span: 3 });
  // Sealed inner door at the far end.
  const inner = box(openW - 1.2, openH - 1.2, 0.6);
  place(inner, cx, floorY + (openH - 1.2) * 0.5, cz + 3.5 + td - 0.3);
  B.add('metal', inner, 0x5f5a52, { rnd, grime: 0.5, span: 5 });
  B.collide(cx, floorY + openH * 0.5, cz + 3.5 + td - 0.3, openW * 0.5, openH * 0.5, 0.4, { kind: 'wall' });
  // Emergency lamp still burning somewhere down the tunnel.
  const lamp = box(0.5, 0.24, 0.24);
  place(lamp, cx + openW * 0.5 - 0.7, floorY + openH - 1.4, cz + 3.5 + td * 0.6);
  B.add('emissive', lamp, 0xffffff, { rnd, grime: 0 });

  // --------------------------------------------------------- the cog door
  // Rolled a third of the way off its seat and jammed there.
  const R = T.doorRadius;
  const roll = T.openFraction;
  const doorX = cx - roll * (R * 2 + 1.6);
  const doorZ = cz + 2.4;
  const doorY = floorY + R + 0.5;
  const spin = roll * 2.2;

  const disc = cyl(R, R, T.doorThickness, 40);
  place(disc, doorX, doorY, doorZ, Math.PI / 2, 0, spin);
  B.add('metal', disc, 0x8d8578, { rnd, grime: 0.30, span: 6, jitter: 0.05, bleach: 0.2 });

  // Cog teeth.
  for (let i = 0; i < T.teeth; i++) {
    const a = (i / T.teeth) * Math.PI * 2 + spin;
    const g = box(1.35, 0.95, T.doorThickness * 1.06);
    place(g, doorX + Math.cos(a) * (R + 0.34), doorY + Math.sin(a) * (R + 0.34), doorZ,
      0, 0, a + Math.PI / 2);
    B.add('metal', g, 0x958d7f, { rnd, grime: 0.28, span: 6, bleach: 0.22 });
  }

  // Face detail: hub, radial ribs, and the big stencilled numeral ring.
  const hub = cyl(1.5, 1.5, T.doorThickness * 1.25, 20);
  place(hub, doorX, doorY, doorZ, Math.PI / 2, 0, 0);
  B.add('metal', hub, 0x59554d, { rnd, grime: 0.3, span: 6 });
  const hubRing = torus(1.9, 0.16, 6, 24);
  place(hubRing, doorX, doorY, doorZ - T.doorThickness * 0.52);
  B.add('chrome', hubRing, 0x8e908c, { rnd, grime: 0.3, span: 6 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + spin;
    const g = box(R * 0.86, 0.42, 0.22);
    place(g, doorX + Math.cos(a) * R * 0.55, doorY + Math.sin(a) * R * 0.55,
      doorZ - T.doorThickness * 0.52, 0, 0, a);
    B.add('metal', g, 0x7a746a, { rnd, grime: 0.3, span: 6 });
  }
  const outerRing = torus(R * 0.80, 0.18, 6, 32);
  place(outerRing, doorX, doorY, doorZ - T.doorThickness * 0.52);
  B.add('metal', outerRing, 0x807a70, { rnd, grime: 0.3, span: 6 });
  B.collide(doorX, doorY, doorZ, R * 0.86, R * 0.86, T.doorThickness * 0.6, { kind: 'vaultdoor' });

  // Track the door rolls on, and the hydraulic ram that pushed it.
  const track = box(R * 2.8, 0.5, 1.1);
  place(track, cx - R * 0.7, floorY + 0.25, doorZ);
  B.add('metal', track, 0x5c574e, { rnd, grime: 0.55, span: 1 });
  const ram = cyl(0.34, 0.34, R * 1.7, 10);
  place(ram, cx - R * 0.5, doorY + 0.4, doorZ + 1.4, 0, 0, Math.PI / 2);
  B.add('chrome', ram, 0x8a8c88, { rnd, grime: 0.45, span: 6 });

  // ------------------------------------------------------ maintenance gantry
  const gy = floorY + 7.4;
  for (const sgn of [-1, 1]) {
    // Legs.
    for (let i = 0; i < 2; i++) {
      const lx = cx + sgn * 10.5;
      const lz = cz - 5 - i * 6;
      const g = box(0.28, gy - floorY, 0.28);
      place(g, lx, floorY + (gy - floorY) * 0.5, lz);
      B.add('metal', g, 0x7a5a3e, { rnd, grime: 0.5, span: 3 });
      B.collide(lx, floorY + (gy - floorY) * 0.5, lz, 0.25, (gy - floorY) * 0.5, 0.25, { kind: 'post' });
      // Cross bracing.
      const br = box(0.14, 0.14, 8.6);
      place(br, lx, floorY + (gy - floorY) * 0.5, lz - 3, 0.62, 0, 0);
      B.add('metal', br, 0x7a5a3e, { rnd, grime: 0.5, span: 3 });
    }
    // Beam.
    const beam = box(0.3, 0.42, 13);
    place(beam, cx + sgn * 10.5, gy, cz - 8);
    B.add('metal', beam, 0x7f5f42, { rnd, grime: 0.4, span: 4 });
  }
  // Walkway grating, sections missing.
  for (let i = 0; i < 12; i++) {
    if (rnd() < 0.28) continue;
    const g = box(21, 0.08, 0.9);
    place(g, cx, gy + 0.26, cz - 14 + i * 1.1, 0, 0, (rnd() - 0.5) * 0.03);
    B.add('metal', g, 0x6f5440, { rnd, grime: 0.35, span: 3 });
  }
  // Handrail.
  for (const sgn of [-1, 1]) {
    const r = box(21, 0.07, 0.07);
    place(r, cx, gy + 1.28, cz - 8 + sgn * 6.4);
    B.add('metal', r, 0x7a5a3e, { rnd, grime: 0.35, span: 3 });
    for (let i = 0; i < 8; i++) {
      const p = box(0.06, 1.0, 0.06);
      place(p, cx - 9.5 + i * 2.7, gy + 0.78, cz - 8 + sgn * 6.4);
      B.add('metal', p, 0x7a5a3e, { rnd, grime: 0.35, span: 3 });
    }
  }
  // Floodlights on the gantry, long dead.
  for (let i = 0; i < 3; i++) {
    const lx = cx - 7 + i * 7;
    const can = cyl(0.42, 0.5, 0.55, 10);
    place(can, lx, gy - 0.5, cz - 4, 0.9, 0, 0);
    B.add('metal', can, 0x6b5a48, { rnd, grime: 0.4, span: 2 });
  }

  // Spoil heap and rockfall around the portal, so it grows out of the hill.
  for (let i = 0; i < 40; i++) {
    const a = rnd() * Math.PI * 2;
    const r = 12 + rnd() * 22;
    const px = cx + Math.cos(a) * r;
    const pz = cz + Math.abs(Math.sin(a)) * r * 0.6 + 2;
    const py = hf.heightAt(px, pz);
    const g = lump(0.4 + rnd() * 1.5, 0, rnd, 0.55, 0.5);
    place(g, px, py + 0.2, pz, rnd(), rnd() * 3.14, rnd());
    B.add('concrete', g, 0x8a8071, { rnd, grime: 0.55, span: 1.5 });
  }

  const group = B.build(materials, { tileSize });
  group.name = 'world:vault';
  return {
    group,
    colliders: B.colliders,
    interior: {
      id: 'int_vault', label: 'VAULT-COR 12 ENTRY TUNNEL',
      bounds: new THREE.Box3(
        new THREE.Vector3(cx - openW * 0.5, floorY, cz + 2.5),
        new THREE.Vector3(cx + openW * 0.5, floorY + openH, cz + 3.5 + td)
      ),
    },
  };
}

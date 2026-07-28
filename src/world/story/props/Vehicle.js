import * as THREE from 'three';
import { C, part, own, box, cyl, sph, cone, tor, put, rot, scl, grp, Rng } from '../StoryKit.js';

/**
 * Cars. Chrome fins, bulbous fenders, a grille like a set of teeth.
 *
 * The cabin is built as pillars and a roof rather than a closed box with glass,
 * because every windscreen in this world went twenty years ago — and because it
 * means you can see who is still sitting in the front seat.
 */

function wheel(x, y, z, { r = 0.35, flat = false, missing = false, color = C.rubberBlack } = {}) {
  const g = grp();
  put(g, x, y, z);
  if (missing) {
    g.add(put(cyl(0.05, 0.05, 0.1, 6, C.gunmetal, 'metal'), 0, 0, 0));
    rot(g.children[0], 0, 0, Math.PI / 2);
    return g;
  }
  const tyre = tor(r * 0.86, r * 0.24, color, 'matte', 6, 14);
  rot(tyre, 0, Math.PI / 2, 0);
  if (flat) scl(tyre, 1, 0.72, 1);
  g.add(tyre);
  const hub = cyl(r * 0.55, r * 0.55, 0.14, 12, C.chromeBase, 'metal');
  rot(hub, 0, 0, Math.PI / 2);
  g.add(hub);
  g.add(put(sph(r * 0.26, C.chromeHot, 'metal', 8, 6), 0, 0, 0));
  return g;
}

/**
 * @param {object} o
 * @param {'sedan'|'wagon'|'coupe'|'pickup'} o.style
 * @param {number[]} o.doorsOpen  indices 0..3 (FL, FR, RL, RR)
 */
export function car({
  style = 'sedan', color = C.fadedTurquoise, seed = 1,
  doorsOpen = [], hoodOpen = false, stripped = false, roofRack = false,
  wheelsMissing = [], flats = [], seats = true, burnt = false,
} = {}) {
  const rng = new Rng(seed);
  const g = grp();
  const wagon = style === 'wagon';
  const L = wagon ? 5.1 : style === 'coupe' ? 4.3 : 4.7;
  const W = 1.94;
  const body = burnt ? C.charcoal : color;
  const trim = burnt ? C.soot : C.chromeBase;

  const sill = 0.55;
  // main tub
  g.add(put(box(W, 0.46, L * 0.86, body, 'gloss'), 0, sill + 0.1, 0));
  // fenders swell over the wheels
  for (const sx of [-1, 1]) for (const sz of [1, -1]) {
    const f = box(0.26, 0.42, 1.36, body, 'gloss');
    put(f, sx * (W / 2 - 0.06), sill + 0.14, sz * L * 0.28);
    g.add(f);
  }
  // bonnet and boot
  g.add(put(box(W - 0.14, 0.2, L * 0.28, body, 'gloss'), 0, sill + 0.3, L * 0.34));
  g.add(put(box(W - 0.16, 0.22, L * 0.24, body, 'gloss'), 0, sill + 0.3, -L * 0.36));
  if (hoodOpen) {
    const hood = box(W - 0.2, 0.05, L * 0.28, body, 'gloss');
    rot(hood, -1.15, 0, 0);
    put(hood, 0, sill + 0.72, L * 0.24);
    g.add(hood);
    // engine bay: either an engine, or the eloquent absence of one
    if (stripped) {
      g.add(put(box(W - 0.36, 0.28, L * 0.22, C.soot), 0, sill + 0.16, L * 0.34));
      for (let i = 0; i < 5; i++) {
        const w = cyl(0.012, 0.012, rng.range(0.3, 0.7), 4, rng.chance(0.5) ? C.vinylRed : C.charcoal, 'gloss');
        rot(w, rng.jit(1.4), rng.range(0, 3), Math.PI / 2 + rng.jit(0.6));
        put(w, rng.jit(0.5), sill + 0.3, L * 0.34 + rng.jit(0.3));
        g.add(w);
      }
    } else {
      g.add(put(box(0.72, 0.44, 0.66, C.gunmetal, 'metal'), 0, sill + 0.36, L * 0.34));
      g.add(put(cyl(0.1, 0.1, 0.3, 8, C.copperBase, 'metal'), 0.3, sill + 0.5, L * 0.3));
    }
  } else {
    g.add(put(box(W - 0.2, 0.05, L * 0.28, body, 'gloss'), 0, sill + 0.41, L * 0.34));
  }

  // cabin: pillars and a roof, no glass left anywhere
  const cabZ = wagon ? -L * 0.06 : -L * 0.04;
  const cabL = wagon ? L * 0.5 : L * 0.42;
  const roofY = sill + 0.96;
  for (const sx of [-1, 1]) {
    g.add(put(box(0.08, 0.44, 0.09, body, 'gloss'), sx * (W / 2 - 0.1), sill + 0.62, cabZ + cabL / 2));
    rot(g.children[g.children.length - 1], -0.35, 0, 0);
    g.add(put(box(0.08, 0.44, 0.09, body, 'gloss'), sx * (W / 2 - 0.1), sill + 0.62, cabZ - cabL / 2));
    rot(g.children[g.children.length - 1], wagon ? 0 : 0.3, 0, 0);
    if (wagon) g.add(put(box(0.07, 0.42, 0.07, body, 'gloss'), sx * (W / 2 - 0.1), sill + 0.62, cabZ));
  }
  g.add(put(box(W - 0.14, 0.07, cabL + 0.34, body, 'gloss'), 0, roofY, cabZ));
  if (roofRack) {
    for (const sx of [-1, 1]) g.add(put(box(0.04, 0.09, cabL, trim, 'metal'), sx * (W / 2 - 0.3), roofY + 0.08, cabZ));
    for (let i = 0; i < 4; i++) g.add(put(box(W - 0.6, 0.035, 0.04, trim, 'metal'), 0, roofY + 0.06, cabZ - cabL / 2 + i * (cabL / 3)));
  }

  // doors — hinged islands so they can hang open
  const doorZ = [cabL * 0.3, cabL * 0.3, -cabL * 0.34, -cabL * 0.34];
  const doorX = [-1, 1, -1, 1];
  for (let i = 0; i < 4; i++) {
    if (i > 1 && style === 'coupe') continue;
    const openAmt = doorsOpen.includes(i) ? (doorX[i] < 0 ? -1 : 1) * rng.range(0.75, 1.15) : 0;
    const hinge = grp();
    put(hinge, doorX[i] * (W / 2 - 0.02), sill + 0.12, cabZ + doorZ[i] + doorX[i] * 0);
    hinge.rotation.y = openAmt;
    if (openAmt !== 0) hinge.userData.dynamic = true;
    const dl = box(0.06, 0.52, 1.0, body, 'gloss');
    put(dl, 0, 0.06, doorX[i] * 0 - 0.5 * Math.sign(doorZ[i] || 1) * 0);
    put(dl, 0, 0.06, -0.5);
    hinge.add(dl);
    hinge.add(put(box(0.05, 0.05, 0.14, trim, 'metal'), doorX[i] * 0.04, 0.24, -0.86));
    g.add(hinge);
  }

  // chrome
  for (const sz of [1, -1]) {
    g.add(put(box(W + 0.08, 0.14, 0.16, trim, 'metal'), 0, sill - 0.02, sz * (L / 2 - 0.04)));
    for (const sx of [-1, 1]) {
      const bullet = cone(0.07, 0.2, 8, trim, 'metal');
      rot(bullet, sz > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0);
      put(bullet, sx * (W / 2 - 0.22), sill - 0.02, sz * (L / 2 + 0.06));
      g.add(bullet);
    }
  }
  // grille
  g.add(put(box(W - 0.3, 0.2, 0.06, trim, 'metal'), 0, sill + 0.18, L / 2 - 0.02));
  for (let i = 0; i < 6; i++) g.add(put(box(0.03, 0.16, 0.09, C.gunmetal, 'metal'), -W / 2 + 0.34 + i * ((W - 0.7) / 5), sill + 0.18, L / 2 - 0.01));
  for (const sx of [-1, 1]) {
    g.add(put(sph(0.13, C.glassGrime, 'gloss', 8, 6), sx * (W / 2 - 0.28), sill + 0.34, L / 2 - 0.06));
    g.add(put(box(0.16, 0.1, 0.05, C.neonRuby, 'gloss'), sx * (W / 2 - 0.24), sill + 0.32, -L / 2 + 0.02));
  }
  // tailfins — the thing that dates it to exactly 1958
  for (const sx of [-1, 1]) {
    const fin = box(0.1, 0.34, 1.0, body, 'gloss');
    rot(fin, 0.16, 0, 0);
    put(fin, sx * (W / 2 - 0.1), sill + 0.5, -L * 0.34);
    g.add(fin);
    g.add(put(box(0.06, 0.06, 0.9, trim, 'metal'), sx * (W / 2 - 0.09), sill + 0.66, -L * 0.34));
  }

  // interior
  if (seats) {
    g.add(put(box(W - 0.3, 0.16, 0.56, C.leatherTan, 'gloss'), 0, sill + 0.4, cabZ + cabL * 0.16));
    g.add(put(box(W - 0.3, 0.46, 0.14, C.leatherTan, 'gloss'), 0, sill + 0.62, cabZ + cabL * 0.42));
    if (style !== 'coupe') {
      g.add(put(box(W - 0.3, 0.16, 0.5, C.leatherTan, 'gloss'), 0, sill + 0.4, cabZ - cabL * 0.3));
      g.add(put(box(W - 0.3, 0.42, 0.14, C.leatherTan, 'gloss'), 0, sill + 0.6, cabZ - cabL * 0.06));
    }
    // dash and wheel
    g.add(put(box(W - 0.24, 0.22, 0.2, C.bakeliteBrown, 'gloss'), 0, sill + 0.5, cabZ + cabL * 0.52));
    const sw = tor(0.16, 0.022, C.bakeliteBrown, 'gloss', 5, 14);
    rot(sw, 1.1, 0, 0);
    put(sw, -W * 0.24, sill + 0.62, cabZ + cabL * 0.38);
    g.add(sw);
    g.add(put(cyl(0.02, 0.02, 0.2, 6, C.gunmetal, 'metal'), -W * 0.24, sill + 0.56, cabZ + cabL * 0.44));
    rot(g.children[g.children.length - 1], 1.1, 0, 0);
  }

  const wy = 0.36;
  const wz = L * 0.31;
  const wx = W / 2 - 0.02;
  const spots = [[-wx, wz, 0], [wx, wz, 1], [-wx, -wz, 2], [wx, -wz, 3]];
  for (const [x, z, i] of spots) {
    g.add(wheel(x, wy, z, { missing: wheelsMissing.includes(i), flat: flats.includes(i) }));
  }

  g.userData.seatY = sill + 0.48;
  g.userData.frontSeatZ = cabZ + cabL * 0.16;
  g.userData.length = L;
  g.userData.width = W;
  return g;
}

/** School-bus / motor-coach body. A long silhouette that reads from far off. */
export function coach({ color = C.applianceButter, len = 8.2, seed = 2 } = {}) {
  const g = grp();
  const W = 2.4, H = 2.1, sill = 0.72;
  g.add(put(box(W, H, len, color, 'gloss'), 0, sill + H / 2, 0));
  g.add(put(box(W + 0.06, 0.3, len - 0.4, C.applianceCream, 'gloss'), 0, sill + H - 0.34, 0));
  for (let i = 0; i < 8; i++) {
    const z = -len / 2 + 0.9 + i * ((len - 1.8) / 7);
    for (const sx of [-1, 1]) g.add(put(box(0.05, 0.7, 0.72, C.charcoal), sx * (W / 2), sill + H * 0.62, z));
  }
  g.add(put(box(W - 0.2, 0.8, 0.06, C.charcoal), 0, sill + H * 0.66, len / 2));
  g.add(put(box(W + 0.1, 0.16, 0.2, C.chromeBase, 'metal'), 0, sill - 0.08, len / 2 - 0.05));
  g.add(put(box(W + 0.1, 0.16, 0.2, C.chromeBase, 'metal'), 0, sill - 0.08, -len / 2 + 0.05));
  for (const sx of [-1, 1]) {
    g.add(wheel(sx * (W / 2 - 0.06), 0.48, len * 0.32, { r: 0.48, flat: true }));
    g.add(wheel(sx * (W / 2 - 0.06), 0.48, -len * 0.3, { r: 0.48, flat: true }));
  }
  return g;
}

/** Drive-in speaker post — a pole, a squawk box, and a coiled cable. */
export function speakerPost({ color = C.gunmetal } = {}) {
  const g = grp();
  g.add(put(cyl(0.05, 0.06, 1.15, 7, color, 'metal'), 0, 0.57, 0));
  g.add(put(box(0.16, 0.22, 0.12, C.oliveDrab, 'metal'), 0, 1.22, 0.02));
  g.add(put(box(0.13, 0.16, 0.02, C.charcoal), 0, 1.22, 0.09));
  return g;
}

export { wheel };

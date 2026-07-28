import * as THREE from 'three';
import {
  C, part, own, box, cyl, sph, cone, tor, plane, put, rot, scl, grp, Rng,
  troughGeo, troughCapGeo,
} from '../StoryKit.js';

/**
 * Furniture kit. Everything is authored in metres, origin on the floor at the
 * object's centre, front facing +Z. Chrome legs, bulbous corners, pastel enamel
 * — the shapes are 1950s optimism with twenty years of weather on them.
 */

// ---------------------------------------------------------------------------
// bathroom
// ---------------------------------------------------------------------------

/** Roll-top cast iron bath, enamel inside, rust bleeding down the outside. */
export function bathtub({ len = 1.62, r = 0.34, color = C.applianceCream, grime = C.glassGrime } = {}) {
  const g = grp();
  const y = 0.52;

  const outer = own(part(troughGeo(r, len, 16), color, 'shell'));
  put(outer, 0, y, 0);
  g.add(outer);
  const inner = own(part(troughGeo(r - 0.025, len - 0.04, 16), grime, 'shell'));
  put(inner, 0, y, 0);
  g.add(inner);

  for (const s of [1, -1]) {
    const cap = own(part(troughCapGeo(r, 16), color, 'shell'));
    put(cap, 0, y, (len / 2) * s);
    if (s < 0) rot(cap, 0, Math.PI, 0);
    g.add(cap);
  }
  // rim
  for (const sx of [-1, 1]) g.add(put(box(0.06, 0.05, len + 0.04, C.applianceCream, 'gloss'), sx * r, y, 0));
  for (const sz of [-1, 1]) g.add(put(box(r * 2, 0.05, 0.06, C.applianceCream, 'gloss'), 0, y, sz * (len / 2)));
  // claw feet
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const f = grp();
    f.add(put(cyl(0.05, 0.07, 0.2, 6, C.chromeBase, 'metal'), 0, 0.1, 0));
    f.add(put(sph(0.075, C.chromeBase, 'metal', 7, 5), 0, 0.05, 0.02));
    put(f, sx * (r - 0.06), 0, sz * (len / 2 - 0.24));
    g.add(f);
  }
  // taps
  g.add(put(cyl(0.03, 0.03, 0.16, 8, C.chromeBase, 'metal'), 0, y + 0.14, -len / 2 + 0.06));
  const spout = cyl(0.024, 0.024, 0.14, 8, C.chromeBase, 'metal');
  rot(spout, 0.9, 0, 0);
  put(spout, 0, y + 0.2, -len / 2 + 0.13);
  g.add(spout);
  for (const sx of [-1, 1]) g.add(put(sph(0.038, C.applianceCream, 'gloss', 7, 5), sx * 0.11, y + 0.2, -len / 2 + 0.05));

  return g;
}

export function washbasin({ color = C.applianceCream } = {}) {
  const g = grp();
  g.add(put(cyl(0.03, 0.035, 0.78, 6, C.chromeBase, 'metal'), 0, 0.39, 0));
  const bowl = own(part(new THREE.SphereGeometry(0.24, 12, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), color, 'shell'));
  put(bowl, 0, 0.82, 0);
  g.add(bowl);
  g.add(put(cyl(0.26, 0.26, 0.07, 14, color, 'gloss'), 0, 0.84, 0));
  g.add(put(box(0.34, 0.05, 0.16, color, 'gloss'), 0, 0.86, -0.18));
  g.add(put(cyl(0.02, 0.02, 0.13, 7, C.chromeBase, 'metal'), 0, 0.92, -0.18));
  return g;
}

export function toilet({ color = C.applianceCream } = {}) {
  const g = grp();
  g.add(put(cyl(0.19, 0.15, 0.38, 12, color, 'gloss'), 0, 0.19, 0));
  const bowl = own(part(new THREE.SphereGeometry(0.21, 12, 6, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), color, 'shell'));
  put(bowl, 0, 0.42, 0.02);
  scl(bowl, 1, 0.7, 1.25);
  g.add(bowl);
  g.add(put(tor(0.2, 0.035, color, 'gloss', 5, 12), 0, 0.4, 0.02));
  rot(g.children[g.children.length - 1], -Math.PI / 2, 0, 0);
  g.add(put(box(0.36, 0.44, 0.17, color, 'gloss'), 0, 0.6, -0.24));
  return g;
}

// ---------------------------------------------------------------------------
// seating
// ---------------------------------------------------------------------------

/** Plain kitchen chair. Seat top at 0.45. */
export function chair({ color = C.woodBrown, seatColor = null, seatH = 0.45, backH = 0.5 } = {}) {
  const g = grp();
  const sc = seatColor ?? color;
  g.add(put(box(0.42, 0.045, 0.42, sc), 0, seatH, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(put(box(0.04, seatH, 0.04, color), sx * 0.18, seatH / 2, sz * 0.18));
  }
  for (const sx of [-1, 1]) g.add(put(box(0.04, backH, 0.04, color), sx * 0.18, seatH + backH / 2, -0.19));
  g.add(put(box(0.4, 0.09, 0.035, color), 0, seatH + backH * 0.85, -0.19));
  g.add(put(box(0.4, 0.07, 0.035, color), 0, seatH + backH * 0.5, -0.19));
  g.userData.seatY = seatH;
  return g;
}

/** Tubular chrome-and-vinyl diner chair. */
export function dinerChair({ color = C.vinylRed } = {}) {
  const g = grp();
  const h = 0.46;
  g.add(put(box(0.44, 0.08, 0.42, color, 'gloss'), 0, h, 0));
  g.add(put(box(0.42, 0.4, 0.09, color, 'gloss'), 0, h + 0.28, -0.19));
  for (const sx of [-1, 1]) {
    const leg = cyl(0.018, 0.018, h, 6, C.chromeBase, 'metal');
    put(leg, sx * 0.19, h / 2, 0.17);
    g.add(leg);
    const back = cyl(0.018, 0.018, h + 0.5, 6, C.chromeBase, 'metal');
    put(back, sx * 0.19, (h + 0.5) / 2, -0.19);
    g.add(back);
  }
  g.add(put(cyl(0.016, 0.016, 0.38, 6, C.chromeBase, 'metal'), 0, 0.12, -0.01));
  rot(g.children[g.children.length - 1], Math.PI / 2, 0, 0);
  g.userData.seatY = h + 0.04;
  return g;
}

/** Swivel office chair on a star base. Rotates on its column if `spin`. */
export function officeChair({ color = C.oliveDrab, turn = 0 } = {}) {
  const g = grp();
  const base = grp();
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const arm = box(0.3, 0.035, 0.05, C.gunmetal, 'metal');
    put(arm, Math.cos(a) * 0.14, 0.06, Math.sin(a) * 0.14);
    rot(arm, 0, -a, 0);
    base.add(arm);
    base.add(put(cyl(0.032, 0.032, 0.045, 6, C.rubberBlack), Math.cos(a) * 0.27, 0.035, Math.sin(a) * 0.27));
  }
  base.add(put(cyl(0.035, 0.045, 0.38, 8, C.chromeBase, 'metal'), 0, 0.22, 0));
  g.add(base);

  const seat = grp();
  put(seat, 0, 0.4, 0);
  rot(seat, 0, turn, 0);
  seat.add(put(box(0.46, 0.09, 0.44, color), 0, 0.03, 0));
  const back = box(0.44, 0.46, 0.08, color);
  rot(back, -0.16, 0, 0);
  put(back, 0, 0.3, -0.2);
  seat.add(back);
  for (const sx of [-1, 1]) {
    seat.add(put(box(0.05, 0.03, 0.3, C.bakeliteBrown, 'gloss'), sx * 0.24, 0.22, -0.02));
    seat.add(put(cyl(0.014, 0.014, 0.2, 5, C.chromeBase, 'metal'), sx * 0.24, 0.12, 0.04));
  }
  g.add(seat);
  g.userData.seat = seat;
  g.userData.seatY = 0.47;
  return g;
}

/** Folding cinema seat, tipped up unless someone is in it. */
export function cinemaSeat({ color = C.vinylRedDeep, down = false } = {}) {
  const g = grp();
  for (const sx of [-1, 1]) {
    g.add(put(box(0.05, 0.44, 0.5, C.bakeliteBrown, 'gloss'), sx * 0.27, 0.24, -0.02));
    g.add(put(box(0.07, 0.05, 0.42, C.woodDeep), sx * 0.27, 0.47, 0.0));
  }
  const pan = box(0.5, 0.09, 0.44, color);
  if (down) put(pan, 0, 0.42, 0.06);
  else { rot(pan, -1.25, 0, 0); put(pan, 0, 0.46, -0.16); }
  g.add(pan);
  const back = box(0.5, 0.56, 0.09, color);
  rot(back, -0.1, 0, 0);
  put(back, 0, 0.72, -0.24);
  g.add(back);
  g.userData.seatY = down ? 0.5 : 0.5;
  return g;
}

/** Slatted public bench — bus stop, park, platform. */
export function bench({ len = 1.7, color = C.woodBrown, frame = C.gunmetal } = {}) {
  const g = grp();
  for (let i = 0; i < 3; i++) g.add(put(box(len, 0.035, 0.13, color), 0, 0.45, -0.16 + i * 0.15));
  for (let i = 0; i < 3; i++) g.add(put(box(len, 0.12, 0.032, color), 0, 0.62 + i * 0.15, -0.24));
  for (const sx of [-1, 1]) {
    g.add(put(box(0.06, 0.45, 0.06, frame, 'metal'), sx * (len / 2 - 0.12), 0.225, 0.12));
    g.add(put(box(0.06, 0.98, 0.06, frame, 'metal'), sx * (len / 2 - 0.12), 0.49, -0.26));
    g.add(put(box(0.06, 0.05, 0.5, frame, 'metal'), sx * (len / 2 - 0.12), 0.43, -0.06));
  }
  g.userData.seatY = 0.47;
  return g;
}

export function stool({ color = C.woodBrown, h = 0.62 } = {}) {
  const g = grp();
  g.add(put(cyl(0.17, 0.17, 0.04, 10, color), 0, h, 0));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = cyl(0.022, 0.028, h, 6, color);
    put(leg, Math.cos(a) * 0.12, h / 2, Math.sin(a) * 0.12);
    rot(leg, Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12);
    g.add(leg);
  }
  g.userData.seatY = h;
  return g;
}

// ---------------------------------------------------------------------------
// tables and desks
// ---------------------------------------------------------------------------

export function table({ w = 1.5, d = 0.9, h = 0.76, color = C.woodBrown, cloth = null } = {}) {
  const g = grp();
  g.add(put(box(w, 0.05, d, color), 0, h, 0));
  g.add(put(box(w - 0.12, 0.08, d - 0.12, C.woodDeep), 0, h - 0.07, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(put(box(0.07, h, 0.07, color), sx * (w / 2 - 0.09), h / 2, sz * (d / 2 - 0.09)));
  }
  if (cloth) {
    g.add(put(box(w + 0.16, 0.012, d + 0.16, cloth), 0, h + 0.03, 0));
    for (const sx of [-1, 1]) g.add(put(box(0.012, 0.26, d + 0.16, cloth), sx * (w / 2 + 0.08), h - 0.1, 0));
    for (const sz of [-1, 1]) g.add(put(box(w + 0.16, 0.26, 0.012, cloth), 0, h - 0.1, sz * (d / 2 + 0.08)));
  }
  g.userData.topY = h + (cloth ? 0.04 : 0.025);
  return g;
}

/** Steel tanker desk — the desk of every clerk who never went home. */
export function desk({ w = 1.5, d = 0.78, h = 0.75, color = C.oliveDrab, top = C.woodBrown } = {}) {
  const g = grp();
  g.add(put(box(w, 0.05, d, top), 0, h, 0));
  g.add(put(box(w - 0.02, 0.06, d - 0.02, C.gunmetal, 'metal'), 0, h - 0.05, 0));
  for (const sx of [-1, 1]) {
    const ped = box(0.42, h - 0.1, d - 0.06, color, 'metal');
    put(ped, sx * (w / 2 - 0.24), (h - 0.1) / 2 + 0.05, 0);
    g.add(ped);
    for (let i = 0; i < 3; i++) {
      g.add(put(box(0.36, 0.16, 0.02, C.oliveDeep, 'metal'), sx * (w / 2 - 0.24), 0.2 + i * 0.2, d / 2 - 0.02));
      g.add(put(box(0.12, 0.02, 0.03, C.chromeBase, 'metal'), sx * (w / 2 - 0.24), 0.2 + i * 0.2, d / 2 + 0.0));
    }
  }
  g.add(put(box(w - 0.9, 0.5, 0.03, color, 'metal'), 0, h - 0.32, -d / 2 + 0.03));
  g.userData.topY = h + 0.026;
  return g;
}

/** Child's school desk with an attached seat and a lifting lid. */
export function schoolDesk({ color = C.woodBrown, frame = C.gunmetal, burnt = false } = {}) {
  const g = grp();
  const c = burnt ? C.charcoal : color;
  const lid = box(0.6, 0.035, 0.44, c);
  rot(lid, -0.12, 0, 0);
  put(lid, 0, 0.66, -0.02);
  g.add(lid);
  g.add(put(box(0.58, 0.1, 0.4, burnt ? C.soot : C.woodDeep), 0, 0.6, -0.02));
  for (const sx of [-1, 1]) {
    g.add(put(box(0.04, 0.6, 0.04, frame, 'metal'), sx * 0.26, 0.3, -0.18));
    g.add(put(box(0.04, 0.42, 0.04, frame, 'metal'), sx * 0.26, 0.21, 0.3));
    g.add(put(box(0.04, 0.05, 0.55, frame, 'metal'), sx * 0.26, 0.02, 0.06));
  }
  g.add(put(box(0.5, 0.035, 0.28, c), 0, 0.42, 0.3));
  g.add(put(box(0.5, 0.26, 0.03, c), 0, 0.58, 0.42));
  g.userData.seatY = 0.44;
  g.userData.topY = 0.7;
  return g;
}

export function sideboard({ w = 1.4, d = 0.45, h = 0.9, color = C.woodBrown } = {}) {
  const g = grp();
  g.add(put(box(w, 0.04, d, C.woodDeep), 0, h, 0));
  g.add(put(box(w, h - 0.14, d, color), 0, (h - 0.14) / 2 + 0.14, 0));
  for (let i = 0; i < 2; i++) for (const sx of [-1, 1]) {
    g.add(put(box(w * 0.42, h * 0.3, 0.02, C.woodDeep), sx * w * 0.24, 0.32 + i * 0.34, d / 2 + 0.01));
    g.add(put(sph(0.028, C.brassDull, 'metal', 6, 5), sx * w * 0.24, 0.32 + i * 0.34, d / 2 + 0.03));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = cyl(0.022, 0.016, 0.15, 6, C.woodDeep);
    rot(leg, sz * 0.12, 0, -sx * 0.12);
    put(leg, sx * (w / 2 - 0.1), 0.075, sz * (d / 2 - 0.08));
    g.add(leg);
  }
  g.userData.topY = h + 0.02;
  return g;
}

export function dresser({ w = 0.95, d = 0.48, h = 1.15, color = C.woodBrown, drawersOut = [] } = {}) {
  const g = grp();
  g.add(put(box(w, h, d, color), 0, h / 2, 0));
  g.add(put(box(w + 0.04, 0.04, d + 0.04, C.woodDeep), 0, h + 0.02, 0));
  for (let i = 0; i < 4; i++) {
    const out = drawersOut.includes(i) ? 0.22 : 0;
    const y = 0.18 + i * 0.25;
    g.add(put(box(w - 0.08, 0.21, 0.03, C.woodDeep), 0, y, d / 2 + 0.01 + out));
    if (out > 0) {
      g.add(put(box(w - 0.12, 0.17, out, C.woodGrey), 0, y, d / 2 + out / 2));
      g.add(put(box(w - 0.14, 0.02, out - 0.02, C.canvasFaded), 0, y - 0.06, d / 2 + out / 2));
    }
    for (const sx of [-1, 1]) g.add(put(box(0.09, 0.025, 0.03, C.brassDull, 'metal'), sx * w * 0.22, y, d / 2 + 0.03 + out));
  }
  g.userData.topY = h + 0.04;
  return g;
}

export function filingCabinet({ h = 1.32, color = C.oliveDrab, open = -1, seed = 1 } = {}) {
  const g = grp();
  const w = 0.46, d = 0.62;
  g.add(put(box(w, h, d, color, 'metal'), 0, h / 2, 0));
  const rng = new Rng(seed);
  for (let i = 0; i < 4; i++) {
    const y = 0.2 + i * 0.31;
    const out = i === open ? 0.4 : 0;
    g.add(put(box(w - 0.03, 0.28, 0.02, C.oliveDeep, 'metal'), 0, y, d / 2 + 0.01 + out));
    g.add(put(box(0.14, 0.03, 0.03, C.chromeBase, 'metal'), 0, y - 0.06, d / 2 + 0.02 + out));
    if (out > 0) {
      g.add(put(box(w - 0.06, 0.24, out, C.oliveDeep, 'metal'), 0, y, d / 2 + out / 2));
      for (let k = 0; k < 5; k++) {
        const f = box(w - 0.1, 0.2, 0.012, C.paperYellow);
        rot(f, rng.jit(0.06), 0, 0);
        put(f, 0, y + 0.03, d / 2 + 0.06 + k * 0.06);
        g.add(f);
      }
    }
  }
  return g;
}

export function shelfUnit({ w = 1.6, h = 2.0, d = 0.34, shelves = 5, color = C.woodGrey, metal = false } = {}) {
  const g = grp();
  const b = metal ? 'metal' : 'matte';
  for (const sx of [-1, 1]) g.add(put(box(0.05, h, d, color, b), sx * (w / 2), h / 2, 0));
  for (let i = 0; i < shelves; i++) {
    const y = 0.28 + i * ((h - 0.4) / (shelves - 1));
    g.add(put(box(w, 0.035, d, color, b), 0, y, 0));
    g.add(put(box(w, 0.05, 0.02, color, b), 0, y + 0.04, d / 2));
    g.userData[`shelf${i}`] = y + 0.02;
  }
  g.add(put(box(w, h, 0.02, color, b), 0, h / 2, -d / 2));
  g.userData.shelfY = (i) => 0.28 + i * ((h - 0.4) / (shelves - 1)) + 0.02;
  return g;
}

/** Shop counter with a glass front. */
export function counter({ w = 2.4, d = 0.7, h = 1.05, color = C.woodBrown } = {}) {
  const g = grp();
  g.add(put(box(w, 0.06, d, C.woodDeep), 0, h, 0));
  g.add(put(box(w, h - 0.1, d - 0.1, color), 0, (h - 0.1) / 2, -0.03));
  g.add(put(box(w - 0.1, h - 0.35, 0.02, C.glassGrime, 'gloss'), 0, (h - 0.35) / 2 + 0.1, d / 2 - 0.04));
  g.userData.topY = h + 0.03;
  return g;
}

// ---------------------------------------------------------------------------
// beds
// ---------------------------------------------------------------------------

export function mattress({ w = 0.9, len = 1.9, h = 0.2, color = C.canvasFaded, stained = true } = {}) {
  const g = grp();
  g.add(put(box(w, h, len, color), 0, h / 2, 0));
  for (const sx of [-1, 1]) g.add(put(box(0.05, h * 0.8, len, C.boneShadow), sx * (w / 2 - 0.02), h / 2, 0));
  const rng = new Rng('mattress');
  for (let i = 0; i < 8; i++) {
    g.add(put(sph(0.03, C.boneShadow, 'matte', 5, 4), rng.jit(w / 2 - 0.1), h, rng.jit(len / 2 - 0.15)));
  }
  if (stained) {
    const s = plane(w * 0.7, len * 0.35, C.dustDark);
    rot(s, -Math.PI / 2, 0, 0);
    put(s, 0.05, h + 0.005, -len * 0.15);
    g.add(s);
  }
  g.userData.topY = h;
  return g;
}

export function bed({ w = 1.0, len = 1.95, made = true, frame = C.woodBrown, sheet = C.applianceCream, child = false } = {}) {
  const g = grp();
  const legH = 0.28;
  const ww = child ? w * 0.72 : w;
  const ll = child ? len * 0.78 : len;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(put(box(0.07, legH + 0.1, 0.07, frame), sx * (ww / 2 - 0.05), (legH + 0.1) / 2, sz * (ll / 2 - 0.05)));
  }
  g.add(put(box(ww, 0.08, ll, frame), 0, legH + 0.04, 0));
  g.add(put(box(ww + 0.06, 0.6, 0.06, frame), 0, legH + 0.34, -ll / 2));
  g.add(put(box(ww + 0.06, 0.34, 0.06, frame), 0, legH + 0.21, ll / 2));
  const m = mattress({ w: ww - 0.06, len: ll - 0.1, h: 0.18, color: C.boneShadow, stained: !made });
  put(m, 0, legH + 0.08, 0);
  g.add(m);
  const topY = legH + 0.26;
  if (made) {
    g.add(put(box(ww - 0.04, 0.035, ll - 0.24, sheet), 0, topY + 0.02, 0.06));
    g.add(put(box(ww - 0.02, 0.06, ll * 0.55, C.canvasFaded), 0, topY + 0.04, ll * 0.2));
    g.add(put(box(ww * 0.62, 0.11, 0.34, C.applianceCream), 0, topY + 0.07, -ll / 2 + 0.24));
  } else {
    const rng = new Rng('unmade');
    for (let i = 0; i < 5; i++) {
      const f = box(ww * rng.range(0.5, 0.95), 0.09, ll * rng.range(0.2, 0.4), C.canvasFaded);
      rot(f, rng.jit(0.15), rng.jit(0.4), rng.jit(0.15));
      put(f, rng.jit(0.12), topY + 0.05 + i * 0.02, rng.jit(ll * 0.3));
      g.add(f);
    }
  }
  g.userData.topY = topY + 0.05;
  return g;
}

/** Steel bunk — shelters, barracks, cells. */
export function bunk({ len = 1.9, w = 0.78, color = C.oliveDrab } = {}) {
  const g = grp();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(put(cyl(0.026, 0.026, 0.52, 6, color, 'metal'), sx * (w / 2 - 0.04), 0.26, sz * (len / 2 - 0.05)));
  }
  g.add(put(box(w, 0.05, len, C.gunmetal, 'metal'), 0, 0.5, 0));
  for (const sz of [-1, 1]) g.add(put(box(w, 0.34, 0.04, color, 'metal'), 0, 0.68, sz * (len / 2)));
  const m = mattress({ w: w - 0.06, len: len - 0.08, h: 0.12, color: C.canvasOlive });
  put(m, 0, 0.53, 0);
  g.add(m);
  g.userData.topY = 0.66;
  return g;
}

// ---------------------------------------------------------------------------
// specials
// ---------------------------------------------------------------------------

/** Perambulator. Big wheels, folding hood, an unmistakable silhouette. */
export function pram({ color = C.dieselDeep, hood = true, tipped = false } = {}) {
  const g = grp();
  const body = grp();
  put(body, 0, 0.52, 0);
  const shell = own(part(troughGeo(0.24, 0.72, 12), color, 'shell'));
  body.add(shell);
  for (const s of [1, -1]) {
    const cap = own(part(troughCapGeo(0.24, 12), color, 'shell'));
    put(cap, 0, 0, s * 0.36);
    if (s < 0) rot(cap, 0, Math.PI, 0);
    body.add(cap);
  }
  for (const sx of [-1, 1]) body.add(put(box(0.03, 0.05, 0.74, C.chromeBase, 'metal'), sx * 0.24, 0.0, 0));
  if (hood) {
    for (let i = 0; i < 4; i++) {
      const a = tor(0.25 - i * 0.005, 0.014, C.leatherDark, 'matte', 4, 10, Math.PI);
      rot(a, 0, Math.PI / 2, 0);
      put(a, 0, 0.02, -0.3 + i * 0.09);
      body.add(a);
    }
    const cover = own(part(new THREE.CylinderGeometry(0.25, 0.25, 0.3, 12, 1, true, 0, Math.PI), C.leatherDark, 'shell'));
    rot(cover, Math.PI / 2, 0, 0);
    put(cover, 0, 0.02, -0.2);
    body.add(cover);
  }
  g.add(body);

  const chassis = grp();
  for (const sx of [-1, 1]) {
    chassis.add(put(cyl(0.016, 0.016, 0.5, 6, C.chromeBase, 'metal'), sx * 0.2, 0.3, 0.18));
    rot(chassis.children[chassis.children.length - 1], 0.35, 0, 0);
    chassis.add(put(cyl(0.016, 0.016, 0.5, 6, C.chromeBase, 'metal'), sx * 0.2, 0.3, -0.18));
    rot(chassis.children[chassis.children.length - 1], -0.35, 0, 0);
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const wheel = tor(0.14, 0.026, C.rubberBlack, 'matte', 5, 12);
    rot(wheel, 0, Math.PI / 2, 0);
    put(wheel, sx * 0.24, 0.14, sz * 0.28);
    chassis.add(wheel);
    for (let s = 0; s < 4; s++) {
      const sp = cyl(0.005, 0.005, 0.26, 4, C.chromeBase, 'metal');
      rot(sp, 0, Math.PI / 2, (s / 4) * Math.PI);
      put(sp, sx * 0.24, 0.14, sz * 0.28);
      chassis.add(sp);
    }
  }
  const handle = cyl(0.018, 0.018, 0.42, 6, C.chromeBase, 'metal');
  rot(handle, 0, 0, Math.PI / 2);
  put(handle, 0, 0.86, -0.34);
  chassis.add(handle);
  for (const sx of [-1, 1]) {
    const stem = cyl(0.016, 0.016, 0.42, 6, C.chromeBase, 'metal');
    rot(stem, -0.35, 0, 0);
    put(stem, sx * 0.2, 0.68, -0.28);
    chassis.add(stem);
  }
  g.add(chassis);
  if (tipped) rot(g, 0, 0, 1.35);
  return g;
}

export function wheelchair({ color = C.canvasOlive } = {}) {
  const g = grp();
  for (const sx of [-1, 1]) {
    const wheel = tor(0.29, 0.02, C.rubberBlack, 'matte', 5, 14);
    rot(wheel, 0, Math.PI / 2, 0);
    put(wheel, sx * 0.29, 0.3, -0.03);
    g.add(wheel);
    const rim = tor(0.32, 0.012, C.chromeBase, 'metal', 4, 14);
    rot(rim, 0, Math.PI / 2, 0);
    put(rim, sx * 0.33, 0.3, -0.03);
    g.add(rim);
    for (let s = 0; s < 6; s++) {
      const sp = cyl(0.005, 0.005, 0.56, 4, C.chromeBase, 'metal');
      rot(sp, 0, Math.PI / 2, (s / 6) * Math.PI);
      put(sp, sx * 0.29, 0.3, -0.03);
      g.add(sp);
    }
    const cw = tor(0.08, 0.018, C.rubberBlack, 'matte', 4, 10);
    rot(cw, 0, Math.PI / 2, 0);
    put(cw, sx * 0.22, 0.08, 0.36);
    g.add(cw);
    g.add(put(cyl(0.014, 0.014, 0.44, 6, C.chromeBase, 'metal'), sx * 0.24, 0.3, 0.36));
    g.add(put(cyl(0.016, 0.016, 0.9, 6, C.chromeBase, 'metal'), sx * 0.26, 0.45, -0.28));
    g.add(put(box(0.05, 0.03, 0.34, C.bakeliteBrown, 'gloss'), sx * 0.26, 0.62, 0.02));
    g.add(put(box(0.16, 0.03, 0.2, C.gunmetal, 'metal'), sx * 0.16, 0.1, 0.44));
  }
  g.add(put(box(0.5, 0.04, 0.42, color), 0, 0.5, 0.03));
  const back = box(0.5, 0.44, 0.035, color);
  rot(back, -0.12, 0, 0);
  g.add(put(back, 0, 0.72, -0.24));
  g.userData.seatY = 0.52;
  return g;
}

/** Cast-iron radiator — background texture for any interior. */
export function radiator({ w = 0.8, h = 0.6, color = C.applianceCream } = {}) {
  const g = grp();
  const n = Math.round(w / 0.075);
  for (let i = 0; i < n; i++) {
    g.add(put(cyl(0.032, 0.032, h, 6, color, 'gloss'), -w / 2 + (i + 0.5) * (w / n), h / 2 + 0.06, 0));
  }
  g.add(put(box(w, 0.05, 0.08, color, 'gloss'), 0, 0.06, 0));
  g.add(put(box(w, 0.05, 0.08, color, 'gloss'), 0, h + 0.06, 0));
  return g;
}

/** Free-standing chalkboard on a frame. */
export function blackboard({ w = 2.4, h = 1.2, color = C.charcoal, frame = C.woodBrown, fallen = false } = {}) {
  const g = grp();
  const b = grp();
  b.add(put(box(w, h, 0.05, color), 0, 0, 0));
  b.add(put(box(w + 0.1, 0.09, 0.09, frame), 0, h / 2 + 0.04, 0));
  b.add(put(box(w + 0.1, 0.09, 0.09, frame), 0, -h / 2 - 0.04, 0));
  for (const sx of [-1, 1]) b.add(put(box(0.09, h + 0.18, 0.09, frame), sx * (w / 2 + 0.04), 0, 0));
  b.add(put(box(w * 0.9, 0.04, 0.1, frame), 0, -h / 2 - 0.02, 0.07));
  if (fallen) { rot(b, -1.35, 0, 0.08); put(b, 0, h / 2 - 0.1, -0.4); }
  else put(b, 0, 1.35, 0);
  g.add(b);
  g.userData.face = b;
  return g;
}

// ---------------------------------------------------------------------------
// playground
// ---------------------------------------------------------------------------

export function swingFrame({ w = 3.0, h = 2.3, color = C.rustOrange } = {}) {
  const g = grp();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = cyl(0.055, 0.06, h, 6, color, 'metal');
    rot(leg, sz * 0.22, 0, -sx * 0.05);
    put(leg, sx * (w / 2), h / 2, sz * 0.55);
    g.add(leg);
  }
  const bar = cyl(0.06, 0.06, w + 0.2, 8, color, 'metal');
  rot(bar, 0, 0, Math.PI / 2);
  put(bar, 0, h, 0);
  g.add(bar);
  g.userData.barY = h;
  g.userData.barW = w;
  return g;
}

export function swingSeat({ dropY = 2.3, len = 1.55, angle = 0.12, color = C.rubberBlack } = {}) {
  const g = grp();
  const pivot = grp();
  put(pivot, 0, dropY, 0);
  rot(pivot, angle, 0, 0);
  pivot.userData.dynamic = true;
  pivot.userData.swingX = { amp: 0.055, base: angle, speed: 0.55 };
  for (const sx of [-1, 1]) pivot.add(put(cyl(0.006, 0.006, len, 4, C.gunmetal, 'metal'), sx * 0.17, -len / 2, 0));
  pivot.add(put(box(0.4, 0.03, 0.16, color), 0, -len, 0));
  g.add(pivot);
  return g;
}

export function roundabout({ r = 1.5, color = C.fadedTurquoise } = {}) {
  const g = grp();
  g.add(put(cyl(0.13, 0.16, 0.34, 8, C.gunmetal, 'metal'), 0, 0.17, 0));
  const deck = grp();
  put(deck, 0, 0.36, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const seg = box(r * 0.92, 0.06, r * 0.55, i % 2 ? color : C.vinylRed, 'gloss');
    put(seg, Math.cos(a) * r * 0.45, 0, Math.sin(a) * r * 0.45);
    rot(seg, 0, -a, 0);
    deck.add(seg);
    const rail = cyl(0.022, 0.022, 0.42, 5, C.chromeBase, 'metal');
    put(rail, Math.cos(a) * r * 0.8, 0.22, Math.sin(a) * r * 0.8);
    deck.add(rail);
  }
  const ring = tor(r * 0.8, 0.026, C.chromeBase, 'metal', 4, 16);
  rot(ring, -Math.PI / 2, 0, 0);
  put(ring, 0, 0.43, 0);
  deck.add(ring);
  g.add(deck);
  g.userData.deck = deck;
  g.userData.topY = 0.42;
  return g;
}

export function seesaw({ len = 2.8, color = C.dinerYellow, tilt = 0.22 } = {}) {
  const g = grp();
  g.add(put(cyl(0.07, 0.09, 0.5, 6, C.rustOrange, 'metal'), 0, 0.25, 0));
  const plank = grp();
  put(plank, 0, 0.52, 0);
  rot(plank, tilt, 0, 0);
  plank.add(put(box(0.24, 0.06, len, color), 0, 0, 0));
  for (const sz of [-1, 1]) {
    plank.add(put(box(0.3, 0.16, 0.05, C.vinylRed, 'gloss'), 0, 0.1, sz * (len / 2 - 0.16)));
    plank.add(put(cyl(0.02, 0.02, 0.3, 5, C.chromeBase, 'metal'), 0, 0.16, sz * (len / 2 - 0.42)));
    rot(plank.children[plank.children.length - 1], 0, 0, Math.PI / 2);
  }
  g.add(plank);
  return g;
}

/** Sandpit box — the frame, not the sand. */
export function sandpit({ w = 3.2, d = 3.2, color = C.woodGrey } = {}) {
  const g = grp();
  for (const sx of [-1, 1]) g.add(put(box(0.14, 0.28, d, color), sx * (w / 2), 0.14, 0));
  for (const sz of [-1, 1]) g.add(put(box(w, 0.28, 0.14, color), 0, 0.14, sz * (d / 2)));
  const sand = plane(w - 0.2, d - 0.2, C.sandPale);
  rot(sand, -Math.PI / 2, 0, 0);
  put(sand, 0, 0.1, 0);
  g.add(sand);
  return g;
}

// ---------------------------------------------------------------------------
// fortification & industry
// ---------------------------------------------------------------------------

export function sandbagWall(p, len, { h = 3, x = 0, z = 0, ry = 0, seed = 1, color = C.canvasOlive } = {}) {
  const rng = new Rng(seed);
  const g = grp();
  put(g, x, 0, z);
  rot(g, 0, ry, 0);
  const per = Math.max(1, Math.round(len / 0.46));
  for (let row = 0; row < h; row++) {
    const inset = row * 0.03;
    for (let i = 0; i < per; i++) {
      const bx = -len / 2 + (len / per) * (i + 0.5) + (row % 2 ? 0.2 : 0);
      if (Math.abs(bx) > len / 2) continue;
      const bag = box(0.44, 0.19, 0.3 - inset, row % 2 ? color : C.canvasFaded);
      put(bag, bx, 0.09 + row * 0.18, rng.jit(0.035));
      rot(bag, rng.jit(0.06), rng.jit(0.12), rng.jit(0.05));
      g.add(bag);
    }
  }
  if (p?.add) p.add(g);
  if (p?.solid) {
    p.solid(x - len / 2, 0, z - 0.25, x + len / 2, h * 0.18, z + 0.25);
  }
  return g;
}

export function oilDrum({ color = C.rustOrange, tipped = false, open = false } = {}) {
  const g = grp();
  const body = grp();
  body.add(put(cyl(0.29, 0.29, 0.88, 12, color, 'metal'), 0, 0.44, 0));
  for (const y of [0.28, 0.6]) body.add(put(tor(0.295, 0.022, C.rustDeep, 'metal', 4, 12), 0, y, 0));
  for (const t of body.children) if (t.geometry.type === 'TorusGeometry') rot(t, -Math.PI / 2, 0, 0);
  if (!open) body.add(put(cyl(0.29, 0.29, 0.03, 12, C.rustDeep, 'metal'), 0, 0.89, 0));
  if (tipped) { rot(body, Math.PI / 2 * 0.98, 0.3, 0); put(body, 0, 0.29, 0); }
  g.add(body);
  return g;
}

export function workbench({ w = 2.0, d = 0.7, h = 0.9, color = C.woodBrown } = {}) {
  const g = grp();
  g.add(put(box(w, 0.07, d, color), 0, h, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.add(put(box(0.09, h, 0.09, C.woodDeep), sx * (w / 2 - 0.1), h / 2, sz * (d / 2 - 0.09)));
  }
  g.add(put(box(w - 0.2, 0.04, d - 0.2, C.woodDeep), 0, 0.28, 0));
  g.add(put(box(w, 0.9, 0.03, C.woodGrey), 0, h + 0.5, -d / 2));
  for (let i = 0; i < 6; i++) g.add(put(cyl(0.006, 0.006, 0.05, 4, C.gunmetal, 'metal'), -w / 2 + 0.2 + i * (w - 0.4) / 5, h + 0.5, -d / 2 + 0.03));
  g.userData.topY = h + 0.035;
  return g;
}

/** Vending machine — a bulbous atompunk cooler with a cracked front. */
export function vendingMachine({ color = C.vinylRed, w = 0.8, h = 1.85, d = 0.66 } = {}) {
  const g = grp();
  g.add(put(box(w, h, d, color, 'gloss'), 0, h / 2, 0));
  g.add(put(cyl(w / 2, w / 2, d, 12, color, 'gloss'), 0, h, 0));
  rot(g.children[1], Math.PI / 2, 0, 0);
  g.add(put(box(w - 0.1, h * 0.42, 0.03, C.glassGrime, 'gloss'), 0, h * 0.66, d / 2 + 0.01));
  g.add(put(box(w - 0.16, 0.22, 0.05, C.chromeBase, 'metal'), 0, h * 0.36, d / 2 + 0.01));
  g.add(put(box(w - 0.2, 0.28, 0.06, C.charcoal), 0, h * 0.2, d / 2 + 0.01));
  for (const sx of [-1, 1]) g.add(put(box(0.05, h, 0.05, C.chromeBase, 'metal'), sx * (w / 2 - 0.01), h / 2, d / 2 - 0.01));
  g.userData.frontY = h * 0.66;
  return g;
}

/** Hand-lettered grave marker: two boards, nailed, hammered into a mound. */
export function graveMarker({ h = 0.85, color = C.woodGrey } = {}) {
  const g = grp();
  g.add(put(box(0.12, h, 0.035, color), 0, h / 2, 0));
  const cross = box(0.5, 0.11, 0.035, color);
  rot(cross, 0, 0, 0.03);
  put(cross, 0, h * 0.76, 0.005);
  g.add(cross);
  g.userData.plaqueY = h * 0.76;
  return g;
}

export function graveMound({ len = 1.9, w = 0.8, h = 0.16, color = C.dirtBrown, open = false, depth = 0.7 } = {}) {
  const g = grp();
  if (open) {
    g.add(put(box(w, depth, len, C.soot), 0, -depth / 2, 0));
    for (const sx of [-1, 1]) g.add(put(box(0.12, depth, len + 0.2, C.dustDark), sx * (w / 2 + 0.06), -depth / 2 + 0.02, 0));
    // spoil heap alongside
    const rng = new Rng('spoil');
    for (let i = 0; i < 16; i++) {
      const s = rng.range(0.1, 0.26);
      const m = box(s, s * 0.6, s, i % 3 ? color : C.dustDark);
      put(m, w / 2 + 0.4 + rng.jit(0.3), s * 0.3 + rng.range(0, 0.18), rng.jit(len / 2));
      rot(m, rng.jit(0.5), rng.jit(1), rng.jit(0.5));
      g.add(m);
    }
  } else {
    const dome = sph(1, color, 'matte', 12, 6);
    scl(dome, w / 2, h, len / 2);
    put(dome, 0, 0.01, 0);
    g.add(dome);
    // stones outlining the plot — someone took the time
    const rng = new Rng('stones');
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const s = rng.range(0.06, 0.11);
      g.add(put(sph(s, C.concreteGrey, 'matte', 5, 4), Math.cos(a) * (w / 2 + 0.1), s * 0.4, Math.sin(a) * (len / 2 + 0.1)));
    }
  }
  return g;
}

import * as THREE from 'three';
import {
  C, part, own, box, cyl, sph, cone, tor, plane, put, rot, scl, grp, Rng,
  troughGeo, troughCapGeo,
} from '../StoryKit.js';

/**
 * The small stuff. This is where the writing actually happens — a packed
 * suitcase, a pair of shoes lined up under a bed, a cigarette packet with two
 * left in it. Origin is on the floor, front is +Z, everything is in metres and
 * to scale, because a teddy bear that is 20% too big reads as a prop and a
 * teddy bear that is the right size reads as a child's.
 */

// --------------------------------------------------------------- drink & food

/** ATOM-COLA bottle: pinched waist, ribbed shoulder, a fin of a cap. */
export function bottle({ color = C.glassTeal, h = 0.26, cap = C.vinylRed, empty = true } = {}) {
  const g = grp();
  g.add(put(cyl(0.032, 0.036, h * 0.52, 9, color, 'gloss'), 0, h * 0.26, 0));
  g.add(put(cyl(0.026, 0.032, h * 0.16, 9, color, 'gloss'), 0, h * 0.6, 0));
  g.add(put(cyl(0.014, 0.026, h * 0.18, 9, color, 'gloss'), 0, h * 0.77, 0));
  g.add(put(cyl(0.016, 0.015, h * 0.1, 9, color, 'gloss'), 0, h * 0.91, 0));
  g.add(put(cyl(0.019, 0.019, h * 0.05, 9, cap, 'metal'), 0, h * 0.97, 0));
  if (!empty) g.add(put(cyl(0.03, 0.034, h * 0.4, 9, C.bakeliteBrown, 'gloss'), 0, h * 0.2, 0));
  g.add(put(box(0.05, h * 0.16, 0.001, C.applianceCream), 0, h * 0.3, 0.037));
  return g;
}

/** Squat spirits bottle — the one you take into a bathroom. */
export function liquorBottle({ color = C.woodDeep, h = 0.3 } = {}) {
  const g = grp();
  g.add(put(cyl(0.045, 0.048, h * 0.6, 9, color, 'gloss'), 0, h * 0.3, 0));
  g.add(put(cyl(0.02, 0.045, h * 0.16, 9, color, 'gloss'), 0, h * 0.68, 0));
  g.add(put(cyl(0.019, 0.019, h * 0.24, 9, color, 'gloss'), 0, h * 0.88, 0));
  g.add(put(cyl(0.022, 0.022, 0.02, 9, C.leatherDark), 0, h, 0));
  g.add(put(box(0.07, h * 0.26, 0.002, C.paperCream), 0, h * 0.3, 0.049));
  return g;
}

export function tumbler({ color = C.glassGrime, h = 0.1 } = {}) {
  const g = grp();
  const shell = own(part(new THREE.CylinderGeometry(0.035, 0.028, h, 10, 1, true), color, 'shell'));
  put(shell, 0, h / 2, 0);
  g.add(shell);
  g.add(put(cyl(0.028, 0.028, 0.012, 10, color, 'gloss'), 0, 0.006, 0));
  return g;
}

export function tinCan({ h = 0.11, r = 0.038, color = C.steelBright, open = false } = {}) {
  const g = grp();
  g.add(put(cyl(r, r, h, 10, color, 'metal'), 0, h / 2, 0));
  g.add(put(cyl(r * 1.05, r * 1.05, 0.008, 10, C.gunmetal, 'metal'), 0, h - 0.004, 0));
  g.add(put(cyl(r * 1.05, r * 1.05, 0.008, 10, C.gunmetal, 'metal'), 0, 0.004, 0));
  g.add(put(cyl(r * 1.01, r * 1.01, h * 0.62, 10, C.dinerYellow, 'gloss'), 0, h / 2, 0));
  if (open) {
    const lid = cyl(r * 0.92, r * 0.92, 0.004, 10, color, 'metal');
    rot(lid, 0.9, 0, 0.3);
    put(lid, r * 0.6, h + 0.02, 0);
    g.add(lid);
  }
  return g;
}

/** Waxed ration carton, olive drab, stencil block on the lid. */
export function rationBox({ w = 0.3, h = 0.16, d = 0.22, color = C.canvasOlive, open = false } = {}) {
  const g = grp();
  g.add(put(box(w, h, d, color), 0, h / 2, 0));
  g.add(put(box(w * 0.6, 0.004, d * 0.5, C.oliveDeep), 0, h + 0.002, 0));
  if (open) {
    for (const sz of [-1, 1]) {
      const flap = box(w, 0.008, d / 2, color);
      rot(flap, sz * -1.1, 0, 0);
      put(flap, 0, h + d / 4 * 0.5, sz * (d / 2 + 0.05));
      g.add(flap);
    }
  }
  return g;
}

/** Wooden crate of empties. */
export function bottleCrate({ color = C.woodBrown, bottles = 6 } = {}) {
  const g = grp();
  const w = 0.4, d = 0.28, h = 0.16;
  for (const sx of [-1, 1]) g.add(put(box(0.02, h, d, color), sx * (w / 2), h / 2, 0));
  for (const sz of [-1, 1]) g.add(put(box(w, h, 0.02, color), 0, h / 2, sz * (d / 2)));
  g.add(put(box(w, 0.02, d, C.woodDeep), 0, 0.01, 0));
  const rng = new Rng('crate');
  for (let i = 0; i < bottles; i++) {
    const b = bottle({ h: 0.22, color: rng.chance(0.5) ? C.glassTeal : C.woodDeep });
    put(b, -w / 2 + 0.08 + (i % 3) * 0.12, 0.02, -d / 4 + Math.floor(i / 3) * 0.13);
    g.add(b);
  }
  return g;
}

// ------------------------------------------------------------------ personal

/** Hard-sided suitcase. The single most eloquent object in the wasteland. */
export function suitcase({
  w = 0.62, h = 0.2, d = 0.44, color = C.leatherTan, open = false, upright = false,
} = {}) {
  const g = grp();
  const body = grp();
  body.add(put(box(w, h, d, color), 0, h / 2, 0));
  body.add(put(box(w + 0.012, 0.018, d + 0.012, C.leatherDark), 0, h * 0.5, 0));
  for (const sz of [-1, 1]) body.add(put(box(w * 0.9, h * 0.9, 0.012, C.leatherDark), 0, h / 2, sz * (d / 2)));
  for (const sx of [-1, 1]) {
    body.add(put(box(0.03, h + 0.01, d * 0.86, C.bakeliteBrown, 'gloss'), sx * w * 0.3, h / 2, 0));
    body.add(put(box(0.05, 0.03, 0.03, C.brassDull, 'metal'), sx * w * 0.3, h * 0.55, d / 2 + 0.005));
  }
  const handle = tor(0.055, 0.012, C.bakeliteBrown, 'gloss', 4, 10, Math.PI);
  rot(handle, 0, 0, Math.PI);
  put(handle, 0, h, d / 2 + 0.002);
  rot(handle, Math.PI / 2, 0, Math.PI);
  body.add(handle);
  // corner protectors — the detail that dates it to 1954
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    body.add(put(box(0.05, h + 0.012, 0.05, C.brassDull, 'metal'), sx * (w / 2 - 0.02), h / 2, sz * (d / 2 - 0.02)));
  }
  if (open) {
    const lid = box(w, 0.05, d, color);
    rot(lid, -1.9, 0, 0);
    put(lid, 0, h + 0.16, -d / 2 - 0.06);
    body.add(lid);
    const rng = new Rng('packed');
    for (let i = 0; i < 5; i++) {
      const f = box(w * 0.8, 0.03, d * 0.7, rng.pick([C.applianceCream, C.dieselBlue, C.canvasFaded, C.appliancePink]));
      rot(f, rng.jit(0.05), rng.jit(0.1), 0);
      put(f, rng.jit(0.02), h * 0.4 + i * 0.028, rng.jit(0.02));
      body.add(f);
    }
  }
  if (upright) { rot(body, 0, 0, Math.PI / 2); put(body, 0, w / 2, 0); }
  g.add(body);
  return g;
}

export function briefcase({ color = C.leatherDark } = {}) {
  return suitcase({ w: 0.44, h: 0.12, d: 0.34, color });
}

/** Teddy bear. Worth nothing. Worth everything. */
export function teddy({ color = C.leatherTan, h = 0.28, sitting = true } = {}) {
  const g = grp();
  const s = h / 0.28;
  const body = grp();
  const torso = sph(0.075 * s, color, 'matte', 8, 6);
  scl(torso, 1, 1.15, 0.9);
  put(torso, 0, 0.085 * s, 0);
  body.add(torso);
  const head = sph(0.058 * s, color, 'matte', 9, 7);
  put(head, 0, 0.185 * s, 0.008 * s);
  body.add(head);
  for (const sx of [-1, 1]) {
    body.add(put(sph(0.024 * s, color, 'matte', 6, 5), sx * 0.042 * s, 0.222 * s, 0));
    const arm = sph(0.028 * s, color, 'matte', 6, 5);
    scl(arm, 1, 1.5, 1);
    rot(arm, 0, 0, sx * 0.7);
    put(arm, sx * 0.082 * s, 0.1 * s, 0.01 * s);
    body.add(arm);
    const leg = sph(0.032 * s, C.leatherDark, 'matte', 6, 5);
    scl(leg, 1, 1, 1.7);
    put(leg, sx * 0.04 * s, 0.032 * s, sitting ? 0.06 * s : 0);
    body.add(leg);
    body.add(put(sph(0.009 * s, C.soot, 'matte', 5, 4), sx * 0.02 * s, 0.196 * s, 0.05 * s));
  }
  body.add(put(sph(0.014 * s, C.bakeliteBrown, 'gloss', 6, 5), 0, 0.178 * s, 0.055 * s));
  body.add(put(box(0.06 * s, 0.022 * s, 0.03 * s, C.vinylRed), 0, 0.152 * s, 0.04 * s));
  g.add(body);
  return g;
}

/** Porcelain doll — stiffer, colder, better for a pram or a riverbed. */
export function doll({ h = 0.3, dress = C.appliancePink } = {}) {
  const g = grp();
  const s = h / 0.3;
  g.add(put(cone(0.062 * s, 0.15 * s, 9, dress), 0, 0.075 * s, 0));
  g.add(put(cyl(0.03 * s, 0.034 * s, 0.09 * s, 8, dress), 0, 0.19 * s, 0));
  g.add(put(sph(0.045 * s, C.boneWhite, 'gloss', 9, 7), 0, 0.26 * s, 0));
  g.add(put(sph(0.05 * s, C.dustOchre, 'matte', 8, 6), 0, 0.275 * s, -0.008 * s));
  for (const sx of [-1, 1]) {
    g.add(put(sph(0.008 * s, C.dieselBlue, 'gloss', 5, 4), sx * 0.016 * s, 0.266 * s, 0.038 * s));
    const arm = cyl(0.012 * s, 0.01 * s, 0.09 * s, 5, C.boneWhite, 'gloss');
    rot(arm, 0, 0, sx * 1.1);
    put(arm, sx * 0.05 * s, 0.185 * s, 0);
    g.add(arm);
    g.add(put(cyl(0.014 * s, 0.012 * s, 0.07 * s, 5, C.boneWhite, 'gloss'), sx * 0.022 * s, 0.03 * s, 0));
  }
  return g;
}

/** A pair of shoes, placed side by side the way people do. */
export function shoes({ color = C.leatherDark, apart = 0.13, child = false } = {}) {
  const g = grp();
  const s = child ? 0.6 : 1;
  for (const sx of [-1, 1]) {
    const sh = grp();
    sh.add(put(box(0.085 * s, 0.055 * s, 0.24 * s, color), 0, 0.028 * s, 0));
    sh.add(put(box(0.09 * s, 0.02 * s, 0.25 * s, C.rubberBlack), 0, 0.008 * s, 0));
    sh.add(put(box(0.082 * s, 0.05 * s, 0.09 * s, color), 0, 0.062 * s, -0.07 * s));
    put(sh, sx * apart / 2, 0, 0);
    rot(sh, 0, sx * 0.08, 0);
    g.add(sh);
  }
  return g;
}

export function fedoraProp({ color = C.leatherDark } = {}) {
  const g = grp();
  g.add(put(cyl(0.165, 0.172, 0.014, 12, color), 0, 0.007, 0));
  g.add(put(cyl(0.093, 0.104, 0.1, 10, color), 0, 0.06, 0));
  g.add(put(cyl(0.096, 0.107, 0.022, 10, C.woodDeep), 0, 0.03, 0));
  return g;
}

export function gasMaskProp({ color = C.rubberBlack } = {}) {
  const g = grp();
  const face = sph(0.1, color, 'matte', 9, 6);
  scl(face, 0.95, 0.8, 0.9);
  put(face, 0, 0.08, 0);
  g.add(face);
  for (const sx of [-1, 1]) g.add(put(cyl(0.03, 0.03, 0.02, 9, C.glassGrime, 'gloss'), sx * 0.04, 0.09, 0.075));
  g.add(put(cyl(0.042, 0.042, 0.08, 9, C.oliveDrab, 'metal'), 0, 0.045, 0.09));
  rot(g.children[g.children.length - 1], 1.2, 0, 0);
  const strap = tor(0.09, 0.008, C.canvasOlive, 'matte', 4, 10, Math.PI);
  rot(strap, 0, Math.PI / 2, 0);
  put(strap, 0, 0.09, -0.04);
  g.add(strap);
  return g;
}

// ----------------------------------------------------------------- household

/** Valve radio: wood veneer, cloth grille, two bakelite dials. */
export function radioSet({ w = 0.44, h = 0.3, d = 0.22, color = C.woodBrown } = {}) {
  const g = grp();
  g.add(put(box(w, h * 0.8, d, color), 0, h * 0.4, 0));
  g.add(put(cyl(w / 2, w / 2, d, 12, color), 0, h * 0.8, 0));
  rot(g.children[1], Math.PI / 2, 0, 0);
  g.add(put(box(w * 0.62, h * 0.5, 0.02, C.canvasFaded), 0, h * 0.62, d / 2 + 0.005));
  for (let i = 0; i < 5; i++) g.add(put(box(w * 0.6, 0.012, 0.025, C.woodDeep), 0, h * 0.44 + i * 0.05, d / 2 + 0.008));
  g.add(put(box(w * 0.52, 0.07, 0.02, C.applianceButter, 'gloss'), 0, h * 0.26, d / 2 + 0.006));
  g.add(put(box(0.008, 0.06, 0.012, C.vinylRed), w * 0.1, h * 0.26, d / 2 + 0.014));
  for (const sx of [-1, 1]) g.add(put(cyl(0.03, 0.032, 0.03, 10, C.bakeliteBrown, 'gloss'), sx * w * 0.36, h * 0.26, d / 2 + 0.01));
  for (const t of g.children) if (t.geometry?.type === 'CylinderGeometry' && Math.abs(t.position.x) > 0.1) rot(t, Math.PI / 2, 0, 0);
  return g;
}

/** Rotary telephone, off the hook. */
export function telephone({ color = C.bakeliteBrown, offHook = false } = {}) {
  const g = grp();
  g.add(put(box(0.16, 0.09, 0.19, color, 'gloss'), 0, 0.045, 0));
  g.add(put(cyl(0.055, 0.055, 0.016, 12, C.chromeBase, 'metal'), 0, 0.092, 0.055));
  rot(g.children[1], Math.PI / 2, 0, 0);
  const handset = grp();
  handset.add(put(cyl(0.018, 0.018, 0.14, 8, color, 'gloss'), 0, 0, 0));
  rot(handset.children[0], Math.PI / 2, 0, 0);
  for (const sz of [-1, 1]) handset.add(put(cyl(0.033, 0.028, 0.03, 9, color, 'gloss'), 0, -0.008, sz * 0.08));
  if (offHook) { put(handset, 0.2, 0.02, 0.06); rot(handset, 0, 0.6, 0.1); }
  else put(handset, 0, 0.115, -0.02);
  g.add(handset);
  const cord = tor(0.05, 0.008, color, 'gloss', 4, 10);
  rot(cord, 0.4, 0, 0);
  put(cord, 0.09, 0.02, -0.08);
  g.add(cord);
  return g;
}

/** Manual typewriter with a sheet still in the platen. */
export function typewriter({ color = C.charcoal, page = true } = {}) {
  const g = grp();
  g.add(put(box(0.34, 0.09, 0.3, color, 'gloss'), 0, 0.045, 0));
  g.add(put(box(0.3, 0.06, 0.1, C.gunmetal, 'metal'), 0, 0.12, -0.08));
  g.add(put(cyl(0.028, 0.028, 0.3, 10, C.rubberBlack), 0, 0.16, -0.08));
  rot(g.children[2], 0, 0, Math.PI / 2);
  for (const sx of [-1, 1]) g.add(put(cyl(0.026, 0.026, 0.016, 8, C.bakeliteBrown, 'gloss'), sx * 0.16, 0.16, -0.08));
  for (const t of [g.children[3], g.children[4]]) if (t) rot(t, 0, 0, Math.PI / 2);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 10; i++) {
    g.add(put(cyl(0.008, 0.008, 0.012, 6, C.boneWhite, 'gloss'), -0.135 + i * 0.03 + r * 0.008, 0.096 + r * 0.012, 0.06 - r * 0.032));
  }
  if (page) {
    const sheet = box(0.21, 0.28, 0.002, C.paperCream);
    rot(sheet, -0.28, 0, 0.02);
    put(sheet, 0, 0.28, -0.12);
    g.add(sheet);
  }
  return g;
}

export function pictureFrame({ w = 0.16, h = 0.21, color = C.woodDeep, photo = C.paperYellow, fallen = false } = {}) {
  const g = grp();
  const f = grp();
  f.add(put(box(w, h, 0.016, color), 0, 0, 0));
  f.add(put(box(w - 0.03, h - 0.03, 0.004, photo), 0, 0, 0.01));
  f.add(put(box(w - 0.05, h - 0.09, 0.002, C.boneShadow), 0, 0.01, 0.013));
  if (fallen) { rot(f, -Math.PI / 2, 0.3, 0); put(f, 0, 0.009, 0); }
  else { rot(f, -0.18, 0, 0); put(f, 0, h / 2, 0); f.add(put(box(0.02, h * 0.6, 0.01, color), 0, -h * 0.2, -0.03)); }
  g.add(f);
  return g;
}

export function boardGame({ color = C.dinerYellow, open = true } = {}) {
  const g = grp();
  g.add(put(box(0.4, 0.035, 0.4, color, 'gloss'), 0, 0.018, 0));
  if (open) {
    const board = box(0.38, 0.008, 0.38, C.paperCream);
    rot(board, 0, 0.3, 0);
    put(board, 0.28, 0.004, 0.12);
    g.add(board);
    const rng = new Rng('game');
    for (let i = 0; i < 8; i++) {
      g.add(put(cyl(0.011, 0.011, 0.012, 8, rng.pick([C.vinylRed, C.dieselBlue, C.applianceButter, C.applianceMint]), 'gloss'),
        0.28 + rng.jit(0.14), 0.014, 0.12 + rng.jit(0.14)));
    }
    for (let i = 0; i < 2; i++) g.add(put(box(0.018, 0.018, 0.018, C.boneWhite, 'gloss'), 0.2 + i * 0.05, 0.017, -0.06));
  }
  return g;
}

export function lunchbox({ color = C.vinylRed, open = false } = {}) {
  const g = grp();
  g.add(put(box(0.22, 0.13, 0.11, color, 'gloss'), 0, 0.065, 0));
  g.add(put(cyl(0.055, 0.055, 0.22, 10, color, 'gloss'), 0, 0.13, 0));
  rot(g.children[1], 0, 0, Math.PI / 2);
  g.add(put(box(0.17, 0.09, 0.002, C.applianceCream), 0, 0.07, 0.056));
  const handle = tor(0.035, 0.006, C.chromeBase, 'metal', 4, 9, Math.PI);
  rot(handle, Math.PI / 2, 0, Math.PI);
  put(handle, 0, 0.185, 0);
  g.add(handle);
  g.add(put(box(0.03, 0.02, 0.012, C.chromeBase, 'metal'), 0, 0.06, 0.058));
  return g;
}

export function cigarettePack({ color = C.applianceCream, open = true } = {}) {
  const g = grp();
  g.add(put(box(0.056, 0.086, 0.023, color, 'gloss'), 0, 0.043, 0));
  g.add(put(box(0.05, 0.03, 0.025, C.vinylRed, 'gloss'), 0, 0.026, 0));
  if (open) {
    for (let i = 0; i < 3; i++) {
      g.add(put(cyl(0.0035, 0.0035, 0.03, 6, C.boneWhite), -0.014 + i * 0.012, 0.098, 0.002));
    }
  }
  return g;
}

export function matchbook({ color = C.applianceButter } = {}) {
  return put(box(0.045, 0.008, 0.05, color, 'gloss'), 0, 0.004, 0);
}

export function bookProp({ w = 0.14, h = 0.03, d = 0.2, color = C.vinylRedDeep, open = false } = {}) {
  const g = grp();
  if (open) {
    for (const sx of [-1, 1]) {
      const pg = box(w, 0.012, d, C.paperCream);
      rot(pg, 0, 0, sx * 0.04);
      put(pg, sx * w / 2, 0.012, 0);
      g.add(pg);
    }
    g.add(put(box(0.02, 0.014, d, color, 'gloss'), 0, 0.007, 0));
  } else {
    g.add(put(box(w, h, d, color, 'gloss'), 0, h / 2, 0));
    g.add(put(box(w - 0.012, h * 0.8, d - 0.01, C.paperCream), 0.006, h / 2, 0));
  }
  return g;
}

/** Loose sheets of paper on a surface — mark `dynamic` to have them lift. */
export function papers({ count = 6, spread = 0.4, seed = 1, color = C.paperCream, flutter = false } = {}) {
  const g = grp();
  const rng = new Rng(seed);
  for (let i = 0; i < count; i++) {
    const s = box(0.21, 0.0018, 0.28, rng.chance(0.25) ? C.paperYellow : color);
    put(s, rng.jit(spread), 0.002 + i * 0.0022, rng.jit(spread));
    rot(s, 0, rng.range(0, Math.PI), 0);
    g.add(s);
  }
  if (flutter) {
    g.userData.dynamic = true;
    g.userData.flutter = { amp: 0.05, speed: 1.6 };
  }
  return g;
}

/** A single note lying face up — the object the Pip-Boy entry hangs on. */
export function noteSheet({ color = C.paperCream, curl = true } = {}) {
  const g = grp();
  g.add(put(box(0.2, 0.0022, 0.27, color), 0, 0.002, 0));
  if (curl) {
    const c = box(0.2, 0.0022, 0.06, color);
    rot(c, 0.5, 0, 0);
    put(c, 0, 0.012, 0.145);
    g.add(c);
  }
  for (let i = 0; i < 5; i++) g.add(put(box(0.13, 0.0006, 0.006, C.inkFaded), -0.02, 0.0035, -0.08 + i * 0.036));
  return g;
}

// -------------------------------------------------------------------- tools

export function toolbox({ color = C.vinylRed, open = false } = {}) {
  const g = grp();
  g.add(put(box(0.42, 0.16, 0.2, color, 'metal'), 0, 0.08, 0));
  g.add(put(box(0.42, 0.03, 0.2, C.gunmetal, 'metal'), 0, 0.17, 0));
  const handle = tor(0.055, 0.008, C.gunmetal, 'metal', 4, 10, Math.PI);
  rot(handle, Math.PI / 2, 0, Math.PI);
  put(handle, 0, 0.19, 0);
  g.add(handle);
  if (open) {
    const lid = box(0.42, 0.03, 0.2, color, 'metal');
    rot(lid, -1.7, 0, 0);
    put(lid, 0, 0.24, -0.14);
    g.add(lid);
    const tray = box(0.38, 0.05, 0.16, C.gunmetal, 'metal');
    put(tray, 0, 0.19, 0);
    g.add(tray);
    g.add(put(box(0.03, 0.02, 0.15, C.chromeBase, 'metal'), -0.1, 0.22, 0));
    g.add(put(cyl(0.008, 0.008, 0.16, 6, C.chromeBase, 'metal'), 0.05, 0.22, 0.02));
    rot(g.children[g.children.length - 1], Math.PI / 2, 0, 0.3);
  }
  return g;
}

export function firstAidTin({ color = C.applianceCream, open = false } = {}) {
  const g = grp();
  g.add(put(box(0.26, 0.13, 0.11, color, 'metal'), 0, 0.065, 0));
  g.add(put(box(0.07, 0.02, 0.002, C.vinylRed), 0, 0.075, 0.056));
  g.add(put(box(0.02, 0.07, 0.002, C.vinylRed), 0, 0.075, 0.056));
  g.add(put(box(0.06, 0.02, 0.014, C.chromeBase, 'metal'), 0, 0.03, 0.056));
  if (open) {
    const lid = box(0.26, 0.02, 0.11, color, 'metal');
    rot(lid, -1.9, 0, 0);
    put(lid, 0, 0.17, -0.09);
    g.add(lid);
    g.add(put(cyl(0.018, 0.018, 0.05, 8, C.boneWhite, 'gloss'), -0.05, 0.15, 0));
    g.add(put(box(0.05, 0.02, 0.05, C.applianceCream), 0.05, 0.14, 0));
  }
  return g;
}

export function shovel({ color = C.woodBrown, len = 1.2, blade = C.steelBase } = {}) {
  const g = grp();
  g.add(put(cyl(0.02, 0.022, len, 7, color), 0, len / 2, 0));
  g.add(put(box(0.05, 0.13, 0.02, color), 0, len, 0));
  g.add(put(box(0.2, 0.28, 0.014, blade, 'metal'), 0, 0.12, 0));
  g.add(put(cone(0.1, 0.1, 3, blade, 'metal'), 0, -0.03, 0));
  rot(g.children[3], Math.PI, 0, 0);
  return g;
}

export function wateringCan({ color = C.galvanised ?? C.steelBright } = {}) {
  const g = grp();
  g.add(put(cyl(0.11, 0.13, 0.22, 12, color, 'metal'), 0, 0.11, 0));
  g.add(put(cyl(0.115, 0.115, 0.015, 12, C.gunmetal, 'metal'), 0, 0.22, 0));
  const spout = cyl(0.028, 0.04, 0.34, 8, color, 'metal');
  rot(spout, -0.9, 0, 0);
  put(spout, 0, 0.2, 0.16);
  g.add(spout);
  g.add(put(cyl(0.055, 0.03, 0.03, 10, C.gunmetal, 'metal'), 0, 0.32, 0.28));
  const handle = tor(0.06, 0.01, color, 'metal', 4, 10, Math.PI);
  rot(handle, Math.PI / 2, 0, 0);
  put(handle, 0, 0.26, -0.06);
  g.add(handle);
  return g;
}

export function bucketProp({ color = C.steelBase, r = 0.13, h = 0.24 } = {}) {
  const g = grp();
  const shell = own(part(new THREE.CylinderGeometry(r, r * 0.78, h, 12, 1, true), color, 'shell'));
  put(shell, 0, h / 2, 0);
  g.add(shell);
  g.add(put(cyl(r * 0.78, r * 0.78, 0.012, 12, color, 'metal'), 0, 0.006, 0));
  g.add(put(tor(r, 0.008, C.gunmetal, 'metal', 4, 12), 0, h, 0));
  rot(g.children[2], -Math.PI / 2, 0, 0);
  const handle = tor(r * 0.95, 0.006, C.gunmetal, 'metal', 4, 10, Math.PI);
  put(handle, 0, h, 0);
  g.add(handle);
  return g;
}

export function paintCan({ color = C.applianceMint, open = true } = {}) {
  const g = grp();
  g.add(put(cyl(0.09, 0.09, 0.17, 12, C.steelBright, 'metal'), 0, 0.085, 0));
  g.add(put(cyl(0.088, 0.088, 0.02, 12, color, 'gloss'), 0, 0.165, 0));
  g.add(put(box(0.1, 0.07, 0.002, color, 'gloss'), 0, 0.09, 0.091));
  if (open) {
    const lid = cyl(0.092, 0.092, 0.008, 12, color, 'gloss');
    rot(lid, 0.4, 0, 0.2);
    put(lid, 0.15, 0.01, 0.05);
    g.add(lid);
  }
  return g;
}

export function paintBrush({ color = C.woodBrown, bristle = C.applianceMint } = {}) {
  const g = grp();
  g.add(put(box(0.028, 0.014, 0.19, color), 0, 0.008, 0));
  g.add(put(box(0.05, 0.016, 0.05, C.chromeBase, 'metal'), 0, 0.008, -0.11));
  g.add(put(box(0.05, 0.014, 0.08, bristle), 0, 0.007, -0.17));
  return g;
}

export function jerryCan({ color = C.oliveDrab } = {}) {
  const g = grp();
  g.add(put(box(0.17, 0.46, 0.34, color, 'metal'), 0, 0.23, 0));
  for (const sx of [-1, 1]) g.add(put(box(0.02, 0.4, 0.28, C.oliveDeep, 'metal'), sx * 0.086, 0.23, 0));
  g.add(put(box(0.16, 0.05, 0.14, color, 'metal'), 0, 0.47, -0.02));
  g.add(put(cyl(0.03, 0.03, 0.04, 8, C.gunmetal, 'metal'), 0, 0.5, -0.1));
  return g;
}

export function carBattery({ color = C.charcoal } = {}) {
  const g = grp();
  g.add(put(box(0.24, 0.2, 0.17, color, 'gloss'), 0, 0.1, 0));
  g.add(put(box(0.24, 0.02, 0.17, C.gunmetal, 'metal'), 0, 0.2, 0));
  for (const sx of [-1, 1]) g.add(put(cyl(0.016, 0.02, 0.03, 8, sx > 0 ? C.copperBase : C.gunmetal, 'metal'), sx * 0.08, 0.22, 0.05));
  g.add(put(box(0.1, 0.04, 0.002, C.applianceCream), 0, 0.13, 0.086));
  return g;
}

/** Jumper leads snaking away — implies someone wired something to something. */
export function cableRun({ from = [0, 0, 0], to = [1, 0, 1], color = C.vinylRed, sag = 0.06, segs = 8, r = 0.008 } = {}) {
  const g = grp();
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const prev = a.clone();
  for (let i = 1; i <= segs; i++) {
    const t = i / segs;
    const p = a.clone().lerp(b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    const mid = prev.clone().add(p).multiplyScalar(0.5);
    const len = prev.distanceTo(p);
    const seg = cyl(r, r, len + 0.006, 5, color, 'gloss');
    put(seg, mid.x, mid.y, mid.z);
    const dir = p.clone().sub(prev).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    seg.quaternion.copy(q);
    g.add(seg);
    prev.copy(p);
  }
  return g;
}

// ------------------------------------------------------------------ medical

export function medicineBottle({ color = C.glassTeal, h = 0.09, label = C.applianceCream } = {}) {
  const g = grp();
  g.add(put(cyl(0.022, 0.024, h, 9, color, 'gloss'), 0, h / 2, 0));
  g.add(put(cyl(0.016, 0.016, 0.016, 9, C.boneWhite, 'gloss'), 0, h + 0.008, 0));
  g.add(put(box(0.03, h * 0.5, 0.001, label), 0, h / 2, 0.025));
  return g;
}

/** Stimpak-alike: glass barrel, brass collar, a needle you can see. */
export function stimpak({ color = C.glassTeal } = {}) {
  const g = grp();
  g.add(put(cyl(0.016, 0.016, 0.1, 9, color, 'gloss'), 0, 0.05, 0));
  g.add(put(cyl(0.018, 0.018, 0.02, 9, C.brassDull, 'metal'), 0, 0.1, 0));
  g.add(put(cyl(0.003, 0.003, 0.05, 5, C.chromeBase, 'metal'), 0, 0.135, 0));
  g.add(put(cyl(0.02, 0.02, 0.012, 9, C.vinylRed, 'gloss'), 0, 0.005, 0));
  return g;
}

export function pillTin({ color = C.applianceButter } = {}) {
  const g = grp();
  g.add(put(cyl(0.035, 0.035, 0.024, 12, color, 'metal'), 0, 0.012, 0));
  g.add(put(cyl(0.036, 0.036, 0.006, 12, C.vinylRed, 'gloss'), 0, 0.024, 0));
  return g;
}

// ------------------------------------------------------------------ sundries

export function seedTray({ w = 0.42, d = 0.26, color = C.woodGrey, alive = false, seed = 1 } = {}) {
  const g = grp();
  const rng = new Rng(seed);
  for (const sx of [-1, 1]) g.add(put(box(0.014, 0.09, d, color), sx * (w / 2), 0.045, 0));
  for (const sz of [-1, 1]) g.add(put(box(w, 0.09, 0.014, color), 0, 0.045, sz * (d / 2)));
  g.add(put(box(w - 0.02, 0.02, d - 0.02, color), 0, 0.012, 0));
  g.add(put(box(w - 0.03, 0.045, d - 0.03, alive ? C.woodDeep : C.dustDark), 0, 0.045, 0));
  const n = alive ? 4 : 6;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.06 + (i % 3) * (w - 0.12) / 2;
    const z = -d / 4 + Math.floor(i / 3) * (d / 2);
    if (alive) {
      const stem = cyl(0.004, 0.005, 0.09, 4, C.mossGreen);
      put(stem, x, 0.11, z);
      rot(stem, rng.jit(0.2), 0, rng.jit(0.2));
      g.add(stem);
      for (let k = 0; k < 2; k++) {
        const leaf = box(0.035, 0.003, 0.018, C.mossGreen);
        rot(leaf, 0, rng.range(0, 3), 0.3);
        put(leaf, x + rng.jit(0.02), 0.14 + k * 0.015, z + rng.jit(0.02));
        g.add(leaf);
      }
    } else {
      const stem = cyl(0.003, 0.004, 0.05, 4, C.dustDark);
      rot(stem, rng.range(0.6, 1.3), rng.range(0, 3), 0);
      put(stem, x, 0.08, z);
      g.add(stem);
    }
  }
  return g;
}

export function flowerPot({ color = C.clayRed, dead = true } = {}) {
  const g = grp();
  const shell = own(part(new THREE.CylinderGeometry(0.1, 0.075, 0.17, 10, 1, true), color, 'shell'));
  put(shell, 0, 0.085, 0);
  g.add(shell);
  g.add(put(cyl(0.09, 0.09, 0.03, 10, C.dustDark), 0, 0.15, 0));
  g.add(put(tor(0.1, 0.01, color, 'matte', 4, 10), 0, 0.17, 0));
  rot(g.children[2], -Math.PI / 2, 0, 0);
  if (dead) {
    const rng = new Rng('pot');
    for (let i = 0; i < 4; i++) {
      const s = cyl(0.003, 0.004, 0.14, 4, C.dustDark);
      rot(s, rng.range(0.5, 1.2), rng.range(0, 6), 0);
      put(s, rng.jit(0.03), 0.2, rng.jit(0.03));
      g.add(s);
    }
  }
  return g;
}

/** Paper cone of popcorn. Cinema, fairground, the last normal afternoon. */
export function popcornCone({ color = C.applianceCream } = {}) {
  const g = grp();
  const c = cone(0.05, 0.16, 9, color);
  rot(c, Math.PI, 0, 0);
  put(c, 0, 0.08, 0);
  g.add(c);
  const rng = new Rng('corn');
  for (let i = 0; i < 7; i++) {
    g.add(put(sph(0.013, C.applianceButter, 'matte', 5, 4), rng.jit(0.04), 0.16 + rng.range(0, 0.03), rng.jit(0.04)));
  }
  return g;
}

/** A heap of spent brass. Reads instantly as "somebody stood here shooting". */
export function brassPile({ count = 40, r = 0.4, seed = 1 } = {}) {
  const g = grp();
  const rng = new Rng(seed);
  for (let i = 0; i < count; i++) {
    const a = rng.range(0, Math.PI * 2);
    const rr = Math.sqrt(rng.next()) * r;
    const c = cyl(0.0055, 0.0065, 0.026, 5, C.brassDull, 'metal');
    put(c, Math.cos(a) * rr, 0.006, Math.sin(a) * rr);
    rot(c, Math.PI / 2 + rng.jit(0.2), rng.range(0, 3.14), rng.jit(0.3));
    g.add(c);
  }
  return g;
}

/** Microphone on a desk stand — radio, lectern, announcement booth. */
export function microphone({ color = C.chromeBase } = {}) {
  const g = grp();
  g.add(put(cyl(0.06, 0.07, 0.02, 12, C.gunmetal, 'metal'), 0, 0.01, 0));
  g.add(put(cyl(0.012, 0.012, 0.16, 8, color, 'metal'), 0, 0.09, 0));
  const head = grp();
  put(head, 0, 0.21, 0);
  rot(head, 0.25, 0, 0);
  const shell = sph(0.05, color, 'metal', 10, 7);
  scl(shell, 1, 1.25, 0.6);
  head.add(shell);
  head.add(put(box(0.07, 0.11, 0.012, C.gunmetal, 'metal'), 0, 0, 0.03));
  for (let i = 0; i < 4; i++) head.add(put(box(0.06, 0.006, 0.014, C.charcoal), 0, -0.03 + i * 0.02, 0.036));
  g.add(head);
  return g;
}

/** Reel-to-reel / projector head — one spinning island if `live`. */
export function projector({ color = C.gunmetal, live = false } = {}) {
  const g = grp();
  g.add(put(box(0.44, 0.3, 0.62, color, 'metal'), 0, 0.15, 0));
  g.add(put(cyl(0.09, 0.11, 0.24, 12, C.charcoal, 'metal'), 0, 0.32, 0.16));
  rot(g.children[1], Math.PI / 2, 0, 0);
  g.add(put(cyl(0.06, 0.075, 0.12, 10, C.chromeBase, 'metal'), 0, 0.32, 0.42));
  rot(g.children[2], Math.PI / 2, 0, 0);
  for (const sz of [-1, 1]) {
    const reelHub = grp();
    put(reelHub, 0, 0.58, sz * 0.14);
    if (live) {
      reelHub.userData.dynamic = true;
      reelHub.userData.spin = { axis: 'z', speed: sz * 0.4 };
    }
    const disc = cyl(0.19, 0.19, 0.012, 16, C.steelBase, 'metal');
    rot(disc, Math.PI / 2, 0, 0);
    reelHub.add(disc);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const cut = cyl(0.055, 0.055, 0.016, 8, C.charcoal, 'metal');
      rot(cut, Math.PI / 2, 0, 0);
      put(cut, Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0);
      reelHub.add(cut);
    }
    reelHub.add(put(cyl(0.03, 0.03, 0.03, 8, C.gunmetal, 'metal'), 0, 0, 0));
    rot(reelHub.children[reelHub.children.length - 1], Math.PI / 2, 0, 0);
    g.add(reelHub);
    g.add(put(cyl(0.02, 0.02, 0.26, 8, C.gunmetal, 'metal'), 0, 0.45, sz * 0.14));
  }
  return g;
}

/** Steel drum stove / cook fire — raider domesticity. */
export function cookFire({ r = 0.4, seed = 1, ash = true } = {}) {
  const g = grp();
  const rng = new Rng(seed);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.add(put(sph(rng.range(0.05, 0.09), C.concreteGrey, 'matte', 5, 4), Math.cos(a) * r, 0.03, Math.sin(a) * r));
  }
  if (ash) {
    const bed = cyl(r * 0.85, r * 0.9, 0.05, 12, C.ashGrey);
    put(bed, 0, 0.025, 0);
    g.add(bed);
    for (let i = 0; i < 6; i++) {
      const log = cyl(0.026, 0.03, rng.range(0.25, 0.45), 5, C.soot);
      rot(log, Math.PI / 2 + rng.jit(0.3), rng.range(0, 3.14), rng.jit(0.3));
      put(log, rng.jit(0.14), 0.06, rng.jit(0.14));
      g.add(log);
    }
  }
  return g;
}

/** Tin toy rocket. Litho-printed, chrome fins, worth remembering. */
export function toyRocket({ h = 0.22, color = C.vinylRed } = {}) {
  const g = grp();
  g.add(put(cyl(0.032, 0.038, h * 0.6, 10, color, 'gloss'), 0, h * 0.32, 0));
  g.add(put(cone(0.032, h * 0.3, 10, C.applianceCream, 'gloss'), 0, h * 0.77, 0));
  g.add(put(cyl(0.04, 0.03, h * 0.12, 10, C.chromeBase, 'metal'), 0, h * 0.06, 0));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const fin = box(0.008, h * 0.2, 0.06, C.chromeBase, 'metal');
    put(fin, Math.cos(a) * 0.036, h * 0.12, Math.sin(a) * 0.036);
    rot(fin, 0, -a, 0);
    g.add(fin);
  }
  g.add(put(box(0.03, 0.02, 0.001, C.applianceButter), 0, h * 0.4, 0.039));
  return g;
}

/** Stanchion and rope — a queue that still knows where it is meant to stand. */
export function stanchion({ h = 0.95, color = C.chromeBase } = {}) {
  const g = grp();
  g.add(put(cyl(0.11, 0.13, 0.03, 12, C.gunmetal, 'metal'), 0, 0.015, 0));
  g.add(put(cyl(0.022, 0.028, h, 8, color, 'metal'), 0, h / 2, 0));
  g.add(put(sph(0.04, color, 'metal', 8, 6), 0, h + 0.02, 0));
  g.userData.ropeY = h - 0.06;
  return g;
}

export function rope({ from = [0, 0.9, 0], to = [1.4, 0.9, 0], color = C.vinylRedDeep, sag = 0.14, segs = 6 } = {}) {
  return cableRun({ from, to, color, sag, segs, r: 0.016 });
}

/** Mop-and-bucket style flag pole with a limp rag on it. */
export function ragPole({ h = 1.6, color = C.woodBrown, rag = C.canvasFaded } = {}) {
  const g = grp();
  g.add(put(cyl(0.02, 0.024, h, 6, color), 0, h / 2, 0));
  const cloth = box(0.02, 0.34, 0.26, rag);
  rot(cloth, 0, 0, 0.12);
  put(cloth, 0.02, h - 0.22, 0.12);
  g.add(cloth);
  return g;
}

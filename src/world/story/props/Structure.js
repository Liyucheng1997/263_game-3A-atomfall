import * as THREE from 'three';
import { C, sbox, box, cyl, sph, cone, plane, put, rot, scl, grp, Rng } from '../StoryKit.js';

/**
 * Architecture for vignettes.
 *
 * Every scene carries its own small ruin: a floor slab, two or three broken
 * walls, a doorway. That is deliberate. It makes each vignette independent of
 * whatever WORLD has built on that spot, it guarantees the props never float or
 * sink on sloped terrain, and — most importantly — **it frames the shot**. The
 * doorway *is* the composition: it tells the player where to stand.
 *
 * Walls are built from vertical slats of jittered height rather than a single
 * box, so the ruin has a silhouette instead of a straight top edge.
 */

const COL_W = 0.42;

/** Slab floor with a skirt so terrain can never poke through. Top at y = 0. */
export function floorSlab(p, w, d, {
  color = C.concreteGrey, thickness = 0.16, skirt = 1.1, tile = 0.55,
} = {}) {
  const g = grp();
  g.add(put(sbox(w, thickness, d, color, tile), 0, -thickness / 2, 0));
  if (skirt > 0) {
    const sc = C.concreteDark;
    g.add(put(sbox(w, skirt, 0.18, sc, tile), 0, -thickness - skirt / 2 + 0.02, d / 2 - 0.09));
    g.add(put(sbox(w, skirt, 0.18, sc, tile), 0, -thickness - skirt / 2 + 0.02, -d / 2 + 0.09));
    g.add(put(sbox(0.18, skirt, d, sc, tile), w / 2 - 0.09, -thickness - skirt / 2 + 0.02, 0));
    g.add(put(sbox(0.18, skirt, d, sc, tile), -w / 2 + 0.09, -thickness - skirt / 2 + 0.02, 0));
  }
  p.add(g);
  return g;
}

/**
 * A wall run along local X, centred on the origin, base at y = 0.
 * `openings`: [{ x, w, y0, y1 }] in wall-local coordinates.
 */
export function wallRun(p, len, h, thick, {
  color = C.concreteGrey, seed = 1, ruin = 0.35, gaps = 0, tile = 0.6,
  openings = [], lintel = true, solid = true, matrix = null,
} = {}) {
  const rng = new Rng(seed);
  const g = grp();
  const n = Math.max(1, Math.round(len / COL_W));
  const cw = len / n;

  for (let i = 0; i < n; i++) {
    const cx = -len / 2 + cw * (i + 0.5);
    if (ruin > 0.55 && rng.chance(gaps)) continue;

    const wobble = 0.5 + 0.5 * Math.sin(i * 1.7 + seed);
    let top = h * (1 - ruin * (0.05 + 0.55 * wobble * rng.range(0.4, 1)));
    if (rng.chance(0.18)) top = h * (1 - ruin * 0.02);
    top = Math.max(0.25, top);

    // solid spans for this column, minus any opening it falls inside
    let spans = [[0, top]];
    for (const o of openings) {
      const ox0 = o.x - o.w / 2, ox1 = o.x + o.w / 2;
      if (cx + cw / 2 <= ox0 || cx - cw / 2 >= ox1) continue;
      const next = [];
      for (const [a, b] of spans) {
        const y0 = o.y0 ?? 0, y1 = o.y1 ?? h;
        if (y1 <= a || y0 >= b) { next.push([a, b]); continue; }
        if (y0 > a) next.push([a, y0]);
        if (y1 < b) next.push([y1, b]);
      }
      spans = next;
    }

    for (const [a, b] of spans) {
      if (b - a < 0.06) continue;
      const m = sbox(cw * 1.02, b - a, thick, color, tile);
      put(m, cx, (a + b) / 2, rng.jit(0.012));
      rot(m, 0, rng.jit(0.02), 0);
      g.add(m);
    }
  }

  if (lintel) {
    for (const o of openings) {
      const y1 = o.y1 ?? h;
      if (y1 >= h - 0.05) continue;
      g.add(put(sbox(o.w + 0.3, 0.16, thick * 1.15, C.woodBrown, tile), o.x, y1 + 0.08, 0));
    }
  }

  if (matrix) g.applyMatrix4(matrix);
  p.add(g);

  if (solid && p.solid) {
    // one collision box per run — the player only needs to not walk through it
    const v = new THREE.Vector3(0, 0, 0);
    const c = matrix ? v.applyMatrix4(matrix) : v;
    const dir = new THREE.Vector3(1, 0, 0);
    if (matrix) dir.transformDirection(matrix);
    const hw = len / 2;
    p.solid(
      c.x - Math.abs(dir.x) * hw - Math.abs(dir.z) * thick * 0.5,
      0,
      c.z - Math.abs(dir.z) * hw - Math.abs(dir.x) * thick * 0.5,
      c.x + Math.abs(dir.x) * hw + Math.abs(dir.z) * thick * 0.5,
      h,
      c.z + Math.abs(dir.z) * hw + Math.abs(dir.x) * thick * 0.5
    );
  }
  return g;
}

/**
 * A ruined room: floor plus walls on the named sides.
 * Sides are compass letters in world-local space: N = -Z, S = +Z, E = +X, W = -X.
 * The *missing* side is where the player looks in from.
 */
export function roomShell(p, {
  w = 5, d = 5, h = 2.7, thick = 0.22, sides = 'NEW',
  color = C.concreteGrey, wallColor = null, floorColor = null,
  ruin = 0.3, seed = 1, openings = {}, skirt = 1.1, tile = 0.6,
} = {}) {
  const wc = wallColor ?? color;
  floorSlab(p, w + thick, d + thick, { color: floorColor ?? C.concreteDark, skirt, tile });

  const place = (side, len, cx, cz, ry, s) => {
    if (!sides.includes(side)) return;
    const m = new THREE.Matrix4()
      .makeRotationY(ry)
      .setPosition(cx, 0, cz);
    wallRun(p, len, h, thick, {
      color: wc, seed: seed + s, ruin, gaps: 0.12, tile,
      openings: openings[side] ?? [], matrix: m,
    });
  };
  place('N', w, 0, -d / 2, 0, 11);
  place('S', w, 0, d / 2, 0, 23);
  place('E', d, w / 2, 0, Math.PI / 2, 37);
  place('W', d, -w / 2, 0, Math.PI / 2, 51);
  return p.group;
}

/** Collapsed ceiling joists overhead — reads as "there was a roof here". */
export function ceilingJoists(p, w, d, y, { seed = 1, count = 6, color = C.woodBrown, fallen = 0.3 } = {}) {
  const rng = new Rng(seed);
  const g = grp();
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const z = -d / 2 + t * d;
    if (rng.chance(fallen)) {
      const b = box(w * rng.range(0.4, 0.85), 0.11, 0.16, color);
      rot(b, rng.jit(0.3), rng.jit(0.5), rng.range(-0.9, -0.35));
      put(b, rng.jit(w * 0.25), rng.range(0.35, y * 0.7), z + rng.jit(0.3));
      g.add(b);
    } else {
      const b = box(w, 0.1, 0.15, color);
      put(b, rng.jit(0.05), y, z);
      rot(b, 0, rng.jit(0.02), rng.jit(0.02));
      g.add(b);
    }
  }
  p.add(g);
  return g;
}

/** Rubble: masonry chunks and dust, the mortar of every ruin. */
export function rubblePile(p, r, hgt, { seed = 1, count = 26, color = C.concreteGrey } = {}) {
  const rng = new Rng(seed);
  const g = grp();
  for (let i = 0; i < count; i++) {
    const a = rng.range(0, Math.PI * 2);
    const rr = Math.sqrt(rng.next()) * r;
    const s = rng.range(0.08, 0.3) * (1 - rr / (r * 1.4));
    const c = rng.chance(0.3) ? C.brickRed : rng.chance(0.4) ? C.concreteDark : color;
    const m = box(s * rng.range(0.8, 1.8), s, s * rng.range(0.8, 1.6), c);
    put(m, Math.cos(a) * rr, s * 0.4 + Math.max(0, hgt * (1 - rr / r)) * rng.range(0.2, 0.9), Math.sin(a) * rr);
    rot(m, rng.jit(0.6), rng.range(0, 3.14), rng.jit(0.6));
    g.add(m);
  }
  p.add(g);
  return g;
}

/** Loose scatter of small debris across a floor — plaster, glass, paper. */
export function litter(p, w, d, { seed = 1, count = 40, y = 0.012 } = {}) {
  const rng = new Rng(seed);
  const g = grp();
  const cols = [C.concreteLight, C.ashPale, C.paperCream, C.woodGrey, C.glassGrime];
  for (let i = 0; i < count; i++) {
    const s = rng.range(0.03, 0.13);
    const m = box(s, 0.012, s * rng.range(0.5, 1.4), rng.pick(cols));
    put(m, rng.jit(w / 2), y, rng.jit(d / 2));
    rot(m, 0, rng.range(0, 3.14), 0);
    g.add(m);
  }
  p.add(g);
  return g;
}

/** Ground dressing for outdoor scenes: a dust patch that grounds the props. */
export function groundPatch(p, w, d, { color = C.dustDark, y = 0.015, seed = 1 } = {}) {
  const m = plane(w, d, color);
  rot(m, -Math.PI / 2, 0, 0);
  put(m, 0, y, 0);
  m.userData.b = 'matte';
  p.add(m);
  return m;
}

export function pillar(p, x, z, h, { r = 0.16, color = C.concreteGrey, broken = 0 } = {}) {
  const g = grp();
  const hh = h * (1 - broken);
  g.add(put(cyl(r, r * 1.12, hh, 8, color), 0, hh / 2, 0));
  if (broken > 0.02) {
    for (let i = 0; i < 3; i++) {
      const b = box(r * 0.7, 0.14, r * 0.7, C.concreteDark);
      put(b, (i - 1) * r * 0.6, hh + 0.06, ((i * 7) % 3 - 1) * r * 0.5);
      g.add(b);
      g.add(put(cyl(0.012, 0.012, 0.3, 4, C.rustOrange, 'metal'), (i - 1) * r * 0.5, hh + 0.16, 0));
    }
  }
  put(g, x, 0, z);
  p.add(g);
  if (p.solid) p.solid(x - r, 0, z - r, x + r, hh, z + r);
  return g;
}

/** Doorframe with a leaf that can swing (dynamic island). */
export function doorway(p, {
  x = 0, z = 0, ry = 0, w = 0.95, h = 2.05, frameColor = C.woodBrown,
  leaf = true, open = 0.6, swing = 0, leafColor = C.woodGrey,
} = {}) {
  const g = grp();
  put(g, x, 0, z);
  rot(g, 0, ry, 0);
  g.add(put(box(0.08, h, 0.16, frameColor), -w / 2 - 0.04, h / 2, 0));
  g.add(put(box(0.08, h, 0.16, frameColor), w / 2 + 0.04, h / 2, 0));
  g.add(put(box(w + 0.16, 0.1, 0.16, frameColor), 0, h + 0.05, 0));

  if (leaf) {
    const hinge = grp();
    put(hinge, -w / 2, 0, 0);
    hinge.rotation.y = open;
    hinge.userData.dynamic = true;
    if (swing > 0) hinge.userData.swing = { amp: swing, base: open, speed: 0.34 };
    const l = box(w, h - 0.06, 0.045, leafColor);
    put(l, w / 2, (h - 0.06) / 2, 0);
    hinge.add(l);
    hinge.add(put(box(w * 0.62, 0.5, 0.05, C.woodDeep), w / 2, h * 0.62, 0.03));
    hinge.add(put(sph(0.035, C.brassDull, 'metal', 7, 5), w * 0.86, 1.0, 0.05));
    g.add(hinge);
  }
  p.add(g);
  return g;
}

/** Window hole with a shard fringe, and optionally a curtain that breathes. */
export function brokenWindow(p, {
  x = 0, y = 1.15, z = 0, ry = 0, w = 1.0, h = 0.9,
  frameColor = C.woodGrey, curtain = false, curtainColor = C.applianceCream,
} = {}) {
  const g = grp();
  put(g, x, y, z);
  rot(g, 0, ry, 0);
  g.add(put(box(w + 0.12, 0.07, 0.13, frameColor), 0, h / 2, 0));
  g.add(put(box(w + 0.12, 0.07, 0.13, frameColor), 0, -h / 2, 0));
  g.add(put(box(0.07, h, 0.13, frameColor), -w / 2, 0, 0));
  g.add(put(box(0.07, h, 0.13, frameColor), w / 2, 0, 0));
  const rng = new Rng(`${x}${z}`);
  for (let i = 0; i < 6; i++) {
    const s = rng.range(0.06, 0.16);
    const shard = cone(s * 0.5, s, 3, C.glassGrime, 'gloss');
    rot(shard, Math.PI, 0, rng.jit(0.5));
    put(shard, rng.jit(w * 0.42), h / 2 - s * 0.5 - 0.03, 0);
    g.add(shard);
  }
  if (curtain) {
    const cur = grp();
    cur.userData.dynamic = true;
    cur.userData.curtain = { amp: 0.16, speed: 0.7 };
    put(cur, -w * 0.28, h / 2 - 0.06, 0.03);
    for (let i = 0; i < 5; i++) {
      const strip = box(w * 0.11, h * 1.05 * (1 - i * 0.05), 0.014, curtainColor);
      put(strip, i * w * 0.115, -h * 0.52 * (1 - i * 0.05), 0);
      rot(strip, 0, 0, -0.03 - i * 0.02);
      cur.add(strip);
    }
    g.add(cur);
  }
  p.add(g);
  return g;
}

/** Corrugated sheet — lean-tos, patched roofs, shanty walls. */
export function corrugated(p, w, h, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, color = C.rustOrange, ribs = 0 } = {}) {
  const g = grp();
  const n = ribs || Math.max(3, Math.round(w / 0.16));
  for (let i = 0; i < n; i++) {
    const rw = w / n;
    const m = box(rw * 0.96, h, i % 2 ? 0.035 : 0.055, i % 2 ? color : C.rustDeep, 'metal');
    put(m, -w / 2 + rw * (i + 0.5), 0, 0);
    g.add(m);
  }
  put(g, x, y, z);
  rot(g, rx, ry, rz);
  p.add(g);
  return g;
}

/** A spinning roof ventilator — the cheapest ambient life there is. */
export function ventilator(p, { x = 0, y = 2.6, z = 0, r = 0.28, speed = 0.9 } = {}) {
  const base = grp();
  put(base, x, y, z);
  base.add(put(cyl(r * 0.7, r * 0.8, 0.12, 10, C.steelBase, 'metal'), 0, -0.06, 0));
  const spin = grp();
  spin.userData.dynamic = true;
  spin.userData.spin = { axis: 'y', speed };
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const v = box(r * 0.9, 0.14, 0.02, C.steelBright, 'metal');
    put(v, Math.cos(a) * r * 0.5, 0.08, Math.sin(a) * r * 0.5);
    rot(v, 0, -a, 0.5);
    spin.add(v);
  }
  spin.add(put(sph(r * 0.42, C.steelBase, 'metal', 8, 5), 0, 0.16, 0));
  base.add(spin);
  p.add(base);
  return base;
}

/** Utility pole with slack cable — reads as "town" from a long way off. */
export function utilityPole(p, { x = 0, z = 0, h = 6.4, seed = 1 } = {}) {
  const g = grp();
  put(g, x, 0, z);
  g.add(put(cyl(0.11, 0.15, h, 7, C.woodDeep), 0, h / 2, 0));
  g.add(put(box(1.6, 0.11, 0.13, C.woodBrown), 0, h - 0.5, 0));
  for (const s of [-1, 1]) g.add(put(cyl(0.045, 0.045, 0.11, 6, C.glassTeal, 'gloss'), s * 0.62, h - 0.38, 0));
  p.add(g);
  if (p.solid) p.solid(x - 0.16, 0, z - 0.16, x + 0.16, h, z + 0.16);
  return g;
}

/** Chain-link fence run, mostly down. */
export function fenceRun(p, len, { x = 0, z = 0, ry = 0, h = 1.9, seed = 1, down = 0.35 } = {}) {
  const rng = new Rng(seed);
  const g = grp();
  put(g, x, 0, z);
  rot(g, 0, ry, 0);
  const posts = Math.max(2, Math.round(len / 2.4));
  for (let i = 0; i <= posts; i++) {
    const px = -len / 2 + (len / posts) * i;
    const lean = rng.chance(down) ? rng.range(0.15, 0.5) : rng.jit(0.04);
    const post = cyl(0.035, 0.04, h, 6, C.gunmetal, 'metal');
    put(post, px, h / 2, 0);
    rot(post, lean, 0, rng.jit(0.1));
    g.add(post);
    if (i < posts) {
      const panelH = h * (rng.chance(down) ? rng.range(0.3, 0.7) : 0.95);
      const mesh = box(len / posts, panelH, 0.012, C.steelBase, 'metal');
      put(mesh, px + len / posts / 2, panelH / 2, 0);
      rot(mesh, 0, 0, rng.jit(0.05));
      g.add(mesh);
    }
  }
  p.add(g);
  return g;
}

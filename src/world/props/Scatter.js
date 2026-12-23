import * as THREE from 'three';
import { MeshBuilder, box, cyl, cone, sphere, torus, lump, place } from './GeoKit.js';
import { PROP_PALETTE } from './Materials.js';
import { rockLevels, outcropLevels, treeLevels, sageLevels, tumbleweedLevels } from './Sculpt.js';
import { LANDMARKS, RIVER, ROADS } from '../terrain/Layout.js';
import { clamp, lerp, smoothstep } from '../../core/Noise.js';

/**
 * Instanced world dressing.
 *
 * Every prototype here is built once and stamped by `LodField`, so the world
 * can carry ten thousand objects for about twenty draw calls. Placement is
 * driven by the same derived terrain data the splat maps use — boulders sit on
 * talus, dead cottonwoods follow the old water line, debris clusters where
 * people were — so the scatter reads as consequence rather than confetti.
 */

/* ---------------------------------------------------------------- clutter */

function oilDrum(rnd) {
  const B = new MeshBuilder('drum', rnd);
  const g = cyl(0.30, 0.30, 0.88, 12);
  place(g, 0, 0.44, 0);
  B.add('metal', g, 0x8a5a34, { rnd, grime: 0.5, span: 0.9, jitter: 0.18 });
  for (const y of [0.24, 0.64]) {
    const r = torus(0.315, 0.032, 5, 12);
    place(r, 0, y, 0, Math.PI / 2, 0, 0);
    B.add('metal', r, 0x7c5030, { rnd, grime: 0.4, span: 0.9 });
  }
  const cap = cyl(0.30, 0.30, 0.06, 12);
  place(cap, 0, 0.90, 0);
  B.add('metal', cap, 0x745030, { rnd, grime: 0.3, span: 0.9 });
  return B.mergeToGeometries();
}

function crate(rnd) {
  const B = new MeshBuilder('crate', rnd);
  const s = 0.62 + rnd() * 0.3;
  const g = box(s, s * 0.78, s * 0.86);
  place(g, 0, s * 0.39, 0);
  B.add('wood', g, 0x8a7a5e, { rnd, grime: 0.45, span: s, jitter: 0.16 });
  for (const yy of [0.18, 0.62]) {
    const b = box(s * 1.02, 0.05, s * 0.88);
    place(b, 0, s * yy, 0);
    B.add('wood', b, 0x6e6249, { rnd, grime: 0.4, span: s });
  }
  return B.mergeToGeometries();
}

function tyre(rnd) {
  const B = new MeshBuilder('tyre', rnd);
  const g = torus(0.34, 0.135, 7, 14);
  place(g, 0, 0.14, 0, Math.PI / 2, 0, 0);
  B.add('metal', g, 0x2b2826, { rnd, grime: 0.4, span: 0.4, jitter: 0.1 });
  return B.mergeToGeometries();
}

function shoppingCart(rnd) {
  const B = new MeshBuilder('cart', rnd);
  const basket = box(0.62, 0.42, 0.92);
  place(basket, 0, 0.62, 0, 0, 0, 0);
  B.add('metal', basket, 0x8f8d88, { rnd, grime: 0.45, span: 1 });
  // Open-frame look: strip the top by adding a darker inner void box.
  const inner = box(0.5, 0.34, 0.8);
  place(inner, 0, 0.66, 0);
  B.add('metal', inner, 0x3a3835, { rnd, grime: 0.3, span: 1 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const leg = box(0.05, 0.42, 0.05);
    place(leg, sx * 0.26, 0.21, sz * 0.38);
    B.add('metal', leg, 0x8a8883, { rnd, grime: 0.5, span: 0.5 });
    const w = torus(0.07, 0.03, 5, 8);
    place(w, sx * 0.26, 0.07, sz * 0.38, 0, 0, Math.PI / 2);
    B.add('metal', w, 0x2e2c2a, { rnd, grime: 0.4, span: 0.3 });
  }
  const handle = box(0.6, 0.05, 0.05);
  place(handle, 0, 0.92, 0.5);
  B.add('metal', handle, 0x8a8883, { rnd, grime: 0.4, span: 1 });
  return B.mergeToGeometries();
}

function mattress(rnd) {
  const B = new MeshBuilder('mattress', rnd);
  const g = box(1.35, 0.24, 1.95);
  place(g, 0, 0.12, 0);
  B.add('fabric', g, 0x9a9078, { rnd, grime: 0.55, span: 0.4, jitter: 0.18 });
  // Springs poking through.
  for (let i = 0; i < 4; i++) {
    const s = cyl(0.05, 0.05, 0.14, 6);
    place(s, (rnd() - 0.5) * 1.0, 0.28, (rnd() - 0.5) * 1.6, (rnd() - 0.5) * 0.4, 0, (rnd() - 0.5) * 0.4);
    B.add('metal', s, 0x6f5a44, { rnd, grime: 0.3, span: 0.4 });
  }
  return B.mergeToGeometries();
}

function appliance(rnd, kind = 'fridge') {
  const B = new MeshBuilder('appliance', rnd);
  const color = kind === 'fridge' ? PROP_PALETTE.boneWhite : PROP_PALETTE.fadedTurquoise;
  const w = kind === 'fridge' ? 0.78 : 0.92;
  const h = kind === 'fridge' ? 1.62 : 1.0;
  const d = 0.68;
  // Rounded 50s body: a box with a chamfered top.
  const g = box(w, h * 0.92, d);
  place(g, 0, h * 0.46, 0);
  B.add('metal', g, color, { rnd, grime: 0.5, span: h, jitter: 0.14, bleach: 0.25 });
  const top = box(w * 0.94, h * 0.1, d * 0.94);
  place(top, 0, h * 0.95, 0);
  B.add('metal', top, color, { rnd, grime: 0.3, span: h });
  // Chrome handle and trim.
  const handle = box(0.05, h * 0.5, 0.05);
  place(handle, w * 0.4, h * 0.55, -d * 0.5 - 0.03);
  B.add('chrome', handle, 0xa2a4a0, { rnd, grime: 0.3, span: h });
  if (kind !== 'fridge') {
    for (let i = 0; i < 4; i++) {
      const b = cyl(0.10, 0.10, 0.03, 10);
      place(b, -w * 0.28 + (i % 2) * w * 0.56, h * 0.93, -d * 0.2 + ((i / 2) | 0) * d * 0.4);
      B.add('chrome', b, 0x878984, { rnd, grime: 0.3, span: h });
    }
  }
  return B.mergeToGeometries();
}

function bones(rnd) {
  const B = new MeshBuilder('bones', rnd);
  const n = 4 + ((rnd() * 5) | 0);
  for (let i = 0; i < n; i++) {
    const l = 0.18 + rnd() * 0.4;
    const g = cyl(0.03, 0.035, l, 5);
    place(g, (rnd() - 0.5) * 0.7, 0.04, (rnd() - 0.5) * 0.7, Math.PI / 2, rnd() * 3.14, 0);
    B.add('plaster', g, 0xcabfa4, { rnd, grime: 0.25, span: 0.2, jitter: 0.12 });
  }
  const skull = sphere(0.10, 8, 6);
  place(skull, (rnd() - 0.5) * 0.4, 0.09, (rnd() - 0.5) * 0.4, 0, rnd() * 3.14, 0, 1.3, 1, 1);
  B.add('plaster', skull, 0xc9be9f, { rnd, grime: 0.3, span: 0.2 });
  return B.mergeToGeometries();
}

function rubblePile(rnd, scale = 1) {
  const B = new MeshBuilder('rubble', rnd);
  const n = 8 + ((rnd() * 8) | 0);
  for (let i = 0; i < n; i++) {
    const s = scale * (0.12 + rnd() * 0.30);
    const a = rnd() * 6.28, r = rnd() * scale * 1.3;
    const g = rnd() < 0.5
      ? box(s * (1 + rnd()), s * 0.6, s * (0.7 + rnd()))
      : lump(s, 0, rnd, 0.5, 0.5);
    place(g, Math.cos(a) * r, s * 0.3 + rnd() * scale * 0.25, Math.sin(a) * r,
      rnd(), rnd() * 3.14, rnd());
    B.add(rnd() < 0.55 ? 'concrete' : 'brick', g, rnd() < 0.55 ? 0x928b7d : 0x8f6c53,
      { rnd, grime: 0.45, span: scale, jitter: 0.2 });
  }
  return B.mergeToGeometries();
}

/* -------------------------------------------------------------- the farm */

export { corridorSampler };

export const SCATTER_KINDS = [
  'rock_s', 'rock_m', 'rock_l', 'outcrop', 'boulder',
  'tree_a', 'tree_b', 'tree_c', 'scrub_a', 'scrub_b', 'tumbleweed',
  'drum', 'crate', 'tyre', 'cart', 'mattress', 'fridge', 'stove', 'bones', 'rubble',
];

export function defineScatterPrototypes(instancer, rnd) {
  instancer.define('rock_s', rockLevels(rnd, 0.42, { near: 7, mid: 3, far: 1, d0: 20, d1: 60, d2: 260, rubble: 4, squash: 0.6 }));
  instancer.define('rock_m', rockLevels(rnd, 1.05, { near: 11, mid: 5, far: 1, d0: 28, d1: 100, d2: 700, squash: 0.68 }));
  instancer.define('rock_l', rockLevels(rnd, 2.2, { near: 17, mid: 7, far: 2, d0: 38, d1: 140, squash: 0.74 }));
  instancer.define('boulder', rockLevels(rnd, 3.9, { near: 24, mid: 9, far: 3, d0: 46, d1: 170, squash: 0.80, planes: 18, rubble: 5 }));
  instancer.define('outcrop', outcropLevels(rnd, 1.6));
  instancer.define('tree_a', treeLevels(rnd, 8.2, 1.0));
  instancer.define('tree_b', treeLevels(rnd, 5.6, 1.35));
  instancer.define('tree_c', treeLevels(rnd, 10.5, 0.8));
  instancer.define('scrub_a', sageLevels(rnd, 0.62));
  instancer.define('scrub_b', sageLevels(rnd, 0.40, { leafy: 0.8 }));
  instancer.define('tumbleweed', tumbleweedLevels(rnd, 0.42));
  const junk = (id, geos) => instancer.define(id, [{ geos, far: 170, shadow: true }]);
  junk('drum', oilDrum(rnd));
  junk('crate', crate(rnd));
  junk('tyre', tyre(rnd));
  junk('cart', shoppingCart(rnd));
  junk('mattress', mattress(rnd));
  junk('fridge', appliance(rnd, 'fridge'));
  junk('stove', appliance(rnd, 'stove'));
  junk('bones', bones(rnd));
  junk('rubble', rubblePile(rnd, 1.1));
}

const ROCK_TINTS = [0xffffff, 0xe6dccb, 0xf4e2c8, 0xd2c6b6, 0xf2d3b8];
const WOOD_TINTS = [0xffffff, 0xe2d6c4, 0xcfc0aa];

/**
 * Populate the world.
 *
 * @param {object} deps
 * @param {import('./LodField.js').LodField} deps.instancer
 * @param {import('../terrain/HeightField.js').HeightField} deps.hf
 * @param {(x:number,z:number)=>boolean} deps.blocked  true if a structure is here
 */
/**
 * Corridor sampler.
 *
 * Uniform sampling over 2.5 km^2 almost never lands on a 17 m riverbed, so
 * anything whose density is driven by the water line has to be sampled
 * *along* it. This walks the authored channel and jitters outward, which is
 * what turns "eighteen trees on the whole map" into a proper gallery forest.
 */
function corridorSampler(points, rnd, spread) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    segs.push({ a, b, len, at: total });
    total += len;
  }
  return () => {
    const d = rnd() * total;
    let s = segs[segs.length - 1];
    for (const seg of segs) if (d >= seg.at && d < seg.at + seg.len) { s = seg; break; }
    const t = s.len > 0 ? (d - s.at) / s.len : 0;
    const nx = -(s.b.z - s.a.z) / Math.max(1e-4, s.len);
    const nz = (s.b.x - s.a.x) / Math.max(1e-4, s.len);
    // Gaussian-ish falloff away from the centreline.
    const off = (rnd() + rnd() + rnd() - 1.5) * spread;
    return {
      x: lerp(s.a.x, s.b.x, t) + nx * off,
      z: lerp(s.a.z, s.b.z, t) + nz * off,
    };
  };
}

export function scatterWorld({ instancer, hf, rnd, blocked, budget = 1 }) {
  const half = 780;
  const riverSample = corridorSampler(RIVER, rnd, 46);
  const roadSamples = ROADS.map((r) => corridorSampler(r.points, rnd, 26));
  const put = (kind, x, z, opts = {}) => {
    const y = hf.heightAt(x, z) + (opts.sink ?? 0);
    instancer.place(kind, x, y, z, opts.yaw ?? rnd() * 6.28, opts.scale ?? 1, opts);
  };
  const tryPlace = (kind, x, z, opts = {}) => {
    if (Math.abs(x) > half || Math.abs(z) > half) return false;
    if (blocked(x, z)) return false;
    put(kind, x, z, opts);
    return true;
  };

  const crater = LANDMARKS.crater;
  const distCrater = (x, z) => Math.hypot(x - crater.x, z - crater.z) / crater.r;

  // ---------------------------------------------------------------- rocks
  // Density follows slope and gravel weight; boulders concentrate on talus
  // aprons and in the crater's ejecta field.
  const rockCount = Math.round(5200 * budget);
  for (let i = 0; i < rockCount; i++) {
    const x = (rnd() * 2 - 1) * half;
    const z = (rnd() * 2 - 1) * half;
    const s = hf.slopeAt(x, z);
    const d = distCrater(x, z);
    const ejecta = smoothstep(2.5, 1.05, d) * smoothstep(0.85, 1.05, d);
    const p = 0.10 + s * 1.5 + ejecta * 0.6;
    if (rnd() > p) continue;
    const roll = rnd();
    const kind = roll < 0.56 ? 'rock_s' : roll < 0.84 ? 'rock_m' : roll < 0.96 ? 'rock_l' : 'boulder';
    tryPlace(kind, x, z, {
      scale: 0.6 + rnd() * 0.9,
      pitch: (rnd() - 0.5) * 0.35,
      roll: (rnd() - 0.5) * 0.35,
      sink: -0.15,
      color: ROCK_TINTS[(rnd() * ROCK_TINTS.length) | 0],
    });
  }

  // Outcrops only on genuinely steep ground — they are the silhouette rocks.
  for (let i = 0; i < Math.round(130 * budget); i++) {
    const x = (rnd() * 2 - 1) * half;
    const z = (rnd() * 2 - 1) * half;
    const s = hf.slopeAt(x, z);
    if (s < 0.30 || rnd() > s * 1.4) continue;
    tryPlace('outcrop', x, z, {
      scale: 0.7 + rnd() * 1.5, sink: -0.5,
      pitch: (rnd() - 0.5) * 0.18, roll: (rnd() - 0.5) * 0.18,
      color: ROCK_TINTS[(rnd() * ROCK_TINTS.length) | 0],
    });
  }

  // ---------------------------------------------------------------- trees
  // Cottonwoods only grew where the water was: two thirds of the attempts are
  // drawn along the dry channel, the rest are stragglers out on the flats.
  const treeAttempts = Math.round(2400 * budget);
  for (let i = 0; i < treeAttempts; i++) {
    const onRiver = i < treeAttempts * 0.68;
    const pt = onRiver ? riverSample() : { x: (rnd() * 2 - 1) * half, z: (rnd() * 2 - 1) * half };
    const { x, z } = pt;
    const river = hf.riverAt(x, z);
    const flow = hf.flowAt(x, z);
    const rad = hf.radiationAt(x, z);
    const s = hf.slopeAt(x, z);
    // Cottonwoods do not stand *in* the channel — they line the banks.
    const bank = smoothstep(0.05, 0.35, river) * (1 - smoothstep(0.55, 0.9, river));
    const p = (bank * 0.85 + flow * 0.4 + 0.05)
      * clamp(1 - rad * 2.2, 0, 1) * (1 - smoothstep(0.2, 0.5, s));
    if (rnd() > p) continue;
    const roll = rnd();
    tryPlace(roll < 0.45 ? 'tree_a' : roll < 0.8 ? 'tree_b' : 'tree_c', x, z, {
      scale: 0.7 + rnd() * 0.8, sink: -0.25,
      pitch: (rnd() - 0.5) * 0.16, roll: (rnd() - 0.5) * 0.16,
      color: WOOD_TINTS[(rnd() * WOOD_TINTS.length) | 0],
    });
  }

  // ---------------------------------------------------------------- scrub
  const scrubAttempts = Math.round(9000 * budget);
  for (let i = 0; i < scrubAttempts; i++) {
    const onRiver = i < scrubAttempts * 0.3;
    const pt = onRiver ? riverSample() : { x: (rnd() * 2 - 1) * half, z: (rnd() * 2 - 1) * half };
    const { x, z } = pt;
    const s = hf.slopeAt(x, z);
    const rad = hf.radiationAt(x, z);
    const river = hf.riverAt(x, z);
    const p = (0.42 + river * 0.5) * (1 - smoothstep(0.22, 0.55, s)) * clamp(1 - rad * 2.5, 0, 1);
    if (rnd() > p) continue;
    tryPlace(rnd() < 0.55 ? 'scrub_a' : 'scrub_b', x, z, {
      scale: 0.6 + rnd() * 0.9, sink: -0.08,
      color: WOOD_TINTS[(rnd() * WOOD_TINTS.length) | 0],
    });
  }

  // Tumbleweeds gather against anything that stops them.
  for (let i = 0; i < Math.round(700 * budget); i++) {
    const x = (rnd() * 2 - 1) * half;
    const z = (rnd() * 2 - 1) * half;
    if (hf.slopeAt(x, z) > 0.3) continue;
    if (rnd() > 0.35) continue;
    tryPlace('tumbleweed', x, z, { scale: 0.7 + rnd() * 0.8, sink: -0.05 });
  }

  // -------------------------------------------------------------- clutter
  // Junk clusters at the places people used, not uniformly.
  const hotspots = [
    { x: LANDMARKS.town.x, z: LANDMARKS.town.z, r: 165, n: 380 },
    { x: LANDMARKS.gasStation.x, z: LANDMARKS.gasStation.z, r: 44, n: 90 },
    { x: LANDMARKS.driveIn.x, z: LANDMARKS.driveIn.z, r: 70, n: 90 },
    { x: LANDMARKS.overpass.x, z: LANDMARKS.overpass.z, r: 90, n: 130 },
    { x: LANDMARKS.vault.x, z: LANDMARKS.vault.z, r: 55, n: 70 },
    { x: LANDMARKS.waterTower.x, z: LANDMARKS.waterTower.z, r: 40, n: 40 },
    { x: LANDMARKS.mast.x, z: LANDMARKS.mast.z, r: 45, n: 40 },
  ];
  const junk = ['drum', 'crate', 'tyre', 'cart', 'mattress', 'fridge', 'stove', 'bones', 'rubble'];
  const junkW = [0.17, 0.16, 0.16, 0.06, 0.06, 0.05, 0.05, 0.07, 0.22];
  const pickJunk = () => {
    let r = rnd();
    for (let i = 0; i < junk.length; i++) { r -= junkW[i]; if (r <= 0) return junk[i]; }
    return 'rubble';
  };
  for (const hs of hotspots) {
    const n = Math.round(hs.n * budget);
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28;
      const r = Math.sqrt(rnd()) * hs.r;
      const x = hs.x + Math.cos(a) * r;
      const z = hs.z + Math.sin(a) * r;
      if (hf.slopeAt(x, z) > 0.42) continue;
      tryPlace(pickJunk(), x, z, {
        scale: 0.8 + rnd() * 0.5,
        pitch: rnd() < 0.35 ? (rnd() - 0.5) * 1.4 : (rnd() - 0.5) * 0.12,
        roll: rnd() < 0.35 ? (rnd() - 0.5) * 1.4 : (rnd() - 0.5) * 0.12,
        sink: -0.04,
      });
    }
  }
  // A thin dusting of junk along the roads and the riverbed — sampled on the
  // corridors themselves, since a uniform sample almost never lands on one.
  for (let i = 0; i < Math.round(900 * budget); i++) {
    const pick = rnd();
    const pt = pick < 0.4
      ? riverSample()
      : roadSamples[(rnd() * roadSamples.length) | 0]();
    const p = 0.30 + hf.roadAt(pt.x, pt.z) * 0.4 + hf.riverAt(pt.x, pt.z) * 0.3;
    if (rnd() > p) continue;
    if (hf.slopeAt(pt.x, pt.z) > 0.4) continue;
    tryPlace(pickJunk(), pt.x, pt.z, {
      scale: 0.7 + rnd() * 0.5, sink: -0.05,
      pitch: (rnd() - 0.5) * 0.7, roll: (rnd() - 0.5) * 0.7,
    });
  }

  // Bones and rubble in the hot zone — nothing else survives there.
  for (let i = 0; i < Math.round(420 * budget); i++) {
    const a = rnd() * 6.28, r = Math.sqrt(rnd()) * crater.r * 2.1;
    const x = crater.x + Math.cos(a) * r;
    const z = crater.z + Math.sin(a) * r;
    tryPlace(rnd() < 0.4 ? 'bones' : 'rubble', x, z, {
      scale: 0.7 + rnd() * 0.7, sink: -0.06,
      color: 0x8f8a80,
    });
  }
}

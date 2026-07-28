import * as THREE from 'three';
import { SkinGeoBuilder, G_BODY, G_METAL, G_GLOW } from './GeoBuilder.js';
import { PAL, jitter } from './Materials.js';

/**
 * Body + wardrobe generators.
 *
 * Flesh is built first as a chain of elliptical lathes down the skeleton, then
 * wardrobe layers are stacked on top. Silhouette is the whole point: at 60m you
 * cannot read a texture, but you can read a mohawk, a pauldron of welded scrap,
 * a gas-mask snout or the flapping hem of a lab coat, and that is what tells you
 * whether to shoot.
 *
 * Everything is authored in bone-local space (+Y along the bone) and pushed
 * through the bone's bind matrix, so the same wardrobe code works on a 1.5m
 * scavenger and a 2.5m brute without a single special case.
 */

const _out = new THREE.Matrix4();
const _loc = new THREE.Matrix4();
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const _c = new THREE.Color();
const _c2 = new THREE.Color();

/** bone bind matrix, offset and rotated in bone space. */
function xf(bind, tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _p.set(tx, ty, tz);
  _loc.compose(_p, _q, _one);
  return _out.multiplyMatrices(bind, _loc);
}

/** Skin-weight descriptor for a named bone. */
function sk(spec, name, o = {}) {
  const b = spec.get(name);
  if (!b) return { bone: 0, rigid: true };
  return {
    bone: b.index,
    parent: o.rigid || o.noParent ? null : (b.parent >= 0 ? b.parent : null),
    child: o.rigid || o.noChild ? null : (b.aimChild >= 0 ? b.aimChild : null),
    rigid: !!o.rigid,
    low: o.low,
    high: o.high,
  };
}

const SIDES = ['R', 'L'];

// --------------------------------------------------------------------- flesh

function humanFlesh(b, spec, S, style, rng) {
  const bk = style.bulk ?? 1;
  const skinC = jitter(style.skin, rng, 0.012, 0.08, 0.09, _c);
  const shirt = jitter(style.shirt, rng, 0.02, 0.14, 0.13, _c2).clone();
  const pants = jitter(style.pants, rng, 0.02, 0.14, 0.13, _c2).clone();
  const boots = jitter(style.boots ?? PAL.leatherDark, rng, 0.02, 0.1, 0.1, _c2).clone();
  const glove = style.gloves ? jitter(style.gloves, rng, 0.02, 0.1, 0.1, _c2).clone() : skinC.clone();
  const sleeve = style.sleeves === false ? skinC.clone() : shirt.clone();
  const skinCol = skinC.clone();

  const pelvis = spec.get('pelvis');
  const s1 = spec.get('spine1');
  const s2 = spec.get('spine2');
  const s3 = spec.get('spine3');
  const neck = spec.get('neck');
  const head = spec.get('head');

  const r = (v) => v * bk * S;

  // hips -> chest, one continuous silhouette across four bones
  b.lathe(pelvis.bind, [
    { y: -0.155 * S, rx: r(0.118), rz: r(0.104), t: 0 },
    { y: -0.075 * S, rx: r(0.148), rz: r(0.122), t: 0 },
    { y: -0.01 * S, rx: r(0.156), rz: r(0.126), t: 0.08 },
    { y: pelvis.length, rx: r(0.148), rz: r(0.120), t: 1 },
  ], { color: pants, skin: sk(spec, 'pelvis'), radial: 10, capTop: false });

  b.lathe(s1.bind, [
    { y: 0, rx: r(0.148), rz: r(0.120), t: 0 },
    { y: s1.length, rx: r(0.156), rz: r(0.126), t: 1 },
  ], { color: shirt, skin: sk(spec, 'spine1'), radial: 10, capTop: false, capBottom: false });

  b.lathe(s2.bind, [
    { y: 0, rx: r(0.156), rz: r(0.126), t: 0 },
    { y: s2.length * 0.55, rx: r(0.176), rz: r(0.134), t: 0.55 },
    { y: s2.length, rx: r(0.178), rz: r(0.133), t: 1 },
  ], { color: shirt, skin: sk(spec, 'spine2'), radial: 10, capTop: false, capBottom: false });

  b.lathe(s3.bind, [
    { y: 0, rx: r(0.178), rz: r(0.133), t: 0 },
    { y: s3.length * 0.7, rx: r(0.172), rz: r(0.126), t: 0.7 },
    { y: s3.length, rx: r(0.100), rz: r(0.094), t: 1 },
  ], { color: shirt, skin: sk(spec, 'spine3'), radial: 10, capBottom: false });
  // trapezius yoke — without it the arms look bolted to the neck
  b.sphere(s3.bind, 0, s3.length * 0.86, 0, r(0.215), r(0.075), r(0.118),
    { color: shirt, skin: sk(spec, 'spine3', { rigid: true }), seg: 10, rings: 4, t: 0.9 });

  // neck + head. The neck is deliberately short — a long one is the single
  // most obvious tell that a character was built by a program.
  b.lathe(neck.bind, [
    { y: -0.05 * S, rx: r(0.070), rz: r(0.066), t: 0 },
    { y: neck.length * 0.5, rx: r(0.064), rz: r(0.060), t: 0.5 },
    { y: neck.length + 0.02 * S, rx: r(0.058), rz: r(0.056), t: 1 },
  ], { color: skinCol, skin: sk(spec, 'neck'), radial: 8, capBottom: false, capTop: false });

  const hs = (style.headScale ?? 1) * S;
  const skH = sk(spec, 'head', { rigid: true });
  // cranium
  b.sphere(head.bind, 0, 0.106 * hs, -0.014 * hs, 0.097 * hs, 0.114 * hs, 0.107 * hs,
    { color: skinCol, skin: skH, seg: 10, rings: 6, t: 0.4 });
  // face mass + jaw
  b.box(xf(head.bind, 0, 0.052 * hs, 0.028 * hs, -0.10), 0, 0, 0,
    0.108 * hs, 0.096 * hs, 0.104 * hs, { color: skinCol, skin: skH });
  // nose
  b.box(xf(head.bind, 0, 0.088 * hs, 0.086 * hs, 0.22), 0, 0, 0,
    0.030 * hs, 0.052 * hs, 0.036 * hs, { color: skinCol, skin: skH });
  // brow ridge — shadow line that reads as a face at 60m
  b.box(xf(head.bind, 0, 0.132 * hs, 0.070 * hs, 0.12), 0, 0, 0,
    0.108 * hs, 0.022 * hs, 0.036 * hs,
    { color: skinCol.clone().multiplyScalar(0.82), skin: skH });
  // eye sockets — two dark recesses
  for (const s of [1, -1]) {
    b.box(xf(head.bind, s * 0.036 * hs, 0.110 * hs, 0.072 * hs), 0, 0, 0,
      0.033 * hs, 0.020 * hs, 0.022 * hs,
      { color: _c2.setHex(0x281f18), skin: skH });
  }
  // ears
  for (const s of [1, -1]) {
    b.box(xf(head.bind, s * 0.090 * hs, 0.098 * hs, -0.008 * hs), 0, 0, 0,
      0.016 * hs, 0.048 * hs, 0.032 * hs, { color: skinCol, skin: skH });
  }

  // limbs
  for (const side of SIDES) {
    const clav = spec.get(`clav${side}`);
    const ua = spec.get(`upperArm${side}`);
    const fa = spec.get(`foreArm${side}`);
    const hand = spec.get(`hand${side}`);
    const th = spec.get(`thigh${side}`);
    const shin = spec.get(`shin${side}`);
    const foot = spec.get(`foot${side}`);

    b.limb(clav.bind, -0.02 * S, clav.length, r(0.072), r(0.082),
      { color: shirt, skin: sk(spec, `clav${side}`), radial: 7, steps: 1, capBottom: false, capTop: false });
    b.sphere(ua.bind, 0, 0.015 * S, 0, r(0.083), r(0.086), r(0.083),
      { color: sleeve, skin: sk(spec, `upperArm${side}`, { high: 0.9 }), seg: 8, rings: 5, t: 0.05 });
    b.limb(ua.bind, 0.0, ua.length, r(0.063), r(0.051),
      { color: sleeve, skin: sk(spec, `upperArm${side}`), radial: 7, steps: 2, capBottom: false, capTop: false });
    b.limb(fa.bind, 0, fa.length, r(0.051), r(0.038),
      { color: style.sleeves === 'short' ? skinCol : sleeve, skin: sk(spec, `foreArm${side}`), radial: 7, steps: 2, capBottom: false, capTop: false });
    b.box(xf(hand.bind, 0, hand.length * 0.44, 0.004 * S), 0, 0, 0,
      r(0.078), hand.length * 0.94, r(0.052), { color: glove, skin: sk(spec, `hand${side}`, { rigid: true }) });
    b.box(xf(hand.bind, (side === 'R' ? -1 : 1) * r(0.04), hand.length * 0.28, 0.02 * S), 0, 0, 0,
      r(0.032), hand.length * 0.42, r(0.04), { color: glove, skin: sk(spec, `hand${side}`, { rigid: true }) });

    b.limb(th.bind, -0.02 * S, th.length, r(0.104), r(0.072),
      { color: pants, skin: sk(spec, `thigh${side}`), radial: 8, steps: 2, capBottom: false, capTop: false });
    b.limb(shin.bind, 0, shin.length, r(0.072), r(0.049),
      { color: pants, skin: sk(spec, `shin${side}`), radial: 8, steps: 2, capBottom: false, capTop: false });

    // boot: local +Y toe-ward, local +Z is up
    b.box(xf(foot.bind, 0, 0.012 * S, 0.035 * S), 0, 0, 0,
      r(0.106), 0.10 * S, 0.20 * S, { color: boots, skin: sk(spec, `foot${side}`, { rigid: true }) });
    b.box(xf(foot.bind, 0, foot.length * 0.52, -0.006 * S), 0, 0, 0,
      r(0.108), foot.length * 1.0, 0.082 * S, { color: boots, skin: sk(spec, `foot${side}`, { rigid: true }) });
    b.box(xf(foot.bind, 0, foot.length * 0.96, -0.014 * S), 0, 0, 0,
      r(0.094), 0.055 * S, 0.062 * S, { color: boots, skin: sk(spec, `foot${side}`, { rigid: true }) });
  }
}

// ------------------------------------------------------------------ wardrobe

const LAYERS = {
  /** Welded car-panel chest plate + riveted belly band. Raider staple. */
  scrapPlate(b, spec, S, style, rng) {
    const s2 = spec.get('spine2');
    const s1 = spec.get('spine1');
    const m = jitter(rng() < 0.5 ? PAL.rust : PAL.steelDark, rng, 0.03, 0.2, 0.16).clone();
    b.box(xf(s2.bind, 0, 0.055 * S, 0.128 * S, -0.10), 0, 0, 0,
      0.30 * S, 0.24 * S, 0.045 * S, { color: m, group: G_METAL, skin: sk(spec, 'spine2', { rigid: true }) });
    for (const s of [1, -1]) {
      b.box(xf(s2.bind, s * 0.16 * S, 0.03 * S, 0.085 * S, 0, s * 0.75, 0), 0, 0, 0,
        0.16 * S, 0.21 * S, 0.04 * S, { color: m, group: G_METAL, skin: sk(spec, 'spine2', { rigid: true }) });
    }
    b.box(xf(s1.bind, 0, 0.02 * S, 0.125 * S), 0, 0, 0,
      0.24 * S, 0.10 * S, 0.04 * S, { color: PAL.rustDeep, group: G_METAL, skin: sk(spec, 'spine1', { rigid: true }) });
  },

  /** Spiked pauldron. The single most identifiable raider silhouette cue. */
  pauldron(b, spec, S, style, rng) {
    const side = style.pauldronSide ?? 'R';
    const ua = spec.get(`upperArm${side}`);
    const m = jitter(PAL.rust, rng, 0.03, 0.2, 0.14).clone();
    b.sphere(ua.bind, 0, 0.03 * S, 0, 0.125 * S, 0.10 * S, 0.125 * S,
      { color: m, group: G_METAL, skin: sk(spec, `upperArm${side}`, { rigid: true }), seg: 8, rings: 4 });
    const spikes = style.spikes ?? 3;
    for (let i = 0; i < spikes; i++) {
      const a = -0.6 + (i / Math.max(1, spikes - 1)) * 1.2;
      b.lathe(xf(ua.bind, Math.sin(a) * 0.08 * S, 0.075 * S, Math.cos(a) * 0.08 * S, -0.35 * Math.cos(a), 0, 0.35 * Math.sin(a)), [
        { y: 0, rx: 0.026 * S, rz: 0.026 * S, t: 0 },
        { y: 0.13 * S, rx: 0.002 * S, rz: 0.002 * S, t: 0 },
      ], { color: PAL.steel, group: G_METAL, skin: sk(spec, `upperArm${side}`, { rigid: true }), radial: 5 });
    }
  },

  /** Rubber snout, twin filters, amber lenses. */
  gasMask(b, spec, S, style, rng) {
    const h = spec.get('head');
    const hs = (style.headScale ?? 1) * S;
    const skH = sk(spec, 'head', { rigid: true });
    b.box(xf(h.bind, 0, 0.10 * hs, 0.062 * hs), 0, 0, 0,
      0.155 * hs, 0.155 * hs, 0.10 * hs, { color: PAL.rubber, skin: skH });
    b.box(xf(h.bind, 0, 0.062 * hs, 0.125 * hs, 0.25), 0, 0, 0,
      0.10 * hs, 0.085 * hs, 0.085 * hs, { color: PAL.rubber, skin: skH });
    for (const s of [1, -1]) {
      b.lathe(xf(h.bind, s * 0.072 * hs, 0.068 * hs, 0.10 * hs, Math.PI * 0.5, 0, 0), [
        { y: 0, rx: 0.042 * hs, rz: 0.042 * hs, t: 0 },
        { y: 0.075 * hs, rx: 0.038 * hs, rz: 0.038 * hs, t: 0 },
      ], { color: PAL.steelDark, group: G_METAL, skin: skH, radial: 7 });
    }
    for (const s of [1, -1]) {
      b.sphere(h.bind, s * 0.048 * hs, 0.135 * hs, 0.098 * hs, 0.033 * hs, 0.030 * hs, 0.018 * hs,
        { color: PAL.glowAmber, group: G_GLOW, skin: skH, seg: 7, rings: 4 });
    }
    // head strap
    b.lathe(xf(h.bind, 0, 0.115 * hs, 0), [
      { y: 0, rx: 0.108 * hs, rz: 0.112 * hs, t: 0 },
      { y: 0.028 * hs, rx: 0.108 * hs, rz: 0.112 * hs, t: 0 },
    ], { color: PAL.leatherDark, skin: skH, radial: 9, capTop: false, capBottom: false });
  },

  weldingGoggles(b, spec, S, style, rng) {
    const h = spec.get('head');
    const hs = (style.headScale ?? 1) * S;
    const skH = sk(spec, 'head', { rigid: true });
    b.box(xf(h.bind, 0, 0.132 * hs, 0.055 * hs), 0, 0, 0,
      0.20 * hs, 0.055 * hs, 0.10 * hs, { color: PAL.leatherDark, skin: skH });
    for (const s of [1, -1]) {
      b.lathe(xf(h.bind, s * 0.05 * hs, 0.132 * hs, 0.088 * hs, Math.PI * 0.5, 0, 0), [
        { y: 0, rx: 0.042 * hs, rz: 0.042 * hs, t: 0 },
        { y: 0.028 * hs, rx: 0.040 * hs, rz: 0.040 * hs, t: 0 },
      ], { color: PAL.brass, group: G_METAL, skin: skH, radial: 8 });
      b.lathe(xf(h.bind, s * 0.05 * hs, 0.132 * hs, 0.118 * hs, Math.PI * 0.5, 0, 0), [
        { y: 0, rx: 0.033 * hs, rz: 0.033 * hs, t: 0 },
        { y: 0.006 * hs, rx: 0.033 * hs, rz: 0.033 * hs, t: 0 },
      ], { color: PAL.glowGreen, group: G_GLOW, skin: skH, radial: 8 });
    }
  },

  mohawk(b, spec, S, style, rng) {
    const h = spec.get('head');
    const hs = (style.headScale ?? 1) * S;
    const skH = sk(spec, 'head', { rigid: true });
    const c = jitter(style.hair ?? PAL.clothRust, rng, 0.05, 0.3, 0.2).clone();
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const hgt = (0.055 + Math.sin(t * Math.PI) * 0.12) * hs;
      b.box(xf(h.bind, 0, 0.195 * hs, (t - 0.5) * 0.17 * hs), 0, hgt * 0.4, 0,
        0.028 * hs, hgt, 0.032 * hs, { color: c, skin: skH });
    }
  },

  hair(b, spec, S, style, rng) {
    const h = spec.get('head');
    const hs = (style.headScale ?? 1) * S;
    const skH = sk(spec, 'head', { rigid: true });
    const c = jitter(style.hair ?? PAL.hair, rng, 0.03, 0.2, 0.18).clone();
    // Must be *larger* than the cranium (0.097 × 0.114 × 0.107 at y 0.106) and
    // set back, or the skull pokes straight through the top of it and everyone
    // in the cast reads as bald. Pushed back so the brow and face stay clear.
    b.sphere(h.bind, 0, 0.122 * hs, -0.032 * hs, 0.106 * hs, 0.115 * hs, 0.112 * hs,
      { color: c, skin: skH, seg: 9, rings: 5 });
  },

  hood(b, spec, S, style, rng) {
    const h = spec.get('head');
    const s3 = spec.get('spine3');
    const hs = (style.headScale ?? 1) * S;
    const c = jitter(style.hoodColor ?? PAL.clothOliveDark, rng, 0.02, 0.14, 0.12).clone();
    b.lathe(xf(h.bind, 0, 0, -0.012 * hs), [
      { y: 0.02 * hs, rx: 0.128 * hs, rz: 0.132 * hs, t: 0 },
      { y: 0.13 * hs, rx: 0.126 * hs, rz: 0.130 * hs, t: 0 },
      { y: 0.215 * hs, rx: 0.085 * hs, rz: 0.09 * hs, t: 0 },
      { y: 0.265 * hs, rx: 0.02 * hs, rz: 0.022 * hs, t: 0 },
    ], { color: c, skin: sk(spec, 'head', { rigid: true }), radial: 9, capBottom: false });
    b.lathe(s3.bind, [
      { y: s3.length * 0.55, rx: 0.185 * S, rz: 0.155 * S, t: 1 },
      { y: s3.length * 1.05, rx: 0.155 * S, rz: 0.14 * S, t: 1 },
    ], { color: c, skin: sk(spec, 'spine3', { rigid: true }), radial: 9, capTop: false, capBottom: false });
  },

  potHelmet(b, spec, S, style, rng) {
    const h = spec.get('head');
    const hs = (style.headScale ?? 1) * S;
    const skH = sk(spec, 'head', { rigid: true });
    const c = jitter(PAL.steelDark, rng, 0.02, 0.12, 0.14).clone();
    b.lathe(xf(h.bind, 0, 0.10 * hs, -0.006 * hs), [
      { y: 0, rx: 0.132 * hs, rz: 0.134 * hs, t: 0 },
      { y: 0.018 * hs, rx: 0.118 * hs, rz: 0.121 * hs, t: 0 },
      { y: 0.085 * hs, rx: 0.112 * hs, rz: 0.115 * hs, t: 0 },
      { y: 0.135 * hs, rx: 0.062 * hs, rz: 0.065 * hs, t: 0 },
    ], { color: c, group: G_METAL, skin: skH, radial: 10, capBottom: false });
  },

  labCoat(b, spec, S, style, rng) {
    const pelvis = spec.get('pelvis');
    const s2 = spec.get('spine2');
    const c = jitter(PAL.clothLab, rng, 0.01, 0.05, 0.08).clone();
    b.lathe(xf(pelvis.bind, 0, 0, 0), [
      { y: 0.03 * S, rx: 0.168 * S, rz: 0.138 * S, t: 0.2 },
      { y: -0.20 * S, rx: 0.196 * S, rz: 0.162 * S, t: 0 },
      { y: -0.42 * S, rx: 0.215 * S, rz: 0.178 * S, t: 0 },
    ], { color: c, skin: sk(spec, 'pelvis', { rigid: true }), radial: 10, capTop: false, capBottom: false });
    for (const s of [1, -1]) {
      b.box(xf(s2.bind, s * 0.09 * S, 0.055 * S, 0.128 * S, 0, s * 0.2, 0), 0, 0, 0,
        0.115 * S, 0.26 * S, 0.028 * S, { color: c, skin: sk(spec, 'spine2', { rigid: true }) });
    }
  },

  apron(b, spec, S, style, rng) {
    const pelvis = spec.get('pelvis');
    const c = jitter(style.apronColor ?? PAL.canvasBag, rng, 0.02, 0.14, 0.12).clone();
    b.box(xf(pelvis.bind, 0, -0.14 * S, 0.126 * S, 0.06), 0, 0, 0,
      0.30 * S, 0.44 * S, 0.028 * S, { color: c, skin: sk(spec, 'pelvis', { rigid: true }) });
  },

  webbing(b, spec, S, style, rng) {
    const s2 = spec.get('spine2');
    const pelvis = spec.get('pelvis');
    const c = jitter(PAL.clothOliveDark, rng, 0.02, 0.12, 0.1).clone();
    for (const s of [1, -1]) {
      b.box(xf(s2.bind, s * 0.05 * S, 0.05 * S, 0.10 * S, 0, 0, s * 0.42), 0, 0, 0,
        0.055 * S, 0.34 * S, 0.10 * S, { color: c, skin: sk(spec, 'spine2', { rigid: true }) });
    }
    b.lathe(xf(pelvis.bind, 0, 0.0, 0), [
      { y: -0.03 * S, rx: 0.162 * S, rz: 0.132 * S, t: 0.1 },
      { y: 0.03 * S, rx: 0.162 * S, rz: 0.132 * S, t: 0.2 },
    ], { color: PAL.leatherDark, skin: sk(spec, 'pelvis'), radial: 10, capTop: false, capBottom: false });
    for (let i = 0; i < 3; i++) {
      const a = -0.7 + i * 0.7;
      b.box(xf(pelvis.bind, Math.sin(a) * 0.15 * S, -0.035 * S, Math.cos(a) * 0.125 * S, 0, a, 0), 0, 0, 0,
        0.08 * S, 0.09 * S, 0.055 * S, { color: c, skin: sk(spec, 'pelvis', { rigid: true }) });
    }
  },

  backpack(b, spec, S, style, rng) {
    const s2 = spec.get('spine2');
    const c = jitter(PAL.canvasBag, rng, 0.02, 0.14, 0.12).clone();
    b.box(xf(s2.bind, 0, 0.04 * S, -0.185 * S), 0, 0, 0,
      0.26 * S, 0.32 * S, 0.14 * S, { color: c, skin: sk(spec, 'spine2', { rigid: true }) });
    b.lathe(xf(s2.bind, 0, 0.21 * S, -0.18 * S, 0, 0, Math.PI * 0.5), [
      { y: -0.13 * S, rx: 0.055 * S, rz: 0.055 * S, t: 0 },
      { y: 0.13 * S, rx: 0.055 * S, rz: 0.055 * S, t: 0 },
    ], { color: PAL.clothOlive, skin: sk(spec, 'spine2', { rigid: true }), radial: 7 });
    b.box(xf(s2.bind, 0.10 * S, -0.09 * S, -0.19 * S), 0, 0, 0,
      0.07 * S, 0.09 * S, 0.07 * S, { color: PAL.steelDark, group: G_METAL, skin: sk(spec, 'spine2', { rigid: true }) });
  },

  bandolier(b, spec, S, style, rng) {
    const s2 = spec.get('spine2');
    b.box(xf(s2.bind, 0, 0.04 * S, 0.02 * S, 0, 0, 0.55), 0, 0, 0,
      0.062 * S, 0.42 * S, 0.30 * S, { color: PAL.leather, skin: sk(spec, 'spine2', { rigid: true }) });
    for (let i = 0; i < 5; i++) {
      const t = (i - 2) * 0.062 * S;
      b.lathe(xf(s2.bind, t * 1.5 + 0.03 * S, 0.045 * S + t * 2.4, 0.135 * S, Math.PI * 0.5, 0, 0), [
        { y: 0, rx: 0.014 * S, rz: 0.014 * S, t: 0 },
        { y: 0.038 * S, rx: 0.012 * S, rz: 0.012 * S, t: 0 },
      ], { color: PAL.brass, group: G_METAL, skin: sk(spec, 'spine2', { rigid: true }), radial: 6 });
    }
  },

  bracers(b, spec, S, style, rng) {
    for (const side of SIDES) {
      const fa = spec.get(`foreArm${side}`);
      b.lathe(fa.bind, [
        { y: fa.length * 0.35, rx: 0.058 * S, rz: 0.058 * S, t: 0.35 },
        { y: fa.length * 0.92, rx: 0.05 * S, rz: 0.05 * S, t: 0.92 },
      ], { color: PAL.leather, group: G_BODY, skin: sk(spec, `foreArm${side}`), radial: 7, capTop: false, capBottom: false });
    }
  },

  kneepads(b, spec, S, style, rng) {
    for (const side of SIDES) {
      const shin = spec.get(`shin${side}`);
      b.box(xf(shin.bind, 0, shin.length * 0.09, 0.062 * S), 0, 0, 0,
        0.115 * S, 0.11 * S, 0.05 * S, { color: PAL.steelDark, group: G_METAL, skin: sk(spec, `shin${side}`, { rigid: true }) });
    }
  },

  /** Torn strips of what used to be clothing. Ghoul silhouette. */
  rags(b, spec, S, style, rng) {
    const s2 = spec.get('spine2');
    const pelvis = spec.get('pelvis');
    const c = jitter(style.ragColor ?? PAL.clothOliveDark, rng, 0.03, 0.2, 0.16).clone();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rng() * 0.3;
      const len = (0.12 + rng() * 0.34) * S;
      b.box(xf(pelvis.bind, Math.sin(a) * 0.15 * S, -len * 0.5, Math.cos(a) * 0.125 * S, 0, a, 0), 0, 0, 0,
        0.085 * S, len, 0.02 * S, { color: c, skin: sk(spec, 'pelvis', { rigid: true }) });
    }
    for (let i = 0; i < 4; i++) {
      const a = -1.1 + i * 0.75;
      b.box(xf(s2.bind, Math.sin(a) * 0.17 * S, -0.02 * S, Math.cos(a) * 0.14 * S, 0, a, 0), 0, 0, 0,
        0.10 * S, 0.24 * S, 0.02 * S, { color: c, skin: sk(spec, 'spine2', { rigid: true }) });
    }
  },

  /** Raw exposed muscle patches — feral ghoul, sun-cooked. */
  ghoulLesions(b, spec, S, style, rng) {
    const parts = ['spine2', 'spine3', 'upperArmR', 'upperArmL', 'thighR', 'thighL', 'head'];
    for (const name of parts) {
      const bone = spec.get(name);
      if (!bone) continue;
      const n = 1 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2;
        const rr = (name === 'head' ? 0.10 : name.startsWith('spine') ? 0.17 : 0.075) * S;
        b.sphere(bone.bind,
          Math.sin(a) * rr * 0.92, bone.length * (0.2 + rng() * 0.6), Math.cos(a) * rr * 0.82,
          0.045 * S, 0.055 * S, 0.045 * S,
          { color: jitter(PAL.skinGhoulRaw, rng, 0.02, 0.2, 0.2).clone(), skin: sk(spec, name), seg: 6, rings: 3, t: 0.5 });
      }
    }
  },

  /** Bolted-on plate harness — brute mutant. Reads as huge from a long way off. */
  bruteHarness(b, spec, S, style, rng) {
    const s2 = spec.get('spine2');
    const s3 = spec.get('spine3');
    const m = jitter(PAL.steelDark, rng, 0.02, 0.14, 0.12).clone();
    b.box(xf(s2.bind, 0, 0.02 * S, 0.14 * S), 0, 0, 0, 0.40 * S, 0.30 * S, 0.055 * S,
      { color: m, group: G_METAL, skin: sk(spec, 'spine2', { rigid: true }) });
    b.box(xf(s2.bind, 0, 0.02 * S, -0.145 * S), 0, 0, 0, 0.42 * S, 0.34 * S, 0.05 * S,
      { color: m, group: G_METAL, skin: sk(spec, 'spine2', { rigid: true }) });
    for (const s of [1, -1]) {
      b.box(xf(s3.bind, s * 0.11 * S, 0.02 * S, 0, 0, 0, s * 0.35), 0, 0, 0,
        0.07 * S, 0.30 * S, 0.30 * S, { color: PAL.leather, skin: sk(spec, 'spine3', { rigid: true }) });
    }
    // scrap shoulder slabs
    for (const side of SIDES) {
      const ua = spec.get(`upperArm${side}`);
      b.box(xf(ua.bind, 0, 0.035 * S, 0, 0, 0, side === 'R' ? -0.25 : 0.25), 0, 0, 0,
        0.24 * S, 0.10 * S, 0.22 * S, { color: PAL.rust, group: G_METAL, skin: sk(spec, `upperArm${side}`, { rigid: true }) });
    }
  },

  /** Chunky work gloves + tool belt for settlers. */
  settlerKit(b, spec, S, style, rng) {
    const pelvis = spec.get('pelvis');
    b.lathe(pelvis.bind, [
      { y: -0.02 * S, rx: 0.163 * S, rz: 0.133 * S, t: 0.15 },
      { y: 0.032 * S, rx: 0.163 * S, rz: 0.133 * S, t: 0.25 },
    ], { color: PAL.leather, skin: sk(spec, 'pelvis'), radial: 10, capTop: false, capBottom: false });
    b.box(xf(pelvis.bind, 0.15 * S, -0.06 * S, 0.06 * S, 0, 0.5, 0), 0, 0, 0,
      0.09 * S, 0.16 * S, 0.06 * S, { color: PAL.canvasBag, skin: sk(spec, 'pelvis', { rigid: true }) });
    b.box(xf(pelvis.bind, -0.16 * S, -0.04 * S, 0.04 * S, 0, -0.4, 0), 0, 0, 0,
      0.05 * S, 0.20 * S, 0.05 * S, { color: PAL.steelDark, group: G_METAL, skin: sk(spec, 'pelvis', { rigid: true }) });
  },

  /** Wide-brim road hat — traders read as non-hostile instantly. */
  brimHat(b, spec, S, style, rng) {
    const h = spec.get('head');
    const hs = (style.headScale ?? 1) * S;
    const skH = sk(spec, 'head', { rigid: true });
    const c = jitter(PAL.clothOchre, rng, 0.02, 0.16, 0.14).clone();
    b.lathe(xf(h.bind, 0, 0.155 * hs, -0.006 * hs), [
      { y: 0, rx: 0.215 * hs, rz: 0.215 * hs, t: 0 },
      { y: 0.016 * hs, rx: 0.20 * hs, rz: 0.20 * hs, t: 0 },
      { y: 0.026 * hs, rx: 0.108 * hs, rz: 0.108 * hs, t: 0 },
      { y: 0.135 * hs, rx: 0.10 * hs, rz: 0.10 * hs, t: 0 },
      { y: 0.155 * hs, rx: 0.078 * hs, rz: 0.078 * hs, t: 0 },
    ], { color: c, skin: skH, radial: 10, capBottom: false });
    b.lathe(xf(h.bind, 0, 0.185 * hs, -0.006 * hs), [
      { y: 0, rx: 0.112 * hs, rz: 0.112 * hs, t: 0 },
      { y: 0.026 * hs, rx: 0.112 * hs, rz: 0.112 * hs, t: 0 },
    ], { color: PAL.leatherDark, skin: skH, radial: 10, capTop: false, capBottom: false });
  },

  /**
   * Skirted coat, hem to the shin or the ankle.
   *
   * The single strongest non-hostile silhouette we have: raiders are all
   * shoulders and spikes, and anything with a hem below the knee reads as
   * "civilised" from three hundred metres. `coatLength` 0.55 is a duster,
   * 0.98 is a cassock.
   */
  longCoat(b, spec, S, style, rng) {
    const pelvis = spec.get('pelvis');
    const s2 = spec.get('spine2');
    const s3 = spec.get('spine3');
    const len = (style.coatLength ?? 0.6) * S;
    const c = jitter(style.coatColor ?? PAL.clothOliveDark, rng, 0.015, 0.10, 0.10).clone();
    const dark = c.clone().multiplyScalar(0.78);
    // skirt: flares as it falls, so the hem swings clear of the boots
    b.lathe(pelvis.bind, [
      { y: 0.06 * S, rx: 0.172 * S, rz: 0.142 * S, t: 0.3 },
      { y: -0.10 * S, rx: 0.196 * S, rz: 0.162 * S, t: 0 },
      { y: -len * 0.62, rx: 0.214 * S, rz: 0.178 * S, t: 0 },
      { y: -len, rx: 0.232 * S, rz: 0.194 * S, t: 0 },
    ], { color: c, skin: sk(spec, 'pelvis', { rigid: true }), radial: 12, capTop: false, capBottom: false });
    // body of the coat over the chest, and lapels that catch the light
    b.lathe(s2.bind, [
      { y: -0.02 * S, rx: 0.186 * S, rz: 0.146 * S, t: 0 },
      { y: s2.length, rx: 0.190 * S, rz: 0.145 * S, t: 1 },
    ], { color: c, skin: sk(spec, 'spine2'), radial: 12, capTop: false, capBottom: false });
    for (const s of [1, -1]) {
      b.box(xf(s3.bind, s * 0.075 * S, -0.02 * S, 0.126 * S, 0, s * 0.30, 0), 0, 0, 0,
        0.10 * S, 0.24 * S, 0.026 * S, { color: dark, skin: sk(spec, 'spine3', { rigid: true }) });
    }
  },

  /** Low crown, narrow rolled brim. Town office, not the open road. */
  homburg(b, spec, S, style, rng) {
    const h = spec.get('head');
    const hs = (style.headScale ?? 1) * S;
    const skH = sk(spec, 'head', { rigid: true });
    const c = jitter(style.hatColor ?? 0x4a4438, rng, 0.02, 0.10, 0.10).clone();
    b.lathe(xf(h.bind, 0, 0.150 * hs, -0.004 * hs), [
      { y: 0, rx: 0.152 * hs, rz: 0.156 * hs, t: 0 },
      { y: 0.014 * hs, rx: 0.142 * hs, rz: 0.146 * hs, t: 0 },
      { y: 0.022 * hs, rx: 0.106 * hs, rz: 0.108 * hs, t: 0 },
      { y: 0.115 * hs, rx: 0.098 * hs, rz: 0.100 * hs, t: 0 },
      { y: 0.130 * hs, rx: 0.082 * hs, rz: 0.084 * hs, t: 0 },
    ], { color: c, skin: skH, radial: 10, capBottom: false });
    b.lathe(xf(h.bind, 0, 0.170 * hs, -0.004 * hs), [
      { y: 0, rx: 0.104 * hs, rz: 0.106 * hs, t: 0 },
      { y: 0.020 * hs, rx: 0.104 * hs, rz: 0.106 * hs, t: 0 },
    ], { color: PAL.leatherDark, skin: skH, radial: 10, capTop: false, capBottom: false });
  },

  /**
   * Cross-body strap, a hard case at the hip and a head mirror on the brow.
   * The mirror is two centimetres of geometry and it is the whole character.
   */
  medicalSatchel(b, spec, S, style, rng) {
    const s2 = spec.get('spine2');
    const pelvis = spec.get('pelvis');
    const h = spec.get('head');
    const hs = (style.headScale ?? 1) * S;
    const strap = jitter(PAL.leather, rng, 0.02, 0.10, 0.10).clone();
    b.box(xf(s2.bind, 0, 0.03 * S, 0.02 * S, 0, 0, -0.62), 0, 0, 0,
      0.052 * S, 0.44 * S, 0.31 * S, { color: strap, skin: sk(spec, 'spine2', { rigid: true }) });
    b.box(xf(pelvis.bind, -0.185 * S, -0.03 * S, 0.03 * S, 0, -0.35, 0), 0, 0, 0,
      0.10 * S, 0.17 * S, 0.13 * S, { color: PAL.clothLab, skin: sk(spec, 'pelvis', { rigid: true }) });
    b.box(xf(pelvis.bind, -0.185 * S, 0.045 * S, 0.03 * S, 0, -0.35, 0), 0, 0, 0,
      0.105 * S, 0.022 * S, 0.135 * S, { color: PAL.leatherDark, skin: sk(spec, 'pelvis', { rigid: true }) });
    // Head mirror, worn high on the forehead where a doctor actually wears it.
    // At brow height it reads as a blindfold, which is not the character.
    b.lathe(xf(h.bind, 0, 0.172 * hs, -0.010 * hs), [
      { y: 0, rx: 0.105 * hs, rz: 0.108 * hs, t: 0 },
      { y: 0.024 * hs, rx: 0.105 * hs, rz: 0.108 * hs, t: 0 },
    ], { color: PAL.leatherDark, skin: sk(spec, 'head', { rigid: true }), radial: 9, capTop: false, capBottom: false });
    b.lathe(xf(h.bind, 0, 0.184 * hs, 0.082 * hs, Math.PI * 0.5, 0, 0), [
      { y: 0, rx: 0.042 * hs, rz: 0.042 * hs, t: 0 },
      { y: 0.014 * hs, rx: 0.038 * hs, rz: 0.038 * hs, t: 0 },
    ], { color: PAL.chrome, group: G_METAL, skin: sk(spec, 'head', { rigid: true }), radial: 9 });
  },

  /** Two long bands hanging from the shoulders to the hem. Preacher. */
  stole(b, spec, S, style, rng) {
    const s3 = spec.get('spine3');
    const c = jitter(style.stoleColor ?? PAL.clothRust, rng, 0.02, 0.14, 0.12).clone();
    for (const s of [1, -1]) {
      b.box(xf(s3.bind, s * 0.085 * S, -0.28 * S, 0.135 * S), 0, 0, 0,
        0.072 * S, 0.78 * S, 0.020 * S, { color: c, skin: sk(spec, 'spine3', { rigid: true }) });
    }
    b.lathe(xf(s3.bind, 0, s3.length * 0.72, 0), [
      { y: 0, rx: 0.128 * S, rz: 0.118 * S, t: 1 },
      { y: 0.052 * S, rx: 0.122 * S, rz: 0.112 * S, t: 1 },
    ], { color: c, skin: sk(spec, 'spine3', { rigid: true }), radial: 10, capTop: false, capBottom: false });
  },

  /** A tall staff in the right hand. One vertical line, readable at 100m. */
  staff(b, spec, S, style, rng) {
    const hand = spec.get('handR');
    if (!hand) return;
    const skHand = sk(spec, 'handR', { rigid: true });
    const wood = jitter(style.staffColor ?? PAL.leather, rng, 0.02, 0.12, 0.12).clone();
    // The hand bone's local +Y runs *down* the arm — with the arm at rest that
    // is world-down, so the staff needs no rotation at all: it runs from
    // +0.70 (the ground, below the fist) to −1.22 (a head-height above it).
    // Rotating it into the hand's local Z, which is the intuitive thing to do,
    // lays it flat like a dropped pole.
    b.lathe(xf(hand.bind, 0.055 * S, 0, 0.04 * S), [
      { y: 0.72 * S, rx: 0.017 * S, rz: 0.017 * S, t: 0 },
      { y: -1.22 * S, rx: 0.019 * S, rz: 0.019 * S, t: 0 },
    ], { color: wood, skin: skHand, radial: 6 });
    b.lathe(xf(hand.bind, 0.055 * S, 0, 0.04 * S), [
      { y: -1.20 * S, rx: 0.040 * S, rz: 0.040 * S, t: 0 },
      { y: -1.27 * S, rx: 0.032 * S, rz: 0.032 * S, t: 0 },
    ], { color: PAL.brass, group: G_METAL, skin: skHand, radial: 8 });
  },

  /** Bakelite cans on a sprung arc. Twenty-nine years on the same mast. */
  headphones(b, spec, S, style, rng) {
    const h = spec.get('head');
    const hs = (style.headScale ?? 1) * S;
    const skH = sk(spec, 'head', { rigid: true });
    b.lathe(xf(h.bind, 0, 0.128 * hs, -0.012 * hs, 0, 0, Math.PI * 0.5), [
      { y: -0.112 * hs, rx: 0.020 * hs, rz: 0.020 * hs, t: 0 },
      { y: 0.112 * hs, rx: 0.020 * hs, rz: 0.020 * hs, t: 0 },
    ], { color: PAL.steelDark, group: G_METAL, skin: skH, radial: 6 });
    for (const s of [1, -1]) {
      b.lathe(xf(h.bind, s * 0.104 * hs, 0.092 * hs, -0.010 * hs, 0, 0, Math.PI * 0.5), [
        { y: 0, rx: 0.052 * hs, rz: 0.052 * hs, t: 0 },
        { y: s * 0.040 * hs, rx: 0.048 * hs, rz: 0.048 * hs, t: 0 },
      ], { color: PAL.rubber, skin: skH, radial: 9 });
    }
  },

  /** Chest harness carrying three spare vacuum tubes and a meter. */
  toolHarness(b, spec, S, style, rng) {
    const s2 = spec.get('spine2');
    const skT = sk(spec, 'spine2', { rigid: true });
    const web = jitter(PAL.canvasBag, rng, 0.02, 0.12, 0.10).clone();
    b.box(xf(s2.bind, 0, 0.02 * S, 0.128 * S), 0, 0, 0,
      0.30 * S, 0.16 * S, 0.036 * S, { color: web, skin: skT });
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 0.088 * S;
      b.lathe(xf(s2.bind, x, 0.055 * S, 0.150 * S), [
        { y: 0, rx: 0.026 * S, rz: 0.026 * S, t: 0 },
        { y: 0.072 * S, rx: 0.024 * S, rz: 0.024 * S, t: 0 },
      ], { color: PAL.chrome, group: G_METAL, skin: skT, radial: 7 });
      b.sphere(s2.bind, x, 0.132 * S, 0.150 * S, 0.024 * S, 0.020 * S, 0.024 * S,
        { color: PAL.glowAmber, group: G_GLOW, skin: skT, seg: 6, rings: 3 });
    }
    b.lathe(xf(s2.bind, 0.145 * S, -0.06 * S, 0.118 * S, Math.PI * 0.5, 0, 0), [
      { y: 0, rx: 0.050 * S, rz: 0.050 * S, t: 0 },
      { y: 0.028 * S, rx: 0.046 * S, rz: 0.046 * S, t: 0 },
    ], { color: PAL.brass, group: G_METAL, skin: skT, radial: 9 });
  },

  /**
   * Domestic livery for a General Atomic house unit: enamelled body band,
   * brass buttons, a bow tie under the optic and a serving tray on arm A.
   * Runs on the `eyebot` rig, so the sphere/arms/thruster are already there.
   */
  butlerLivery(b, spec, S, style, rng) {
    const body = spec.get('pelvis');
    const head = spec.get('head');
    const skB = sk(spec, 'pelvis', { rigid: true });
    const skH = sk(spec, 'head', { rigid: true });
    const livery = jitter(style.liveryColor ?? PAL.clothMaroon, rng, 0.02, 0.12, 0.10).clone();

    // waistcoat band around the lower hemisphere
    b.lathe(body.bind, [
      { y: -0.155 * S, rx: 0.244 * S, rz: 0.244 * S, t: 0 },
      { y: -0.075 * S, rx: 0.272 * S, rz: 0.272 * S, t: 0 },
    ], { color: livery, skin: skB, radial: 12, capTop: false, capBottom: false });
    for (let i = 0; i < 4; i++) {
      const a = -0.5 + i * 0.33;
      b.sphere(body.bind, Math.sin(a) * 0.268 * S, -0.115 * S, Math.cos(a) * 0.268 * S,
        0.020 * S, 0.020 * S, 0.020 * S, { color: PAL.brass, group: G_METAL, skin: skB, seg: 6, rings: 3 });
    }
    // bow tie, dead centre under the optic
    for (const s of [1, -1]) {
      b.box(xf(head.bind, s * 0.052 * S, -0.02 * S, 0.100 * S, 0, 0, s * 0.5), 0, 0, 0,
        0.062 * S, 0.056 * S, 0.026 * S, { color: livery, skin: skH });
    }
    b.sphere(head.bind, 0, -0.02 * S, 0.104 * S, 0.024 * S, 0.024 * S, 0.020 * S,
      { color: PAL.leatherDark, skin: skH, seg: 6, rings: 4 });
    // Serving tray, still held out for a family that stopped coming to dinner.
    // Authored in the *body* basis (whose +Y is world-up) but skinned to the
    // arm tip, so it stays level instead of hanging off the arm like a shield.
    const tip = spec.get('armATip');
    if (tip) {
      const skTip = sk(spec, 'armATip', { rigid: true });
      const tx = tip.pos.x, ty = tip.pos.y + 0.05 * S, tz = tip.pos.z;
      b.lathe(xf(body.bind, tx, ty, tz), [
        { y: 0, rx: 0.200 * S, rz: 0.200 * S, t: 0 },
        { y: 0.016 * S, rx: 0.210 * S, rz: 0.210 * S, t: 0 },
        { y: 0.030 * S, rx: 0.198 * S, rz: 0.198 * S, t: 0 },
      ], { color: PAL.chrome, group: G_METAL, skin: skTip, radial: 16 });
      // a domed cloche on the tray: nothing else in the wasteland has one
      b.sphere(xf(body.bind, tx, ty + 0.030 * S, tz), 0, 0, 0,
        0.125 * S, 0.100 * S, 0.125 * S,
        { color: PAL.chrome, group: G_METAL, skin: skTip, seg: 12, rings: 5 });
      b.lathe(xf(body.bind, tx, ty + 0.130 * S, tz), [
        { y: 0, rx: 0.026 * S, rz: 0.026 * S, t: 0 },
        { y: 0.034 * S, rx: 0.020 * S, rz: 0.020 * S, t: 0 },
      ], { color: PAL.brass, group: G_METAL, skin: skTip, radial: 8 });
    }
  },

  /** Shoulder-slung trade pack with lashed-on junk. */
  traderPack(b, spec, S, style, rng) {
    const s2 = spec.get('spine2');
    b.box(xf(s2.bind, 0, 0.02 * S, -0.20 * S), 0, 0, 0,
      0.30 * S, 0.36 * S, 0.16 * S, { color: PAL.canvasBag, skin: sk(spec, 'spine2', { rigid: true }) });
    for (let i = 0; i < 3; i++) {
      b.lathe(xf(s2.bind, (i - 1) * 0.10 * S, 0.235 * S, -0.20 * S), [
        { y: 0, rx: 0.036 * S, rz: 0.036 * S, t: 0 },
        { y: 0.10 * S, rx: 0.034 * S, rz: 0.034 * S, t: 0 },
      ], { color: i === 1 ? PAL.clothTurq : PAL.steel, group: i === 1 ? G_BODY : G_METAL, skin: sk(spec, 'spine2', { rigid: true }), radial: 7 });
    }
  },
};

// ------------------------------------------------------------------- exports

export function buildHumanoid(spec, style, rng) {
  const b = new SkinGeoBuilder();
  const S = spec.metrics.S;
  humanFlesh(b, spec, S, style, rng);
  for (const name of style.layers ?? []) {
    const fn = LAYERS[name];
    if (fn) fn(b, spec, S, style, rng);
  }
  return b;
}

export function buildDog(spec, style, rng) {
  const b = new SkinGeoBuilder();
  const S = spec.metrics.S;
  const fur = jitter(style.fur ?? 0x55483a, rng, 0.03, 0.2, 0.18).clone();
  const furDark = fur.clone().multiplyScalar(0.62);
  const skinC = jitter(PAL.skinGhoul, rng, 0.02, 0.15, 0.15).clone();

  const chain = ['pelvis', 'spine1', 'spine2'];
  const rr = [0.135, 0.145, 0.125];
  for (let i = 0; i < chain.length; i++) {
    const bo = spec.get(chain[i]);
    b.lathe(bo.bind, [
      { y: 0, rx: rr[i] * S, rz: rr[i] * 0.86 * S, t: 0 },
      { y: bo.length, rx: (rr[i + 1] ?? 0.11) * S, rz: (rr[i + 1] ?? 0.11) * 0.86 * S, t: 1 },
    ], { color: i === 0 ? furDark : fur, skin: sk(spec, chain[i]), radial: 8, capTop: i === chain.length - 1, capBottom: i === 0 });
  }
  const neck = spec.get('neck');
  b.limb(neck.bind, 0, neck.length, 0.095 * S, 0.082 * S,
    { color: fur, skin: sk(spec, 'neck'), radial: 7, steps: 1, capTop: false, capBottom: false });
  const head = spec.get('head');
  b.sphere(head.bind, 0, 0.055 * S, 0, 0.075 * S, 0.072 * S, 0.078 * S,
    { color: fur, skin: sk(spec, 'head', { rigid: true }), seg: 7, rings: 4 });
  b.box(xf(head.bind, 0, 0.145 * S, -0.012 * S), 0, 0, 0, 0.075 * S, 0.14 * S, 0.072 * S,
    { color: furDark, skin: sk(spec, 'head', { rigid: true }) });
  b.box(xf(head.bind, 0, 0.20 * S, -0.026 * S), 0, 0, 0, 0.05 * S, 0.05 * S, 0.03 * S,
    { color: _c.setHex(0x241c16), skin: sk(spec, 'head', { rigid: true }) });
  for (const s of [1, -1]) {
    b.box(xf(head.bind, s * 0.05 * S, 0.03 * S, 0.055 * S, 0, 0, s * 0.35), 0, 0, 0,
      0.022 * S, 0.10 * S, 0.055 * S, { color: furDark, skin: sk(spec, 'head', { rigid: true }) });
    b.sphere(head.bind, s * 0.045 * S, 0.10 * S, 0.032 * S, 0.014 * S, 0.014 * S, 0.014 * S,
      { color: PAL.glowAmber, group: G_GLOW, skin: sk(spec, 'head', { rigid: true }), seg: 5, rings: 3 });
  }
  const tail = spec.get('tail');
  b.limb(tail.bind, 0, tail.length, 0.032 * S, 0.012 * S,
    { color: furDark, skin: sk(spec, 'tail', { rigid: true }), radial: 6, steps: 2 });

  for (const side of SIDES) {
    for (const [a, c, r0, r1] of [
      [`upperArm${side}`, `foreArm${side}`, 0.055, 0.04],
      [`foreArm${side}`, `hand${side}`, 0.04, 0.03],
      [`thigh${side}`, `shin${side}`, 0.072, 0.045],
      [`shin${side}`, `foot${side}`, 0.045, 0.03],
    ]) {
      const bo = spec.get(a);
      b.limb(bo.bind, 0, bo.length, r0 * S, r1 * S,
        { color: fur, skin: sk(spec, a), radial: 6, steps: 2, capTop: false, capBottom: false });
    }
    for (const f of [`hand${side}`, `foot${side}`]) {
      const bo = spec.get(f);
      b.box(xf(bo.bind, 0, bo.length * 0.45, 0), 0, 0, 0, 0.052 * S, bo.length * 1.05, 0.05 * S,
        { color: furDark, skin: sk(spec, f, { rigid: true }) });
    }
  }
  if (style.collar !== false) {
    const n = spec.get('neck');
    b.lathe(n.bind, [
      { y: n.length * 0.25, rx: 0.10 * S, rz: 0.10 * S, t: 0.25 },
      { y: n.length * 0.5, rx: 0.10 * S, rz: 0.10 * S, t: 0.5 },
    ], { color: PAL.leatherDark, skin: sk(spec, 'neck'), radial: 8, capTop: false, capBottom: false });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.lathe(xf(n.bind, Math.sin(a) * 0.1 * S, n.length * 0.37, Math.cos(a) * 0.1 * S, -Math.cos(a) * 1.4, 0, Math.sin(a) * 1.4), [
        { y: 0, rx: 0.012 * S, rz: 0.012 * S, t: 0.37 },
        { y: 0.045 * S, rx: 0.001 * S, rz: 0.001 * S, t: 0.37 },
      ], { color: PAL.steel, group: G_METAL, skin: sk(spec, 'neck'), radial: 4 });
    }
  }
  void skinC;
  return b;
}

export function buildRoach(spec, style, rng) {
  const b = new SkinGeoBuilder();
  const S = spec.metrics.S;
  const shell = jitter(style.shell ?? 0x5a3a24, rng, 0.03, 0.25, 0.2).clone();
  const shellDark = shell.clone().multiplyScalar(0.55);

  const abd = spec.get('pelvis');
  b.sphere(abd.bind, 0, abd.length * 0.35, 0, 0.115 * S, 0.075 * S, 0.15 * S,
    { color: shellDark, group: G_METAL, skin: sk(spec, 'pelvis'), seg: 9, rings: 5, t: 0.4 });
  const thorax = spec.get('spine1');
  b.sphere(thorax.bind, 0, thorax.length * 0.4, 0, 0.10 * S, 0.07 * S, 0.115 * S,
    { color: shell, group: G_METAL, skin: sk(spec, 'spine1'), seg: 9, rings: 5, t: 0.4 });
  const head = spec.get('head');
  b.sphere(head.bind, 0, head.length * 0.4, 0, 0.062 * S, 0.05 * S, 0.07 * S,
    { color: shellDark, group: G_METAL, skin: sk(spec, 'head', { rigid: true }), seg: 7, rings: 4 });
  for (const s of [1, -1]) {
    b.sphere(head.bind, s * 0.035 * S, head.length * 0.55, 0.03 * S, 0.016 * S, 0.016 * S, 0.016 * S,
      { color: PAL.glowRed, group: G_GLOW, skin: sk(spec, 'head', { rigid: true }), seg: 5, rings: 3 });
  }
  for (const n of ['antennaR', 'antennaL']) {
    const bo = spec.get(n);
    b.limb(bo.bind, 0, bo.length, 0.010 * S, 0.002 * S,
      { color: shellDark, skin: sk(spec, n, { rigid: true }), radial: 4, steps: 1 });
  }
  for (const s of SIDES) {
    for (let k = 0; k < 3; k++) {
      const bo = spec.get(`leg${s}${k}`);
      b.limb(bo.bind, 0, bo.length, 0.016 * S, 0.004 * S,
        { color: shellDark, skin: sk(spec, `leg${s}${k}`, { rigid: true }), radial: 4, steps: 1 });
    }
  }
  return b;
}

export function buildEyebot(spec, style, rng) {
  const b = new SkinGeoBuilder();
  const S = spec.metrics.S;
  const body = spec.get('pelvis');
  const shell = jitter(style.shell ?? PAL.chrome, rng, 0.01, 0.08, 0.1).clone();
  const trim = jitter(style.trim ?? PAL.clothTurq, rng, 0.02, 0.14, 0.12).clone();
  const skB = sk(spec, 'pelvis', { rigid: true });

  b.sphere(body.bind, 0, 0, 0, 0.27 * S, 0.26 * S, 0.27 * S,
    { color: shell, group: G_METAL, skin: skB, seg: 12, rings: 8 });
  // riveted equator band + turquoise trim: pure appliance-era styling
  b.lathe(body.bind, [
    { y: -0.035 * S, rx: 0.278 * S, rz: 0.278 * S, t: 0 },
    { y: 0.035 * S, rx: 0.278 * S, rz: 0.278 * S, t: 0 },
  ], { color: trim, group: G_METAL, skin: skB, radial: 12, capTop: false, capBottom: false });
  b.lathe(body.bind, [
    { y: 0.16 * S, rx: 0.20 * S, rz: 0.20 * S, t: 0 },
    { y: 0.185 * S, rx: 0.20 * S, rz: 0.20 * S, t: 0 },
  ], { color: PAL.brass, group: G_METAL, skin: skB, radial: 12, capTop: false, capBottom: false });

  // dial gauge cluster on the flank — no screens in 1957
  for (const s of [1, -1]) {
    b.lathe(xf(body.bind, s * 0.20 * S, 0.06 * S, 0.14 * S, Math.PI * 0.5, 0, 0), [
      { y: 0, rx: 0.062 * S, rz: 0.062 * S, t: 0 },
      { y: 0.03 * S, rx: 0.058 * S, rz: 0.058 * S, t: 0 },
    ], { color: PAL.brass, group: G_METAL, skin: skB, radial: 9 });
    b.lathe(xf(body.bind, s * 0.20 * S, 0.06 * S, 0.148 * S, Math.PI * 0.5, 0, 0), [
      { y: 0.026 * S, rx: 0.044 * S, rz: 0.044 * S, t: 0 },
      { y: 0.032 * S, rx: 0.044 * S, rz: 0.044 * S, t: 0 },
    ], { color: PAL.glowGreen, group: G_GLOW, skin: skB, radial: 9 });
  }

  // optic
  const head = spec.get('head');
  b.lathe(xf(head.bind, 0, 0, 0, Math.PI * 0.5, 0, 0), [
    { y: 0.14 * S, rx: 0.105 * S, rz: 0.105 * S, t: 0 },
    { y: 0.20 * S, rx: 0.095 * S, rz: 0.095 * S, t: 0 },
  ], { color: PAL.steelDark, group: G_METAL, skin: sk(spec, 'head', { rigid: true }), radial: 10 });
  b.sphere(xf(head.bind, 0, 0.20 * S, 0), 0, 0, 0, 0.072 * S, 0.072 * S, 0.05 * S,
    { color: style.eye ?? PAL.glowAmber, group: G_GLOW, skin: sk(spec, 'head', { rigid: true }), seg: 9, rings: 5 });

  // thruster bell + wash
  const th = spec.get('thruster');
  b.lathe(th.bind, [
    { y: 0, rx: 0.10 * S, rz: 0.10 * S, t: 0 },
    { y: 0.14 * S, rx: 0.16 * S, rz: 0.16 * S, t: 0 },
  ], { color: PAL.steelDark, group: G_METAL, skin: sk(spec, 'thruster', { rigid: true }), radial: 10, capTop: false });
  b.lathe(th.bind, [
    { y: 0.13 * S, rx: 0.135 * S, rz: 0.135 * S, t: 0 },
    { y: 0.30 * S, rx: 0.02 * S, rz: 0.02 * S, t: 0 },
  ], { color: PAL.glowBlue, group: G_GLOW, skin: sk(spec, 'thruster', { rigid: true }), radial: 9, capTop: false, capBottom: false });

  for (const n of ['armA', 'armB', 'armC']) {
    const a = spec.get(n);
    const tip = spec.get(`${n}Tip`);
    b.limb(a.bind, 0, a.length, 0.038 * S, 0.030 * S,
      { color: PAL.steel, group: G_METAL, skin: sk(spec, n), radial: 6, steps: 1 });
    b.limb(tip.bind, 0, tip.length * 0.8, 0.030 * S, 0.020 * S,
      { color: PAL.steel, group: G_METAL, skin: sk(spec, `${n}Tip`, { rigid: true }), radial: 6, steps: 1 });
    b.box(xf(tip.bind, 0, tip.length * 0.86, 0), 0, 0, 0, 0.06 * S, 0.07 * S, 0.05 * S,
      { color: PAL.rust, group: G_METAL, skin: sk(spec, `${n}Tip`, { rigid: true }) });
  }

  // antenna whip
  b.limb(xf(body.bind, 0, 0.24 * S, 0), 0, 0.30 * S, 0.010 * S, 0.003 * S,
    { color: PAL.steel, group: G_METAL, skin: skB, radial: 4, steps: 1 });

  // robots take wardrobe layers too — that is what makes a domestic unit read
  // as a butler rather than a patrol drone
  for (const name of style.layers ?? []) {
    const fn = LAYERS[name];
    if (fn) fn(b, spec, S, style, rng);
  }
  return b;
}

export function buildTurret(spec, style, rng) {
  const b = new SkinGeoBuilder();
  const S = spec.metrics.S;
  const base = spec.get('pelvis');
  const yoke = spec.get('spine1');
  const head = spec.get('head');
  const shell = jitter(style.shell ?? PAL.steelDark, rng, 0.02, 0.12, 0.12).clone();

  b.lathe(base.bind, [
    { y: 0, rx: 0.34 * S, rz: 0.34 * S, t: 0 },
    { y: 0.06 * S, rx: 0.30 * S, rz: 0.30 * S, t: 0 },
    { y: 0.30 * S, rx: 0.24 * S, rz: 0.24 * S, t: 0.6 },
    { y: 0.38 * S, rx: 0.20 * S, rz: 0.20 * S, t: 1 },
  ], { color: shell, group: G_METAL, skin: sk(spec, 'pelvis'), radial: 12 });
  b.lathe(base.bind, [
    { y: 0.14 * S, rx: 0.315 * S, rz: 0.315 * S, t: 0.3 },
    { y: 0.19 * S, rx: 0.315 * S, rz: 0.315 * S, t: 0.4 },
  ], { color: PAL.clothTurq, group: G_METAL, skin: sk(spec, 'pelvis'), radial: 12, capTop: false, capBottom: false });

  b.lathe(yoke.bind, [
    { y: 0, rx: 0.16 * S, rz: 0.16 * S, t: 0 },
    { y: yoke.length * 0.8, rx: 0.13 * S, rz: 0.13 * S, t: 0.8 },
  ], { color: shell, group: G_METAL, skin: sk(spec, 'spine1'), radial: 9, capTop: false });

  b.box(head.bind, 0, 0, 0.02 * S, 0.34 * S, 0.24 * S, 0.30 * S,
    { color: shell, group: G_METAL, skin: sk(spec, 'head', { rigid: true }) });
  b.lathe(xf(head.bind, 0, 0.02 * S, 0.16 * S, Math.PI * 0.5, 0, 0), [
    { y: 0, rx: 0.075 * S, rz: 0.075 * S, t: 0 },
    { y: 0.03 * S, rx: 0.07 * S, rz: 0.07 * S, t: 0 },
  ], { color: PAL.brass, group: G_METAL, skin: sk(spec, 'head', { rigid: true }), radial: 9 });
  b.lathe(xf(head.bind, 0, 0.02 * S, 0.172 * S, Math.PI * 0.5, 0, 0), [
    { y: 0.024 * S, rx: 0.05 * S, rz: 0.05 * S, t: 0 },
    { y: 0.03 * S, rx: 0.05 * S, rz: 0.05 * S, t: 0 },
  ], { color: PAL.glowRed, group: G_GLOW, skin: sk(spec, 'head', { rigid: true }), radial: 9 });

  for (const n of ['barrelR', 'barrelL']) {
    const bo = spec.get(n);
    b.limb(bo.bind, -0.05 * S, bo.length, 0.05 * S, 0.032 * S,
      { color: PAL.steel, group: G_METAL, skin: sk(spec, n, { rigid: true }), radial: 8, steps: 2 });
    b.lathe(xf(bo.bind, 0, bo.length * 0.35, 0), [
      { y: 0, rx: 0.058 * S, rz: 0.058 * S, t: 0 },
      { y: 0.05 * S, rx: 0.058 * S, rz: 0.058 * S, t: 0 },
    ], { color: PAL.rust, group: G_METAL, skin: sk(spec, n, { rigid: true }), radial: 8, capTop: false, capBottom: false });
  }
  return b;
}

export { LAYERS };

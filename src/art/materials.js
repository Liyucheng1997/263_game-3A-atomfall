import * as THREE from 'three';
import { PALETTE_HEX as P } from './palette.js';
import {
  Field, fbmTile, warpedTile, worleyTile, crackTile, stripeTile, brickTile,
  plankTile, dotTile, streakTile, scratchTile, gradientTile, makeGrunge, clamp,
} from './TextureForge.js';

/**
 * ATOMFALL material library.
 *
 * Every entry is a *recipe*, not a texture. The forge runs it on first request
 * and caches the resulting texture set, so boot stays cheap and unused
 * surfaces cost nothing.
 *
 * Two rules every recipe obeys:
 *
 *  - **Roughness carries the story.** Roughness is never uniform and never
 *    plain noise. It changes because something happened: a hand polished it,
 *    dust settled on it, oil pooled in it, the sun chalked it, rust ate it.
 *  - **Texel density is budgeted.** `tile` is how many metres of world one UV
 *    tile covers. The project sits around 200-450 texels per metre: terrain at
 *    4 m, architecture at 1.2-3 m, props at 0.6-1.5 m. Use
 *    `art.materialForSize(id, w, h)` and a 4 m wall will not look softer than
 *    a 0.4 m crate.
 */

// ---------------------------------------------------------------------------
// shared recipe helpers
// ---------------------------------------------------------------------------

/**
 * Wood grain: stretched fBm turned into growth rings, with knots that the
 * rings genuinely bend around (the ring phase is displaced by the knot field,
 * not just darkened over the top).
 */
function woodGrain(n, { seed = 1, along = 'y', rings = 16, knots = 2, knotStrength = 2.4 } = {}) {
  const sx = along === 'y' ? 1 : 0.07;
  const sy = along === 'y' ? 0.07 : 1;
  const base = fbmTile(n, { seed, freq: 5, octaves: 4 }).stretch(sx, sy);
  const knot = knots > 0
    ? dotTile(n, { seed: seed + 71, count: knots, radius: n * 0.075, radiusJitter: 0.5, falloff: 1.1 })
    : Field.filled(n, 0);
  const phase = base.clone().addScaled(knot, knotStrength);
  const ring = phase.clone().map((v) => {
    const t = (v * rings) % 1;
    return Math.abs((t < 0 ? t + 1 : t) * 2 - 1);
  });
  const hard = ring.clone().pow(2.4);
  const fibre = fbmTile(n, { seed: seed + 903, freq: 44, octaves: 2 }).stretch(sx * 0.4 + 0.02, sy * 0.4 + 0.02);
  return { base, ring, hard, knot, fibre };
}

/** Plain woven cloth: warp over weft, with the crossing points standing proud. */
function weave(n, { threads = 46, seed = 1 } = {}) {
  const per = Math.max(2, n / threads);
  const warp = stripeTile(n, { axis: 'x', period: per, profile: 'tri' });
  const weft = stripeTile(n, { axis: 'y', period: per, profile: 'tri' });
  const over = stripeTile(n, { axis: 'x', period: per * 2, profile: 'square', duty: 0.5, soft: 0.2 });
  const cloth = warp.clone().maskedLerp(weft, over);
  const slub = fbmTile(n, { seed: seed + 12, freq: 9, octaves: 3 }).scaleBias(0.3, 0.72);
  return cloth.mul(slub);
}

// ---------------------------------------------------------------------------
// the library
// ---------------------------------------------------------------------------

export const MATERIAL_DEFS = {

  // ======================================================== metals ==========

  rusted_steel: {
    label: 'Rusted sheet steel',
    tile: 2.0, normalScale: 1.0, aoIntensity: 1.0,
    notes: 'Structural steel two decades past its last coat of paint.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const plate = fbmTile(n, { seed: s + 1, freq: 3, octaves: 4 });
      const rust = warpedTile(n, { seed: s + 2, freq: 4, octaves: 5, warp: 18 * K });
      const rustMask = rust.clone().smoothstep(0.36, 0.64);
      const tone = fbmTile(n, { seed: s + 3, freq: 9, octaves: 4 });
      const pit = worleyTile(n, { seed: s + 4, cells: 14, mode: 'f1' }).invert().pow(2.4);
      const brush = fbmTile(n, { seed: s + 5, freq: 30, octaves: 2 }).stretch(0.22, 1);
      const rivets = dotTile(n, { seed: s + 6, grid: 4, radius: 8 * K, radiusJitter: 0.15, falloff: 1.5 });
      const bolts = rivets.pts.map((p) => [p[0], p[1] + 9 * K]);
      const bleed = makeGrunge({ n, seed: s + 7, type: 'rustBleed', points: bolts });
      const scratch = scratchTile(n, { seed: s + 8, count: 44, angle: 0.25, length: 0.22, width: 1.1 * K });

      b.base(P.steelBase);
      b.mulLuma(plate, 0.8, 1.14);
      b.mixColorVaried(rustMask, P.rustDeep, P.rustBloom, tone, 1);
      b.mixColorVaried(bleed, P.rustBleed, P.rustOrange, tone, 0.95);
      b.mixColor(pit.clone().mul(0.6), P.rustDeep, 1);
      b.mixColor(scratch, P.steelBright, 0.7);
      b.mixColor(rivets, P.gunmetal, 0.5);

      b.roughness(brush, 0.44, 0.58);        // rolled steel, faintly directional
      b.roughMix(rustMask, 0.95, 1);         // oxide is dead matte
      b.roughMix(bleed, 0.88, 0.85);
      b.roughMix(pit, 0.86, 0.7);
      b.roughMix(scratch, 0.28, 0.8);        // fresh abrasion is bright

      b.metalFlat(1);
      b.metalMix(rustMask, 0.12, 1);         // rust is a ceramic, not a metal
      b.metalMix(bleed, 0.3, 0.75);

      b.addHeight(plate, 0.05);
      b.addHeight(rustMask.clone().mul(tone), 0.1);
      b.subHeight(pit, 0.14);
      b.addHeight(rivets, 0.3);
      b.subHeight(scratch, 0.04);
      b.normalStrength = 1.4; b.aoStrength = 1.7;
    },
  },

  painted_steel_faded: {
    label: 'Painted steel, faded and peeling',
    tile: 2.0, normalScale: 0.9,
    notes: 'Olive drab over red-oxide primer. Peels, chalks, rusts from bolts.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const peel = makeGrunge({ n, seed: s + 1, type: 'peel', scale: 2.6 });
      const peelDeep = peel.clone().mul(makeGrunge({ n, seed: s + 11, type: 'peel', scale: 4.2 })).smoothstep(0.35, 0.8);
      const chalk = makeGrunge({ n, seed: s + 2, type: 'chalk', amount: 0.85 });
      const grime = fbmTile(n, { seed: s + 3, freq: 7, octaves: 4 });
      const bolts = dotTile(n, { seed: s + 4, grid: 3, radius: 7 * K, radiusJitter: 0.1, falloff: 1.6 });
      const bleed = makeGrunge({ n, seed: s + 5, type: 'rustBleed', points: bolts.pts.map((p) => [p[0], p[1] + 8 * K]) });
      const scratch = scratchTile(n, { seed: s + 6, count: 34, angle: 0.1, angleJitter: 1.4, length: 0.18, width: 1.2 * K });
      const dust = makeGrunge({ n, seed: s + 7, type: 'dust', amount: 0.55 });

      b.base(P.oliveDrab);
      b.mulLuma(grime, 0.86, 1.1);
      b.mixColor(chalk, P.oliveLight, 0.55);
      b.desaturate(chalk, 0.45);                       // UV kills the pigment
      b.mixColor(peel, P.primerOxide, 0.85);           // primer under the paint
      b.mixColor(peelDeep, P.steelBase, 0.9);          // bare metal under that
      b.mixColorVaried(bleed, P.rustBleed, P.rustBloom, grime, 0.9);
      b.mixColor(bolts, P.gunmetal, 0.6);
      b.mixColor(scratch, P.steelBright, 0.4);
      b.mixColor(dust, P.dustPale, 0.22);

      b.roughFlat(0.55);                               // enamel, but tired
      b.roughMix(chalk, 0.9, 0.9);                     // chalked paint is flat
      b.roughMix(peel, 0.85, 1);
      b.roughMix(peelDeep, 0.5, 1);
      b.roughMix(bleed, 0.92, 0.9);
      b.roughMix(dust, 0.95, 0.5);
      b.roughMix(scratch, 0.35, 0.6);

      b.metalFlat(0);
      b.metalMix(peelDeep, 1, 0.9);
      b.metalMix(scratch, 1, 0.4);

      b.addHeight(grime, 0.04);
      b.subHeight(peel, 0.09);
      b.subHeight(peelDeep, 0.07);
      b.addHeight(bolts, 0.32);
      b.subHeight(scratch, 0.05);
      b.normalStrength = 1.3; b.aoStrength = 1.6;
    },
  },

  galvanised_corrugated: {
    label: 'Galvanised corrugated sheet',
    tile: 2.5, normalScale: 1.1,
    notes: 'Barn and shack roofing. Spangled zinc, rust in the valleys.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const corr = stripeTile(n, { axis: 'x', period: n / 7, profile: 'sine' });
      const valley = corr.clone().invert().pow(2.0);
      const spangle = worleyTile(n, { seed: s + 1, cells: 12, mode: 'id' });
      const zincGrain = fbmTile(n, { seed: s + 2, freq: 20, octaves: 2 });
      const water = makeGrunge({ n, seed: s + 3, type: 'water', amount: 0.9 });
      const rust = makeGrunge({ n, seed: s + 4, type: 'rust', amount: 1, scale: 1.4 }).mul(valley.clone().scaleBias(0.75, 0.35));
      const bolts = dotTile(n, { seed: s + 5, grid: 5, radius: 5.5 * K, radiusJitter: 0.1, falloff: 1.8 })
        .mul(corr.clone().smoothstep(0.6, 0.95));       // fixings go through the ridges
      const bleed = makeGrunge({ n, seed: s + 6, type: 'rustBleed', points: bolts.pts.map((p) => [p[0], p[1] + 7 * K]) });
      const dents = warpedTile(n, { seed: s + 7, freq: 5, octaves: 3, warp: 14 * K });

      b.base(P.steelBright);
      b.mulLuma(spangle, 0.86, 1.06);                   // zinc crystal spangle
      b.mulLuma(zincGrain, 0.94, 1.05);
      b.mulLuma(corr, 0.9, 1.05);
      b.mixColor(water.clone().mul(valley), P.ashGrey, 0.45);
      b.mixColorVaried(rust, P.rustDeep, P.rustOrange, zincGrain, 0.95);
      b.mixColorVaried(bleed, P.rustBleed, P.rustBloom, zincGrain, 0.85);
      b.mixColor(bolts, P.gunmetal, 0.7);

      b.roughness(spangle, 0.34, 0.5);
      b.roughMix(valley, 0.62, 0.5);                    // valleys hold dirt
      b.roughMix(water, 0.72, 0.6);
      b.roughMix(rust, 0.95, 1);
      b.roughMix(bleed, 0.9, 0.85);

      b.metalFlat(1);
      b.metalMix(rust, 0.1, 1);
      b.metalMix(bleed, 0.3, 0.8);

      b.addHeight(corr, 0.55);
      b.addHeight(dents, 0.05);
      b.addHeight(bolts, 0.16);
      b.subHeight(rust.clone().mul(0.5), 0.06);
      b.normalStrength = 1.6; b.aoStrength = 1.3;
    },
  },

  chrome_pitted: {
    label: 'Pitted show chrome',
    tile: 1.0, normalScale: 0.7, envMapIntensity: 1.3,
    notes: 'Tailfin and bumper chrome. Still bright, but the plating is going.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const pit = dotTile(n, { seed: s + 1, count: Math.round(340 * K * K), radius: 2.6 * K, radiusJitter: 1.1, falloff: 1.2 });
      const pitHalo = dotTile(n, { seed: s + 1, count: Math.round(340 * K * K), radius: 7 * K, radiusJitter: 1.1, falloff: 3.2 });
      const tarnish = warpedTile(n, { seed: s + 2, freq: 4, octaves: 4, warp: 16 * K }).smoothstep(0.52, 0.82);
      const swirl = scratchTile(n, { seed: s + 3, count: 90, angle: 0, angleJitter: 0.25, length: 0.5, width: 0.9 * K, depth: 0.5, curve: 0.6 });
      const haze = fbmTile(n, { seed: s + 4, freq: 12, octaves: 3 });

      b.base(P.chromeBase);
      b.mulLuma(haze, 0.95, 1.06);
      b.mixColor(tarnish, P.brassDull, 0.28);           // plating going yellow
      b.mixColor(pitHalo.clone().mul(0.5), P.rustOrange, 0.5);
      b.mixColor(pit, P.rustDeep, 0.8);
      b.mixColor(swirl, P.chromeHot, 0.25);

      b.roughFlat(0.08);                                // show chrome
      b.roughMix(swirl, 0.22, 0.8);                     // wash swirls
      b.roughMix(tarnish, 0.4, 0.8);
      b.roughMix(pitHalo, 0.55, 0.7);
      b.roughMix(pit, 0.85, 1);

      b.metalFlat(1);
      b.metalMix(pit, 0.25, 0.9);

      b.subHeight(pit, 0.4);
      b.subHeight(swirl, 0.02);
      b.addHeight(haze, 0.02);
      b.normalStrength = 1.1; b.aoStrength = 1.4;
    },
  },

  vault_steel: {
    label: 'Vault-Cor riveted plate',
    tile: 2.5, normalScale: 1.0, envMapIntensity: 1.35,
    notes: 'Heavy shelter plate. Panel seams, rivet rows, polished at hand height.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const panels = brickTile(n, { rows: 3, cols: 2, mortar: 0.02, jitter: 0.06, seed: s + 1 });
      const seam = panels.mortar.clone().smoothstep(0.25, 0.8);
      const rivets = dotTile(n, { seed: s + 2, grid: 12, radius: 4.2 * K, radiusJitter: 0.06, falloff: 1.7 })
        .mul(seam.clone().blur(4 * K, 1).smoothstep(0.12, 0.5));   // rivets follow the seams
      const brushed = fbmTile(n, { seed: s + 3, freq: 34, octaves: 2 }).stretch(0.15, 1);
      const wear = gradientTile(n, { axis: 'y', from: 0.1, to: 1, power: 2.2 })
        .mul(fbmTile(n, { seed: s + 4, freq: 4, octaves: 3 }).scaleBias(0.7, 0.4));
      const grime = makeGrunge({ n, seed: s + 5, type: 'dust', amount: 0.7 });
      const bleed = makeGrunge({ n, seed: s + 6, type: 'rustBleed', points: rivets.pts.slice(0, 40).map((p) => [p[0], p[1] + 6 * K]), amount: 0.5 });
      const paintNo = fbmTile(n, { seed: s + 7, freq: 5, octaves: 4 }).smoothstep(0.62, 0.86);

      b.base(P.steelBase);
      b.mulLuma(brushed, 0.9, 1.14);
      b.mulLuma(panels.id, 0.94, 1.08);                 // panels are never one tone
      b.mixColor(seam, P.dieselDeep, 0.7);
      b.mixColor(paintNo, P.dieselBlue, 0.38);          // remnants of shelter blue
      b.mixColor(grime.clone().mul(seam.clone().scaleBias(0.7, 0.4)), P.soot, 0.4);
      b.mixColorVaried(bleed, P.rustBleed, P.rustOrange, brushed, 0.7);
      b.mixColor(rivets, P.steelBright, 0.35);
      b.mixColor(wear, P.chromeBase, 0.3);              // hands and shoulders

      b.roughness(brushed, 0.4, 0.55);
      b.roughMix(wear, 0.24, 0.85);                     // polished where bodies pass
      b.roughMix(seam, 0.8, 0.9);                       // dirt packs into the joint
      b.roughMix(grime, 0.9, 0.5);
      b.roughMix(bleed, 0.92, 0.8);
      b.roughMix(paintNo, 0.62, 0.7);

      b.metalFlat(1);
      b.metalMix(paintNo, 0.1, 0.8);
      b.metalMix(bleed, 0.35, 0.7);

      b.addHeight(brushed, 0.03);
      b.subHeight(seam, 0.3);
      b.addHeight(rivets, 0.45);
      b.addHeight(panels.id.clone().scaleBias(0.06, 0), 1);
      b.normalStrength = 1.5; b.aoStrength = 1.9;
    },
  },

  copper_verdigris: {
    label: 'Copper with verdigris',
    tile: 1.5, normalScale: 0.9,
    notes: 'Roof flashing and bus bar. Green runs downward out of the pits.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const patina = warpedTile(n, { seed: s + 1, freq: 3, octaves: 5, warp: 20 * K });
      const green = patina.clone().smoothstep(0.42, 0.66);
      const run = streakTile(n, { seed: s + 2, count: 20, dir: [0, 1], length: 0.5, width: 4 * K, taper: 1.1 });
      const tarnish = patina.clone().smoothstep(0.24, 0.5);
      const pit = worleyTile(n, { seed: s + 3, cells: 16, mode: 'f1' }).invert().pow(2.6);
      const hammer = fbmTile(n, { seed: s + 4, freq: 16, octaves: 2 });
      const crust = fbmTile(n, { seed: s + 5, freq: 22, octaves: 2 });

      b.base(P.copperBase);
      b.mulLuma(hammer, 0.88, 1.12);
      b.mixColor(tarnish, P.woodDeep, 0.6);             // brown transitional oxide
      b.mixColorVaried(green, P.verdigris, P.verdigrisPale, crust, 1);
      b.mixColorVaried(run.clone().mul(0.9), P.verdigris, P.verdigrisPale, crust, 0.85);
      b.mixColor(pit, P.rustDeep, 0.5);

      b.roughness(hammer, 0.42, 0.56);                  // rolled copper
      b.roughMix(tarnish, 0.7, 0.8);
      b.roughMix(green, 0.94, 1);                       // verdigris is powder
      b.roughMix(run, 0.9, 0.8);

      b.metalFlat(1);
      b.metalMix(green, 0.05, 1);                       // the patina is not metal
      b.metalMix(run, 0.15, 0.85);
      b.metalMix(tarnish, 0.75, 0.6);

      b.addHeight(hammer, 0.05);
      b.addHeight(green.clone().mul(crust), 0.12);
      b.subHeight(pit, 0.12);
      b.normalStrength = 1.3; b.aoStrength = 1.6;
    },
  },

  // ================================================== masonry / ground ======

  concrete_cracked: {
    label: 'Cracked cast concrete',
    tile: 3.0, hero: true, normalScale: 1.0,
    notes: 'Board-formed concrete. Aggregate, form lines, rebar rust, cracks.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const blotch = warpedTile(n, { seed: s + 1, freq: 3, octaves: 5, warp: 22 * K });
      const aggregate = dotTile(n, { seed: s + 2, count: Math.round(900 * K * K), radius: 3.4 * K, radiusJitter: 1.2, falloff: 1.6 });
      const fines = fbmTile(n, { seed: s + 3, freq: 30, octaves: 2 });
      const form = stripeTile(n, { axis: 'y', period: n / 6, profile: 'square', duty: 0.97, soft: 0.02 }).invert();
      const cracks = crackTile(n, { seed: s + 4, cells: 6, width: 0.045, warp: 10 * K, octaves: 2 });
      const hair = crackTile(n, { seed: s + 5, cells: 16, width: 0.02, warp: 6 * K }).mul(0.5);
      const spall = dotTile(n, { seed: s + 6, count: Math.round(10 * K * K), radius: 16 * K, radiusJitter: 0.9, falloff: 0.8 }).smoothstep(0.3, 0.6);
      const rebar = streakTile(n, { seed: s + 7, count: 8, dir: [0, 1], length: 0.3, width: 3 * K, taper: 1.5 }).mul(spall.clone().blur(6 * K, 1).scaleBias(2, 0.05).clamp01());
      const dust = makeGrunge({ n, seed: s + 8, type: 'dust', amount: 0.8 });
      const salt = makeGrunge({ n, seed: s + 9, type: 'salt', amount: 0.6 });

      b.base(P.concreteGrey);
      b.mulLuma(blotch, 0.82, 1.12);                    // pour variation
      b.mulLuma(fines, 0.94, 1.06);
      b.mixColor(aggregate.clone().mul(0.7), P.concreteLight, 0.45);
      b.mixColor(form, P.concreteDark, 0.28);
      b.mixColor(spall, P.concreteDark, 0.5);
      b.mixColorVaried(rebar, P.rustBleed, P.rustOrange, fines, 0.8);
      b.mixColor(cracks, P.concreteDark, 0.85);
      b.mixColor(hair, P.concreteDark, 0.5);
      b.mixColor(salt, P.boneWhite, 0.4);
      b.mixColor(dust, P.dustPale, 0.18);

      b.roughFlat(0.9);                                 // concrete is never glossy
      b.roughMix(aggregate, 0.78, 0.6);                 // exposed stone is smoother
      b.roughMix(cracks, 0.99, 1);
      b.roughMix(salt, 0.99, 0.8);
      b.roughMix(dust, 0.96, 0.5);
      b.metalFlat(0);

      b.addHeight(blotch, 0.05);
      b.addHeight(aggregate, 0.09);
      b.addHeight(fines, 0.03);
      b.subHeight(form, 0.06);
      b.subHeight(cracks, 0.4);
      b.subHeight(hair, 0.16);
      b.subHeight(spall, 0.22);
      b.normalStrength = 1.5; b.aoStrength = 2.0;
    },
  },

  concrete_stained: {
    label: 'Water-stained concrete',
    tile: 3.0, normalScale: 0.85,
    notes: 'Underpass and stairwell concrete. Runs, soot, mould, efflorescence.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const blotch = warpedTile(n, { seed: s + 1, freq: 3, octaves: 5, warp: 20 * K });
      const fines = fbmTile(n, { seed: s + 2, freq: 28, octaves: 2 });
      const water = makeGrunge({ n, seed: s + 3, type: 'water', amount: 1 });
      const soot = makeGrunge({ n, seed: s + 4, type: 'soot', amount: 0.75 });
      const mould = makeGrunge({ n, seed: s + 5, type: 'mould', amount: 0.8 });
      const salt = makeGrunge({ n, seed: s + 6, type: 'salt', amount: 0.9 });
      const hair = crackTile(n, { seed: s + 7, cells: 12, width: 0.022, warp: 8 * K });
      const drip = streakTile(n, { seed: s + 8, count: 10, dir: [0, 1], length: 0.85, width: 2.2 * K, taper: 0.5 });

      b.base(P.concreteGrey);
      b.mulLuma(blotch, 0.8, 1.1);
      b.mulLuma(fines, 0.95, 1.05);
      b.mixColor(water, P.concreteDark, 0.5);
      b.mixColor(drip, P.dustDark, 0.55);
      b.mixColor(soot, P.soot, 0.6);
      b.mixColor(mould, P.mossGreen, 0.5);
      b.mixColor(salt, P.boneWhite, 0.65);
      b.mixColor(hair, P.concreteDark, 0.55);
      b.desaturate(soot, 0.4);

      b.roughFlat(0.92);
      b.roughMix(water, 0.74, 0.7);                     // wet-then-dry leaves a sheen
      b.roughMix(drip, 0.66, 0.7);
      b.roughMix(salt, 0.99, 0.9);
      b.roughMix(mould, 0.97, 0.8);
      b.metalFlat(0);

      b.addHeight(blotch, 0.05);
      b.addHeight(fines, 0.035);
      b.addHeight(salt, 0.07);
      b.subHeight(hair, 0.2);
      b.subHeight(water.clone().mul(0.4), 0.03);
      b.normalStrength = 1.2; b.aoStrength = 1.7;
    },
  },

  brick_scorched: {
    label: 'Scorched brick',
    tile: 1.35, normalScale: 1.15,
    notes: '75 mm courses. Blast-blackened on one side, spalled, salted.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const B = brickTile(n, { rows: 16, cols: 6, mortar: 0.055, jitter: 0.22, seed: s + 1 });
      const mortarM = B.mortar.clone().smoothstep(0.3, 0.85);
      const grit = fbmTile(n, { seed: s + 2, freq: 34, octaves: 2 });
      const face = fbmTile(n, { seed: s + 3, freq: 18, octaves: 3 });
      const scorch = makeGrunge({ n, seed: s + 4, type: 'soot', amount: 1 });
      const spall = dotTile(n, { seed: s + 5, count: Math.round(26 * K * K), radius: 9 * K, radiusJitter: 1.0, falloff: 0.9 })
        .smoothstep(0.25, 0.55).mul(mortarM.clone().invert());
      const salt = makeGrunge({ n, seed: s + 6, type: 'salt', amount: 0.7 }).mul(mortarM.clone().scaleBias(0.7, 0.4));
      const mould = makeGrunge({ n, seed: s + 7, type: 'mould', amount: 0.6 });

      b.base(P.brickRed);
      b.mulLuma(B.id, 0.74, 1.2);                       // every brick fires differently
      b.mulLuma(face, 0.9, 1.08);
      b.mixColor(B.id.clone().smoothstep(0.82, 1), P.brickPale, 0.55);
      b.mixColor(mortarM, P.mortarGrey, 0.95);
      b.mulLuma(grit, 0.93, 1.07);
      b.mixColor(spall, P.clayRed, 0.7);
      b.mixColor(salt, P.boneWhite, 0.6);
      b.mixColor(mould, P.mossGreen, 0.35);
      b.mixColor(scorch, P.soot, 0.85);
      b.desaturate(scorch, 0.55);

      b.roughFlat(0.88);
      b.roughMix(mortarM, 0.96, 1);                     // lime mortar is chalk
      b.roughMix(scorch, 0.99, 0.8);                    // soot eats every highlight
      b.roughMix(spall, 0.94, 0.8);
      b.roughMix(salt, 0.99, 0.9);
      b.metalFlat(0);

      b.addHeight(face, 0.05);
      b.addHeight(grit, 0.03);
      b.subHeight(mortarM, 0.5);
      b.subHeight(spall, 0.2);
      b.addHeight(salt, 0.05);
      b.normalStrength = 1.6; b.aoStrength = 2.1;
    },
  },

  asphalt_cracked: {
    label: 'Cracked asphalt',
    tile: 4.0, normalScale: 1.0,
    notes: 'Highway surface. Alligator cracking, tar patches, oil down the crown.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const bind = fbmTile(n, { seed: s + 1, freq: 26, octaves: 2 });
      const stones = dotTile(n, { seed: s + 2, count: Math.round(1500 * K * K), radius: 2.6 * K, radiusJitter: 1.3, falloff: 1.4 });
      const bleach = warpedTile(n, { seed: s + 3, freq: 3, octaves: 4, warp: 20 * K });
      const gator = crackTile(n, { seed: s + 4, cells: 9, width: 0.05, warp: 8 * K, octaves: 2 });
      const fine = crackTile(n, { seed: s + 5, cells: 20, width: 0.025, warp: 5 * K }).mul(0.55);
      const patch = warpedTile(n, { seed: s + 6, freq: 4, octaves: 3, warp: 24 * K }).smoothstep(0.6, 0.68);
      const oil = makeGrunge({ n, seed: s + 7, type: 'oil', amount: 0.7 });
      const dust = makeGrunge({ n, seed: s + 8, type: 'dust', amount: 0.75 });
      const pot = dotTile(n, { seed: s + 9, count: Math.round(6 * K * K), radius: 22 * K, radiusJitter: 0.8, falloff: 1.0 }).smoothstep(0.2, 0.7);

      b.base(P.asphaltBlack);
      b.mulLuma(bind, 0.85, 1.15);
      b.mixColor(bleach.clone().smoothstep(0.45, 0.85), P.asphaltPale, 0.6);   // sun-bleached
      b.mixColor(stones.clone().mul(0.8), P.ashPale, 0.45);
      b.mixColor(patch, P.charcoal, 0.85);              // fresher tar patch
      b.mixColor(pot, P.dustDark, 0.5);
      b.mixColor(gator, P.charcoal, 0.8);
      b.mixColor(fine, P.charcoal, 0.5);
      b.mixColor(oil, P.soot, 0.75);
      b.mixColor(dust, P.dustOchre, 0.3);

      b.roughFlat(0.93);
      b.roughMix(stones, 0.8, 0.5);
      b.roughMix(patch, 0.7, 0.9);                      // new tar still has a sheen
      b.roughMix(oil, 0.3, 0.95);                       // pooled oil is glossy
      b.roughMix(dust, 0.98, 0.6);
      b.roughMix(gator, 0.98, 1);
      b.metalFlat(0);

      b.addHeight(stones, 0.08);
      b.addHeight(bind, 0.03);
      b.subHeight(gator, 0.34);
      b.subHeight(fine, 0.12);
      b.subHeight(pot, 0.22);
      b.addHeight(patch, 0.05);
      b.normalStrength = 1.4; b.aoStrength = 1.9;
    },
  },

  dry_dirt: {
    label: 'Dry dirt',
    tile: 4.0, normalScale: 1.0,
    notes: 'Default wasteland ground. Pebbles, wind ripples, damp lows.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const macro = warpedTile(n, { seed: s + 1, freq: 3, octaves: 5, warp: 24 * K });
      const meso = fbmTile(n, { seed: s + 2, freq: 12, octaves: 4 });
      const grain = fbmTile(n, { seed: s + 3, freq: 32, octaves: 2 });
      const pebbles = dotTile(n, { seed: s + 4, count: Math.round(520 * K * K), radius: 3.6 * K, radiusJitter: 1.3, falloff: 1.5 });
      const bigStones = dotTile(n, { seed: s + 5, count: Math.round(26 * K * K), radius: 9 * K, radiusJitter: 0.9, falloff: 1.7 });
      const ripple = fbmTile(n, { seed: s + 6, freq: 20, octaves: 2 }).stretch(1, 0.25);
      const dry = macro.clone().smoothstep(0.4, 0.75);
      const damp = macro.clone().invert().smoothstep(0.42, 0.8);
      const smallCracks = crackTile(n, { seed: s + 7, cells: 14, width: 0.03, warp: 8 * K }).mul(0.6);

      b.paint(meso, P.dirtBrown, P.dustOchre);
      b.mixColor(dry, P.dustPale, 0.55);                // sun-baked crust
      b.mixColor(damp, P.dustDark, 0.4);                // shaded hollows stay dark
      b.mulLuma(grain, 0.9, 1.08);
      b.mixColor(pebbles.clone().mul(0.75), P.boneShadow, 0.5);
      b.mixColor(bigStones.clone().mul(0.8), P.ashPale, 0.55);
      b.mixColor(smallCracks, P.dustDark, 0.6);
      b.mulLuma(ripple, 0.95, 1.05);

      b.roughFlat(0.95);
      b.roughMix(pebbles, 0.76, 0.6);                   // stones wash cleaner than soil
      b.roughMix(bigStones, 0.7, 0.7);
      b.roughMix(damp, 0.86, 0.5);
      b.metalFlat(0);

      b.addHeight(macro, 0.16);
      b.addHeight(meso, 0.09);
      b.addHeight(ripple, 0.04);
      b.addHeight(grain, 0.025);
      b.addHeight(pebbles, 0.07);
      b.addHeight(bigStones, 0.12);
      b.subHeight(smallCracks, 0.08);
      b.normalStrength = 1.3; b.aoStrength = 1.6;
    },
  },

  cracked_earth: {
    label: 'Cracked earth',
    tile: 4.0, normalScale: 1.2,
    notes: 'Dry lakebed. Curled polygon plates, deep shadowed fissures.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const plates = worleyTile(n, { seed: s + 1, cells: 7, mode: 'f2f1' });
      const wx = fbmTile(n, { seed: s + 2, freq: 8, octaves: 3 }).scaleBias(2, -1);
      const wy = fbmTile(n, { seed: s + 3, freq: 8, octaves: 3 }).scaleBias(2, -1);
      plates.warp(wx, wy, 9 * K);
      const fissure = plates.clone().smoothstep(0.02, 0.14).invert();
      const curl = plates.clone().smoothstep(0.0, 0.42);          // plates lift at the rim
      const sub = worleyTile(n, { seed: s + 4, cells: 18, mode: 'f2f1' }).smoothstep(0.04, 0.2).invert().mul(0.45);
      const grain = fbmTile(n, { seed: s + 5, freq: 28, octaves: 2 });
      const macro = warpedTile(n, { seed: s + 6, freq: 3, octaves: 4, warp: 22 * K });
      const dust = fbmTile(n, { seed: s + 7, freq: 9, octaves: 4 });

      b.paint(macro, P.dustDark, P.sandPale);
      b.mulLuma(grain, 0.92, 1.07);
      b.mixColor(curl.clone().invert().pow(2), P.boneBleached, 0.45);   // bleached plate tops
      b.mixColor(fissure, P.woodDeep, 0.9);                            // fissures go black
      b.mixColor(sub, P.dustDark, 0.6);
      b.mixColor(dust.clone().smoothstep(0.55, 0.9), P.dustPale, 0.35);

      b.roughFlat(0.96);
      b.roughMix(fissure, 0.99, 1);
      b.roughMix(curl.clone().invert(), 0.88, 0.6);
      b.metalFlat(0);

      b.addHeight(macro, 0.14);
      b.addHeight(curl.clone().invert().pow(1.6), 0.16);
      b.subHeight(fissure, 0.55);
      b.subHeight(sub, 0.12);
      b.addHeight(grain, 0.03);
      b.normalStrength = 1.7; b.aoStrength = 2.2;
    },
  },

  sand_drift: {
    label: 'Drifted sand',
    tile: 4.0, normalScale: 1.1,
    notes: 'Wind ripples with a directional bias, coarse grit in the troughs.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const dune = warpedTile(n, { seed: s + 1, freq: 3, octaves: 4, warp: 26 * K });
      const rippleBase = fbmTile(n, { seed: s + 2, freq: 6, octaves: 3 });
      const ripple = new Field(n).each((_, x, y) => {
        const phase = (y * 0.16 + rippleBase.at(x, y) * 9) % (Math.PI * 2);
        return 0.5 - 0.5 * Math.cos(phase);
      });
      const rippleSharp = ripple.clone().pow(1.7);
      const grit = dotTile(n, { seed: s + 3, count: Math.round(700 * K * K), radius: 2.2 * K, radiusJitter: 1.2, falloff: 1.4 });
      const grain = fbmTile(n, { seed: s + 4, freq: 40, octaves: 2 });
      const shell = dotTile(n, { seed: s + 5, count: Math.round(18 * K * K), radius: 5 * K, radiusJitter: 0.8, falloff: 2 });

      b.paint(dune, P.sandShadow, P.sandPale);
      b.mulLuma(rippleSharp, 0.9, 1.09);                // crest catches the sun
      b.mulLuma(grain, 0.95, 1.05);
      b.mixColor(grit.clone().mul(rippleSharp.clone().invert()), P.dustDark, 0.4);  // grit collects in troughs
      b.mixColor(shell, P.boneWhite, 0.6);

      b.roughFlat(0.9);
      b.roughMix(rippleSharp, 0.83, 0.5);               // crests are polished by wind
      b.roughMix(grit, 0.95, 0.5);
      b.metalFlat(0);

      b.addHeight(dune, 0.2);
      b.addHeight(rippleSharp, 0.1);
      b.addHeight(grit, 0.03);
      b.addHeight(grain, 0.02);
      b.addHeight(shell, 0.05);
      b.normalStrength = 1.4; b.aoStrength = 1.3;
    },
  },

  ash: {
    label: 'Ash fall',
    tile: 4.0, normalScale: 0.7,
    notes: 'Soft grey powder over charcoal. Low contrast on purpose.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const drift = warpedTile(n, { seed: s + 1, freq: 4, octaves: 5, warp: 22 * K });
      const powder = fbmTile(n, { seed: s + 2, freq: 22, octaves: 2 });
      const clump = dotTile(n, { seed: s + 3, count: Math.round(120 * K * K), radius: 5 * K, radiusJitter: 1.1, falloff: 1.3 });
      const charcoal = dotTile(n, { seed: s + 4, count: Math.round(60 * K * K), radius: 4 * K, radiusJitter: 1.4, falloff: 1.8 });
      const foot = fbmTile(n, { seed: s + 5, freq: 7, octaves: 3 }).smoothstep(0.62, 0.9);

      b.paint(drift, P.ashGrey, P.ashPale);
      b.mulLuma(powder, 0.94, 1.06);
      b.mixColor(clump.clone().mul(0.6), P.boneShadow, 0.3);
      b.mixColor(charcoal, P.soot, 0.85);               // unburnt fragments
      b.mixColor(foot, P.charcoal, 0.35);               // disturbed ash shows dark
      b.desaturate(drift, 0.5);

      b.roughFlat(0.98);                                // powder scatters everything
      b.roughMix(charcoal, 0.9, 0.6);
      b.metalFlat(0);

      b.addHeight(drift, 0.12);
      b.addHeight(clump, 0.06);
      b.addHeight(powder, 0.03);
      b.subHeight(foot, 0.05);
      b.normalStrength = 0.9; b.aoStrength = 1.2;
    },
  },

  bone_bleached: {
    label: 'Bleached bone',
    tile: 0.6, normalScale: 0.9,
    notes: 'Skulls, ribs, antler. Porous, dirt in the pores, polished ridges.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const marble = warpedTile(n, { seed: s + 1, freq: 5, octaves: 4, warp: 14 * K });
      const pore = dotTile(n, { seed: s + 2, count: Math.round(900 * K * K), radius: 2.2 * K, radiusJitter: 1.2, falloff: 1.1 });
      const hair = crackTile(n, { seed: s + 3, cells: 10, width: 0.018, warp: 7 * K });
      const dirt = makeGrunge({ n, seed: s + 4, type: 'dust', amount: 0.7 });
      const stain = warpedTile(n, { seed: s + 5, freq: 4, octaves: 4, warp: 16 * K }).smoothstep(0.58, 0.85);

      b.paint(marble, P.boneShadow, P.boneWhite);
      b.mixColor(pore.clone().mul(0.8), P.boneDeep, 0.45);
      b.mixColor(hair, P.boneDeep, 0.7);
      b.mixColor(stain, P.dustDark, 0.4);               // earth contact
      b.mixColor(dirt, P.dustOchre, 0.22);

      b.roughFlat(0.68);                                // dry bone has a faint sheen
      b.roughMix(pore, 0.88, 0.7);
      b.roughMix(dirt, 0.93, 0.6);
      b.roughMix(marble.clone().smoothstep(0.7, 1), 0.55, 0.6);   // polished high points
      b.metalFlat(0);

      b.addHeight(marble, 0.07);
      b.subHeight(pore, 0.14);
      b.subHeight(hair, 0.14);
      b.normalStrength = 1.2; b.aoStrength = 1.8;
    },
  },

  // ====================================================== wood / fabric =====

  dead_wood: {
    label: 'Dead standing wood',
    tile: 1.5, normalScale: 1.2,
    notes: 'Silvered, checked, knotted. Grain runs along V.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const W = woodGrain(n, { seed: s + 1, along: 'y', rings: 15, knots: 2 });
      const check = scratchTile(n, { seed: s + 2, count: 26, angle: Math.PI / 2, angleJitter: 0.06, length: 0.7, lengthJitter: 0.6, width: 1.4 * K, depth: 1, curve: 0.05 });
      const silver = fbmTile(n, { seed: s + 3, freq: 4, octaves: 4 });
      const rot = warpedTile(n, { seed: s + 4, freq: 5, octaves: 4, warp: 14 * K }).smoothstep(0.6, 0.88);
      const dirt = makeGrunge({ n, seed: s + 5, type: 'dust', amount: 0.6 });

      b.paint(W.ring, P.woodBrown, P.woodGrey);
      b.mulLuma(W.fibre, 0.9, 1.08);
      b.mixColor(silver.clone().smoothstep(0.45, 0.85), P.boneShadow, 0.5);   // sun-silvered face
      b.desaturate(silver, 0.35);
      b.mixColor(W.hard, P.woodDeep, 0.55);             // hard latewood bands
      b.mixColor(W.knot.clone().smoothstep(0.35, 0.8), P.woodDeep, 0.8);
      b.mixColor(check, P.woodDeep, 0.75);
      b.mixColor(rot, P.dustDark, 0.4);
      b.mixColor(dirt, P.dustOchre, 0.2);

      b.roughFlat(0.86);
      b.roughMix(W.hard, 0.74, 0.6);                    // latewood is denser, shinier
      b.roughMix(check, 0.97, 0.9);
      b.roughMix(rot, 0.98, 0.8);
      b.metalFlat(0);

      b.addHeight(W.ring.clone().invert(), 0.1);        // earlywood erodes away
      b.addHeight(W.fibre, 0.05);
      b.subHeight(check, 0.4);
      b.subHeight(W.knot.clone().smoothstep(0.5, 0.9), 0.12);
      b.normalStrength = 1.6; b.aoStrength = 2.0;
    },
  },

  weathered_plank: {
    label: 'Weathered planking',
    tile: 2.0, normalScale: 1.15,
    notes: 'Five 40 cm boards, per-board tone, rusted nails, paint remnants.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const L = plankTile(n, { count: 5, gap: 0.014, vertical: false, seed: s + 1 });
      const W = woodGrain(n, { seed: s + 2, along: 'x', rings: 22, knots: 3 });
      const gapM = L.gap.clone().smoothstep(0.35, 0.9);
      const nails = dotTile(n, { seed: s + 3, grid: 6, radius: 3.4 * K, radiusJitter: 0.1, falloff: 1.8 })
        .mul(L.across.clone().map((v) => (v < 0.18 || v > 0.82 ? 1 : 0)));   // nails near board ends
      const bleed = makeGrunge({ n, seed: s + 4, type: 'rustBleed', points: nails.pts.map((p) => [p[0], p[1] + 6 * K]), amount: 0.8 });
      const paint = warpedTile(n, { seed: s + 5, freq: 5, octaves: 4, warp: 16 * K }).smoothstep(0.6, 0.72);
      const split = scratchTile(n, { seed: s + 6, count: 22, angle: 0, angleJitter: 0.05, length: 0.45, width: 1.3 * K });
      const dirt = makeGrunge({ n, seed: s + 7, type: 'dust', amount: 0.7 });

      b.paint(W.ring, P.woodBrown, P.woodGrey);
      b.mulLuma(L.id, 0.78, 1.18);                      // no two boards weather alike
      b.mulLuma(W.fibre, 0.9, 1.08);
      b.mixColor(W.hard, P.woodDeep, 0.5);
      b.mixColor(W.knot.clone().smoothstep(0.4, 0.85), P.woodDeep, 0.75);
      b.mixColor(paint, P.applianceCream, 0.7);         // last of the house paint
      b.desaturate(paint, 0.3);
      b.mixColor(split, P.woodDeep, 0.7);
      b.mixColorVaried(bleed, P.rustBleed, P.rustOrange, W.fibre, 0.85);
      b.mixColor(nails, P.gunmetal, 0.7);
      b.mixColor(gapM, P.charcoal, 0.9);
      b.mixColor(dirt, P.dustOchre, 0.2);

      b.roughFlat(0.9);
      b.roughMix(paint, 0.6, 0.85);                     // paint still holds a sheen
      b.roughMix(W.hard, 0.78, 0.5);
      b.roughMix(gapM, 0.99, 1);
      b.roughMix(bleed, 0.95, 0.8);
      b.metalFlat(0);
      b.metalMix(nails, 1, 0.8);

      b.addHeight(W.ring.clone().invert(), 0.09);
      b.addHeight(L.id.clone().scaleBias(0.08, 0), 1);  // boards sit at slightly different depths
      b.subHeight(gapM, 0.55);
      b.subHeight(split, 0.3);
      b.addHeight(nails, 0.22);
      b.normalStrength = 1.6; b.aoStrength = 2.1;
    },
  },

  canvas_tarp: {
    label: 'Canvas tarpaulin',
    tile: 2.0, normalScale: 1.0,
    props: { side: THREE.DoubleSide },
    notes: 'Army duck. Woven, mildewed, water-ringed, patched.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const cloth = weave(n, { threads: 52, seed: s + 1 });
      const fade = warpedTile(n, { seed: s + 2, freq: 4, octaves: 4, warp: 14 * K });
      const mildew = makeGrunge({ n, seed: s + 3, type: 'mould', amount: 0.8 });
      const water = makeGrunge({ n, seed: s + 4, type: 'water', amount: 0.7 });
      const ring = worleyTile(n, { seed: s + 5, cells: 5, mode: 'f2f1' }).smoothstep(0.1, 0.24).invert().mul(0.6);
      const dirt = makeGrunge({ n, seed: s + 6, type: 'dust', amount: 0.7 });
      const wear = fbmTile(n, { seed: s + 7, freq: 8, octaves: 3 }).smoothstep(0.62, 0.9);

      b.base(P.canvasOlive);
      b.mixColor(fade.clone().smoothstep(0.4, 0.85), P.canvasFaded, 0.7);
      b.desaturate(fade, 0.35);
      b.mulLuma(cloth, 0.82, 1.12);                     // the weave itself
      b.mixColor(mildew, P.mossGreen, 0.5);
      b.mixColor(water, P.dustDark, 0.35);
      b.mixColor(ring, P.dustDark, 0.4);                // tide lines from standing water
      b.mixColor(wear, P.canvasFaded, 0.5);             // rubbed to the thread
      b.mixColor(dirt, P.dustOchre, 0.25);

      b.roughFlat(0.94);
      b.roughMix(wear, 0.86, 0.6);
      b.roughMix(water, 0.88, 0.5);
      b.metalFlat(0);

      b.addHeight(cloth, 0.28);
      b.addHeight(fade, 0.05);
      b.subHeight(wear, 0.05);
      b.normalStrength = 1.5; b.aoStrength = 1.6;
    },
  },

  leather_worn: {
    label: 'Worn leather',
    tile: 1.0, normalScale: 1.0,
    notes: 'Jacket and holster leather. Pebbled grain, creases, polished edges.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const pebble = worleyTile(n, { seed: s + 1, cells: 15, mode: 'f1' }).pow(0.8);
      const micro = fbmTile(n, { seed: s + 2, freq: 32, octaves: 2 });
      const crease = scratchTile(n, { seed: s + 3, count: 30, angle: 0.7, angleJitter: 1.2, length: 0.4, width: 2.4 * K, depth: 0.8, curve: 1.4 });
      const wear = warpedTile(n, { seed: s + 4, freq: 4, octaves: 4, warp: 16 * K }).smoothstep(0.52, 0.86);
      const crack = crackTile(n, { seed: s + 5, cells: 13, width: 0.02, warp: 7 * K }).mul(0.7);
      const grime = makeGrunge({ n, seed: s + 6, type: 'dust', amount: 0.5 });

      b.paint(pebble, P.leatherDark, P.leatherTan);
      b.mulLuma(micro, 0.93, 1.06);
      b.mixColor(crease, P.leatherDark, 0.6);
      b.mixColor(crack, P.leatherDark, 0.7);
      b.mixColor(wear, P.dustOchre, 0.4);               // rubbed light where it flexes
      b.mixColor(grime, P.soot, 0.15);

      b.roughFlat(0.78);
      b.roughMix(wear, 0.42, 0.9);                      // handling polishes leather
      b.roughMix(crease, 0.86, 0.7);
      b.roughMix(crack, 0.92, 0.8);
      b.metalFlat(0);

      b.addHeight(pebble, 0.12);
      b.addHeight(micro, 0.03);
      b.subHeight(crease, 0.16);
      b.subHeight(crack, 0.14);
      b.subHeight(wear, 0.04);
      b.normalStrength = 1.4; b.aoStrength = 1.9;
    },
  },

  rubber_perished: {
    label: 'Perished rubber',
    tile: 1.0, normalScale: 0.9,
    notes: 'Tyres and hoses gone chalky. Crazed, matte, faintly greasy.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const craze = crackTile(n, { seed: s + 1, cells: 22, width: 0.03, warp: 5 * K, octaves: 2 });
      const bloom = warpedTile(n, { seed: s + 2, freq: 6, octaves: 4, warp: 12 * K }).smoothstep(0.45, 0.82);
      const micro = fbmTile(n, { seed: s + 3, freq: 26, octaves: 2 });
      const mould = fbmTile(n, { seed: s + 4, freq: 3, octaves: 3 });
      const handled = warpedTile(n, { seed: s + 5, freq: 4, octaves: 3, warp: 18 * K }).smoothstep(0.62, 0.9);

      b.base(P.rubberBlack);
      b.mulLuma(micro, 0.85, 1.12);
      b.mulLuma(mould, 0.92, 1.05);
      b.mixColor(bloom, P.rubberBloom, 0.55);           // antiozonant blooming out
      b.mixColor(craze, P.charcoal, 0.7);

      b.roughFlat(0.95);
      b.roughMix(bloom, 0.99, 0.9);                     // chalk bloom is bone dry
      b.roughMix(handled, 0.62, 0.8);                   // grip leaves a greasy sheen
      b.metalFlat(0);

      b.addHeight(micro, 0.05);
      b.subHeight(craze, 0.22);
      b.addHeight(bloom, 0.04);
      b.normalStrength = 1.2; b.aoStrength = 1.7;
    },
  },

  // ================================================= plastics / enamel ======

  bakelite_cream: {
    label: 'Cream bakelite',
    tile: 0.8, normalScale: 0.5, physical: true,
    props: { clearcoat: 0.35, clearcoatRoughness: 0.42 },
    notes: 'Radio and telephone housings. Marbled, yellowed, scuffed.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const marble = warpedTile(n, { seed: s + 1, freq: 4, octaves: 4, warp: 20 * K });
      const yellow = warpedTile(n, { seed: s + 2, freq: 3, octaves: 3, warp: 14 * K }).smoothstep(0.42, 0.85);
      const scuff = scratchTile(n, { seed: s + 3, count: 46, angle: 0.4, angleJitter: 1.5, length: 0.14, width: 0.9 * K, depth: 0.7 });
      const grime = makeGrunge({ n, seed: s + 4, type: 'dust', amount: 0.5 });
      const mouldLine = stripeTile(n, { axis: 'y', period: n, duty: 0.006, soft: 0.002 });
      const micro = fbmTile(n, { seed: s + 5, freq: 40, octaves: 2 });

      b.paint(marble, P.bakeliteCream, P.applianceCream);
      b.mixColor(yellow, P.bakeliteBrown, 0.22);        // UV yellowing
      b.mulLuma(micro, 0.97, 1.03);
      b.mixColor(grime, P.dustDark, 0.2);
      b.mixColor(scuff, P.applianceCream, 0.35);
      b.mixColor(mouldLine, P.bakeliteBrown, 0.35);

      b.roughFlat(0.34);                                // moulded plastic, buffed
      b.roughMix(scuff, 0.66, 0.9);
      b.roughMix(grime, 0.6, 0.5);
      b.roughMix(yellow, 0.42, 0.5);
      b.metalFlat(0);

      b.addHeight(micro, 0.02);
      b.subHeight(scuff, 0.05);
      b.addHeight(mouldLine, 0.1);
      b.normalStrength = 0.9; b.aoStrength = 1.1;
    },
  },

  enamel_appliance_turquoise: {
    label: 'Turquoise porcelain enamel',
    tile: 1.0, normalScale: 0.6, physical: true,
    props: { clearcoat: 0.7, clearcoatRoughness: 0.16 },
    notes: 'Refrigerators, stoves, diner counters. Chipped to black iron.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const chips = dotTile(n, { seed: s + 1, count: Math.round(70 * K * K), radius: 3.6 * K, radiusJitter: 1.4, falloff: 1.1 }).smoothstep(0.35, 0.6);
      const chipHalo = dotTile(n, { seed: s + 1, count: Math.round(70 * K * K), radius: 7.5 * K, radiusJitter: 1.4, falloff: 2.4 });
      const craze = crackTile(n, { seed: s + 2, cells: 15, width: 0.014, warp: 6 * K }).mul(0.6);
      const filmDust = makeGrunge({ n, seed: s + 3, type: 'dust', amount: 0.7 });
      const smudge = warpedTile(n, { seed: s + 4, freq: 5, octaves: 3, warp: 22 * K }).smoothstep(0.55, 0.9);
      const fade = fbmTile(n, { seed: s + 5, freq: 3, octaves: 3 });
      const rustRing = chipHalo.clone().mul(0.7).mul(chips.clone().invert());

      b.base(P.fadedTurquoise);
      b.mulLuma(fade, 0.93, 1.07);
      b.mixColor(fade.clone().smoothstep(0.55, 0.95), P.turquoisePastel, 0.5);
      b.mixColor(craze, P.boneShadow, 0.35);            // crazing in the glaze
      b.mixColorVaried(rustRing, P.rustBleed, P.rustOrange, fade, 0.55);
      b.mixColor(chips, P.charcoal, 0.9);               // chipped to the iron
      b.mixColor(filmDust, P.dustPale, 0.14);

      b.roughFlat(0.16);                                // fired enamel is glass
      b.roughMix(filmDust, 0.55, 0.6);                  // dust film kills the gloss
      b.roughMix(smudge, 0.3, 0.5);                     // fingerprints
      b.roughMix(craze, 0.4, 0.6);
      b.roughMix(chips, 0.85, 1);
      b.roughMix(rustRing, 0.9, 0.8);

      b.metalFlat(0);
      b.metalMix(chips, 0.9, 0.8);

      b.subHeight(chips, 0.35);
      b.subHeight(craze, 0.06);
      b.addHeight(fade, 0.02);
      b.normalStrength = 0.9; b.aoStrength = 1.5;
    },
  },

  vinyl_diner_red: {
    label: 'Diner booth vinyl',
    tile: 1.2, normalScale: 1.0, physical: true,
    props: { clearcoat: 0.45, clearcoatRoughness: 0.3 },
    notes: 'Red buttoned vinyl. Split seams show pale foam; polished where sat.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const grain = worleyTile(n, { seed: s + 1, cells: 20, mode: 'f1' }).pow(0.7);
      const micro = fbmTile(n, { seed: s + 2, freq: 34, octaves: 2 });
      const seamH = stripeTile(n, { axis: 'y', period: n / 2, duty: 0.02, soft: 0.008 });
      const seamV = stripeTile(n, { axis: 'x', period: n / 2, duty: 0.02, soft: 0.008 });
      const seam = seamH.clone().maxWith(seamV);
      const buttons = dotTile(n, { seed: s + 3, grid: 2, radius: 6 * K, radiusJitter: 0.05, falloff: 1.4 });
      const split = scratchTile(n, { seed: s + 4, count: 12, angle: 0.2, angleJitter: 1.6, length: 0.16, width: 1.6 * K });
      const sat = warpedTile(n, { seed: s + 5, freq: 4, octaves: 3, warp: 18 * K }).smoothstep(0.5, 0.88);
      const dirt = makeGrunge({ n, seed: s + 6, type: 'dust', amount: 0.55 });

      b.paint(grain, P.vinylRedDeep, P.vinylRed);
      b.mulLuma(micro, 0.94, 1.06);
      b.mixColor(seam, P.vinylRedDeep, 0.8);
      b.mixColor(split, P.applianceCream, 0.75);        // foam through the split
      b.mixColor(sat.clone().mul(0.6), P.appliancePink, 0.3);   // sun-faded crown
      b.mixColor(dirt, P.soot, 0.16);
      b.mixColor(buttons, P.vinylRedDeep, 0.5);

      b.roughFlat(0.44);                                // vinyl, not leather
      b.roughMix(sat, 0.26, 0.9);                       // twenty years of sitting
      b.roughMix(seam, 0.7, 0.8);
      b.roughMix(split, 0.95, 1);
      b.roughMix(dirt, 0.66, 0.5);
      b.metalFlat(0);

      b.addHeight(grain, 0.07);
      b.subHeight(seam, 0.3);
      b.subHeight(buttons, 0.4);
      b.subHeight(split, 0.18);
      b.normalStrength = 1.4; b.aoStrength = 1.8;
    },
  },

  plaster_cracked: {
    label: 'Cracked interior plaster',
    tile: 2.0, normalScale: 1.0,
    notes: 'Lime plaster over lath. Spalls off in sheets to show the slats behind.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const trowel = warpedTile(n, { seed: s + 1, freq: 4, octaves: 4, warp: 20 * K }).stretch(0.35, 1);
      const tooth = fbmTile(n, { seed: s + 2, freq: 26, octaves: 2 });
      const cracks = crackTile(n, { seed: s + 3, cells: 8, width: 0.032, warp: 9 * K, octaves: 2 });
      const hair = crackTile(n, { seed: s + 4, cells: 18, width: 0.018, warp: 5 * K }).mul(0.55);
      // Where the plaster has come away, the lath slats behind it show through.
      const spall = warpedTile(n, { seed: s + 5, freq: 4, octaves: 4, warp: 22 * K }).smoothstep(0.63, 0.71);
      const lath = stripeTile(n, { axis: 'y', period: n / 14, duty: 0.72, soft: 0.06 });
      const cavity = spall.clone().mul(lath.clone().invert());
      const water = makeGrunge({ n, seed: s + 6, type: 'water', amount: 0.8 });
      const mould = makeGrunge({ n, seed: s + 7, type: 'mould', amount: 0.6 });
      const soot = makeGrunge({ n, seed: s + 8, type: 'soot', amount: 0.4 });
      const paint = fbmTile(n, { seed: s + 9, freq: 3, octaves: 3 }).smoothstep(0.4, 0.75);

      b.base(P.applianceCream);
      b.mulLuma(trowel, 0.86, 1.08);                    // trowel sweeps
      b.mulLuma(tooth, 0.95, 1.05);
      b.mixColor(paint, P.turquoisePastel, 0.35);       // a room somebody painted
      b.desaturate(paint, 0.3);
      b.mixColor(water, P.dustDark, 0.45);
      b.mixColor(mould, P.mossGreen, 0.35);
      b.mixColor(soot, P.soot, 0.4);
      b.mixColor(cracks, P.boneShadow, 0.7);
      b.mixColor(hair, P.boneShadow, 0.45);
      b.mixColor(spall.clone().mul(lath), P.woodBrown, 0.85);
      b.mixColor(cavity, P.charcoal, 0.9);

      b.roughFlat(0.9);
      b.roughMix(paint, 0.62, 0.8);                     // distemper still has a sheen
      b.roughMix(water, 0.78, 0.6);
      b.roughMix(cracks, 0.98, 1);
      b.roughMix(spall, 0.95, 0.9);
      b.metalFlat(0);

      b.addHeight(trowel, 0.06);
      b.addHeight(tooth, 0.03);
      b.subHeight(cracks, 0.3);
      b.subHeight(hair, 0.12);
      b.subHeight(spall, 0.4);
      b.addHeight(spall.clone().mul(lath), 0.18);
      b.normalStrength = 1.5; b.aoStrength = 2.0;
    },
  },

  // ============================================== glass / light emitters ====

  glass_dirty: {
    label: 'Dirty window glass',
    tile: 2.0, normalScale: 0.4,
    props: { transparent: true, depthWrite: false, side: THREE.DoubleSide },
    envMapIntensity: 1.4,
    notes: 'Grime raises both opacity and roughness — clean glass is invisible.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const grime = warpedTile(n, { seed: s + 1, freq: 4, octaves: 5, warp: 20 * K });
      const rain = makeGrunge({ n, seed: s + 2, type: 'water', amount: 0.9 });
      const dust = makeGrunge({ n, seed: s + 3, type: 'dust', amount: 0.85 });
      const spatter = dotTile(n, { seed: s + 4, count: Math.round(240 * K * K), radius: 2.4 * K, radiusJitter: 1.4, falloff: 1.6 });
      const wipe = scratchTile(n, { seed: s + 5, count: 26, angle: 0, angleJitter: 0.2, length: 0.55, width: 1.6 * K, depth: 0.6, curve: 0.5 });
      const ripple = fbmTile(n, { seed: s + 6, freq: 5, octaves: 3 });

      b.base(P.glassTeal);
      b.mixColor(grime.clone().smoothstep(0.42, 0.85), P.glassGrime, 0.75);
      b.mixColor(dust, P.dustPale, 0.5);
      b.mixColor(rain, P.ashGrey, 0.4);
      b.mixColor(spatter, P.dustDark, 0.5);

      b.roughFlat(0.06);                                // glass
      b.roughMix(dust, 0.7, 0.9);
      b.roughMix(grime, 0.45, 0.7);
      b.roughMix(rain, 0.5, 0.6);
      b.roughMix(wipe, 0.18, 0.8);                      // someone wiped a patch clear
      b.metalFlat(0);

      const op = Field.filled(n, 0.14)
        .maxWith(dust.clone().mul(0.75))
        .maxWith(grime.clone().smoothstep(0.5, 0.9).mul(0.8))
        .maxWith(spatter.clone().mul(0.9))
        .maxWith(rain.clone().mul(0.55));
      b.alpha(op.clamp01());

      b.addHeight(ripple, 0.05);                        // old float glass is never flat
      b.addHeight(dust, 0.03);
      b.normalStrength = 0.6; b.aoStrength = 0.6;
    },
  },

  glass_shattered: {
    label: 'Shattered glass',
    tile: 2.0, normalScale: 0.9,
    props: { transparent: true, depthWrite: false, side: THREE.DoubleSide },
    envMapIntensity: 1.4,
    notes: 'Radial impact star plus a crack web; some shards gone entirely.',
    bake(b) {
      const n = b.n, s = b.seed, K = n / 512;
      const web = crackTile(n, { seed: s + 1, cells: 9, width: 0.035, warp: 6 * K, octaves: 2 });
      const fineWeb = crackTile(n, { seed: s + 2, cells: 20, width: 0.02, warp: 4 * K }).mul(0.7);
      const radial = new Field(n).each((_, x, y) => {
        const dx = x - n * 0.42, dy = y - n * 0.55;
        const a = Math.atan2(dy, dx);
        const r = Math.hypot(dx, dy) / (n * 0.6);
        const spokes = Math.abs(Math.cos(a * 7)) ** 12;
        return clamp(spokes * (1 - r) * 1.6, 0, 1);
      });
      const impact = new Field(n).each((_, x, y) => {
        const r = Math.hypot(x - n * 0.42, y - n * 0.55) / (n * 0.08);
        return clamp(1 - r, 0, 1);
      });
      const missing = worleyTile(n, { seed: s + 3, cells: 7, mode: 'f1' }).smoothstep(0.62, 0.78);
      const grime = makeGrunge({ n, seed: s + 4, type: 'dust', amount: 0.7 });

      b.base(P.glassTeal);
      b.mixColor(web, P.boneWhite, 0.85);               // fractured glass goes white
      b.mixColor(fineWeb, P.boneWhite, 0.6);
      b.mixColor(radial, P.boneWhite, 0.7);
      b.mixColor(impact, P.boneWhite, 0.95);
      b.mixColor(grime, P.glassGrime, 0.4);

      b.roughFlat(0.08);
      b.roughMix(web, 0.55, 0.9);                       // fracture faces scatter
      b.roughMix(impact, 0.7, 1);
      b.roughMix(grime, 0.6, 0.6);
      b.metalFlat(0);

      const op = Field.filled(n, 0.12)
        .maxWith(web.clone().mul(0.95))
        .maxWith(fineWeb.clone().mul(0.7))
        .maxWith(radial.clone().mul(0.85))
        .maxWith(impact)
        .maxWith(grime.clone().mul(0.5));
      op.mul(missing.clone().invert().scaleBias(0.9, 0.1));   // holes where shards fell out
      b.alpha(op.clamp01());

      b.addHeight(web, 0.2);
      b.addHeight(impact, 0.15);
      b.normalStrength = 1.1; b.aoStrength = 0.8;
    },
  },

  nixie_glass: {
    label: 'Nixie tube glass',
    tile: 0.3, normalScale: 0.4,
    props: { transparent: true, depthWrite: false, side: THREE.DoubleSide },
    emissiveIntensity: 2.2,
    notes: 'Anode mesh, cathode digits, orange neon glow. Gauges, not screens.',
    bake(b) {
      const n = b.n, s = b.seed;
      const meshV = stripeTile(n, { axis: 'x', period: n / 26, duty: 0.22, soft: 0.05 });
      const meshH = stripeTile(n, { axis: 'y', period: n / 26, duty: 0.22, soft: 0.05 });
      const mesh = meshV.clone().maxWith(meshH);
      const glowBand = gradientTile(n, { axis: 'y', from: 0.15, to: 1, power: 1.4 })
        .mul(stripeTile(n, { axis: 'y', period: n / 3, profile: 'sine' }));
      const filament = stripeTile(n, { axis: 'y', period: n / 7, duty: 0.1, soft: 0.03 })
        .mul(stripeTile(n, { axis: 'x', period: n / 2, duty: 0.62, soft: 0.06 }));
      const dust = makeGrunge({ n, seed: s + 1, type: 'dust', amount: 0.5 });
      const smoke = fbmTile(n, { seed: s + 2, freq: 6, octaves: 3 }).smoothstep(0.6, 0.95);

      b.base(P.glassTeal);
      b.mixColor(mesh, P.gunmetal, 0.85);
      b.mixColor(smoke, P.dustDark, 0.4);               // cathode sputter on the glass
      b.mixColor(dust, P.dustPale, 0.25);

      b.roughFlat(0.1);
      b.roughMix(mesh, 0.5, 1);
      b.roughMix(dust, 0.6, 0.6);
      b.metalFlat(0);
      b.metalMix(mesh, 1, 0.9);

      b.emissive(filament, P.nixieOrange, 1.0);
      b.emissive(glowBand.clone().mul(0.35), P.nixieOrange, 0.5);

      const op = Field.filled(n, 0.18)
        .maxWith(mesh)
        .maxWith(filament)
        .maxWith(smoke.clone().mul(0.6))
        .maxWith(dust.clone().mul(0.5));
      b.alpha(op.clamp01());

      b.addHeight(mesh, 0.18);
      b.normalStrength = 0.8; b.aoStrength = 0.9;
    },
  },

  phosphor_green: {
    label: 'Terminal phosphor screen',
    tile: 0.5, normalScale: 0.3,
    emissiveIntensity: 2.6,
    notes: 'The only acid green in the project. Aperture triads and scanlines.',
    bake(b) {
      const n = b.n, s = b.seed;
      const scan = stripeTile(n, { axis: 'y', period: Math.max(3, n / 128), duty: 0.55, soft: 0.35 });
      const triad = stripeTile(n, { axis: 'x', period: Math.max(3, n / 170), duty: 0.6, soft: 0.4 });
      const vign = new Field(n).each((_, x, y) => {
        const dx = (x / n - 0.5) * 2, dy = (y / n - 0.5) * 2;
        return clamp(1 - (dx * dx + dy * dy) * 0.55, 0, 1);
      });
      const rows = stripeTile(n, { axis: 'y', period: n / 18, duty: 0.42, soft: 0.12 });
      const glyphs = fbmTile(n, { seed: s + 1, freq: 30, octaves: 2 }).stretch(1, 0.35).smoothstep(0.5, 0.62);
      const burn = fbmTile(n, { seed: s + 2, freq: 4, octaves: 3 }).smoothstep(0.55, 0.9);
      const dust = makeGrunge({ n, seed: s + 3, type: 'dust', amount: 0.45 });
      const scuff = scratchTile(n, { seed: s + 4, count: 18, angle: 0.3, angleJitter: 1.4, length: 0.2, width: 1, depth: 0.5 });

      b.base('#0a0f0b');
      b.mixColor(dust, P.dustPale, 0.12);
      b.mixColor(scuff, P.ashGrey, 0.2);

      b.roughFlat(0.2);                                 // CRT face glass
      b.roughMix(dust, 0.5, 0.7);
      b.roughMix(scuff, 0.6, 0.8);
      b.metalFlat(0);

      const lit = glyphs.clone().mul(rows).mul(scan).mul(triad).mul(vign);
      b.emissive(lit, P.phosphorGreen, 1.15);
      b.emissive(vign.clone().mul(0.10), P.phosphorDim, 1);   // the tube's own glow
      b.emissive(burn.clone().mul(0.07), P.phosphorGreen, 1); // burn-in ghost

      b.addHeight(scan.clone().mul(0.2), 0.03);
      b.normalStrength = 0.5; b.aoStrength = 0.6;
    },
  },

  neon_tube: {
    label: 'Neon sign tube',
    tile: 0.6, normalScale: 0.5,
    emissiveIntensity: 3.4,
    notes: 'Ruby neon in a glass tube. Hot core, dusty top, one dead segment.',
    bake(b) {
      const n = b.n, s = b.seed;
      // The tube's cross-section runs along V: hot in the middle, dark at the rim.
      const core = new Field(n).each((_, x, y) => {
        const t = Math.abs(y / (n - 1) - 0.5) * 2;
        return clamp(1 - t * t, 0, 1);
      });
      const dead = fbmTile(n, { seed: s + 1, freq: 3, octaves: 2 }).stretch(1, 0.02).smoothstep(0.34, 0.5);
      const dust = makeGrunge({ n, seed: s + 2, type: 'dust', amount: 0.6 })
        .mul(gradientTile(n, { axis: 'y', from: 1, to: 0, power: 2.2 }));
      const flicker = fbmTile(n, { seed: s + 3, freq: 9, octaves: 2 }).stretch(1, 0.05).scaleBias(0.25, 0.8);
      const glassGrain = fbmTile(n, { seed: s + 4, freq: 26, octaves: 2 });

      b.base('#2a1414');
      b.mixColor(core.clone().pow(3), P.neonRuby, 0.5);
      b.mixColor(dust, P.dustPale, 0.4);
      b.mulLuma(glassGrain, 0.94, 1.06);

      b.roughFlat(0.18);
      b.roughMix(dust, 0.8, 0.9);                       // dust settles on the top of the tube
      b.metalFlat(0);

      b.emissive(core.clone().pow(1.4).mul(dead).mul(flicker), P.neonRuby, 1.2);
      b.emissive(core.clone().pow(6).mul(dead), P.applianceCream, 0.5);   // white-hot centre

      b.addHeight(core, 0.25);
      b.addHeight(glassGrain, 0.02);
      b.normalStrength = 0.8; b.aoStrength = 0.6;
    },
  },

  /**
   * Generic emissive panel — the one material whose colour is a parameter.
   *
   * The emissive map is a near-white frosted diffuser, so `material('emissive',
   * { color })` tints the glow to anything: a warm ceiling fixture, a red
   * warning lamp, an amber gauge backlight. Pass `emissiveIntensity` to set
   * how hard it blooms.
   */
  emissive_panel: {
    label: 'Emissive diffuser panel (colour is a parameter)',
    tile: 0.7, normalScale: 0.4,
    emissiveIntensity: 1.9,
    colorDrivesEmissive: true,
    notes: "art.material('emissive', { color:'#ffd27a', emissiveIntensity: 2.4 })",
    bake(b) {
      const n = b.n, s = b.seed;
      const frost = fbmTile(n, { seed: s + 1, freq: 18, octaves: 3 });
      const uneven = warpedTile(n, { seed: s + 2, freq: 3, octaves: 3, warp: 14 });
      const dust = makeGrunge({ n, seed: s + 3, type: 'dust', amount: 0.7 });
      const dead = fbmTile(n, { seed: s + 4, freq: 4, octaves: 3 }).smoothstep(0.72, 0.92);
      const flies = dotTile(n, { seed: s + 5, count: Math.round(14 * (n / 512) * (n / 512)), radius: 3 * (n / 512), radiusJitter: 0.9, falloff: 1.4 });
      const crack = crackTile(n, { seed: s + 6, cells: 6, width: 0.02, warp: 5 }).mul(0.5);

      b.base(P.applianceCream);
      b.mulLuma(frost, 0.94, 1.05);
      b.mixColor(dust, P.dustDark, 0.28);               // twenty years of dust on the diffuser
      b.mixColor(flies, P.charcoal, 0.8);               // and everything that flew into it
      b.mixColor(crack, P.boneShadow, 0.5);

      b.roughFlat(0.34);                                // moulded acrylic
      b.roughMix(dust, 0.72, 0.7);
      b.metalFlat(0);

      // Near-white so `material.emissive` is free to be any colour at all.
      const lit = uneven.clone().scaleBias(0.22, 0.78)
        .mul(frost.clone().scaleBias(0.18, 0.86))
        .mul(dead.clone().invert().scaleBias(0.75, 0.25))
        .mul(dust.clone().invert().scaleBias(0.4, 0.6))
        .mul(flies.clone().invert());
      b.emissive(lit, '#ffffff', 1);

      b.addHeight(frost, 0.05);
      b.subHeight(crack, 0.1);
      b.normalStrength = 0.6; b.aoStrength = 0.8;
    },
  },
};

/**
 * Generic ids other modules ask for, resolved to real materials.
 *
 * WORLD, STORY and ENTITIES describe surfaces in plain language — "wood",
 * "metal", "glass" — and should not have to know that the wood in this project
 * is specifically weathered five-board planking. Every alias points at a
 * genuinely different material: the whole purpose is that a street of buildings
 * reads as a street of buildings rather than as one grey wall repeated.
 */
export const MATERIAL_ALIASES = {
  // masonry and render
  concrete: 'concrete_cracked',
  concrete_wall: 'concrete_stained',
  cement: 'concrete_cracked',
  rubble: 'concrete_cracked',
  stone: 'concrete_cracked',
  rock: 'concrete_cracked',
  plaster: 'plaster_cracked',
  stucco: 'plaster_cracked',
  drywall: 'plaster_cracked',
  wall: 'plaster_cracked',
  brick: 'brick_scorched',
  masonry: 'brick_scorched',

  // metals
  metal: 'rusted_steel',
  steel: 'rusted_steel',
  iron: 'rusted_steel',
  rust: 'rusted_steel',
  scrap: 'rusted_steel',
  painted_metal: 'painted_steel_faded',
  paint: 'painted_steel_faded',
  machine: 'painted_steel_faded',
  corrugated: 'galvanised_corrugated',
  tin: 'galvanised_corrugated',
  roof: 'galvanised_corrugated',
  siding: 'galvanised_corrugated',
  chrome: 'chrome_pitted',
  trim: 'chrome_pitted',
  copper: 'copper_verdigris',
  brass: 'copper_verdigris',
  pipe: 'copper_verdigris',
  vault: 'vault_steel',
  bulkhead: 'vault_steel',

  // wood
  wood: 'weathered_plank',
  plank: 'weathered_plank',
  board: 'weathered_plank',
  fence: 'weathered_plank',
  timber: 'dead_wood',
  tree: 'dead_wood',
  trunk: 'dead_wood',
  bark: 'dead_wood',
  branch: 'dead_wood',

  // ground
  asphalt: 'asphalt_cracked',
  road: 'asphalt_cracked',
  tarmac: 'asphalt_cracked',
  pavement: 'asphalt_cracked',
  dirt: 'dry_dirt',
  ground: 'dry_dirt',
  soil: 'dry_dirt',
  mud: 'dry_dirt',
  gravel: 'dry_dirt',
  sand: 'sand_drift',
  dune: 'sand_drift',
  cracked: 'cracked_earth',
  playa: 'cracked_earth',
  irradiated: 'ash',
  soot: 'ash',

  // glass and light
  glass: 'glass_dirty',
  window: 'glass_dirty',
  windshield: 'glass_dirty',
  broken_glass: 'glass_shattered',
  shattered: 'glass_shattered',
  emissive: 'emissive_panel',
  light: 'emissive_panel',
  lamp: 'emissive_panel',
  bulb: 'emissive_panel',
  neon: 'neon_tube',
  screen: 'phosphor_green',
  terminal: 'phosphor_green',
  crt: 'phosphor_green',
  monitor: 'phosphor_green',
  gauge: 'nixie_glass',
  nixie: 'nixie_glass',

  // soft goods and props
  fabric: 'canvas_tarp',
  cloth: 'canvas_tarp',
  canvas: 'canvas_tarp',
  tarp: 'canvas_tarp',
  awning: 'canvas_tarp',
  leather: 'leather_worn',
  rubber: 'rubber_perished',
  tyre: 'rubber_perished',
  tire: 'rubber_perished',
  hose: 'rubber_perished',
  plastic: 'bakelite_cream',
  bakelite: 'bakelite_cream',
  enamel: 'enamel_appliance_turquoise',
  appliance: 'enamel_appliance_turquoise',
  porcelain: 'enamel_appliance_turquoise',
  counter: 'enamel_appliance_turquoise',
  vinyl: 'vinyl_diner_red',
  upholstery: 'vinyl_diner_red',
  seat: 'vinyl_diner_red',
  booth: 'vinyl_diner_red',
  bone: 'bone_bleached',
  skeleton: 'bone_bleached',
  skull: 'bone_bleached',
};

/** Resolve a possibly-generic id to a defined material id, or null. */
export function resolveMaterialId(id) {
  if (MATERIAL_DEFS[id]) return id;
  const a = MATERIAL_ALIASES[id];
  if (a && MATERIAL_DEFS[a]) return a;
  // tolerate casing and separator drift from other modules
  const norm = String(id).toLowerCase().replace(/[\s-]+/g, '_');
  if (MATERIAL_DEFS[norm]) return norm;
  const b = MATERIAL_ALIASES[norm];
  return (b && MATERIAL_DEFS[b]) ? b : null;
}

// ---------------------------------------------------------------------------
// material construction
// ---------------------------------------------------------------------------

const NUMERIC_OVERRIDES = new Set([
  'roughness', 'metalness', 'opacity', 'aoMapIntensity', 'envMapIntensity',
  'emissiveIntensity', 'clearcoat', 'clearcoatRoughness', 'transmission',
  'ior', 'reflectivity', 'sheen', 'iridescence', 'alphaTest', 'displacementScale',
]);

/**
 * Build a THREE material from a def and its baked texture set.
 * `overrides` accepts any material property plus:
 *   color        string | number | THREE.Color
 *   repeat       [u, v]   — clones the maps, so texel density is per-instance
 *   normalScale  number
 */
export function createMaterial(def, set, overrides = {}) {
  const params = {
    map: set.albedo,
    normalMap: set.normal,
    roughnessMap: set.orm,   // G
    metalnessMap: set.orm,   // B
    aoMap: set.orm,          // R
    roughness: 1,
    metalness: 1,
    aoMapIntensity: def.aoIntensity ?? 1,
    envMapIntensity: def.envMapIntensity ?? 1,
    ...(def.props || {}),
  };
  if (set.emissive) {
    params.emissive = new THREE.Color(0xffffff);
    params.emissiveMap = set.emissive;
    params.emissiveIntensity = def.emissiveIntensity ?? 1;
  }
  if (set.hasAlpha) params.transparent = true;

  if (def.colorDrivesEmissive) params.color = new THREE.Color(0.16, 0.16, 0.16);

  const Ctor = def.physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const mat = new Ctor(params);
  const ns = def.normalScale ?? 1;
  mat.normalScale.set(ns, ns);
  mat.name = def.id;
  mat.userData.artId = def.id;
  mat.userData.tile = def.tile ?? 1;

  applyOverrides(mat, overrides, def);
  if (def.colorDrivesEmissive) mat.color.setRGB(0.16, 0.16, 0.16);
  return mat;
}

const MAP_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];

export function applyOverrides(mat, overrides, def) {
  if (!overrides) return mat;
  for (const [k, v] of Object.entries(overrides)) {
    if (v === undefined) continue;
    if (k === 'repeat') {
      const [u, w] = Array.isArray(v) ? v : [v, v];
      const seen = new Map();
      for (const key of MAP_KEYS) {
        const t = mat[key];
        if (!t) continue;
        let c = seen.get(t);
        if (!c) {
          c = t.clone();          // shares `source`, so no extra GPU upload
          c.repeat.set(u, w);
          c.needsUpdate = true;
          seen.set(t, c);
        }
        mat[key] = c;
      }
      mat.userData.repeat = [u, w];
    } else if (k === 'color' || k === 'emissive') {
      const c = v && v.isColor ? v.clone() : new THREE.Color(v);
      // On the emissive panel, "colour" means the colour of the light. Callers
      // asking for a red lamp mean a red glow, not a red piece of plastic.
      if (k === 'color' && def && def.colorDrivesEmissive) {
        mat.emissive = c;
        mat.color.setRGB(0.16, 0.16, 0.16);
      } else {
        mat[k] = c;
      }
    } else if (k === 'normalScale') {
      mat.normalScale.set(v, v);
    } else if (NUMERIC_OVERRIDES.has(k)) {
      mat[k] = v;
    } else if (k in mat) {
      mat[k] = v;
    }
  }
  if (def && overrides.transparent) mat.depthWrite = overrides.depthWrite ?? mat.depthWrite;
  mat.needsUpdate = true;
  return mat;
}

/**
 * Bake resolution for a def, chosen to hold texel density in a one-stop band
 * rather than to fill memory. A 0.8 m bakelite housing at 256² carries 320
 * texels per metre; a 3 m concrete wall at 1024² carries 341. They match.
 *
 *   tile <= 1.25 m   ->  half the base (small props)
 *   hero             ->  hero size (the two surfaces that fill the frame)
 *   otherwise        ->  base
 */
export function resolutionFor(def, base, heroBase) {
  if (def.hero) return heroBase;
  if ((def.tile ?? 1) <= 1.25) return Math.max(128, base >> 1);
  return base;
}

/** Texels per metre a def will actually deliver — used by the README table. */
export function texelDensity(def, base, heroBase) {
  return Math.round(resolutionFor(def, base, heroBase) / (def.tile ?? 1));
}

// Stamp ids onto the defs so recipes never have to repeat themselves.
for (const [id, def] of Object.entries(MATERIAL_DEFS)) def.id = id;

export const MATERIAL_IDS = Object.keys(MATERIAL_DEFS);

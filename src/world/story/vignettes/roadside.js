import * as THREE from 'three';
import { C, DEG, box, cyl, sph, cone, tor, put, rot, scl, grp } from '../StoryKit.js';
import {
  floorSlab, groundPatch, litter, rubblePile, fenceRun,
  corrugated, utilityPole, pillar, wallRun,
} from '../props/Structure.js';
import {
  bench, mattress, pram, sandpit, swingFrame, swingSeat, roundabout, seesaw,
  vendingMachine, wheelchair, shelfUnit, stool, sandbagWall, oilDrum,
} from '../props/Furniture.js';
import {
  suitcase, briefcase, doll, shoes, teddy, brassPile, bucketProp, jerryCan,
  tinCan, bottle, cookFire, ragPole, fedoraProp, toolbox, cigarettePack,
  gasMaskProp, noteSheet, papers, cableRun,
} from '../props/Smalls.js';
import { car } from '../props/Vehicle.js';
import * as W from '../Writing.js';
import { at, skel, skelSupine, skelCurled, vignette } from './_util.js';

const HALF_PI = Math.PI / 2;

/**
 * Roadside vignettes — what the highway kept.
 */

// ---------------------------------------------------------------------------

export const familyCar = vignette({
  id: 'story.familycar',
  label: 'SHOULDER, MILE 41',
  story: 'The wagon is stripped and every door is open, the cases are still strapped to the roof, and four sets of prints lead away from it.',
  tags: ['roadside', 'highway'],
  anchor: { near: 'overpass', offset: [34, -66], rotY: 62 },
  footprint: [12, 14],
  approach: { az: 12, dist: 8.5, eye: 1.7 },
  discoverRadius: 14,
  xp: 40,
  build(p) {
    groundPatch(p, 14, 16, { y: 0.014, color: C.asphaltBlack });
    at(p, box(9, 0.06, 16, C.asphaltBlack, 'struct'), 2.4, 0.03, 0);
    for (let i = 0; i < 8; i++) at(p, box(0.16, 0.02, 1.6, C.applianceCream), 2.4, 0.07, -7 + i * 2.0);

    at(p, car({
      style: 'wagon', color: C.fadedTurquoise, seed: 11,
      doorsOpen: [0, 1, 2, 3], hoodOpen: true, stripped: true, roofRack: true,
      flats: [0, 1, 2, 3], wheelsMissing: [3],
    }), 0, 0, 0, 8);

    // the luggage they could not carry
    at(p, suitcase({ color: C.leatherDark }), -0.35, 1.62, -1.0, 6);
    at(p, suitcase({ color: C.leatherTan, w: 0.54, d: 0.4 }), 0.42, 1.62, -0.2, -12);
    at(p, box(0.9, 0.2, 0.5, C.canvasOlive), 0.0, 1.66, 0.9, 4);
    for (let i = 0; i < 3; i++) {
      p.add(cyl(0.008, 0.008, 1.7, 4, C.leatherDark).translateY(1.66).translateZ(-1.2 + i * 1.1).rotateZ(HALF_PI));
    }

    // ...and the things they dropped getting out
    at(p, doll({ h: 0.26 }), 1.9, 0.02, 1.5, 0, { rz: 88 });
    at(p, shoes({ child: true }), -2.3, 0.02, 2.4, 24);
    at(p, tinCan({ open: true }), -1.6, 0.02, -1.9, 0, { rz: 90 });
    at(p, papers({ count: 3, spread: 0.5, flutter: true, seed: 8 }), 2.6, 0.03, 2.2, 0);

    // two big, two small, walking away from the road
    p.add(W.decal(p.kit, W.footprintsTexture({ sets: [23, 21, 14, 12] }), 7.5, 10,
      { x: -5.4, y: 0.03, z: 3.4, rx: -HALF_PI, rz: 0.42, opacity: 0.85 }));

    litter(p, 8, 10, { seed: 12, count: 26 });
    p.solid(-1.1, 0, -2.5, 1.1, 1.4, 2.5);
  },
});

// ---------------------------------------------------------------------------

export const checkpoint = vignette({
  id: 'story.checkpoint',
  label: 'CONTROL POINT FOUR',
  story: 'The sandbags and the tripod face away from the city, and all the spent brass is on the soldiers\' side.',
  tags: ['roadside', 'highway'],
  anchor: { near: 'overpass', offset: [-88, -24], rotY: 152 },
  footprint: [18, 16],
  approach: { az: 0, dist: 11, eye: 1.72 },
  discoverRadius: 18,
  xp: 55,
  build(p) {
    groundPatch(p, 20, 18, { y: 0.012, color: C.dustDark });
    at(p, box(10, 0.06, 20, C.asphaltBlack, 'struct'), 0, 0.03, 0);
    for (let i = 0; i < 9; i++) at(p, box(0.16, 0.02, 1.6, C.applianceCream), 0, 0.07, -8 + i * 2.0);

    // the emplacement, facing the wrong way
    sandbagWall(p, 5.4, { h: 4, x: -2.6, z: 0, ry: 0, seed: 3 });
    sandbagWall(p, 5.4, { h: 4, x: 3.2, z: 0, ry: 0, seed: 9 });
    sandbagWall(p, 2.6, { h: 3, x: 0.3, z: -1.6, ry: 78, seed: 15 });

    // a tripod with nothing on it any more
    const tri = grp();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      const leg = cyl(0.022, 0.026, 1.0, 5, C.gunmetal, 'metal');
      rot(leg, Math.cos(a) * 0.34, 0, -Math.sin(a) * 0.34);
      put(leg, Math.sin(a) * 0.17, 0.5, Math.cos(a) * 0.17);
      tri.add(leg);
    }
    tri.add(put(box(0.16, 0.1, 0.3, C.gunmetal, 'metal'), 0, 1.0, 0));
    tri.add(put(cyl(0.03, 0.03, 0.22, 7, C.gunmetal, 'metal'), 0, 1.1, 0.06));
    at(p, tri, -0.9, 0, -0.9, 4);

    // every last case is on this side of the bags
    at(p, brassPile({ count: 90, r: 0.9, seed: 4 }), -1.1, 0.02, -1.5, 0);
    at(p, brassPile({ count: 60, r: 0.7, seed: 5 }), 2.4, 0.02, -1.3, 0);
    for (let i = 0; i < 4; i++) at(p, box(0.14, 0.12, 0.24, C.oliveDrab, 'metal'), -2.2 + i * 0.4, 0.06, -2.1, p.rng.range(0, 90));
    at(p, oilDrum({ tipped: true }), 4.4, 0, -2.4, 0);
    at(p, jerryCan({}), -3.6, 0, -2.2, 22);

    // ...and everything on the other side belonged to somebody walking
    const drops = [
      [-3.4, 3.2, 20, C.leatherTan], [-1.2, 4.4, -46, C.leatherDark], [1.6, 3.0, 62, C.woodBrown],
      [3.4, 4.8, 8, C.leatherTan], [-2.4, 6.0, -18, C.leatherDark], [0.4, 6.6, 40, C.woodBrown],
    ];
    for (const [x, z, r, col] of drops) at(p, suitcase({ color: col }), x, 0.02, z, r, { rz: p.rng.chance(0.4) ? 90 : 0 });
    at(p, pram({ tipped: true }), 2.5, 0.24, 5.6, 118);
    at(p, shoes({ apart: 0.5 }), -0.6, 0.02, 3.6, 34);
    at(p, teddy({ h: 0.24 }), 0.9, 0.02, 4.2, 0, { rz: 74 });
    at(p, fedoraProp({}), -4.2, 0.02, 4.6, 0);
    at(p, doll({ h: 0.28 }), -1.9, 0.02, 5.4, 0, { rz: 92 });

    // the barrier board, with the procedure on it and not the reason
    at(p, box(3.2, 0.24, 0.1, C.applianceCream, 'gloss'), 0.4, 1.05, 2.6, 0);
    for (const sx of [-1, 1]) at(p, box(0.12, 1.1, 0.12, C.woodDeep), 0.4 + sx * 1.5, 0.55, 2.6, 0);
    for (let i = 0; i < 6; i++) at(p, box(0.5, 0.26, 0.11, C.vinylRed, 'gloss'), -1.0 + i * 0.56, 1.05, 2.58, 0);
    p.add(W.decal(p.kit, W.stencilTexture('CONTROL POINT 4\nHAVE PAPERS READY', { color: C.dieselBlue, size: 52, w: 512, h: 200 }),
      2.4, 0.94, { x: 0.4, y: 1.9, z: 2.55 }));
    at(p, box(2.5, 0.9, 0.06, C.applianceCream, 'gloss'), 0.4, 1.9, 2.62, 0);

    utilityPole(p, { x: -5.6, z: -1.0, h: 6.6 });
    fenceRun(p, 9, { x: 6.2, z: 2.0, ry: 90, h: 2.0, seed: 7, down: 0.5 });
    litter(p, 14, 14, { seed: 21, count: 60 });
  },
});

// ---------------------------------------------------------------------------

export const busStop = vignette({
  id: 'story.busstop',
  label: 'MILL ROAD HALT',
  story: 'He is sitting up straight on the bench with his hat on and his case on his knees, waiting for the 7:40.',
  tags: ['roadside'],
  anchor: { near: 'coldspring', offset: [124, 26], rotY: -84 },
  footprint: [8, 8],
  approach: { az: 0, dist: 5.6, eye: 1.68 },
  discoverRadius: 11,
  xp: 35,
  build(p) {
    floorSlab(p, 4.6, 2.8, { color: C.concreteLight, thickness: 0.12, skirt: 0.7, tile: 0.5 });
    at(p, box(9, 0.06, 5, C.asphaltBlack, 'struct'), 0, 0.02, 4.2);

    // the shelter
    for (const sx of [-1, 1]) {
      at(p, box(0.1, 2.3, 0.1, C.gunmetal, 'metal'), sx * 1.9, 1.15, -1.1);
      at(p, box(0.1, 2.3, 0.1, C.gunmetal, 'metal'), sx * 1.9, 1.15, 1.0);
    }
    at(p, box(4.2, 0.12, 2.5, C.rustOrange, 'metal'), 0, 2.34, -0.05, 0, { rx: -4 });
    at(p, box(4.0, 2.2, 0.08, C.applianceMint, 'gloss'), 0, 1.1, -1.16);
    for (const sx of [-1, 1]) at(p, box(0.08, 2.2, 2.0, C.applianceMint, 'gloss'), sx * 1.94, 1.1, -0.06);

    at(p, bench({ len: 2.6 }), 0, 0, -0.7, 0);
    // upright, hat on, case on the knees. Nothing else in the frame.
    skel(p, { pose: 'waiting', wear: ['fedora', 'tie', 'shoes'], jitter: 1.5 }, -0.35, 0.5, -0.62, 0);
    at(p, briefcase({}), -0.35, 0.5, -0.26, 4, { rx: -9 });

    p.add(W.panel(p.kit, W.timetableTexture({}), 0.5, 0.75, { x: 1.35, y: 1.35, z: -1.1 }));
    at(p, box(0.58, 0.83, 0.04, C.gunmetal, 'metal'), 1.35, 1.35, -1.13);

    at(p, tinCan({ open: true }), 1.5, 0.02, 0.5, 0, { rz: 90 });
    at(p, cigarettePack({}), 0.7, 0.5, -0.7, 26);
    for (let i = 0; i < 9; i++) {
      at(p, cyl(0.0035, 0.0035, 0.028, 5, C.paperCream), 0.9 + p.rng.jit(0.4), 0.015, -0.1 + p.rng.jit(0.4), 0, { rz: 90 });
    }
    utilityPole(p, { x: 3.0, z: -1.6, h: 6.2 });
    litter(p, 4, 3, { seed: 31, count: 14 });
    p.solid(-1.4, 0, -1.05, 1.4, 0.95, -0.35);
  },
});

// ---------------------------------------------------------------------------

export const playground = vignette({
  id: 'story.playground',
  label: 'BUNKER HILL PLAYGROUND',
  story: 'Somebody built a raider camp inside a children\'s playground: sandbags in the sandpit, a cook fire in the paddling pool.',
  tags: ['openGround', 'town'],
  anchor: { near: 'coldspring', offset: [66, 106], rotY: -128 },
  footprint: [16, 16],
  approach: { az: 0, dist: 10, eye: 1.72 },
  discoverRadius: 17,
  xp: 50,
  build(p) {
    groundPatch(p, 18, 18, { y: 0.012, color: C.dustDark });
    fenceRun(p, 11, { x: 0, z: 6.4, ry: 0, h: 1.5, seed: 2, down: 0.6 });
    fenceRun(p, 11, { x: -6.0, z: 0.8, ry: 90, h: 1.5, seed: 4, down: 0.45 });
    fenceRun(p, 11, { x: 6.0, z: 0.8, ry: 90, h: 1.5, seed: 6, down: 0.5 });

    // sandpit, with a firing position in it
    at(p, sandpit({ w: 3.4, d: 3.4 }), -3.0, 0, 1.2, 0);
    sandbagWall(p, 2.8, { h: 3, x: -3.0, z: 0.0, ry: 6, seed: 11 });
    sandbagWall(p, 1.6, { h: 3, x: -4.3, z: 1.3, ry: 84, seed: 12 });
    at(p, box(0.12, 0.05, 0.24, C.rustOrange, 'metal'), -3.2, 0.62, 0.1, 0);
    at(p, brassPile({ count: 34, r: 0.5, seed: 13 }), -3.0, 0.11, 1.0, 0);
    at(p, box(0.3, 0.14, 0.16, C.applianceButter, 'gloss'), -2.2, 0.12, 1.9, 24);   // a bucket-and-spade, still there

    // the roundabout, being used as a bed
    const ra = at(p, roundabout({ r: 1.5 }), 2.6, 0, 1.6, 0);
    at(p, mattress({ w: 0.85, len: 1.8, color: C.canvasOlive }), 2.6, ra.userData.topY, 1.6, 34);
    at(p, box(0.34, 0.12, 0.24, C.leatherDark), 2.0, ra.userData.topY + 0.2, 1.0, 40);

    // the paddling pool, being used as a hearth
    at(p, tor(1.35, 0.16, C.turquoisePastel, 'gloss', 5, 18), 0.4, 0.16, 4.4, 0, { rx: 90 });
    at(p, cyl(1.35, 1.35, 0.02, 18, C.turquoisePastel, 'gloss'), 0.4, 0.03, 4.4, 0);
    at(p, cookFire({ r: 0.5, seed: 5 }), 0.4, 0.04, 4.4, 0);
    at(p, box(0.06, 1.4, 0.06, C.gunmetal, 'metal'), -0.3, 0.7, 4.4, 0, { rz: 22 });
    at(p, box(0.06, 1.4, 0.06, C.gunmetal, 'metal'), 1.1, 0.7, 4.4, 0, { rz: -22 });
    at(p, box(1.5, 0.05, 0.05, C.gunmetal, 'metal'), 0.4, 1.32, 4.4, 0);
    at(p, bucketProp({ color: C.soot }), 0.4, 1.0, 4.4, 0);
    at(p, stool({ h: 0.42, color: C.woodDeep }), 1.8, 0, 4.1, 0);
    at(p, oilDrum({ open: true, color: C.rustDeep }), -1.6, 0, 4.9, 0);

    // the swings
    const sf = at(p, swingFrame({ w: 3.2, h: 2.4 }), 3.4, 0, -2.6, 12);
    at(p, swingSeat({ dropY: 2.4, len: 1.6, angle: 0.14 }), 2.6, 0, -2.6, 12);
    at(p, swingSeat({ dropY: 2.4, len: 1.05, angle: -0.1 }), 4.2, 0, -2.6, 12);
    // hooks and rags on the crossbar, which is the part that is not funny
    for (let i = 0; i < 4; i++) {
      const x = 2.2 + i * 0.8;
      p.add(put(tor(0.07, 0.012, C.gunmetal, 'metal', 4, 9, Math.PI * 1.4), x, 2.28, -2.6));
      at(p, box(0.16, 0.5, 0.03, p.rng.pick([C.canvasFaded, C.bloodDried, C.oliveDrab])), x, 2.0, -2.62, p.rng.range(0, 90));
    }
    at(p, seesaw({ len: 2.6, tilt: -0.3 }), -3.4, 0, -3.0, 68);

    // a totem, because they always make one
    at(p, cyl(0.06, 0.07, 2.2, 6, C.woodDeep), -0.8, 1.1, -1.8, 0);
    at(p, ragPole({ h: 2.0, rag: C.bloodDried }), -0.5, 0, -2.1, 0);
    at(p, sph(0.1, C.boneShadow, 'matte', 8, 6), -0.8, 2.2, -1.8, 0);
    at(p, box(0.14, 0.06, 0.12, C.bone), -0.8, 2.12, -1.74, 0);

    // sprayed on the outside of the fence, facing the way in. It is about the
    // toll, not about the playground.
    p.add(W.decal(p.kit, W.graffitiTexture('TOLL\n4 CAPS', { color: C.bloodDried, size: 74, w: 512, h: 256, seed: 6 }),
      2.2, 1.1, { x: -3.0, y: 1.0, z: 6.5 }));

    at(p, tinCan({ open: true }), 1.2, 0.02, 3.2, 0, { rz: 90 });
    at(p, bottle({ h: 0.26, color: C.woodDeep }), -0.4, 0.02, 3.6, 0, { rz: 90 });
    at(p, teddy({ h: 0.26 }), -2.2, 0.12, 2.4, 0, { rz: 96 });
    litter(p, 12, 12, { seed: 41, count: 60 });
    p.light({ color: 0xff8a3c, intensity: 1.8, distance: 6, x: 0.4, y: 0.5, z: 4.4, flicker: { amp: 0.4, speed: 8 } });
  },
});

// ---------------------------------------------------------------------------

export const vendingMachineScene = vignette({
  id: 'story.vending',
  label: 'CORNER OF SIXTH',
  story: 'He cut the chain, prised the machine open with a crowbar, and it was already empty.',
  tags: ['roadside', 'town'],
  anchor: { near: 'coldspring', offset: [46, -102], rotY: 34 },
  footprint: [7, 7],
  approach: { az: -18, dist: 5.0, eye: 1.68 },
  discoverRadius: 10,
  xp: 30,
  build(p) {
    floorSlab(p, 4.4, 3.6, { color: C.concreteLight, thickness: 0.12, skirt: 0.8, tile: 0.5 });
    at(p, box(8, 0.06, 4, C.asphaltBlack, 'struct'), 0, 0.02, 3.4);

    // lamppost
    at(p, cyl(0.09, 0.12, 4.2, 8, C.gunmetal, 'metal'), -1.3, 2.1, -0.6, 0);
    at(p, box(0.14, 0.14, 0.9, C.gunmetal, 'metal'), -1.3, 4.2, -0.2, 0, { rx: 12 });
    at(p, box(0.3, 0.16, 0.5, C.applianceCream, 'gloss'), -1.3, 4.1, 0.24, 0);

    const vm = at(p, vendingMachine({ color: C.vinylRed }), -0.4, 0, -0.5, 18);
    // door sprung, and there is nothing behind it
    at(p, box(0.06, 1.3, 0.62, C.vinylRed, 'gloss'), 0.28, 0.95, 0.1, 18, { rz: -6 });
    at(p, box(0.6, 1.2, 0.4, C.charcoal), -0.44, 0.9, -0.42, 18);
    // ...except the coin box, which is full
    at(p, box(0.22, 0.16, 0.16, C.gunmetal, 'metal'), 0.5, 0.05, 0.55, -24);
    for (let i = 0; i < 26; i++) {
      at(p, cyl(0.014, 0.014, 0.003, 10, C.brassDull, 'metal'),
        0.55 + p.rng.jit(0.36), 0.006, 0.62 + p.rng.jit(0.34), 0, { rx: p.rng.chance(0.2) ? 90 : 0 });
    }

    // the chain he cut, still hanging off the post
    p.add(cableRun({ from: [-1.24, 1.1, -0.56], to: [-0.85, 0.62, -0.2], color: C.gunmetal, sag: 0.18, segs: 5, r: 0.018 }));
    p.add(cableRun({ from: [-0.85, 0.62, -0.2], to: [-0.5, 0.03, 0.5], color: C.gunmetal, sag: 0.05, segs: 4, r: 0.018 }));

    // and the man who did it, sitting down afterwards
    skel(p, { pose: 'slumped', wear: ['cap'], jitter: 3 }, 1.35, 0.25, 0.55, -128);
    const cutters = grp();
    cutters.add(put(box(0.05, 0.05, 0.62, C.vinylRedDeep), -0.05, 0, 0));
    cutters.add(put(box(0.05, 0.05, 0.62, C.vinylRedDeep), 0.05, 0, 0));
    cutters.add(put(box(0.14, 0.06, 0.16, C.gunmetal, 'metal'), 0, 0, -0.36));
    at(p, cutters, 1.05, 0.05, 0.15, 62, { rz: 6 });

    at(p, bottle({ h: 0.26, color: C.glassTeal }), 1.6, 0.02, 1.0, 0, { rz: 90 });
    litter(p, 4, 3.4, { seed: 51, count: 24 });
    p.solid(-0.85, 0, -0.95, 0.05, 1.9, -0.05);
  },
});

// ---------------------------------------------------------------------------

export const riverbedPram = vignette({
  id: 'story.pram',
  label: 'THE DRY BED',
  story: 'A pram is standing upright in the middle of a river that is not there any more.',
  tags: ['openGround', 'river'],
  anchor: { near: 'coldspring', offset: [-58, -178], rotY: 0 },
  footprint: [16, 16],
  approach: { az: 0, dist: 9.0, eye: 1.7, pitch: -6 },
  discoverRadius: 16,
  xp: 45,
  build(p) {
    groundPatch(p, 22, 22, { y: 0.01, color: C.dustDark });
    // cracked mud plates
    for (let i = 0; i < 70; i++) {
      const a = p.rng.range(0, Math.PI * 2);
      const r = Math.sqrt(p.rng.next()) * 9;
      at(p, box(p.rng.range(0.5, 1.5), 0.03, p.rng.range(0.5, 1.5), p.rng.chance(0.4) ? C.dustPale : C.dustOchre),
        Math.cos(a) * r, 0.018, Math.sin(a) * r, p.rng.range(0, 90));
    }

    // that is the whole scene
    at(p, pram({ hood: true }), 0, 0, 0, -24);
    at(p, doll({ h: 0.3 }), 0.05, 0.5, -0.05, 40, { rz: 74 });

    // the river's other leavings, far enough away not to crowd it
    at(p, tor(0.34, 0.03, C.rustDeep, 'metal', 4, 14), -5.2, 0.06, 3.4, 0, { rz: 74, rx: 8 });
    at(p, box(1.6, 0.12, 0.5, C.woodGrey), 6.0, 0.06, -2.6, 34, { rz: 4 });
    at(p, box(1.4, 0.1, 0.45, C.woodGrey), 6.3, 0.14, -2.2, 28, { rz: -6 });
    at(p, tinCan({ open: true }), -3.4, 0.02, -4.2, 0, { rz: 90 });
    for (let i = 0; i < 5; i++) {
      at(p, cyl(0.04, 0.05, p.rng.range(0.8, 1.9), 5, C.woodDeep), p.rng.range(-9, 9), 0.05, p.rng.range(-9, 9), 0, { rz: 88, rx: p.rng.range(0, 60) });
    }
    litter(p, 14, 14, { seed: 61, count: 22 });
  },
});

export const ROADSIDE = [familyCar, checkpoint, busStop, playground, vendingMachineScene, riverbedPram];

import * as THREE from 'three';
import { C, DEG, box, cyl, sph, cone, tor, put, rot, scl, grp } from '../StoryKit.js';
import {
  roomShell, floorSlab, wallRun, ceilingJoists, rubblePile, litter, groundPatch,
  doorway, brokenWindow, corrugated, ventilator, pillar, fenceRun,
} from '../props/Structure.js';
import {
  bathtub, washbasin, toilet, chair, dinerChair, table, sideboard, dresser,
  bed, mattress, bunk, shelfUnit, stool, workbench, radiator, pram, graveMarker,
} from '../props/Furniture.js';
import {
  liquorBottle, bottle, tumbler, tinCan, rationBox, suitcase, teddy, doll, shoes,
  radioSet, telephone, pictureFrame, boardGame, lunchbox, cigarettePack, noteSheet,
  papers, toyRocket, wateringCan, seedTray, flowerPot, bucketProp, firstAidTin,
  bookProp, fedoraProp, matchbook, medicineBottle,
} from '../props/Smalls.js';
import { car } from '../props/Vehicle.js';
import { makeDogSkeleton } from '../props/Skeleton.js';
import * as W from '../Writing.js';
import { at, skel, skelSupine, skelCurled, vignette } from './_util.js';

const HALF_PI = Math.PI / 2;

/**
 * Domestic vignettes — houses, and what was left in them.
 *
 * The register here is deliberately small and ordinary. A packed suitcase does
 * more than a pile of bodies, and a bed that somebody made before they left
 * does more than either.
 */

// ---------------------------------------------------------------------------

export const bathroom = vignette({
  id: 'story.bathroom',
  label: 'ROSEHILL BATHROOM',
  story: 'Two people barricaded themselves in a bathroom with one bottle and got in the tub together.',
  tags: ['interior', 'town'],
  anchor: { near: 'coldspring', offset: [-46, 38], rotY: 18 },
  footprint: [6, 6],
  approach: { az: 0, dist: 5.4, eye: 1.68 },
  discoverRadius: 11,
  xp: 30,
  note: {
    id: 'note.bathroom',
    title: 'LIST, IN PENCIL',
    body: 'bread · bulbs (2) · stamps\nask Ray about the fence\nMOM: SUNDAY\n— and get the good glasses down, the ones from the wedding',
  },
  build(p) {
    roomShell(p, {
      w: 3.6, d: 3.2, h: 2.55, sides: 'NEW', ruin: 0.3, seed: 41,
      wallColor: C.turquoisePastel, floorColor: C.applianceCream,
      openings: { W: [{ x: 0, w: 0.95, y0: 0, y1: 2.05 }] },
    });
    ceilingJoists(p, 3.6, 3.2, 2.5, { seed: 7, count: 6, fallen: 0.45 });

    // the tub, broadside to the doorway
    at(p, bathtub({}), 0.1, 0, -0.72, 90);

    // one at each end, facing each other, knees interleaved
    skel(p, { pose: 'bath', wear: [] }, -0.5, 0.34, -0.72, 90);
    skel(p, { pose: 'bath', wear: ['glasses'] }, 0.68, 0.34, -0.72, -90);

    // the bottle, on the rim, exactly between them
    at(p, liquorBottle({ h: 0.3 }), 0.1, 0.545, -0.38, 0);
    at(p, tumbler({}), 0.62, 0.02, 0.16, 0, { rz: 90 });
    at(p, tumbler({}), -0.5, 0.545, -0.38, 0);

    // the door, held shut from this side
    at(p, dresser({ w: 0.9, drawersOut: [1] }), -1.5, 0, 0, 90);
    // ...and a chair jammed under the handle. No sign is needed and none is given.
    at(p, chair({}), -1.02, 0, 0.62, 118, { rz: -14 });

    at(p, toilet({}), 1.35, 0, 0.82, 180);
    at(p, washbasin({}), 1.5, 0, -0.5, -90);
    at(p, radiator({ w: 0.7 }), -0.4, 0, 1.35, 180);

    brokenWindow(p, { x: 1.0, y: 1.42, z: -1.58, curtain: true, curtainColor: C.applianceMint });

    litter(p, 3.2, 2.8, { seed: 12, count: 34 });
    at(p, noteSheet({}), 0.9, 0.01, 1.1, 24);
    p.notePoint({ x: 0.9, y: 0.4, z: 1.1, radius: 1.5 });

    p.light({ color: 0xffd9a8, intensity: 1.1, distance: 7, x: 0, y: 2.2, z: 0.4 });
    p.solid(-0.9, 0, -1.15, 1.05, 0.9, -0.28);   // the tub
  },
});

// ---------------------------------------------------------------------------

export const childRoom = vignette({
  id: 'story.childroom',
  label: 'A CHILD\'S ROOM',
  story: 'The bed is made and a small suitcase stands packed by the door, and nobody ever picked it up.',
  tags: ['interior', 'town'],
  anchor: { near: 'coldspring', offset: [-28, 62], rotY: -34 },
  footprint: [6, 6],
  approach: { az: 0, dist: 5.0, eye: 1.68 },
  discoverRadius: 11,
  xp: 35,
  build(p) {
    roomShell(p, {
      w: 3.8, d: 3.4, h: 2.5, sides: 'NEW', ruin: 0.22, seed: 61,
      wallColor: C.turquoisePastel, floorColor: C.woodBrown,
    });
    ceilingJoists(p, 3.8, 3.4, 2.45, { seed: 9, count: 7, fallen: 0.2 });

    // bed made, teddy on the pillow — nothing in this room was disturbed
    at(p, bed({ made: true, child: true, sheet: C.applianceCream, frame: C.applianceMint }), -1.0, 0, -0.5, 90);
    at(p, teddy({ h: 0.26 }), -1.02, 0.62, -1.15, 152);

    // the suitcase, standing at the threshold. This is the whole scene.
    at(p, suitcase({ color: C.leatherTan, upright: true }), 0.85, 0, 1.32, 8);
    at(p, shoes({ child: true, color: C.leatherDark }), 1.32, 0.01, 1.24, -12);
    at(p, box(0.3, 0.22, 0.1, C.dieselBlue), 0.85, 0.66, 1.32, 6);

    at(p, shelfUnit({ w: 1.1, h: 1.3, d: 0.26, shelves: 3, color: C.applianceCream }), 0.6, 0, -1.5, 0);
    at(p, toyRocket({}), 0.28, 0.72, -1.5, 22);
    at(p, bookProp({ color: C.applianceButter }), 0.86, 1.06, -1.48, -14);
    at(p, bookProp({ color: C.fadedTurquoise }), 0.86, 1.09, -1.42, 6);
    at(p, boardGame({ open: false }), 0.7, 0.4, -1.5, 12);
    at(p, pictureFrame({ w: 0.14, h: 0.18, photo: C.paperYellow }), 1.15, 1.09, -1.5, -8);

    // her name, once, in crayon, at the height of a six-year-old
    p.add(W.decal(p.kit, W.handLetteredTexture('MARGIE', { w: 384, h: 96, color: C.vinylRed, plank: null }),
      0.62, 0.16, { x: -1.77, y: 0.78, z: 0.55, ry: HALF_PI }));

    brokenWindow(p, { x: -0.4, y: 1.5, z: -1.68, w: 0.9, h: 0.9, curtain: true, curtainColor: C.appliancePink });
    litter(p, 3.2, 3.0, { seed: 22, count: 18 });

    p.light({ color: 0xffd2a0, intensity: 0.9, distance: 7, x: 0, y: 2.1, z: 0 });
    p.lootPoint({
      x: 0.85, y: 0.7, z: 1.32, radius: 1.6, label: 'PACKED SUITCASE',
      items: [{ defId: 'teddy_bear', count: 1 }, { defId: 'toy_rocket', count: 1 }, { defId: 'caps', count: 12 }],
    });
    p.solid(-1.6, 0, -1.4, -0.5, 0.7, 0.5);
  },
});

// ---------------------------------------------------------------------------

export const sundayLunch = vignette({
  id: 'story.sundaylunch',
  label: 'BRAYFORD HOUSE',
  story: 'Four places laid, four chairs pushed back, and the front door still standing open.',
  tags: ['interior', 'town'],
  anchor: { near: 'coldspring', offset: [22, 44], rotY: 96 },
  footprint: [7, 7],
  approach: { az: 0, dist: 6.0, eye: 1.7 },
  discoverRadius: 12,
  xp: 30,
  build(p) {
    roomShell(p, {
      w: 4.6, d: 4.0, h: 2.6, sides: 'NEW', ruin: 0.26, seed: 71,
      wallColor: C.applianceCream, floorColor: C.woodBrown,
      openings: { N: [{ x: 1.0, w: 1.0, y0: 0, y1: 2.05 }] },
    });
    ceilingJoists(p, 4.6, 4.0, 2.55, { seed: 3, count: 8, fallen: 0.25 });

    const t = at(p, table({ w: 1.6, d: 1.0, cloth: C.applianceCream }), -0.2, 0, -0.3, 0);
    const topY = t.userData.topY;

    // four settings. Nothing is broken. Nothing was finished.
    const seats = [[-0.55, -0.72, 0], [0.15, -0.72, 0], [-0.55, 0.12, 180], [0.15, 0.12, 180]];
    for (let i = 0; i < 4; i++) {
      const [dx, dz] = seats[i];
      at(p, cyl(0.11, 0.11, 0.012, 14, C.applianceCream, 'gloss'), -0.2 + dx + 0.2, topY, -0.3 + dz + 0.3);
      at(p, cyl(0.04, 0.04, 0.09, 10, C.glassGrime, 'gloss'), -0.2 + dx + 0.34, topY, -0.3 + dz + 0.24);
      for (let k = 0; k < 2; k++) {
        at(p, box(0.012, 0.004, 0.16, C.chromeBase, 'metal'), -0.2 + dx + 0.06 + k * 0.28, topY + 0.004, -0.3 + dz + 0.3);
      }
    }
    // three shoved back and turned, one still tucked in
    at(p, chair({}), -0.72, 0, -1.34, 6);
    at(p, chair({}), 0.34, 0, -1.42, -28);
    at(p, chair({}), -0.66, 0, 0.86, 162);
    at(p, chair({}), 0.32, 0, 0.62, 180);

    // the serving dish is still on the table, the chairs are not
    at(p, cyl(0.17, 0.2, 0.09, 14, C.applianceCream, 'gloss'), -0.2, topY, -0.3);
    at(p, bottle({ h: 0.28, color: C.glassTeal, empty: false }), 0.42, topY, -0.62, 0);

    const sb = at(p, sideboard({ w: 1.5 }), -1.5, 0, -1.72, 0);
    at(p, radioSet({}), -1.6, sb.userData.topY, -1.7, 8);
    p.hiss({ x: -1.6, y: sb.userData.topY + 0.2, z: -1.7 });
    at(p, telephone({ offHook: true }), -0.9, sb.userData.topY, -1.68, -30);
    at(p, pictureFrame({ w: 0.2, h: 0.16 }), -2.0, sb.userData.topY, -1.66, 12);

    // the open front door, moving in the draught
    doorway(p, { x: 1.0, z: -2.0, ry: 0, open: 1.15, swing: 0.09 });

    brokenWindow(p, { x: -1.2, y: 1.45, z: 1.98, w: 1.2, curtain: true });
    litter(p, 4.0, 3.4, { seed: 31, count: 26 });
    at(p, papers({ count: 4, spread: 0.3, flutter: true }), 1.5, 0.02, 0.9, 0);

    p.light({ color: 0xffcf9a, intensity: 1.0, distance: 8, x: 0, y: 2.2, z: 0 });
    p.solid(-1.05, 0, -0.85, 0.65, 0.8, 0.25);
  },
});

// ---------------------------------------------------------------------------

export const greenhouse = vignette({
  id: 'story.greenhouse',
  label: 'THE GLASSHOUSE',
  story: 'Rows and rows of dead seed trays, and one at the end with green in it and the can still beside it.',
  tags: ['interior', 'town'],
  anchor: { near: 'coldspring', offset: [78, -22], rotY: -68 },
  footprint: [9, 7],
  approach: { az: 0, dist: 7.2, eye: 1.7 },
  discoverRadius: 14,
  xp: 40,
  note: {
    id: 'note.greenhouse',
    title: 'WORK ORDER, TAPED TO A POST',
    body: 'TRAY 1–9   spring wheat, no\nTRAY 10–22 spring wheat, no\nTRAY 23–31 barley, no\nTRAY 32–40 barley, NO\nTRAY 41     ?\nwater it anyway',
  },
  build(p) {
    floorSlab(p, 7.4, 5.4, { color: C.concreteDark, tile: 0.5 });
    // steel frame with most of its glass gone
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const z = -2.2 + i * 1.1;
        at(p, box(0.09, 2.3, 0.09, C.rustOrange, 'metal'), sx * 3.5, 1.15, z);
        if (p.rng.chance(0.45)) {
          at(p, box(0.02, 1.7, 0.9, C.glassGrime, 'gloss'), sx * 3.5, 1.3, z + 0.55);
        }
      }
      at(p, box(0.08, 0.08, 5.2, C.rustOrange, 'metal'), sx * 3.5, 2.3, 0);
      for (let i = 0; i < 5; i++) {
        const rafter = box(3.7, 0.07, 0.07, C.rustOrange, 'metal');
        rot(rafter, 0, 0, sx * -0.36);
        put(rafter, sx * 1.75, 2.63, -2.2 + i * 1.1);
        p.add(rafter);
      }
    }
    at(p, box(0.09, 0.09, 5.2, C.rustOrange, 'metal'), 0, 2.95, 0);
    for (let i = 0; i < 4; i++) {
      if (p.rng.chance(0.5)) continue;
      const pane = box(1.6, 0.02, 1.0, C.glassGrime, 'gloss');
      rot(pane, 0, 0, -0.36);
      put(pane, -1.75, 2.66, -1.65 + i * 1.1);
      p.add(pane);
    }

    // benches of the dead, in rows, in order
    for (let row = 0; row < 2; row++) {
      const bx = row === 0 ? -1.9 : 1.9;
      at(p, box(2.0, 0.06, 4.6, C.woodGrey), bx, 0.86, -0.2);
      for (const sz of [-1.9, 0, 1.7]) {
        at(p, box(0.08, 0.86, 0.08, C.woodDeep), bx - 0.8, 0.43, -0.2 + sz);
        at(p, box(0.08, 0.86, 0.08, C.woodDeep), bx + 0.8, 0.43, -0.2 + sz);
      }
      for (let i = 0; i < 8; i++) {
        const z = -2.2 + i * 0.56;
        const alive = row === 1 && i === 7;
        at(p, seedTray({ alive, seed: row * 31 + i }), bx + (i % 2 ? 0.28 : -0.3), 0.89, z, p.rng.jit(6));
      }
    }
    // the last tray: damp soil, a can set down beside it, a stool pulled up
    at(p, wateringCan({}), 2.62, 0.89, 2.14, -32);
    at(p, stool({ h: 0.6 }), 2.5, 0, 1.4, 0);
    at(p, bucketProp({}), 3.1, 0, 0.4, 0);
    at(p, flowerPot({ dead: true }), -3.0, 0, 1.9, 0);
    at(p, flowerPot({ dead: true }), -2.7, 0, 2.15, 0);

    // sixteen seasons of tally marks on the post nearest the door
    p.add(W.decal(p.kit, W.tallyTexture({ count: 64, color: C.charcoal, w: 512, h: 256, seed: 5 }),
      0.9, 0.45, { x: 3.43, y: 1.55, z: 1.2, ry: -HALF_PI }));
    at(p, noteSheet({}), 3.2, 0.9, 2.6, 12);
    p.notePoint({ x: 3.2, y: 1.1, z: 2.6, radius: 1.8 });

    litter(p, 6.6, 4.6, { seed: 44, count: 46 });
    p.light({ color: 0xd8e2c0, intensity: 0.7, distance: 8, x: 2.4, y: 1.9, z: 1.6 });
    p.lootPoint({
      x: 2.6, y: 0.9, z: 2.1, radius: 1.8, label: 'SEED TRAY',
      items: [{ defId: 'seed_packet', count: 3 }, { defId: 'purified_water', count: 1 }],
    });
  },
});

// ---------------------------------------------------------------------------

export const cellar = vignette({
  id: 'story.cellar',
  label: 'STORM CELLAR',
  story: 'He counted four hundred and eleven days, stacked the empty tins in a neat pyramid, and went up the steps.',
  tags: ['basement', 'town'],
  anchor: { near: 'coldspring', offset: [58, 74], rotY: 132 },
  footprint: [8, 8],
  approach: { az: 0, dist: 5.6, eye: 1.7, pitch: -22 },
  discoverRadius: 11,
  xp: 40,
  build(p) {
    const D = 2.3;    // how far down the floor is
    // the sunken room
    at(p, box(4.2, 0.2, 3.4, C.concreteDark, 'struct'), 0, -D - 0.1, 0);
    for (const sx of [-1, 1]) at(p, box(0.24, D, 3.4, C.concreteGrey, 'struct'), sx * 2.1, -D / 2, 0);
    at(p, box(4.2, D, 0.24, C.concreteGrey, 'struct'), 0, -D / 2, -1.7);
    at(p, box(4.2, D, 0.24, C.concreteGrey, 'struct'), 0, -D / 2, 1.7);
    // ground apron and a low kerb so the opening reads from a distance
    floorSlab(p, 6.4, 5.6, { color: C.dustDark, thickness: 0.12, skirt: 1.4, tile: 0.4 });
    for (const sx of [-1, 1]) at(p, box(0.3, 0.35, 3.9, C.concreteGrey, 'struct'), sx * 2.2, 0.17, 0);
    at(p, box(4.7, 0.35, 0.3, C.concreteGrey, 'struct'), 0, 0.17, -1.85);

    // steps up and out — the hatch is open, and it was opened from below
    for (let i = 0; i < 6; i++) {
      at(p, box(1.2, 0.2, 0.34, C.concreteGrey, 'struct'), 0, -D + 0.1 + i * 0.4, 1.3 - i * 0.3);
    }
    const hatch = grp();
    hatch.userData.dynamic = true;
    hatch.userData.swingX = { amp: 0.03, base: -1.15, speed: 0.4 };
    put(hatch, 0, 0.2, 1.9);
    rot(hatch, -1.15, 0, 0);
    hatch.add(put(box(1.35, 0.06, 0.9, C.woodGrey), 0, 0, -0.45));
    hatch.add(put(box(1.35, 0.05, 0.1, C.rustOrange, 'metal'), 0, 0.05, -0.45));
    p.add(hatch);

    at(p, bunk({ len: 1.85 }), -1.3, -D, -0.4, 90);
    at(p, shelfUnit({ w: 1.5, h: 1.5, d: 0.3, shelves: 3, color: C.woodGrey }), 0.6, -D, -1.5, 0);

    // the pyramid. Every tin opened, washed, and stacked in order.
    const rows = [5, 4, 3, 2, 1];
    for (let r = 0; r < rows.length; r++) {
      for (let i = 0; i < rows[r]; i++) {
        at(p, tinCan({ open: false }), 1.15 + (i - (rows[r] - 1) / 2) * 0.09, -D + r * 0.112, 0.5, 0, { rz: 0 });
      }
    }
    // flattened ration cartons, squared off against the wall
    for (let i = 0; i < 7; i++) {
      at(p, box(0.34, 0.012, 0.26, C.canvasOlive), 1.5, -D + 0.006 + i * 0.014, -0.35 + p.rng.jit(0.02), p.rng.jit(4));
    }
    at(p, rationBox({ open: true }), 1.5, -D, -1.0, 12);
    at(p, bucketProp({}), -1.9, -D, 1.0, 0);
    at(p, radioSet({ w: 0.34, h: 0.24 }), 0.3, -D + 0.94, -1.5, 4);

    // four hundred and eleven days, and the last stroke unfinished
    p.add(W.decal(p.kit, W.tallyTexture({ count: 411, color: C.boneWhite, w: 512, h: 512, seed: 8, breakAt: 411 }),
      1.9, 1.9, { x: -1.96, y: -D + 1.0, z: 0, ry: HALF_PI }));

    p.light({ color: 0xffc98a, intensity: 1.6, distance: 6, x: 0, y: -D + 1.9, z: -0.4, flicker: { amp: 0.22, speed: 7 } });
    p.lootPoint({
      x: 0.6, y: -D + 0.9, z: -1.5, radius: 2.0, label: 'SHELTER SHELF',
      items: [{ defId: 'canned_food', count: 1 }, { defId: 'purified_water', count: 2 }, { defId: 'radaway', count: 1 }],
    });
    p.solid(-2.35, 0, -2.0, -2.05, 1.0, 2.0);
    p.solid(2.05, 0, -2.0, 2.35, 1.0, 2.0);
  },
});

// ---------------------------------------------------------------------------

export const motelRoom = vignette({
  id: 'story.motel',
  label: 'STARLIGHT MOTOR COURT',
  story: 'Confetti still in the fold of the open case, two glasses, and the tin cans still tied to the bumper outside.',
  tags: ['interior', 'roadside'],
  anchor: { near: 'overpass', offset: [-58, 44], rotY: -12 },
  footprint: [9, 9],
  approach: { az: 0, dist: 7.0, eye: 1.7 },
  discoverRadius: 13,
  xp: 35,
  build(p) {
    roomShell(p, {
      w: 4.2, d: 3.6, h: 2.55, sides: 'NEW', ruin: 0.24, seed: 91,
      wallColor: C.appliancePink, floorColor: C.woodBrown,
    });
    ceilingJoists(p, 4.2, 3.6, 2.5, { seed: 15, count: 7, fallen: 0.3 });

    at(p, bed({ made: false, frame: C.chromeBase, sheet: C.applianceCream }), -0.9, 0, -0.4, 90);
    at(p, sideboard({ w: 0.55, d: 0.4, h: 0.6 }), -0.9, 0, -1.5, 0);
    at(p, tumbler({}), -1.02, 0.62, -1.48, 0);
    at(p, tumbler({}), -0.78, 0.62, -1.44, 0);
    at(p, bottle({ h: 0.3, color: C.glassTeal, empty: false }), -0.6, 0.62, -1.52, 0);

    // the case, open, still half packed, confetti in the hinge
    at(p, suitcase({ open: true, color: C.leatherTan }), 1.15, 0, 0.2, -16);
    for (let i = 0; i < 40; i++) {
      const a = p.rng.range(0, Math.PI * 2);
      const r = p.rng.range(0, 0.55);
      at(p, box(0.014, 0.002, 0.014, p.rng.pick([C.appliancePink, C.applianceButter, C.turquoisePastel, C.applianceCream])),
        1.15 + Math.cos(a) * r, 0.012 + (r < 0.28 ? 0.2 : 0), 0.2 + Math.sin(a) * r, p.rng.range(0, 180));
    }
    at(p, shoes({ color: C.applianceCream, apart: 0.16 }), 1.5, 0.01, -0.9, -8);
    at(p, fedoraProp({}), 1.05, 0.32, -1.35, 0);
    at(p, radioSet({ w: 0.36, h: 0.26 }), 1.5, 0, -1.55, -20);

    brokenWindow(p, { x: 1.2, y: 1.45, z: 1.98, w: 1.1, curtain: true, curtainColor: C.applianceButter });
    litter(p, 3.6, 3.0, { seed: 55, count: 22 });

    // outside the door: the car they never drove away
    at(p, car({ style: 'sedan', color: C.applianceCream, doorsOpen: [0], seed: 5, flats: [0, 1, 2, 3] }), 3.6, 0, 3.4, 104);
    // painted on the back window, in whitewash
    p.add(W.decal(p.kit, W.handLetteredTexture('JUST MARRIED', { w: 384, h: 96, color: C.applianceCream, plank: null }),
      1.1, 0.28, { x: 4.25, y: 1.5, z: 1.44, ry: (104 + 180) * Math.PI / 180 }));
    // tin cans, on string, still tied to the bumper
    for (let i = 0; i < 5; i++) {
      at(p, tinCan({ h: 0.1, r: 0.034 }), 3.0 - i * 0.16, 0.03, 1.26 - i * 0.1, p.rng.range(0, 180), { rz: 90 });
      at(p, cyl(0.004, 0.004, 0.2, 4, C.canvasFaded), 3.05 - i * 0.16, 0.1, 1.3 - i * 0.1, 0, { rz: 60 });
    }
    groundPatch(p, 7, 4, { y: 0.014, color: C.dustDark });

    p.light({ color: 0xffc9a0, intensity: 0.9, distance: 7, x: 0, y: 2.1, z: 0 });
    p.solid(-1.5, 0, -1.5, -0.3, 0.6, 1.0);
  },
});

// ---------------------------------------------------------------------------

export const doorstep = vignette({
  id: 'story.doorstep',
  label: 'FOUNDATION, MILL ROAD',
  story: 'The house is a slab and a doorstep, and the dog is still curled up on the step waiting.',
  tags: ['openGround', 'town'],
  anchor: { near: 'coldspring', offset: [-88, -14], rotY: 44 },
  footprint: [8, 8],
  approach: { az: 0, dist: 6.2, eye: 1.68 },
  discoverRadius: 12,
  xp: 30,
  build(p) {
    // the whole house, reduced to its plan
    floorSlab(p, 6.4, 5.2, { color: C.concreteLight, thickness: 0.14, skirt: 0.9, tile: 0.4 });
    for (const sx of [-1, 1]) at(p, box(0.3, 0.34, 5.2, C.concreteGrey, 'struct'), sx * 3.05, 0.17, 0);
    at(p, box(6.4, 0.34, 0.3, C.concreteGrey, 'struct'), 0, 0.17, -2.45);
    at(p, box(2.4, 0.34, 0.3, C.concreteGrey, 'struct'), -2.0, 0.17, 2.45);
    at(p, box(1.8, 0.34, 0.3, C.concreteGrey, 'struct'), 2.2, 0.17, 2.45);

    // the doorstep, and the two feet of frame that outlived the house
    at(p, box(1.5, 0.2, 0.7, C.concreteLight, 'struct'), 0.2, 0.1, 2.65);
    at(p, box(0.12, 0.9, 0.14, C.woodDeep), -0.55, 0.55, 2.4);
    at(p, box(0.12, 0.5, 0.14, C.woodDeep), 0.95, 0.35, 2.4);

    // the dog
    at(p, makeDogSkeleton({ pose: 'curled' }), 0.28, 0.42, 2.62, -28);

    // a bowl with a name on it — the only writing on the whole plot
    at(p, cyl(0.12, 0.09, 0.06, 14, C.applianceMint, 'gloss'), -0.7, 0.21, 2.6, 0);
    p.add(W.decal(p.kit, W.handLetteredTexture('TROOPER', { w: 384, h: 96, color: C.charcoal, plank: null }),
      0.26, 0.07, { x: -0.7, y: 0.245, z: 2.6, rx: -HALF_PI, ry: 0.2 }));

    rubblePile(p, 2.4, 0.4, { seed: 6, count: 30 });
    at(p, box(0.9, 0.06, 0.4, C.charcoal), -1.9, 0.2, -1.1, 34);
    at(p, radiator({ w: 0.7 }), 2.1, 0.14, -1.6, 12);
    at(p, mattress({ color: C.boneShadow }), -1.6, 0.14, 0.3, 62);
    litter(p, 5.6, 4.4, { seed: 77, count: 40 });
    groundPatch(p, 9, 8, { y: 0.01, color: C.dustDark });

    p.solid(-3.2, 0, -2.6, -2.9, 0.5, 2.6);
  },
});

export const DOMESTIC = [bathroom, childRoom, sundayLunch, greenhouse, cellar, motelRoom, doorstep];

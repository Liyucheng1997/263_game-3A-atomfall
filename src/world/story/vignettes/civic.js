import * as THREE from 'three';
import { C, DEG, box, cyl, sph, cone, tor, put, rot, scl, grp } from '../StoryKit.js';
import {
  roomShell, floorSlab, wallRun, ceilingJoists, rubblePile, litter, groundPatch,
  doorway, brokenWindow, pillar, ventilator, fenceRun, corrugated,
} from '../props/Structure.js';
import {
  desk, officeChair, chair, filingCabinet, shelfUnit, counter, schoolDesk,
  blackboard, cinemaSeat, stool, table, graveMarker, graveMound, sideboard,
} from '../props/Furniture.js';
import {
  typewriter, telephone, papers, noteSheet, suitcase, briefcase, bookProp,
  popcornCone, paintCan, paintBrush, microphone, carBattery, cableRun, shovel,
  medicineBottle, stimpak, pillTin, firstAidTin, toolbox, tinCan, bucketProp,
  fedoraProp, cigarettePack, bottleCrate, projector, stanchion,
} from '../props/Smalls.js';
import * as W from '../Writing.js';
import { at, skel, skelSupine, vignette } from './_util.js';

const HALF_PI = Math.PI / 2;

/**
 * Civic vignettes — the places people were told to go, and what happened there.
 */

// ---------------------------------------------------------------------------

export const vaultQueue = vignette({
  id: 'story.vaultqueue',
  label: 'VAULT-COR 12, WEST PORTAL',
  story: 'The queue is still in order, still holding its luggage, and the door in front of it never opened.',
  tags: ['landmark', 'vault'],
  anchor: { near: 'vault', offset: [16, 26], rotY: 200 },
  footprint: [14, 24],
  approach: { az: 0, dist: 17, eye: 1.72 },
  discoverRadius: 22,
  xp: 60,
  build(p) {
    floorSlab(p, 12, 22, { color: C.concreteGrey, thickness: 0.2, skirt: 1.6, tile: 0.45 });

    // the portal, cut into the hillside
    at(p, box(11.5, 6.4, 1.6, C.concreteDark, 'struct'), 0, 3.2, -3.6);
    at(p, box(6.6, 5.2, 0.5, C.concreteGrey, 'struct'), 0, 2.6, -2.85);
    for (const sx of [-1, 1]) at(p, box(0.8, 5.4, 0.9, C.concreteLight, 'struct'), sx * 3.0, 2.7, -2.5);

    // the door itself: a gear that was never turned
    const door = grp();
    put(door, 0, 2.5, -2.62);
    door.add(put(cyl(2.35, 2.35, 0.42, 28, C.steelBase, 'metal'), 0, 0, 0));
    rot(door.children[0], HALF_PI, 0, 0);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const tooth = box(0.42, 0.6, 0.46, C.gunmetal, 'metal');
      put(tooth, Math.cos(a) * 2.32, Math.sin(a) * 2.32, 0);
      rot(tooth, 0, 0, a);
      door.add(tooth);
    }
    door.add(put(cyl(0.85, 0.85, 0.5, 20, C.gunmetal, 'metal'), 0, 0, 0.06));
    rot(door.children[door.children.length - 1], HALF_PI, 0, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.4;
      const spoke = box(0.3, 1.9, 0.24, C.chromeBase, 'metal');
      put(spoke, Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0.2);
      rot(spoke, 0, 0, a + HALF_PI);
      door.add(spoke);
    }
    door.add(put(cyl(0.34, 0.34, 0.6, 16, C.chromeBase, 'metal'), 0, 0, 0.24));
    rot(door.children[door.children.length - 1], HALF_PI, 0, 0);
    // the big painted number, and nothing else written anywhere
    p.add(door);
    p.add(W.decal(p.kit, W.stencilTexture('12', { color: C.applianceButter, size: 150, w: 256, h: 256 }),
      1.5, 1.5, { x: 0, y: 2.5, z: -2.34 }));

    // the line. Nine people, in order, with their cases at their feet.
    const wear = [['fedora'], ['tie'], ['cap'], ['fedora', 'tie'], [], ['nurseCap'], ['fedora'], ['glasses'], ['cap']];
    for (let i = 0; i < 9; i++) {
      const z = 0.4 + i * 1.12;
      const x = (i % 2 ? 0.16 : -0.14) + p.rng.jit(0.16);
      if (i === 0) {
        // the first in line, hand flat on the door
        skel(p, { pose: 'reachDoor', wear: ['fedora'], jitter: 2 }, x, 0.91, -1.8, 180);
      } else {
        skel(p, { pose: 'queue', wear: wear[i], jitter: 3.5 }, x, 0.91, z, 178 + p.rng.jit(14));
      }
      if (i !== 3) {
        at(p, suitcase({ color: p.rng.pick([C.leatherTan, C.leatherDark, C.woodBrown]) }),
          x + (i % 2 ? 0.42 : -0.44), 0.01, z + 0.26, p.rng.range(-40, 40));
      }
    }
    at(p, briefcase({}), 0.6, 0.01, -0.7, 24);
    at(p, fedoraProp({}), -1.1, 0.01, 1.6, 0);

    // the rope that kept the line straight
    for (const sx of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const z = -0.6 + i * 1.9;
        at(p, stanchion({}), sx * 1.45, 0, z, 0);
        if (i < 5) {
          p.add(cableRun({
            from: [sx * 1.45, 0.89, z], to: [sx * 1.45, 0.89, z + 1.9],
            color: C.vinylRedDeep, sag: 0.18, segs: 5, r: 0.016,
          }));
        }
      }
    }

    litter(p, 9, 18, { seed: 91, count: 60 });
    p.solid(-3.4, 0, -3.2, 3.4, 5, -2.2);
  },
});

// ---------------------------------------------------------------------------

export const officeWindow = vignette({
  id: 'story.office',
  label: 'HOLLIS & SON, 3RD FLOOR',
  story: 'He turned his chair away from his desk to face the window, and that is how he is still sitting.',
  tags: ['interior', 'town'],
  anchor: { near: 'coldspring', offset: [12, -58], rotY: 8 },
  footprint: [7, 7],
  approach: { az: 0, dist: 6.4, eye: 1.7 },
  discoverRadius: 12,
  xp: 45,
  note: {
    id: 'note.office',
    title: 'MEMORANDUM — UNSENT',
    body: 'TO: ALL STAFF\nRE: PARKING\n\nThe lot behind the building is for CUSTOMERS. This is\nthe third notice. Cars left after Friday will be towed at\nthe owner\'s expense.\n\nAlso — the Fischer invoice is still not',
  },
  build(p) {
    roomShell(p, {
      w: 5.0, d: 4.4, h: 2.8, sides: 'NEW', ruin: 0.3, seed: 121,
      wallColor: C.applianceCream, floorColor: C.woodBrown,
      openings: { N: [{ x: 0, w: 2.6, y0: 0.85, y1: 2.35 }] },
    });
    ceilingJoists(p, 5.0, 4.4, 2.75, { seed: 5, count: 8, fallen: 0.35 });
    // window frame in the blown-out opening
    at(p, box(2.7, 0.09, 0.16, C.woodGrey), 0, 0.82, -2.2);
    at(p, box(0.09, 1.5, 0.16, C.woodGrey), 0, 1.6, -2.2);

    // the desk faces the room; the chair does not
    const d = at(p, desk({ w: 1.6 }), 0, 0, -1.05, 0);
    at(p, typewriter({ page: true }), -0.34, d.userData.topY, -1.05, 6);
    at(p, telephone({}), 0.5, d.userData.topY, -1.2, -18);
    at(p, papers({ count: 5, spread: 0.22, seed: 4 }), 0.16, d.userData.topY, -0.86, 0);
    at(p, cigarettePack({}), 0.62, d.userData.topY, -0.88, 20);
    at(p, cyl(0.07, 0.06, 0.03, 10, C.glassGrime, 'gloss'), 0.66, d.userData.topY, -0.72, 0);

    const ch = at(p, officeChair({ turn: Math.PI }), -0.05, 0, -1.72, 0);
    skel(p, { pose: 'seated', wear: ['tie', 'glasses'], jitter: 2 }, -0.05, ch.userData.seatY + 0.02, -1.86, 180);

    for (let i = 0; i < 3; i++) at(p, filingCabinet({ open: i === 1 ? 2 : -1, seed: i }), 2.2, 0, -0.6 + i * 0.72, -90);
    at(p, shelfUnit({ w: 1.2, h: 1.7, d: 0.3, shelves: 4, color: C.woodBrown }), -2.1, 0, 0.4, 90);
    for (let i = 0; i < 9; i++) {
      at(p, bookProp({ color: p.rng.pick([C.vinylRedDeep, C.oliveDeep, C.dieselBlue, C.woodDeep]) }),
        -2.0, 0.3 + Math.floor(i / 3) * 0.43, -0.1 + (i % 3) * 0.18, 90, { rz: 90 });
    }
    at(p, papers({ count: 7, spread: 0.7, seed: 9, flutter: true }), 1.2, 0.02, 0.9, 0);
    at(p, noteSheet({}), 0.9, 0.01, 0.2, -22);
    p.notePoint({ x: 0.9, y: 0.4, z: 0.2, radius: 1.8 });

    litter(p, 4.4, 3.8, { seed: 33, count: 30 });
    p.light({ color: 0xffcc99, intensity: 1.0, distance: 8, x: 0, y: 2.3, z: 0.4 });
    p.solid(-0.9, 0, -1.5, 0.9, 0.8, -0.6);
  },
});

// ---------------------------------------------------------------------------

export const schoolroom = vignette({
  id: 'story.schoolroom',
  label: 'COLD SPRING ELEMENTARY, ROOM 4',
  story: 'Everything in the room burned except the wall the fallen blackboard covered, which still has the drill posters on it.',
  tags: ['interior', 'town'],
  anchor: { near: 'coldspring', offset: [-72, -66], rotY: -22 },
  footprint: [10, 10],
  approach: { az: 0, dist: 8.2, eye: 1.72 },
  discoverRadius: 15,
  xp: 50,
  build(p) {
    roomShell(p, {
      w: 7.4, d: 6.2, h: 3.0, sides: 'NEW', ruin: 0.34, seed: 141,
      wallColor: C.charcoal, floorColor: C.soot,
      openings: { E: [{ x: 1.4, w: 1.2, y0: 0.9, y1: 2.4 }] },
    });
    ceilingJoists(p, 7.4, 6.2, 2.9, { seed: 17, count: 9, fallen: 0.55, color: C.soot });

    // the unburnt rectangle: exactly the size of the board that fell off it
    at(p, box(2.9, 1.45, 0.06, C.applianceCream, 'struct'), -0.4, 1.62, -3.0);
    p.add(W.panel(p.kit, W.drillPosterTexture({ variant: 0 }), 0.72, 0.96, { x: -1.2, y: 1.66, z: -2.95 }));
    p.add(W.panel(p.kit, W.drillPosterTexture({ variant: 1 }), 0.72, 0.96, { x: 0.34, y: 1.66, z: -2.95 }));
    at(p, blackboard({ w: 2.8, h: 1.35, fallen: true, frame: C.soot, color: C.charcoal }), -0.4, 0, -2.35, 0);

    // rows of desks, all charred, all facing the front
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const x = -2.0 + c * 2.0 + p.rng.jit(0.1);
        const z = -1.2 + r * 1.5 + p.rng.jit(0.1);
        const tipped = (r === 2 && c === 0);
        const dsk = at(p, schoolDesk({ burnt: true }), x, 0, z, 180 + p.rng.jit(7),
          tipped ? { rz: 74 } : null);
        if (tipped) put(dsk, x, 0.34, z);
      }
    }

    // two of them did exactly what the poster said
    skel(p, { pose: 'duckCover', child: true, jitter: 3 }, -2.02, 0.16, -0.86, 180);
    skel(p, { pose: 'duckCover', child: true, jitter: 3 }, 0.02, 0.16, 0.64, 172);

    at(p, desk({ w: 1.3, color: C.soot, top: C.soot }), 1.9, 0, -2.5, 180);
    at(p, bucketProp({ color: C.soot }), 2.7, 0, -1.4, 0);
    at(p, box(0.3, 0.02, 0.24, C.soot), -1.4, 0.66, 0.6, 20);

    rubblePile(p, 2.0, 0.5, { seed: 22, count: 26, color: C.charcoal });
    litter(p, 6.6, 5.4, { seed: 44, count: 54 });
    p.light({ color: 0xffbe86, intensity: 0.8, distance: 9, x: -0.4, y: 2.4, z: -1.4 });
  },
});

// ---------------------------------------------------------------------------

export const cinema = vignette({
  id: 'story.cinema',
  label: 'THE ROXY',
  story: 'Somebody painted a field and a blue sky onto the cinema screen, and left the paint can in the aisle.',
  tags: ['interior', 'town'],
  anchor: { near: 'coldspring', offset: [96, 58], rotY: 178 },
  footprint: [13, 16],
  approach: { az: 0, dist: 7.5, eye: 1.72 },
  discoverRadius: 18,
  xp: 55,
  build(p) {
    roomShell(p, {
      w: 10.4, d: 13.0, h: 4.6, sides: 'NEW', ruin: 0.42, seed: 161,
      wallColor: C.vinylRedDeep, floorColor: C.charcoal, skirt: 1.4,
    });

    // the screen, and what is painted on it
    at(p, box(8.0, 4.0, 0.2, C.charcoal, 'struct'), 0, 2.1, -6.1);
    p.add(W.panel(p.kit, W.paintedLandscapeTexture({}), 7.2, 3.5, { x: 0, y: 2.15, z: -5.96 }));
    for (const sx of [-1, 1]) {
      at(p, box(0.4, 4.6, 0.5, C.vinylRedDeep, 'struct'), sx * 4.2, 2.3, -5.9);
      for (let i = 0; i < 6; i++) at(p, box(0.5, 0.6, 0.08, C.applianceButter), sx * 4.2, 0.6 + i * 0.7, -5.62);
    }
    at(p, box(9.4, 0.5, 0.4, C.vinylRed, 'struct'), 0, 4.4, -5.9);

    // the house
    for (let r = 0; r < 5; r++) {
      const z = -3.4 + r * 1.15;
      for (let c = 0; c < 8; c++) {
        if (c === 4) continue;                      // centre aisle
        const x = -3.9 + c * 1.02;
        const occupied = (r === 1 && c === 3) || (r === 1 && c === 5) || (r === 3 && c === 1);
        at(p, cinemaSeat({ down: occupied }), x, 0, z, 0);
      }
    }
    skel(p, { pose: 'seated', wear: ['fedora'], jitter: 2 }, -0.84, 0.52, -2.4, 4);
    skel(p, { pose: 'seated', wear: ['scarf'], jitter: 2 }, 1.2, 0.52, -2.4, -6);
    skel(p, { pose: 'seated', wear: [], jitter: 3 }, -2.88, 0.52, -0.1, 8);
    at(p, popcornCone({}), 1.2, 0.62, -2.2, 0);

    // the evidence of the painter
    at(p, paintCan({ color: C.applianceMint, open: true }), 0.16, 0, -4.6, 0);
    at(p, paintCan({ color: C.turquoisePastel, open: false }), 0.5, 0, -4.9, 0);
    at(p, paintBrush({ bristle: C.mossGreen }), -0.2, 0.02, -4.4, 42);
    for (let i = 0; i < 3; i++) {
      at(p, box(0.9, 0.06, 0.1, C.woodBrown), -1.4 + i * 0.06, 0.4 + i * 0.42, -5.2, 0, { rz: 68 });
    }
    at(p, box(0.6, 0.02, 0.5, C.canvasFaded), -0.7, 0.02, -5.0, 24);

    // the projection box, at the back, above the doorway
    at(p, box(3.0, 1.6, 0.5, C.concreteDark, 'struct'), 0, 3.6, 6.1);
    at(p, box(3.0, 0.14, 0.8, C.concreteGrey, 'struct'), 0, 2.75, 5.9);
    at(p, projector({ live: false }), 0, 2.82, 5.86, 180);

    litter(p, 9.4, 12, { seed: 55, count: 70 });
    p.light({ color: 0xffd6a8, intensity: 1.4, distance: 14, x: 0, y: 3.0, z: -4.0 });
    p.solid(-4.2, 0, -6.4, 4.2, 4.5, -5.7);
  },
});

// ---------------------------------------------------------------------------

export const radioStation = vignette({
  id: 'story.radio',
  label: 'RELAY AX-9, STUDIO B',
  story: 'The DJ is still at the desk with his headphones on, and somebody has wired the ON AIR light to a car battery.',
  tags: ['interior', 'landmark'],
  anchor: { near: 'relay', offset: [18, 22], rotY: 214 },
  footprint: [8, 8],
  approach: { az: 0, dist: 6.0, eye: 1.7 },
  discoverRadius: 13,
  xp: 55,
  note: {
    id: 'note.radio',
    title: 'CUE CARD, TAPED TO THE DESK',
    body: '0600 — sign on, weather, the Anderson jingle\n0615 — SWING HOUR (no ballads before eight, Marv)\n0700 — livestock prices\n0715 — the record HE keeps asking for. Play it.\n0800 — news\n\nDO NOT read the grey sheets on air. Any of them.',
  },
  build(p) {
    roomShell(p, {
      w: 5.4, d: 4.6, h: 2.7, sides: 'NEW', ruin: 0.2, seed: 181,
      wallColor: C.oliveDeep, floorColor: C.bakeliteBrown,
      openings: { E: [{ x: 0, w: 1.0, y0: 0, y1: 2.05 }] },
    });
    ceilingJoists(p, 5.4, 4.6, 2.65, { seed: 21, count: 8, fallen: 0.2 });
    // acoustic tiles: the one thing in the wasteland still doing its job
    for (let i = 0; i < 7; i++) {
      for (let k = 0; k < 4; k++) {
        at(p, box(0.68, 0.68, 0.05, k % 2 ? C.canvasFaded : C.canvasOlive), -2.1 + i * 0.72, 0.6 + k * 0.72, -2.2);
      }
    }

    // the console
    const d = at(p, desk({ w: 2.4, d: 0.9, color: C.gunmetal, top: C.bakeliteBrown }), -0.2, 0, -1.5, 0);
    const ty = d.userData.topY;
    at(p, box(1.5, 0.22, 0.4, C.gunmetal, 'metal'), -0.2, ty + 0.11, -1.72, 0, { rx: -18 });
    for (let i = 0; i < 8; i++) {
      at(p, cyl(0.026, 0.028, 0.02, 10, C.bakeliteCream, 'gloss'), -0.8 + i * 0.17, ty + 0.2, -1.66, 0);
    }
    for (let i = 0; i < 4; i++) {
      at(p, box(0.05, 0.02, 0.13, C.chromeBase, 'metal'), -0.72 + i * 0.24, ty + 0.14, -1.44, 0);
    }
    at(p, cyl(0.08, 0.08, 0.05, 14, C.glassTeal, 'gloss'), 0.62, ty + 0.24, -1.66, 0, { rx: -18 });
    at(p, microphone({}), -0.3, ty, -1.16, 0);
    at(p, papers({ count: 4, spread: 0.2, seed: 3 }), 0.5, ty, -1.24, 0);
    at(p, noteSheet({}), 0.72, ty, -1.4, 12);
    p.notePoint({ x: 0.72, y: ty + 0.3, z: -1.4, radius: 1.8 });

    const ch = at(p, officeChair({ turn: 0, color: C.dieselBlue }), -0.3, 0, -0.86, 0);
    skel(p, { pose: 'deskSlump', wear: ['headphones', 'tie'], jitter: 2 }, -0.3, ch.userData.seatY + 0.02, -0.96, 180);

    // the ON AIR panel, dead in the sightline behind him — and the very
    // unofficial car battery somebody wired it to
    at(p, box(0.9, 0.36, 0.14, C.charcoal, 'metal'), 1.5, 2.2, -2.18, 0);
    at(p, box(0.72, 0.26, 0.02, 0xff6a3a, 'glow'), 1.5, 2.2, -2.1, 0);
    p.add(W.decal(p.kit, W.onAirTexture({}), 0.68, 0.26, { x: 1.5, y: 2.2, z: -2.08, lit: false }));
    at(p, carBattery({}), 2.1, 0, -1.9, -70);
    p.add(cableRun({ from: [2.06, 0.22, -1.94], to: [2.2, 1.3, -2.16], color: C.vinylRed, sag: 0.14, segs: 5 }));
    p.add(cableRun({ from: [2.2, 1.3, -2.16], to: [1.85, 2.12, -2.16], color: C.charcoal, sag: 0.05, segs: 4 }));

    // records, in and out of their sleeves
    for (let i = 0; i < 5; i++) {
      at(p, box(0.32, 0.32, 0.006, p.rng.pick([C.paperYellow, C.oliveDrab, C.vinylRedDeep])),
        -2.0 + p.rng.jit(0.5), 0.01 + i * 0.008, 1.2 + p.rng.jit(0.5), p.rng.range(0, 180), { rx: 90 });
    }
    for (let i = 0; i < 3; i++) {
      at(p, cyl(0.15, 0.15, 0.004, 16, C.charcoal, 'gloss'), -1.2 + p.rng.jit(0.6), 0.006, 0.8 + p.rng.jit(0.7), 0);
    }
    at(p, bottleCrate({ bottles: 3 }), -2.0, 0, -0.4, 24);

    litter(p, 4.8, 4.0, { seed: 66, count: 30 });
    p.light({ color: 0xff7a44, intensity: 2.0, distance: 4.5, x: 1.5, y: 2.1, z: -1.85, flicker: { amp: 0.18, speed: 5 } });
    p.light({ color: 0xffcf9a, intensity: 0.7, distance: 8, x: -0.4, y: 2.3, z: 0 });
    p.hiss({ x: -0.3, y: 1.2, z: -1.4 });
    p.solid(-1.5, 0, -1.95, 1.1, 0.8, -1.05);
  },
});

// ---------------------------------------------------------------------------

export const pharmacy = vignette({
  id: 'story.pharmacy',
  label: 'BRINDLE\'S DRUG STORE',
  story: 'Every shelf in the shop was cleared to the wood except the one nobody had any use for.',
  tags: ['interior', 'town'],
  anchor: { near: 'coldspring', offset: [-8, -96], rotY: 6 },
  footprint: [9, 8],
  approach: { az: 0, dist: 7.0, eye: 1.7 },
  discoverRadius: 13,
  xp: 45,
  build(p) {
    roomShell(p, {
      w: 6.8, d: 5.6, h: 3.0, sides: 'NEW', ruin: 0.28, seed: 201,
      wallColor: C.applianceMint, floorColor: C.applianceCream,
    });
    ceilingJoists(p, 6.8, 5.6, 2.95, { seed: 31, count: 9, fallen: 0.25 });

    // back wall of shelving, picked to the wood
    for (let u = 0; u < 3; u++) {
      at(p, shelfUnit({ w: 1.9, h: 2.1, d: 0.34, shelves: 5, color: C.applianceCream }), -2.2 + u * 2.2, 0, -2.5, 0);
    }
    // ...except this one. Fifty boxes of it. Still here.
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < 11; i++) {
        at(p, box(0.15, 0.19, 0.1, C.dinerYellow, 'gloss'), -2.95 + i * 0.16, 0.72 + s * 0.43, -2.52, p.rng.jit(3));
      }
    }
    p.add(W.decal(p.kit, W.labelStripTexture('CORN PADS — SIZE 2', { color: C.dieselBlue }),
      1.7, 0.2, { x: -2.2, y: 0.66, z: -2.33 }));

    // island shelving, tipped over, emptied
    at(p, shelfUnit({ w: 1.8, h: 1.5, d: 0.3, shelves: 3, color: C.applianceCream }), 1.2, 0.72, 0.3, 96, { rz: 84 });
    at(p, shelfUnit({ w: 1.8, h: 1.4, d: 0.3, shelves: 3, color: C.applianceCream }), -1.6, 0, 0.4, 0);

    // the counter, and the drawer under it that nobody thought to open
    const ct = at(p, counter({ w: 2.4, d: 0.7 }), 1.5, 0, -1.5, 0);
    at(p, box(0.3, 0.2, 0.3, C.chromeBase, 'metal'), 2.3, ct.userData.topY, -1.5, 0);
    at(p, box(0.55, 0.18, 0.4, C.applianceCream, 'gloss'), 0.9, ct.userData.topY, -1.5, -10);
    at(p, stimpak({}), 1.62, 0.16, -1.86, 0, { rz: 90 });
    at(p, stimpak({}), 1.74, 0.16, -1.9, 0, { rz: 90 });
    at(p, medicineBottle({}), 1.5, 0.16, -1.82, 0);
    at(p, box(0.6, 0.12, 0.36, C.woodBrown), 1.66, 0.1, -1.88, 0);

    // the floor: everything that was on the shelves, trampled
    for (let i = 0; i < 60; i++) {
      const c = p.rng.pick([C.applianceCream, C.dinerYellow, C.applianceMint, C.paperYellow, C.appliancePink]);
      at(p, box(p.rng.range(0.07, 0.16), 0.03, p.rng.range(0.05, 0.12), c),
        p.rng.jit(2.9), 0.016, p.rng.jit(2.2), p.rng.range(0, 180));
    }
    for (let i = 0; i < 8; i++) at(p, medicineBottle({ h: 0.07 }), p.rng.jit(2.4), 0.01, p.rng.jit(1.8), 0, { rz: 90 });

    at(p, stool({ h: 0.68 }), 2.5, 0, -0.5, 0, { rz: 46 });
    litter(p, 6.2, 5.0, { seed: 77, count: 40 });

    p.light({ color: 0xffd0a0, intensity: 1.0, distance: 9, x: 0, y: 2.5, z: -0.6 });
    p.lootPoint({
      x: 1.66, y: 0.5, z: -1.88, radius: 1.7, label: 'DISPENSARY DRAWER',
      items: [{ defId: 'stimpak', count: 2 }, { defId: 'radaway', count: 1 }, { defId: 'med_x', count: 1 }],
    });
    p.solid(0.3, 0, -1.9, 2.7, 1.1, -1.1);
  },
});

// ---------------------------------------------------------------------------

export const twoGraves = vignette({
  id: 'story.graves',
  label: 'PLOT ABOVE THE ROAD',
  story: 'One grave is finished and marked; the second is dug halfway and the shovel is still standing in the spoil.',
  tags: ['openGround', 'town'],
  anchor: { near: 'coldspring', offset: [-118, 92], rotY: 142 },
  footprint: [7, 7],
  approach: { az: 22, dist: 5.6, eye: 1.68, pitch: -8 },
  discoverRadius: 11,
  xp: 40,
  build(p) {
    groundPatch(p, 8, 8, { y: 0.012, color: C.dustDark });

    // the one he finished
    at(p, graveMound({ len: 1.9, w: 0.85 }), -0.75, 0, 0, 4);
    const m = at(p, graveMarker({ h: 0.9 }), -0.75, 0, -1.15, 6, { rz: -5 });
    p.add(W.decal(p.kit, W.handLetteredTexture('EDITH', { w: 384, h: 96, color: C.charcoal, plank: null }),
      0.42, 0.11, { x: -0.75, y: m.userData.plaqueY, z: -1.13, rz: -0.09 }));

    // and the one he did not
    at(p, graveMound({ len: 1.9, w: 0.85, open: true, depth: 0.55 }), 1.05, 0, 0.1, -2);
    at(p, shovel({ len: 1.15 }), 2.1, 0.18, -0.6, 0, { rx: 22, rz: 12 });
    at(p, box(0.16, 0.05, 0.24, C.leatherTan), 2.35, 0.24, -0.1, 34);
    at(p, box(0.16, 0.05, 0.24, C.leatherTan), 2.5, 0.22, 0.1, 12);
    at(p, bucketProp({}), 2.4, 0, 1.1, 0);

    // a fence post and two feet of wire: this was somebody's yard
    at(p, box(0.1, 1.1, 0.1, C.woodDeep), -2.6, 0.55, 1.4, 0, { rz: 9 });
    at(p, box(0.1, 0.9, 0.1, C.woodDeep), -2.6, 0.45, -1.6, 0, { rz: -4 });
    p.add(cableRun({ from: [-2.6, 0.95, 1.4], to: [-2.6, 0.82, -1.6], color: C.rustDeep, sag: 0.22, segs: 5, r: 0.01 }));

    for (let i = 0; i < 14; i++) {
      at(p, box(p.rng.range(0.1, 0.24), p.rng.range(0.05, 0.12), p.rng.range(0.1, 0.2), C.dustDark),
        p.rng.range(1.6, 3.0), 0.05, p.rng.jit(1.2), p.rng.range(0, 180));
    }
  },
});

export const CIVIC = [vaultQueue, officeWindow, schoolroom, cinema, radioStation, pharmacy, twoGraves];

import * as THREE from 'three';
import { C, DEG, box, cyl, sph, cone, tor, put, rot, scl, grp } from '../StoryKit.js';
import {
  floorSlab, groundPatch, litter, rubblePile, wallRun, pillar, fenceRun,
} from '../props/Structure.js';
import { cinemaSeat, oilDrum } from '../props/Furniture.js';
import { popcornCone, tinCan, bottle, doll, suitcase } from '../props/Smalls.js';
import { car, speakerPost } from '../props/Vehicle.js';
import * as W from '../Writing.js';
import { at, skel, vignette } from './_util.js';

const HALF_PI = Math.PI / 2;

/**
 * Blast-zone vignettes. The closer you get to the crater the less there is to
 * find, which is exactly why what remains has to be so precise.
 */

// ---------------------------------------------------------------------------

export const flashWall = vignette({
  id: 'story.flashwall',
  label: 'THE BLEACHED WALL',
  story: 'The one wall left standing is bleached white, and it has the outlines of two people and a dog printed on it.',
  tags: ['crater', 'blastzone'],
  anchor: { ring: 'crater', radius: 232, angle: 236, rotY: 56 },
  footprint: [14, 10],
  approach: { az: 0, dist: 9.5, eye: 1.7 },
  discoverRadius: 20,
  xp: 70,
  build(p) {
    groundPatch(p, 20, 16, { y: 0.012, color: C.ashPale });

    // the wall, fused on the side that faced it
    wallRun(p, 7.4, 3.4, 0.42, {
      color: C.boneWhite, seed: 5, ruin: 0.34, gaps: 0.06, tile: 0.5,
      matrix: new THREE.Matrix4().makeTranslation(0, 0, 0),
    });
    // the back of it never got the light
    at(p, box(7.4, 3.0, 0.06, C.soot, 'struct'), 0, 1.5, -0.24);

    // and this is what stood in front of it
    p.add(W.decal(p.kit, W.flashShadowTexture({}), 6.4, 2.4,
      { x: -0.2, y: 1.2, z: 0.23, opacity: 0.92 }));

    // the ground: vitrified, and nothing grows
    for (let i = 0; i < 42; i++) {
      const a = p.rng.range(0, Math.PI * 2);
      const r = Math.sqrt(p.rng.next()) * 7;
      const s = p.rng.range(0.1, 0.4);
      at(p, sph(s, p.rng.chance(0.3) ? C.glassTeal : C.ashGrey, p.rng.chance(0.3) ? 'gloss' : 'matte', 6, 4),
        Math.cos(a) * r, s * 0.3, Math.sin(a) * r + 2.0, 0, { scale: 0.9 });
    }
    // a lamp standard bent flat, all in the same direction
    at(p, cyl(0.07, 0.1, 4.4, 8, C.gunmetal, 'metal'), 4.6, 0.4, 3.6, 0, { rz: 78 });
    at(p, box(0.3, 0.16, 0.5, C.ashGrey), 1.4, 0.24, 4.6, 20);
    at(p, cyl(0.06, 0.08, 3.0, 8, C.gunmetal, 'metal'), -5.2, 0.3, 4.2, 0, { rz: -82, rx: 6 });

    rubblePile(p, 3.0, 0.5, { seed: 8, count: 22, color: C.boneShadow });
    p.solid(-3.7, 0, -0.4, 3.7, 3.2, 0.4);
  },
});

// ---------------------------------------------------------------------------

export const driveIn = vignette({
  id: 'story.drivein',
  label: 'STARLITE DRIVE-IN, ROW C',
  story: 'Every car is still parked facing the screen, and in one of them two people are leaning together in the front seat.',
  tags: ['landmark', 'openGround'],
  anchor: { near: 'drivein', offset: [0, 34], rotY: 180 },
  footprint: [30, 26],
  approach: { az: 0, dist: 15, eye: 1.72 },
  discoverRadius: 24,
  xp: 60,
  build(p) {
    groundPatch(p, 34, 30, { y: 0.012, color: C.dustDark });

    // the screen: a frame, and the sky where the picture was
    for (const sx of [-1, 1]) {
      at(p, box(0.5, 9.5, 0.5, C.rustOrange, 'metal'), sx * 6.4, 4.75, -12.0);
      for (let i = 0; i < 4; i++) {
        const brace = box(0.24, 0.24, 3.4, C.rustOrange, 'metal');
        rot(brace, 0.85, 0, 0);
        put(brace, sx * 6.4, 1.6 + i * 2.2, -13.4);
        p.add(brace);
      }
    }
    for (let i = 0; i < 5; i++) at(p, box(13.0, 0.3, 0.3, C.rustOrange, 'metal'), 0, 1.4 + i * 2.0, -12.0);
    for (let i = 0; i < 4; i++) {
      if (p.rng.chance(0.55)) continue;
      at(p, box(3.0, 1.9, 0.06, C.boneShadow, 'struct'), -4.6 + i * 3.1, 6.4, -12.0);
    }
    at(p, box(14.0, 1.2, 0.6, C.vinylRed, 'gloss'), 0, 10.2, -12.0);

    // the ramps the cars are parked on, and the cars
    const rows = [[-6.0, 5], [-1.4, 5], [3.2, 4]];
    const HERO = { row: 1, slot: 1 };            // Row C, second car in
    let s = 0;
    for (let r = 0; r < rows.length; r++) {
      const [z, n] = rows[r];
      at(p, box(28, 0.35, 1.6, C.dustDark, 'struct'), 0, 0.17, z + 1.9);
      for (let i = 0; i < n; i++) {
        const hero = r === HERO.row && i === HERO.slot;
        const x = -9.5 + i * 4.8 + (hero ? 0 : p.rng.jit(0.5));
        const style = hero ? 'sedan' : p.rng.chance(0.3) ? 'wagon' : p.rng.chance(0.3) ? 'coupe' : 'sedan';
        at(p, car({
          style,
          color: hero ? C.appliancePink
            : p.rng.pick([C.fadedTurquoise, C.applianceCream, C.dinerYellow, C.dieselBlue]),
          seed: 30 + s++, flats: [0, 1, 2, 3],
          doorsOpen: hero ? [] : p.rng.chance(0.3) ? [p.rng.int(0, 3)] : [],
          wheelsMissing: hero ? [] : p.rng.chance(0.25) ? [p.rng.int(0, 3)] : [],
        }), x, 0, z, hero ? 180 : 180 + p.rng.jit(7));
        at(p, speakerPost({}), x + 2.4, 0, z + 1.0, p.rng.jit(20));

        if (hero) {
          // the sedan's front bench: sill 0.55 + 0.48 seat, front seat at
          // cabZ + cabL*0.16 in car space, mirrored by the 180° parking
          const seatY = 1.03;
          const seatZ = z - (-4.7 * 0.04 + 4.7 * 0.42 * 0.16);
          skel(p, { pose: 'seated', wear: ['fedora', 'tie'], jitter: 2 }, x - 0.4, seatY, seatZ, 180, { rz: -9 });
          skel(p, { pose: 'seated', wear: ['scarf'], jitter: 2 }, x + 0.4, seatY, seatZ, 180, { rz: 11 });
          at(p, popcornCone({}), x + 0.42, seatY + 0.06, seatZ - 0.3, 0, { rz: 58 });
          at(p, bottle({ h: 0.26, color: C.glassTeal }), x - 1.6, 0.02, z + 1.3, 0, { rz: 90 });
        }
      }
    }

    // the concession stand, a long way back and mostly gone
    at(p, box(6.0, 2.6, 4.0, C.applianceCream, 'struct'), 9.0, 1.3, 8.0);
    at(p, box(6.4, 0.3, 4.4, C.vinylRed, 'gloss'), 9.0, 2.7, 8.0);
    at(p, box(5.2, 1.2, 0.1, C.charcoal), 9.0, 1.5, 5.98);
    at(p, oilDrum({ tipped: true }), 6.2, 0, 5.6, 0);

    litter(p, 26, 22, { seed: 71, count: 90 });
  },
});

export const BLASTZONE = [flashWall, driveIn];

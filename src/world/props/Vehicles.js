import * as THREE from 'three';
import { MeshBuilder, box, cyl, sphere, torus, place, sweptBody, lump, tint } from './GeoKit.js';
import { PROP_PALETTE } from './Materials.js';
import { clamp, lerp, smoothstep } from '../../core/Noise.js';

/**
 * Period automobiles.
 *
 * The bodies are swept superellipse profiles rather than stacks of boxes: that
 * is what produces the pontoon fenders, the wrap-around greenhouse and the
 * long tapering deck of a late-fifties American sedan. Chrome is a separate
 * material so the grille, bumper overriders and side spear actually catch the
 * low sun; everything else is one rusted-steel material tinted per instance.
 *
 * Every car is a wreck — stripped, burned or gutted — because twenty years of
 * wasteland is the point. Damage is structural: crushed roofs, torn-off doors,
 * missing wheels, sprung bonnets.
 *
 * Prototypes are merged geometry, stamped by `Instancer`, so a hundred cars on
 * the highway cost eight draw calls.
 */

const BODY_COLORS = [
  PROP_PALETTE.fadedTurquoise, PROP_PALETTE.creamYellow, PROP_PALETTE.cometRed,
  PROP_PALETTE.paleSky, PROP_PALETTE.pastelPink, PROP_PALETTE.boneWhite,
  PROP_PALETTE.oliveDrab, 0x7a6f5c, 0x8a5a3c,
];

/** Wheel + hub, laid on the Z axis. */
function wheel(B, x, y, z, r, flat, rnd, burnt) {
  const g = cyl(r, r, 0.26, 10);
  place(g, x, y, z, Math.PI / 2, 0, 0, 1, 1, flat ? 0.72 : 1);
  B.add('metal', g, burnt ? 0x1c1a18 : 0x2a2724, { rnd, grime: 0.4, span: 0.5 });
  const h = cyl(r * 0.52, r * 0.52, 0.28, 8);
  place(h, x, y, z, Math.PI / 2, 0, 0);
  B.add('chrome', h, 0x9a9a96, { rnd, grime: 0.3, span: 0.5 });
}

function grille(B, x, y, z, w, h, rnd) {
  const shell = box(w, h, 0.14);
  place(shell, x, y, z);
  B.add('chrome', shell, 0xb0b2ae, { rnd, grime: 0.35, span: 0.7 });
  const bars = 7;
  for (let i = 0; i < bars; i++) {
    const g = box(0.045, h * 0.82, 0.10);
    place(g, x - w / 2 + (i + 0.5) * (w / bars), y, z + 0.06);
    B.add('chrome', g, 0x8f918d, { rnd, grime: 0.3, span: 0.7 });
  }
}

/**
 * @param {object} opts
 * @param {'sedan'|'coupe'|'pickup'|'wagon'} opts.kind
 * @param {'rust'|'burnt'|'stripped'} opts.condition
 */
export function buildCarPrototype(rnd, opts = {}) {
  const kind = opts.kind ?? 'sedan';
  const condition = opts.condition ?? 'rust';
  const burnt = condition === 'burnt';
  const B = new MeshBuilder(`car:${kind}:${condition}`, rnd);

  const paint = burnt ? 0x35302c : BODY_COLORS[(rnd() * BODY_COLORS.length) | 0];
  const chrome = burnt ? 0x4a4844 : 0xb4b6b2;
  const L = kind === 'pickup' ? 5.6 : kind === 'coupe' ? 4.7 : kind === 'wagon' ? 5.4 : 5.25;
  const W = 1.02;
  const wheelR = 0.38;
  const sit = burnt || condition === 'stripped' ? 0.16 : 0.30;   // frame sag

  // ------------------------------------------------------------ lower body
  const lower = sweptBody((t) => {
    // t: 0 = rear bumper, 1 = front bumper
    const bulge = Math.sin(t * Math.PI);
    const hw = W * (0.80 + 0.22 * bulge) * (1 - 0.06 * smoothstep(0.9, 1.0, t));
    const beltRear = 1.06, beltFront = 1.00;
    let y1 = lerp(beltRear, beltFront, smoothstep(0.55, 1.0, t));
    if (kind === 'pickup' && t < 0.48) y1 = 0.92;               // bed sides drop
    const y0 = 0.30 + 0.05 * bulge;
    return { hw, y0: y0 + sit * 0.0, y1, round: 0.42 + 0.42 * bulge };
  }, L, 20, 14);
  place(lower, 0, sit, 0);
  B.add('metal', lower, paint, { rnd, grime: 0.5, span: 1.1, bleach: 0.22 });

  // ------------------------------------------------------------ greenhouse
  const roofCrush = burnt ? 0.55 : condition === 'stripped' ? 0.3 : rnd() * 0.35;
  if (kind !== 'pickup' || true) {
    const cabL = kind === 'pickup' ? 1.62 : kind === 'coupe' ? 1.95 : 2.35;
    const cabX = kind === 'pickup' ? 0.55 : -0.12;
    const top = lerp(1.52, 1.16, roofCrush);
    const cab = sweptBody((t) => {
      const s = Math.sin(t * Math.PI);
      return {
        hw: W * (0.62 + 0.16 * s) * lerp(1, 0.94, t),
        y0: 0.98,
        y1: top - 0.06 * Math.abs(t - 0.5) * 2 - roofCrush * 0.10 * s,
        round: 0.72 + 0.2 * s,
      };
    }, cabL, 12, 12);
    place(cab, cabX, sit, 0);
    B.add('metal', cab, paint, { rnd, grime: 0.36, span: 1.4, bleach: 0.3 });

    // A-pillar / windscreen frame reads even when the glass is long gone.
    for (const sgn of [-1, 1]) {
      const p = box(0.07, 0.5, 0.07);
      place(p, cabX + cabL * 0.5, sit + 1.22, sgn * W * 0.62, 0, 0, -0.42);
      B.add('metal', p, paint, { rnd, grime: 0.3, span: 1 });
    }
  }

  if (kind === 'pickup') {
    // Bed: floor plus four sides, tailgate usually missing.
    const bx = -1.35;
    const floor = box(2.3, 0.08, W * 1.72);
    place(floor, bx, sit + 0.92, 0);
    B.add('metal', floor, paint, { rnd, grime: 0.5, span: 1 });
    for (const sgn of [-1, 1]) {
      const side = box(2.3, 0.42, 0.07);
      place(side, bx, sit + 1.12, sgn * W * 0.86);
      B.add('metal', side, paint, { rnd, grime: 0.42, span: 1.2 });
    }
    if (rnd() > 0.5) {
      const gate = box(0.07, 0.42, W * 1.72);
      place(gate, bx - 1.15, sit + 1.12, 0);
      B.add('metal', gate, paint, { rnd, grime: 0.42, span: 1.2 });
    }
  }

  // ------------------------------------------------------------- tailfins
  if (kind !== 'pickup') {
    for (const sgn of [-1, 1]) {
      const fin = sweptBody((t) => ({
        hw: 0.05,
        y0: 0,
        y1: lerp(0.10, 0.46, t * t),
        round: 0.2,
      }), 1.35, 6, 6);
      place(fin, -L * 0.5 + 0.72, sit + 1.02, sgn * W * 0.92, 0, 0, 0);
      B.add('metal', fin, paint, { rnd, grime: 0.3, span: 1.2, bleach: 0.3 });
      // Chrome fin cap + bullet tail light.
      const cap = box(1.30, 0.05, 0.075);
      place(cap, -L * 0.5 + 0.74, sit + 1.30, sgn * W * 0.92, 0, 0, -0.24);
      B.add('chrome', cap, chrome, { rnd, grime: 0.3, span: 1.2 });
      const lamp = sphere(0.085, 8, 6);
      place(lamp, -L * 0.5 + 0.20, sit + 1.19, sgn * W * 0.88, 0, 0, 0, 1.5, 1, 1);
      B.add('chrome', lamp, burnt ? 0x3a3634 : 0x9c3a30, { rnd, grime: 0.2, span: 1 });
    }
  }

  // ------------------------------------------------- chrome: face and flanks
  grille(B, L * 0.5 - 0.10, sit + 0.72, 0, W * 1.42, 0.34, rnd);
  for (const sgn of [-1, 1]) {
    const lampPod = cyl(0.16, 0.17, 0.16, 10);
    place(lampPod, L * 0.5 - 0.14, sit + 0.88, sgn * W * 0.72, 0, 0, Math.PI / 2);
    B.add('chrome', lampPod, chrome, { rnd, grime: 0.25, span: 1 });
  }
  // Bumpers with bullet overriders.
  for (const [bx, sgn] of [[L * 0.5 - 0.02, 1], [-L * 0.5 + 0.02, -1]]) {
    if (condition === 'stripped' && rnd() < 0.5) continue;
    const bump = box(0.16, 0.20, W * 2.06);
    place(bump, bx, sit + 0.56, 0);
    B.add('chrome', bump, chrome, { rnd, grime: 0.45, span: 0.8 });
    for (const s2 of [-1, 1]) {
      const ov = sphere(0.11, 8, 6);
      place(ov, bx + sgn * 0.06, sit + 0.62, s2 * W * 0.5, 0, 0, 0, 1.4, 1, 1);
      B.add('chrome', ov, chrome, { rnd, grime: 0.4, span: 0.8 });
    }
  }
  // Side spear — the single detail that most says "1957".
  for (const sgn of [-1, 1]) {
    const spear = box(L * 0.62, 0.055, 0.04);
    place(spear, -0.2, sit + 0.90, sgn * W * 1.00, 0, 0, 0.02);
    B.add('chrome', spear, chrome, { rnd, grime: 0.35, span: 1 });
  }

  // ---------------------------------------------------------------- wheels
  const wx = L * 0.5 - 1.05;
  const wz = W * 0.96;
  const missing = condition === 'stripped' ? 3 : burnt ? 2 : rnd() < 0.5 ? 1 : 0;
  const slots = [[wx, wz], [wx, -wz], [-wx, wz], [-wx, -wz]];
  for (let i = 0; i < 4; i++) {
    if (i < missing) {
      // Brake drum left on the axle, car resting on its frame.
      const drum = cyl(0.17, 0.17, 0.14, 8);
      place(drum, slots[i][0], 0.34, slots[i][1], Math.PI / 2, 0, 0);
      B.add('metal', drum, 0x4a4038, { rnd, grime: 0.5, span: 0.5 });
      continue;
    }
    wheel(B, slots[i][0], wheelR * (condition === 'rust' ? 0.86 : 0.8), slots[i][1],
      wheelR, condition !== 'burnt', rnd, burnt);
  }

  // ------------------------------------------------------- structural ruin
  if (burnt) {
    // Roof burned through: a ragged hole of blackened panels.
    for (let i = 0; i < 5; i++) {
      const g = box(0.3 + rnd() * 0.4, 0.03, 0.25 + rnd() * 0.4);
      place(g, -0.5 + rnd() * 1.6, sit + 1.24 + rnd() * 0.08, (rnd() - 0.5) * 1.5,
        (rnd() - 0.5) * 0.8, rnd() * 3, (rnd() - 0.5) * 0.8);
      B.add('metal', g, 0x201d1a, { rnd, grime: 0.1 });
    }
  }
  if (condition !== 'rust') {
    // Bonnet sprung open on a wreck.
    const hood = box(1.5, 0.05, W * 1.5);
    place(hood, L * 0.5 - 1.0, sit + 1.30, 0, 0, 0, -0.55);
    B.add('metal', hood, paint, { rnd, grime: 0.2, span: 1.4 });
    const eng = lump(0.34, 1, rnd, 0.7, 0.35);
    place(eng, L * 0.5 - 0.75, sit + 0.86, 0);
    B.add('metal', eng, 0x3c3833, { rnd, grime: 0.4, span: 0.8 });
  }

  const geos = B.mergeToGeometries();
  return {
    geos,
    length: L,
    width: W * 2.1,
    height: 1.6,
    condition,
    kind,
  };
}

/** The full stable of prototypes the world places. */
export function buildCarFleet(rnd) {
  return [
    buildCarPrototype(rnd, { kind: 'sedan', condition: 'rust' }),
    buildCarPrototype(rnd, { kind: 'sedan', condition: 'burnt' }),
    buildCarPrototype(rnd, { kind: 'coupe', condition: 'stripped' }),
    buildCarPrototype(rnd, { kind: 'pickup', condition: 'rust' }),
    buildCarPrototype(rnd, { kind: 'wagon', condition: 'burnt' }),
    buildCarPrototype(rnd, { kind: 'sedan', condition: 'stripped' }),
  ];
}

export { BODY_COLORS };

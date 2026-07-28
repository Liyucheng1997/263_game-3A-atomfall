import { PartBuilder, bevelBox, taperBox, machinedCyl, lathe, tubeWall, knurled,
  hexBolt, rivet, rivetRow, screw, torusArc, helix, cable, sphere, dome, cone, plane } from '../GeoKit.js';
import { dataPlate, slingLoop } from './Common.js';

/**
 * Melee and thrown.
 *
 * Same model space as the guns (−Z forward, origin in the shooting hand), which
 * means the swing clips can rotate the whole root about the grip and the arc
 * traces the way an arm actually moves.
 */

// ============================================================ BASEBALL BAT

export function buildBaseballBat(mats) {
  const b = new PartBuilder(mats, { uvScale: 12 });
  b.node('root');

  // ---- ash bat: knob, handle, taper, barrel ------------------------------
  b.add(lathe([
    [0.0001, 0.0000], [0.0180, 0.0000], [0.0205, 0.0060], [0.0150, 0.0120],
    [0.0142, 0.0400], [0.0146, 0.1200], [0.0175, 0.2400], [0.0245, 0.3800],
    [0.0300, 0.5200], [0.0318, 0.6600], [0.0316, 0.7600], [0.0290, 0.8050],
    [0.0210, 0.8320], [0.0001, 0.8360],
  ], 22), 'oldWood', { p: [0, 0, 0.0300], r: [Math.PI / 2, 0, 0] });

  // ---- grip tape ---------------------------------------------------------
  for (let i = 0; i < 16; i++) {
    b.add(torusArc(0.0152 + i * 0.00004, 0.0028, Math.PI * 2, 5, 14), 'leather',
      { p: [0, 0, 0.0180 - i * 0.0088], r: [0.10, 0, 0] });
  }
  b.add(torusArc(0.0160, 0.0022, Math.PI * 2, 5, 14), 'webbing', { p: [0, 0, -0.1300] });

  // ---- barbed wire: four wraps with barbs where they cross ---------------
  for (let w = 0; w < 4; w++) {
    const z0 = -0.3600 - w * 0.1000;
    const r0 = 0.0250 + w * 0.0022;
    b.add(helix(r0, 3.4, 0.0900, 0.0016), 'rustedSteel', { p: [0, 0, z0 - 0.0450], r: [Math.PI / 2, 0, w * 0.7] });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + w * 0.7;
      const z = z0 - 0.0100 - i * 0.0170;
      const px = Math.cos(a) * r0;
      const py = Math.sin(a) * r0;
      // a barb is two short spikes crossed on the wire
      b.add(cone(0.0016, 0.0110, 6), 'rustedSteel', { p: [px * 1.25, py * 1.25, z], r: [1.2, a, 0] });
      b.add(cone(0.0016, 0.0110, 6), 'rustedSteel', { p: [px * 1.25, py * 1.25, z], r: [-1.2, a, 0] });
    }
  }
  // a couple of driven nails, because somebody thought wire wasn't enough
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1;
    b.add(machinedCyl(0.0017, 0.0300, 8, 0.0004), 'wornSteel',
      { p: [Math.cos(a) * 0.0300, Math.sin(a) * 0.0300, -0.7000 - i * 0.0300], r: [Math.PI / 2 - 0.2, 0, a] });
    b.add(machinedCyl(0.0038, 0.0016, 8, 0.0004), 'wornSteel',
      { p: [Math.cos(a) * 0.0430, Math.sin(a) * 0.0430, -0.6960 - i * 0.0300], r: [Math.PI / 2 - 0.2, 0, a] });
  }
  // burned-in name on the knob, and darkened wood at the sweet spot
  b.add(torusArc(0.0300, 0.0035, Math.PI * 2, 5, 18), 'leather', { p: [0, 0, -0.5600] });
  dataPlate(b, { p: [0.0148, 0, -0.0800], r: [0, Math.PI / 2, Math.PI / 2], w: 0.048, h: 0.0110, mat: 'oldWood' });

  b.empty('gripR', [0, 0, -0.0100]);
  b.empty('gripL', [0, 0, -0.0780]);
  b.empty('hitPoint', [0, 0, -0.6600]);
  b.empty('muzzle', [0, 0, -0.6600]);
  b.empty('sight', [0, 0.0300, -0.3000]);

  const rig = b.build();
  rig.meta = { melee: true, hitRadius: 0.14, adsEyeZ: -0.3, handedness: 'right', twoHanded: true };
  return rig;
}

// =========================================================== COMBAT KNIFE

export function buildCombatKnife(mats) {
  const b = new PartBuilder(mats, { uvScale: 30 });
  b.node('root');

  // ---- blade: flat-ground, fullered, clipped point -----------------------
  const blade = bevelBox(0.0052, 0.0260, 0.1650, 0.0014);
  b.add(blade, 'blued', { p: [0, 0.0020, -0.1150] });
  b.add(taperBox(0.0052, 0.0260, 0.0500, 0.16, 0.0012), 'blued', { p: [0, 0.0020, -0.2200] });
  // fuller — a shallow bright groove down each side
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0014, 0.0070, 0.1300, 0.0005), 'wornSteel', { p: [s * 0.0026, 0.0040, -0.1200] });
  }
  // sharpened edge, polished bright
  b.add(bevelBox(0.0016, 0.0040, 0.1900, 0.0006), 'chrome', { p: [0, -0.0102, -0.1300] });
  // ricasso with a stamped maker's mark
  b.add(bevelBox(0.0064, 0.0230, 0.0180, 0.0012), 'wornSteel', { p: [0, 0.0020, -0.0380] });

  // ---- brass knuckle bow -------------------------------------------------
  b.add(bevelBox(0.0130, 0.0300, 0.0180, 0.0035), 'brass', { p: [0, 0.0000, -0.0180] });
  for (let i = 0; i < 4; i++) {
    const z = -0.0060 + i * 0.0225;
    const r = 0.0148 - Math.abs(i - 1.4) * 0.0011;
    b.add(torusArc(r, 0.0046, Math.PI * 2, 6, 16), 'brass', { p: [0, -0.0160, z], r: [0, Math.PI / 2, 0] });
    // knuckle spike over each bow
    b.add(cone(0.0048, 0.0110, 8), 'brass', { p: [0, -0.0160 + r + 0.0040, z], r: [0, 0, 0] });
  }
  // the bow's spine, tying it back to the tang
  b.add(bevelBox(0.0090, 0.0110, 0.0900, 0.0022), 'brass', { p: [0, -0.0035, 0.0300] });

  // ---- grip --------------------------------------------------------------
  b.add(lathe([
    [0.0001, 0], [0.0105, 0], [0.0118, 0.0100], [0.0104, 0.0200], [0.0120, 0.0300],
    [0.0104, 0.0400], [0.0120, 0.0500], [0.0104, 0.0600], [0.0118, 0.0700], [0.0090, 0.0790], [0.0001, 0.0800],
  ], 16), 'brass', { p: [0, -0.0290, 0.0100], r: [-Math.PI / 2, 0, 0] });
  b.node('mod_grp_leather');
  for (let i = 0; i < 9; i++) {
    b.add(torusArc(0.0116, 0.0026, Math.PI * 2, 5, 14), 'leather', { p: [0, -0.0290, 0.0180 + i * 0.0078] });
  }
  b.node('mod_grp_bakelite');
  b.add(lathe([
    [0.0110, 0], [0.0128, 0.0110], [0.0114, 0.0220], [0.0130, 0.0330], [0.0114, 0.0440], [0.0128, 0.0560], [0.0100, 0.0680],
  ], 16), 'bakelite', { p: [0, -0.0290, 0.0140], r: [-Math.PI / 2, 0, 0] });

  b.use('root');
  // skull-crusher pommel
  b.add(lathe([[0.0001, 0], [0.0120, 0], [0.0140, 0.0060], [0.0110, 0.0130], [0.0060, 0.0170], [0.0001, 0.0170]], 14),
    'brass', { p: [0, -0.0290, 0.0900], r: [-Math.PI / 2, 0, 0] });
  b.add(rivet(0.0026), 'wornSteel', { p: [0.0110, -0.0290, 0.0400], r: [0, 0, -Math.PI / 2] });

  b.empty('gripR', [0, -0.0290, 0.0400]);
  b.empty('gripL', [0, -0.0290, 0.0400]);
  b.empty('hitPoint', [0, 0.0020, -0.2350]);
  b.empty('muzzle', [0, 0.0020, -0.2350]);
  b.empty('sight', [0, 0.0200, -0.1000]);

  const rig = b.build();
  rig.meta = { melee: true, hitRadius: 0.09, adsEyeZ: -0.2, handedness: 'right', twoHanded: false };
  return rig;
}

// ============================================================ SLEDGEHAMMER

export function buildSledgehammer(mats) {
  const b = new PartBuilder(mats, { uvScale: 12 });
  b.node('root');

  // ---- hickory haft ------------------------------------------------------
  b.add(lathe([
    [0.0001, 0], [0.0180, 0], [0.0195, 0.0080], [0.0170, 0.0300],
    [0.0158, 0.2000], [0.0166, 0.5200], [0.0192, 0.7000], [0.0198, 0.7400], [0.0001, 0.7400],
  ], 18), 'oldWood', { p: [0, 0, 0.0500], r: [Math.PI / 2, 0, 0] });
  // taped grip and a leather thong through the butt
  for (let i = 0; i < 13; i++) {
    b.add(torusArc(0.0172 + i * 0.00006, 0.0030, Math.PI * 2, 5, 14), 'leather',
      { p: [0, 0, 0.0330 - i * 0.0102], r: [0.12, 0, 0] });
  }
  b.add(torusArc(0.0110, 0.0022, Math.PI * 2, 5, 12), 'leather', { p: [0, -0.0180, 0.0480], r: [0.6, 0, 0] });

  // ---- drop-forged head --------------------------------------------------
  b.node('head', { pivot: [0, 0, -0.6400] });
  // main mass, chamfered hard so it reads as forged, not extruded
  b.add(bevelBox(0.2000, 0.0640, 0.0620, 0.0070), 'castIron', { p: [0, 0, -0.6400], r: [0, 0, 0] });
  // both striking faces: slightly proud, mushroomed and burnished bright
  for (const s of [-1, 1]) {
    b.add(lathe([
      [0.0001, 0], [0.0290, 0], [0.0305, 0.0050], [0.0290, 0.0100], [0.0001, 0.0105],
    ], 18), 'wornSteel', { p: [s * 0.1000, 0, -0.6400], r: [0, 0, s * Math.PI / 2] });
    // forging flash line
    b.add(bevelBox(0.0900, 0.0040, 0.0640, 0.0012), 'rustedSteel', { p: [s * 0.0550, 0.0000, -0.6400] });
  }
  // the eye, with a steel wedge driven into the haft
  b.add(lathe([[0.0230, 0], [0.0290, 0.0060], [0.0290, 0.0400], [0.0230, 0.0460]], 16), 'castIron',
    { p: [0, 0, -0.6400], r: [Math.PI / 2, 0, 0] });
  b.add(bevelBox(0.0280, 0.0080, 0.0130, 0.0016), 'wornSteel', { p: [0, 0.0000, -0.6680] });
  b.add(bevelBox(0.0060, 0.0300, 0.0090, 0.0012), 'wornSteel', { p: [0, 0.0000, -0.6680] });
  // welded-on scrap: a length of rebar and a hose clamp, wasteland repair
  b.add(machinedCyl(0.0055, 0.0900, 8, 0.0008), 'rustedSteel', { p: [0, 0.0330, -0.6400], r: [0, 0, Math.PI / 2] });
  b.add(torusArc(0.0300, 0.0032, Math.PI * 2, 5, 16), 'wornSteel', { p: [0, 0, -0.5900] });

  b.use('root');
  b.empty('gripR', [0, 0, -0.0300]);
  b.empty('gripL', [0, 0, -0.2100]);
  b.empty('hitPoint', [0, 0, -0.6400]);
  b.empty('muzzle', [0, 0, -0.6400]);
  b.empty('sight', [0, 0.0400, -0.3000]);

  const rig = b.build();
  rig.meta = { melee: true, hitRadius: 0.20, adsEyeZ: -0.35, handedness: 'right', twoHanded: true };
  return rig;
}

// ============================================================ FRAG GRENADE

export function buildFragGrenade(mats) {
  const b = new PartBuilder(mats, { uvScale: 34 });
  b.node('root');

  // ---- cast pineapple body ----------------------------------------------
  b.add(lathe([
    [0.0001, -0.0420], [0.0180, -0.0430], [0.0290, -0.0330], [0.0330, -0.0120],
    [0.0330, 0.0140], [0.0280, 0.0340], [0.0180, 0.0420], [0.0130, 0.0440], [0.0001, 0.0440],
  ], 20), 'castIron', { p: [0, 0.0100, -0.0200], r: [-0.35, 0, 0] });
  // fragmentation grid: five horizontal bands and eight vertical ribs
  for (let i = 0; i < 5; i++) {
    const y = -0.0300 + i * 0.0160;
    const rr = 0.0332 - Math.abs(i - 2) * 0.0022;
    b.add(torusArc(rr, 0.0026, Math.PI * 2, 5, 20), 'castIron', { p: [0, 0.0100 + y, -0.0200], r: [-0.35 + Math.PI / 2, 0, 0] });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.add(bevelBox(0.0032, 0.0800, 0.0030, 0.0007), 'castIron', {
      p: [Math.cos(a) * 0.0316, 0.0100, -0.0200 + Math.sin(a) * 0.0316],
      r: [-0.35, -a, 0],
    });
  }

  // ---- fuse assembly -----------------------------------------------------
  b.add(lathe([
    [0.0001, 0], [0.0135, 0], [0.0135, 0.0090], [0.0110, 0.0110], [0.0110, 0.0200], [0.0001, 0.0200],
  ], 16), 'brass', { p: [0, 0.0520, -0.0350], r: [-0.35, 0, 0] });
  b.add(knurled(0.0120, 0.0070, 18, 0.0010), 'brass', { p: [0, 0.0570, -0.0370], r: [-0.35, 0, 0] });

  b.node('spoon', { pivot: [0, 0.0640, -0.0400] });
  // safety lever: a pressed steel spoon curving down the body
  b.add(bevelBox(0.0130, 0.0060, 0.0180, 0.0012), 'wornSteel', { p: [0, 0.0650, -0.0400], r: [-0.35, 0, 0] });
  b.add(bevelBox(0.0130, 0.0500, 0.0035, 0.0009), 'wornSteel', { p: [0, 0.0400, -0.0530], r: [-0.35 - 0.25, 0, 0] });
  b.add(bevelBox(0.0130, 0.0300, 0.0035, 0.0009), 'wornSteel', { p: [0, 0.0080, -0.0600], r: [-0.35 - 0.10, 0, 0] });

  b.node('pin', { pivot: [0, 0.0600, -0.0330] });
  b.add(torusArc(0.0085, 0.0016, Math.PI * 2, 5, 14), 'wornSteel', { p: [0.0160, 0.0600, -0.0330], r: [0, 0, Math.PI / 2] });
  b.add(machinedCyl(0.0016, 0.0200, 8, 0.0004), 'wornSteel', { p: [0.0060, 0.0600, -0.0330], r: [0, 0, Math.PI / 2] });

  b.use('root');
  // stencilled band — the one flash of colour on an otherwise grey object
  b.add(torusArc(0.0334, 0.0018, Math.PI * 2, 5, 20), 'paintOlive', { p: [0, 0.0180, -0.0180], r: [-0.35 + Math.PI / 2, 0, 0] });

  b.empty('gripR', [0, 0.0100, -0.0200]);
  b.empty('gripL', [0, 0.0100, -0.0200]);
  b.empty('muzzle', [0, 0.0100, -0.0400]);
  b.empty('sight', [0, 0.0400, -0.0300]);
  b.empty('releasePoint', [0, 0.0100, -0.0200]);

  const rig = b.build();
  rig.meta = { thrown: true, adsEyeZ: -0.22, handedness: 'right', twoHanded: false };
  return rig;
}

// ================================================================ MOLOTOV

export function buildMolotov(mats) {
  const b = new PartBuilder(mats, { uvScale: 26 });
  b.node('root');

  // ---- ATOM-COLA bottle: fluted shoulders, embossed base -----------------
  const PROFILE = [
    [0.0001, -0.0600], [0.0280, -0.0600], [0.0310, -0.0560], [0.0320, -0.0300],
    [0.0300, 0.0000], [0.0330, 0.0280], [0.0310, 0.0480], [0.0230, 0.0640],
    [0.0135, 0.0760], [0.0125, 0.1020], [0.0150, 0.1080], [0.0110, 0.1100], [0.0001, 0.1100],
  ];
  b.add(lathe(PROFILE, 22), 'glassClear', { p: [0, 0.0000, -0.0150], r: [-0.30, 0, 0] });
  // the gasoline inside — a slightly smaller body, warm and translucent
  b.add(lathe(PROFILE.map(([r, y]) => [Math.max(0.0001, r - 0.0030), y - 0.0040]).slice(0, 11), 20),
    'glowAmber', { p: [0, 0.0000, -0.0150], r: [-0.30, 0, 0] });
  // flutes up the body
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    b.add(bevelBox(0.0032, 0.0700, 0.0030, 0.0008), 'glassClear', {
      p: [Math.cos(a) * 0.0312, 0.0000, -0.0150 + Math.sin(a) * 0.0312],
      r: [-0.30, -a, 0],
    });
  }
  // paper label
  b.add(tubeWall(0.0326, 0.0400, 22), 'paintRed', { p: [0, 0.0060, -0.0170], r: [-0.30 + Math.PI / 2, 0, 0] });
  b.add(tubeWall(0.0330, 0.0060, 22), 'paintCream', { p: [0, 0.0250, -0.0230], r: [-0.30 + Math.PI / 2, 0, 0] });
  b.add(tubeWall(0.0330, 0.0060, 22), 'paintCream', { p: [0, -0.0140, -0.0110], r: [-0.30 + Math.PI / 2, 0, 0] });

  // ---- rag wick ----------------------------------------------------------
  b.node('wick', { pivot: [0, 0.1050, -0.0480] });
  b.add(lathe([[0.0001, 0], [0.0125, 0], [0.0140, 0.0140], [0.0110, 0.0280], [0.0060, 0.0360], [0.0001, 0.0380]], 12),
    'webbing', { p: [0, 0.1080, -0.0490], r: [-0.30, 0, 0] });
  b.add(bevelBox(0.0090, 0.0300, 0.0060, 0.0018), 'webbing', { p: [0, 0.1330, -0.0620], r: [-0.30 - 0.5, 0, 0.3] });
  // flame: two crossed billboards of hot emissive, jittered by the animator
  b.node('flame', { pivot: [0, 0.1480, -0.0700] });
  b.add(cone(0.0130, 0.0420, 8, true), 'glowAmber@molotovFlame', { p: [0, 0.1560, -0.0720], r: [-0.20, 0, 0] });
  b.add(cone(0.0075, 0.0280, 8, true), 'glowRed@molotovFlame2', { p: [0, 0.1680, -0.0760], r: [-0.20, 0.6, 0] });

  b.use('root');
  b.empty('gripR', [0, 0.0000, -0.0150]);
  b.empty('gripL', [0, 0.0000, -0.0150]);
  b.empty('muzzle', [0, 0.0400, -0.0300]);
  b.empty('sight', [0, 0.0500, -0.0300]);
  b.empty('releasePoint', [0, 0.0300, -0.0300]);

  const rig = b.build();
  rig.meta = {
    thrown: true, adsEyeZ: -0.22, handedness: 'right', twoHanded: false,
    glow: { flame: 'glowAmber@molotovFlame', flame2: 'glowRed@molotovFlame2' },
  };
  return rig;
}

import { PartBuilder, bevelBox, taperBox, machinedCyl, lathe, tubeWall, knurled,
  finStack, hexBolt, rivet, rivetRow, screw, torusArc, helix, cable, sphere, dome,
  cone, plane, stockBlock } from '../GeoKit.js';
import {
  apertureSights, triggerGroup, scopeAssembly, reflexSight, suppressor,
  slingLoop, dataPlate, ventedShroud, toggleSwitch, dialGauge,
} from './Common.js';

/**
 * Directed-energy weapons.
 *
 * These are where the atompunk vocabulary earns its keep: hand-wound copper
 * induction coils, hand-blown borosilicate, brass fittings, a dial gauge
 * instead of a readout, and a capacitor that visibly holds a charge. Every
 * emissive that animates uses a `base@tag` material so its glow is private to
 * this weapon.
 */

// ============================================================= LASER RIFLE

export function buildLaserRifle(mats) {
  const b = new PartBuilder(mats, { uvScale: 20 });

  // ---- receiver ----------------------------------------------------------
  b.node('root');
  b.add(bevelBox(0.0480, 0.0700, 0.2400, 0.0055), 'parkerized', { p: [0, 0.0360, -0.0700] });
  b.add(bevelBox(0.0500, 0.0140, 0.2200, 0.0030), 'brass', { p: [0, 0.0740, -0.0700] });
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0034, 0.0400, 0.1600, 0.0020), 'copper', { p: [s * 0.0246, 0.0360, -0.0800] });
    b.add(rivetRow(5, 0.0380, 0.0026), 'brass',
      { p: [s * 0.0262, 0.0620, -0.0800], r: [Math.PI / 2, 0, -s * Math.PI / 2] });
  }
  dataPlate(b, { p: [-0.0250, 0.0180, -0.0100], r: [0, -Math.PI / 2, 0], w: 0.062, h: 0.0170 });

  // ---- capacitor bank: the thing that hums -------------------------------
  // Slung along the left flank: in plain sight from the hip, and clear of the
  // sight line when the rifle comes up.
  const CX = -0.0470, CY = 0.0460;
  b.add(lathe([
    [0.0001, 0], [0.0200, 0], [0.0230, 0.0040], [0.0230, 0.1000], [0.0200, 0.1060], [0.0001, 0.1060],
  ], 28), 'brass', { p: [CX, CY, -0.0140], r: [-Math.PI / 2, 0, 0] });
  b.add(tubeWall(0.0238, 0.0300, 28, 0.0016), 'glowGreen@laserCap', { p: [CX, CY, -0.0480], r: [Math.PI / 2, 0, 0] });
  for (const z of [-0.0310, -0.0650]) {
    b.add(tubeWall(0.0252, 0.0050, 28, 0.0030), 'copper', { p: [CX, CY, z], r: [Math.PI / 2, 0, 0] });
  }
  b.add(finStack(0.0232, 0.0275, 5, 0.0320, 0.0030, 24), 'copper', { p: [CX, CY, -0.0930], r: [Math.PI / 2, 0, 0] });
  // ceramic standoff insulators tying the can to the receiver
  for (const z of [-0.0220, -0.1140]) {
    b.add(lathe([[0.0075, 0], [0.0075, 0.0030], [0.0105, 0.0050], [0.0075, 0.0070], [0.0075, 0.0140]], 16),
      'paintCream', { p: [-0.0230, CY, z], r: [0, 0, Math.PI / 2] });
  }
  dialGauge(b, { p: [CX, CY, -0.0130], r: [0, 0, 0], radius: 0.0150, mat: 'brass' });
  b.add(cable([[CX, 0.0290, -0.0260], [-0.0480, 0.0120, -0.0060], [-0.0360, 0.0020, 0.0080], [-0.0200, 0.0060, 0.0060]], 0.0036),
    'rubber');

  // ---- focusing chamber: coils around blown glass ------------------------
  b.add(tubeWall(0.0190, 0.1800, 20, 0.0020), 'brass', { p: [0, 0.0400, -0.2600], r: [Math.PI / 2, 0, 0] });
  b.add(lathe([
    [0.0001, 0], [0.0150, 0], [0.0168, 0.0140], [0.0168, 0.0900], [0.0150, 0.1040], [0.0001, 0.1040],
  ], 16), 'glassClear', { p: [0, 0.0400, -0.2600], r: [-Math.PI / 2, 0, 0] });
  // the lasing rod inside, visibly hot
  b.add(lathe([[0.0001, 0], [0.0058, 0], [0.0058, 0.0900], [0.0001, 0.0900]], 14), 'glowRed@laserRod',
    { p: [0, 0.0400, -0.2500], r: [-Math.PI / 2, 0, 0] });
  // three hand-wound induction coils with their tap wires
  for (let i = 0; i < 3; i++) {
    const z = -0.1900 - i * 0.0560;
    b.add(helix(0.0225, 3.5, 0.0330, 0.0026), 'copper', { p: [0, 0.0400, z], r: [Math.PI / 2, 0, 0] });
    b.add(lathe([[0.0192, -0.0035], [0.0248, -0.0028], [0.0248, 0.0028], [0.0192, 0.0035]], 16), 'bakelite',
      { p: [0, 0.0400, z + 0.0230], r: [Math.PI / 2, 0, 0] });
  }
  b.add(cable([[0.0190, 0.0520, -0.1960], [0.0300, 0.0600, -0.1500], [0.0240, 0.0560, -0.1100]], 0.0032), 'rubber');

  // ---- emitter -----------------------------------------------------------
  b.node('mod_bbl_std');
  b.add(lathe([
    [0.0100, 0], [0.0230, 0], [0.0230, 0.0180], [0.0200, 0.0260], [0.0150, 0.0300], [0.0100, 0.0300],
  ], 20), 'brass', { p: [0, 0.0400, -0.3520], r: [-Math.PI / 2, 0, 0] });
  for (let i = 0; i < 3; i++) {
    const a = i * (Math.PI * 2 / 3) + 0.4;
    b.add(lathe([[0.0028, 0], [0.0038, 0.0020], [0.0038, 0.0300], [0.0018, 0.0340]], 8), 'wornSteel', {
      p: [Math.cos(a) * 0.0175, 0.0400 + Math.sin(a) * 0.0175, -0.3800], r: [-Math.PI / 2, 0, 0],
    });
  }
  b.add(lathe([[0.0001, 0], [0.0135, 0], [0.0140, 0.0028]], 18), 'lens', { p: [0, 0.0400, -0.3760], r: [-Math.PI / 2, 0, 0] });
  b.add(sphere(0.0072, 12, 8), 'glowRed@laserEmitter', { p: [0, 0.0400, -0.3700] });
  b.empty('muzzle_bbl_std', [0, 0.0400, -0.3860]);

  // ---- heat vents (glow with sustained fire) -----------------------------
  b.node('heatVent');
  for (let i = 0; i < 4; i++) {
    b.add(bevelBox(0.0340, 0.0040, 0.0110, 0.0008), 'glowRed@laserHeat', { p: [0, 0.0730, -0.1400 - i * 0.0180] });
  }
  b.use('root');
  for (let i = 0; i < 4; i++) {
    for (const s of [-1, 1]) {
      b.add(bevelBox(0.0060, 0.0080, 0.0130, 0.0012), 'brass', { p: [s * 0.0180, 0.0730, -0.1400 - i * 0.0180] });
    }
  }

  // ---- cell magazine -----------------------------------------------------
  b.node('magazine', { pivot: [0, -0.0100, -0.0400] });
  b.add(bevelBox(0.0420, 0.0620, 0.0700, 0.0045), 'parkerized', { p: [0, -0.0280, -0.0400] });
  b.add(bevelBox(0.0300, 0.0180, 0.0480, 0.0020), 'glowGreen@laserCell', { p: [0, -0.0400, -0.0400] });
  b.add(bevelBox(0.0440, 0.0100, 0.0720, 0.0026), 'brass', { p: [0, -0.0600, -0.0400] });
  for (const s of [-1, 1]) {
    b.add(machinedCyl(0.0055, 0.0060, 12, 0.0012), 'copper', { p: [s * 0.0140, -0.0660, -0.0400] });
  }
  b.add(knurled(0.0080, 0.0090, 16, 0.0011), 'brass', { p: [0.0250, -0.0280, -0.0400], r: [0, 0, Math.PI / 2] });

  b.node('mod_mag_ext', { parent: 'magazine' });
  b.add(bevelBox(0.0420, 0.0300, 0.0700, 0.0040), 'parkerized', { p: [0, -0.0800, -0.0400] });
  b.add(bevelBox(0.0300, 0.0140, 0.0480, 0.0018), 'glowGreen@laserCell', { p: [0, -0.0800, -0.0400] });

  // ---- furniture ---------------------------------------------------------
  b.use('root');
  b.add(bevelBox(0.0330, 0.0980, 0.0470, 0.0055), 'bakelite', { p: [0, -0.0450, 0.0320], r: [-0.32, 0, 0] });
  for (let i = 0; i < 6; i++) {
    b.add(bevelBox(0.0348, 0.0026, 0.0042, 0.0008), 'bakelite',
      { p: [0, -0.0190 - i * 0.0135, 0.0170 + i * 0.0046], r: [-0.32, 0, 0] });
  }
  triggerGroup(b, { z: -0.0020, y: -0.0060, guardR: 0.0235, mat: 'brass' });
  toggleSwitch(b, { p: [-0.0252, 0.0180, 0.0180], r: [0, 0, Math.PI / 2] });

  // skeleton stock with a bakelite cheek plate
  for (const s of [-1, 1]) {
    b.add(machinedCyl(0.0062, 0.1700, 12, 0.0012), 'parkerized',
      { p: [s * 0.0150, 0.0330, 0.1400], r: [Math.PI / 2 + 0.06, 0, 0] });
  }
  b.add(bevelBox(0.0400, 0.0180, 0.0900, 0.0040), 'bakelite', { p: [0, 0.0540, 0.1450], r: [0.06, 0, 0] });
  b.add(bevelBox(0.0400, 0.0820, 0.0180, 0.0050), 'rubber', { p: [0, 0.0200, 0.2200] });
  b.add(bevelBox(0.0420, 0.0140, 0.0300, 0.0030), 'brass', { p: [0, 0.0580, 0.2100] });
  slingLoop(b, { p: [-0.0260, 0.0330, 0.1000], r: [0, 0, Math.PI / 2], size: 0.0075 });
  slingLoop(b, { p: [-0.0200, 0.0100, -0.2400], r: [0, 0, Math.PI / 2], size: 0.0075 });

  // ---- charging lever ----------------------------------------------------
  b.node('chargingHandle', { pivot: [0.0250, 0.0560, 0.0050] });
  b.add(bevelBox(0.0140, 0.0080, 0.0420, 0.0016), 'brass', { p: [0.0300, 0.0560, 0.0050] });
  b.add(knurled(0.0072, 0.0120, 16, 0.0011), 'copper', { p: [0.0370, 0.0560, 0.0050], r: [0, 0, Math.PI / 2] });

  // ---- sights & mods -----------------------------------------------------
  apertureSights(b, { rearZ: 0.0300, frontZ: -0.3300, y: 0.1020, rearBase: 0.0790, frontBase: 0.0560, mat: 'brass', rearNode: 'mod_sgt_iron' });
  b.node('mod_sgt_reflex');
  reflexSight(b, { node: 'mod_sgt_reflex', y: 0.0830, z: -0.0400, mat: 'brass' });
  b.node('mod_sgt_scope');
  scopeAssembly(b, { node: 'mod_sgt_scope', y: 0.1180, zCentre: -0.0700, length: 0.2000, r: 0.0150, bellR: 0.0215, ringMat: 'brass' });

  b.node('mod_bbl_focus');
  b.add(tubeWall(0.0250, 0.0900, 20, 0.0020), 'brass', { p: [0, 0.0400, -0.3800], r: [Math.PI / 2, 0, 0] });
  for (let i = 0; i < 3; i++) {
    b.add(lathe([[0.0001, 0], [0.0210, 0], [0.0214, 0.0030], [0.0001, 0.0034]], 18), 'lens',
      { p: [0, 0.0400, -0.3480 - i * 0.0280], r: [-Math.PI / 2, 0, 0] });
  }
  b.add(helix(0.0270, 4, 0.0500, 0.0024), 'copper', { p: [0, 0.0400, -0.3900], r: [Math.PI / 2, 0, 0] });
  b.add(sphere(0.0090, 12, 8), 'glowRed@laserEmitter', { p: [0, 0.0400, -0.4200] });
  b.empty('muzzle_bbl_focus', [0, 0.0400, -0.4320]);

  b.node('mod_bbl_ported');
  b.add(bevelBox(0.0420, 0.0400, 0.0620, 0.0030), 'brass', { p: [0, 0.0400, -0.3900] });
  for (let i = 0; i < 3; i++) {
    b.add(bevelBox(0.0432, 0.0040, 0.0090, 0.0010), 'copper', { p: [0, 0.0590, -0.3720 - i * 0.0150] });
  }
  b.empty('muzzle_bbl_ported', [0, 0.0400, -0.4240]);

  b.use('root');
  b.empty('muzzle', [0, 0.0400, -0.3860]);
  b.empty('eject', [0.0260, 0.0400, -0.0200], [0, 0, 0.4]);
  b.empty('gripR', [0, -0.0230, 0.0260]);
  b.empty('gripL', [0, 0.0020, -0.1850]);
  b.empty('brassSpawn', [0.0260, 0.0400, -0.0200]);
  b.empty('heatSource', [0, 0.0400, -0.2900]);

  const rig = b.build();
  rig.meta = {
    ejectDir: [0.9, 0.3, 0.1], ejectSpin: 0,
    adsEyeZ: -0.140, energy: true,
    glow: { charge: 'glowGreen@laserCap', rod: 'glowRed@laserRod', emitter: 'glowRed@laserEmitter', heat: 'glowRed@laserHeat', cell: 'glowGreen@laserCell' },
    handedness: 'right', twoHanded: true,
  };
  return rig;
}

// ============================================================ PLASMA RIFLE

export function buildPlasmaRifle(mats) {
  const b = new PartBuilder(mats, { uvScale: 18 });

  // ---- receiver ----------------------------------------------------------
  b.node('root');
  b.add(bevelBox(0.0540, 0.0760, 0.2400, 0.0065), 'castIron', { p: [0, 0.0320, -0.0700] });
  b.add(bevelBox(0.0560, 0.0160, 0.2200, 0.0035), 'brass', { p: [0, 0.0760, -0.0700] });
  for (const s of [-1, 1]) {
    b.add(rivetRow(6, 0.0350, 0.0028), 'brass',
      { p: [s * 0.0282, 0.0100, -0.0700], r: [Math.PI / 2, 0, -s * Math.PI / 2] });
    b.add(bevelBox(0.0040, 0.0300, 0.1400, 0.0020), 'parkerized', { p: [s * 0.0276, 0.0400, -0.0800] });
  }
  dataPlate(b, { p: [-0.0286, 0.0200, 0.0100], r: [0, -Math.PI / 2, 0], w: 0.060, h: 0.0180 });

  // ---- the tank: a bulb of green death behind leaded glass ---------------
  // It rides on the left flank, where the shooter can watch it and still aim.
  const TX = -0.0640, TY = 0.0520, TZ = 0.0200;
  const bulb = (pts, k = 0.82) => pts.map(([r, h]) => [r * k, h]);
  b.add(lathe(bulb([
    [0.0140, 0], [0.0230, 0.0060], [0.0300, 0.0140], [0.0372, 0.0270], [0.0420, 0.0420], [0.0445, 0.0590], [0.0450, 0.0760],
    [0.0435, 0.0920], [0.0400, 0.1060], [0.0340, 0.1165], [0.0260, 0.1240], [0.0140, 0.1300],
  ]), 36), 'glassClear', { p: [TX, TY, TZ], r: [-Math.PI / 2, 0, 0] });
  // the plasma itself — a slightly smaller emissive body that reads through the glass
  b.add(lathe(bulb([
    [0.0060, 0.0070], [0.0170, 0.0110], [0.0250, 0.0180], [0.0318, 0.0300], [0.0360, 0.0440], [0.0382, 0.0600], [0.0388, 0.0760],
    [0.0372, 0.0910], [0.0342, 0.1030], [0.0285, 0.1125], [0.0210, 0.1190], [0.0060, 0.1240],
  ]), 32), 'glowPlasma@plasmaTank', { p: [TX, TY, TZ], r: [-Math.PI / 2, 0, 0] });
  for (const dir of [1, -1]) {
    const z = dir > 0 ? TZ - 0.0050 : TZ - 0.1250;
    b.add(lathe([
      [0.0001, 0], [0.0200, 0], [0.0200, 0.0120], [0.0165, 0.0160], [0.0001, 0.0160],
    ], 28), 'brass', { p: [TX, TY, z], r: [dir * Math.PI / 2, 0, 0] });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.add(hexBolt(0.0026, 0.0030), 'wornSteel', {
        p: [TX + Math.cos(a) * 0.0160, TY + Math.sin(a) * 0.0160, z + dir * 0.0125], r: [dir * Math.PI / 2, 0, 0],
      });
    }
  }
  // cage straps over the bulb — nobody trusts glass at 40,000 K
  for (const [z, r] of [[TZ - 0.0400, 0.0352], [TZ - 0.0760, 0.0382], [TZ - 0.1060, 0.0342]]) {
    b.add(torusArc(r, 0.0021, Math.PI * 2, 6, 36), 'brass', { p: [TX, TY, z] });
  }
  // a cradle arm at each end carries the weight back to the receiver
  for (const z of [TZ - 0.0060, TZ - 0.1240]) {
    b.add(bevelBox(0.0420, 0.0120, 0.0100, 0.0022), 'castIron', { p: [-0.0420, TY - 0.0120, z] });
  }
  dialGauge(b, { p: [TX, TY, TZ + 0.0120], r: [0, 0, 0], radius: 0.0140, mat: 'brass' });

  // pressure hoses from the tank down into the breech
  b.add(cable([[TX, TY, -0.1180], [-0.0620, 0.0500, -0.1500], [-0.0420, 0.0420, -0.1820], [-0.0200, 0.0360, -0.2020]], 0.0052), 'rubber');
  b.add(cable([[TX, TY - 0.0140, 0.0240], [-0.0620, 0.0180, 0.0380], [-0.0440, 0.0060, 0.0380], [-0.0240, 0.0100, 0.0260]], 0.0044), 'rubber');

  // ---- vented barrel -----------------------------------------------------
  b.add(tubeWall(0.0250, 0.2200, 20, 0.0028), 'castIron', { p: [0, 0.0330, -0.2500], r: [Math.PI / 2, 0, 0] });
  for (let ring = 0; ring < 4; ring++) {
    const z = -0.1800 - ring * 0.0520;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + ring * 0.30;
      b.add(bevelBox(0.0090, 0.0040, 0.0230, 0.0008), 'castIron', {
        p: [Math.cos(a) * 0.0262, 0.0330 + Math.sin(a) * 0.0262, z],
        r: [0, 0, a + Math.PI / 2],
      });
      b.add(bevelBox(0.0040, 0.0026, 0.0180, 0.0006), 'glowPlasma@plasmaVent', {
        p: [Math.cos(a) * 0.0248, 0.0330 + Math.sin(a) * 0.0248, z],
        r: [0, 0, a + Math.PI / 2],
      });
    }
  }
  // accelerator coils near the muzzle — these brighten during a charge
  b.node('chargeCoil');
  for (let i = 0; i < 3; i++) {
    b.add(helix(0.0286, 3.0, 0.0260, 0.0028), 'copper', { p: [0, 0.0330, -0.3000 - i * 0.0380], r: [Math.PI / 2, 0, 0] });
    b.add(torusArc(0.0300, 0.0030, Math.PI * 2, 6, 20), 'glowPlasma@plasmaCharge',
      { p: [0, 0.0330, -0.3160 - i * 0.0380] });
  }
  b.use('root');

  // ---- muzzle ------------------------------------------------------------
  b.node('mod_bbl_std');
  b.add(lathe([
    [0.0130, 0], [0.0300, 0], [0.0300, 0.0180], [0.0270, 0.0280], [0.0200, 0.0320], [0.0130, 0.0320],
  ], 22), 'brass', { p: [0, 0.0330, -0.4020], r: [-Math.PI / 2, 0, 0] });
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 0.5 + 0.4;
    b.add(lathe([[0.0032, 0], [0.0046, 0.0025], [0.0046, 0.0360], [0.0020, 0.0400]], 8), 'wornSteel', {
      p: [Math.cos(a) * 0.0230, 0.0330 + Math.sin(a) * 0.0230, -0.4340], r: [-Math.PI / 2, 0, 0],
    });
  }
  b.add(lathe([[0.0001, 0], [0.0175, 0], [0.0180, 0.0035]], 18), 'glowPlasma@plasmaMuzzle',
    { p: [0, 0.0330, -0.4340], r: [-Math.PI / 2, 0, 0] });
  b.empty('muzzle_bbl_std', [0, 0.0330, -0.4420]);

  // ---- cartridge magazine ------------------------------------------------
  b.node('magazine', { pivot: [0, -0.0060, -0.0300] });
  b.add(bevelBox(0.0480, 0.0680, 0.0780, 0.0050), 'castIron', { p: [0, -0.0280, -0.0300] });
  b.add(lathe([[0.0001, 0], [0.0180, 0], [0.0180, 0.0300], [0.0150, 0.0340], [0.0001, 0.0340]], 18),
    'glassClear', { p: [0, -0.0280, 0.0130], r: [-Math.PI / 2, 0, 0] });
  b.add(lathe([[0.0001, 0], [0.0140, 0], [0.0140, 0.0280], [0.0001, 0.0300]], 16), 'glowPlasma@plasmaCell',
    { p: [0, -0.0280, 0.0125], r: [-Math.PI / 2, 0, 0] });
  b.add(bevelBox(0.0500, 0.0110, 0.0800, 0.0028), 'brass', { p: [0, -0.0670, -0.0300] });
  b.add(knurled(0.0090, 0.0100, 16, 0.0012), 'brass', { p: [0.0280, -0.0280, -0.0300], r: [0, 0, Math.PI / 2] });

  b.node('mod_mag_ext', { parent: 'magazine' });
  b.add(bevelBox(0.0480, 0.0320, 0.0780, 0.0044), 'castIron', { p: [0, -0.0880, -0.0300] });
  b.add(bevelBox(0.0300, 0.0160, 0.0520, 0.0020), 'glowPlasma@plasmaCell', { p: [0, -0.0880, -0.0300] });

  // ---- furniture ---------------------------------------------------------
  b.use('root');
  b.add(bevelBox(0.0350, 0.1000, 0.0500, 0.0060), 'bakelite', { p: [0, -0.0460, 0.0400], r: [-0.34, 0, 0] });
  for (let i = 0; i < 6; i++) {
    b.add(bevelBox(0.0368, 0.0028, 0.0044, 0.0009), 'bakelite',
      { p: [0, -0.0200 - i * 0.0140, 0.0250 + i * 0.0050], r: [-0.34, 0, 0] });
  }
  triggerGroup(b, { z: 0.0060, y: -0.0070, guardR: 0.0250, mat: 'brass' });
  toggleSwitch(b, { p: [-0.0286, 0.0140, 0.0240], r: [0, 0, Math.PI / 2] });
  // forward grip under the barrel — you need two hands for a boiler
  b.add(bevelBox(0.0400, 0.0620, 0.0420, 0.0060), 'bakelite', { p: [0, -0.0080, -0.1900], r: [0.22, 0, 0] });
  for (let i = 0; i < 4; i++) {
    b.add(bevelBox(0.0418, 0.0026, 0.0042, 0.0008), 'bakelite', { p: [0, 0.0040 - i * 0.0130, -0.2020 - i * 0.0030], r: [0.22, 0, 0] });
  }
  // stock
  for (const s of [-1, 1]) {
    b.add(machinedCyl(0.0068, 0.1600, 12, 0.0014), 'castIron',
      { p: [s * 0.0165, 0.0300, 0.1350], r: [Math.PI / 2 + 0.05, 0, 0] });
  }
  b.add(bevelBox(0.0440, 0.0200, 0.0900, 0.0045), 'bakelite', { p: [0, 0.0530, 0.1400], r: [0.05, 0, 0] });
  b.add(bevelBox(0.0440, 0.0880, 0.0200, 0.0055), 'rubber', { p: [0, 0.0180, 0.2100] });
  slingLoop(b, { p: [-0.0300, 0.0300, 0.0900], r: [0, 0, Math.PI / 2], size: 0.0080 });

  // ---- sights & mods -----------------------------------------------------
  apertureSights(b, { rearZ: 0.0300, frontZ: -0.3900, y: 0.1070, rearBase: 0.0820, frontBase: 0.0560, mat: 'brass', rearNode: 'mod_sgt_iron' });
  b.node('mod_sgt_reflex');
  reflexSight(b, { node: 'mod_sgt_reflex', y: 0.0880, z: -0.0500, mat: 'brass' });

  b.node('mod_bbl_focus');
  b.add(tubeWall(0.0320, 0.1100, 20, 0.0026), 'brass', { p: [0, 0.0330, -0.4200], r: [Math.PI / 2, 0, 0] });
  b.add(helix(0.0340, 5, 0.0800, 0.0030), 'copper', { p: [0, 0.0330, -0.4200], r: [Math.PI / 2, 0, 0] });
  b.add(lathe([[0.0001, 0], [0.0250, 0], [0.0256, 0.0040]], 18), 'glowPlasma@plasmaMuzzle',
    { p: [0, 0.0330, -0.4720], r: [-Math.PI / 2, 0, 0] });
  b.empty('muzzle_bbl_focus', [0, 0.0330, -0.4820]);

  b.node('mod_bbl_choke');
  b.add(lathe([
    [0.0130, 0], [0.0260, 0], [0.0260, 0.0400], [0.0190, 0.0520], [0.0150, 0.0560], [0.0130, 0.0560],
  ], 20), 'castIron', { p: [0, 0.0330, -0.4020], r: [-Math.PI / 2, 0, 0] });
  b.add(helix(0.0270, 3, 0.0300, 0.0024), 'copper', { p: [0, 0.0330, -0.4200], r: [Math.PI / 2, 0, 0] });
  b.empty('muzzle_bbl_choke', [0, 0.0330, -0.4640]);

  b.use('root');
  b.empty('muzzle', [0, 0.0330, -0.4420]);
  b.empty('eject', [0.0290, 0.0330, -0.0200], [0, 0, 0.4]);
  b.empty('gripR', [0, -0.0250, 0.0330]);
  b.empty('gripL', [0, -0.0180, -0.1700]);
  b.empty('brassSpawn', [0.0290, 0.0330, -0.0200]);
  b.empty('heatSource', [0, 0.0330, -0.3300]);

  const rig = b.build();
  rig.meta = {
    ejectDir: [0.9, 0.2, 0.1], ejectSpin: 0,
    adsEyeZ: -0.150, energy: true,
    glow: { tank: 'glowPlasma@plasmaTank', charge: 'glowPlasma@plasmaCharge', vent: 'glowPlasma@plasmaVent',
            muzzle: 'glowPlasma@plasmaMuzzle', cell: 'glowPlasma@plasmaCell' },
    handedness: 'right', twoHanded: true,
  };
  return rig;
}

import { PartBuilder, bevelBox, taperBox, machinedCyl, lathe, tubeWall, knurled,
  finStack, hexBolt, rivet, rivetRow, screw, torusArc, helix, cable, sphere, dome,
  cone, plane, stockBlock } from '../GeoKit.js';
import {
  ironSights, triggerGroup, scopeAssembly, reflexSight, suppressor, bipod,
  slingLoop, dataPlate, ventedShroud, ventilatedRib, ammoBelt, toggleSwitch, dialGauge, DEG,
} from './Common.js';

/**
 * Powder-burning weapons.
 *
 * Model space: +X right, +Y up, −Z muzzle, origin at the trigger/grip pivot.
 * Nodes that the animation system drives are named plainly (`slide`, `bolt`,
 * `magazine`, `drum`, `chargingHandle`, `barrels`, `hammer`, `trigger`).
 * Optional nodes named `mod_<modId>` are shown/hidden by the mod system.
 */

// ============================================================ 10mm PISTOL

export function buildPistol10mm(mats) {
  const b = new PartBuilder(mats, { uvScale: 26 });
  const TILT = -0.28;             // grip rake
  const GY = 0.0645;              // sight line height

  // ---- frame -------------------------------------------------------------
  b.node('root');
  // dust cover / frame rail, slab-sided with a chamfer that catches the key light
  b.add(bevelBox(0.0300, 0.0300, 0.1520, 0.0028), 'blued', { p: [0, 0.0055, -0.0480] });
  // frame rails standing proud of the dust cover
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0022, 0.0058, 0.1180, 0.0007), 'wornSteel', { p: [s * 0.0155, 0.0182, -0.0430] });
  }
  // grip frame, raked back
  b.add(bevelBox(0.0298, 0.1080, 0.0440, 0.0038), 'blued', { p: [0, -0.0580, 0.0182], r: [TILT, 0, 0] });
  // beavertail + rear tang
  b.add(taperBox(0.0296, 0.0150, 0.0250, 0.78, 0.0026), 'blued', { p: [0, 0.0080, 0.0292], r: [-0.10, 0, 0] });
  // magazine well flare
  b.add(bevelBox(0.0322, 0.0090, 0.0466, 0.0022), 'blued', { p: [0, -0.1088, 0.0323], r: [TILT, 0, 0] });
  // front strap checkering
  for (let i = 0; i < 7; i++) {
    b.add(bevelBox(0.0270, 0.0022, 0.0030, 0.0005), 'wornSteel',
      { p: [0, -0.0250 - i * 0.0110, -0.0002 - i * 0.0032], r: [TILT, 0, 0] });
  }

  // ---- slide -------------------------------------------------------------
  b.node('slide', { pivot: [0, 0.0420, -0.0520] });
  b.add(bevelBox(0.0320, 0.0362, 0.1760, 0.0034), 'blued', { p: [0, 0.0420, -0.0520] });
  // top flat with a longitudinal sighting groove flanked by two ridges
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0060, 0.0028, 0.1700, 0.0008), 'blued', { p: [s * 0.0122, 0.0608, -0.0520] });
  }
  // muzzle-end taper so the nose isn't a brick
  b.add(taperBox(0.0318, 0.0358, 0.0200, 0.86, 0.0026), 'blued', { p: [0, 0.0420, -0.1330] });
  // cocking serrations, front and rear, both sides
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      b.add(bevelBox(0.0024, 0.0300, 0.0034, 0.0006), 'blued',
        { p: [s * 0.0162, 0.0424, 0.0230 - i * 0.0068] });
    }
    for (let i = 0; i < 4; i++) {
      b.add(bevelBox(0.0022, 0.0250, 0.0030, 0.0006), 'blued',
        { p: [s * 0.0162, 0.0420, -0.1000 - i * 0.0062] });
    }
  }
  // ejection port: a bright, worn cut on the right with the barrel hood inside
  b.add(bevelBox(0.0046, 0.0196, 0.0430, 0.0011), 'wornSteel', { p: [0.0152, 0.0500, -0.0300] });
  b.add(bevelBox(0.0040, 0.0044, 0.0430, 0.0009), 'steel', { p: [0.0140, 0.0388, -0.0300] });
  b.add(tubeWall(0.0092, 0.0400, 16), 'wornSteel', { p: [0, 0.0430, -0.0300], r: [Math.PI / 2, 0, 0] });
  // recoil-spring plug + crowned muzzle
  b.add(lathe([[0.0001, 0], [0.0128, 0], [0.0128, 0.0042], [0.0100, 0.0055]], 18), 'steel',
    { p: [0, 0.0318, -0.1418], r: [Math.PI / 2, 0, 0] });
  b.add(lathe([
    [0.0038, 0], [0.0092, 0], [0.0092, 0.0140], [0.0086, 0.0150], [0.0038, 0.0150],
  ], 18), 'wornSteel', { p: [0, 0.0430, -0.1408], r: [-Math.PI / 2, 0, 0] });
  // extractor claw
  b.add(bevelBox(0.0030, 0.0056, 0.0210, 0.0007), 'wornSteel', { p: [0.0142, 0.0546, -0.0088] });
  // stamped rollmark plate
  dataPlate(b, { p: [-0.0163, 0.0448, -0.0620], r: [0, -Math.PI / 2, 0], w: 0.052, h: 0.0130 });
  // iron sights ride the slide so they cycle with it
  ironSights(b, { rearZ: 0.0300, frontZ: -0.1330, y: GY, mat: 'blued' });

  // ---- hammer / controls -------------------------------------------------
  b.node('hammer', { pivot: [0, 0.0470, 0.0330] });
  b.add(bevelBox(0.0050, 0.0210, 0.0092, 0.0012), 'wornSteel', { p: [0, 0.0552, 0.0348], r: [-0.24, 0, 0] });
  b.add(torusArc(0.0044, 0.0016, Math.PI * 2, 6, 12), 'wornSteel', { p: [0, 0.0642, 0.0372], r: [0, Math.PI / 2, 0] });

  b.use('root');
  triggerGroup(b, { z: -0.0130, y: -0.0075, guardR: 0.0210, mat: 'blued' });
  // slide stop (left), safety (right), takedown pin
  b.add(bevelBox(0.0038, 0.0082, 0.0330, 0.0009), 'wornSteel', { p: [-0.0166, 0.0206, -0.0060] });
  b.add(machinedCyl(0.0030, 0.0055, 12, 0.0008), 'wornSteel', { p: [-0.0176, 0.0206, 0.0074], r: [0, 0, Math.PI / 2] });
  toggleSwitch(b, { p: [0.0170, 0.0230, 0.0140], r: [0, 0, -Math.PI / 2] });
  b.add(machinedCyl(0.0032, 0.0330, 12, 0.0008), 'steel', { p: [0, 0.0080, -0.0900], r: [0, 0, Math.PI / 2] });
  // lanyard loop on the butt
  slingLoop(b, { p: [0, -0.1090, 0.0470], r: [Math.PI / 2 + TILT, 0, 0], size: 0.0055 });

  // ---- magazine ----------------------------------------------------------
  b.node('magazine', { pivot: [0, -0.0300, 0.0110] });
  b.add(bevelBox(0.0232, 0.1010, 0.0350, 0.0016), 'parkerized', { p: [0, -0.0620, 0.0192], r: [TILT, 0, 0] });
  b.add(bevelBox(0.0300, 0.0086, 0.0420, 0.0016), 'blued', { p: [0, -0.1148, 0.0338], r: [TILT, 0, 0] });
  // witness holes down the spine
  for (let i = 0; i < 5; i++) {
    b.add(machinedCyl(0.0022, 0.0016, 10, 0.0004), 'castIron',
      { p: [0.0118, -0.0350 - i * 0.0150, 0.0121 + i * 0.0043], r: [TILT, 0, Math.PI / 2] });
  }
  // top round showing at the feed lips
  b.add(lathe([[0.0001, 0], [0.0051, 0], [0.0051, 0.0110], [0.0034, 0.0165], [0.0001, 0.0175]], 10),
    'brass', { p: [0, -0.0130, 0.0090], r: [Math.PI / 2 + TILT, 0, 0] });

  b.node('mod_mag_ext', { parent: 'magazine' });
  b.add(bevelBox(0.0300, 0.0300, 0.0420, 0.0022), 'parkerized', { p: [0, -0.1330, 0.0392], r: [TILT, 0, 0] });
  b.add(bevelBox(0.0322, 0.0080, 0.0448, 0.0018), 'blued', { p: [0, -0.1490, 0.0438], r: [TILT, 0, 0] });

  // ---- grip panels (mod: grip) ------------------------------------------
  b.node('mod_grp_bakelite');
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0052, 0.0880, 0.0384, 0.0022), 'bakelite', { p: [s * 0.0170, -0.0575, 0.0190], r: [TILT, 0, 0] });
    b.add(screw(0.0030, 0.0014), 'wornSteel', { p: [s * 0.0199, -0.0575, 0.0190], r: [TILT, 0, s * Math.PI / 2] });
  }
  b.node('mod_grp_rubber');
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0062, 0.0900, 0.0400, 0.0030), 'rubber', { p: [s * 0.0176, -0.0575, 0.0190], r: [TILT, 0, 0] });
    for (let i = 0; i < 6; i++) {
      b.add(bevelBox(0.0022, 0.0044, 0.0392, 0.0008), 'rubber',
        { p: [s * 0.0206, -0.0300 - i * 0.0122, 0.0110 + i * 0.0036], r: [TILT, 0, 0] });
    }
  }
  b.node('mod_grp_target');
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0078, 0.0940, 0.0430, 0.0040), 'wood', { p: [s * 0.0182, -0.0570, 0.0190], r: [TILT, 0, 0] });
    b.add(dome(0.0130, 12, 6), 'wood', { p: [s * 0.0206, -0.0450, 0.0170], r: [0, 0, s * Math.PI / 2], s: [1, 0.5, 0.7] });
    b.add(screw(0.0030, 0.0014), 'brass', { p: [s * 0.0224, -0.0650, 0.0215], r: [TILT, 0, s * Math.PI / 2] });
  }

  // ---- barrel mods -------------------------------------------------------
  b.node('mod_bbl_std');
  b.empty('muzzle_bbl_std', [0, 0.0430, -0.1440]);
  b.node('mod_bbl_long');
  b.add(lathe([[0.0060, 0], [0.0112, 0], [0.0112, 0.0560], [0.0092, 0.0600], [0.0060, 0.0600]], 18),
    'wornSteel', { p: [0, 0.0430, -0.1420], r: [-Math.PI / 2, 0, 0] });
  b.add(knurled(0.0122, 0.0090, 22, 0.0009), 'blued', { p: [0, 0.0430, -0.1500], r: [Math.PI / 2, 0, 0] });
  b.empty('muzzle_bbl_long', [0, 0.0430, -0.2030]);
  b.node('mod_bbl_ported');
  b.add(bevelBox(0.0300, 0.0250, 0.0420, 0.0022), 'parkerized', { p: [0, 0.0424, -0.1620] });
  for (let i = 0; i < 3; i++) {
    b.add(bevelBox(0.0310, 0.0034, 0.0060, 0.0008), 'castIron', { p: [0, 0.0532, -0.1480 - i * 0.0110] });
  }
  b.add(tubeWall(0.0090, 0.0420, 16), 'castIron', { p: [0, 0.0424, -0.1620], r: [Math.PI / 2, 0, 0] });
  b.empty('muzzle_bbl_ported', [0, 0.0424, -0.1840]);
  b.node('mod_bbl_suppressor');
  suppressor(b, { node: 'mod_bbl_suppressor', z: -0.1420, y: 0.0430, r: 0.0182, length: 0.1250 });

  // ---- sight mods --------------------------------------------------------
  b.node('mod_sgt_reflex');
  reflexSight(b, { node: 'mod_sgt_reflex', y: 0.0630, z: 0.0060 });

  b.use('root');
  b.empty('muzzle', [0, 0.0430, -0.1440]);
  b.empty('eject', [0.0180, 0.0500, -0.0300], [0, 0, 0.55]);
  b.empty('gripR', [0, -0.0330, 0.0140]);
  // Support hand cups the shooting hand rather than hanging below the butt —
  // a two-handed pistol hold, and it keeps the left glove inside the frame.
  b.empty('gripL', [-0.0300, -0.0320, 0.0230]);
  b.empty('brassSpawn', [0.0170, 0.0510, -0.0280]);

  const rig = b.build();
  rig.meta = {
    ejectDir: [0.86, 0.48, 0.18], ejectSpin: 26,
    adsEyeZ: -0.150, slideTravel: 0.026, hammerAngle: -0.72,
    magDrop: -0.16, magDropZ: 0.05,
    handedness: 'right', twoHanded: false,
  };
  return rig;
}

// ========================================================= COMBAT SHOTGUN

export function buildCombatShotgun(mats) {
  const b = new PartBuilder(mats, { uvScale: 20 });
  const GY = 0.0760;

  // ---- receiver ----------------------------------------------------------
  b.node('root');
  b.add(bevelBox(0.0440, 0.0620, 0.2400, 0.0040), 'parkerized', { p: [0, 0.0250, -0.0700] });
  // milled lightening cuts on the flanks
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0040, 0.0300, 0.1000, 0.0022), 'blued', { p: [s * 0.0215, 0.0250, -0.0800] });
    b.add(rivetRow(4, 0.0480, 0.0022), 'wornSteel',
      { p: [s * 0.0232, 0.0450, -0.0800], r: [0, Math.PI / 2, s > 0 ? Math.PI / 2 : -Math.PI / 2] });
  }
  // top strap where the rib bolts on
  b.add(bevelBox(0.0300, 0.0090, 0.2200, 0.0020), 'blued', { p: [0, 0.0590, -0.0700] });
  dataPlate(b, { p: [-0.0224, 0.0180, -0.0300], r: [0, -Math.PI / 2, 0], w: 0.062, h: 0.0160 });

  // ---- barrel + ventilated rib ------------------------------------------
  b.add(lathe([
    [0.0140, 0], [0.0175, 0.0060], [0.0175, 0.0300], [0.0158, 0.0340],
    [0.0152, 0.3600], [0.0166, 0.3700], [0.0166, 0.3800], [0.0140, 0.3800],
  ], 20), 'blued', { p: [0, 0.0430, -0.1900], r: [-Math.PI / 2, 0, 0] });
  ventedShroud(b, { p: [0, 0.0430, -0.2600], r: 0.0208, length: 0.1300, slots: 6, mat: 'parkerized' });
  ventilatedRib(b, { zFront: -0.5620, zRear: -0.1800, y: GY - 0.0034, w: 0.0130 });
  // barrel band + gas block
  b.add(lathe([[0.0176, -0.0080], [0.0225, -0.0080], [0.0225, 0.0080], [0.0176, 0.0080]], 18), 'wornSteel',
    { p: [0, 0.0430, -0.3900], r: [Math.PI / 2, 0, 0] });
  b.add(bevelBox(0.0200, 0.0180, 0.0520, 0.0022), 'parkerized', { p: [0, 0.0300, -0.4300] });
  // muzzle crown + bead
  b.add(lathe([[0.0100, 0], [0.0168, 0], [0.0168, 0.0140], [0.0150, 0.0160], [0.0100, 0.0160]], 20),
    'wornSteel', { p: [0, 0.0430, -0.5780], r: [-Math.PI / 2, 0, 0] });
  ironSights(b, { rearZ: -0.1900, frontZ: -0.5700, y: GY, mat: 'blued', ears: false, notchW: 0.0075 });

  // ---- drum magazine -----------------------------------------------------
  b.node('drum', { pivot: [0, -0.0330, -0.1000] });
  b.add(lathe([
    [0.0001, -0.0190], [0.0520, -0.0190], [0.0560, -0.0150], [0.0560, 0.0150],
    [0.0520, 0.0190], [0.0001, 0.0190],
  ], 26), 'parkerized', { p: [0, -0.0330, -0.1000], r: [0, 0, Math.PI / 2] });
  // clock-spring cover, wound and riveted
  b.add(helix(0.0330, 3.1, 0.0060, 0.0026), 'wornSteel', { p: [0.0202, -0.0330, -0.1000], r: [0, 0, Math.PI / 2] });
  b.add(machinedCyl(0.0130, 0.0130, 14, 0.0022), 'steel', { p: [0.0230, -0.0330, -0.1000], r: [0, 0, Math.PI / 2] });
  b.add(hexBolt(0.0068, 0.0075), 'wornSteel', { p: [0.0290, -0.0330, -0.1000], r: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.add(rivet(0.0026), 'steel', {
      p: [-0.0198, -0.0330 + Math.sin(a) * 0.0420, -0.1000 + Math.cos(a) * 0.0420],
      r: [0, 0, Math.PI / 2],
    });
    // shell rims peeking through the inspection slots
    b.add(lathe([[0.0001, 0], [0.0090, 0], [0.0090, 0.0040]], 10), 'paintRed', {
      p: [0.0206, -0.0330 + Math.sin(a) * 0.0330, -0.1000 + Math.cos(a) * 0.0330],
      r: [0, 0, Math.PI / 2],
    });
  }
  // feed tower into the receiver
  b.add(taperBox(0.0300, 0.0300, 0.0420, 0.85, 0.0022), 'parkerized', { p: [0, 0.0030, -0.1000] });

  b.node('mod_mag_drum', { parent: 'drum' });
  b.add(lathe([[0.0001, -0.0110], [0.0560, -0.0110], [0.0575, -0.0080], [0.0575, 0.0080], [0.0560, 0.0110], [0.0001, 0.0110]], 24),
    'blued', { p: [-0.0300, -0.0330, -0.1000], r: [0, 0, Math.PI / 2] });

  // ---- stock, grip, controls --------------------------------------------
  b.use('root');
  b.add(stockBlock(0.2350, 0.0700, 0.0420, { combRise: 0.0100, toeDrop: 0.0160, taper: 0.80, c: 0.0060 }),
    'parkerized', { p: [0, 0.0180, 0.1600], r: [0, -Math.PI / 2, -0.055] });
  b.add(bevelBox(0.0420, 0.0900, 0.0180, 0.0050), 'rubber', { p: [0, 0.0080, 0.2740], r: [0, 0, 0], s: [1, 1, 1] });
  for (let i = 0; i < 4; i++) {
    b.add(bevelBox(0.0400, 0.0090, 0.0050, 0.0012), 'rubber', { p: [0, 0.0400 - i * 0.0210, 0.2810] });
  }
  // pistol grip
  b.add(bevelBox(0.0330, 0.0980, 0.0460, 0.0050), 'parkerized', { p: [0, -0.0480, 0.0170], r: [-0.30, 0, 0] });
  b.node('mod_grp_wood');
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0060, 0.0820, 0.0400, 0.0030), 'wood', { p: [s * 0.0192, -0.0480, 0.0170], r: [-0.30, 0, 0] });
    b.add(screw(0.0032, 0.0015), 'brass', { p: [s * 0.0226, -0.0480, 0.0170], r: [-0.30, 0, s * Math.PI / 2] });
  }
  b.node('mod_grp_rubber');
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0068, 0.0840, 0.0410, 0.0034), 'rubber', { p: [s * 0.0196, -0.0480, 0.0170], r: [-0.30, 0, 0] });
    for (let i = 0; i < 5; i++) {
      b.add(bevelBox(0.0020, 0.0046, 0.0400, 0.0008), 'rubber',
        { p: [s * 0.0228, -0.0230 - i * 0.0130, 0.0090 + i * 0.0042], r: [-0.30, 0, 0] });
    }
  }

  b.use('root');
  triggerGroup(b, { z: -0.0140, y: -0.0110, guardR: 0.0250, mat: 'parkerized' });
  // forend under the shroud, held by the support hand
  b.add(bevelBox(0.0480, 0.0400, 0.1500, 0.0060), 'wood', { p: [0, 0.0190, -0.2650] });
  for (let i = 0; i < 9; i++) {
    b.add(bevelBox(0.0500, 0.0034, 0.0060, 0.0010), 'wood', { p: [0, -0.0010, -0.2100 - i * 0.0140] });
  }
  slingLoop(b, { p: [0, -0.0080, -0.3350], r: [Math.PI / 2, 0, 0], size: 0.0075 });
  slingLoop(b, { p: [0, -0.0180, 0.1900], r: [Math.PI / 2, 0, 0], size: 0.0075 });

  // charging handle on the right
  b.node('chargingHandle', { pivot: [0.0230, 0.0420, -0.0100] });
  b.add(machinedCyl(0.0044, 0.0180, 12, 0.0010), 'wornSteel', { p: [0.0290, 0.0420, -0.0100], r: [0, 0, Math.PI / 2] });
  b.add(knurled(0.0078, 0.0100, 18, 0.0011), 'blued', { p: [0.0380, 0.0420, -0.0100], r: [0, 0, Math.PI / 2] });

  // ---- barrel mods -------------------------------------------------------
  b.node('mod_bbl_std');
  b.empty('muzzle_bbl_std', [0, 0.0430, -0.5820]);
  b.node('mod_bbl_choke');
  b.add(lathe([[0.0125, 0], [0.0198, 0], [0.0198, 0.0420], [0.0170, 0.0460], [0.0125, 0.0460]], 20),
    'wornSteel', { p: [0, 0.0430, -0.5800], r: [-Math.PI / 2, 0, 0] });
  b.add(knurled(0.0205, 0.0090, 24, 0.0011), 'blued', { p: [0, 0.0430, -0.5900], r: [Math.PI / 2, 0, 0] });
  b.empty('muzzle_bbl_choke', [0, 0.0430, -0.6280]);
  b.node('mod_bbl_ported');
  b.add(bevelBox(0.0380, 0.0360, 0.0700, 0.0030), 'parkerized', { p: [0, 0.0430, -0.6060] });
  for (let i = 0; i < 4; i++) {
    b.add(bevelBox(0.0392, 0.0040, 0.0072, 0.0010), 'castIron', { p: [0, 0.0596, -0.5860 - i * 0.0140] });
  }
  b.add(tubeWall(0.0140, 0.0700, 18), 'castIron', { p: [0, 0.0430, -0.6060], r: [Math.PI / 2, 0, 0] });
  b.empty('muzzle_bbl_ported', [0, 0.0430, -0.6420]);

  b.node('mod_sgt_reflex');
  reflexSight(b, { node: 'mod_sgt_reflex', y: 0.0640, z: -0.0300 });

  b.use('root');
  b.empty('muzzle', [0, 0.0430, -0.5820]);
  b.empty('eject', [0.0230, 0.0300, -0.0400], [0, 0, 0.35]);
  b.empty('gripR', [0, -0.0250, 0.0140]);
  b.empty('gripL', [-0.0040, -0.0080, -0.2250]);
  b.empty('brassSpawn', [0.0240, 0.0310, -0.0400]);

  const rig = b.build();
  rig.meta = {
    ejectDir: [0.92, 0.28, 0.10], ejectSpin: 18,
    adsEyeZ: -0.165, drumSpinPerShot: -0.523,
    handedness: 'right', twoHanded: true,
  };
  return rig;
}

// ========================================================== HUNTING RIFLE

export function buildHuntingRifle(mats) {
  const b = new PartBuilder(mats, { uvScale: 18 });
  const GY = 0.0500;

  // ---- stock -------------------------------------------------------------
  b.node('root');
  // butt + comb, one piece of walnut
  b.add(stockBlock(0.2900, 0.0760, 0.0440, { combRise: 0.0120, toeDrop: 0.0240, taper: 0.72, c: 0.0070 }),
    'wood', { p: [0, -0.0060, 0.1750], r: [0, -Math.PI / 2, -0.045] });
  // wrist
  b.add(bevelBox(0.0360, 0.0620, 0.0900, 0.0080), 'wood', { p: [0, -0.0300, 0.0450], r: [-0.36, 0, 0] });
  // checkering panels on the wrist
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      b.add(bevelBox(0.0016, 0.0300, 0.0028, 0.0005), 'wood',
        { p: [s * 0.0182, -0.0330, 0.0250 + i * 0.0110], r: [-0.36, 0, 0] });
    }
  }
  // forend
  b.add(bevelBox(0.0430, 0.0420, 0.2600, 0.0080), 'wood', { p: [0, 0.0060, -0.1900] });
  b.add(taperBox(0.0430, 0.0420, 0.0400, 0.72, 0.0060), 'wood', { p: [0, 0.0060, -0.3300] });
  // schnabel tip + forend cap
  b.add(bevelBox(0.0400, 0.0380, 0.0130, 0.0050), 'bakelite', { p: [0, 0.0060, -0.3550] });
  // butt plate
  b.add(bevelBox(0.0430, 0.0900, 0.0140, 0.0040), 'rubber', { p: [0, -0.0180, 0.3140], r: [0, 0, 0] });
  b.add(bevelBox(0.0440, 0.0140, 0.0100, 0.0030), 'wornSteel', { p: [0, 0.0230, 0.3170] });
  slingLoop(b, { p: [0, -0.0330, 0.2500], r: [Math.PI / 2, 0, 0], size: 0.0080 });
  slingLoop(b, { p: [0, -0.0180, -0.2900], r: [Math.PI / 2, 0, 0], size: 0.0080 });
  dataPlate(b, { p: [-0.0212, 0.0330, -0.0250], r: [0, -Math.PI / 2, 0], w: 0.058, h: 0.0140 });

  // ---- receiver + barrel -------------------------------------------------
  b.add(bevelBox(0.0350, 0.0400, 0.1900, 0.0040), 'blued', { p: [0, 0.0330, -0.0450] });
  // flat-top receiver bridge with dovetails for the rings
  b.add(bevelBox(0.0300, 0.0080, 0.0400, 0.0016), 'blued', { p: [0, 0.0560, 0.0250] });
  b.add(bevelBox(0.0300, 0.0080, 0.0400, 0.0016), 'blued', { p: [0, 0.0560, -0.1050] });
  // barrel: stepped taper with a shoulder you can read
  b.add(lathe([
    [0.0090, 0], [0.0140, 0], [0.0140, 0.0400], [0.0122, 0.0460],
    [0.0110, 0.2200], [0.0102, 0.3400], [0.0114, 0.3480], [0.0114, 0.3600], [0.0090, 0.3600],
  ], 20), 'blued', { p: [0, 0.0330, -0.1400], r: [-Math.PI / 2, 0, 0] });
  b.add(lathe([[0.0040, 0], [0.0112, 0], [0.0112, 0.0090], [0.0098, 0.0105], [0.0040, 0.0105]], 18),
    'wornSteel', { p: [0, 0.0330, -0.4900], r: [-Math.PI / 2, 0, 0] });
  // barrel band
  b.add(lathe([[0.0116, -0.0060], [0.0160, -0.0060], [0.0160, 0.0060], [0.0116, 0.0060]], 16), 'wornSteel',
    { p: [0, 0.0330, -0.3100], r: [Math.PI / 2, 0, 0] });

  // ---- bolt --------------------------------------------------------------
  b.node('bolt', { pivot: [0, 0.0330, 0.0300] });
  b.add(machinedCyl(0.0110, 0.1400, 16, 0.0016), 'wornSteel', { p: [0, 0.0330, -0.0200], r: [Math.PI / 2, 0, 0] });
  b.add(lathe([[0.0001, 0], [0.0150, 0], [0.0150, 0.0120], [0.0120, 0.0150], [0.0001, 0.0150]], 16),
    'wornSteel', { p: [0, 0.0330, 0.0480], r: [-Math.PI / 2, 0, 0] });
  b.add(knurled(0.0138, 0.0130, 20, 0.0011), 'blued', { p: [0, 0.0330, 0.0560], r: [Math.PI / 2, 0, 0] });
  // bolt handle: arm + pear knob, standing out to the right
  b.add(machinedCyl(0.0044, 0.0330, 12, 0.0010), 'wornSteel',
    { p: [0.0180, 0.0300, 0.0330], r: [0, 0, Math.PI / 2 - 0.28] });
  b.add(lathe([[0.0001, 0], [0.0090, 0.0010], [0.0104, 0.0080], [0.0086, 0.0150], [0.0001, 0.0160]], 14),
    'blued', { p: [0.0340, 0.0210, 0.0330], r: [0, 0, Math.PI * 0.72] });
  // cocking piece at the rear
  b.add(machinedCyl(0.0068, 0.0140, 12, 0.0012), 'wornSteel', { p: [0, 0.0330, 0.0640], r: [Math.PI / 2, 0, 0] });

  // ---- stripper clip (only visible during reload) ------------------------
  b.node('clip', { pivot: [0, 0.0700, -0.0200] });
  b.add(bevelBox(0.0110, 0.0060, 0.0480, 0.0012), 'wornSteel', { p: [0, 0.0700, -0.0200] });
  for (let i = 0; i < 5; i++) {
    b.add(lathe([[0.0001, 0], [0.0055, 0], [0.0055, 0.0170], [0.0038, 0.0260], [0.0001, 0.0280]], 10),
      'brass', { p: [0, 0.0760, -0.0400 + i * 0.0100], r: [-Math.PI / 2, 0, 0] });
  }

  // ---- magazine floorplate -----------------------------------------------
  b.node('magazine', { pivot: [0, -0.0030, -0.0450] });
  b.add(bevelBox(0.0300, 0.0090, 0.0800, 0.0018), 'blued', { p: [0, 0.0060, -0.0450] });
  b.add(bevelBox(0.0260, 0.0260, 0.0700, 0.0022), 'parkerized', { p: [0, 0.0200, -0.0450] });
  b.add(machinedCyl(0.0032, 0.0060, 10, 0.0008), 'wornSteel', { p: [0, 0.0010, -0.0800], r: [Math.PI / 2, 0, 0] });

  b.node('mod_mag_ext', { parent: 'magazine' });
  b.add(bevelBox(0.0290, 0.0260, 0.0620, 0.0026), 'parkerized', { p: [0, -0.0100, -0.0450] });
  b.add(bevelBox(0.0310, 0.0080, 0.0660, 0.0020), 'blued', { p: [0, -0.0260, -0.0450] });

  // ---- furniture mods ----------------------------------------------------
  b.node('mod_grp_bipod');
  bipod(b, { node: 'mod_grp_bipod', z: -0.3000, y: -0.0170 });
  b.node('mod_grp_stock');
  b.add(bevelBox(0.0450, 0.0300, 0.0400, 0.0060), 'rubber', { p: [0, -0.0180, 0.3300] });
  b.add(helix(0.0130, 4, 0.0300, 0.0022), 'wornSteel', { p: [0, -0.0180, 0.3250], r: [Math.PI / 2, 0, 0] });

  b.use('root');
  triggerGroup(b, { z: -0.0100, y: -0.0090, guardR: 0.0240, mat: 'blued' });
  // two-position tang safety, worn bright by a thumb
  b.add(bevelBox(0.0060, 0.0080, 0.0220, 0.0010), 'wornSteel', { p: [0.0186, 0.0500, 0.0500] });
  b.add(knurled(0.0050, 0.0050, 12, 0.0007), 'wornSteel', { p: [0.0216, 0.0500, 0.0570], r: [0, 0, Math.PI / 2] });

  // ---- sights & optics ---------------------------------------------------
  ironSights(b, { rearZ: -0.1150, frontZ: -0.4700, y: GY + 0.0180, mat: 'blued', ears: false });
  b.node('mod_sgt_scope');
  scopeAssembly(b, { node: 'mod_sgt_scope', y: 0.0880, zCentre: -0.0450, length: 0.2600, r: 0.0165, bellR: 0.0245 });
  b.node('mod_sgt_nightscope');
  scopeAssembly(b, { node: 'mod_sgt_nightscope', y: 0.0900, zCentre: -0.0450, length: 0.2800, r: 0.0210, bellR: 0.0290, mat: 'parkerized', ringMat: 'brass', anchorName: 'sight_nightscope', reticle: false });
  b.use('mod_sgt_nightscope');
  b.add(finStack(0.0212, 0.0260, 5, 0.0110, 0.0025, 16), 'brass', { p: [0, 0.0900, 0.0100], r: [Math.PI / 2, 0, 0] });
  b.add(cable([[0.0180, 0.0760, 0.0300], [0.0260, 0.0400, 0.0500], [0.0180, 0.0100, 0.0600]], 0.0032), 'rubber');
  b.add(machinedCyl(0.0090, 0.0200, 12, 0.0016), 'blackPlastic', { p: [0.0180, 0.0020, 0.0620], r: [0.3, 0, 0] });
  b.empty('scopeLens_night', [0, 0.0900, 0.0850]);

  b.node('mod_bbl_long');
  b.add(lathe([[0.0060, 0], [0.0104, 0], [0.0104, 0.0900], [0.0086, 0.0940], [0.0060, 0.0940]], 18),
    'blued', { p: [0, 0.0330, -0.4900], r: [-Math.PI / 2, 0, 0] });
  b.empty('muzzle_bbl_long', [0, 0.0330, -0.5900]);
  b.node('mod_bbl_suppressor');
  suppressor(b, { node: 'mod_bbl_suppressor', z: -0.4950, y: 0.0330, r: 0.0200, length: 0.1600 });
  b.node('mod_bbl_std');
  b.empty('muzzle_bbl_std', [0, 0.0330, -0.5020]);

  b.use('root');
  b.empty('muzzle', [0, 0.0330, -0.5020]);
  b.empty('eject', [0.0200, 0.0480, 0.0000], [0, 0, 0.42]);
  b.empty('gripR', [0, -0.0330, 0.0430]);
  b.empty('gripL', [0, -0.0180, -0.1620]);
  b.empty('brassSpawn', [0.0210, 0.0470, 0.0000]);

  const rig = b.build();
  rig.meta = {
    ejectDir: [0.80, 0.55, 0.24], ejectSpin: 22,
    adsEyeZ: -0.095, boltThrow: 0.052, boltLift: 1.05,
    handedness: 'right', twoHanded: true,
  };
  return rig;
}

// ========================================================== ASSAULT RIFLE

export function buildAssaultRifle(mats) {
  const b = new PartBuilder(mats, { uvScale: 20 });
  const GY = 0.0880;

  // ---- receiver: stamped steel, riveted, unmistakably 1943 ---------------
  b.node('root');
  b.add(bevelBox(0.0420, 0.0680, 0.2600, 0.0040), 'parkerized', { p: [0, 0.0340, -0.0600] });
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0032, 0.0480, 0.2500, 0.0018), 'parkerized', { p: [s * 0.0222, 0.0340, -0.0600] });
    b.add(rivetRow(6, 0.0400, 0.0026), 'wornSteel',
      { p: [s * 0.0240, 0.0140, -0.0600], r: [0, Math.PI / 2, s > 0 ? Math.PI / 2 : -Math.PI / 2] });
    b.add(rivetRow(6, 0.0400, 0.0026), 'wornSteel',
      { p: [s * 0.0240, 0.0560, -0.0600], r: [0, Math.PI / 2, s > 0 ? Math.PI / 2 : -Math.PI / 2] });
  }
  dataPlate(b, { p: [-0.0228, 0.0400, 0.0000], r: [0, -Math.PI / 2, 0], w: 0.070, h: 0.0180 });
  // top cover with a longitudinal stiffening rib
  b.add(bevelBox(0.0400, 0.0120, 0.2400, 0.0030), 'parkerized', { p: [0, 0.0700, -0.0600] });
  b.add(bevelBox(0.0140, 0.0060, 0.2300, 0.0016), 'parkerized', { p: [0, 0.0770, -0.0600] });

  // ---- water-cooled jacket ----------------------------------------------
  b.add(tubeWall(0.0270, 0.2600, 20, 0.0022), 'parkerized', { p: [0, 0.0480, -0.2900], r: [Math.PI / 2, 0, 0] });
  b.add(finStack(0.0270, 0.0330, 7, 0.0360, 0.0034, 14), 'parkerized', { p: [0, 0.0480, -0.2900], r: [Math.PI / 2, 0, 0] });
  // filler cap and condenser hose running back to a small can
  b.add(lathe([[0.0001, 0], [0.0110, 0], [0.0110, 0.0090], [0.0086, 0.0110]], 14), 'brass',
    { p: [0, 0.0760, -0.2000] });
  b.add(knurled(0.0092, 0.0060, 16, 0.0010), 'brass', { p: [0, 0.0850, -0.2000] });
  b.add(cable([[0.0000, 0.0870, -0.2000], [0.0180, 0.0900, -0.1400], [0.0250, 0.0600, -0.0700], [0.0230, 0.0300, -0.0200]], 0.0040),
    'rubber');
  b.add(lathe([[0.0001, 0], [0.0140, 0], [0.0140, 0.0400], [0.0120, 0.0430], [0.0001, 0.0430]], 16), 'brass',
    { p: [0.0230, 0.0100, -0.0100], r: [0.2, 0, 0.1] });
  b.add(machinedCyl(0.0290, 0.0130, 22, 0.0022), 'wornSteel', { p: [0, 0.0480, -0.4180], r: [Math.PI / 2, 0, 0] });
  // barrel poking out of the jacket + slotted flash hider
  b.add(lathe([[0.0060, 0], [0.0098, 0], [0.0098, 0.0300], [0.0084, 0.0320]], 16), 'blued',
    { p: [0, 0.0480, -0.4260], r: [-Math.PI / 2, 0, 0] });
  b.node('mod_bbl_std');
  b.add(lathe([[0.0070, 0], [0.0140, 0.0030], [0.0140, 0.0380], [0.0122, 0.0420], [0.0070, 0.0420]], 16),
    'castIron', { p: [0, 0.0480, -0.4560], r: [-Math.PI / 2, 0, 0] });
  for (let i = 0; i < 4; i++) {
    b.add(bevelBox(0.0300, 0.0034, 0.0230, 0.0007), 'castIron',
      { p: [0, 0.0480, -0.4720], r: [0, 0, i * Math.PI / 4] });
  }
  b.empty('muzzle_bbl_std', [0, 0.0480, -0.5000]);

  // ---- carry handle + rear sight ----------------------------------------
  b.add(bevelBox(0.0180, 0.0100, 0.0900, 0.0022), 'parkerized', { p: [0, 0.0960, -0.0850] });
  for (const z of [-0.0450, -0.1250]) {
    b.add(bevelBox(0.0180, 0.0260, 0.0140, 0.0022), 'parkerized', { p: [0, 0.0840, z] });
  }
  b.add(torusArc(0.0170, 0.0035, Math.PI, 6, 14), 'parkerized', { p: [0, 0.1010, -0.0850], r: [0, Math.PI / 2, 0] });
  ironSights(b, { rearZ: -0.0350, frontZ: -0.4340, y: GY + 0.0060, mat: 'parkerized' });
  // front sight tower on the jacket cap
  b.add(taperBox(0.0180, 0.0260, 0.0200, 0.72, 0.0020), 'parkerized', { p: [0, 0.0740, -0.4340] });

  // ---- drum magazine -----------------------------------------------------
  b.node('magazine', { pivot: [0, -0.0100, -0.0700] });
  b.add(taperBox(0.0330, 0.0420, 0.0520, 0.88, 0.0024), 'parkerized', { p: [0, -0.0100, -0.0700] });
  b.add(lathe([
    [0.0001, -0.0170], [0.0560, -0.0170], [0.0600, -0.0130], [0.0600, 0.0130], [0.0560, 0.0170], [0.0001, 0.0170],
  ], 24), 'parkerized', { p: [0, -0.0640, -0.0700], r: [0, 0, Math.PI / 2] });
  b.add(helix(0.0360, 2.6, 0.0050, 0.0026), 'wornSteel', { p: [0.0182, -0.0640, -0.0700], r: [0, 0, Math.PI / 2] });
  b.add(hexBolt(0.0072, 0.0080), 'wornSteel', { p: [0.0240, -0.0640, -0.0700], r: [0, 0, Math.PI / 2] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.4;
    b.add(rivet(0.0026), 'steel', {
      p: [-0.0186, -0.0640 + Math.sin(a) * 0.0450, -0.0700 + Math.cos(a) * 0.0450], r: [0, 0, Math.PI / 2],
    });
  }
  b.add(bevelBox(0.0340, 0.0060, 0.0560, 0.0012), 'blued', { p: [0, 0.0130, -0.0700] });

  b.node('mod_mag_ext', { parent: 'magazine' });
  b.add(lathe([[0.0001, -0.0090], [0.0600, -0.0090], [0.0620, -0.0060], [0.0620, 0.0060], [0.0600, 0.0090], [0.0001, 0.0090]], 22),
    'blued', { p: [-0.0270, -0.0640, -0.0700], r: [0, 0, Math.PI / 2] });

  // ---- furniture ---------------------------------------------------------
  b.use('root');
  b.add(bevelBox(0.0330, 0.1000, 0.0480, 0.0055), 'bakelite', { p: [0, -0.0450, 0.0250], r: [-0.32, 0, 0] });
  for (let i = 0; i < 6; i++) {
    b.add(bevelBox(0.0350, 0.0026, 0.0044, 0.0008), 'bakelite',
      { p: [0, -0.0180 - i * 0.0140, 0.0090 + i * 0.0048], r: [-0.32, 0, 0] });
  }
  // skeleton stock: two struts and a wooden cheek rest
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0080, 0.0130, 0.2000, 0.0022), 'parkerized', { p: [s * 0.0130, 0.0230, 0.1650], r: [0.05, 0, 0] });
  }
  b.add(bevelBox(0.0400, 0.0300, 0.0900, 0.0060), 'wood', { p: [0, 0.0500, 0.1450], r: [0.06, 0, 0] });
  b.add(bevelBox(0.0420, 0.0900, 0.0180, 0.0050), 'rubber', { p: [0, 0.0120, 0.2620] });
  b.add(bevelBox(0.0300, 0.0120, 0.0400, 0.0030), 'parkerized', { p: [0, 0.0560, 0.2450] });
  slingLoop(b, { p: [-0.0230, 0.0200, 0.1200], r: [0, 0, Math.PI / 2], size: 0.0080 });
  slingLoop(b, { p: [-0.0270, 0.0480, -0.3000], r: [0, 0, Math.PI / 2], size: 0.0080 });

  // wooden foregrip clamped under the jacket
  b.node('mod_grp_wood');
  b.add(bevelBox(0.0420, 0.0420, 0.1100, 0.0070), 'wood', { p: [0, 0.0130, -0.2500] });
  for (let i = 0; i < 6; i++) {
    b.add(bevelBox(0.0440, 0.0032, 0.0060, 0.0010), 'wood', { p: [0, -0.0060, -0.2100 - i * 0.0150] });
  }
  b.add(bevelBox(0.0300, 0.0140, 0.0180, 0.0026), 'wornSteel', { p: [0, 0.0300, -0.1980] });
  b.node('mod_grp_rubber');
  b.add(bevelBox(0.0400, 0.0400, 0.1000, 0.0080), 'rubber', { p: [0, 0.0130, -0.2500] });
  for (let i = 0; i < 8; i++) {
    b.add(torusArc(0.0210, 0.0026, Math.PI * 2, 5, 14), 'rubber',
      { p: [0, 0.0180, -0.2100 - i * 0.0120], r: [0, 0, 0] });
  }
  b.node('mod_grp_bipod');
  bipod(b, { node: 'mod_grp_bipod', z: -0.3400, y: 0.0180 });

  // ---- controls ----------------------------------------------------------
  b.use('root');
  triggerGroup(b, { z: -0.0100, y: -0.0060, guardR: 0.0240, mat: 'parkerized' });
  toggleSwitch(b, { p: [-0.0236, 0.0140, 0.0140], r: [0, 0, Math.PI / 2] });
  b.add(bevelBox(0.0060, 0.0300, 0.0140, 0.0012), 'wornSteel', { p: [-0.0236, 0.0140, 0.0140] });

  b.node('chargingHandle', { pivot: [0.0230, 0.0640, 0.0100] });
  b.add(bevelBox(0.0130, 0.0090, 0.0400, 0.0018), 'wornSteel', { p: [0.0270, 0.0640, 0.0100] });
  b.add(knurled(0.0070, 0.0120, 16, 0.0011), 'blued', { p: [0.0340, 0.0640, 0.0100], r: [0, 0, Math.PI / 2] });

  b.node('bolt', { pivot: [0, 0.0480, 0.0000] });
  b.add(machinedCyl(0.0120, 0.0700, 14, 0.0016), 'wornSteel', { p: [0, 0.0480, 0.0100], r: [Math.PI / 2, 0, 0] });

  // ---- mods --------------------------------------------------------------
  b.node('mod_bbl_long');
  b.add(lathe([[0.0060, 0], [0.0100, 0], [0.0100, 0.0900], [0.0086, 0.0940], [0.0060, 0.0940]], 16),
    'blued', { p: [0, 0.0480, -0.4560], r: [-Math.PI / 2, 0, 0] });
  b.add(lathe([[0.0070, 0], [0.0130, 0.0030], [0.0130, 0.0300], [0.0112, 0.0340], [0.0070, 0.0340]], 16),
    'castIron', { p: [0, 0.0480, -0.5500], r: [-Math.PI / 2, 0, 0] });
  b.empty('muzzle_bbl_long', [0, 0.0480, -0.5880]);
  b.node('mod_bbl_ported');
  b.add(bevelBox(0.0340, 0.0320, 0.0620, 0.0028), 'castIron', { p: [0, 0.0480, -0.4700] });
  for (let i = 0; i < 3; i++) {
    b.add(bevelBox(0.0352, 0.0038, 0.0080, 0.0010), 'castIron', { p: [0, 0.0630, -0.4520 - i * 0.0140] });
  }
  b.empty('muzzle_bbl_ported', [0, 0.0480, -0.5060]);
  b.node('mod_bbl_suppressor');
  suppressor(b, { node: 'mod_bbl_suppressor', z: -0.4300, y: 0.0480, r: 0.0230, length: 0.1700 });
  b.node('mod_sgt_reflex');
  reflexSight(b, { node: 'mod_sgt_reflex', y: 0.1020, z: -0.0700 });
  b.node('mod_sgt_scope');
  scopeAssembly(b, { node: 'mod_sgt_scope', y: 0.1300, zCentre: -0.0800, length: 0.2200, r: 0.0155, bellR: 0.0225 });

  b.use('root');
  b.empty('muzzle', [0, 0.0480, -0.5000]);
  b.empty('eject', [0.0230, 0.0400, -0.0300], [0, 0, 0.40]);
  b.empty('gripR', [0, -0.0230, 0.0180]);
  b.empty('gripL', [0, -0.0100, -0.2050]);
  b.empty('brassSpawn', [0.0240, 0.0410, -0.0300]);

  const rig = b.build();
  rig.meta = {
    ejectDir: [0.88, 0.42, 0.16], ejectSpin: 24,
    adsEyeZ: -0.150, boltTravel: 0.030,
    handedness: 'right', twoHanded: true,
  };
  return rig;
}

// ================================================================ MINIGUN

export function buildMinigun(mats) {
  const b = new PartBuilder(mats, { uvScale: 14 });

  // ---- housing -----------------------------------------------------------
  b.node('root');
  b.add(bevelBox(0.1300, 0.1400, 0.2600, 0.0090), 'castIron', { p: [0, 0.0250, -0.0600] });
  b.add(bevelBox(0.1340, 0.0300, 0.2000, 0.0050), 'parkerized', { p: [0, 0.0980, -0.0600] });
  for (const s of [-1, 1]) {
    b.add(rivetRow(7, 0.0330, 0.0034), 'wornSteel',
      { p: [s * 0.0660, 0.0800, -0.0600], r: [0, Math.PI / 2, s > 0 ? Math.PI / 2 : -Math.PI / 2] });
    b.add(rivetRow(7, 0.0330, 0.0034), 'wornSteel',
      { p: [s * 0.0660, -0.0350, -0.0600], r: [0, Math.PI / 2, s > 0 ? Math.PI / 2 : -Math.PI / 2] });
    b.add(bevelBox(0.0060, 0.0900, 0.0300, 0.0026), 'parkerized', { p: [s * 0.0650, 0.0250, 0.0500] });
  }
  dataPlate(b, { p: [-0.0668, 0.0250, -0.0300], r: [0, -Math.PI / 2, 0], w: 0.090, h: 0.0300 });
  // drive motor on top, finned, with a brush cover and a warning plate
  b.add(machinedCyl(0.0330, 0.1400, 20, 0.0040), 'parkerized', { p: [0, 0.1300, -0.0700], r: [Math.PI / 2, 0, 0] });
  b.add(finStack(0.0330, 0.0400, 7, 0.0180, 0.0035, 18), 'parkerized', { p: [0, 0.1300, -0.0700], r: [Math.PI / 2, 0, 0] });
  b.add(lathe([[0.0001, 0], [0.0230, 0], [0.0230, 0.0140], [0.0190, 0.0170], [0.0001, 0.0170]], 18), 'brass',
    { p: [0, 0.1300, 0.0080], r: [-Math.PI / 2, 0, 0] });
  b.add(cable([[0.0000, 0.1420, 0.0140], [0.0300, 0.1200, 0.0500], [0.0520, 0.0600, 0.0400], [0.0560, 0.0000, 0.0200]], 0.0055),
    'rubber');
  dialGauge(b, { p: [0.0300, 0.1180, 0.0120], r: [-1.1, 0.5, 0], radius: 0.0170, mat: 'brass' });

  // ---- rotating barrel cluster ------------------------------------------
  b.node('barrels', { pivot: [0, 0.0250, -0.2000] });
  // hub + front and rear clamps
  b.add(machinedCyl(0.0260, 0.3200, 12, 0.0035), 'parkerized', { p: [0, 0.0250, -0.2000], r: [Math.PI / 2, 0, 0] });
  for (const z of [-0.1000, -0.2300, -0.3400]) {
    b.add(lathe([
      [0.0001, -0.0090], [0.0620, -0.0090], [0.0650, -0.0060], [0.0650, 0.0060], [0.0620, 0.0090], [0.0001, 0.0090],
    ], 18), 'wornSteel', { p: [0, 0.0250, z], r: [Math.PI / 2, 0, 0] });
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const px = Math.cos(a) * 0.0470;
    const py = Math.sin(a) * 0.0470 + 0.0250;
    b.add(lathe([
      [0.0075, 0], [0.0135, 0], [0.0135, 0.2200], [0.0150, 0.2240], [0.0150, 0.2340], [0.0075, 0.2340],
    ], 10), 'blued', { p: [px, py, -0.1100], r: [-Math.PI / 2, 0, 0] });
    // cooling flutes down each barrel
    for (let k = 0; k < 3; k++) {
      b.add(lathe([[0.0136, -0.0040], [0.0166, -0.0032], [0.0166, 0.0032], [0.0136, 0.0040]], 10), 'blued',
        { p: [px, py, -0.1700 - k * 0.0700], r: [Math.PI / 2, 0, 0] });
    }
    b.add(lathe([[0.0080, 0], [0.0150, 0], [0.0150, 0.0110], [0.0134, 0.0130], [0.0080, 0.0130]], 14),
      'wornSteel', { p: [px, py, -0.3360], r: [-Math.PI / 2, 0, 0] });
    b.empty(`muzzleBarrel${i}`, [px, py, -0.3480]);
  }
  b.add(lathe([[0.0001, 0], [0.0300, 0], [0.0300, 0.0180], [0.0250, 0.0210], [0.0001, 0.0210]], 18),
    'wornSteel', { p: [0, 0.0250, -0.3600], r: [-Math.PI / 2, 0, 0] });

  // ---- ammo backpack + feed chute ---------------------------------------
  b.node('pack', { pivot: [-0.1000, -0.0200, 0.1400] });
  b.add(bevelBox(0.1100, 0.1900, 0.1400, 0.0120), 'paintOlive', { p: [-0.1000, -0.0200, 0.1400], r: [0, 0.22, 0.10] });
  b.add(bevelBox(0.1140, 0.0200, 0.1440, 0.0060), 'parkerized', { p: [-0.1000, 0.0790, 0.1400], r: [0, 0.22, 0.10] });
  for (const yy of [-0.0900, 0.0300]) {
    b.add(bevelBox(0.1160, 0.0140, 0.0200, 0.0040), 'webbing', { p: [-0.1000, yy, 0.0700], r: [0, 0.22, 0.10] });
  }
  b.add(hexBolt(0.0090, 0.0100), 'wornSteel', { p: [-0.0480, 0.0500, 0.0800], r: [Math.PI / 2, 0, 0] });
  dataPlate(b, { p: [-0.0430, -0.0400, 0.1400], r: [0, Math.PI / 2, 0], w: 0.070, h: 0.0260 });
  // flexible chute: armoured hose + the belt inside it
  b.add(cable([
    [-0.0450, 0.0400, 0.1100], [-0.0400, 0.0250, 0.0400], [-0.0250, 0.0080, -0.0200], [-0.0100, 0.0050, -0.0500],
  ], 0.0180, 14, 7), 'parkerized');
  b.node('belt', { pivot: [-0.0300, 0.0150, 0.0200] });
  ammoBelt(b, { count: 8, spacing: 0.0165, p: [-0.0320, 0.0170, 0.0300], r: [0, 0, 0.25], droop: 0.0060 });

  // ---- spade grips + trigger --------------------------------------------
  b.use('root');
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0260, 0.0300, 0.0300, 0.0040), 'parkerized', { p: [s * 0.0680, 0.0100, 0.0900] });
    b.add(lathe([[0.0140, 0], [0.0170, 0.0080], [0.0170, 0.0620], [0.0150, 0.0700], [0.0120, 0.0720]], 14),
      'blackPlastic', { p: [s * 0.0800, -0.0100, 0.1050], r: [Math.PI / 2 - 0.5, 0, -s * 0.32] });
    for (let i = 0; i < 3; i++) {
      b.add(torusArc(0.0176, 0.0028, Math.PI * 2, 4, 11), 'blackPlastic',
        { p: [s * (0.0810 + i * 0.0030), -0.0180, 0.1200 + i * 0.0200], r: [Math.PI / 2 - 0.5, 0, -s * 0.32] });
    }
  }
  b.add(bevelBox(0.1700, 0.0180, 0.0260, 0.0035), 'parkerized', { p: [0, 0.0180, 0.1000] });
  b.node('trigger', { pivot: [0, 0.0000, 0.1150] });
  b.add(bevelBox(0.0340, 0.0130, 0.0180, 0.0022), 'wornSteel', { p: [0, -0.0020, 0.1140], r: [0.2, 0, 0] });
  b.use('root');

  // ---- mods --------------------------------------------------------------
  b.node('mod_bbl_std');
  b.empty('muzzle_bbl_std', [0, 0.0250, -0.3620]);
  b.node('mod_bbl_long', { parent: 'barrels' });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    b.add(lathe([[0.0080, 0], [0.0130, 0], [0.0130, 0.0900], [0.0148, 0.0940], [0.0080, 0.0940]], 12), 'blued',
      { p: [Math.cos(a) * 0.0470, Math.sin(a) * 0.0470 + 0.0250, -0.3480], r: [-Math.PI / 2, 0, 0] });
  }
  b.empty('muzzle_bbl_long', [0, 0.0250, -0.4560]);
  b.node('mod_bbl_shredder', { parent: 'barrels' });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3;
    b.add(lathe([[0.0070, 0], [0.0110, 0], [0.0110, 0.2100], [0.0126, 0.2160], [0.0070, 0.2160]], 12), 'castIron',
      { p: [Math.cos(a) * 0.0560, Math.sin(a) * 0.0560 + 0.0250, -0.1100], r: [-Math.PI / 2, 0, 0] });
  }
  b.empty('muzzle_bbl_shredder', [0, 0.0250, -0.3400]);
  b.node('mod_mag_fusion', { parent: 'pack' });
  b.add(lathe([
    [0.0001, 0], [0.0260, 0], [0.0260, 0.0700], [0.0210, 0.0760], [0.0210, 0.0880], [0.0001, 0.0880],
  ], 18), 'brass', { p: [-0.0420, 0.0500, 0.1400], r: [0, 0, -Math.PI / 2] });
  b.add(finStack(0.0262, 0.0320, 4, 0.0140, 0.0030, 16), 'copper', { p: [-0.0620, 0.0500, 0.1400], r: [0, 0, Math.PI / 2] });
  b.add(sphere(0.0170, 12, 8), 'glowAmber', { p: [-0.0300, 0.0500, 0.1400] });

  b.use('root');
  b.empty('muzzle', [0, 0.0250, -0.3620]);
  b.empty('eject', [0.0700, -0.0300, -0.0400], [0, 0, -0.4]);
  b.empty('gripR', [0.0800, -0.0250, 0.1200]);
  b.empty('gripL', [-0.0800, -0.0250, 0.1200]);
  b.empty('brassSpawn', [0.0700, -0.0330, -0.0400]);
  b.empty('sight', [0, 0.1520, -0.0700]);

  const rig = b.build();
  rig.meta = {
    ejectDir: [0.7, -0.55, 0.2], ejectSpin: 30,
    adsEyeZ: -0.240, spinAxis: 'z', barrelCount: 5,
    handedness: 'right', twoHanded: true, heavy: true,
  };
  return rig;
}

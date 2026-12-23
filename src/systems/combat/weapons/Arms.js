import * as THREE from 'three';
import { handGeometry, sleeveGeometry, handMaterial } from './HandSculpt.js';
import { PartBuilder, bevelBox, taperBox, machinedCyl, lathe, tubeWall, knurled,
  hexBolt, rivet, rivetRow, screw, torusArc, helix, cable, sphere, dome, cone } from '../GeoKit.js';

/**
 * Arms and hands.
 *
 * A viewmodel without hands reads as a bug, so the arms are a first-class rig:
 * two-bone IK from a fixed shoulder to a wrist that is *parented to the weapon*.
 * That single decision buys everything — the hands follow recoil, follow the
 * reload, and when a clip drags the support hand down to the magazine well the
 * whole arm follows without a line of extra animation.
 *
 * Two body variants: `glove` (vault sleeve + worn leather work glove) and
 * `power` (T-49 gauntlet — plated, riveted, hydraulic, and noticeably fatter,
 * which is the read the player needs when they climb into the frame).
 */

const UP = new THREE.Vector3(0, 1, 0);
const clampNum = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// -------------------------------------------------------------- primitives

/**
 * A finger bone: rounded, tapered, with a knuckle swell at the base.
 *
 * Twenty-eight of these are on screen whenever both hands are up, so the
 * profile is the minimum that still reads as round at 30 cm — five rings, seven
 * segments. Going finer costs ~1.5k triangles and buys nothing visible.
 */
function digit(len, r0, r1, seg = 7) {
  return lathe([
    [0.0001, 0], [r0 * 0.86, 0], [r0 * 1.04, len * 0.20],
    [r1 * 1.02, len * 0.74], [r1 * 0.62, len], [0.0001, len],
  ], seg);
}

/**
 * Build one hand posed around a grip.
 *
 * Local origin = the centre of the thing being held. `pose` picks the wrap:
 *  - `pistol`  fingers wrap a vertical grip, thumb over the top
 *  - `support` fingers wrap a horizontal forend from underneath
 */
export function buildHand(mats, { side = 1, pose = 'pistol', variant = 'glove', triggerFinger = true } = {}) {
  const S = side;                                   // +1 right, -1 left
  const power = variant === 'power';
  if (!power) {
    const { geometry, wrist } = handGeometry(S, pose === 'support' ? 'support' : 'pistol', triggerFinger);
    const root = new THREE.Group(), mesh = new THREE.Mesh(geometry, handMaterial(mats));
    mesh.frustumCulled = false;
    root.add(mesh);
    const w = new THREE.Object3D();
    w.position.fromArray(wrist);
    root.add(w);
    return { root, nodes: { root }, anchors: { wrist: w }, wrist: w };
  }
  const SK = power ? 1.34 : 1.0;                    // gauntlet bulk
  const skin = power ? 'armorSteel' : 'glove';
  const trim = power ? 'armorTrim' : 'leather';
  const b = new PartBuilder(mats, { uvScale: power ? 12 : 22 });

  const P = (x, y, z) => [x * S, y, z];
  const RY = (rx, ry, rz) => [rx, ry * S, rz * S];

  b.node('root');

  if (pose === 'pistol') {
    // --- palm: the meat sits on the rear-right of the grip -----------------
    b.add(bevelBox(0.0220 * SK, 0.0800, 0.0400 * SK, 0.0060), skin, { p: P(0.0240 * SK, -0.0040, 0.0130) });
    b.add(bevelBox(0.0180 * SK, 0.0300, 0.0300 * SK, 0.0050), skin, { p: P(0.0210 * SK, 0.0310, 0.0110) });
    // heel of the hand
    b.add(dome(0.0165 * SK, 12, 7), skin, { p: P(0.0250 * SK, -0.0400, 0.0170), r: [0, 0, -S * 1.5] });

    // --- four fingers wrapping the front ----------------------------------
    const rows = [
      { y: 0.0250, len: [0.0330, 0.0250, 0.0190], r: 0.0078 },
      { y: 0.0035, len: [0.0355, 0.0270, 0.0200], r: 0.0080 },
      { y: -0.0180, len: [0.0330, 0.0250, 0.0185], r: 0.0075 },
      { y: -0.0380, len: [0.0275, 0.0205, 0.0160], r: 0.0066 },
    ];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const r = row.r * SK;
      if (i === 0 && triggerFinger) {
        /*
         * The index finger goes on the trigger, not around the grip. Nothing
         * else in the hand does as much for believability: a fist wrapped
         * uniformly around a pistol grip reads as a mitten, and the trigger
         * guard sits there conspicuously empty.
         */
        b.add(digit(0.0345, r, r * 0.92), skin,
          { p: P(0.0195 * SK, row.y + 0.0015, 0.0040), r: RY(-Math.PI / 2 - 0.34, 0, 0.30) });
        b.add(digit(0.0250, r * 0.92, r * 0.84), skin,
          { p: P(0.0130 * SK, row.y - 0.0075, -0.0290), r: RY(-Math.PI / 2 + 0.62, 0, 0.34) });
        b.add(digit(0.0175, r * 0.84, r * 0.70), skin,
          { p: P(0.0032 * SK, row.y - 0.0135, -0.0405), r: RY(-Math.PI / 2 + 1.55, 0, 0.34) });
        b.add(bevelBox(0.0130 * SK, 0.0125, 0.0075 * SK, 0.0022), trim,
          { p: P(0.0228 * SK, row.y + 0.0015, 0.0045) });
        continue;
      }
      // proximal: from the knuckle forward around the grip
      b.add(digit(row.len[0], r, r * 0.92), skin,
        { p: P(0.0190 * SK, row.y, 0.0050), r: RY(-Math.PI / 2 + 0.10, 0, 0.28) });
      // middle: curls inward across the front face
      b.add(digit(row.len[1], r * 0.92, r * 0.84), skin,
        { p: P(0.0158 * SK, row.y - 0.0020, -0.0270), r: RY(-Math.PI / 2 + 1.25, 0, 0.30) });
      // distal: tucks back toward the palm
      b.add(digit(row.len[2], r * 0.84, r * 0.70), skin,
        { p: P(0.0060 * SK, row.y - 0.0035, -0.0345), r: RY(-Math.PI / 2 + 2.45, 0, 0.30) });
      // knuckle plate / stitched pad
      b.add(bevelBox(0.0130 * SK, 0.0125, 0.0075 * SK, 0.0022), trim,
        { p: P(0.0225 * SK, row.y, 0.0055) });
    }

    // --- thumb over the top -----------------------------------------------
    b.add(digit(0.0330, 0.0095 * SK, 0.0088 * SK), skin,
      { p: P(0.0180 * SK, 0.0300, 0.0180), r: RY(-1.05, -0.55, 0.30) });
    b.add(digit(0.0270, 0.0088 * SK, 0.0068 * SK), skin,
      { p: P(0.0055 * SK, 0.0430, -0.0075), r: RY(-1.75, -0.60, 0.20) });
    b.add(bevelBox(0.0135 * SK, 0.0130, 0.0080 * SK, 0.0024), trim,
      { p: P(0.0210 * SK, 0.0345, 0.0160), r: RY(-0.6, -0.4, 0) });

  } else {
    // --- support hand under a horizontal forend ---------------------------
    b.add(bevelBox(0.0230 * SK, 0.0330 * SK, 0.0800, 0.0060), skin, { p: P(0.0060, -0.0270 * SK, 0.0060) });
    b.add(dome(0.0170 * SK, 12, 7), skin, { p: P(-0.0080, -0.0300 * SK, 0.0330), r: [Math.PI, 0, 0] });

    const rows = [
      { z: -0.0230, len: [0.0335, 0.0255, 0.0190], r: 0.0078 },
      { z: -0.0040, len: [0.0360, 0.0275, 0.0200], r: 0.0080 },
      { z: 0.0155, len: [0.0335, 0.0250, 0.0185], r: 0.0075 },
      { z: 0.0335, len: [0.0280, 0.0210, 0.0160], r: 0.0066 },
    ];
    for (const row of rows) {
      const r = row.r * SK;
      b.add(digit(row.len[0], r, r * 0.92), skin,
        { p: P(0.0170 * SK, -0.0290 * SK, row.z), r: RY(0, 0, -0.35) });
      b.add(digit(row.len[1], r * 0.92, r * 0.84), skin,
        { p: P(0.0280 * SK, -0.0025 * SK, row.z), r: RY(0, 0, -1.45) });
      b.add(digit(row.len[2], r * 0.84, r * 0.70), skin,
        { p: P(0.0175 * SK, 0.0195 * SK, row.z), r: RY(0, 0, -2.45) });
      b.add(bevelBox(0.0080 * SK, 0.0125, 0.0130, 0.0022), trim,
        { p: P(0.0195 * SK, -0.0300 * SK, row.z) });
    }
    // thumb along the far side
    b.add(digit(0.0340, 0.0096 * SK, 0.0086 * SK), skin,
      { p: P(-0.0140 * SK, -0.0280 * SK, 0.0080), r: RY(0.65, 0, 0.55) });
    b.add(digit(0.0250, 0.0086 * SK, 0.0066 * SK), skin,
      { p: P(-0.0230 * SK, -0.0060 * SK, -0.0180), r: RY(0.65, 0, 1.35) });
  }

  // -------------------------------------------------------------- cuff ----
  const wristLocal = pose === 'pistol'
    ? [0.0290 * S * SK, -0.0510, 0.0300]
    : [-0.0060 * S, -0.0520 * SK, 0.0430];

  if (power) {
    // gauntlet cuff: a plated collar with two hydraulic rams and rivet rows
    b.add(lathe([
      [0.0001, 0], [0.0330, 0], [0.0355, 0.0060], [0.0355, 0.0280], [0.0320, 0.0330], [0.0001, 0.0330],
    ], 16), 'armorSteel', { p: wristLocal, r: pose === 'pistol' ? [S * 0.9, 0, S * 0.6] : [1.35, 0, 0] });
    b.add(torusArc(0.0345, 0.0040, Math.PI * 2, 6, 18), 'armorTrim',
      { p: wristLocal, r: pose === 'pistol' ? [S * 0.9 + Math.PI / 2, 0, S * 0.6] : [1.35 + Math.PI / 2, 0, 0] });
  } else {
    // glove cuff: a rolled leather gauntlet with a buckled strap
    b.add(lathe([
      [0.0001, 0], [0.0230, 0], [0.0255, 0.0060], [0.0250, 0.0230], [0.0210, 0.0270], [0.0001, 0.0270],
    ], 12), 'glove', { p: wristLocal, r: pose === 'pistol' ? [S * 0.9, 0, S * 0.6] : [1.35, 0, 0] });
    b.add(torusArc(0.0248, 0.0032, Math.PI * 2, 4, 12), 'leather',
      { p: wristLocal, r: pose === 'pistol' ? [S * 0.9 + Math.PI / 2, 0, S * 0.6] : [1.35 + Math.PI / 2, 0, 0] });
    b.add(bevelBox(0.0110, 0.0080, 0.0035, 0.0008), 'brass',
      { p: [wristLocal[0] + 0.024 * S, wristLocal[1], wristLocal[2]] });
  }

  b.empty('wrist', wristLocal);

  const rig = b.build();
  rig.wrist = rig.anchors.wrist;
  return rig;
}

/**
 * Upper arm + forearm for one side. Segments are authored along +Y from their
 * own origin so the IK can just aim a quaternion at the next joint.
 */
export function buildArmSegments(mats, { side = 1, variant = 'glove' } = {}) {
  const power = variant === 'power';
  const L1 = power ? 0.320 : 0.310;                 // shoulder → elbow
  const L2 = power ? 0.298 : 0.285;                 // elbow → wrist
  if (!power) {
    const mk = (part, L) => {
      const g = new THREE.Group(), m = new THREE.Mesh(sleeveGeometry(part, side, L), handMaterial(mats));
      m.frustumCulled = false; g.add(m); return g;
    };
    return { nodes: { upper: mk('upper', L1), fore: mk('fore', L2) }, L1, L2 };
  }
  const b = new PartBuilder(mats, { uvScale: power ? 10 : 16 });

  // ---- upper arm ---------------------------------------------------------
  b.node('upper');
  if (power) {
    b.add(lathe([
      [0.0001, 0], [0.0640, 0.0060], [0.0680, 0.0400], [0.0620, 0.1400], [0.0560, L1 - 0.0300],
      [0.0580, L1 - 0.0060], [0.0001, L1],
    ], 14), 'armorSteel', { p: [0, 0, 0] });
    // pauldron
    b.add(lathe([
      [0.0001, 0], [0.0500, 0.0100], [0.0820, 0.0480], [0.0900, 0.0900], [0.0840, 0.1150], [0.0001, 0.1180],
    ], 16), 'armorSteel', { p: [0, -0.0200, 0], s: [1, -1, 1] });
    b.add(torusArc(0.0860, 0.0060, Math.PI * 2, 6, 20), 'armorTrim', { p: [0, 0.0640, 0], r: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      b.add(hexBolt(0.0044, 0.0050), 'wornSteel',
        { p: [Math.cos(a) * 0.0800, 0.0400, Math.sin(a) * 0.0800], r: [0, 0, 0] });
    }
    // hydraulic ram down the outside
    b.add(machinedCyl(0.0110, L1 * 0.62, 10, 0.0018), 'chrome',
      { p: [side * 0.0620, L1 * 0.40, -0.0180] });
    b.add(lathe([[0.0001, 0], [0.0165, 0], [0.0165, 0.0600], [0.0130, 0.0640], [0.0001, 0.0640]], 12), 'armorTrim',
      { p: [side * 0.0620, L1 * 0.12, -0.0180] });
    b.add(cable([[side * 0.0480, 0.0500, 0.0300], [side * 0.0640, 0.1400, 0.0360], [side * 0.0560, L1 - 0.0200, 0.0300]], 0.0060),
      'rubber');
  } else {
    // vault-suit sleeve: ribbed, with a yellow stripe down the outside
    b.add(lathe([
      [0.0001, 0], [0.0510, 0.0050], [0.0545, 0.0350], [0.0500, 0.1300], [0.0430, L1 - 0.0280],
      [0.0450, L1 - 0.0050], [0.0001, L1],
    ], 14), 'sleeveVault', { p: [0, 0, 0] });
    for (let i = 0; i < 3; i++) {
      const t = 0.20 + i * 0.24;
      b.add(torusArc(0.0500 - t * 0.0090, 0.0034, Math.PI * 2, 4, 12), 'sleeveVault',
        { p: [0, t * L1, 0], r: [Math.PI / 2, 0, 0] });
    }
    b.add(bevelBox(0.0130, L1 * 0.78, 0.0050, 0.0012), 'sleeveTrim',
      { p: [side * 0.0480, L1 * 0.48, 0], r: [0, 0, side * 0.03] });
    // strapped shoulder pad — everyone out here bolts something onto a jumpsuit
    b.add(lathe([[0.0001, 0], [0.0400, 0.0090], [0.0620, 0.0420], [0.0640, 0.0720], [0.0001, 0.0760]], 14),
      'leather', { p: [0, -0.0140, 0], s: [1, -1, 1] });
    b.add(torusArc(0.0570, 0.0045, Math.PI * 2, 5, 18), 'leather', { p: [0, 0.0400, 0], r: [Math.PI / 2, 0, 0] });
    b.add(bevelBox(0.0180, 0.0090, 0.0060, 0.0014), 'brass', { p: [side * 0.0560, 0.0400, 0.0100] });
  }

  // ---- forearm -----------------------------------------------------------
  b.node('fore');
  if (power) {
    b.add(lathe([
      [0.0001, 0], [0.0560, 0.0060], [0.0600, 0.0400], [0.0540, L2 - 0.0500], [0.0520, L2 - 0.0100], [0.0001, L2],
    ], 14), 'armorSteel', { p: [0, 0, 0] });
    b.add(torusArc(0.0600, 0.0070, Math.PI * 2, 6, 18), 'armorTrim', { p: [0, 0.0400, 0], r: [Math.PI / 2, 0, 0] });
    b.add(torusArc(0.0560, 0.0060, Math.PI * 2, 6, 18), 'armorTrim', { p: [0, L2 - 0.0400, 0], r: [Math.PI / 2, 0, 0] });
    b.add(rivetRow(5, 0.0400, 0.0032), 'wornSteel', { p: [side * 0.0570, L2 * 0.5, 0], r: [0, 0, Math.PI / 2] });
    b.add(machinedCyl(0.0095, L2 * 0.55, 10, 0.0016), 'chrome', { p: [side * 0.0560, L2 * 0.46, -0.0200] });
    // a small chest-lamp style utility light on the left gauntlet
    if (side < 0) {
      b.add(machinedCyl(0.0140, 0.0180, 12, 0.0022), 'armorTrim', { p: [-0.0560, L2 * 0.72, 0.0240], r: [1.2, 0, 0] });
      b.add(lathe([[0.0001, 0], [0.0110, 0], [0.0112, 0.0026]], 12), 'glowAmber', { p: [-0.0560, L2 * 0.74, 0.0330], r: [1.2, 0, 0] });
    }
  } else {
    // Taper hard toward the wrist: the visible end of the forearm is the end
    // nearest the lens, so its radius is what the player actually judges.
    b.add(lathe([
      [0.0001, 0], [0.0400, 0.0050], [0.0425, 0.0300], [0.0360, L2 - 0.0600], [0.0305, L2 - 0.0100], [0.0001, L2],
    ], 14), 'sleeveVault', { p: [0, 0, 0] });
    b.add(bevelBox(0.0110, L2 * 0.72, 0.0045, 0.0011), 'sleeveTrim', { p: [side * 0.0365, L2 * 0.46, 0] });
    // leather bracer, three straps and a brass buckle
    b.add(lathe([[0.0400, 0], [0.0420, 0.0100], [0.0390, 0.0900], [0.0355, 0.1000]], 12), 'leather',
      { p: [0, L2 * 0.30, 0] });
    for (let i = 0; i < 2; i++) {
      b.add(torusArc(0.0408 - i * 0.0030, 0.0038, Math.PI * 2, 4, 12), 'leather',
        { p: [0, L2 * 0.34 + i * 0.0430, 0], r: [Math.PI / 2, 0, 0] });
      b.add(bevelBox(0.0130, 0.0075, 0.0050, 0.0011), 'brass',
        { p: [side * 0.0405, L2 * 0.34 + i * 0.0430, 0.0060] });
    }
  }

  const rig = b.build();
  rig.L1 = L1;
  rig.L2 = L2;
  return rig;
}

// ============================================================== the rig

/**
 * Two-bone IK arm rig living in viewmodel-rig space.
 *
 * `setHandParent(side, object)` reparents the posed hand under any node of the
 * weapon — grip, forend, magazine, charging handle — and the arm follows. That
 * is the whole trick behind the reload reading as hand-animated.
 */
export class ArmRig {
  constructor(mats, variant = 'glove') {
    this.mats = mats;
    this.variant = variant;
    this.group = new THREE.Group();
    this.group.name = 'arms';

    this.sides = {};
    for (const key of ['left', 'right']) {
      const side = key === 'right' ? 1 : -1;
      const seg = buildArmSegments(mats, { side, variant });
      const upperPivot = new THREE.Group();
      const forePivot = new THREE.Group();
      upperPivot.add(seg.nodes.upper);
      forePivot.add(seg.nodes.fore);
      this.group.add(upperPivot, forePivot);

      const hands = {
        // Only the trigger hand gets a trigger finger; the support hand keeps
        // a full wrap, and a clip that rebinds the trigger hand to a magazine
        // borrows the support pose so it grips rather than points.
        pistol: buildHand(mats, { side, pose: 'pistol', variant, triggerFinger: side > 0 }),
        support: buildHand(mats, { side, pose: 'support', variant }),
        fist: buildHand(mats, { side, pose: 'pistol', variant, triggerFinger: false }),
      };
      for (const h of Object.values(hands)) h.root.visible = false;

      this.sides[key] = {
        side, seg, upperPivot, forePivot, hands,
        activeHand: null, handParent: null,
        L1: seg.L1, L2: seg.L2,
        // Shoulders sit low, narrow and well behind the eye. Pulling them back
        // is what keeps the upper arm out of shot: at 9 cm in front of the lens
        // a 9 cm forearm fills a third of the screen, and the reviewer sees a
        // sausage, not an arm.
        shoulder: new THREE.Vector3(side * 0.160, -0.300, 0.160),
        // Pole drives the elbow almost straight down rather than out to the
        // side, so the joint lands below the frame and only the last third of
        // the forearm — the part inside the glove cuff — is ever on screen.
        pole: new THREE.Vector3(side * 0.30, -0.94, 0.16).normalize(),
        visible: false,
      };
    }

    this._d = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._pole = new THREE.Vector3();
    this._elbow = new THREE.Vector3();
    this._target = new THREE.Vector3();
    this._q = new THREE.Quaternion();
  }

  /** Attach `pose` hand of `sideKey` under `parent` (a node of the weapon). */
  setHandParent(sideKey, parent, pose = 'pistol', local = null) {
    const s = this.sides[sideKey];
    if (!s) return;
    const hand = s.hands[pose] ?? s.hands.pistol;
    if (s.activeHand && s.activeHand !== hand) {
      s.activeHand.root.visible = false;
      s.activeHand.root.removeFromParent();
    }
    if (!parent) {
      hand.root.visible = false;
      hand.root.removeFromParent();
      s.activeHand = null;
      s.handParent = null;
      s.visible = false;
      s.upperPivot.visible = false;
      s.forePivot.visible = false;
      return;
    }
    if (hand.root.parent !== parent) parent.add(hand.root);
    hand.root.visible = true;
    if (local) {
      hand.root.position.fromArray(local.p ?? [0, 0, 0]);
      hand.root.rotation.set(...(local.r ?? [0, 0, 0]));
    } else {
      hand.root.position.set(0, 0, 0);
      hand.root.rotation.set(0, 0, 0);
    }
    s.activeHand = hand;
    s.handParent = parent;
    s.visible = true;
    s.upperPivot.visible = true;
    s.forePivot.visible = true;
  }

  hideSide(sideKey) {
    this.setHandParent(sideKey, null);
  }

  /** Call after the weapon's world matrices are current. */
  solve() {
    for (const key of ['left', 'right']) {
      const s = this.sides[key];
      if (!s.visible || !s.activeHand) continue;
      s.activeHand.wrist.getWorldPosition(this._target);
      this.group.worldToLocal(this._target);
      this._solveArm(s, this._target);
    }
  }

  _solveArm(s, target) {
    const { shoulder } = s;
    this._d.copy(target).sub(shoulder);
    let dist = this._d.length();
    if (dist < 1e-4) return;

    /*
     * Stretch IK. A support hand on a rifle forend sits ~0.70 m from the
     * opposite shoulder — further than a real arm, because a viewmodel weapon
     * is held further out and more across the body than a real one. Rather
     * than let the forearm detach from the hand (which reads as a bug), both
     * bones scale up together. The stretched part is the upper arm, which is
     * off the bottom of the frame; what the player sees is a forearm that
     * still ends inside the glove.
     */
    const base = (s.L1 + s.L2) * 0.995;
    // A viewmodel holds a rifle further from the eye than a person does, so a
    // support hand on the forend can sit 0.9 m from the far shoulder. The cap
    // is generous because the stretched half of the arm is below the frame.
    const stretch = clampNum(dist / base, 1, 1.85);
    const L1 = s.L1 * stretch;
    const L2 = s.L2 * stretch;
    const maxReach = (L1 + L2) * 0.995;
    if (dist > maxReach) dist = maxReach;
    s.upperPivot.scale.setScalar(stretch);
    s.forePivot.scale.setScalar(stretch);
    this._dir.copy(this._d).normalize();

    // law of cosines for the elbow, pole vector for the plane
    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
    const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    this._pole.copy(s.pole);
    this._pole.addScaledVector(this._dir, -this._pole.dot(this._dir));
    if (this._pole.lengthSq() < 1e-6) this._pole.set(0, -1, 0);
    this._pole.normalize();

    this._elbow.copy(shoulder).addScaledVector(this._dir, a).addScaledVector(this._pole, h);

    // upper: shoulder -> elbow
    s.upperPivot.position.copy(shoulder);
    this._d.copy(this._elbow).sub(shoulder).normalize();
    this._q.setFromUnitVectors(UP, this._d);
    s.upperPivot.quaternion.copy(this._q);

    // fore: elbow -> wrist
    s.forePivot.position.copy(this._elbow);
    this._d.copy(target).sub(this._elbow).normalize();
    this._q.setFromUnitVectors(UP, this._d);
    s.forePivot.quaternion.copy(this._q);

    s.upperPivot.updateMatrix();
    s.forePivot.updateMatrix();
  }

  dispose() {
    this.group.traverse((o) => o.geometry?.dispose());
  }
}

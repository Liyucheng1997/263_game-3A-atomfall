import * as THREE from 'three';
import {
  bevelBox, taperBox, machinedCyl, lathe, tubeWall, knurled, finStack,
  hexBolt, rivet, rivetRow, screw, torusArc, helix, cable, sphere, dome, cone, plane,
} from '../GeoKit.js';

/**
 * Sub-assemblies every gun in the armoury shares.
 *
 * The single most important thing in here is `ironSights`: it registers a
 * `sight` anchor at the rear notch, on the model's centreline, at the same
 * height as the front post. Because every weapon is authored with its sight
 * line running dead along −Z, aiming down sights is not a hand-tuned pose — the
 * viewmodel just solves `pos = (−Sx, −Sy, eyeZ − Sz)` with zero rotation and the
 * notch, the post and the crosshair line up exactly.
 */

const R = Math.PI / 180;

// --------------------------------------------------------------- iron sights

export function ironSights(b, {
  rearZ, frontZ, y, mat = 'blued', beadMat = 'brass',
  notchW = 0.0055, bladeW = 0.0038, bladeH = 0.0075, postW = 0.0026, ears = true,
  anchorName = 'sight',
} = {}) {
  // Rear: two blades with a square notch between them, dovetail base.
  b.add(bevelBox(0.024, 0.0035, 0.010, 0.0009), mat, { p: [0, y - bladeH * 0.5 - 0.0012, rearZ] });
  const half = notchW * 0.5 + bladeW * 0.5;
  for (const s of [-1, 1]) {
    b.add(bevelBox(bladeW, bladeH, 0.0075, 0.0008), mat, { p: [s * half, y - 0.0005, rearZ] });
  }
  // A hair of white paint on the rear blades reads instantly at ADS distance.
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0016, 0.0016, 0.0012, 0.0003), 'paintCream',
      { p: [s * half, y + bladeH * 0.28, rearZ - 0.0038] });
  }

  // Front: post on a ramp, brass bead, optional protective ears.
  b.add(bevelBox(0.011, 0.0032, 0.016, 0.0009), mat, { p: [0, y - 0.0058, frontZ] });
  b.add(bevelBox(postW, 0.0085, 0.0028, 0.0006), mat, { p: [0, y - 0.0008, frontZ] });
  b.add(sphere(0.0018, 8, 6), beadMat, { p: [0, y + 0.0032, frontZ - 0.0011] });
  if (ears) {
    for (const s of [-1, 1]) {
      b.add(bevelBox(0.0022, 0.0115, 0.0035, 0.0006), mat, { p: [s * 0.0072, y - 0.0012, frontZ] });
    }
    b.add(bevelBox(0.0166, 0.0022, 0.0035, 0.0006), mat, { p: [0, y + 0.0044, frontZ] });
  }

  b.empty(anchorName, [0, y + 0.0022, rearZ]);
  return { y: y + 0.0022, rearZ };
}

/**
 * Peep sight and hooded post, for rifles whose receiver would otherwise fill
 * the view: both ends stand on towers so the sight line clears the top cover.
 * The ring, the hood and the post tip are concentric on the optical axis.
 */
export function apertureSights(b, {
  rearZ, frontZ, y, rearBase, frontBase, mat = 'blued', rearNode = null, anchorName = 'sight',
} = {}) {
  if (rearNode) b.node(rearNode);
  const rearTop = y - 0.0085;
  b.add(taperBox(0.0200, rearTop - rearBase, 0.0150, 0.62, 0.0014), mat, { p: [0, (rearTop + rearBase) * 0.5, rearZ] });
  b.add(torusArc(0.0082, 0.0016, Math.PI * 2, 8, 32), mat, { p: [0, y, rearZ] });
  for (const s of [-1, 1]) {
    b.add(knurled(0.0042, 0.0040, 16, 0.0006), 'wornSteel', { p: [s * 0.0105, rearBase + 0.0120, rearZ], r: [0, 0, Math.PI / 2] });
  }
  if (rearNode) b.use('root');

  const frontTop = y - 0.0105;
  b.add(taperBox(0.0170, frontTop - frontBase, 0.0220, 0.55, 0.0016), mat, { p: [0, (frontTop + frontBase) * 0.5, frontZ] });
  b.add(torusArc(0.0108, 0.0013, Math.PI * 2, 8, 32), mat, { p: [0, y, frontZ] });
  b.add(bevelBox(0.0024, 0.0110, 0.0024, 0.0005), mat, { p: [0, y - 0.0055, frontZ] });
  b.add(sphere(0.0013, 8, 6), 'brass', { p: [0, y - 0.0010, frontZ + 0.0012] });

  b.empty(anchorName, [0, y, rearZ]);
  return { y, rearZ };
}

// --------------------------------------------------------------- trigger set

export function triggerGroup(b, {
  z = 0, y = -0.004, guardR = 0.020, guardTube = 0.0032, mat = 'blued',
  triggerNode = 'trigger', pivotY = -0.006,
} = {}) {
  // Guard bow: a torus arc rolled into the XY plane, opening upward.
  b.add(torusArc(guardR, guardTube, Math.PI * 1.12, 7, 22), mat,
    { p: [0, y - guardR * 0.55, z], r: [0, Math.PI / 2, Math.PI * 0.94] });
  // Guard shoulders tying it into the frame
  b.add(bevelBox(guardTube * 2.1, 0.010, 0.012, 0.001), mat, { p: [0, y + 0.004, z + guardR * 0.86] });
  b.add(bevelBox(guardTube * 2.1, 0.008, 0.010, 0.001), mat, { p: [0, y + 0.004, z - guardR * 0.86] });

  b.node(triggerNode, { pivot: [0, y + pivotY + 0.010, z + 0.004] });
  b.add(bevelBox(0.0042, 0.019, 0.0055, 0.0011), 'wornSteel', { p: [0, y + pivotY, z], r: [0.16, 0, 0] });
  b.add(bevelBox(0.0052, 0.0035, 0.0038, 0.0009), 'wornSteel', { p: [0, y + pivotY - 0.0085, z + 0.0012] });
  b.use('root');
  return { guardR };
}

// -------------------------------------------------------------------- optics

/**
 * Long scope: objective bell, main tube, two knurled turrets, saddle rings with
 * hex screws, an eyepiece with a real (dark, reflective) ocular disc.
 */
export function scopeAssembly(b, {
  node = 'root', y = 0.055, zCentre = -0.13, length = 0.235, r = 0.0155, bellR = 0.0225,
  mat = 'blued', ringMat = 'steel', anchorName = 'sight_scope', reticle = true,
} = {}) {
  b.use(node);
  const zFront = zCentre - length * 0.5;
  const zRear = zCentre + length * 0.5;

  // main tube
  b.add(tubeWall(r, length * 0.66, 22), mat, { p: [0, y, zCentre], r: [Math.PI / 2, 0, 0] });
  // objective bell — lathed taper so the shoulder catches a rim light
  b.add(lathe([
    [r, 0], [r, 0.018], [bellR, 0.036], [bellR, 0.062], [bellR - 0.0022, 0.066], [0.0001, 0.066],
  ], 22), mat, { p: [0, y, zFront + 0.066], r: [Math.PI / 2, 0, 0] });
  b.add(machinedCyl(bellR + 0.0012, 0.006, 22, 0.0015), ringMat, { p: [0, y, zFront + 0.003] });
  // objective glass: dark, slightly blue, non-flat so it glints
  b.add(lathe([[0.0001, 0], [bellR - 0.003, 0], [bellR - 0.0032, 0.0025]], 20), 'lens',
    { p: [0, y, zFront + 0.006], r: [Math.PI / 2, 0, 0] });

  // eyepiece
  b.add(lathe([
    [r, 0], [r, 0.014], [r + 0.0055, 0.026], [r + 0.0055, 0.044], [r + 0.0018, 0.048], [0.0001, 0.048],
  ], 22), mat, { p: [0, y, zRear - 0.048], r: [-Math.PI / 2, 0, 0] });
  b.add(knurled(r + 0.0062, 0.012, 26, 0.0009), ringMat, { p: [0, y, zRear - 0.020], r: [Math.PI / 2, 0, 0] });
  b.add(lathe([[0.0001, 0], [r + 0.0022, 0], [r + 0.0024, 0.002]], 20), 'lens',
    { p: [0, y, zRear - 0.0075], r: [-Math.PI / 2, 0, 0] });

  // turrets: elevation on top, windage on the right, both knurled with caps
  b.add(machinedCyl(0.0095, 0.014, 16, 0.0018), ringMat, { p: [0, y + r + 0.006, zCentre + 0.012] });
  b.add(knurled(0.0088, 0.010, 20, 0.0011), mat, { p: [0, y + r + 0.017, zCentre + 0.012] });
  b.add(machinedCyl(0.0095, 0.014, 16, 0.0018), ringMat,
    { p: [r + 0.006, y, zCentre + 0.012], r: [0, 0, Math.PI / 2] });
  b.add(knurled(0.0088, 0.010, 20, 0.0011), mat,
    { p: [r + 0.017, y, zCentre + 0.012], r: [0, 0, Math.PI / 2] });

  // saddle rings
  for (const rz of [zCentre - 0.052, zCentre + 0.058]) {
    b.add(lathe([[r, -0.008], [r + 0.0045, -0.008], [r + 0.0045, 0.008], [r, 0.008]], 20), ringMat,
      { p: [0, y, rz], r: [Math.PI / 2, 0, 0] });
    b.add(bevelBox(0.020, 0.010, 0.014, 0.0018), ringMat, { p: [0, y - r - 0.004, rz] });
    for (const s of [-1, 1]) b.add(hexBolt(0.0026, 0.0032), 'wornSteel', { p: [s * 0.0072, y - r + 0.0025, rz] });
  }

  if (reticle) b.empty('scopeLens', [0, y, zRear - 0.010]);
  b.empty(anchorName, [0, y, zRear - 0.010]);
  b.use('root');
  return { y, zRear, r };
}

/** Reflex sight: a squat housing, a hooded coated window and a red emitter. */
export function reflexSight(b, {
  node = 'root', y = 0.045, z = -0.05, mat = 'blued', anchorName = 'sight_reflex',
} = {}) {
  b.use(node);
  b.add(bevelBox(0.028, 0.008, 0.046, 0.0016), mat, { p: [0, y, z] });
  for (const s of [-1, 1]) {
    b.add(bevelBox(0.0042, 0.028, 0.044, 0.0012), mat, { p: [s * 0.0122, y + 0.018, z] });
  }
  b.add(bevelBox(0.0286, 0.005, 0.012, 0.0012), mat, { p: [0, y + 0.030, z - 0.016] });
  // coated window, tilted back like a real collimator
  b.add(plane(0.020, 0.024), 'glassClear', { p: [0, y + 0.019, z + 0.007], r: [10 * R, 0, 0] });
  // emitter housing + LED
  b.add(bevelBox(0.010, 0.008, 0.008, 0.0012), 'wornSteel', { p: [0, y + 0.006, z - 0.018] });
  b.add(sphere(0.0018, 8, 6), 'glowRed', { p: [0, y + 0.008, z - 0.0145] });
  // battery cap and brightness knob
  b.add(knurled(0.0052, 0.005, 16, 0.0008), 'steel', { p: [0.0142, y + 0.004, z + 0.012], r: [0, 0, Math.PI / 2] });
  for (const s of [-1, 1]) b.add(screw(0.0022, 0.0012), 'wornSteel', { p: [s * 0.009, y - 0.0045, z + 0.016], r: [Math.PI, 0, 0] });
  b.empty(anchorName, [0, y + 0.019, z + 0.007]);
  b.use('root');
  return { y: y + 0.019, z: z + 0.007 };
}

/** Welded baffle can. Returns the new muzzle Z. */
export function suppressor(b, { node = 'root', z, y = 0, r = 0.019, length = 0.135, mat = 'parkerized', anchor = 'muzzle_bbl_suppressor' } = {}) {
  b.use(node);
  const zc = z - length * 0.5;
  b.add(lathe([
    [0.0055, 0], [r - 0.004, 0.004], [r, 0.012], [r, length - 0.010], [r - 0.005, length], [0.0075, length],
  ], 20), mat, { p: [0, y, zc + length * 0.5], r: [Math.PI / 2, 0, 0] });
  // weld rings + a stencilled serial band
  for (let i = 0; i < 4; i++) {
    b.add(lathe([[r, -0.0016], [r + 0.0014, -0.0012], [r + 0.0014, 0.0012], [r, 0.0016]], 18), 'steel',
      { p: [0, y, zc + length * 0.5 - 0.018 - i * 0.028], r: [Math.PI / 2, 0, 0] });
  }
  b.add(tubeWall(r + 0.0009, 0.016, 20), 'paintOlive', { p: [0, y, zc + length * 0.34], r: [Math.PI / 2, 0, 0] });
  b.empty(anchor, [0, y, z - length]);
  b.use('root');
  return z - length;
}

/** Folding bipod, stowed against the handguard. */
export function bipod(b, { node = 'root', z = -0.22, y = -0.018, mat = 'parkerized' } = {}) {
  b.use(node);
  b.add(bevelBox(0.022, 0.012, 0.030, 0.0018), mat, { p: [0, y, z] });
  b.add(machinedCyl(0.0042, 0.024, 12, 0.001), 'steel', { p: [0, y - 0.002, z], r: [0, 0, Math.PI / 2] });
  for (const s of [-1, 1]) {
    b.add(lathe([[0.0032, 0], [0.0032, 0.085], [0.0022, 0.090]], 10), mat,
      { p: [s * 0.010, y - 0.004, z - 0.040], r: [Math.PI / 2 - 0.30, 0, s * 0.12] });
    b.add(machinedCyl(0.0052, 0.006, 12, 0.0012), 'rubber', { p: [s * 0.013, y - 0.012, z - 0.118], r: [0.2, 0, 0] });
    b.add(helix(0.0044, 4, 0.014, 0.0009), 'wornSteel', { p: [s * 0.010, y - 0.006, z - 0.016], r: [Math.PI / 2 - 0.30, 0, 0] });
  }
  b.use('root');
}

// -------------------------------------------------------------- furniture

/** Sling swivel loop + a strip of webbing stub. */
export function slingLoop(b, { p = [0, 0, 0], r = [0, 0, 0], mat = 'wornSteel', size = 0.007 } = {}) {
  b.add(torusArc(size, size * 0.28, Math.PI * 2, 6, 14), mat, { p, r });
  b.add(machinedCyl(size * 0.34, 0.006, 10, 0.0008), mat, { p: [p[0], p[1] + size * 0.9, p[2]] });
}

/** A stamped data plate with rivets — the "made by humans" tell. */
export function dataPlate(b, { p = [0, 0, 0], r = [0, 0, 0], w = 0.030, h = 0.014, mat = 'wornSteel' } = {}) {
  b.add(bevelBox(w, h, 0.0011, 0.0004), mat, { p, r });
  b.add(rivetRow(2, w * 0.72, 0.0011), 'steel', { p: [p[0], p[1], p[2] - 0.0006], r: [Math.PI / 2, 0, 0] });
}

/** Ventilated heat shroud: a tube pierced by a ring of raised louvres. */
export function ventedShroud(b, {
  p = [0, 0, 0], r = 0.014, length = 0.12, slots = 7, mat = 'parkerized', axis = 'z',
} = {}) {
  const rot = axis === 'z' ? [Math.PI / 2, 0, 0] : [0, 0, 0];
  b.add(tubeWall(r, length, 20, 0.0016), mat, { p, r: rot });
  for (let i = 0; i < slots; i++) {
    const a = (i / slots) * Math.PI * 2;
    for (let k = 0; k < 3; k++) {
      const off = (k - 1) * length * 0.26;
      const px = Math.cos(a) * (r + 0.0012);
      const py = Math.sin(a) * (r + 0.0012);
      b.add(bevelBox(0.0055, 0.0022, length * 0.16, 0.0005), mat, {
        p: axis === 'z' ? [p[0] + px, p[1] + py, p[2] + off] : [p[0] + px, p[1] + off, p[2] + py],
        r: axis === 'z' ? [0, 0, a + Math.PI / 2] : [Math.PI / 2, 0, a + Math.PI / 2],
      });
    }
  }
}

/** Ventilated rib — the flat sighting plane over a shotgun barrel. */
export function ventilatedRib(b, {
  zFront, zRear, y, w = 0.011, mat = 'blued', posts = 9,
} = {}) {
  const len = zRear - zFront;
  b.add(bevelBox(w, 0.0034, len, 0.0007), mat, { p: [0, y, zFront + len * 0.5] });
  // serrated top so it kills glare instead of throwing it into the shooter's eye
  for (let i = 0; i < 26; i++) {
    b.add(bevelBox(w * 0.92, 0.0009, 0.0016, 0.0003), mat,
      { p: [0, y + 0.0021, zFront + 0.004 + i * (len - 0.008) / 25] });
  }
  for (let i = 0; i < posts; i++) {
    const t = (i + 0.5) / posts;
    b.add(bevelBox(0.0042, 0.010, 0.0055, 0.0007), mat, { p: [0, y - 0.0066, zFront + t * len] });
  }
}

/** Belt of linked cartridges along −Z, used by the minigun feed. */
export function ammoBelt(b, { count = 10, spacing = 0.014, p = [0, 0, 0], r = [0, 0, 0], mat = 'brass', link = 'steel', droop = 0 } = {}) {
  for (let i = 0; i < count; i++) {
    const t = i / Math.max(1, count - 1);
    const sag = droop * Math.sin(t * Math.PI);
    const z = p[2] + (i - (count - 1) * 0.5) * spacing;
    b.add(lathe([
      [0.0001, -0.013], [0.0044, -0.013], [0.0044, 0.006], [0.0032, 0.011], [0.0016, 0.017], [0.0001, 0.0175],
    ], 10), mat, { p: [p[0], p[1] - sag, z], r: [Math.PI / 2 + (r[0] || 0), 0, r[2] || 0] });
    b.add(bevelBox(0.0060, 0.0075, 0.0038, 0.0008), link, { p: [p[0], p[1] - sag - 0.0035, z], r });
  }
}

/** Chunky toggle switch / selector lever — pure atompunk vocabulary. */
export function toggleSwitch(b, { p = [0, 0, 0], r = [0, 0, 0], mat = 'wornSteel' } = {}) {
  b.add(machinedCyl(0.0048, 0.0026, 12, 0.0007), mat, { p, r });
  b.add(lathe([[0.0016, 0], [0.0016, 0.007], [0.0026, 0.009], [0.0018, 0.011]], 8), mat,
    { p: [p[0], p[1] + 0.001, p[2]], r: [r[0] + 0.5, r[1], r[2]] });
}

const _gEuler = new THREE.Euler();
const _gVec = new THREE.Vector3();

/**
 * Round charge/pressure gauge with a glazed bezel. Authored facing local +Y
 * (lathe convention); `r` swings the whole instrument to wherever it bolts on,
 * and the face is offset along the *rotated* normal so it never z-fights.
 */
export function dialGauge(b, { p = [0, 0, 0], r = [0, 0, 0], radius = 0.014, mat = 'brass' } = {}) {
  _gEuler.set(r[0] || 0, r[1] || 0, r[2] || 0, 'XYZ');
  const along = (d) => _gVec.set(0, d, 0).applyEuler(_gEuler).toArray().map((v, i) => v + p[i]);

  // bezel: a cup with a rolled lip
  b.add(lathe([
    [0.0001, -0.004], [radius, -0.004], [radius, 0.0055], [radius - 0.0022, 0.0082], [radius - 0.0042, 0.0082],
  ], 20), mat, { p, r });
  // printed face, sitting just inside the bezel
  b.add(plane(radius * 1.42, radius * 1.42), 'dial',
    { p: along(0.0038), r: [r[0] - Math.PI / 2, r[1], r[2]], keepUv: true });
  // domed cover glass
  b.add(lathe([[radius - 0.0042, 0], [radius - 0.0034, 0.0016], [0.0001, 0.0022]], 18), 'glassClear',
    { p: along(0.0052), r });
  // four bezel screws
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI * 0.5 + 0.6;
    _gVec.set(Math.cos(a) * (radius - 0.0016), 0.0056, Math.sin(a) * (radius - 0.0016)).applyEuler(_gEuler);
    b.add(screw(0.0016, 0.0009), 'wornSteel', { p: [p[0] + _gVec.x, p[1] + _gVec.y, p[2] + _gVec.z], r });
  }
}

export { R as DEG };
export {
  bevelBox, taperBox, machinedCyl, lathe, tubeWall, knurled, finStack,
  hexBolt, rivet, rivetRow, screw, torusArc, helix, cable, sphere, dome, cone, plane,
};
export const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

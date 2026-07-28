import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../../core/Noise.js';
import * as TEX from './DeviceTextures.js';

/**
 * The Armlink as an object you could drop and dent.
 *
 * Built as a cast-aluminium clamshell that *wraps* the forearm — a screen box
 * on top, a hinged cuff underneath, buckled canvas straps — rather than a slab
 * floating near the camera. Everything a hand would touch is modelled: the
 * tuning knob is knurled and turns, the tab toggles throw, the buttons depress,
 * the rad needle sweeps. Those five moving parts are most of what separates
 * "prop" from "device".
 *
 * Local frame:  +X runs along the forearm toward the hand, +Y is away from the
 * arm, +Z is the screen normal. With the mount at identity the screen faces the
 * camera dead on, which makes the raise poses easy to reason about.
 */

/**
 * ART ids we are willing to consume. Anything outside this set logs a warning
 * and returns cracked concrete, which is worse than our own fallback.
 */
const ART_SAFE_IDS = new Set(['bakelite_cream']);

// Front-face layout, in metres, relative to the housing centre.
export const FACE = {
  halfW: 0.082,
  halfH: 0.056,
  depth: 0.086,
  front: 0.043,
  // The raster is 61% of the face width. Earlier proportions gave the control
  // column and the bezel so much room that the device read as a large box with
  // a small screen on it — the opposite of the reference silhouette, where the
  // tube is the object and the controls are crammed around its edge.
  screen: { x: -0.028, y: 0.008, w: 0.100, h: 0.075 },
  knob: { x: 0.050, y: 0.024, r: 0.023 },
  gauge: { x: 0.050, y: -0.020, r: 0.0175 },
};

/**
 * Raster plane offset from the face, in metres.
 *
 * Must clear the plinth by more than SCREEN_BULGE, because the raster is a
 * spherical cap: its corners sit that far BEHIND its centre, and if they dip
 * below the casting the housing eats the outer two thirds of the picture and
 * leaves a small lit island in the middle of a painted panel.
 */
const SCREEN_Z = 0.0085;
const SCREEN_BULGE = 0.0030;
/** How far the centre of the glass stands proud of its rim. */
const GLASS_SAGITTA = 0.0052;

/** How far behind the face plane the forearm wrap sits. See _buildCuff(). */
const CUFF_Z = -0.022;

/**
 * Screen light envelope. Range is deliberately shorter than the distance from
 * the raster to the hand, so the CRT can never tint skin.
 */
const SCREEN_LIGHT_RANGE = 0.16;
const SCREEN_LIGHT_INTENSITY = 0.030;

/**
 * Face curvature, matched to `uCurve` in CRTMaterial.
 *
 * The shader bows the picture; if the physical opening around it stays a dead
 * straight rectangle, the eye reads "a screen texture on a flat box" no matter
 * how good the raster is. `uCurve` magnifies the edge midpoints by (1 + k)
 * relative to centre, so the bezel opening and the glass are bowed outward by
 * the same fraction, and the tube finally has a silhouette.
 *
 * Keep in step with `uCurve` (CRTMaterial.js) and the safe area (Layout.js) —
 * all three describe the same piece of glass.
 */
const FACE_CURVE = 0.062;

function roundedBox(w, h, d, r, seg = 3) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const p = g.attributes.position;
  const ix = Math.max(w / 2 - r, 0);
  const iy = Math.max(h / 2 - r, 0);
  const iz = Math.max(d / 2 - r, 0);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const cx = Math.min(Math.max(x, -ix), ix);
    const cy = Math.min(Math.max(y, -iy), iy);
    const cz = Math.min(Math.max(z, -iz), iz);
    const dx = x - cx, dy = y - cy, dz = z - cz;
    const len = Math.hypot(dx, dy, dz);
    if (len > 1e-7) {
      const k = r / len;
      p.setXYZ(i, cx + dx * k, cy + dy * k, cz + dz * k);
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Points around a rectangle whose edges bow OUTWARD, like the face of a tube.
 * `k` is the bulge at each edge's midpoint as a fraction of the half-extent.
 * Returns a closed loop, corners first, walking clockwise from top-left.
 */
function bowedRect(halfW, halfH, k, perSide = 7) {
  const pts = [];
  const push = (x, y) => pts.push(new THREE.Vector2(x, y));
  // Bulge falls to zero at the corners so adjacent edges stay flush.
  const bow = (t) => 1 + k * (1 - t * t);
  for (let i = 0; i < perSide; i++) {            // top, left -> right
    const t = -1 + (2 * i) / perSide;
    push(t * halfW, halfH * bow(t));
  }
  for (let i = 0; i < perSide; i++) {            // right, top -> bottom
    const t = 1 - (2 * i) / perSide;
    push(halfW * bow(t), t * halfH);
  }
  for (let i = 0; i < perSide; i++) {            // bottom, right -> left
    const t = 1 - (2 * i) / perSide;
    push(t * halfW, -halfH * bow(t));
  }
  for (let i = 0; i < perSide; i++) {            // left, bottom -> top
    const t = -1 + (2 * i) / perSide;
    push(-halfW * bow(t), t * halfH);
  }
  return pts;
}

function place(geo, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Matrix4();
  m.makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
  m.setPosition(x, y, z);
  geo.applyMatrix4(m);
  return geo;
}

export class PipBoyDevice {
  constructor(ctx, screenMaterial) {
    this.ctx = ctx;
    this.disposables = [];
    this._rnd = mulberry32(0xb015);

    this.root = new THREE.Group();
    this.root.name = 'pipboy';

    /** Everything below the mount rotates as one rigid device + forearm. */
    this.mount = new THREE.Group();
    this.root.add(this.mount);

    this.housing = new THREE.Group();
    this.mount.add(this.housing);

    this._art = ctx.get('art');
    this._buildMaterials();
    this._buildHousing();
    this._buildScreen(screenMaterial);
    this._buildControls();
    this._buildDecals();
    this._buildCuff();
    this._buildArm();
    this._buildOtherHand();
    this._buildLighting();
  }

  // ---------------------------------------------------------------- materials

  /**
   * ART's library is authored for architecture — its ids carry a `tile` size in
   * metres, so asking for `painted_steel_faded` on a 0.19 m prop magnifies one
   * corner of a 2 m texture into unreadable blobs. We therefore take ART's
   * materials only where prop scale survives the trip (`materialForSize` solves
   * texel density) and only for ids we know exist, since an unknown id logs a
   * warning and silently returns cracked concrete.
   *
   * The hero surfaces — the chipped housing, the scratched screen glass — stay
   * ours, because their wear maps are authored *to this model's layout*: rivet
   * rust under the rivets, chipping on the corners that actually get knocked.
   * ART's palette is still the source of truth for colour, so the device sits
   * in the same world as everything else.
   */
  _artMaterial(id, sizeM) {
    const art = this._art;
    if (!art || !ART_SAFE_IDS.has(id)) return null;
    try {
      const m = art.materialForSize
        ? art.materialForSize(id, sizeM, sizeM)
        : art.material?.(id);
      return m?.isMaterial ? m : null;
    } catch {
      return null;
    }
  }

  /** ART's palette when present, else the literal fallback. Never mutated. */
  _paletteColor(key, fallbackHex) {
    const c = this._art?.palette?.[key];
    return c?.isColor ? c.clone() : new THREE.Color(fallbackHex);
  }

  _own(mat) {
    this.disposables.push(mat);
    return mat;
  }

  _buildMaterials() {
    const paint = TEX.paintedHousing(0xb015);
    const metalTex = TEX.bareMetal();
    this.disposables.push(paint.albedo, paint.rough, metalTex);

    this.matHousing = this._own(new THREE.MeshStandardMaterial({
      map: paint.albedo, roughnessMap: paint.rough,
      // Let the albedo speak: a heavy white lerp here was washing the paint's
      // own chroma out on top of the neutralised key.
      color: this._paletteColor('oliveDrab', 0xffffff).lerp(new THREE.Color(0xffffff), 0.52),
      roughness: 1.0, metalness: 0.34,
    }));

    this.matMetal = this._own(new THREE.MeshStandardMaterial({
      map: metalTex, roughness: 0.52, metalness: 0.88,
    }));

    this.matDark = this._own(new THREE.MeshStandardMaterial({
      color: 0x2b2c26, roughness: 0.72, metalness: 0.25,
    }));

    // Small moulded parts are exactly where ART's bakelite belongs — no bespoke
    // wear needed, and `materialForSize` keeps the grain at prop scale.
    this.matBakelite = this._artMaterial('bakelite_cream', 0.05)
      ?? this._own(new THREE.MeshStandardMaterial({ color: 0xc9be9a, roughness: 0.45, metalness: 0.0 }));

    const glassRough = TEX.glassWear();
    this.disposables.push(glassRough);
    this.matGlass = this._own(new THREE.MeshPhysicalMaterial({
      color: 0xd8e4dc, roughness: 0.46, roughnessMap: glassRough, metalness: 0.0,
      transparent: true, opacity: 0.075, depthWrite: false,
      // Deliberately soft. The screen's own point light sits 2cm away, and a
      // mirror-smooth clearcoat turns that into a specular the size of the
      // raster — the single biggest reason the tube read as a white blob.
      // Broad and soft. Now that the glass is genuinely convex it gathers the
      // key into a hotspot; tight enough and that hotspot sits on top of the
      // tab row and eats a label. The bow should read in the silhouette, not
      // by blinding the reader.
      clearcoat: 0.22, clearcoatRoughness: 0.42, side: THREE.FrontSide,
    }));

    const gauge = TEX.gaugeFace();
    const sticker = TEX.radSticker();
    const plate = TEX.serialPlate();
    const stencil = TEX.stencilDecal('ARMLINK 3000 MK IV');
    const grille = TEX.speakerGrille();
    const leatherTex = TEX.leather();
    const webbing = TEX.canvasWebbing();
    const suit = TEX.jumpsuit();
    const skinTex = TEX.skin();
    this.disposables.push(gauge, sticker, plate, stencil, grille, leatherTex, webbing, suit, skinTex);

    this.matGauge = new THREE.MeshStandardMaterial({ map: gauge, roughness: 0.88, metalness: 0.0 });
    this.matSticker = new THREE.MeshStandardMaterial({ map: sticker, roughness: 0.72, metalness: 0.0 });
    this.matPlate = new THREE.MeshStandardMaterial({ map: plate, roughness: 0.42, metalness: 0.8 });
    this.matStencil = new THREE.MeshStandardMaterial({
      map: stencil, transparent: true, alphaTest: 0.35, roughness: 0.95, metalness: 0.0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    this.matGrille = new THREE.MeshStandardMaterial({ map: grille, roughness: 0.85, metalness: 0.4 });
    this.matLeather = new THREE.MeshStandardMaterial({ map: leatherTex, roughness: 0.88, metalness: 0.0 });
    this.matWebbing = new THREE.MeshStandardMaterial({ map: webbing, roughness: 0.95, metalness: 0.0 });
    this.matSuit = new THREE.MeshStandardMaterial({ map: suit, roughness: 0.92, metalness: 0.0 });
    this.matSkin = new THREE.MeshStandardMaterial({ map: skinTex, roughness: 0.74, metalness: 0.0 });

    this.disposables.push(
      this.matGauge, this.matSticker, this.matPlate, this.matStencil,
      this.matGrille, this.matLeather, this.matWebbing, this.matSuit, this.matSkin
    );
  }

  _add(geo, mat, parent = this.housing) {
    const m = new THREE.Mesh(geo, mat);
    parent.add(m);
    this.disposables.push(geo);
    return m;
  }

  // ------------------------------------------------------------------ housing

  _buildHousing() {
    const F = FACE;
    const parts = [];

    // Main clamshell. Deliberately not symmetric front-to-back: the screen face
    // is proud of the body, the underside tapers into the cuff.
    parts.push(roundedBox(F.halfW * 2, F.halfH * 2, F.depth, 0.011, 4));

    // Raised plinth the bezel bolts to. It must sit BEHIND the raster: as a
    // solid slab centred on the face it buries the CRT inside the casting and
    // the "screen" you see is nothing but painted metal.
    parts.push(place(roundedBox(0.118, 0.093, 0.010, 0.005, 2),
      F.screen.x, F.screen.y, F.front - 0.008));

    // Cast ribs down the underside — the thing has to look like a casting.
    for (let i = -1; i <= 1; i++) {
      parts.push(place(roundedBox(0.006, 0.010, 0.060, 0.002, 1), i * 0.046, -F.halfH + 0.004, -0.004));
    }

    // Riveted seam ridges along the top and bottom edges of the front face.
    parts.push(place(new THREE.BoxGeometry(F.halfW * 2 - 0.012, 0.0055, 0.010), 0, F.halfH - 0.004, F.front - 0.008));
    parts.push(place(new THREE.BoxGeometry(F.halfW * 2 - 0.012, 0.0055, 0.010), 0, -F.halfH + 0.004, F.front - 0.008));

    // Elbow-end shoulder that the antenna and the cable gland bolt to.
    parts.push(place(roundedBox(0.016, 0.070, 0.062, 0.006, 2), -F.halfW - 0.004, 0.004, 0.004));

    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    this.body = this._add(merged, this.matHousing);

    // --- bare-metal furniture ------------------------------------------------
    const metal = [];

    // Bezel frame around the CRT: four bars, mitred, with a bevelled inner lip.
    const s = F.screen;
    // The bezel stands PROUD of the raster by ~11mm; that overhang is the whole
    // reason the tube reads as recessed behind glass rather than printed on.
    //
    // Built as an extruded frame with a BOWED opening rather than four straight
    // bars. Four bars gave the raster a dead-straight outline while the shader
    // bowed everything inside it, and that mismatch is the single clearest tell
    // that a "CRT" is a flat panel with a texture on it.
    const bz = 0.0085;
    const zf = F.front + SCREEN_Z + 0.006;
    const bzD = 0.014;
    const bezelShape = new THREE.Shape(
      bowedRect(s.w / 2 + bz, s.h / 2 + bz, FACE_CURVE * 0.55, 9)
    );
    bezelShape.holes.push(new THREE.Path(
      bowedRect(s.w / 2, s.h / 2, FACE_CURVE, 9)
    ));
    const bezelGeo = new THREE.ExtrudeGeometry(bezelShape, {
      depth: bzD, bevelEnabled: true, bevelThickness: 0.0016,
      bevelSize: 0.0013, bevelSegments: 2, curveSegments: 1,
    });
    // Kept out of the merged metal batch: ExtrudeGeometry is non-indexed and
    // mergeGeometries silently returns null when the batch mixes indexed and
    // non-indexed inputs, which takes the whole housing with it.
    place(bezelGeo, s.x, s.y, zf - bzD / 2);
    // Painted, not bare alloy. As an extrusion the bezel presents much larger
    // flat faces to the key light than the four thin bars did, and in
    // `matMetal` (metalness 0.88) that read as chromed plastic — the one clean
    // surface on a prop whose whole brief is that nothing is clean. The real
    // article is the same painted casting as the shell; only the screws are
    // bright.
    this._add(bezelGeo, this.matHousing);

    // Bezel screws, one per corner, each at its own careless angle.
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const head = new THREE.CylinderGeometry(0.0033, 0.0033, 0.0022, 8);
      head.rotateX(Math.PI / 2);
      metal.push(place(head, s.x + sx * (s.w / 2 + bz / 2), s.y + sy * (s.h / 2 + bz / 2), zf + bzD / 2 + 0.0009));
      const slot = new THREE.BoxGeometry(0.0052, 0.0009, 0.0012);
      metal.push(place(slot, s.x + sx * (s.w / 2 + bz / 2), s.y + sy * (s.h / 2 + bz / 2), zf + bzD / 2 + 0.0016, 0, 0, this._rnd() * 3));
    }

    // Antenna: stub whip, bent. Nobody's is straight after twenty years.
    //
    // The tip position is DERIVED from the upper section's transform. It used
    // to be hard-typed, and it had drifted 15mm off the end of the rod — a bare
    // sphere floating in the sky next to the hero prop.
    const antSegs = [
      { r0: 0.0028, r1: 0.0020, len: 0.030, at: [-F.halfW - 0.006, F.halfH - 0.006, -0.008], rot: [0.22, 0, 0.30] },
      { r0: 0.0020, r1: 0.0011, len: 0.034, at: null, rot: [0.34, 0, 0.55] },
    ];
    const antTipPos = new THREE.Vector3();
    const antEuler = new THREE.Euler();
    const antUp = new THREE.Vector3();
    for (const seg of antSegs) {
      const at = seg.at ? new THREE.Vector3(...seg.at) : antTipPos.clone();
      antEuler.set(...seg.rot);
      // A cylinder's axis is +Y; its ends sit at ±len/2 along the rotated axis.
      antUp.set(0, 1, 0).applyEuler(antEuler).multiplyScalar(seg.len * 0.5);
      const centre = seg.at ? at : at.clone().add(antUp);
      const g = new THREE.CylinderGeometry(seg.r1, seg.r0, seg.len, 7);
      metal.push(place(g, centre.x, centre.y, centre.z, ...seg.rot));
      antTipPos.copy(centre).add(antUp);
    }
    // Ferrule at the joint so the two sections read as swaged, not abutted.
    const ferrule = new THREE.CylinderGeometry(0.0032, 0.0032, 0.005, 8);
    metal.push(place(ferrule, ...antSegs[0].at, ...antSegs[0].rot));
    const antTip = new THREE.SphereGeometry(0.0024, 8, 6);
    metal.push(place(antTip, antTipPos.x, antTipPos.y, antTipPos.z));

    // Cable gland + armoured lead disappearing under the cuff.
    const gland = new THREE.CylinderGeometry(0.0062, 0.0072, 0.010, 10);
    gland.rotateZ(Math.PI / 2);
    metal.push(place(gland, -F.halfW - 0.010, -0.022, 0.010));

    const metalMerged = mergeGeometries(metal, false);
    for (const p of metal) p.dispose();
    this._add(metalMerged, this.matMetal);

    // --- rivets --------------------------------------------------------------
    const rivetGeo = new THREE.SphereGeometry(0.0022, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const spots = [];
    for (let i = 0; i < 9; i++) {
      const x = -F.halfW + 0.012 + (i / 8) * (F.halfW * 2 - 0.024);
      spots.push([x, F.halfH - 0.004, F.front - 0.008, -Math.PI / 2]);
      spots.push([x, -F.halfH + 0.004, F.front - 0.008, -Math.PI / 2]);
    }
    for (let i = 0; i < 4; i++) {
      const y = -0.038 + (i / 3) * 0.076;
      spots.push([-F.halfW + 0.003, y, 0.006, 0, 0, Math.PI / 2]);
      spots.push([F.halfW - 0.003, y, 0.006, 0, 0, -Math.PI / 2]);
    }
    this.rivets = new THREE.InstancedMesh(rivetGeo, this.matMetal, spots.length);
    this.rivets.instanceMatrix.setUsage(THREE.StaticDrawUsage);
    const m4 = new THREE.Matrix4();
    const eul = new THREE.Euler();
    spots.forEach(([x, y, z, rx = 0, ry = 0, rz = 0], i) => {
      eul.set(rx, ry, rz);
      m4.makeRotationFromEuler(eul);
      m4.setPosition(x, y, z);
      this.rivets.setMatrixAt(i, m4);
    });
    this.rivets.instanceMatrix.needsUpdate = true;
    this.rivets.frustumCulled = false;
    this.housing.add(this.rivets);
    this.disposables.push(rivetGeo);
  }

  // ------------------------------------------------------------------- screen

  _buildScreen(screenMaterial) {
    const s = FACE.screen;

    // The raster is a shallow spherical cap, not a plane — the shader's barrel
    // term and the physical curvature have to agree or the illusion breaks at
    // grazing angles.
    // The raster is a shallow spherical cap AND its outline bows to match the
    // bezel opening, so the lit area fills the curved hole exactly instead of
    // leaving straight-edged dark slivers in the bulges.
    const geo = new THREE.PlaneGeometry(s.w, s.h, 16, 14);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (s.w * 0.5);
      const y = p.getY(i) / (s.h * 0.5);
      p.setX(i, p.getX(i) * (1 + FACE_CURVE * (1 - x * x) * (1 - Math.abs(y) * 0.15)));
      p.setY(i, p.getY(i) * (1 + FACE_CURVE * (1 - y * y) * (1 - Math.abs(x) * 0.15)));
      p.setZ(i, -SCREEN_BULGE * (x * x * 0.85 + y * y * 0.75));
    }
    geo.computeVertexNormals();
    this.screen = this._add(geo, screenMaterial);
    this.screen.position.set(s.x, s.y, FACE.front + SCREEN_Z);
    this.screen.renderOrder = 4;

    // Dark inner liner between the raster edge and the bezel — the black
    // surround of the tube itself, which stops the phosphor from appearing to
    // float on top of olive paint.
    const lt = 0.0045;
    const linerShape = new THREE.Shape(
      bowedRect(s.w / 2 + lt, s.h / 2 + lt, FACE_CURVE * 0.8, 9)
    );
    linerShape.holes.push(new THREE.Path(
      bowedRect(s.w / 2 - 0.0004, s.h / 2 - 0.0004, FACE_CURVE, 9)
    ));
    const linerGeo = new THREE.ExtrudeGeometry(linerShape, {
      depth: 0.010, bevelEnabled: false, curveSegments: 1,
    });
    const linerMesh = this._add(linerGeo, this.matDark);
    linerMesh.position.set(s.x, s.y, FACE.front + SCREEN_Z - 0.001);

    // Halation in the air just off the glass — the glow you see before you can
    // read anything. Additive, faded to nothing at the edges.
    const glowTex = this._makeGlowSprite();
    this.matGlow = new THREE.MeshBasicMaterial({
      map: glowTex, transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, opacity: 0, toneMapped: false, color: 0x3dff78,
    });
    this.disposables.push(glowTex, this.matGlow);
    const glowGeo = new THREE.PlaneGeometry(s.w * 1.25, s.h * 1.30);
    this.glowPlane = this._add(glowGeo, this.matGlow);
    this.glowPlane.position.set(s.x, s.y, FACE.front + SCREEN_Z + 0.008);
    this.glowPlane.renderOrder = 20;

    // Scratched perspex over the recess.
    // Convex, and bowed on the outline like the bezel it sits in. The sagitta
    // is what catches the key light as a moving highlight across the face; a
    // flat pane just reflects a flat rectangle and reads as perspex over a
    // poster.
    const glassGeo = new THREE.PlaneGeometry(s.w + 0.006, s.h + 0.006, 14, 12);
    const gp = glassGeo.attributes.position;
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i) / (s.w * 0.5);
      const y = gp.getY(i) / (s.h * 0.5);
      gp.setX(i, gp.getX(i) * (1 + FACE_CURVE * (1 - x * x) * (1 - Math.abs(y) * 0.15)));
      gp.setY(i, gp.getY(i) * (1 + FACE_CURVE * (1 - y * y) * (1 - Math.abs(x) * 0.15)));
      gp.setZ(i, GLASS_SAGITTA * (1 - (x * x * 0.62 + y * y * 0.55)));
    }
    glassGeo.computeVertexNormals();
    this.glass = this._add(glassGeo, this.matGlass);
    this.glass.position.set(s.x, s.y, FACE.front + SCREEN_Z + 0.010);
    this.glass.renderOrder = 12;
  }

  _makeGlowSprite() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,0.85)');
    grd.addColorStop(0.35, 'rgba(255,255,255,0.30)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  // ----------------------------------------------------------------- controls

  _buildControls() {
    const F = FACE;

    // --- rotary tuning knob: knurled collar, flat cap, index line -----------
    this.knob = new THREE.Group();
    this.knob.position.set(F.knob.x, F.knob.y, F.front + 0.001);
    this.housing.add(this.knob);

    const collar = new THREE.CylinderGeometry(F.knob.r, F.knob.r * 0.94, 0.017, 18, 1);
    collar.rotateX(Math.PI / 2);
    const collarMesh = this._add(collar, this.matDark, this.knob);
    collarMesh.material = this.matDark;
    collar.computeVertexNormals();

    const knurl = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const rid = new THREE.BoxGeometry(0.0022, 0.0022, 0.017);
      knurl.push(place(rid, Math.cos(a) * F.knob.r, Math.sin(a) * F.knob.r, 0, 0, 0, a));
    }
    const knurlGeo = mergeGeometries(knurl, false);
    for (const k of knurl) k.dispose();
    this._add(knurlGeo, this.matDark, this.knob);

    const cap = new THREE.CylinderGeometry(F.knob.r * 0.72, F.knob.r * 0.78, 0.006, 16);
    cap.rotateX(Math.PI / 2);
    place(cap, 0, 0, 0.010);
    this._add(cap, this.matMetal, this.knob);

    const index = new THREE.BoxGeometry(0.0026, F.knob.r * 0.78, 0.0035);
    place(index, 0, F.knob.r * 0.42, 0.0125);
    this._add(index, this.matBakelite, this.knob);

    // --- analogue rad gauge --------------------------------------------------
    const gg = FACE.gauge;
    const bowl = new THREE.CylinderGeometry(gg.r, gg.r * 0.92, 0.008, 20);
    bowl.rotateX(Math.PI / 2);
    place(bowl, gg.x, gg.y, F.front - 0.001);
    this._add(bowl, this.matMetal);

    const faceGeo = new THREE.CircleGeometry(gg.r * 0.88, 24);
    this.gaugeFaceMesh = this._add(faceGeo, this.matGauge);
    this.gaugeFaceMesh.position.set(gg.x, gg.y, F.front + 0.0032);

    const needleGeo = mergeGeometries([
      place(new THREE.BoxGeometry(0.0016, gg.r * 0.78, 0.0012), 0, gg.r * 0.30, 0),
      place(new THREE.CylinderGeometry(0.0022, 0.0022, 0.0016, 8).rotateX(Math.PI / 2), 0, 0, 0.0004),
    ], false);
    this.needle = this._add(needleGeo, this.matDark);
    this.needle.position.set(gg.x, gg.y, F.front + 0.0042);
    this.needlePivot = this.needle;

    const crystal = new THREE.CircleGeometry(gg.r * 0.94, 20);
    this.gaugeGlass = this._add(crystal, this.matGlass);
    this.gaugeGlass.position.set(gg.x, gg.y, F.front + 0.0058);
    this.gaugeGlass.renderOrder = 12;

    // --- three tab-select toggles -------------------------------------------
    this.toggles = [];
    const toggleBases = [];
    for (let i = 0; i < 3; i++) {
      const x = -0.070 + i * 0.017;
      const y = -0.0345;
      const base = new THREE.CylinderGeometry(0.0052, 0.0058, 0.004, 10);
      base.rotateX(Math.PI / 2);
      toggleBases.push(place(base, x, y, F.front - 0.001));
      const collar2 = new THREE.CylinderGeometry(0.0032, 0.0038, 0.003, 8);
      collar2.rotateX(Math.PI / 2);
      toggleBases.push(place(collar2, x, y, F.front + 0.0025));

      const pivot = new THREE.Group();
      pivot.position.set(x, y, F.front + 0.003);
      this.housing.add(pivot);
      const lever = mergeGeometries([
        place(new THREE.CylinderGeometry(0.0014, 0.0019, 0.0105, 6).rotateX(Math.PI / 2), 0, 0, 0.0052),
        place(new THREE.SphereGeometry(0.0026, 8, 6), 0, 0, 0.0112),
      ], false);
      this._add(lever, this.matBakelite, pivot);
      this.toggles.push({ pivot, target: i === 0 ? -0.42 : 0.42, current: 0 });
    }
    const tb = mergeGeometries(toggleBases, false);
    for (const b of toggleBases) b.dispose();
    this._add(tb, this.matMetal);

    // --- five chunky action buttons -----------------------------------------
    const btnGeo = new THREE.CylinderGeometry(0.0062, 0.0068, 0.0075, 12);
    btnGeo.rotateX(Math.PI / 2);
    this.buttons = new THREE.InstancedMesh(btnGeo, this.matBakelite, 5);
    this.buttons.frustumCulled = false;
    this.housing.add(this.buttons);
    this.disposables.push(btnGeo);
    this._buttonDepth = new Float32Array(5);
    this._buttonHome = [];
    for (let i = 0; i < 5; i++) {
      this._buttonHome.push([-0.014 + i * 0.0145, -0.0345, F.front + 0.0015]);
    }
    this._updateButtons();

    const bezelRing = [];
    for (const [x, y] of this._buttonHome) {
      const ring = new THREE.CylinderGeometry(0.0078, 0.0082, 0.003, 12);
      ring.rotateX(Math.PI / 2);
      bezelRing.push(place(ring, x, y, F.front - 0.0015));
    }
    const brm = mergeGeometries(bezelRing, false);
    for (const b of bezelRing) b.dispose();
    this._add(brm, this.matMetal);
  }

  _updateButtons() {
    const m = new THREE.Matrix4();
    for (let i = 0; i < 5; i++) {
      const [x, y, z] = this._buttonHome[i];
      m.makeTranslation(x, y, z - this._buttonDepth[i] * 0.0035);
      this.buttons.setMatrixAt(i, m);
    }
    this.buttons.instanceMatrix.needsUpdate = true;
  }

  // ------------------------------------------------------------------- decals

  _buildDecals() {
    const F = FACE;

    // Stencil across the bottom rail.
    const stencilGeo = new THREE.PlaneGeometry(0.072, 0.010);
    const st = this._add(stencilGeo, this.matStencil);
    // Bottom rail, clear of both the raster and the button row.
    st.position.set(-0.026, -0.0495, F.front + 0.0002);

    // Serial plate riveted to the top face.
    const plateGeo = new THREE.PlaneGeometry(0.050, 0.025);
    plateGeo.rotateX(-Math.PI / 2);
    const pl = this._add(plateGeo, this.matPlate);
    pl.position.set(-0.046, F.halfH + 0.0005, 0.004);

    // Radiation sticker, slapped on crooked.
    const stickGeo = new THREE.PlaneGeometry(0.030, 0.030);
    stickGeo.rotateX(-Math.PI / 2);
    stickGeo.rotateY(0.16);
    const sk = this._add(stickGeo, this.matSticker);
    sk.position.set(0.008, F.halfH + 0.0006, 0.002);

    // Speaker grille, top face, outboard side.
    const grilleGeo = new THREE.PlaneGeometry(0.040, 0.026);
    grilleGeo.rotateX(-Math.PI / 2);
    const gr = this._add(grilleGeo, this.matGrille);
    gr.position.set(0.050, F.halfH + 0.0004, 0.000);
  }

  // --------------------------------------------------------------------- cuff

  _buildCuff() {
    const F = FACE;
    // Hinged leather-and-canvas cuff. Open-ended cylinder wrapping the underside
    // so the forearm passes through it rather than into a solid block.
    // CUFF_Z pushes the whole wrap behind the face plane. A cylinder of radius
    // r centred on z=0 reaches z=+r, which for any cuff big enough to fit a
    // forearm is well proud of the front of the casting — it then renders over
    // the bottom corner of the raster and looks like the screen is torn.
    const shell = new THREE.CylinderGeometry(0.047, 0.051, 0.132, 18, 1, true, Math.PI * 0.08, Math.PI * 1.34);
    shell.rotateZ(Math.PI / 2);
    place(shell, 0.004, -0.030, CUFF_Z);
    const shellMesh = this._add(shell, this.matHousing);
    shellMesh.material = this.matHousing;
    shell.computeVertexNormals();
    shellMesh.material.side = THREE.DoubleSide;

    const liner = new THREE.CylinderGeometry(0.0425, 0.0465, 0.124, 16, 1, true, Math.PI * 0.10, Math.PI * 1.30);
    liner.rotateZ(Math.PI / 2);
    place(liner, 0.004, -0.030, CUFF_Z);
    const linerMesh = this._add(liner, this.matLeather);
    linerMesh.material.side = THREE.DoubleSide;

    // Two buckled straps under the arm.
    const strapParts = [];
    for (const sx of [-0.038, 0.040]) {
      const strap = new THREE.CylinderGeometry(0.0455, 0.0485, 0.013, 16, 1, true, Math.PI * 0.92, Math.PI * 0.62);
      strap.rotateZ(Math.PI / 2);
      strapParts.push(place(strap, sx + 0.004, -0.030, CUFF_Z));
      const tail = new THREE.BoxGeometry(0.013, 0.030, 0.004);
      strapParts.push(place(tail, sx + 0.004, -0.090, CUFF_Z + 0.012, 0.25, 0, 0));
    }
    const strapGeo = mergeGeometries(strapParts, false);
    for (const s of strapParts) s.dispose();
    const strapMesh = this._add(strapGeo, this.matWebbing);
    strapMesh.material.side = THREE.DoubleSide;

    // Buckles + hinge barrels.
    const hardware = [];
    for (const sx of [-0.038, 0.040]) {
      const frame = new THREE.TorusGeometry(0.0070, 0.0016, 6, 10);
      hardware.push(place(frame, sx + 0.004, -0.078, CUFF_Z + 0.008, 0.3, 0, 0));
      const tongue = new THREE.BoxGeometry(0.0014, 0.011, 0.0014);
      hardware.push(place(tongue, sx + 0.004, -0.078, CUFF_Z + 0.008, 0.3, 0, 0));
    }
    for (const sx of [-0.054, 0.0, 0.054]) {
      const barrel = new THREE.CylinderGeometry(0.0042, 0.0042, 0.020, 8);
      barrel.rotateZ(Math.PI / 2);
      hardware.push(place(barrel, sx, -0.012, CUFF_Z - 0.040));
    }
    const hw = mergeGeometries(hardware, false);
    for (const h of hardware) h.dispose();
    this._add(hw, this.matMetal);
  }

  // ---------------------------------------------------------------------- arm

  _buildArm() {
    // A continuous limb: sleeve, cuff, forearm, wrist, hand.
    //
    // Previously the sleeve stopped at x = -0.090 and the hand began at
    // x = +0.090, leaving a 168mm span with NO GEOMETRY IN IT. The housing hid
    // part of the hole and the world showed through the rest, which is exactly
    // why the device read as floating over an arm instead of strapped to one.
    //
    // The sleeve was also 102-140mm across. A human forearm is 70-90mm; it is
    // now 74-96mm and tapers visibly toward the wrist.
    const suit = [];

    const sleeve = new THREE.CylinderGeometry(0.041, 0.048, 0.26, 16, 1, true);
    sleeve.rotateZ(Math.PI / 2);
    suit.push(place(sleeve, -0.212, -0.026, CUFF_Z));

    // Fabric folds bunching where the cuff clamps the sleeve.
    for (let i = 0; i < 3; i++) {
      const fold = new THREE.CylinderGeometry(0.0425 - i * 0.0012, 0.0425 - i * 0.0012, 0.006, 14, 1, true);
      fold.rotateZ(Math.PI / 2);
      suit.push(place(fold, -0.100 - i * 0.011, -0.026, CUFF_Z));
    }

    const cuffRing = new THREE.CylinderGeometry(0.0435, 0.0435, 0.014, 16);
    cuffRing.rotateZ(Math.PI / 2);
    suit.push(place(cuffRing, -0.086, -0.027, CUFF_Z));

    const suitGeo = mergeGeometries(suit, false);
    for (const g of suit) g.dispose();
    const sleeveMesh = this._add(suitGeo, this.matSuit, this.mount);
    sleeveMesh.material.side = THREE.DoubleSide;

    // Bare forearm and wrist bridging the gap under the device, tapering into
    // the heel of the hand. Merged with the hand so the whole limb is one call.
    const flesh = [];
    const wrist = new THREE.CylinderGeometry(0.030, 0.041, 0.166, 16, 1, true);
    wrist.rotateZ(Math.PI / 2);
    flesh.push(place(wrist, -0.002, -0.028, CUFF_Z));
    // Cap the wrist at the hand end so it is not an open tube.
    const wristCap = new THREE.SphereGeometry(0.030, 14, 8);
    flesh.push(place(wristCap, 0.081, -0.028, CUFF_Z));

    const hand = this._handGeometry(-1);
    hand.translate(0.090, -0.030, CUFF_Z + 0.004);
    flesh.push(hand);

    const fleshGeo = mergeGeometries(flesh, false);
    for (const g of flesh) g.dispose();
    this.leftHand = this._add(fleshGeo, this.matSkin, this.mount);
    this.leftHand.material.side = THREE.DoubleSide;
  }

  /**
   * A blocky, believable hand. Not a rigged mesh — a palm, four tapering
   * fingers with two joints each and a thumb, curled into a relaxed grip.
   */
  _handGeometry(side = 1) {
    const parts = [];
    parts.push(place(roundedBox(0.052, 0.062, 0.032, 0.012, 2), 0.014, 0.002, 0));

    /**
     * A phalanx hinged at its KNUCKLE rather than spun about its own centre.
     *
     * Rotating a segment about its midpoint swings the inner end away from the
     * joint — that is what opened a visible slot between the palm and every
     * finger and made the hand read as a paddle with four loose blocks stuck to
     * it. Here the segment is built centred, pushed out by half its length so
     * its inner face sits on the origin, and only then rotated; the joint stays
     * put and the next segment starts exactly where this one ended.
     *
     * @returns {THREE.Vector3} the far end, i.e. the next knuckle.
     */
    const digit = (jointX, jointY, z, len, thick, angle, segs = 2) => {
      const g = roundedBox(len, thick, thick * 0.96, thick * 0.42, segs);
      // Overlap the previous joint slightly so the seam is inside the mesh.
      g.translate(len * 0.5 - thick * 0.22, 0, 0);
      const m = new THREE.Matrix4()
        .makeRotationFromEuler(new THREE.Euler(0, 0, angle))
        .setPosition(jointX, jointY, z);
      g.applyMatrix4(m);
      parts.push(g);
      const reach = len - thick * 0.22;
      return new THREE.Vector3(
        jointX + Math.cos(angle) * reach,
        jointY + Math.sin(angle) * reach,
        z
      );
    };

    for (let f = 0; f < 4; f++) {
      const z = (f - 1.5) * 0.0155;
      const len = 0.030 - Math.abs(f - 1.2) * 0.0035;
      const curl = 0.55 + f * 0.06;
      // Knuckle sits inside the palm's +x face (0.040), not clear of it.
      const knuckle = digit(0.036, 0.008 - f * 0.001, z, len, 0.014, -curl * 0.35);
      digit(knuckle.x, knuckle.y, z, len * 0.78, 0.0128, -curl * 1.25);
    }

    // Thumb, laid across the side of the hand — same hinged construction.
    const tz = side * 0.020;
    const tg = roundedBox(0.028, 0.016, 0.016, 0.007, 2);
    tg.translate(0.010, 0, 0);
    tg.applyMatrix4(new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(0, side * 0.5, -0.45))
      .setPosition(0.026, -0.016, tz));
    parts.push(tg);
    const tg2 = roundedBox(0.022, 0.014, 0.014, 0.006, 2);
    tg2.translate(0.008, 0, 0);
    tg2.applyMatrix4(new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(0, side * 0.7, -0.78))
      .setPosition(0.048, -0.028, side * 0.026));
    parts.push(tg2);

    const g = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return g;
  }

  /**
   * The right hand — the one that actually operates the thing. It swings into
   * frame after the arm has come up, index finger extended toward the knob,
   * and pokes when you press something. Fallout sells the raise with this.
   */
  _buildOtherHand() {
    this.rightHand = new THREE.Group();
    this.root.add(this.rightHand);
    this.rightHandInner = new THREE.Group();
    this.rightHand.add(this.rightHandInner);

    // Built as one mass rather than a scatter of finger boxes: at this size,
    // separate segments read as debris floating beside the device, and only
    // the silhouette of a hand actually registers.
    const parts = [];
    parts.push(place(roundedBox(0.058, 0.070, 0.046, 0.016, 2), 0, 0, 0));
    // Curled fingers as a single knuckle block with shallow grooves.
    parts.push(place(roundedBox(0.030, 0.052, 0.044, 0.013, 2), 0.036, -0.016, 0.001, 0, 0, -0.30));
    parts.push(place(roundedBox(0.024, 0.030, 0.042, 0.010, 1), 0.050, -0.036, 0.001, 0, 0, -0.85));
    for (let f = 0; f < 2; f++) {
      const z = (f - 0.5) * 0.015;
      parts.push(place(roundedBox(0.034, 0.048, 0.0022, 0.001, 1), 0.038, -0.018, z, 0, 0, -0.30));
    }
    // Index finger extended, reaching for the knob.
    this.indexFinger = new THREE.Group();
    this.indexFinger.position.set(0.024, 0.028, 0.020);
    this.rightHandInner.add(this.indexFinger);
    const idx = mergeGeometries([
      place(roundedBox(0.030, 0.014, 0.014, 0.006, 1), 0.015, 0, 0),
      place(roundedBox(0.024, 0.0125, 0.0125, 0.005, 1), 0.041, -0.002, 0, 0, 0, -0.25),
    ], false);
    this._add(idx, this.matSkin, this.indexFinger);
    // Thumb.
    parts.push(place(roundedBox(0.030, 0.018, 0.018, 0.008, 1), 0.026, 0.004, -0.026, 0, -0.5, 0.30));

    const g = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    this._add(g, this.matSkin, this.rightHandInner);

    // Rolled cuff of the other sleeve.
    const cuff = new THREE.CylinderGeometry(0.042, 0.048, 0.060, 12, 1, true);
    cuff.rotateZ(Math.PI / 2);
    place(cuff, -0.056, 0.002, 0);
    const cm = this._add(cuff, this.matSuit, this.rightHandInner);
    cm.material.side = THREE.DoubleSide;
  }

  // ----------------------------------------------------------------- lighting

  _buildLighting() {
    // Viewmodel scenes get no light for free. One warm key that reads as the
    // world's low sun, plus a cool bounce, so the housing has form even with
    // the screen dark.
    // With the screen light no longer flooding the prop, these two carry it.
    // Both were pulled toward neutral: a strongly tinted key drags the housing
    // off its authored olive hue just as surely as a green flood did, only
    // toward orange instead. The warmth now lives in the world's sun, not here.
    this.key = new THREE.DirectionalLight(0xfff2e2, 3.0);
    this.key.position.set(-0.6, 1.0, 0.85);
    this.fill = new THREE.HemisphereLight(0xb4c4d4, 0x6a6552, 1.5);
    this.key.userData.pipboy = true;
    this.fill.userData.pipboy = true;

    // The raster lighting its own bezel. This wants to be a LOCAL RIM on the
    // bezel's inner lip and the top of the wrist — not a flood.
    //
    // It was previously decay 2 at intensity 0.30, sitting ~5cm off the face.
    // Inverse-square delivers 0.30/0.05² = 120 there, against a key of 2.1:
    // 57x. That single number was staining the olive-drab housing emerald
    // (measured hue 104-112°, saturation 0.54), turning the cream gauge faces
    // hue-90 green and the authored #a9805e skin into pistachio #9AA265.
    //
    // Decay 1 with a hard 0.16m cutoff instead: the falloff is gentle enough
    // to read as a wash across the bezel, and the cutoff is inside the
    // distance to the hand (~0.20m) and the sleeve (~0.30m), so it physically
    // cannot reach them however bright the screen gets.
    this.screenLight = new THREE.PointLight(0x62ff92, 0, SCREEN_LIGHT_RANGE, 1.0);
    this.screenLight.position.set(FACE.screen.x, FACE.screen.y - 0.026, FACE.front + 0.026);
    this.housing.add(this.screenLight);
  }

  // ------------------------------------------------------------------ runtime

  /** @param {number} v 0..1 — how lit the raster is right now. */
  setEmission(v, color) {
    // At decay 1 the irradiance is intensity/d. On the bezel lip (~0.02m) that
    // is 0.030/0.02 = 1.5, against a key of 2.1 — a rim you can see, not a
    // flood that repaints the housing. Acceptance test is a sampled capture:
    // the housing must stay near hue 66-80 at saturation <= 0.40.
    this.screenLight.intensity = v * SCREEN_LIGHT_INTENSITY;
    // Kept low on purpose: this quad is atmosphere in front of the glass, not
    // the picture. Push it and every lit stroke clips to white.
    this.matGlow.opacity = Math.min(0.085, v * 0.07);
    if (color) {
      this.screenLight.color.copy(color);
      this.matGlow.color.copy(color);
    }
  }

  setKnobAngle(a) {
    this.knob.rotation.z = a;
  }

  pressButton(i, amount = 1) {
    this._buttonDepth[i % 5] = amount;
  }

  setToggle(i, on) {
    const t = this.toggles[i % this.toggles.length];
    if (t) t.target = on ? -0.42 : 0.42;
  }

  setNeedle(frac) {
    // Gauge sweeps 0..1 over 225 degrees, with a little mechanical overshoot
    // handled by the caller's smoothing.
    this.needle.rotation.z = (0.5 - Math.min(1, Math.max(0, frac))) * 3.93;
  }

  update(dt) {
    for (let i = 0; i < 5; i++) {
      if (this._buttonDepth[i] > 0) {
        this._buttonDepth[i] = Math.max(0, this._buttonDepth[i] - dt * 7.5);
      }
    }
    this._updateButtons();

    for (const t of this.toggles) {
      const d = t.target - t.current;
      t.current += d * Math.min(1, dt * 22);
      t.pivot.rotation.x = t.current;
    }
  }

  dispose() {
    for (const d of this.disposables) d.dispose?.();
    this.disposables.length = 0;
    this.rivets?.dispose?.();
    this.buttons?.dispose?.();
    this.root.parent?.remove(this.root);
  }
}

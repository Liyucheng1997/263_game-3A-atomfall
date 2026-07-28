import * as THREE from 'three';

/**
 * Shared construction kit for environmental-storytelling vignettes.
 *
 * Two ideas carry the whole system:
 *
 *  1. **Parts, not meshes.** A vignette builder emits dozens of tiny meshes,
 *     each tagged with a colour and a shading *bucket*. Nothing is ever drawn
 *     that way — `bakeGroup` flattens the whole scene into one merged mesh per
 *     bucket with the colours written into a vertex-colour attribute. A room
 *     full of skeletons, furniture and litter costs three or four draw calls.
 *
 *  2. **Dynamic islands.** Anything that has to move (a swinging door, a
 *     ventilator, a curtain) is marked `userData.dynamic` and survives the bake
 *     as its own small merged mesh with its transform intact, so ambient motion
 *     costs one matrix update instead of a skinned hierarchy.
 *
 * Palette values are duplicated here on purpose: the contract forbids importing
 * another agent's module, and the story kit must render correctly whether or
 * not ART has landed.
 */

// ---------------------------------------------------------------------------
// palette — 1950s atompunk, twenty years of weather on it
// ---------------------------------------------------------------------------

export const C = {
  bone: 0xd9d2be, boneShadow: 0xb1a68c, boneDeep: 0x8b8069, boneWhite: 0xe2dcc9,

  rustBloom: 0xb0663a, rustOrange: 0x8c4a24, rustDeep: 0x5a2c15, primerOxide: 0x7a3a28,

  oliveDrab: 0x55583a, oliveDeep: 0x383b26, oliveLight: 0x767a53,
  dieselBlue: 0x465565, dieselDeep: 0x2c3742, gunmetal: 0x4a4d50,
  steelBase: 0x63666a, steelBright: 0x9ba0a5, chromeBase: 0xa9adb2, chromeHot: 0xe4e8ec,

  dustOchre: 0xa8895c, dustPale: 0xc8b189, dustDark: 0x6e5a3c, dirtBrown: 0x6b5744,
  sandPale: 0xcbb894, clayRed: 0x8a5a41,

  ashPale: 0x9a958c, ashGrey: 0x6e6a63, soot: 0x241f1c, charcoal: 0x2a2724,
  concreteGrey: 0x8b877c, concreteDark: 0x55524b, concreteLight: 0xa6a297,
  asphaltBlack: 0x33322f,

  brickRed: 0x7a4437, brickPale: 0x96685a, mortarGrey: 0x9d978a,
  woodGrey: 0x7c7266, woodBrown: 0x6b543c, woodDeep: 0x42331f,

  canvasOlive: 0x6a6a4c, canvasFaded: 0x8e8c6d,
  leatherTan: 0x7a5c3e, leatherDark: 0x4a3728,
  rubberBlack: 0x26262a, bloodDried: 0x4e211c, mossGreen: 0x5c6640,

  fadedTurquoise: 0x6fa8a0, turquoisePastel: 0x9ac7c0,
  applianceCream: 0xe2d6b8, applianceButter: 0xdcc47e,
  appliancePink: 0xd4a096, applianceMint: 0xa9c4a4,
  vinylRed: 0x8e3b34, vinylRedDeep: 0x5d221e, dinerYellow: 0xc9a33f,
  bakeliteCream: 0xd8c9a0, bakeliteBrown: 0x4a3a2c,

  copperBase: 0x8c5a3a, verdigris: 0x5e8f7b, brassDull: 0x8a7440,
  glassTeal: 0x7f9a95, glassGrime: 0x6d6a5c,

  neonRuby: 0xff4a44, neonAmber: 0xff9a3c, phosphorGreen: 0x3bff78,
  paperCream: 0xcfc4a4, paperYellow: 0xc2b184, inkFaded: 0x3c3a33,
};

// ---------------------------------------------------------------------------
// deterministic rng — every vignette looks the same on every load
// ---------------------------------------------------------------------------

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class Rng {
  constructor(seed) {
    this._f = mulberry32(typeof seed === 'string' ? hashSeed(seed) : (seed | 0) || 1);
  }
  next() { return this._f(); }
  range(a, b) { return a + this._f() * (b - a); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this._f() * arr.length) % arr.length]; }
  chance(p) { return this._f() < p; }
  sign() { return this._f() < 0.5 ? -1 : 1; }
  /** Small symmetric jitter — the thing that stops a row looking CAD-drawn. */
  jit(a) { return (this._f() * 2 - 1) * a; }
}

// ---------------------------------------------------------------------------
// geometry cache
// ---------------------------------------------------------------------------

const _geoCache = new Map();
function cache(key, make) {
  let g = _geoCache.get(key);
  if (!g) { g = make(); _geoCache.set(key, g); }
  return g;
}

const r2 = (v) => Math.round(v * 1000) / 1000;

export function boxGeo(w, h, d) {
  return cache(`b|${r2(w)}|${r2(h)}|${r2(d)}`, () => new THREE.BoxGeometry(w, h, d));
}
export function cylGeo(rt, rb, h, seg = 8, open = false) {
  return cache(`c|${r2(rt)}|${r2(rb)}|${r2(h)}|${seg}|${open ? 1 : 0}`,
    () => new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
}
export function sphGeo(r, ws = 8, hs = 6) {
  return cache(`s|${r2(r)}|${ws}|${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
}
export function torGeo(r, t, rs = 6, ts = 10, arc = Math.PI * 2) {
  return cache(`t|${r2(r)}|${r2(t)}|${rs}|${ts}|${r2(arc)}`,
    () => new THREE.TorusGeometry(r, t, rs, ts, arc));
}
export function planeGeo(w, h) {
  return cache(`p|${r2(w)}|${r2(h)}`, () => new THREE.PlaneGeometry(w, h));
}
export function coneGeo(r, h, seg = 8) {
  return cache(`k|${r2(r)}|${r2(h)}|${seg}`, () => new THREE.ConeGeometry(r, h, seg));
}

export function disposeGeoCache() {
  for (const g of _geoCache.values()) g.dispose();
  _geoCache.clear();
}

// ---------------------------------------------------------------------------
// parts
// ---------------------------------------------------------------------------

/** Never rendered — every part is merged away before the group reaches a scene. */
const DUMMY_MAT = new THREE.MeshBasicMaterial({ color: 0xff00ff });

/**
 * Shading buckets. Everything in a bucket merges into one draw call.
 *  matte  — bone, wood, cloth, plaster, dirt: the default
 *  metal  — steel, chrome, brass
 *  gloss  — porcelain, bakelite, enamel, glass
 *  glow   — unlit emissive slivers (a lamp filament, an ON AIR panel)
 *  struct — large architectural surfaces, textured, uv-scaled by size
 */
export const BUCKETS = ['matte', 'metal', 'gloss', 'shell', 'glow', 'struct'];

export function part(geo, color = C.bone, bucket = 'matte') {
  const m = new THREE.Mesh(geo, DUMMY_MAT);
  m.userData.c = color;
  m.userData.b = bucket;
  return m;
}

/**
 * Mark a mesh's geometry as uniquely owned by this part — it was built inline
 * rather than pulled from the shared cache, so the bake disposes it afterwards.
 */
export function own(mesh) {
  mesh.userData.owned = true;
  return mesh;
}

/** Open trough (bathtub, sink, gutter, paddling pool) — a half cylinder. */
export function troughGeo(r, len, seg = 16) {
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, true, -Math.PI / 2, Math.PI);
  g.rotateX(Math.PI / 2);
  return g;
}

/** Half-disc cap for a trough, facing +Z. */
export function troughCapGeo(r, seg = 16) {
  return new THREE.CircleGeometry(r, seg, Math.PI, Math.PI);
}

export const box = (w, h, d, c, b) => part(boxGeo(w, h, d), c, b);
export const cyl = (rt, rb, h, seg, c, b) => part(cylGeo(rt, rb, h, seg), c, b);
export const sph = (r, c, b, ws, hs) => part(sphGeo(r, ws, hs), c, b);
export const tor = (r, t, c, b, rs, ts, arc) => part(torGeo(r, t, rs, ts, arc), c, b);
export const cone = (r, h, seg, c, b) => part(coneGeo(r, h, seg), c, b);
export const plane = (w, h, c, b) => part(planeGeo(w, h), c, b);

/** Structural part: uv is rescaled so a shared tiling texture reads at ~1m. */
export function sbox(w, h, d, c = C.concreteGrey, tile = 0.7) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  // Per-face scale is approximate on purpose — grunge does not need to be exact.
  const s = [d, d, d, d, w, w].map((a, i) => [a, i < 4 ? h : d]);
  for (let f = 0; f < 6; f++) {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, uv.getX(k) * s[f][0] * tile, uv.getY(k) * s[f][1] * tile);
    }
  }
  uv.needsUpdate = true;
  const m = new THREE.Mesh(g, DUMMY_MAT);
  m.userData.c = c;
  m.userData.b = 'struct';
  m.userData.owned = true;      // geometry is unique, dispose after bake
  return m;
}

// ---------------------------------------------------------------------------
// transform sugar
// ---------------------------------------------------------------------------

export function put(o, x = 0, y = 0, z = 0) { o.position.set(x, y, z); return o; }
export function rot(o, x = 0, y = 0, z = 0) { o.rotation.set(x, y, z); return o; }
export function scl(o, x = 1, y = x, z = x) { o.scale.set(x, y, z); return o; }
export function grp(...children) {
  const g = new THREE.Group();
  for (const c of children) if (c) g.add(c);
  return g;
}
export const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------
// bake
// ---------------------------------------------------------------------------

const _mtx = new THREE.Matrix4();
const _col = new THREE.Color();

function addPart(mesh, baseInv, buckets) {
  const src = mesh.geometry;
  if (!src || !src.attributes.position) return;
  const g = src.index ? src.toNonIndexed() : src.clone();
  _mtx.multiplyMatrices(baseInv, mesh.matrixWorld);
  g.applyMatrix4(_mtx);
  if (!g.attributes.normal) g.computeVertexNormals();
  const bucket = mesh.userData.b ?? 'matte';
  let list = buckets.get(bucket);
  if (!list) buckets.set(bucket, (list = []));
  list.push({ g, c: mesh.userData.c ?? 0xffffff });
  // Inline (non-cached) geometry has served its purpose once it is baked.
  if (mesh.userData.owned) src.dispose();
}

function mergeParts(list) {
  let n = 0;
  for (const e of list) n += e.g.attributes.position.count;
  if (n === 0) return null;

  const pos = new Float32Array(n * 3);
  const nrm = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const col = new Float32Array(n * 3);

  let o = 0;
  for (const e of list) {
    const a = e.g.attributes;
    const cnt = a.position.count;
    pos.set(a.position.array.subarray(0, cnt * 3), o * 3);
    if (a.normal) nrm.set(a.normal.array.subarray(0, cnt * 3), o * 3);
    if (a.uv) uv.set(a.uv.array.subarray(0, cnt * 2), o * 2);
    _col.set(e.c);
    for (let i = 0; i < cnt; i++) {
      col[(o + i) * 3] = _col.r;
      col[(o + i) * 3 + 1] = _col.g;
      col[(o + i) * 3 + 2] = _col.b;
    }
    o += cnt;
    e.g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

function gather(node, baseInv, buckets, islands, keepers) {
  const stack = [...node.children];
  while (stack.length) {
    const o = stack.pop();
    if (o.userData.dynamic && islands) { islands.push(o); continue; }
    if (o.isMesh) {
      if (o.userData.noMerge) { keepers.push(o); continue; }
      addPart(o, baseInv, buckets);
    }
    for (let i = 0; i < o.children.length; i++) stack.push(o.children[i]);
  }
}

function emit(buckets, kit, target, castShadow) {
  for (const [bucket, list] of buckets) {
    const geo = mergeParts(list);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, kit.bucketMaterial(bucket));
    mesh.name = `story:${bucket}`;
    mesh.castShadow = castShadow && bucket !== 'glow';
    mesh.receiveShadow = bucket !== 'glow';
    mesh.userData.ownGeometry = true;
    target.add(mesh);
  }
}

/**
 * Flatten an authored vignette group into a handful of merged meshes.
 * Dynamic islands and explicitly `noMerge` meshes are preserved as children.
 */
export function bakeGroup(root, kit, { castShadow = true } = {}) {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const out = new THREE.Group();
  out.name = root.name || 'vignette';
  out.userData = root.userData;

  const buckets = new Map();
  const islands = [];
  const keepers = [];
  gather(root, rootInv, buckets, islands, keepers);
  emit(buckets, kit, out, castShadow);

  for (const k of keepers) {
    _mtx.multiplyMatrices(rootInv, k.matrixWorld);
    k.matrix.copy(_mtx);
    k.matrix.decompose(k.position, k.quaternion, k.scale);
    out.add(k);
  }

  for (const isl of islands) {
    const g = new THREE.Group();
    g.name = isl.name || 'island';
    g.userData = { ...isl.userData };
    _mtx.multiplyMatrices(rootInv, isl.matrixWorld);
    _mtx.decompose(g.position, g.quaternion, g.scale);

    const iBuckets = new Map();
    const iKeepers = [];
    isl.updateMatrixWorld(true);
    const islInv = new THREE.Matrix4().copy(isl.matrixWorld).invert();
    if (isl.isMesh && !isl.userData.noMerge) addPart(isl, islInv, iBuckets);
    gather(isl, islInv, iBuckets, null, iKeepers);
    emit(iBuckets, kit, g, castShadow);
    for (const k of iKeepers) {
      _mtx.multiplyMatrices(islInv, k.matrixWorld);
      _mtx.decompose(k.position, k.quaternion, k.scale);
      g.add(k);
    }
    out.add(g);
  }

  return out;
}

// ---------------------------------------------------------------------------
// the kit itself
// ---------------------------------------------------------------------------

export class StoryKit {
  constructor(ctx) {
    this.ctx = ctx;
    this.art = ctx?.get?.('art') ?? null;
    this._bucket = new Map();
    this._tex = new Map();
    this._mats = [];
    this._texs = [];
  }

  /** Shared, vertex-coloured material for a shading bucket. */
  bucketMaterial(name) {
    let m = this._bucket.get(name);
    if (m) return m;
    switch (name) {
      case 'metal':
        m = new THREE.MeshStandardMaterial({
          vertexColors: true, roughness: 0.58, metalness: 0.82,
          map: this.surface('metal'),
        });
        break;
      case 'gloss':
        m = new THREE.MeshStandardMaterial({
          vertexColors: true, roughness: 0.26, metalness: 0.04,
          map: this.surface('enamel'),
        });
        break;
      case 'shell':
        // Open vessels — tubs, sinks, car bodies. Needs both faces.
        m = new THREE.MeshStandardMaterial({
          vertexColors: true, roughness: 0.34, metalness: 0.06,
          map: this.surface('enamel'), side: THREE.DoubleSide,
        });
        break;
      case 'glow':
        m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
        break;
      case 'struct':
        m = this._structMaterial();
        break;
      default:
        m = new THREE.MeshStandardMaterial({
          vertexColors: true, roughness: 0.93, metalness: 0.0,
          map: this.surface('grime'),
        });
    }
    m.name = `story:${name}`;
    this._bucket.set(name, m);
    this._mats.push(m);
    return m;
  }

  _structMaterial() {
    // Prefer ART's baked concrete when it exists; clone so their cache is safe.
    const artMat = this.art?.material?.('concrete_cracked');
    if (artMat && artMat.isMeshStandardMaterial) {
      const m = artMat.clone();
      m.vertexColors = true;
      m.color.setHex(0xffffff);
      return m;
    }
    return new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.96, metalness: 0,
      map: this.surface('concrete'),
    });
  }

  /**
   * Small procedural tiling texture. ART owns the hero surfaces; this is the
   * "story still reads if ART hasn't landed" fallback, and is deliberately
   * subtle — it only breaks up flat vertex colour.
   */
  surface(kind) {
    let t = this._tex.get(kind);
    if (t) return t;
    const n = 128;
    const cv = document.createElement('canvas');
    cv.width = cv.height = n;
    const g = cv.getContext('2d');
    const rng = new Rng(`surface:${kind}`);

    const base = { grime: 226, metal: 232, enamel: 244, concrete: 214 }[kind] ?? 226;
    g.fillStyle = `rgb(${base},${base},${base})`;
    g.fillRect(0, 0, n, n);

    // mottle
    const blobs = kind === 'enamel' ? 40 : 150;
    for (let i = 0; i < blobs; i++) {
      const v = base + rng.jit(kind === 'enamel' ? 8 : 26);
      const r = rng.range(2, kind === 'concrete' ? 22 : 14);
      g.fillStyle = `rgba(${v | 0},${(v * 0.99) | 0},${(v * 0.96) | 0},0.45)`;
      g.beginPath();
      g.arc(rng.range(0, n), rng.range(0, n), r, 0, Math.PI * 2);
      g.fill();
    }
    // fine grain
    const img = g.getImageData(0, 0, n, n);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const j = (rng.next() * 2 - 1) * (kind === 'enamel' ? 5 : 14);
      d[i] = Math.max(0, Math.min(255, d[i] + j));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + j));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + j));
    }
    g.putImageData(img, 0, 0);

    t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    this._tex.set(kind, t);
    this._texs.push(t);
    return t;
  }

  /** A transparent, unlit-ish decal material wrapping a canvas texture. */
  decalMaterial(texture, { opacity = 1, depthWrite = false } = {}) {
    const m = new THREE.MeshStandardMaterial({
      map: texture,
      transparent: true,
      opacity,
      roughness: 0.98,
      metalness: 0,
      depthWrite,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });
    this._mats.push(m);
    return m;
  }

  registerTexture(t) { this._texs.push(t); return t; }

  registerMaterialForDispose(m) { this._mats.push(m); return m; }

  dispose() {
    for (const m of this._mats) m.dispose?.();
    for (const t of this._texs) t.dispose?.();
    this._mats.length = 0;
    this._texs.length = 0;
    this._bucket.clear();
    this._tex.clear();
  }
}

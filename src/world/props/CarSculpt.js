import * as THREE from 'three';
import { SculptBuilder } from '../../entities/sculpt/SculptBuilder.js';
import { SculptPool } from '../../entities/sculpt/SculptPool.js';
import { MAT } from '../../entities/sculpt/Clay.js';
import { compileSkeleton } from '../../entities/rigs/Skeletons.js';

/**
 * Dead cars of 1957, sculpted: pontoon fenders, tail fins, a hollow greenhouse,
 * and twenty years of rust. Length runs along +X, wheels on y = 0.
 */
const spec = () => { const s = compileSkeleton([{ name: 'root', parent: null, pos: [0, 0, 0], tip: [0, 1, 0] }], { height: 1 }); s.metrics = { S: 1 }; return s; };
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function sculptCar(kind, paint) {
  const b = new SculptBuilder(spec());
  b.layer('body', 0.043, { soft: 0.01 }).layer('trim', 0.026).layer('wheel', 0.030).layer('seat', 0.05);
  const dent = [4, 0.030, 1.9], P = { layer: 'body', mat: MAT.metal, color: paint, k: 0.09, d: dent }, cut = { ...P, carve: true, d: null, k: 0.02 };
  const c = { layer: 'trim', mat: MAT.metal, color: 0xb4b2aa, k: 0.012 }, box = (x, y, z, hx, hy, hz, r, o = P, rot) => b.box('root', x, y, z, hx, hy, hz, r, rot ? { ...o, rot } : o);
  const cap = (a, e, r0, r1, o = P) => b.capW('root', V(...a), V(...e), r0, r1, o);
  const pickup = kind === 'pickup', wagon = kind === 'wagon', husk = kind === 'husk';

  box(0, 0.60, 0, 2.42, 0.25, 0.84, 0.15);
  box(1.55, 0.83, 0, 0.92, 0.10, 0.66, 0.09, P, [0, 0, -0.045]);                      // bonnet, dropping to the nose
  if (!pickup) box(-1.92, 0.85, 0, 0.62, 0.09, 0.68, 0.08, P, [0, 0, 0.03]);
  for (const s of [1, -1]) {
    cap([2.34, 0.74, s * 0.72], [0.35, 0.72, s * 0.78], 0.215, 0.195); cap([-0.45, 0.72, s * 0.78], [-2.36, 0.78, s * 0.75], 0.205, 0.150);
    if (!pickup) { for (let i = 0; i < 6; i++) { const t = i / 5; cap([-1.35 - t * 1.12, 0.92 + t * t * 0.27, s * (0.80 - t * 0.02)], [-1.35 - Math.min(1, t + 0.2) * 1.12, 0.92 + Math.min(1, t + 0.2) ** 2 * 0.27, s * 0.79], 0.055, 0.045, { ...P, k: 0.10 }); } cap([-2.44, 0.98, s * 0.78], [-2.56, 1.0, s * 0.78], 0.058, 0.040, { ...c, color: 0x6a1c14, mat: MAT.leather }); }
    cap([2.40, 0.80, s * 0.62], [2.54, 0.79, s * 0.62], 0.128, 0.120, c); b.ell('root', 2.60, 0.79, s * 0.62, 0.050, 0.098, 0.098, { ...c, color: 0x8f938c, mat: MAT.leather });
    cap([2.15, 0.655, s * 0.945], [-2.15, 0.70, s * 0.93], 0.017, 0.017, c);            // side spear
    for (const x of [1.52, -1.50]) cap([x, 0.36, s * 0.55], [x, 0.36, s * 1.2], 0.425, 0.425, cut);
    const drop = [0.02, -0.02];
    for (const [i, x] of [1.52, -1.50].entries()) {
      if (husk) continue;
      const y = 0.335 + drop[i], R = 0.335, m = { layer: 'wheel', mat: MAT.leather, color: 0x1d1c1b, k: 0.02 };
      b.tube('root', -0.105, 0.105, R, R, R, R, { ...m, x, y, z: s * 0.80, rot: [Math.PI / 2, 0, 0], round: 0.055 });
      b.tube('root', 0.02, 0.20, 0.215, 0.215, 0.225, 0.225, { ...m, x, y, z: s * 0.80, rot: [s * Math.PI / 2, 0, 0], carve: true, k: 0.01 });
      b.ell('root', x, y, s * 0.862, 0.170, 0.170, 0.034, { ...m, mat: MAT.metal, color: 0xa29c90 });
    }
  }
  // Greenhouse: solid, then hollowed, then glazed with nothing.
  const cx = pickup ? 0.30 : wagon ? -0.75 : -0.30, hl = pickup ? 0.62 : wagon ? 1.45 : 0.98;
  box(cx, 1.16, 0, hl, 0.29, 0.66, 0.17, { ...P, k: 0.11 }); if (!pickup) box(cx - 0.05, 1.10, 0, hl + 0.10, 0.12, 0.70, 0.10);
  box(cx, 1.03, 0, hl - 0.10, 0.36, 0.60, 0.12, cut); box(cx, 1.185, 0, hl - 0.24, 0.150, 1.1, 0.05, cut); box(cx, 1.185, 0, hl + 0.5, 0.150, 0.50, 0.06, cut);
  for (const s of [1, -1]) if (hl > 0.8) cap([cx - 0.04, 0.98, s * 0.665], [cx - 0.10, 1.40, s * 0.60], 0.035, 0.032, { ...P, k: 0.03 });
  if (pickup) { box(-1.38, 0.96, 0, 1.02, 0.15, 0.80, 0.05); box(-1.38, 1.05, 0, 0.94, 0.26, 0.70, 0.04, cut); }
  if (husk) { box(1.55, 0.95, 0, 0.72, 0.16, 0.52, 0.05, cut); box(1.45, 0.72, 0, 0.42, 0.17, 0.28, 0.08, { ...P, layer: 'seat', color: 0x3a2f28 }); } else {
    box(cx + 0.22, 0.86, 0, 0.24, 0.10, 0.56, 0.07, { layer: 'seat', mat: MAT.leather, color: 0x5c3a2c, k: 0.03 }); box(cx - 0.02, 1.02, 0, 0.09, 0.20, 0.56, 0.07, { layer: 'seat', mat: MAT.leather, color: 0x5c3a2c, k: 0.03 }, [0, 0, 0.16]);
    if (!pickup) { box(cx - 0.62, 0.86, 0, 0.24, 0.10, 0.56, 0.07, { layer: 'seat', mat: MAT.leather, color: 0x5c3a2c, k: 0.03 }); }
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, e = ((i + 1) / 12) * 6.283; cap([cx + 0.52, 1.03 + Math.cos(a) * 0.17, -0.30 + Math.sin(a) * 0.17], [cx + 0.52, 1.03 + Math.cos(e) * 0.17, -0.30 + Math.sin(e) * 0.17], 0.014, 0.014, { ...c, color: 0x2a2622, mat: MAT.leather }); }
  }
  // The face: a wide chrome mouth, a bumper with overriders, a hood ornament.
  box(2.45, 0.60, 0, 0.12, 0.125, 0.50, 0.04, cut);
  for (let i = 0; i < 4; i++) cap([2.43, 0.515 + i * 0.056, -0.50], [2.43, 0.515 + i * 0.056, 0.50], 0.0135, 0.0135, c);
  for (const x of [2.56, -2.56]) { cap([x, 0.40, -0.80], [x, 0.40, 0.80], 0.066, 0.066, c); cap([x * 0.985, 0.41, 0.80], [x * 0.90, 0.43, 0.92], 0.062, 0.048, c); cap([x * 0.985, 0.41, -0.80], [x * 0.90, 0.43, -0.92], 0.062, 0.048, c); for (const s of [1, -1]) cap([x * 1.012, 0.32, s * 0.40], [x * 1.012, 0.52, s * 0.40], 0.045, 0.032, c); }
  cap([1.95, 0.955, 0], [2.36, 0.915, 0], 0.024, 0.010, c);
  return b.data();
}

const FLEET = [['sedan', 0x7fa9a2], ['sedan', 0x9c3a2c], ['wagon', 0xc9bd98], ['pickup', 0x6d7752], ['husk', 0x6a4a38], ['sedan', 0xb8a878]];

/** Kick off at boot; resolves to `[{ levels }]` for a `LodField`. */
export async function sculptCarFleet() {
  const pool = new SculptPool(3);
  const out = await Promise.all(FLEET.map(async ([kind, paint]) => {
    const lods = await pool.run(sculptCar(kind, paint), [1, 2.1]);
    const geos = lods.map((l) => {
      // Split by surface class so chrome, rubber and paint get real materials.
      const bins = { metal: [], fabric: [] };
      for (let i = 0; i < l.idx.length; i += 3) (l.sur[l.idx[i] * 2] === MAT.metal ? bins.metal : bins.fabric).push(l.idx[i], l.idx[i + 1], l.idx[i + 2]);
      const m = new Map();
      for (const [id, idx] of Object.entries(bins)) {
        if (!idx.length) continue;
        const map = new Map(), pos = [], nor = [], col = [], uv = [], ix = [];
        for (const v of idx) {
          let n = map.get(v);
          if (n === undefined) {
            n = map.size; map.set(v, n);
            const x = l.pos[v * 3], y = l.pos[v * 3 + 1], z = l.pos[v * 3 + 2], a = l.nor[v * 3], b = l.nor[v * 3 + 1], c = l.nor[v * 3 + 2], ao = l.sur[v * 2 + 1];
            pos.push(x, y, z); nor.push(a, b, c);
            const k = (0.35 + 0.65 * ao) * (0.72 + 0.28 * Math.min(1, y / 0.6)) * 1.25;
            col.push(l.col[v * 3] * k, l.col[v * 3 + 1] * k, l.col[v * 3 + 2] * k);
            const A = Math.abs(a), B = Math.abs(b), C = Math.abs(c);
            if (B >= A && B >= C) uv.push(x, z); else if (A >= C) uv.push(z, y); else uv.push(x, y);
          }
          ix.push(n);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
        m.set(id, g);
      }
      return m;
    });
    return { levels: [{ geos: geos[0], far: 42, shadow: true }, { geos: geos[1], far: 420, shadow: true }] };
  }));
  pool.close();
  return out;
}

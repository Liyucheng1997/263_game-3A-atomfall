import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Wireframe-era item previews.
 *
 * These are built for one job: to be rendered into a 256px target, posterised
 * to seven levels by the CRT shader, and slowly rotated. That means silhouette
 * is everything and surface detail is wasted — so each is a handful of blocks
 * and cylinders chosen to read at a glance from its outline alone.
 *
 * Everything is authored to fit roughly inside a unit sphere at the origin so
 * the preview camera never has to re-frame.
 */

const P = (geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sc = 1) => {
  const m = new THREE.Matrix4();
  m.makeRotationFromEuler(new THREE.Euler(rx, ry, rz));
  m.scale(new THREE.Vector3(sc, sc, sc));
  m.setPosition(x, y, z);
  return geo.applyMatrix4(m);
};
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 10) => new THREE.CylinderGeometry(rt, rb, h, s);
const tube = (rt, rb, h, s = 10) => new THREE.CylinderGeometry(rt, rb, h, s, 1, true);

const BUILDERS = {
  pistol: () => [
    P(box(0.90, 0.16, 0.13), 0.10, 0.20, 0),                       // slide
    P(box(0.72, 0.10, 0.10), 0.06, 0.06, 0),                       // frame
    P(cyl(0.045, 0.045, 0.55, 8), 0.46, 0.14, 0, 0, 0, Math.PI / 2), // barrel
    P(box(0.20, 0.46, 0.11), -0.24, -0.20, 0, 0, 0, -0.22),        // grip
    P(box(0.16, 0.05, 0.07), -0.06, -0.10, 0),                     // trigger guard top
    P(cyl(0.10, 0.10, 0.06, 12), -0.05, -0.16, 0, Math.PI / 2, 0, 0),
    P(box(0.06, 0.07, 0.05), 0.50, 0.30, 0),                       // front sight
    P(box(0.06, 0.08, 0.10), -0.22, 0.30, 0),                      // rear sight
  ],
  rifle: () => [
    P(box(1.60, 0.11, 0.11), 0.10, 0.10, 0),                       // receiver
    P(cyl(0.038, 0.042, 0.95, 8), 0.72, 0.12, 0, 0, 0, Math.PI / 2),
    P(box(0.62, 0.20, 0.13), -0.62, 0.02, 0, 0, 0, 0.10),          // stock
    P(box(0.24, 0.30, 0.12), -0.34, -0.14, 0, 0, 0, -0.15),        // grip
    P(box(0.40, 0.13, 0.14), 0.36, 0.02, 0),                       // handguard
    P(cyl(0.055, 0.055, 0.34, 8), 0.20, 0.24, 0, Math.PI / 2, 0, 0), // scope
    P(box(0.05, 0.10, 0.05), 0.08, 0.18, 0),
    P(box(0.05, 0.10, 0.05), 0.34, 0.18, 0),
    P(cyl(0.030, 0.030, 0.22, 6), 0.02, 0.02, 0.10, Math.PI / 2, 0.5, 0), // bolt handle
  ],
  smg: () => [
    P(box(1.00, 0.20, 0.18), 0, 0.14, 0),
    P(cyl(0.045, 0.045, 0.42, 8), 0.62, 0.16, 0, 0, 0, Math.PI / 2),
    P(box(0.14, 0.52, 0.10), -0.10, -0.22, 0),                     // magazine
    P(box(0.16, 0.26, 0.10), -0.36, -0.06, 0, 0, 0, -0.2),
    P(cyl(0.02, 0.02, 0.55, 6), -0.62, 0.14, 0, 0, 0, Math.PI / 2), // wire stock
    P(box(0.05, 0.16, 0.05), -0.86, 0.06, 0),
  ],
  laser: () => [
    P(box(0.70, 0.26, 0.22), 0.02, 0.16, 0),
    P(tube(0.10, 0.10, 0.46, 12), 0.48, 0.18, 0, 0, 0, Math.PI / 2),
    P(cyl(0.13, 0.09, 0.10, 12), 0.30, 0.18, 0, 0, 0, Math.PI / 2),
    P(cyl(0.11, 0.11, 0.26, 12), -0.02, 0.36, 0, 0, 0, Math.PI / 2), // capacitor
    P(box(0.18, 0.42, 0.12), -0.24, -0.14, 0, 0, 0, -0.18),
    P(box(0.10, 0.10, 0.24), 0.02, 0.02, 0),
  ],
  wrench: () => [
    P(cyl(0.055, 0.075, 1.30, 8), 0, -0.12, 0),
    P(box(0.34, 0.14, 0.11), 0.06, 0.58, 0),
    P(box(0.12, 0.30, 0.11), 0.20, 0.72, 0),
    P(box(0.30, 0.11, 0.11), -0.04, 0.40, 0, 0, 0, 0.3),
    P(cyl(0.08, 0.08, 0.13, 8), 0.02, 0.50, 0, Math.PI / 2, 0, 0),
  ],
  suit: () => [
    P(box(0.62, 0.72, 0.28), 0, 0.28, 0),
    P(box(0.18, 0.62, 0.18), -0.38, 0.22, 0, 0, 0, 0.18),
    P(box(0.18, 0.62, 0.18), 0.38, 0.22, 0, 0, 0, -0.18),
    P(box(0.24, 0.62, 0.22), -0.16, -0.42, 0),
    P(box(0.24, 0.62, 0.22), 0.16, -0.42, 0),
    P(box(0.66, 0.10, 0.30), 0, -0.06, 0),                          // belt
    P(cyl(0.12, 0.12, 0.10, 10), 0, 0.66, 0),                       // collar
  ],
  armor: () => [
    P(box(0.70, 0.62, 0.36), 0, 0.10, 0),
    P(box(0.24, 0.22, 0.40), -0.44, 0.30, 0, 0, 0, 0.4),            // pauldrons
    P(box(0.24, 0.22, 0.40), 0.44, 0.30, 0, 0, 0, -0.4),
    P(box(0.76, 0.12, 0.38), 0, -0.26, 0),
    P(box(0.20, 0.26, 0.10), 0.10, 0.14, 0.20),                     // pouch
    P(cyl(0.10, 0.10, 0.06, 8), -0.18, 0.20, 0.19, Math.PI / 2, 0, 0),
  ],
  helmet: () => [
    P(new THREE.SphereGeometry(0.52, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), 0, 0.06, 0),
    P(tube(0.54, 0.60, 0.16, 14), 0, -0.06, 0),
    P(box(0.66, 0.16, 0.10), 0, 0.14, 0.46),                        // visor slot
    P(box(0.10, 0.24, 0.10), -0.50, -0.12, 0),                      // chinstrap lug
    P(box(0.10, 0.24, 0.10), 0.50, -0.12, 0),
  ],
  goggles: () => [
    P(cyl(0.28, 0.28, 0.20, 14), -0.30, 0, 0, Math.PI / 2, 0, 0),
    P(cyl(0.28, 0.28, 0.20, 14), 0.30, 0, 0, Math.PI / 2, 0, 0),
    P(box(0.34, 0.14, 0.14), 0, 0, 0),
    P(box(0.26, 0.10, 0.06), -0.62, 0.06, 0, 0, 0, 0.3),
    P(box(0.26, 0.10, 0.06), 0.62, 0.06, 0, 0, 0, -0.3),
  ],
  stimpak: () => [
    P(tube(0.14, 0.14, 0.78, 12), 0, 0.02, 0),
    P(cyl(0.16, 0.16, 0.10, 12), 0, 0.44, 0),
    P(cyl(0.09, 0.09, 0.22, 10), 0, -0.48, 0),
    P(cyl(0.02, 0.02, 0.30, 6), 0, -0.72, 0),                       // needle
    P(box(0.30, 0.06, 0.06), 0, 0.50, 0),                           // plunger bar
    P(cyl(0.05, 0.05, 0.18, 8), 0, 0.60, 0),
  ],
  radaway: () => [
    P(box(0.46, 0.72, 0.20), 0, 0.10, 0),
    P(cyl(0.05, 0.05, 0.30, 8), 0.0, -0.52, 0),
    P(box(0.14, 0.10, 0.10), 0, -0.72, 0),
    P(cyl(0.06, 0.06, 0.08, 8), 0, 0.50, 0),
  ],
  pills: () => [
    P(cyl(0.34, 0.34, 0.52, 14), 0, 0, 0),
    P(cyl(0.28, 0.36, 0.14, 14), 0, 0.32, 0),
    P(box(0.44, 0.26, 0.02), 0, -0.02, 0.35),
  ],
  bottle: () => [
    P(cyl(0.26, 0.30, 0.62, 14), 0, -0.16, 0),
    P(cyl(0.12, 0.26, 0.24, 14), 0, 0.26, 0),
    P(cyl(0.11, 0.11, 0.22, 12), 0, 0.46, 0),
    P(cyl(0.14, 0.14, 0.08, 12), 0, 0.60, 0),
    P(new THREE.TorusGeometry(0.29, 0.03, 5, 14), 0, -0.02, 0, Math.PI / 2, 0, 0),
  ],
  fruit: () => [
    P(new THREE.SphereGeometry(0.42, 12, 9), -0.14, -0.06, 0),
    P(new THREE.SphereGeometry(0.34, 12, 9), 0.26, 0.10, 0.06),
    P(cyl(0.03, 0.05, 0.28, 6), 0.0, 0.44, 0, 0, 0, -0.25),
    P(box(0.26, 0.03, 0.14), 0.16, 0.52, 0, 0, 0.4, 0.2),
  ],
  ammo: () => {
    const g = [];
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 0.22;
      const y = (i % 2) * 0.06;
      g.push(P(cyl(0.085, 0.095, 0.46, 10), x, y, 0));
      g.push(P(cyl(0.055, 0.085, 0.20, 10), x, y + 0.30, 0));
      g.push(P(cyl(0.105, 0.105, 0.06, 10), x, y - 0.24, 0));
    }
    return g;
  },
  shell: () => {
    const g = [];
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.26;
      g.push(P(cyl(0.11, 0.11, 0.46, 10), x, 0.06, 0));
      g.push(P(cyl(0.12, 0.12, 0.16, 10), x, -0.22, 0));
    }
    return g;
  },
  cell: () => [
    P(box(0.44, 0.62, 0.44), 0, 0, 0),
    P(cyl(0.14, 0.14, 0.14, 10), 0, 0.36, 0),
    P(box(0.50, 0.08, 0.50), 0, -0.28, 0),
    P(box(0.10, 0.10, 0.52), 0.16, 0.20, 0),
  ],
  pin: () => [
    P(cyl(0.018, 0.018, 1.10, 6), -0.04, 0, 0),
    P(cyl(0.018, 0.018, 0.96, 6), 0.04, 0.04, 0, 0, 0, 0.04),
    P(new THREE.TorusGeometry(0.05, 0.018, 5, 10), 0, 0.56, 0, 0, Math.PI / 2, 0),
  ],
  holotape: () => [
    P(box(0.86, 0.62, 0.14), 0, 0, 0),
    P(tube(0.16, 0.16, 0.16, 12), -0.20, 0.06, 0, Math.PI / 2, 0, 0),
    P(tube(0.16, 0.16, 0.16, 12), 0.20, 0.06, 0, Math.PI / 2, 0, 0),
    P(box(0.60, 0.10, 0.16), 0, -0.24, 0),
    P(box(0.70, 0.16, 0.02), 0, 0.24, 0.08),
  ],
  stealthboy: () => [
    P(box(0.52, 0.34, 0.34), 0, 0.10, 0),
    P(tube(0.30, 0.30, 0.42, 14), 0, -0.14, 0, Math.PI / 2, 0, Math.PI / 2),
    P(cyl(0.10, 0.10, 0.16, 10), 0.20, 0.34, 0),
    P(box(0.16, 0.16, 0.40), -0.22, 0.14, 0),
  ],
  key: () => [
    P(cyl(0.03, 0.03, 0.86, 8), 0, -0.06, 0),
    P(new THREE.TorusGeometry(0.19, 0.045, 6, 14), 0, 0.48, 0),
    P(box(0.14, 0.10, 0.04), 0.07, -0.34, 0),
    P(box(0.14, 0.10, 0.04), 0.07, -0.16, 0),
  ],
  can: () => [
    P(tube(0.32, 0.32, 0.72, 14), 0, 0, 0),
    P(cyl(0.34, 0.32, 0.06, 14), 0, 0.36, 0),
    P(cyl(0.32, 0.34, 0.06, 14), 0, -0.36, 0),
    P(box(0.02, 0.44, 0.62), 0, 0, 0),
  ],
  fan: () => [
    P(cyl(0.44, 0.44, 0.10, 16), 0, 0.18, 0, Math.PI / 2, 0, 0),
    P(new THREE.TorusGeometry(0.44, 0.04, 6, 18), 0, 0.18, 0),
    P(box(0.34, 0.06, 0.03), 0, 0.18, 0.06, 0, 0, 0.5),
    P(box(0.34, 0.06, 0.03), 0, 0.18, 0.06, 0, 0, 2.6),
    P(box(0.34, 0.06, 0.03), 0, 0.18, 0.06, 0, 0, 4.7),
    P(cyl(0.05, 0.05, 0.44, 8), 0, -0.24, 0),
    P(cyl(0.34, 0.36, 0.08, 14), 0, -0.48, 0),
  ],
  tape: () => [
    P(tube(0.42, 0.42, 0.40, 16), 0, 0, 0, Math.PI / 2, 0, 0),
    P(tube(0.20, 0.20, 0.42, 12), 0, 0, 0, Math.PI / 2, 0, 0),
    P(box(0.30, 0.02, 0.38), 0.44, -0.20, 0, 0, 0, 0.2),
  ],
  gear: () => {
    const g = [P(cyl(0.34, 0.34, 0.18, 16), 0, 0, 0, Math.PI / 2, 0, 0)];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      g.push(P(box(0.13, 0.13, 0.18), Math.cos(a) * 0.40, Math.sin(a) * 0.40, 0, 0, 0, a));
    }
    g.push(P(cyl(0.11, 0.11, 0.24, 10), 0, 0, 0, Math.PI / 2, 0, 0));
    return g;
  },
  circuit: () => {
    const g = [P(box(0.92, 0.04, 0.66), 0, 0, 0)];
    const spots = [[-0.28, 0.14], [0.02, -0.12], [0.30, 0.18], [-0.10, 0.22], [0.26, -0.18]];
    for (const [x, z] of spots) g.push(P(box(0.16, 0.10, 0.12), x, 0.07, z));
    for (let i = 0; i < 6; i++) g.push(P(cyl(0.03, 0.03, 0.14, 6), -0.40 + i * 0.16, 0.09, -0.26));
    return g;
  },
  crate: () => [
    P(box(0.90, 0.62, 0.62), 0, 0, 0),
    P(box(0.94, 0.08, 0.08), 0, 0.28, 0.28),
    P(box(0.94, 0.08, 0.08), 0, -0.28, 0.28),
    P(box(0.08, 0.66, 0.08), -0.42, 0, 0.28),
    P(box(0.08, 0.66, 0.08), 0.42, 0, 0.28),
  ],
};

/** Categories map onto a default silhouette when an item names no mesh. */
const CATEGORY_FALLBACK = {
  weapons: 'pistol', apparel: 'armor', aid: 'stimpak',
  ammo: 'ammo', misc: 'holotape', junk: 'crate',
};

const cache = new Map();

/**
 * @returns {THREE.BufferGeometry} cached, shared. Never mutate the result.
 */
export function itemGeometry(meshId, category) {
  const key = BUILDERS[meshId] ? meshId : (CATEGORY_FALLBACK[category] ?? 'crate');
  let g = cache.get(key);
  if (!g) {
    const parts = BUILDERS[key]();
    g = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    g.computeVertexNormals();
    g.computeBoundingSphere();
    cache.set(key, g);
  }
  return g;
}

export function disposeItemGeometries() {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}

import * as THREE from 'three';

/**
 * Prop geometry — terminals, cabinets, the wellhead, the quarry stair head.
 *
 * Everything here is merged down to one draw call per object and disposed on
 * teardown.
 *
 * **Bodies are not built here.** This file used to carry `buildFigure()`, a
 * merged blocky humanoid used as a stand-in speaker; it has been deleted.
 * Speakers are real ENTITIES rigs spawned through `entities.spawnNpc()` — see
 * `DialogueModule._buildSpeakers` and the archetype table in the README.
 */

/** Non-indexed position/normal/uv merge, so we don't pull in an addon. */
function mergeParts(parts) {
  let vCount = 0;
  const prepared = parts.map(({ geo, matrix }) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.uv) {
      const n = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    vCount += g.attributes.position.count;
    geo.dispose();
    return g;
  });

  const pos = new Float32Array(vCount * 3);
  const nrm = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  let o3 = 0, o2 = 0;
  for (const g of prepared) {
    pos.set(g.attributes.position.array, o3);
    nrm.set(g.attributes.normal.array, o3);
    uv.set(g.attributes.uv.array, o2);
    o3 += g.attributes.position.count * 3;
    o2 += g.attributes.position.count * 2;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

const M = (x, y, z, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1)
  );

export function buildTerminalBody() {
  const parts = [];
  parts.push({ geo: new THREE.BoxGeometry(0.9, 0.72, 0.6), matrix: M(0, 0.36, 0) });
  parts.push({ geo: new THREE.BoxGeometry(0.82, 0.5, 0.52), matrix: M(0, 0.95, -0.04, -0.24, 0, 0) });
  parts.push({ geo: new THREE.BoxGeometry(0.86, 0.06, 0.3), matrix: M(0, 0.75, 0.24, -0.18, 0, 0) });
  parts.push({ geo: new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8), matrix: M(-0.3, 1.24, -0.16) });
  parts.push({ geo: new THREE.CylinderGeometry(0.05, 0.05, 0.16, 8), matrix: M(0.3, 1.24, -0.16) });
  return mergeParts(parts);
}

/**
 * A locked steel utility locker — the thing three of the content's locks hang
 * off. Not a box: a plinth, a body with a lipped lid, a recessed door panel
 * with two barrel hinges and a lever handle, and a louvre vent, so it reads as
 * a piece of 1950s municipal equipment from across the valley instead of an
 * olive slab. Still merges to a single draw call.
 */
export function buildCabinet() {
  const parts = [];
  // plinth, set back so the body overhangs and casts a shadow line
  parts.push({ geo: new THREE.BoxGeometry(1.02, 0.11, 0.58), matrix: M(0, 0.055, 0) });
  parts.push({ geo: new THREE.BoxGeometry(1.10, 0.70, 0.66), matrix: M(0, 0.46, 0) });
  // lipped lid with a shallow dome — every appliance in 1957 had a crown
  parts.push({ geo: new THREE.BoxGeometry(1.18, 0.06, 0.74), matrix: M(0, 0.83, 0) });
  parts.push({ geo: new THREE.CylinderGeometry(0.30, 0.34, 0.08, 16), matrix: M(0, 0.885, 0) });
  // recessed door panel
  parts.push({ geo: new THREE.BoxGeometry(0.84, 0.52, 0.05), matrix: M(0, 0.47, 0.335) });
  parts.push({ geo: new THREE.BoxGeometry(0.74, 0.42, 0.04), matrix: M(0, 0.47, 0.355) });
  // barrel hinges down one edge
  for (const y of [0.24, 0.68]) {
    parts.push({ geo: new THREE.CylinderGeometry(0.045, 0.045, 0.15, 8), matrix: M(-0.45, y, 0.30) });
  }
  // lever handle and escutcheon
  parts.push({ geo: new THREE.CylinderGeometry(0.07, 0.07, 0.05, 12), matrix: M(0.32, 0.47, 0.36, Math.PI / 2, 0, 0) });
  parts.push({ geo: new THREE.BoxGeometry(0.05, 0.20, 0.05), matrix: M(0.32, 0.39, 0.40, 0, 0, 0.25) });
  // louvre vent, four slats
  for (let i = 0; i < 4; i++) {
    parts.push({
      geo: new THREE.BoxGeometry(0.40, 0.028, 0.05),
      matrix: M(-0.18, 0.62 + i * 0.05, 0.365, 0.32, 0, 0),
    });
  }
  // feet
  for (const x of [-0.42, 0.42]) {
    for (const z of [-0.22, 0.22]) {
      parts.push({ geo: new THREE.CylinderGeometry(0.05, 0.06, 0.06, 8), matrix: M(x, 0.03, z) });
    }
  }
  return mergeParts(parts);
}

export function buildWellhead() {
  const parts = [];
  parts.push({ geo: new THREE.CylinderGeometry(0.16, 0.2, 1.25, 12), matrix: M(0, 0.62, 0) });
  parts.push({ geo: new THREE.CylinderGeometry(0.28, 0.28, 0.1, 14), matrix: M(0, 1.24, 0) });
  parts.push({ geo: new THREE.TorusGeometry(0.19, 0.035, 6, 16), matrix: M(0, 1.36, 0, Math.PI / 2, 0, 0) });
  parts.push({ geo: new THREE.CylinderGeometry(0.05, 0.05, 0.34, 8), matrix: M(0.2, 0.9, 0, 0, 0, Math.PI / 2) });
  return mergeParts(parts);
}

export function buildStairHead() {
  const parts = [];
  parts.push({ geo: new THREE.BoxGeometry(2.2, 0.22, 2.2), matrix: M(0, 0.11, 0) });
  parts.push({ geo: new THREE.BoxGeometry(0.14, 1.15, 0.14), matrix: M(-0.95, 0.68, -0.95) });
  parts.push({ geo: new THREE.BoxGeometry(0.14, 1.15, 0.14), matrix: M(0.95, 0.68, -0.95) });
  parts.push({ geo: new THREE.BoxGeometry(2.1, 0.1, 0.1), matrix: M(0, 1.2, -0.95) });
  return mergeParts(parts);
}

export { mergeParts };

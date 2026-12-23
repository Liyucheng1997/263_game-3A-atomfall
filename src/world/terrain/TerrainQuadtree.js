import * as THREE from 'three';
import { MAP_SIZE } from './Layout.js';
import { HM_HALF } from './HeightField.js';

/**
 * Chunked terrain with quadtree LOD.
 *
 * A node is always tessellated at `NODE_RES` quads regardless of its footprint,
 * so a 50 m leaf next to the player has 1.5 m vertices (exactly the heightmap
 * spacing) while an 800 m node on the horizon has 25 m vertices for the same
 * 2k triangles. Selection is a straight recursive descent on box distance,
 * which keeps the node count around 40-70 after frustum culling.
 *
 * **Seams.** Neighbouring nodes at different levels sample the shared edge at
 * different rates, so the edge heights disagree by up to a few centimetres.
 * Rather than re-index for transition strips every frame, each node carries a
 * skirt: a vertical apron dropped from its border, shaded with the border
 * normal so it is invisible, wide enough to cover any possible disagreement.
 * Normals come from `HeightField.normalAt` (finite differences on the source
 * array), so they are identical across a seam at every LOD — which is what
 * actually makes the join disappear, since a lighting discontinuity reads far
 * more strongly than a sub-centimetre geometric one.
 *
 * Node meshes are built lazily with a per-frame budget and cached LRU. The
 * visible set is only swapped once every node it needs is resident, so the
 * player never sees a hole while a chunk streams in.
 */

export const QUADTREE_TUNING = {
  // Bigger nodes, more quads each: same triangle budget, a third fewer draw
  // calls than a 32-quad node at the same split distance.
  nodeRes: 40,          // quads per side, every level
  maxLevel: 5,          // root 1600 m -> leaf 50 m
  splitFactor: 1.18,    // subdivide while boxDistance < size * this
  viewDistance: 1750,   // metres; beyond this a node is dropped entirely
  buildBudget: 3,       // node meshes built per frame
  cacheSize: 190,
  // Skirt depth = cell * this + 0.4. Kept short: a deep apron is a tall
  // vertical polygon whose triplanar UVs barely change down its length, which
  // reads as vertical smearing wherever it pokes into view.
  skirtBias: 1.05,
  // Terrain nodes up to this footprint cast shadows. At 110 m no hill could
  // ever shadow the valley below it. 240 covers the near and middle field of
  // the fitted cascade without submitting half the map to the shadow pass —
  // every caster is a second draw call, and the shadow pass was doubling the
  // frame's call count.
  shadowSize: 240,
};

let _nextId = 1;

class Node {
  constructor(level, x0, z0, size) {
    this.id = _nextId++;
    this.level = level;
    this.x0 = x0;
    this.z0 = z0;
    this.size = size;
    this.cx = x0 + size * 0.5;
    this.cz = z0 + size * 0.5;
    this.children = null;
    this.mesh = null;
    this.lastUsed = 0;
  }

  ensureChildren() {
    if (this.children) return this.children;
    const h = this.size * 0.5;
    this.children = [
      new Node(this.level + 1, this.x0, this.z0, h),
      new Node(this.level + 1, this.x0 + h, this.z0, h),
      new Node(this.level + 1, this.x0, this.z0 + h, h),
      new Node(this.level + 1, this.x0 + h, this.z0 + h, h),
    ];
    return this.children;
  }

  /** Distance from a point to this node's XZ footprint (0 if inside). */
  boxDist(px, pz) {
    const dx = Math.max(this.x0 - px, 0, px - (this.x0 + this.size));
    const dz = Math.max(this.z0 - pz, 0, pz - (this.z0 + this.size));
    return Math.hypot(dx, dz);
  }
}

/** Grid + double-wound skirt indices. Identical for every node, built once. */
function buildIndex(res) {
  const w = res + 1;
  const grid = w * w;
  const tris = res * res * 2 + res * 4 * 4;    // skirt quads are double-wound
  const idx = new Uint16Array(tris * 3);
  let p = 0;
  for (let j = 0; j < res; j++) {
    for (let i = 0; i < res; i++) {
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
      idx[p++] = a; idx[p++] = c; idx[p++] = b;
      idx[p++] = b; idx[p++] = c; idx[p++] = d;
    }
  }
  // Skirt vertex blocks: south (j=0), north (j=res), west (i=0), east (i=res).
  const sBase = grid;
  const edges = [
    { g: (k) => k, s: (k) => sBase + k },                       // south
    { g: (k) => res * w + k, s: (k) => sBase + w + k },         // north
    { g: (k) => k * w, s: (k) => sBase + 2 * w + k },           // west
    { g: (k) => k * w + res, s: (k) => sBase + 3 * w + k },     // east
  ];
  for (const e of edges) {
    for (let k = 0; k < res; k++) {
      const g0 = e.g(k), g1 = e.g(k + 1);
      const s0 = e.s(k), s1 = e.s(k + 1);
      // Both windings — the apron must be opaque from either side, and its
      // vertices carry the surface normal so it shades like the ground.
      idx[p++] = g0; idx[p++] = s0; idx[p++] = s1;
      idx[p++] = g0; idx[p++] = s1; idx[p++] = g1;
      idx[p++] = g0; idx[p++] = s1; idx[p++] = s0;
      idx[p++] = g0; idx[p++] = g1; idx[p++] = s1;
    }
  }
  return new THREE.BufferAttribute(idx, 1);
}

export class TerrainQuadtree {
  /**
   * @param {import('./HeightField.js').HeightField} hf
   * @param {THREE.Material} material
   */
  constructor(hf, material) {
    this.hf = hf;
    this.material = material;
    this.res = QUADTREE_TUNING.nodeRes;
    this.index = buildIndex(this.res);

    this.group = new THREE.Group();
    this.group.name = 'world:terrain';
    this.group.matrixAutoUpdate = false;

    this.root = new Node(0, -HM_HALF, -HM_HALF, MAP_SIZE);
    this.cache = new Map();          // key -> Node (nodes holding a mesh)
    this.visible = [];
    this.pending = [];
    this._selection = [];
    this._frame = 0;
    this._n = new THREE.Vector3();
    this.stats = { nodes: 0, triangles: 0, builds: 0 };
  }

  key(node) { return `${node.level}:${node.x0}:${node.z0}`; }

  // ------------------------------------------------------------------ build

  _buildMesh(node) {
    const res = this.res;
    const w = res + 1;
    const grid = w * w;
    const skirt = 4 * w;
    const total = grid + skirt;
    const cell = node.size / res;

    const pos = new Float32Array(total * 3);
    const nrm = new Float32Array(total * 3);
    const col = new Float32Array(total * 3);
    const hf = this.hf;
    const n = this._n;

    let minY = Infinity, maxY = -Infinity;
    const skirtDepth = cell * QUADTREE_TUNING.skirtBias + 0.4;
    const aoR = Math.max(6, cell * 2.2);

    for (let j = 0; j < w; j++) {
      const lz = j * cell;
      const wz = node.z0 + lz;
      for (let i = 0; i < w; i++) {
        const lx = i * cell;
        const wx = node.x0 + lx;
        const y = hf.heightAt(wx, wz);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        const k = (j * w + i) * 3;
        pos[k] = lx; pos[k + 1] = y; pos[k + 2] = lz;
        hf.normalAt(wx, wz, n);
        nrm[k] = n.x; nrm[k + 1] = n.y; nrm[k + 2] = n.z;

        // Baked large-scale cavity occlusion: compare against the local mean.
        // Gullies, the riverbed and the crater bowl darken; ridges catch light.
        const mean = 0.25 * (
          hf.heightAt(wx - aoR, wz) + hf.heightAt(wx + aoR, wz) +
          hf.heightAt(wx, wz - aoR) + hf.heightAt(wx, wz + aoR)
        );
        const conc = (y - mean) / (aoR * 0.5);
        const ao = Math.min(1.05, Math.max(0.70, 0.92 + conc * 0.34));
        col[k] = ao; col[k + 1] = ao; col[k + 2] = ao;
      }
    }

    // Skirt vertices: copy the border vertex, drop it, keep its normal/colour.
    const edges = [
      (k) => k,                 // south j=0
      (k) => res * w + k,       // north j=res
      (k) => k * w,             // west i=0
      (k) => k * w + res,       // east i=res
    ];
    let sp = grid;
    for (let e = 0; e < 4; e++) {
      for (let k = 0; k < w; k++) {
        const src = edges[e](k) * 3;
        const dst = sp * 3;
        pos[dst] = pos[src];
        pos[dst + 1] = pos[src + 1] - skirtDepth;
        pos[dst + 2] = pos[src + 2];
        nrm[dst] = nrm[src]; nrm[dst + 1] = nrm[src + 1]; nrm[dst + 2] = nrm[src + 2];
        col[dst] = col[src] * 0.9; col[dst + 1] = col[src + 1] * 0.9; col[dst + 2] = col[src + 2] * 0.9;
        sp++;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(this.index);

    const cxLocal = node.size * 0.5;
    const cyLocal = (minY + maxY) * 0.5;
    // To the CORNER of the tile. Measured to the edge, the sphere missed the
    // corners and the ground under the player's feet could be culled.
    const half = Math.hypot(node.size * Math.SQRT1_2, (maxY - minY) * 0.5 + skirtDepth);
    geo.boundingSphere = new THREE.Sphere(
      new THREE.Vector3(cxLocal, cyLocal, cxLocal),
      half * 1.02 + 1
    );
    geo.boundingBox = new THREE.Box3(
      new THREE.Vector3(0, minY - skirtDepth, 0),
      new THREE.Vector3(node.size, maxY, node.size)
    );

    const mesh = new THREE.Mesh(geo, this.material);
    mesh.position.set(node.x0, 0, node.z0);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.receiveShadow = true;
    mesh.castShadow = node.size <= QUADTREE_TUNING.shadowSize;
    mesh.visible = false;
    mesh.name = `terrain:${this.key(node)}`;
    mesh.userData.node = node;

    node.mesh = mesh;
    node.minY = minY;
    node.maxY = maxY;
    this.group.add(mesh);
    this.cache.set(this.key(node), node);
    this.stats.builds++;
    return mesh;
  }

  _evict() {
    const max = QUADTREE_TUNING.cacheSize;
    if (this.cache.size <= max) return;
    const entries = [...this.cache.values()].sort((a, b) => a.lastUsed - b.lastUsed);
    let over = this.cache.size - max;
    for (const node of entries) {
      if (over <= 0) break;
      if (node.mesh?.visible) continue;
      if (this._frame - node.lastUsed < 120) continue;
      this.group.remove(node.mesh);
      // The index buffer is shared by every node — detach before disposing so
      // three does not free a GPU buffer the rest of the terrain still uses.
      node.mesh.geometry.index = null;
      node.mesh.geometry.dispose();
      node.mesh = null;
      this.cache.delete(this.key(node));
      over--;
    }
  }

  // -------------------------------------------------------------- selection

  _select(node, px, pz, out) {
    const d = node.boxDist(px, pz);
    if (d > QUADTREE_TUNING.viewDistance) return;
    if (node.level < QUADTREE_TUNING.maxLevel && d < node.size * QUADTREE_TUNING.splitFactor) {
      const kids = node.ensureChildren();
      for (let i = 0; i < 4; i++) this._select(kids[i], px, pz, out);
    } else {
      out.push(node);
    }
  }

  /** Force-build the selection for a position. Used once at boot. */
  async prime(px, pz, yieldFn) {
    const sel = [];
    this._select(this.root, px, pz, sel);
    let since = 0;
    for (const node of sel) {
      if (!node.mesh) this._buildMesh(node);
      node.lastUsed = this._frame;
      if (++since >= 24 && yieldFn) { since = 0; await yieldFn(); }
    }
    this._commit(sel);
  }

  _commit(sel) {
    for (const node of this.visible) if (node.mesh) node.mesh.visible = false;
    let tris = 0;
    for (const node of sel) {
      if (!node.mesh) continue;
      node.mesh.visible = true;
      node.lastUsed = this._frame;
      tris += this.res * this.res * 2;
    }
    this.visible = sel;
    this.stats.nodes = sel.length;
    this.stats.triangles = tris;
  }

  update(px, pz) {
    this._frame++;

    // Re-select on a cadence; the selection only changes when the player has
    // moved a meaningful fraction of a leaf.
    if (this.pending.length === 0) {
      if (this._lastSelX === undefined
        || Math.hypot(px - this._lastSelX, pz - this._lastSelZ) > 6
        || this._frame - (this._lastSelFrame ?? 0) > 45) {
        this._lastSelX = px; this._lastSelZ = pz; this._lastSelFrame = this._frame;
        const sel = [];
        this._select(this.root, px, pz, sel);
        const missing = sel.filter((nd) => !nd.mesh);
        if (missing.length === 0) {
          this._commit(sel);
        } else {
          this._selection = sel;
          this.pending = missing;
        }
      }
    }

    if (this.pending.length) {
      let budget = QUADTREE_TUNING.buildBudget;
      while (budget-- > 0 && this.pending.length) {
        const node = this.pending.pop();
        if (!node.mesh) this._buildMesh(node);
      }
      if (this.pending.length === 0) this._commit(this._selection);
    }

    for (const node of this.visible) node.lastUsed = this._frame;
    if ((this._frame & 63) === 0) this._evict();
  }

  dispose() {
    for (const node of this.cache.values()) {
      if (!node.mesh) continue;
      node.mesh.geometry.index = null;
      node.mesh.geometry.dispose();
      this.group.remove(node.mesh);
      node.mesh = null;
    }
    this.cache.clear();
    this.visible = [];
  }
}

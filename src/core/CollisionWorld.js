import * as THREE from 'three';

/**
 * Shared collision layer. Every module that spawns solid geometry registers it
 * here; the player controller, AI navigation and ballistics all query the same
 * structures so nothing can walk through a wall one system knows about and
 * another doesn't.
 *
 * Two representations, deliberately:
 *  - AABB list  -> cheap capsule resolution for character movement
 *  - raycast group -> precise mesh hits for bullets, VATS and interaction
 */
export class CollisionWorld {
  constructor() {
    /** @type {Array<{box: THREE.Box3, meta: object}>} */
    this.boxes = [];
    /** Meshes bullets/VATS can hit. Modules add and remove their own. */
    this.raycastGroup = new THREE.Group();
    this.raycastGroup.name = 'collision:raycast';
    this.raycastGroup.matrixAutoUpdate = false;

    this._raycaster = new THREE.Raycaster();
    this._raycaster.far = 400;

    /** @type {(x:number,z:number)=>number} */
    this._heightFn = () => 0;
    /** @type {(x:number,z:number,out:THREE.Vector3)=>THREE.Vector3} */
    this._normalFn = (x, z, out) => out.set(0, 1, 0);

    this._spatial = new Map();
    this._cellSize = 16;
    this._tmpBox = new THREE.Box3();
  }

  /** Terrain module calls this once its heightfield exists. */
  setTerrainProvider({ heightAt, normalAt }) {
    if (heightAt) this._heightFn = heightAt;
    if (normalAt) this._normalFn = normalAt;
  }

  heightAt(x, z) {
    return this._heightFn(x, z);
  }

  normalAt(x, z, out = new THREE.Vector3()) {
    return this._normalFn(x, z, out);
  }

  /** @param {THREE.Box3} box */
  addBox(box, meta = {}) {
    const entry = { box: box.clone(), meta };
    this.boxes.push(entry);
    this._index(entry);
    return entry;
  }

  /** Convenience: derive a world-space AABB from a mesh and register it. */
  addMesh(mesh, { solid = true, raycast = true, meta = {} } = {}) {
    mesh.updateWorldMatrix(true, true);
    if (solid) {
      this._tmpBox.setFromObject(mesh);
      if (!this._tmpBox.isEmpty()) this.addBox(this._tmpBox, { ...meta, mesh });
    }
    if (raycast) this.raycastGroup.add(mesh);
    return mesh;
  }

  removeBoxesFor(predicate) {
    this.boxes = this.boxes.filter((e) => !predicate(e));
    this._reindex();
  }

  _cellKey(cx, cz) {
    return cx * 73856093 ^ cz * 19349663;
  }

  _index(entry) {
    const s = this._cellSize;
    const x0 = Math.floor(entry.box.min.x / s), x1 = Math.floor(entry.box.max.x / s);
    const z0 = Math.floor(entry.box.min.z / s), z1 = Math.floor(entry.box.max.z / s);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = this._cellKey(cx, cz);
        let bucket = this._spatial.get(k);
        if (!bucket) this._spatial.set(k, (bucket = []));
        bucket.push(entry);
      }
    }
  }

  _reindex() {
    this._spatial.clear();
    for (const e of this.boxes) this._index(e);
  }

  /** Broadphase: boxes overlapping the cell(s) around a point. */
  nearby(x, z, radius = 2) {
    const s = this._cellSize;
    const out = new Set();
    const x0 = Math.floor((x - radius) / s), x1 = Math.floor((x + radius) / s);
    const z0 = Math.floor((z - radius) / s), z1 = Math.floor((z + radius) / s);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const bucket = this._spatial.get(this._cellKey(cx, cz));
        if (bucket) for (const e of bucket) out.add(e);
      }
    }
    return out;
  }

  /**
   * Push a vertical capsule out of every overlapping AABB. Mutates `pos`
   * (feet position). Returns true if anything was resolved.
   *
   * Uses axis-of-least-penetration so sliding along walls feels correct, and
   * treats shallow top overlaps as steppable ledges rather than walls.
   */
  resolveCapsule(pos, radius, height, { stepHeight = 0.55 } = {}) {
    let hit = false;
    let grounded = false;
    const minY = pos.y;
    const maxY = pos.y + height;

    for (const { box } of this.nearby(pos.x, pos.z, radius + 1)) {
      if (maxY < box.min.y || minY > box.max.y) continue;

      const cx = Math.max(box.min.x, Math.min(pos.x, box.max.x));
      const cz = Math.max(box.min.z, Math.min(pos.z, box.max.z));
      const dx = pos.x - cx;
      const dz = pos.z - cz;
      const distSq = dx * dx + dz * dz;
      if (distSq >= radius * radius) continue;

      // Standing on top of it?
      const topGap = box.max.y - minY;
      if (topGap > 0 && topGap <= stepHeight) {
        pos.y = box.max.y;
        grounded = true;
        hit = true;
        continue;
      }

      const dist = Math.sqrt(distSq);
      if (dist > 1e-5) {
        const push = (radius - dist) / dist;
        pos.x += dx * push;
        pos.z += dz * push;
      } else {
        // Dead centre — eject along the shallowest axis.
        const toMinX = pos.x - box.min.x, toMaxX = box.max.x - pos.x;
        const toMinZ = pos.z - box.min.z, toMaxZ = box.max.z - pos.z;
        const m = Math.min(toMinX, toMaxX, toMinZ, toMaxZ);
        if (m === toMinX) pos.x = box.min.x - radius;
        else if (m === toMaxX) pos.x = box.max.x + radius;
        else if (m === toMinZ) pos.z = box.min.z - radius;
        else pos.z = box.max.z + radius;
      }
      hit = true;
    }
    return { hit, grounded };
  }

  /**
   * Ray against registered meshes. Returns the nearest intersection or null.
   * `filter` lets callers ignore e.g. the shooter's own body.
   */
  raycast(origin, direction, far = 300, filter = null) {
    this._raycaster.set(origin, direction);
    this._raycaster.far = far;
    const hits = this._raycaster.intersectObject(this.raycastGroup, true);
    for (const h of hits) {
      if (!h.object.visible) continue;
      if (filter && !filter(h)) continue;
      return h;
    }
    return null;
  }

  /** Line-of-sight test used by AI perception and VATS validity. */
  hasLineOfSight(from, to, filter = null) {
    const dir = to.clone().sub(from);
    const dist = dir.length();
    if (dist < 1e-4) return true;
    dir.divideScalar(dist);
    const hit = this.raycast(from, dir, dist - 0.15, filter);
    return !hit;
  }
}

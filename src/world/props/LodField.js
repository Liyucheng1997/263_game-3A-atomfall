import * as THREE from 'three';

/**
 * Distance-sorted instance farm.
 *
 * Drop-in for `Instancer` (same define/place/kinds/meshes surface) for things
 * the player walks up to. Every kind may carry several geometry levels; as the
 * camera moves, instances are re-dealt between one InstancedMesh per level.
 * That is a few thousand matrix copies every several metres of travel, and it
 * lets a boulder at arm's length have five thousand triangles while the same
 * boulder on the ridge has eighty.
 */
export class LodField {
  constructor(materials, name = 'field') {
    this.materials = materials;
    this.group = new THREE.Group();
    this.group.name = name;
    this.kinds = new Map();
    this.meshes = [];
    this._e = new THREE.Euler(); this._q = new THREE.Quaternion();
    this._s = new THREE.Vector3(); this._p = new THREE.Vector3();
    this._at = new THREE.Vector3(1e9, 0, 0);
  }

  /**
   * @param {string} id
   * @param {Map<string,THREE.BufferGeometry>|Array<{geos:Map, far:number, shadow?:boolean}>} levels
   */
  define(id, levels) {
    const list = Array.isArray(levels) ? levels : [{ geos: levels, far: Infinity, shadow: true }];
    this.kinds.set(id, { levels: list, xf: [], col: [], geos: list[0].geos });
    return id;
  }

  place(id, x, y, z, yaw = 0, scale = 1, opts = {}) {
    const k = this.kinds.get(id);
    if (!k) return null;
    this._e.set(opts.pitch ?? 0, yaw, opts.roll ?? 0, 'YXZ');
    this._q.setFromEuler(this._e);
    this._s.set((opts.sx ?? 1) * scale, (opts.sy ?? 1) * scale, (opts.sz ?? 1) * scale);
    this._p.set(x, y, z);
    const m = new THREE.Matrix4().compose(this._p, this._q, this._s);
    k.xf.push(m);
    k.col.push(new THREE.Color(opts.color ?? 0xffffff));
    return m;
  }

  count(id) { return this.kinds.get(id)?.xf.length ?? 0; }

  build() {
    for (const [id, k] of this.kinds) {
      const n = k.xf.length;
      if (!n) continue;
      for (const lv of k.levels) {
        lv.meshes = [];
        for (const [matId, geo] of lv.geos) {
          const mesh = new THREE.InstancedMesh(geo, this.materials.get(matId), n);
          mesh.name = `lod:${id}:${matId}`;
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.setColorAt(0, k.col[0]);
          mesh.castShadow = lv.shadow !== false;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
          mesh.count = 0;
          this.group.add(mesh);
          this.meshes.push(mesh);
          lv.meshes.push(mesh);
        }
      }
    }
    return this.group;
  }

  /** Re-deal instances when the eye has moved far enough to matter. */
  update(eye) {
    if (this._at.distanceToSquared(eye) < 20) return;
    this._at.copy(eye);
    for (const k of this.kinds.values()) {
      if (!k.levels[0].meshes) continue;
      const L = k.levels, counts = L.map(() => 0);
      for (let i = 0; i < k.xf.length; i++) {
        const e = k.xf[i].elements;
        const d = Math.hypot(e[12] - eye.x, e[13] - eye.y, e[14] - eye.z) / Math.max(0.5, Math.hypot(e[4], e[5], e[6]));
        let l = 0;
        while (l < L.length && d > L[l].far) l++;
        if (l === L.length) continue;
        const c = counts[l]++;
        for (const m of L[l].meshes) {
          m.instanceMatrix.array.set(e, c * 16);
          const col = k.col[i], a = m.instanceColor.array;
          a[c * 3] = col.r; a[c * 3 + 1] = col.g; a[c * 3 + 2] = col.b;
        }
      }
      for (let l = 0; l < L.length; l++) for (const m of L[l].meshes) {
        m.count = counts[l];
        m.visible = counts[l] > 0;
        m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, counts[l] * 16);
        m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, counts[l] * 3);
        m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
      }
    }
  }

  dispose() {
    for (const m of this.meshes) { m.geometry.dispose(); m.dispose(); }
    this.meshes.length = 0; this.kinds.clear();
  }
}

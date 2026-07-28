import * as THREE from 'three';

/**
 * Instance farm.
 *
 * A "kind" is a prototype built once as merged geometry per material. Placing
 * it costs a matrix, not a draw call: everything from boulders to wrecked
 * sedans to telephone poles goes through here, which is how the whole world
 * stays under the draw-call budget while still having thousands of objects.
 *
 * Per-instance colour is used so a single rock prototype covers pale limestone
 * through to iron-stained red without a second mesh.
 */
export class Instancer {
  constructor(materials, name = 'instances') {
    this.materials = materials;
    this.group = new THREE.Group();
    this.group.name = name;
    /** @type {Map<string, {geos: Map<string, THREE.BufferGeometry>, xf: THREE.Matrix4[], col: THREE.Color[]}>} */
    this.kinds = new Map();
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._e = new THREE.Euler();
    this._s = new THREE.Vector3();
    this._p = new THREE.Vector3();
    this.meshes = [];
  }

  /** @param {Map<string, THREE.BufferGeometry>} geos */
  define(id, geos) {
    this.kinds.set(id, { geos, xf: [], col: [] });
    return id;
  }

  has(id) { return this.kinds.has(id); }

  /**
   * @param {string} id kind
   * @param {number} x @param {number} y @param {number} z
   * @param {number} yaw @param {number} scale
   * @param {{pitch?:number, roll?:number, color?:number|THREE.Color, sx?:number, sy?:number, sz?:number}} opts
   */
  place(id, x, y, z, yaw = 0, scale = 1, opts = {}) {
    const k = this.kinds.get(id);
    if (!k) return null;
    this._e.set(opts.pitch ?? 0, yaw, opts.roll ?? 0, 'YXZ');
    this._q.setFromEuler(this._e);
    this._s.set((opts.sx ?? 1) * scale, (opts.sy ?? 1) * scale, (opts.sz ?? 1) * scale);
    this._p.set(x, y, z);
    const m = new THREE.Matrix4().compose(this._p, this._q, this._s);
    k.xf.push(m);
    k.col.push(opts.color !== undefined
      ? new THREE.Color(opts.color).convertSRGBToLinear()
      : null);
    return m;
  }

  count(id) { return this.kinds.get(id)?.xf.length ?? 0; }

  /**
   * @param {object} opts
   * @param {number} opts.cellSize  spatial bucket size in metres; 0 disables.
   *   Tuned against draw calls: 620 m gives about nine cells over the map, so
   *   a wide view submits three or four of them instead of all of it. Smaller
   *   cells cull better and cost more calls; this is the knee.
   * @param {number} opts.bucketAbove  only bucket kinds with at least this many
   *   instances — a handful of water towers gains nothing from tiling
   */
  build({
    castShadow = true, receiveShadow = true, shadowMax = Infinity,
    cellSize = 620, bucketAbove = 180,
  } = {}) {
    const white = new THREE.Color(1, 1, 1);
    for (const [id, k] of this.kinds) {
      const n = k.xf.length;
      if (n === 0) continue;
      const anyColor = k.col.some((c) => c !== null);

      // An InstancedMesh is one draw call and one bounding sphere. Spread the
      // instances of a kind across the whole map and that sphere covers the
      // map, so every rock in the world is submitted every frame regardless of
      // where the camera points. Bucketing by position lets the frustum reject
      // most of them; a few more draw calls buys a large triangle saving.
      const groups = new Map();
      if (cellSize > 0 && n >= bucketAbove) {
        for (let i = 0; i < n; i++) {
          const e = k.xf[i].elements;
          const key = `${Math.floor(e[12] / cellSize)}_${Math.floor(e[14] / cellSize)}`;
          let g = groups.get(key);
          if (!g) groups.set(key, (g = []));
          g.push(i);
        }
      } else {
        groups.set('all', Array.from({ length: n }, (_, i) => i));
      }

      for (const [cellKey, idxs] of groups) {
        for (const [matId, geo] of k.geos) {
          const m = idxs.length;
          const mesh = new THREE.InstancedMesh(geo, this.materials.get(matId), m);
          mesh.name = `inst:${id}:${matId}:${cellKey}`;
          for (let i = 0; i < m; i++) mesh.setMatrixAt(i, k.xf[idxs[i]]);
          if (anyColor) {
            for (let i = 0; i < m; i++) mesh.setColorAt(i, k.col[idxs[i]] ?? white);
            mesh.instanceColor.needsUpdate = true;
          }
          mesh.instanceMatrix.needsUpdate = true;
          mesh.castShadow = castShadow && n <= shadowMax;
          mesh.receiveShadow = receiveShadow;
          mesh.computeBoundingSphere();
          this.group.add(mesh);
          this.meshes.push(mesh);
        }
      }
    }
    return this.group;
  }

  dispose() {
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.dispose();
    }
    this.meshes.length = 0;
    this.kinds.clear();
  }
}

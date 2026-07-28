import * as THREE from 'three';
import { itemGeometry, disposeItemGeometries } from '../data/ItemMeshes.js';

/**
 * The rotating item on the inventory screen.
 *
 * This is a real mesh in a real render pass, not a pre-baked sprite — it goes
 * to a 256px target which the CRT shader composites into the raster and
 * posterises to seven levels, so it comes out looking like the Armlink
 * rasterised it rather than like a 3D viewport pasted on top.
 *
 * Capped at 256 square and 20fps; when nothing is selected it costs nothing.
 */
export class ItemPreview {
  constructor(size = 256) {
    this.target = new THREE.WebGLRenderTarget(size, size, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      generateMipmaps: false,
    });
    this.target.texture.colorSpace = THREE.NoColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.1, 12);
    this.camera.position.set(0, 0.55, 3.5);
    this.camera.lookAt(0, 0, 0);

    // Hard key + rim, no ambient: the posterise step needs strong banding to
    // read, and a flat-lit object turns into a silhouette blob.
    const key = new THREE.DirectionalLight(0xffffff, 3.2);
    key.position.set(1.4, 1.6, 1.2);
    const rim = new THREE.DirectionalLight(0xffffff, 1.5);
    rim.position.set(-1.6, 0.2, -1.0);
    const fill = new THREE.AmbientLight(0xffffff, 0.28);
    this.scene.add(key, rim, fill);

    this.material = new THREE.MeshStandardMaterial({
      color: 0xffffff, roughness: 0.55, metalness: 0.15, flatShading: true,
    });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.scene.add(this.mesh);

    this.spin = 0;
    this._accum = 0;
    this._current = null;
    this.active = false;
  }

  /** @param {{mesh?:string, cat?:string}|null} def */
  setItem(def) {
    const id = def ? `${def.mesh ?? ''}|${def.cat ?? ''}` : null;
    if (id === this._current) return;
    this._current = id;
    this.active = !!def;
    if (!def) return;
    const geo = itemGeometry(def.mesh, def.cat);
    this.mesh.geometry = geo;
    // Frame whatever we were handed, so a stray oversized def cannot blow out
    // of the viewport.
    const r = geo.boundingSphere?.radius || 1;
    const k = 0.92 / r;
    this.mesh.scale.setScalar(k);
    this.spin = 0.6;
  }

  /** @returns {boolean} true if the target was re-rendered this frame */
  update(renderer, dt) {
    if (!this.active) return false;
    this.spin += dt * 0.62;
    this._accum += dt;
    if (this._accum < 1 / 20) return false;
    this._accum = 0;

    this.mesh.rotation.set(Math.sin(this.spin * 0.42) * 0.16, this.spin, 0);

    const prev = renderer.getRenderTarget();
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear(true, true, false);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(prev);
    renderer.setClearColor(prevClear, prevAlpha);
    return true;
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
    disposeItemGeometries();
  }
}

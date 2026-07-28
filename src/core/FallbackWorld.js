import * as THREE from 'three';

/**
 * Stand-in world used only when `src/world/WorldModule.js` is unavailable.
 * Flat ground, one key light, neutral sky — just enough that the engine is
 * always launchable and a missing feature module is obvious rather than fatal.
 */
export class FallbackWorld {
  constructor() {
    this.name = 'world';
    this.label = 'NO SURVEY DATA — FLAT GRID';
    this.order = 10;
    this.spawnPoint = new THREE.Vector3(0, 0, 0);
    this.spawnYaw = 0;
    this.halfExtent = 400;
  }

  init(ctx) {
    ctx.scene.background = new THREE.Color(0x2a2b26);
    ctx.scene.fog = new THREE.FogExp2(0x3a3a30, 0.006);

    const hemi = new THREE.HemisphereLight(0xbfc7d5, 0x4a4034, 1.1);
    ctx.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffe7c4, 2.4);
    sun.position.set(-120, 90, 70);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 400;
    const d = 90;
    Object.assign(sun.shadow.camera, { left: -d, right: d, top: d, bottom: -d });
    sun.shadow.bias = -0.0006;
    ctx.scene.add(sun);

    const grid = new THREE.Mesh(
      new THREE.PlaneGeometry(this.halfExtent * 2, this.halfExtent * 2, 1, 1),
      new THREE.MeshStandardMaterial({ color: 0x6b6350, roughness: 0.96, metalness: 0 })
    );
    grid.rotation.x = -Math.PI / 2;
    grid.receiveShadow = true;
    ctx.scene.add(grid);

    ctx.collision.setTerrainProvider({ heightAt: () => 0 });

    ctx.provide('world', {
      spawnPoint: this.spawnPoint,
      spawnYaw: this.spawnYaw,
      halfExtent: this.halfExtent,
      heightAt: () => 0,
      surfaceAt: () => 'dirt',
      sun,
      isFallback: true,
    });
  }
}

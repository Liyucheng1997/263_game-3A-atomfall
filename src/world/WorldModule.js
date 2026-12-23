import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, clamp, smoothstep, lerp } from '../core/Noise.js';

import { HeightField, TERRAIN_TUNING, HM_HALF } from './terrain/HeightField.js';
import { buildSplatMaps } from './terrain/SplatMaps.js';
import { createTerrainTextures } from './terrain/TerrainTextures.js';
import { forgeGround } from './terrain/GroundForge.js';
import { createTerrainMaterial, MATERIAL_TUNING } from './terrain/TerrainMaterial.js';
import { TerrainQuadtree, QUADTREE_TUNING } from './terrain/TerrainQuadtree.js';
import { createSky } from './terrain/Sky.js';
import {
  LANDMARKS, SPAWN, HALF_EXTENT, MAP_SIZE, ROADS, RIVER, HIGHWAY, PADS,
} from './terrain/Layout.js';

import { createPropMaterials } from './props/Materials.js';
import { MeshBuilder, box, place } from './props/GeoKit.js';
import { sculptCarFleet } from './props/CarSculpt.js';
import { buildSettlement, createFire } from './props/Settlement.js';
import { buildHighway } from './props/Highway.js';
import { buildVault } from './props/Vault.js';
import { buildTown } from './props/Town.js';
import {
  buildWaterTower, buildRadioMast, buildDriveIn, buildBillboard,
  buildPowerLine, buildFenceLine,
} from './props/Landmarks.js';
import { buildGasStation } from './props/Buildings.js';
import { defineScatterPrototypes, scatterWorld, corridorSampler } from './props/Scatter.js';
import { createWindMaterial, WIND_TUNING } from './props/Vegetation.js';
import { forgeArch, archMaterial, rockMaterial } from './props/ArchForge.js';
import { LodField } from './props/LodField.js';
import { GrassField } from './props/GrassField.js';

/**
 * WORLD — terrain, sky, sun, and everything built on top of them.
 *
 * See `src/world/README.md` for the service contract, landmark ids and tuning
 * constants. The short version:
 *
 *   heightfield  eroded 1024^2 array, queried directly (never raycast)
 *   terrain      quadtree LOD chunks sharing one triplanar height-blend shader
 *   props        merged per material per district + instanced everything else
 *   collision    one AABB per wall segment; an invisible box proxy per district
 *                gives bullets precise hits without raycasting merged geometry
 *
 * Generation is phased with yields so the boot terminal keeps painting.
 */

/**
 * Spatial tile size for merged district geometry and collision proxies.
 * Small enough that the frustum rejects most of a district when you are inside
 * it; large enough that the town does not explode into a hundred draw calls.
 */
const DISTRICT_TILE = 420;

const SUN_TUNING = {
  elevation: 0.30,          // radians above the horizon — deliberately low
  azimuth: 2.31,            // radians; puts the sun behind-left at spawn
  color: 0xffd9a4,
  // A 17-degree sun only delivers sin(17) = 0.29 of its flux to flat ground,
  // so the key has to be pushed hard to keep the wasteland looking like
  // afternoon rather than dusk. RENDER may retune this with time of day.
  intensity: 5.2,
  ambientSky: 0x9fb0be,
  ambientGround: 0x6a5842,
  ambientIntensity: 0.95,
  // Shadow cascade.
  //
  // A 62 m box centred on the camera put every caster in an 800 m vista
  // outside the shadow map, so nothing in the middle distance cast anything —
  // the single most damaging defect in the round-5 review. The box is now
  // fitted to the *view*: 190 m half-width pushed forward along the view
  // vector, so the ground the player is actually looking at is inside it.
  // 2048 over 380 m is a 0.185 m texel, which holds up for hard sun shadows
  // at the distances that matter.
  shadowExtent: 190,
  shadowPush: 0.55,         // fraction of the extent to push the box forward
  shadowMapSize: 2048,
  shadowSunDistance: 220,   // must match RENDER's light placement
  shadowBias: -0.0009,
  shadowNormalBias: 0.055,
  fogColor: 0xc3bda8,
  fogDensity: 0.00135,
};

/**
 * Camera framings used by `__worldDebug__.goto(id)` and the review harness.
 *
 * Each one stands *on the axis of its subject* and looks down it — the west
 * end of Main Street looking east along the shopfronts, the approach cutting
 * looking into the vault door, the highway alignment looking at the break —
 * rather than standing off to one side, which puts the landmark at the edge of
 * frame and fills the middle with empty ground.
 */
const VIEWPOINTS = {
  spawn: { from: [SPAWN.x, SPAWN.z], look: [SPAWN.lookAt.x, SPAWN.lookAt.z] },
  // Stand on the rim road looking down into the pan; the highway dives in from
  // the left and the far rim closes the composition.
  crater: { from: [LANDMARKS.crater.x - 322, LANDMARKS.crater.z + 104], look: [LANDMARKS.crater.x, LANDMARKS.crater.z] },
  coldspring: { from: [-330, -160], look: [110, -240] },
  town: { from: [-330, -160], look: [110, -240] },
  // In the cutting, on the centreline, looking straight at the cog.
  vault: { from: [LANDMARKS.vault.x + 3, LANDMARKS.vault.z - 44], look: [LANDMARKS.vault.x, LANDMARKS.vault.z + 8] },
  // Under the alignment, looking along it at the fallen span.
  overpass: { from: [-95, 190], look: [LANDMARKS.overpass.x + 60, LANDMARKS.overpass.z - 40] },
  watertower: { from: [LANDMARKS.waterTower.x - 52, LANDMARKS.waterTower.z - 50], look: [LANDMARKS.waterTower.x, LANDMARKS.waterTower.z] },
  relay: { from: [LANDMARKS.mast.x + 78, LANDMARKS.mast.z + 74], look: [LANDMARKS.mast.x, LANDMARKS.mast.z] },
  // From the back of the lot, over the speaker posts, at the screen.
  drivein: { from: [LANDMARKS.driveIn.x + 6, LANDMARKS.driveIn.z + 66], look: [LANDMARKS.driveIn.x, LANDMARKS.driveIn.z - 22] },
  redcomet: { from: [LANDMARKS.gasStation.x - 38, LANDMARKS.gasStation.z - 34], look: [LANDMARKS.gasStation.x, LANDMARKS.gasStation.z + 6] },
  highway: { from: [-95, 190], look: [LANDMARKS.overpass.x + 60, LANDMARKS.overpass.z - 40] },
};

/**
 * Yaw that points the *camera* from (x,z) at (tx,tz).
 *
 * The camera looks down its local -Z, so with `rotation.order = 'YXZ'` and
 * `rotation.y = yaw` its world direction is `(-sin yaw, 0, -cos yaw)` — the
 * negative of the usual `(sin yaw, 0, cos yaw)` heading vector. Getting this
 * backwards spawns the player staring at the hillside behind them instead of
 * at the valley, which is exactly what it did the first time.
 *
 * Note for core: `PlayerController._forward` uses `(sin yaw, 0, cos yaw)`,
 * which is 180 degrees from where the camera is pointed — W currently walks
 * backwards relative to the view. Flagged in the WORLD report.
 */
function yawLookingAt(x, z, tx, tz) {
  return Math.atan2(x - tx, z - tz);
}

export class WorldModule {
  constructor() {
    this.name = 'world';
    this.label = 'SURVEYING WASTELAND';
    this.order = 10;

    this.halfExtent = HALF_EXTENT;
    this.spawnPoint = new THREE.Vector3();
    this.spawnYaw = 0;

    this.landmarks = [];
    this.interiors = [];
    this._discovered = new Set();

    this._tmpV = new THREE.Vector3();
    this._tmpV2 = new THREE.Vector3();
    this._sunDir = new THREE.Vector3();
    this._blockers = [];      // {x,z,r} — no scatter here
    this._disposables = [];
    this._groups = [];
    this._elapsed = 0;
  }

  // =========================================================== BOOT

  async init(ctx) {
    this.ctx = ctx;
    const yield_ = () => new Promise((r) => setTimeout(r, 0));
    const t0 = performance.now();
    // Phase timings are kept so the cost of a change is measurable rather than
    // guessed at — `__worldDebug__.stats().phases` reports them.
    this._phases = [];
    let mark = t0;
    const phase = (name) => {
      const now = performance.now();
      this._phases.push([name, Math.round(now - mark)]);
      mark = now;
    };

    // ------------------------------------------------------------ heightfield
    this._fleet = sculptCarFleet();
    const aniso = Math.min(8, ctx.renderer.capabilities.getMaxAnisotropy?.() ?? 1);
    this.ground = forgeGround(ctx.renderer, { anisotropy: aniso });
    this.arch = forgeArch(ctx.renderer, { anisotropy: aniso });

    this.hf = new HeightField(0x5f3a19);
    await this.hf.generate();
    phase('heightfield');
    const hf = this.hf;

    this.heightAt = (x, z) => hf.heightAt(x, z);
    this.normalAt = (x, z, out = new THREE.Vector3()) => hf.normalAt(x, z, out);
    ctx.collision.setTerrainProvider({
      heightAt: this.heightAt,
      normalAt: this.normalAt,
    });
    await yield_();

    // ------------------------------------------------------------- surfaces
    this._chooseSpawn();
    this.splat = await buildSplatMaps(hf, 4242, yield_, this.spawnPoint);
    phase('splat');
    await yield_();
    this.textures = await createTerrainTextures(991);
    phase('textures');
    await yield_();

    this.terrainMaterial = createTerrainMaterial({
      splat0: this.splat.splat0,
      splat1: this.splat.splat1,
      ground: this.ground,
      macro: this.textures.macro,
    });

    this.quadtree = new TerrainQuadtree(hf, this.terrainMaterial);
    ctx.scene.add(this.quadtree.group);

    // ------------------------------------------------------- light & sky
    this._buildLighting(ctx);
    await yield_();

    await this.quadtree.prime(this.spawnPoint.x, this.spawnPoint.z, yield_);
    phase('terrainMesh');
    await yield_();

    // ------------------------------------------------------------- props
    await this._buildProps(ctx, yield_, phase);

    await Promise.all([this.ground.ready, this.arch.ready]);
    phase('forge');

    // ------------------------------------------------------------ service
    this._publish(ctx);
    this._installDebug(ctx);
    phase('publish');

    const ms = performance.now() - t0;
    console.info(
      `[world] wasteland surveyed in ${ms.toFixed(0)}ms · `
      + `${this.landmarks.length} landmarks · ${this.interiors.length} interiors · `
      + `${ctx.collision.boxes.length} collision boxes · `
      + this._phases.map(([n, t]) => `${n} ${t}ms`).join(' · ')
    );
  }

  // ------------------------------------------------------------- lighting

  _buildLighting(ctx) {
    const S = SUN_TUNING;
    this._sunDir.set(
      Math.cos(S.azimuth) * Math.cos(S.elevation),
      Math.sin(S.elevation),
      Math.sin(S.azimuth) * Math.cos(S.elevation)
    ).normalize();

    // RENDER owns the sun outright (three cascades); WORLD only stands one up
    // when it is running without a render module.
    this._standalone = !ctx.get('render');
    if (!this._standalone) {
      this.sun = null; this.hemi = null; this.sky = null;
      return;
    }

    const sun = new THREE.DirectionalLight(S.color, S.intensity);
    sun.name = 'world:sun';
    sun.position.copy(this._sunDir).multiplyScalar(200);
    sun.castShadow = true;
    sun.shadow.mapSize.set(S.shadowMapSize, S.shadowMapSize);
    sun.shadow.camera.near = 1;
    // Far has to clear the light's standoff plus the depth of the box along
    // the light axis, or distant casters fall out the back of the frustum.
    sun.shadow.camera.far = S.shadowSunDistance + S.shadowExtent * 2.2;
    const d = S.shadowExtent;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = S.shadowBias;
    sun.shadow.normalBias = S.shadowNormalBias;
    sun.shadow.camera.updateProjectionMatrix();
    sun.target.position.set(0, 0, 0);
    ctx.scene.add(sun);
    ctx.scene.add(sun.target);
    this.sun = sun;

    // ---- ambient, fog and sky belong to RENDER ----------------------------
    //
    // RENDER does aerial perspective analytically in its atmosphere pass and
    // holds `scene.fog`/`scene.background` at null every frame, and it owns
    // ambient and IBL. Two ambient sources is the fastest way to flatten a
    // scene, so WORLD adds none when RENDER is present. The fallbacks below
    // exist only so this module still renders standalone.
    this._standalone = !ctx.get('render');
    if (this._standalone) {
      const hemi = new THREE.HemisphereLight(S.ambientSky, S.ambientGround, S.ambientIntensity);
      hemi.name = 'world:hemi';
      ctx.scene.add(hemi);
      this.hemi = hemi;
      ctx.scene.fog = new THREE.FogExp2(S.fogColor, S.fogDensity);
      ctx.scene.background = new THREE.Color(S.fogColor);
      this.sky = createSky(ctx.scene);
      this.sky?.setSun(this._sunDir, new THREE.Color(S.color));
    } else {
      this.hemi = null;
      this.sky = null;
    }
  }

  // ---------------------------------------------------------------- spawn

  /**
   * The opening shot matters more than the convenience of the spawn, so the
   * point is authored (a bluff overlooking the valley) and only *validated*
   * procedurally: walk outward from the authored point until we find standable
   * ground with a clear sight line down the valley.
   */
  _chooseSpawn() {
    const hf = this.hf;
    let bx = SPAWN.x, bz = SPAWN.z, best = -Infinity;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2 * 3;
      const r = (i / 60) * 22;
      const x = SPAWN.x + Math.cos(a) * r;
      const z = SPAWN.z + Math.sin(a) * r;
      const slope = hf.slopeAt(x, z);
      if (slope > 0.20) continue;
      // Prefer height (a view) and a clear line toward the look target.
      const y = hf.heightAt(x, z);
      let clear = 0;
      const dx = SPAWN.lookAt.x - x, dz = SPAWN.lookAt.z - z;
      const dl = Math.hypot(dx, dz);
      for (let s = 12; s < 220; s += 12) {
        const px = x + (dx / dl) * s, pz = z + (dz / dl) * s;
        if (hf.heightAt(px, pz) < y + s * 0.02) clear += 1;
      }
      const score = y * 0.6 + clear * 3.2 - slope * 40;
      if (score > best) { best = score; bx = x; bz = z; }
    }
    this.spawnPoint.set(bx, hf.heightAt(bx, bz) + 0.15, bz);
    this.spawnYaw = yawLookingAt(bx, bz, SPAWN.lookAt.x, SPAWN.lookAt.z);
  }

  // ---------------------------------------------------------------- props

  async _buildProps(ctx, yield_, phase = () => {}) {
    const ctxRnd = mulberry32(0x7f3a21);
    const hf = this.hf;
    const materials = createPropMaterials(ctx, { seed: 7331, arch: this.arch });
    this.windMaterial = createWindMaterial({ roughness: 0.85 });
    materials.register('rock', rockMaterial(this.ground, this.textures.macro));
    materials.register('bark', archMaterial(this.arch, 'bark'));
    materials.register('foliage', this.windMaterial);
    materials.register('bulb', new THREE.MeshStandardMaterial({ color: 0x3a2a18, emissive: 0xffb866, emissiveIntensity: 5, roughness: 0.4 }));
    this.materials = materials;
    // Baking ten material sets (ours or ART's) is the single largest boot
    // cost, so it is warmed one id per tick rather than in one long stall.
    await materials.warm(yield_);
    phase('materials');
    await yield_();

    // --------------------------------------------------------- car fleet
    const carInstancer = new LodField(materials, 'world:vehicles');
    const fleet = await this._fleet;
    const carKinds = fleet.map((c, i) => carInstancer.define(`car${i}`, c.levels));
    phase('vehicles');
    await yield_();

    const districts = [];

    // ---------------------------------------------------------- highway
    const highway = buildHighway({ hf, materials, instancer: carInstancer, rnd: ctxRnd, carKinds, tileSize: DISTRICT_TILE });
    districts.push({ name: 'highway', ...highway });
    this._blockersFromPoints(HIGHWAY, 16);
    phase('highway');
    await yield_();

    // ------------------------------------------------------------ town
    const town = buildTown({ hf, materials, rnd: ctxRnd, instancer: carInstancer, carKinds, tileSize: DISTRICT_TILE });
    districts.push({ name: 'town', ...town });
    this.interiors.push(...town.interiors);
    for (const f of town.footprints) {
      this._blockers.push({ x: f.x, z: f.z, r: Math.max(f.w, f.d) * 0.72 });
    }
    phase('town');
    await yield_();

    // ----------------------------------------------------------- vault
    const vault = buildVault({ hf, materials, rnd: ctxRnd, tileSize: DISTRICT_TILE });
    districts.push({ name: 'vault', ...vault });
    this.interiors.push(vault.interior);
    this._blockers.push({ x: LANDMARKS.vault.x, z: LANDMARKS.vault.z, r: 34 });
    phase('vault');
    await yield_();

    // ------------------------------------------------- outlying landmarks
    const OB = new MeshBuilder('outliers', ctxRnd);
    const wt = LANDMARKS.waterTower;
    buildWaterTower(OB, { x: wt.x, z: wt.z, y: hf.heightAt(wt.x, wt.z), rnd: ctxRnd });
    this._blockers.push({ x: wt.x, z: wt.z, r: 12 });

    const mast = LANDMARKS.mast;
    buildRadioMast(OB, { x: mast.x, z: mast.z, y: hf.heightAt(mast.x, mast.z), rnd: ctxRnd });
    this._blockers.push({ x: mast.x, z: mast.z, r: 32 });

    const di = LANDMARKS.driveIn;
    buildDriveIn(OB, { x: di.x, z: di.z, y: hf.heightAt(di.x, di.z), rnd: ctxRnd, yaw: -0.55 });
    this._blockers.push({ x: di.x, z: di.z, r: 46 });

    const gs = LANDMARKS.gasStation;
    const gsRes = buildGasStation(OB, { x: gs.x, z: gs.z, y: hf.heightAt(gs.x, gs.z), rnd: ctxRnd, yaw: 0.28 });
    if (gsRes.interior) this.interiors.push(gsRes.interior);
    this._blockers.push({ x: gs.x, z: gs.z, r: 24 });
    await yield_();

    // Billboards on the open approaches — they read the road for the player.
    for (const [bx, bz, byaw] of [
      [-330, 352, 0.75], [-30, 168, 1.1], [258, -90, -0.9],
      [430, 190, 2.3], [-560, 260, 0.2], [140, -430, 1.9],
    ]) {
      buildBillboard(OB, { x: bx, z: bz, y: hf.heightAt(bx, bz), yaw: byaw, rnd: ctxRnd, scale: 0.85 + ctxRnd() * 0.4 });
      this._blockers.push({ x: bx, z: bz, r: 8 });
    }

    // Power lines follow the highway and the vault road; fences follow the
    // section lines of farms that stopped being farmed.
    buildPowerLine(OB, hf, HIGHWAY.map((p) => ({ x: p.x + 26, z: p.z + 22 })), { rnd: ctxRnd, spacing: 46 });
    buildPowerLine(OB, hf, ROADS.find((r) => r.id === 'townspur').points.map((p) => ({ x: p.x - 14, z: p.z })), { rnd: ctxRnd, spacing: 44, crossarms: 1 });
    for (const line of [
      [{ x: -640, z: 200 }, { x: -420, z: 150 }, { x: -250, z: 90 }],
      [{ x: 120, z: 320 }, { x: 330, z: 300 }, { x: 520, z: 250 }],
      [{ x: -300, z: -420 }, { x: -60, z: -450 }, { x: 180, z: -430 }],
      [{ x: -520, z: 40 }, { x: -520, z: -180 }],
    ]) {
      buildFenceLine(OB, hf, line, { rnd: ctxRnd, spacing: 3.1 });
    }
    districts.push({ name: 'outliers', group: OB.build(materials, { tileSize: DISTRICT_TILE }), colliders: OB.colliders });
    phase('outliers');
    await yield_();

    // -------------------------------------------------------- Kettle Spring
    const KS = new MeshBuilder('kettlespring', ctxRnd);
    const camp = buildSettlement(KS, { hf, origin: this.spawnPoint, rnd: ctxRnd });
    districts.push({ name: 'kettlespring', group: KS.build(materials, { tileSize: DISTRICT_TILE }), colliders: KS.colliders });
    this._blockers.push({ x: this.spawnPoint.x, z: this.spawnPoint.z, r: 43 });
    this._fire = createFire(camp.fire);
    ctx.scene.add(this._fire.group);
    phase('settlement');
    await yield_();

    // --------------------------------------------------- instanced scatter
    const scatter = new LodField(materials, 'world:scatter');
    defineScatterPrototypes(scatter, ctxRnd);
    await yield_();
    const blocked = (x, z) => {
      for (const b of this._blockers) {
        const dx = x - b.x, dz = z - b.z;
        if (dx * dx + dz * dz < b.r * b.r) return true;
      }
      return hf.roadAt(x, z) > 0.42;
    };
    scatterWorld({ instancer: scatter, hf, rnd: ctxRnd, blocked, budget: 1 });
    await yield_();
    scatter.build();
    ctx.scene.add(scatter.group);
    this.scatter = scatter;
    phase('scatter');
    await yield_();

    // ------------------------------------------------------- vegetation
    this.grass = new GrassField({ hf, splat: this.splat, macro: this.textures.macro, rnd: ctxRnd });
    ctx.scene.add(this.grass.group);
    ctx.bus.on('engine:quality', ({ level }) => this.grass.setQuality(level));
    phase('vegetation');
    await yield_();

    // ------------------------------------------------------------- cars
    carInstancer.build();
    ctx.scene.add(carInstancer.group);
    this.vehicles = carInstancer;

    // --------------------------------------------------------- collision
    let boxCount = 0;
    for (const dist of districts) {
      if (dist.group && dist.group.children.length) {
        ctx.scene.add(dist.group);
        this._groups.push(dist.group);
      }
      for (const c of dist.colliders) {
        ctx.collision.addBox(c.box, { ...c.meta, district: dist.name });
        boxCount++;
      }
      // Bullets need precise hits, but raycasting a merged district (hundreds
      // of thousands of triangles, no BVH) would cost milliseconds per shot.
      // A box proxy built from the same colliders is a few thousand triangles
      // and gives the correct point and face normal.
      for (const proxy of this._buildCollisionProxies(dist.colliders, dist.name)) {
        ctx.collision.addMesh(proxy, { solid: false, raycast: true });
      }
    }

    // Large scatter needs collision too, or the player walks through boulders.
    boxCount += this._collideScatter(ctx, scatter);
    phase('collision');
    await yield_();

    this._districts = districts;
  }

  _blockersFromPoints(points, radius) {
    for (let s = 0; s < points.length - 1; s++) {
      const a = points[s], b = points[s + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const n = Math.max(1, Math.round(len / radius));
      for (let i = 0; i <= n; i++) {
        this._blockers.push({
          x: lerp(a.x, b.x, i / n), z: lerp(a.z, b.z, i / n), r: radius,
        });
      }
    }
  }

  /**
   * Non-drawing box proxies for bullet raycasts, one per spatial tile.
   *
   * `CollisionWorld.raycast` skips `visible === false`, so these have to stay
   * visible; they are made free instead — `colorWrite` and `depthWrite` off,
   * no shadows — and tiled so the frustum discards the ones behind the player
   * rather than submitting every box in the district each frame.
   */
  _buildCollisionProxies(colliders, name) {
    const out = [];
    if (!colliders.length) return out;
    const size = new THREE.Vector3();
    const centre = new THREE.Vector3();
    const tiles = new Map();
    for (const c of colliders) {
      c.box.getSize(size);
      c.box.getCenter(centre);
      if (size.x < 0.02 || size.y < 0.02 || size.z < 0.02) continue;
      const g = new THREE.BoxGeometry(size.x, size.y, size.z);
      g.translate(centre.x, centre.y, centre.z);
      const key = `${Math.floor(centre.x / DISTRICT_TILE)}_${Math.floor(centre.z / DISTRICT_TILE)}`;
      let t = tiles.get(key);
      if (!t) tiles.set(key, (t = []));
      t.push(g);
    }
    const mat = new THREE.MeshBasicMaterial();
    mat.colorWrite = false;
    mat.depthWrite = false;
    mat.name = `world:proxy:${name}`;
    this._disposables.push(mat);
    for (const [key, geos] of tiles) {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (!merged) continue;
      if (geos.length > 1) for (const g of geos) g.dispose();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = `world:collision:${name}:${key}`;
      mesh.userData.surface = name === 'town' ? 'rubble' : 'concrete';
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.renderOrder = -999;
      this._disposables.push(merged);
      out.push(mesh);
    }
    return out;
  }

  /** Give the big instanced props (boulders, outcrops, trees) an AABB each. */
  _collideScatter(ctx, scatter) {
    const solid = {
      rock_l: [1.9, 1.5], boulder: [3.4, 2.6], outcrop: [1.9, 2.2],
      tree_a: [0.5, 4.0], tree_b: [0.45, 2.8], tree_c: [0.55, 5.2],
    };
    let n = 0;
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    for (const [kind, [r, h]] of Object.entries(solid)) {
      const k = scatter.kinds.get(kind);
      if (!k) continue;
      for (const m of k.xf) {
        m.decompose(p, q, s);
        const rr = r * s.x, hh = h * s.y;
        ctx.collision.addBox(
          new THREE.Box3(
            new THREE.Vector3(p.x - rr, p.y, p.z - rr),
            new THREE.Vector3(p.x + rr, p.y + hh, p.z + rr)
          ),
          { kind: 'scatter', prop: kind }
        );
        n++;
      }
    }
    return n;
  }

  // -------------------------------------------------------------- service

  _publish(ctx) {
    const self = this;
    const hf = this.hf;
    const splat = this.splat;

    this.landmarks = Object.values(LANDMARKS).map((l) => ({
      id: l.id,
      label: l.label,
      position: new THREE.Vector3(l.x, hf.heightAt(l.x, l.z), l.z),
      radius: l.r,
      biome: l.biome,
      discoverRadius: l.discoverRadius ?? l.r,
    }));

    const api = {
      spawnPoint: this.spawnPoint,
      spawnYaw: this.spawnYaw,
      halfExtent: this.halfExtent,
      mapSize: MAP_SIZE,

      heightAt: this.heightAt,
      normalAt: this.normalAt,
      surfaceAt: (x, z) => splat.surfaceAt(x, z),
      slopeAt: (x, z) => hf.slopeAt(x, z),
      radiationAt: (x, z) => hf.radiationAt(x, z),
      biomeAt: (x, z) => this.biomeAt(x, z),
      isSafe: (x, z) => hf.radiationAt(x, z) < 0.16,

      /** Exact heightfield ray march — cheaper and truer than a mesh raycast. */
      raycastTerrain: (origin, dir, far = 400, out = null) => hf.raycast(origin, dir, far, out),

      /** Forged PBR arrays, for modules that want the same surfaces. */
      surfaces: {
        arch: this.arch, ground: this.ground, macro: this.textures.macro,
        /** One forged surface as a plain material, for props built elsewhere. */
        material: (id, params = {}) => archMaterial(this.arch, id, { params: { vertexColors: false, ...params } }),
      },
      get sun() { return self.sun ?? ctx.get('render')?.cascades?.lights[0] ?? null; },
      hemisphere: this.hemi,
      sky: this.sky,
      landmarks: this.landmarks,
      interiors: this.interiors,

      landmarkAt: (x, z) => {
        for (const l of this.landmarks) {
          const dx = x - l.position.x, dz = z - l.position.z;
          if (dx * dx + dz * dz < l.radius * l.radius) return l;
        }
        return null;
      },

      sampleSpawnPosition: (near, radius = 30, out = new THREE.Vector3()) =>
        this.sampleSpawnPosition(near, radius, out),

      /** Set by RENDER when it drives the time of day. */
      setSunDirection: (dir) => {
        this._sunDir.copy(dir).normalize();
        this.sky?.setSun(this._sunDir, this.sun.color);
      },

      stats: () => ({
        terrainNodes: this.quadtree.stats.nodes,
        terrainTriangles: this.quadtree.stats.triangles,
        collisionBoxes: ctx.collision.boxes.length,
      }),
    };

    ctx.provide('world', api);
    this.api = api;
  }

  biomeAt(x, z) {
    const hf = this.hf;
    if (hf.radiationAt(x, z) > 0.55) return 'blastzone';
    if (hf.roadAt(x, z) > 0.35) return 'highway';
    for (const l of this.landmarks) {
      if (l.id === 'crater') continue;
      const dx = x - l.position.x, dz = z - l.position.z;
      if (dx * dx + dz * dz < l.radius * l.radius) return l.biome ?? 'ruins';
    }
    if (hf.riverAt(x, z) > 0.30) return 'riverbed';
    if (hf.slopeAt(x, z) > 0.34) return 'mesa';
    if (hf.radiationAt(x, z) > 0.12) return 'ashfield';
    return 'plains';
  }

  /**
   * A standable point near `near`, used by ENTITIES to place spawns. Rejects
   * steep ground, the hot zone, and anything already occupied by a collider.
   */
  sampleSpawnPosition(near, radius = 30, out = new THREE.Vector3()) {
    const hf = this.hf;
    const cx = near?.x ?? 0, cz = near?.z ?? 0;
    const rnd = this._spawnRnd ?? (this._spawnRnd = mulberry32(0x51de));
    for (let attempt = 0; attempt < 48; attempt++) {
      const a = rnd() * Math.PI * 2;
      const r = 3 + Math.sqrt(rnd()) * radius;
      const x = clamp(cx + Math.cos(a) * r, -this.halfExtent, this.halfExtent);
      const z = clamp(cz + Math.sin(a) * r, -this.halfExtent, this.halfExtent);
      if (hf.slopeAt(x, z) > 0.34) continue;
      if (hf.radiationAt(x, z) > 0.45) continue;
      const y = hf.heightAt(x, z);
      let occupied = false;
      for (const e of this.ctx.collision.nearby(x, z, 1.2)) {
        if (y + 1.2 < e.box.min.y || y > e.box.max.y) continue;
        if (x > e.box.min.x - 0.6 && x < e.box.max.x + 0.6
          && z > e.box.min.z - 0.6 && z < e.box.max.z + 0.6) { occupied = true; break; }
      }
      if (occupied) continue;
      return out.set(x, y, z);
    }
    return out.set(cx, hf.heightAt(cx, cz), cz);
  }

  /**
   * Nearest flat, unoccupied stance to (x,z) that keeps roughly the same
   * bearing to (lookX, lookZ). Used by the debug camera and by anything else
   * that needs to put a viewer somewhere without burying it in a hillside.
   */
  _standableNear(x, z, lookX, lookZ, radius = 50) {
    const hf = this.hf;
    if (hf.slopeAt(x, z) < 0.22) return { x, z };
    const bearing = Math.atan2(x - lookX, z - lookZ);
    let best = { x, z }, bestScore = -Infinity;
    for (let ring = 1; ring <= 6; ring++) {
      const r = (ring / 6) * radius;
      for (let a = 0; a < 16; a++) {
        // Search in an arc centred on the current bearing so the subject stays
        // in front of the camera rather than behind it.
        const ang = bearing + (a / 16 - 0.5) * Math.PI * 1.1;
        const px = clamp(lookX + Math.sin(ang) * (Math.hypot(x - lookX, z - lookZ) + r * 0.4),
          -this.halfExtent, this.halfExtent);
        const pz = clamp(lookZ + Math.cos(ang) * (Math.hypot(x - lookX, z - lookZ) + r * 0.4),
          -this.halfExtent, this.halfExtent);
        const slope = hf.slopeAt(px, pz);
        if (slope > 0.24) continue;
        const drift = Math.hypot(px - x, pz - z);
        const score = -slope * 60 - drift * 0.35;
        if (score > bestScore) { bestScore = score; best = { x: px, z: pz }; }
      }
      if (bestScore > -Infinity) break;
    }
    return best;
  }

  // ---------------------------------------------------------------- debug

  _installDebug(ctx) {
    const self = this;
    const teleport = (id) => {
      const vp = VIEWPOINTS[id] ?? VIEWPOINTS[String(id).toLowerCase()];
      const lm = self.landmarks.find((l) => l.id === id);
      let x, z, lookX, lookZ;
      if (vp) {
        [x, z] = vp.from; [lookX, lookZ] = vp.look;
      } else if (lm) {
        x = lm.position.x - 60; z = lm.position.z + 45;
        lookX = lm.position.x; lookZ = lm.position.z;
      } else {
        return false;
      }
      // An authored camera position can land on a 50-degree scree slope after a
      // terrain tweak, which puts the eye inside the hill. Slide to the nearest
      // standable ground that still faces the subject.
      const stand = self._standableNear(x, z, lookX, lookZ, 55);
      x = stand.x; z = stand.z;
      const y = self.hf.heightAt(x, z) + 0.2;
      ctx.bus.emit('player:teleport', { x, z, y });
      const player = ctx.get('player');
      if (player?.__c) {
        player.__c.object.position.set(x, y, z);
        player.__c.velocity.set(0, 0, 0);
        player.__c.yaw = yawLookingAt(x, z, lookX, lookZ);
        player.__c.pitch = -0.06;
      }
      // Prime the terrain LOD around the new position immediately.
      self.quadtree.update(x, z);
      return true;
    };

    window.__worldDebug__ = {
      goto: teleport,
      teleport,
      list: () => self.landmarks.map((l) => ({
        id: l.id, label: l.label,
        position: [l.position.x | 0, l.position.y | 0, l.position.z | 0],
      })),
      viewpoints: () => Object.keys(VIEWPOINTS),
      stats: () => {
        const inst = {};
        let instTris = 0;
        for (const farm of [self.scatter, self.vehicles]) {
          for (const m of farm?.meshes ?? []) {
            inst[m.name] = m.count;
            instTris += m.count * (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
          }
        }
        return {
          drawCalls: ctx.renderer.info.render.calls,
          triangles: ctx.renderer.info.render.triangles,
          terrainNodes: self.quadtree.stats.nodes,
          terrainTris: self.quadtree.stats.triangles,
          instancedTris: Math.round(instTris),
          collisionBoxes: ctx.collision.boxes.length,
          interiors: self.interiors.length,
          phases: self._phases,
          instances: inst,
        };
      },
      sampleAt: (x, z) => ({
        height: self.hf.heightAt(x, z),
        slope: self.hf.slopeAt(x, z),
        surface: self.splat.surfaceAt(x, z),
        biome: self.biomeAt(x, z),
        radiation: self.hf.radiationAt(x, z),
      }),
      setSunAngle: (elevationRad, azimuthRad) => {
        self._sunDir.set(
          Math.cos(azimuthRad) * Math.cos(elevationRad),
          Math.sin(elevationRad),
          Math.sin(azimuthRad) * Math.cos(elevationRad)
        ).normalize();
        self.sky?.setSun(self._sunDir, self.sun.color);
      },
      tuning: { SUN_TUNING, MATERIAL_TUNING, QUADTREE_TUNING, TERRAIN_TUNING, WIND_TUNING },
    };
  }

  // ================================================================= FRAME

  update(ctx) {
    const cam = ctx.camera;
    this._elapsed += ctx.time.rawDt;
    if (this._render === undefined) this._render = ctx.get('render') ?? null;
    if (this._playerApi === undefined) this._playerApi = ctx.get('player') ?? null;

    // WORLD updates before the player controller, so on the very first frame
    // `ctx.camera` is still at the engine's default origin. Streaming and
    // discovery both key off the player's own position when it exists, or the
    // spawn point before that — otherwise frame one streams the wrong tiles
    // and fires a discovery for whatever landmark happens to sit near 0,0.
    const px = this._playerApi?.position?.x ?? this.spawnPoint.x;
    const pz = this._playerApi?.position?.z ?? this.spawnPoint.z;

    // Terrain LOD follows the camera once it is real, so debug fly-throughs
    // and killcams stream correctly too.
    const streamX = ctx.time.frame > 2 ? cam.position.x : px;
    const streamZ = ctx.time.frame > 2 ? cam.position.z : pz;
    this.quadtree?.update(streamX, streamZ);

    // Sun cascade rides the camera, snapped to shadow texels so the shadow
    // edges do not crawl as the player walks.
    //
    // Direction is RENDER's call (it drives time of day and colour); WORLD
    // owns only the light object and the cascade. Reading their vector rather
    // than writing our own keeps the shadow frustum aligned to the same sun
    // the sky and atmosphere passes are using.
    if (this.sun) {
      const S = SUN_TUNING;
      // RENDER publishes the agreed sun vector; it also places the light
      // itself in lateUpdate from wherever we leave the target. So WORLD sets
      // only the target, and snaps it to whole shadow texels — without that
      // the cascade slides by fractions of a texel each frame and every
      // shadow edge shimmers as the player walks.
      const renderDir = this._render?.lightDirection ?? this._render?.sunDirection;
      if (renderDir && renderDir.isVector3 && renderDir.lengthSq() > 0.01) {
        this._sunDir.copy(renderDir).normalize();
      }
      // Fit the box to the view rather than to the camera: pushing the centre
      // forward along the look vector buys the whole middle distance for free.
      const texel = (S.shadowExtent * 2) / S.shadowMapSize;
      cam.getWorldDirection(this._tmpV);
      const push = S.shadowExtent * S.shadowPush;
      const cxw = cam.position.x + this._tmpV.x * push;
      const czw = cam.position.z + this._tmpV.z * push;
      const tx = Math.round(cxw / texel) * texel;
      const tz = Math.round(czw / texel) * texel;
      const ty = Math.round(this.heightAt(tx, tz) / texel) * texel;
      this.sun.target.position.set(tx, ty, tz);
      this.sun.target.updateMatrixWorld();
      if (this._standalone) {
        this.sun.position.set(
          tx + this._sunDir.x * S.shadowSunDistance,
          ty + this._sunDir.y * S.shadowSunDistance,
          tz + this._sunDir.z * S.shadowSunDistance
        );
      }
      this.sky?.setSun(this._sunDir);
    }

    if (this.windMaterial) {
      this.windMaterial.userData.uniforms.uTime.value = this._elapsed;
    }
    this.sky?.update(this._elapsed, cam.position);
    this._v ??= new THREE.Vector3();
    this._v.set(streamX, ctx.time.frame > 2 ? cam.position.y : this.spawnPoint.y + 1.7, streamZ);
    this.scatter?.update(this._v);
    this.vehicles?.update(this._v);
    this._fire?.update(this._elapsed);
    this.grass?.update(this._v, this._elapsed, this._playerApi?.position);

    // Discovery.
    for (const l of this.landmarks) {
      if (this._discovered.has(l.id)) continue;
      const dx = px - l.position.x, dz = pz - l.position.z;
      if (dx * dx + dz * dz < l.discoverRadius * l.discoverRadius) {
        this._discovered.add(l.id);
        ctx.bus.emit('world:discovered', { locationId: l.id, label: l.label });
      }
    }
  }

  // =============================================================== DISPOSE

  dispose() {
    const ctx = this.ctx;
    this.quadtree?.dispose();
    this.terrainMaterial?.dispose();
    this.splat?.dispose();
    this.ground?.dispose();
    this.textures?.macro.dispose();
    this.scatter?.dispose();
    this.grass?.dispose();
    this.arch?.dispose();
    this.vehicles?.dispose();
    this.windMaterial?.dispose();
    this.materials?.dispose();
    this.sky?.dispose();
    for (const g of this._groups) {
      g.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
      ctx?.scene.remove(g);
    }
    for (const d of this._disposables) d.dispose?.();
    if (ctx) {
      ctx.scene.remove(this.quadtree.group);
      if (this.sun) { ctx.scene.remove(this.sun); ctx.scene.remove(this.sun.target); }
      if (this.hemi && this._ownsHemi) ctx.scene.remove(this.hemi);
    }
    if (window.__worldDebug__) delete window.__worldDebug__;
  }
}

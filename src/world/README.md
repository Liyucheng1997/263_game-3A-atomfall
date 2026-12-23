# WORLD — terrain, sky, sun, and everything built on them

Owned files: `WorldModule.js`, `terrain/**`, `props/**`.
(`EnvironmentStory.js` and `story/**` belong to the STORY agent.)

A 1600 m × 1600 m eroded wasteland with an authored composition: a blast crater
in the south-east that the interstate drives straight into, a ruined main-street
town in the middle distance, a vault door cut into a hillside in the west, and a
ring of border mountains so the horizon is never just fog.

---

## 1. The service

```js
ctx.get('world') // -> {
  spawnPoint: Vector3,          // authored bluff, validated for slope + sight line
  spawnYaw: number,             // CAMERA yaw (see the note in §7)
  halfExtent: 780,              // playable clamp; rim mountains lie beyond
  mapSize: 1600,

  heightAt(x, z): number,                 // bilinear on the source array, no raycast
  normalAt(x, z, out?): Vector3,          // central differences on the heightmap
  surfaceAt(x, z): 'dirt'|'sand'|'ash'|'asphalt'|'rubble'|'metal'|'irradiated'|'grass',
  slopeAt(x, z): number,                  // 0 flat .. 1 vertical
  radiationAt(x, z): number,              // 0 .. 1, crater-centred
  biomeAt(x, z): string,
  isSafe(x, z): boolean,                  // radiation < 0.16

  raycastTerrain(origin, dir, far?, out?) // ray-march the heightfield (see §5)

  sun: DirectionalLight,        // WORLD owns the object + cascade; RENDER drives it
  hemisphere, sky,              // null when RENDER is present — it owns atmosphere
  landmarks: [{ id, label, position: Vector3, radius, biome, discoverRadius }],
  interiors: [{ id, label, bounds: Box3 }],

  landmarkAt(x, z),
  sampleSpawnPosition(near, radius?, out?): Vector3,   // standable, unoccupied, safe
  setSunDirection(dir),
  stats(),
}
```

Events emitted: `world:discovered { locationId, label }`.

---

## 2. Landmark ids

| id | label | where | role |
|---|---|---|---|
| `crater` | GROUND ZERO | +415, −255 | anchor landmark, source of the irradiated zone |
| `coldspring` | COLD SPRING | −150, −215 | the ruined town, twelve structures |
| `vault` | VAULT-COR 12 | −455, +268 | cog door in a hillside |
| `overpass` | COLLAPSED OVERPASS | +95, +55 | the broken highway span |
| `watertower` | SADDLEBACK TANK | +268, +335 | tall thin silhouette, east |
| `relay` | RELAY STATION AX-9 | −545, −505 | 52 m lattice mast on the highest mesa |
| `drivein` | STARLITE DRIVE-IN | +462, +292 | 30 m screen |
| `redcomet` | RED COMET FUEL | +22, −108 | gas station on the town spur |

Interiors (enterable, registered in `world.interiors`): `int_diner`,
`int_church`, `int_vault`, `int_gasstation`, plus three storefronts
(`FIVE & DIME`, `HARDWARE`, `GROCER`) and one house.

---

## 3. Surface ids

Eight splat layers, indexed positionally by the shader
(`terrain/Layout.js: SURFACE_LAYERS`) and mapped to the contract's ids
(`SURFACE_CONTRACT_ID`):

| # | layer | `surfaceAt` returns | driven by |
|---|---|---|---|
| 0 | dirt | `dirt` | default ground |
| 1 | cracked | `dirt` | riverbed + flat low playa |
| 2 | sand | `sand` | flat ground, hollows, macro patches |
| 3 | gravel | `rubble` | slope, convex breaks, talus aprons |
| 4 | ash | `ash` | crater radiation + downwind plume |
| 5 | asphalt | `asphalt` | graded road raster |
| 6 | grass | `grass` | low slope, off the hot zone, river banks |
| 7 | glass | `irradiated` | the vitrified crater pan |

`metal` is never returned by `surfaceAt` — it comes from prop collision, not
from the ground.

---

## 4. Terrain pipeline

`terrain/HeightField.js`, resolution 1024², 1.5625 m per cell.

1. **Landform** — domain-warped continental fBm + terraced ridged multifractal
   for mesas, masked into belts, plus a border mountain rim. Evaluated at 256
   and upsampled, because this is the expensive per-sample maths.
2. **Detail** — two octaves at 512.
3. **Hydraulic erosion** — 18 000 droplets, 42 steps, radius-3 deposition brush.
   This is what produces gullies feeding alluvial fans, and it is the single
   biggest difference between this and a noise function.
4. **Thermal erosion** — five slump passes to the angle of repose (talus).
5. **Refine** — upsample to 1024, smooth, add the finest octave.
6. **Hydrology** — bucket-sorted flow accumulation carves tributary gullies;
   the authored dry riverbed is carved as a parabolic channel with cut banks.
7. **Landmarks** — hill/mesa stamps, then the crater: bowl, overturned rim,
   radial ejecta rays and scours, flat vitrified pan.
8. **Grading** — building pads and road corridors (smoothed longitudinal
   profile, crowned carriageway), then a light global smooth.
9. **Derive** — slope, curvature, flow, road, river and radiation rasters.

`heightAt` bilinearly samples `hf.height` directly. `normalAt` is central
differences at one cell spacing, so it is identical at every LOD — which is
what actually makes chunk seams disappear.

### Material

`terrain/TerrainMaterial.js` extends `MeshStandardMaterial` via
`onBeforeCompile`, keeping real PBR, shadows, IBL and fog.

- **Triplanar** projection at two scales (fine 2.5 m/tile, mid 9.5 m/tile) plus
  a coarse 2D pass and a map-sized non-repeating macro texture.
- **Height blending**: layers compete on `weight + layerHeight × blendSharp`
  inside a `blendDepth` window, so gravel interlocks into the gaps between mud
  slabs instead of cross-dissolving.
- **Three separate heights per layer** — blend height (mid/coarse only), colour
  height (coarse), shading height (carries the fine octave). Mixing these up is
  what produces salt-and-pepper stipple; see the comment block in the shader.
- **Derivative bump** from the blended shading height, faded with distance.
- Weights come from two 1024² `DataTexture` splat maps computed on the CPU from
  slope, curvature, altitude, flow, road/river rasters and crater distance.

`terrain/TerrainTextures.js` bakes the detail texture with an **octave budget**:
no fBm octave whose lattice cell lands on fewer than six texels is written,
because such octaves are unresolvable white noise that aliases into stipple.

### LOD

`terrain/TerrainQuadtree.js`. Root 1600 m, five levels, 50 m leaves, 40 quads
per node at every level. Selection is recursive descent on box distance;
meshes are built lazily with a per-frame budget and cached LRU, and the visible
set only swaps once every node it needs is resident, so no hole ever shows.
Seams are covered by a skirt shaded with the border normal.

---

## 5. Collision

- `ctx.collision.setTerrainProvider({ heightAt, normalAt })`.
- One `addBox` per wall quarter-segment, per pier, per pole, per large rock and
  per tree — about 2 000 boxes, spatially hashed by `CollisionWorld`.
- Bullets: each district registers **one merged, non-drawing box proxy**
  (`colorWrite = false`, `depthWrite = false`) with
  `addMesh(mesh, { solid: false, raycast: true })`. Raycasting the real merged
  district geometry would mean scanning hundreds of thousands of triangles with
  no BVH; the proxy is a few thousand and returns the correct point and face
  normal.
- **Terrain is deliberately not in the raycast group.** Use
  `world.raycastTerrain(origin, dir, far)` — a ray march over the heightfield,
  exact and an order of magnitude cheaper than a mesh hit.

---

## 6. Props

`props/GeoKit.js` is the toolkit:

- `MeshBuilder` accumulates primitives tagged by material and merges them into
  one mesh per material per district (~9 draw calls for the whole town).
- `wall(B, mat, opts)` builds a wall as a run of columns with a coherent damage
  profile, so it genuinely loses its top-left corner, drops rubble where the
  masonry went, and leaves rebar standing where concrete spalled.
- `deck(B, mat, opts)` builds roofs and floors as panels with a coherent
  collapse hole and exposed joists beneath.
- `sweptBody(profile, length)` sweeps a superellipse cross-section — this is
  what gives the cars their pontoon fenders and wrap-around greenhouse.
- `projectUV(geo, 1)` box-projects UVs in metres, so a 0.4 m crate and a 14 m
  wall share texel density from one material.
- `tint(geo, colour, opts)` bakes grime into vertex colours: downward
  darkening, upward bleaching, per-piece jitter. Colour variation is vertex
  colour, not extra materials.

Builders:

| file | builders |
|---|---|
| `Buildings.js` | `buildStorefront`, `buildDiner`, `buildHouse`, `buildChurch`, `buildGasStation`, `buildBrickShell` |
| `Town.js` | `buildTown` — lays the above along the graded main street |
| `Highway.js` | `buildHighway` — deck, girders, jersey barriers, hammerhead piers, ragged break with rebar, fallen slab, jammed traffic |
| `Vault.js` | `buildVault` — cog door, blast surround, tunnel, gantry |
| `Landmarks.js` | `buildWaterTower`, `buildRadioMast`, `buildDriveIn`, `buildBillboard`, `buildPowerLine`, `buildFenceLine` |
| `CarSculpt.js` | `sculptCarFleet()`: car wrecks sculpted as solids, three LODs |
| `Settlement.js` | `buildSettlement()`, `createFire()`: the Kettle Spring camp around the spawn |
| `ArchForge.js` | `archMaterial()`, `rockMaterial()`: GPU-composed building and rock surfaces |
| `Sculpt.js`, `LodField.js`, `GrassField.js` | sculpted rocks and plants, instanced LOD fields, camera-following grass |
| `Scatter.js` | rocks, outcrops, dead cottonwoods, scrub, tumbleweed, drums, crates, tyres, carts, mattresses, appliances, bones, rubble + `scatterWorld` |
| `Vegetation.js` | grass tufts + `createWindMaterial` (vertex-shader sway) |

Everything appearing more than a handful of times goes through
`props/LodField.js`, which stamps merged prototypes as `InstancedMesh` with
per-instance colour.

`Scatter.js` exports `corridorSampler(points, rnd, spread)` — uniform sampling
over 2.5 km² almost never lands on a 17 m riverbed, so anything whose density
follows the water line has to be sampled along it.

---

## 7. Tuning constants

All exported and reachable from `window.__worldDebug__.tuning`:

| where | what |
|---|---|
| `terrain/Layout.js` | `MAP_SIZE`, `HALF_EXTENT`, `LANDMARKS`, `SPAWN`, `HIGHWAY`, `HIGHWAY_BREAK`, `ROADS`, `RIVER`, `TERRAIN_STAMPS`, `PADS`, `SURFACE_LAYERS` |
| `terrain/HeightField.js` | `TERRAIN_TUNING` — erosion, crater, river, rim, amplitudes |
| `terrain/TerrainMaterial.js` | `MATERIAL_TUNING` — detail scales, `blendSharp`, `blendDepth`, `bumpScale`, fade distances |
| `terrain/TerrainQuadtree.js` | `QUADTREE_TUNING` — `nodeRes`, `splitFactor`, `viewDistance`, build budget, cache size |
| `WorldModule.js` | `SUN_TUNING` — elevation, azimuth, intensity, shadow extent/bias |
| `props/Highway.js` | `HIGHWAY_TUNING` |
| `props/Vault.js` | `VAULT_TUNING` |
| `props/Vegetation.js` | `WIND_TUNING` |
| `props/Materials.js` | `ART_IDS` (our ten slots → ART's library), `PROP_PALETTE` |

### Yaw convention

`spawnYaw` is the **camera** yaw. With `rotation.order = 'YXZ'` and
`rotation.y = yaw`, three's camera looks along `(-sin yaw, 0, -cos yaw)`.
`WorldModule.yawLookingAt(x, z, tx, tz)` is the single place that encodes it.

Note that `PlayerController._forward` uses `(sin yaw, 0, cos yaw)`, which is
180° from where the camera points — flagged to core.

---

## 8. Debug hook

```js
window.__worldDebug__ = {
  goto(id) / teleport(id),   // 'spawn','town','crater','vault','overpass',
                             // 'watertower','relay','drivein','redcomet','highway'
  list(),                    // landmark ids + world positions
  viewpoints(),              // valid goto ids
  stats(),                   // draw calls, triangles, terrain nodes, instance
                             // counts per kind, boot phase timings
  sampleAt(x, z),            // height, slope, surface, biome, radiation
  setSunAngle(elev, azim),
  tuning,
}
```

Each viewpoint stands on the axis of its subject and looks down it, and is
slid to the nearest standable ground by `_standableNear` so a terrain tweak
cannot bury the review camera in a hillside.

---

## 9. Budget and culling

Measured with `__worldDebug__.stats()` at 900×506 with every module loaded, at
17:30 (the most expensive hour — a 5-degree sun puts the whole cascade to work).
Numbers include the shadow pass, which is roughly half of them.

| framing | draw calls | triangles | same framing, turned 180° |
|---|---|---|---|
| spawn | 535 | 2.08 M | 334 / 1.34 M |
| town | 380 | 1.94 M | 241 / 1.38 M |
| overpass | 435 | 2.09 M | 219 / 1.20 M |
| drive-in | 469 | 2.13 M | 271 / 1.32 M |

The 180° column is the point: triangle counts now **halve** when the camera
turns away, which they did not before. Everything that spans distance is
spatially tiled so the frustum has something to reject —
`MeshBuilder.build({ tileSize })` buckets merged district geometry by centroid,
`LodField.build()` buckets instances, and the collision proxies are
tiled the same way. `DISTRICT_TILE = 420` and `cellSize = 620` are the knee of
the curve: finer tiles cull better and cost more calls.

- terrain: 85–100 nodes visible, ~150–350 k triangles
- one shadow-casting light (the sun), fitted cascade, ±190 m pushed forward
  along the view vector; `shadowFar = sunDistance + extent * 2.2`
- casters: districts, scatter, vehicles, terrain nodes ≤240 m. Grass receives
  shadow but does not cast — thousands of 12-triangle tufts are the worst value
  per shadow draw call in the world.
- collision: ~1 960 AABBs, ~16 tiled raycast proxies

---

## 10. What WORLD still needs from others

- **RENDER** — see §11. Also: WORLD adds no ambient light, no fog, no sky and
  no background when RENDER is present; all of that is RENDER's.
- **ART** — materials resolve through `ART_IDS`. If ART adds a dedicated rock
  material we would take it for the scatter (currently rocks borrow
  `concrete_cracked`).
- **COMBAT** — please use `world.raycastTerrain` for ground hits rather than
  expecting terrain triangles in `collision.raycastGroup`.
- **ENTITIES** — `world.sampleSpawnPosition(near, radius)` returns a standable,
  unoccupied, non-irradiated point.
- **HUD / PIPBOY** — `world.landmarks` carries `id`, `label`, `position`,
  `radius`, `discoverRadius`; `world:discovered` fires on approach.

## 11. Known issues

**Not yet done: true cascaded shadow maps.** The cascade is a single fitted
ortho box rather than the three-cascade split the round-5 review asked for.
three has no native CSM and the examples' `CSM` helper takes ownership of the
light — which RENDER adopts and drives — so splitting it properly needs a
contract between WORLD and RENDER about who owns which of the three lights.
The fitted single cascade covers 380 m of the view, which is where the review's
missing shadows were; beyond that there are still none.

## 12. Known cross-module issue

Standing on high ground (the spawn bluff at y ≈ 115 m over a valley at y ≈ 25 m)
the composited frame goes black, while `renderer.render(scene, camera)` of the
same frame is a correct, well-lit vista. Reproduced with post disabled vs.
enabled. The most likely cause is RENDER's ground-fog base tracking
`world.heightAt(camera)`: on a mesa the fog base sits ~90 m above the terrain
being looked at, so the whole valley drowns. Raised with RENDER.

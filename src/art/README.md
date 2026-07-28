# ART — surfaces, signage, decals, palette

Everything in ATOMFALL that has a colour comes from here. There are no image
files in this project and there never will be: every texture below is
synthesised in code, deterministically, from a seed.

Boot cost is deliberately tiny. `ArtDirection.init` publishes the service and
runs one throwaway 128² bake to warm the JIT — **45–250 ms** depending on the
machine. It bakes no real material at boot: every surface is built on first
request and cached forever after, so you only pay for what the level uses. A
typical scene pulls 13 materials for ~3.7 s total, spread across WORLD's init.

**Look at it:** open `http://127.0.0.1:5173/src/art/preview.html`. Every
material, decal, sign style and brand mark, on a sphere and a slab, under any
of the five time-of-day grades. It loads only `src/art`, so it works even when
the rest of the game is mid-refactor.

**Inspect one thing in-game:** `window.__artPreview__('rusted_steel')` drops a
lit test sphere, plane and cube two metres in front of the camera.
`__artPreview__()` lists every id; `__artPreview__(null)` hides it.

---

## The service

```js
const art = ctx.get('art');   // always handle undefined
```

| Member | Notes |
|---|---|
| `palette` | `Record<string, THREE.Color>` — see the table below |
| `paletteHex` | the same table as CSS strings, for canvas work |
| `timeOfDayGrades` | `dawn · noon · afternoon · dusk · night · radstorm` |
| `gradeAtHour(h)` | blends the table at any clock hour (excludes radstorm) |
| `brands` | the in-world brand kit |
| `material(id, overrides?)` | cached; `id` may be generic (see aliases) |
| `materialForSize(id, wM, hM, overrides?)` | same, with UV repeat solved for a real panel size |
| `uvRepeatFor(id, wM, hM)` | just the repeat numbers |
| `materialInfo(id)` | `{ id, label, tile, resolution, texelsPerMetre, notes }` |
| `resolveMaterialId(id)` | generic id → real id, or `null` |
| `registerMaterial(id, factory)` | claim an id of your own |
| `texture(id, { channel })` | `albedo` (default) · `normal` · `orm` · `roughness` · `ao` · `metalness` · `emissive` |
| `textureSet(id)` | the whole set at once |
| `decal(id)` | transparent `CanvasTexture` |
| `decalMaterial(id, overrides?)` | ready-to-use, polygon-offset, depth-write off |
| `sign(text, style?)` | rendered retro signage |
| `signCanvas(text, style?)` | the raw canvas, if you want to composite further |
| `brandLogo(brandId)` / `brandLogoCanvas(brandId, size?)` | logo marks |
| `environment(tod?)` | **equirect sky for IBL — see the warning below** |
| `normalFromHeight(height, strength?)` | Sobel → `Uint8ClampedArray` RGBA |
| `aoFromHeight(height, opts?)` | multi-scale cavity → `Field` |
| `makeGrunge(opts)` | a weathering mask → `Field` |
| `noise` | `{ Field, fbmTile, warpedTile, worleyTile, crackTile, stripeTile, brickTile, plankTile, dotTile, streakTile, scratchTile, gradientTile }` |
| `canvasTexture(canvas, opts)` / `makeCanvas(w, h?)` | texture plumbing with the project's sampling defaults |
| `ids` | `{ materials, aliases, decals, signStyles, brands, palette }` |
| `prewarm(ids, budgetMs?)` | bake ahead of time, yielding between each |
| `stats()` | `{ bakes, ms, materials }` |

### ⚠ Metals need a scene environment

A `metalness = 1` surface with no `scene.environment` receives only direct
specular and renders **black**. That is chrome, vault plate, galvanised sheet
and every bare-metal scratch in the project.

ART installs `scene.environment = art.environment('noon')` on `engine:booted`
**only if nobody else has claimed it**. RENDER or WORLD should overwrite it
with the current time of day:

```js
scene.environment = art.environment('dusk');   // or a grade object
scene.environmentIntensity = 0.65;
```

---

## Materials

`tile` is how many metres of world one UV tile covers. Resolution is chosen to
hold texel density in a one-stop band rather than to fill memory: props at
256², architecture and terrain at 512², one hero at 1024².

**Use `materialForSize`.** It is the whole reason a 4 m wall and a 0.4 m crate
do not look like they came from different games:

```js
const wall = art.materialForSize('concrete', 6, 3);   // repeat solved for you
```

| id | tile (m) | res | texels/m | what it is |
|---|---|---|---|---|
| `rusted_steel` | 2.0 | 512 | 256 | structural steel two decades past its last coat |
| `painted_steel_faded` | 2.0 | 512 | 256 | olive drab over red-oxide primer, peeling, chalked |
| `galvanised_corrugated` | 2.5 | 512 | 205 | barn/shack roofing, spangled zinc, rust in the valleys |
| `chrome_pitted` | 1.0 | 256 | 256 | tailfin and bumper chrome, plating going |
| `vault_steel` | 2.5 | 512 | 205 | riveted shelter plate, polished at hand height |
| `copper_verdigris` | 1.5 | 512 | 341 | roof flashing, green running out of the pits |
| `concrete_cracked` | 3.0 | **1024** | 341 | board-formed concrete, aggregate, rebar rust, cracks |
| `concrete_stained` | 3.0 | 512 | 171 | underpass concrete: runs, soot, mould, efflorescence |
| `plaster_cracked` | 2.0 | 512 | 256 | interior lime plaster, spalls off to show the lath |
| `brick_scorched` | 1.35 | 512 | 379 | 84 mm courses, blast-blackened, spalled, salted |
| `asphalt_cracked` | 4.0 | 512 | 128 | highway: alligator cracking, tar patches, oil |
| `dry_dirt` | 4.0 | 512 | 128 | default wasteland ground |
| `cracked_earth` | 4.0 | 512 | 128 | dry lakebed, curled plates, black fissures |
| `sand_drift` | 4.0 | 512 | 128 | wind ripples with a directional bias |
| `ash` | 4.0 | 512 | 128 | soft grey powder over charcoal, low contrast on purpose |
| `bone_bleached` | 0.6 | 256 | 427 | skulls, ribs, antler; dirt in the pores |
| `dead_wood` | 1.5 | 512 | 341 | silvered, checked, knotted; grain runs along V |
| `weathered_plank` | 2.0 | 512 | 256 | five 40 cm boards, rusted nails, paint remnants |
| `canvas_tarp` | 2.0 | 512 | 256 | army duck: woven, mildewed, water-ringed |
| `leather_worn` | 1.0 | 256 | 256 | jacket and holster; polished where it flexes |
| `rubber_perished` | 1.0 | 256 | 256 | tyres and hoses gone chalky and crazed |
| `bakelite_cream` | 0.8 | 256 | 320 | radio and telephone housings, marbled, yellowed |
| `enamel_appliance_turquoise` | 1.0 | 256 | 256 | fired porcelain enamel, chipped to black iron |
| `vinyl_diner_red` | 1.2 | 256 | 213 | buttoned booth vinyl, split seams show pale foam |
| `glass_dirty` | 2.0 | 512 | 256 | window glass — grime raises opacity *and* roughness |
| `glass_shattered` | 2.0 | 512 | 256 | impact star + crack web, some shards gone |
| `nixie_glass` | 0.3 | 256 | 853 | anode mesh, cathode digits, orange neon |
| `phosphor_green` | 0.5 | 256 | 512 | terminal CRT — the only acid green in the project |
| `neon_tube` | 0.6 | 256 | 427 | ruby neon, hot core, dusty top, one dead segment |
| `emissive_panel` | 0.7 | 256 | 366 | **colour is a parameter** — see below |

### Overrides

```js
art.material('rusted_steel', {
  repeat: [4, 2],        // clones the maps (shared GPU source, so it is cheap)
  color: '#8a8f94',      // tints the albedo
  roughness: 0.8,        // scales the roughness map
  side: THREE.DoubleSide,
  transparent: true, depthWrite: false,
});
```

Any material property works. Every distinct override set is cached separately.

### The parameterised emissive

`emissive_panel`'s emissive map is a near-white frosted diffuser, so its
`color` override sets the colour of the **light**, not of the plastic:

```js
art.material('emissive', { color: '#ffd27a', emissiveIntensity: 2.4 }); // warm fixture
art.material('emissive', { color: '#ff4a44', emissiveIntensity: 3.0 }); // warning lamp
art.material('emissive', { color: '#a8dcff' });                          // cold tube
```

### Generic aliases

Call `material()` with plain language; you get a genuinely different surface
for each. Unknown ids still fall back to `concrete_cracked`, but warn **once**.

| you ask for | you get |
|---|---|
| `concrete`, `cement`, `rubble`, `stone`, `rock` | `concrete_cracked` |
| `concrete_wall` | `concrete_stained` |
| `plaster`, `stucco`, `drywall`, `wall` | `plaster_cracked` |
| `brick`, `masonry` | `brick_scorched` |
| `metal`, `steel`, `iron`, `rust`, `scrap` | `rusted_steel` |
| `painted_metal`, `paint`, `machine` | `painted_steel_faded` |
| `corrugated`, `tin`, `roof`, `siding` | `galvanised_corrugated` |
| `chrome`, `trim` | `chrome_pitted` |
| `copper`, `brass`, `pipe` | `copper_verdigris` |
| `vault`, `bulkhead` | `vault_steel` |
| `wood`, `plank`, `board`, `fence` | `weathered_plank` |
| `timber`, `tree`, `trunk`, `bark`, `branch` | `dead_wood` |
| `asphalt`, `road`, `tarmac`, `pavement` | `asphalt_cracked` |
| `dirt`, `ground`, `soil`, `mud`, `gravel` | `dry_dirt` |
| `sand`, `dune` | `sand_drift` |
| `cracked`, `playa` | `cracked_earth` |
| `irradiated`, `soot` | `ash` |
| `glass`, `window`, `windshield` | `glass_dirty` |
| `broken_glass`, `shattered` | `glass_shattered` |
| `emissive`, `light`, `lamp`, `bulb` | `emissive_panel` |
| `neon` | `neon_tube` |
| `screen`, `terminal`, `crt`, `monitor` | `phosphor_green` |
| `gauge`, `nixie` | `nixie_glass` |
| `fabric`, `cloth`, `canvas`, `tarp`, `awning` | `canvas_tarp` |
| `leather` | `leather_worn` |
| `rubber`, `tyre`, `tire`, `hose` | `rubber_perished` |
| `plastic`, `bakelite` | `bakelite_cream` |
| `enamel`, `appliance`, `porcelain`, `counter` | `enamel_appliance_turquoise` |
| `vinyl`, `upholstery`, `seat`, `booth` | `vinyl_diner_red` |
| `bone`, `skeleton`, `skull` | `bone_bleached` |

Casing and hyphens are tolerated (`"Painted Metal"` → `painted_steel_faded`).

### Claiming your own id

```js
// a hand-built material
art.registerMaterial('my_thing', (art, overrides) =>
  new THREE.MeshStandardMaterial({ color: art.palette.oliveDrab, roughness: 0.9 }));

// or a recipe the forge bakes and caches for you
art.registerMaterial('my_thing', {
  tile: 1.5,
  bake(b) {
    const n = b.n;
    const f = art.noise.fbmTile(n, { seed: 1, freq: 6, octaves: 4 });
    b.paint(f, art.paletteHex.oliveDeep, art.paletteHex.oliveLight);
    b.roughness(f, 0.6, 0.95);
    b.addHeight(f, 0.1);
  },
});
```

---

## Signage

`art.sign(text, style)` → `CanvasTexture` (opaque, ClampToEdge, sRGB).
`style` is an id or `{ style, sub, brand, seed, ghost, fade, dirt, rust, w, h }`.
`ghost` (default `0.22`) is the fraction of letters that have faded away.

| style | canvas | what it is |
|---|---|---|
| `diner` | 1024×512 | chrome-bevel marquee, starbursts, script sub-line, bulb row |
| `motel` | 768×1024 | chevron band, slab word, half-dead NO VACANCY plate |
| `gasStation` | 512×640 | pylon: brand mark over a price board |
| `civilDefense` | 512×512 | trefoil, stencil authority type, capacity line |
| `billboard` | 1024×512 | brand mark, headline, torn poster paper |
| `roadSign` | 512×512 | destination plate, shot through with pellet holes |
| `storefront` | 1024×256 | long low hand-painted fascia |
| `vaultDoor` | 512×512 | number, cog, hazard trim |
| `warning` | 512×256 | diagonal hazard stripes, stencil word |

```js
art.sign('PROSPECT DINER', { style: 'diner', sub: 'open all nite' });
art.sign('RED COMET',      { style: 'gasStation', brand: 'RED_COMET' });
art.sign('DANGER',         'warning');
```

Every sign then goes through one weathering pass: blotchy sun fade biased to
the top, dirt washing up from the bottom, rust running out of each mounting
bolt, scratches, and paper grain.

### Brands — invent nothing, copy nothing

`art.brandLogo(id)` → transparent-ish `CanvasTexture` with the mark, name and
tagline. `ATOM_COLA`, `RED_COMET`, and `VAULT_COR` have drawn logo marks
(orbiting atom, swept comet, vault cog); the rest use a sunburst or roof mark.

| id | name | tagline |
|---|---|---|
| `ATOM_COLA` | ATOM-COLA | THE TASTE OF TOMORROW |
| `RED_COMET` | RED COMET FUEL | PUT A STAR IN YOUR TANK |
| `VAULT_COR` | VAULT-COR | A SAFER TOMORROW, TODAY |
| `SUNBEAM` | SUNBEAM APPLIANCES | BRIGHTENS EVERY HOME |
| `GENERAL_ATOMIC` | GENERAL ATOMIC | POWER FOR THE PEOPLE |
| `NUKALITE` | NUKALITE | LIGHT THAT NEVER QUITS |
| `HAPPY_HOMES` | HAPPY HOMES | YOUR CORNER OF THE FUTURE |
| `PROSPECT_DINER` | PROSPECT DINER | OPEN ALL NITE |

Reuse these names everywhere. A repeated brand across a map is what makes a
world feel authored rather than generated. **Never use a real Fallout name.**

---

## Decals

`art.decal(id)` → transparent `CanvasTexture` (ClampToEdge).
`art.decalMaterial(id, overrides?)` → transparent, `depthWrite: false`,
polygon-offset material ready for `DecalGeometry` or an offset quad.

| group | ids |
|---|---|
| ballistic | `bullet_9mm` `bullet_rifle` `bullet_50cal` `bullet_shotgun` |
| blood | `blood_fresh` `blood_dried` `blood_spray` `blood_pool` |
| fire & fluid | `scorch_small` `scorch_large` `burn_streak` `oil_stain` `oil_drip` |
| graffiti | `graffiti_still_here` `graffiti_dont_drink` `graffiti_they_lied` `graffiti_go_back` `graffiti_tally` |
| radiation | `rad_trefoil` `rad_trefoil_stencil` |
| stencils | `stencil_danger` `stencil_fallout_shelter` `stencil_keep_out` `stencil_quarantine` `stencil_no_entry` |
| factions | `faction_raider` `faction_civil_defense` `faction_vaultcor` |
| environment | `water_stain` `water_streak` `moss_patch` `mould_patch` `crack_web` `tire_skid` `dust_ring` `hand_print` |

Sizes are 128–512 px depending on the id. Every alpha edge is eroded and
speckled — nothing here has a clean circular boundary.

---

## Palette

`art.palette.rustOrange` is a `THREE.Color` in the renderer's working space;
`art.paletteHex.rustOrange` is `'#8c4a24'` for canvas work.

| group | names |
|---|---|
| bone | `boneBleached` `boneShadow` `boneDeep` `boneWhite` |
| rust | `rustBloom` `rustOrange` `rustDeep` `rustBleed` `primerOxide` |
| military | `oliveDrab` `oliveDeep` `oliveLight` `dieselBlue` `dieselDeep` `gunmetal` `steelBase` `steelBright` `chromeBase` `chromeHot` |
| dust & earth | `dustOchre` `dustPale` `dustDark` `dirtBrown` `clayRed` `sandPale` `sandShadow` |
| ash & concrete | `ashPale` `ashGrey` `soot` `charcoal` `concreteGrey` `concreteDark` `concreteLight` `asphaltBlack` `asphaltPale` |
| masonry & wood | `brickRed` `brickPale` `mortarGrey` `woodGrey` `woodBrown` `woodDeep` |
| organic | `canvasOlive` `canvasFaded` `leatherTan` `leatherDark` `rubberBlack` `rubberBloom` `bloodDried` `bloodFresh` `mossGreen` |
| pastel / diner | `fadedTurquoise` `turquoisePastel` `applianceCream` `applianceButter` `appliancePink` `applianceMint` `vinylRed` `vinylRedDeep` `dinerYellow` `bakeliteCream` `bakeliteBrown` |
| oxide | `copperBase` `copperBright` `verdigris` `verdigrisPale` `brassDull` |
| glass | `glassTeal` `glassGrime` |
| emissive (signage only) | `neonRuby` `neonAmber` `neonIce` `nixieOrange` |
| **the one accent** | `phosphorGreen` (+ `phosphorDim`, `phosphorGlow`, luminance variants of it) |
| atmosphere | `hazeDay` `hazeDusk` `hazeNight` `skyDay` `skyDusk` `skyNight` `radSickly` |

`phosphorGreen` belongs to Pip-Boy and terminal glass. **Nothing else may use
it.** Everything else in the project is desaturated.

### Time-of-day grades

`art.timeOfDayGrades[key]` for `dawn · noon · afternoon · dusk · night ·
radstorm`, or `art.gradeAtHour(17.5)` to blend. RENDER and WORLD must both
read this table or the world and the grade will disagree about what hour it is.

```js
{ hour, sun, sunIntensity, sunElevation, sunAzimuth,
  ambient, ground, ambientIntensity, sky, horizon,
  fog, fogDensity, haze, hazeStrength, exposure,
  bloom: { strength, threshold, radius },
  grade: { lift, gamma, gain, saturation, contrast, vignette } }
```

`radstorm` is a **weather override**, not a time — `gradeAtHour` never returns
it. Sun elevation never exceeds 58°: this project has one hard, low, warm sun
and long shadows, always.

---

## How the forge works

`TextureForge.js`, if you need to extend it.

- **Everything tiles perfectly.** Base noise is periodic — a wrapped-lattice
  Perlin and a wrapped Worley — so there is no seam and no mirror-blend
  contrast dip. `core/Noise.js` Simplex is used for the non-tiling work
  (decals, signage grime) where seams do not exist.
- **Spectral synthesis.** Each fBm octave is evaluated at a resolution matched
  to its own frequency and wrap-upsampled once. Octaves whose features would
  land on fewer than ~6 texels are dropped: they cost the most and contribute
  nothing but the salt-and-pepper aliasing that gives procedural work away.
- **ORM packing.** Occlusion, roughness and metalness ride in one texture
  (R/G/B) assigned to `aoMap`, `roughnessMap` and `metalnessMap` at once — one
  sampler instead of three. `Texture.channel` is 0, so it reads `uv`, and no
  geometry needs a second UV set.
- **Colour space.** Albedo and emissive are `SRGBColorSpace`; normal and ORM
  are `NoColorSpace`. Getting this backwards is what makes procedural work look
  washed out and plastic.
- **Roughness carries the story.** Never uniform, never plain noise: polished
  where hands go, matte where dust settles, glossy where oil pooled, dead flat
  where oxide has eaten the surface.
- **Deterministic.** Every texture is seeded from its id, so it is
  byte-identical across reloads.

Bake cost on a mid-range machine: 20–60 ms at 256², 90–200 ms at 512²,
~500 ms for the single 1024² hero. All lazy, all cached.

---

## What ART still needs from other modules

1. **RENDER / WORLD: own `scene.environment`.** Set it from
   `art.environment(tod)` whenever the time of day changes. ART only installs a
   noon default if nobody else has, and stale IBL will fight your grade.
2. **RENDER: drive post from `timeOfDayGrades`** — `exposure`, `bloom` and
   `grade` are already tuned per key.
3. **WORLD: use `materialForSize`,** not `material` + a hand-guessed repeat.
   That is the whole texel-density story.
4. **Nothing is needed from core.** No engine changes were required.

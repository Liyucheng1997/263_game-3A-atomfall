# ATOMFALL

A first-person post-apocalyptic RPG vertical slice built on Three.js. Every
texture, mesh, animation and sound in this project is **generated in code** —
there are no asset files, no downloads, and no external dependencies beyond
`three` and `vite`.

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # production bundle -> dist/
```

> **Original work, not affiliated with anyone.** This is an independent
> technical demo in the retrofuturist post-apocalyptic genre. It is not
> associated with, endorsed by, or derived from any commercial game or its
> publisher. Every name, mark, logo and character in it is invented for this
> project — VALCORP DYNAMICS, ARMLINK, ATOM-COLA, RED COMET, ATOM ANDY,
> Halloran, Meridian, Thresher — and no third-party trademark, asset or code is
> included. All content is procedurally generated at runtime.

Click to lock the pointer. `WASD` move · `Shift` sprint · `C` crouch, or slide
out of a sprint · `Space` jump, and climb a ledge you jump at · `Mouse 1/2` fire
and aim · `R` reload · `V` bash · `1-9` weapons · `Q` V.A.T.S. · `E` use, and
search a body · `Z` stimpak · `F` torch · `Tab` ARMLINK · `O` settings · `P` perf
readout · `Esc` pause.

The game saves itself (every 30 s, on pausing, on quest progress) to
`localStorage`. Press `N` on the boot screen, or use the pause menu, to start over.

---

## What's in it

| System | Highlights |
|---|---|
| **Terrain** | 1600 m heightfield: droplet hydraulic erosion, thermal slumping, flow-accumulation gullies, a blast crater with vitrified pan. Quadtree LOD, 8 height-blended ground layers whose albedo, height and normals are composed on the GPU at boot (`GroundForge.js`) into texture arrays, with parallax up close. |
| **World** | A lived-in camp at Kettle Spring, a 12-structure town with 7 enterable interiors, elevated interstate, vault door, drive-in, relay mast. Rocks, trees, scrub and car wrecks are sculpted, not assembled; a GPU grass field follows the camera; ~1 900 collision AABBs. |
| **Environmental storytelling** | 22 authored vignettes, none of them labelled. Nine skeletons still queuing at a door that never opened. A cellar with 411 tally marks, the last stroke unfinished. A checkpoint whose sandbags face *away* from the city, all the brass on the soldiers' side. |
| **Rendering** | Three cascaded shadow maps with contact-hardening penumbrae, temporal anti-aliasing, ground-truth ambient occlusion, volumetric sun shafts marched through the cascades, a progressively rendered volumetric cloud dome, auto exposure, aerial perspective sharing the sky's scattering. Rayleigh/Mie sky, 10 grades, 6 weather states. |
| **Art** | Periodic Perlin/Worley (seamless tiling), spectral fBm that drops sub-6-texel octaves, ORM channel packing, 30 materials + 94 aliases, 9 sign styles, 36 decals, 82-colour palette. |
| **Weapons** | 12 procedural weapons with worn edges, straight-grained wood and sculpted gloved hands. Aperture, notch, reflex and scoped sights solved analytically onto the optical axis; spring sway, accumulating muzzle climb, two-bone IK arms parented into the weapon. |
| **Entities** | 10 archetypes / 21 variants. People, dogs and roaches are sculpted from signed distance fields in web workers (`src/entities/sculpt/`), meshed, auto-skinned and given baked occlusion and three LODs. Distance-driven gait with foot IK, verlet ragdolls, dismemberment, HSM AI with a detection meter and cover seeking. |
| **Survival loop** | Fight, search the bodies, patch up, follow the marker, get paid. Weapons are taken off whoever was carrying them; clearing a camp pays a bounty and stays cleared; everything is autosaved (`src/systems/survival/`). |
| **V.A.T.S.** | Rayleigh hit-chance model with eight declared penalty factors and raycast-sampled visibility. Time 1 → 0.06 → 0.18 with a 0.05 impact crush; never paused. Cinematic rig cuts *on* the shot; kill cam tracks the ragdoll. |
| **ARMLINK** | A physical 3D device on the forearm. CRT shader with barrel distortion, aperture grille, phosphor persistence, halation and convergence error. 1-bit blitted font. 17 sub-tabs. The selected item's real mesh renders to a target and composites into the raster. |
| **HUD** | DOM/CSS/SVG — **zero draw calls**, 0.28–0.44 ms/frame. Segmented bars, needle rad gauge, compass tape, spread-driven crosshair, directional damage arcs. |
| **Dialogue** | Branching graph with renderable conditions, gate and roll skill checks always shown, per-NPC memory driving ordered greetings. 5-stage main line with three divergent endings, 5 side quests, 8 speakers, full terminal hack and lockpick minigames. |
| **Audio** | 115 synthesised patches, no audio files. 6-layer gunshots, source-filter creature vocals, Poisson-distributed Geiger, 5 procedural impulse responses, an AM radio chain playing sequenced period music over real chord forms with a DJ who reads your kill count. |

---

## Architecture

`src/core/Engine.js` owns the renderer, the frame loop and the module
lifecycle. Every feature is a module registered against a manifest in
`src/main.js`, resolved through `import.meta.glob` so a module that fails to
load degrades that one feature instead of blanking the screen.

Modules never import each other. They communicate through `ctx.bus`
(`EventBus`) and `ctx.services` (a service locator), which is what let a dozen
of them be built in parallel by separate authors.

**`CONTRACTS.md` is the source of truth** for module boundaries, service APIs,
event channels, the art direction bible, the performance budget, and the
settled-ownership table for contested scene state (`scene.environment`, the
sun, ambient light, the viewmodel draw, `time.scale`). Read it before changing
anything that crosses a module boundary.

---

## Review harness

```bash
node tools/shoot.mjs                    # all 12 canonical shots -> review/round-N/
node tools/shoot.mjs --only 06-weapon-ads,12-night
node tools/gpucheck.mjs                 # probe available WebGL backends
```

It builds a production bundle and serves it **frozen**, because capturing
against the dev server means Vite hot-reloads the page mid-shot and silently
produces a picture of the boot screen. It runs on hardware ANGLE/D3D11 —
SwiftShader takes ~3.6 s per composited frame here and blows every timeout.

Each round writes PNGs, `report.json` (services online, per-shot draw calls and
triangles, console output, modules that failed to load) and `REVIEW.md`.

**A shot whose setup throws is marked `INVALID — DO NOT REVIEW`.** This exists
because an earlier revision called `__renderDebug__?.setTimeOfDay?.()` when the
method is named `timeOfDay`; optional chaining swallowed it, and three rounds
of "golden hour", "rad storm" and "night" were plain daylight frames that
nobody caught. Silent no-ops in a verification tool are worse than no tool.

`review/RUBRIC.md` is the grading scheme used by the adversarial reviewers.

---

## Lessons this codebase paid for

Recorded because each one cost real time and every one of them is a trap that
looks like success from the inside.

- **Verify in the state that gets reviewed.** Weapon ADS was measured as
  correct in a pointer-locked browser and was genuinely broken in the harness's
  unlocked state — the one state anybody ever screenshots. The solver was
  verified; the state under review was not.
- **Sample the pixels, don't trust the change.** Raising weapon metalness to
  physical values looked like a clean win and aliased the normal map into hard
  specular sparkle — 4.13% of scope pixels clipped, reading as crumpled foil.
  Only a histogram caught it.
- **Measure the field before tuning a threshold.** `stratusCover = 0.72` against
  a cloud-deck field with mean 0.500 and sd 0.070 is dead across the entire sky.
  Three weather presets had thresholds in the same dead zone.
- **"Claim it only if nobody else has" is not ownership.** Two modules deferring
  to each other over `scene.environment` produced a boot-order-dependent winner,
  and metal surfaces rendered black when the wrong one won.
- **A contract that contradicts shipped code is worse than no contract.** An
  earlier revision of `CONTRACTS.md` invented an `ai:detection` channel that
  nothing emitted, while consumers probed four spellings of the real one.
- **`Object3D.lookAt` points +Z; a camera looks down −Z.** Two camera rigs aimed
  180° away before anyone noticed.
- **`setSize(w, h, false)` is a trap after a plain `setSize`.** The constructor's
  call writes an inline px width/height onto the canvas; passing `updateStyle:
  false` on every later resize leaves that stale inline style pinned, beating
  the stylesheet's `width: 100%`. The game renders into its original rectangle
  and the rest of the window stays black. Listening only to `window.resize`
  compounds it — a container can change size on its own (side panel, docked
  inspector, split view) without the window ever resizing. Use a
  `ResizeObserver` on the container. Regression test: `tools/resizecheck.mjs`.
- **Correct is not the same as legible.** A physically accurate 300-triad
  aperture grille and 384 scanlines are sub-pixel at the size the ARMLINK tube
  occupies, so they resolved into a flat grey veil. Coarsening to 118/150 —
  technically wrong — looks right.
- **A program's variant depends on where it is drawn.** Warming shaders with
  `compileAsync(scene)` compiled versions nobody used; the first frame then built
  sixty more, serially, for nine seconds. `Engine.warm()` walks a whole frame
  with drawing swapped for compiling instead.
- **Clear the callback after calling it.** `ClipPlayer` dropped its listener before
  reporting `end`, so equipping never finished and the new gun could not fire.
- **A bounding sphere reaches the corners.** Terrain tiles measured theirs to the
  edge, and the ground under the player was culled at some angles.

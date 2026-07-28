# ROUND 5 — ENVIRONMENT & RENDERING CRITIQUE

Reviewer scope: shots 01, 02, 03, 04, 11, 12. Rubric: `review/RUBRIC.md`.
Contracts checked: `CONTRACTS.md` §5 (art direction), §6 (performance).

---

## ROUND 5 VERDICT: **FAIL**

Three of the six shots I was given do not depict the thing they are named after.
The renderer is not the reason. The capture harness calls an API that does not
exist, and the calls are optional-chained, so they no-op in silence. Round 5
did not test golden hour, radiation storm or night. It tested 16:30 clear
weather six times, twice with a Pip-Boy in the way.

---

## AUTOMATIC FAILURES

**AF-1 — Three shots are not the shot. (Blocks the round.)**

`tools/shots.config.mjs` calls `window.__renderDebug__.setTimeOfDay(...)` and
`window.__renderDebug__.setWeather(...)`. Those methods do not exist.
`RenderPipeline._installDebugHook()` (`src/render/RenderPipeline.js:722-785`)
publishes **`timeOfDay(h)`** and **`weather(id, i, blend)`** — no `set`
prefix. The `set` prefix exists only on the *service* object published at
`RenderPipeline.js:694`, which the harness does not use. Because the harness
writes `?.setTimeOfDay?.(17.6)`, the missing method is swallowed and the shot is
captured unchanged.

Proof from the images, not from the code: 02 is pixel-for-pixel 01 apart from
weapon sway, and `report.json` gives both **identical** triangle counts
(2,052,205) and identical draw calls (249). `sunDirectionAt(16.5)` puts the sun
at **19.7° elevation, azimuth 247.5°**; `sunDirectionAt(17.6)` puts it at
**5.3°, azimuth 264°**, which walks the keyframe table from sun colour
`[1.00, 0.85, 0.66]` @ I=3.45 to roughly `[1.00, 0.58, 0.27]` @ I=2.8. A 14°
elevation drop and that colour swing cannot be invisible. Nothing fired.

**AF-2 — Shots 11 and 12 are occluded by leftover UI state.**

The shot list never exits V.A.T.S. after shot 10 and never closes the Pip-Boy
after shot 08. Both 11 and 12 are captured with the Pip-Boy filling the left
third of frame, the V.A.T.S. overlay across the whole frame ("NO SHOTS QUEUED",
"KILL PROBABILITY 0%"), and the world reduced to a strip on the right. The only
difference between 11 and 12 is `LEFT LEG 95%` versus `RIGHT LEG 59%`. Neither
frame is a review of a radiation storm or of night. Both are unusable.

**AF-3 — Console is not clean. (CONTRACTS §7.2 violation, not a RUBRIC error.)**

`report.json.console` carries two warnings:

- `THREE.WebGLProgram: ... warning X3595: gradient instruction used in a loop
  with varying iteration; partial derivatives may have undefined value` — this
  is the terrain shader. `TerrainMaterial.js:249-250` takes `dFdx(gBumpH)` /
  `dFdy(gBumpH)` on a value accumulated in the `for (int i = 0; i < 8; i++)`
  loop at line 211. On the D3D backend the derivative of that value is formally
  undefined. It is currently producing *something*, but it is not guaranteed to
  and it is a candidate for the streaking in shot 04 (see 04 below).
- `[entities] unknown archetype "feral_ghoul"` — ENTITIES, out of my scope, but
  it means shot 09 spawned half of what it was asked for.

Zero `console.error`, so RUBRIC's hard error rule is not tripped. CONTRACTS §7
item 2 ("zero console errors **or warnings**") is.

**AF-4 — Repeating ground texture.**

`MATERIAL_TUNING.fineScale = 0.40` repeats/m. **Tile = 2.5 m.** Shot 03 shows
roughly 1.5 m to 9 m of ground, so the same cracked-slab motif appears about
three times up the frame. RUBRIC §2: "any repeated feature you can spot twice in
one frame is a fail." See 03.

**Not** automatic failures, for the record: no black frames, no missing
services (all 12 present), no browser-default type, no untextured grey material
in the six shots I reviewed. Draw calls 235-309 and 2.0-2.2 M triangles are
discussed under 01, where they matter most.

---

## PER SHOT

### 01-opening-vista ......... FAIL (composition 3, lighting 3, colour 4, materials 4, technical 5)

**What I see.** A concrete overpass enters top-left, runs down-right, and its
broken end is cropped by the frame edge before it reaches anything. Three piers.
Two flat grey mountain silhouettes far left and far right. Everything between
them is a single unbroken ochre plain that fills the bottom 55% of frame, one
mottled cracked-mud pattern at one scale, from 2 m to the horizon. The sky is a
grey-white vertical gradient with no cloud form at all and a horizon that lifts
to near-white. Two 8-pixel humanoid silhouettes at maybe 250-350 m are the only
things in the middle of frame. A pistol occupies the bottom-right corner.
**Nothing casts a shadow onto the ground.** Not the deck, not the piers, not the
two figures. Horizontal scanlines run over the entire viewport including the sky.

**What Fallout does here.** The FO3 Springvale/Megaton exit and the FNV Goodsprings
ridge both do five things this frame does not. (1) A single silhouette owns the
horizon line — the Washington Monument, the Lucky 38, a water tower — placed so
the eye lands on it within 200 ms, and the road leads to it. (2) The ground
inside 10 m carries three visibly different surfaces: broken asphalt, pale
gravel apron, dead olive scrub — different *hues*, not different noise. (3)
Shadows are long, hard-edged, and run 20-40 m across the ground from the low
sun; they are the primary depth cue and they are what tells you the overpass is
sitting on the ground rather than floating in front of it. (4) The sky is a
broken stratus deck with visible edges catching sun on one side and going
blue-grey on the other. (5) Distance goes *cool* — desaturated blue-grey — which
is what separates a 300 m ridge from a 900 m one.

**The gap.**

*Shadows.* `sun.castShadow` **is** on (`WorldModule.js:226`), the shadow map is
2048², bias and normalBias are sane, and WORLD snaps the target to whole shadow
texels every frame (`WorldModule.js:795-800`) — that part is correct and
careful. The problem is scope: `SUN_TUNING.shadowExtent = 62`
(`WorldModule.js:58`) makes the ortho box **124 m × 124 m centred on the
camera**, and `shadowFar = 340` with RENDER placing the light at
`sunDistance = 220` (`RenderPipeline.js:63, 527`). The composed vista in 01 runs
to roughly 800 m. The overpass deck, its piers, the mesa on the right and both
mountains are all **outside the cascade** — they are not rendered into the
shadow map at all, so they cannot cast. So the answer to "disabled `castShadow`,
a shadow camera that doesn't cover the view, or a shadow map washed out by
ambient" is unambiguously **the second**. This is also why shot 04 *does* show
ground shadowing (the ruin is inside 62 m) — it is the control that proves the
pipeline works.

Two secondary contributors that keep even the near field flat:
`QUADTREE_TUNING.shadowSize = 110` (`TerrainQuadtree.js:39`) means only terrain
nodes ≤110 m cast, so no hill ever shadows the valley below it; and
`veg.build({ castShadow: false })` (`WorldModule.js:420`) means every bush and
tuft is ungrounded by construction.

*Ambient is a contributing, not primary, cause.* At elevation 0.338 the table
gives sun I≈3.45 against hemi I≈1.04 with sky colour ≈`[0.51, 0.55, 0.64]`. That
is a 3.3:1 key-to-fill in three's units before the analytic aerial-perspective
pass lifts the whole image. It is soft, but it is not what is removing the
shadows — there are no shadows to wash out.

*Sky.* The cloud decks are authored and the shader is good
(`src/render/Sky.js:108-218`, three incommensurate octaves, sunward
self-shadow term, dithered output). They are switched off by their own
thresholds. `deck()` returns `d = 0.50·a + 0.31·b + 0.19·c` where a, b, c are
noise channels in [0,1] — a weighted mean, so `d` clusters tightly around 0.5.
`clear` then asks for `stratusCover = 0.72` (`weather.js:28`), and
`sa = smoothstep(0.72, 0.92, d)` (`Sky.js:200`) is **zero over almost the whole
dome**. Cirrus at `cirrusCover = 0.55` × `cirrusOpacity = 0.45` survives only in
the top tail of the distribution and at 45% opacity. Then `horizonFade =
smoothstep(0.0, 0.16, dir.y)` (`Sky.js:212`) erases whatever is left below
**9.2° elevation** — and in a first-person vista the entire visible sky band is
under about 25°, so the fade alone kills the bottom two thirds of the sky you
can actually see. The result is a pure gradient, exactly as captured.

*Aerial perspective goes the wrong colour.* `WEATHER_BASE.hazeColor =
[0.80, 0.74, 0.62]` and `fogTint = [1,1,1]` (`weather.js:20, 42`). That is a
warm ivory. CONTRACTS §5 says "distance goes pale and **blue-grey**." The
falloff behaviour itself is good — the mountains desaturate progressively rather
than hitting a fog wall — it is simply tinted the wrong way, which is why the
frame reads as two colours (ochre + bone) rather than as depth.

*Composition.* CONTRACTS §5: "Every vista needs a readable landmark on the
horizon." There is none. The overpass is the only structure and it is cropped by
the left edge, points out of frame, and terminates in haze. The horizon line
itself is empty for 70% of its length.

*Scanlines.* Confirmed, and it is HUD, not RENDER. `src/ui/hud/style.js:114-121`:
`.atf-stage { position:absolute; inset:0; animation: atf-flicker }` with a child
`.atf-scan { inset:0; background: repeating-linear-gradient(...); opacity:0.11 }`.
`--scan: 3px` (line 33), 1.5 px of `rgba(0,0,0,0.55)` per period at 11% layer
opacity ≈ 6% darkening on every other row, over the whole 1600×900 viewport. At
900 px with a non-integer device ratio it beats against the pixel grid, which is
the visible horizontal striation in the sky in every single capture. The toggle
already exists (`Hud.setScanlines(false)` → `.no-scan`); this is a default-value
decision, not missing code.

*Cost.* 249 draw calls, 2,052,205 triangles. Shot 02 — same camera — reports the
**identical** triangle count. 05 and 06 also match each other exactly. Triangles
barely move as the camera turns, which means **effectively nothing is being
frustum culled.** Two causes: (a) each district is merged into one mesh per
material (`WorldModule.js:433-448`), so a district spanning hundreds of metres
is one bounding sphere that always passes the frustum test and submits its whole
triangle count every frame; (b) `_buildCollisionProxy` (`WorldModule.js:472-501`)
builds a merged box-soup mesh per district and hands it to
`ctx.collision.addMesh(proxy, { solid:false, raycast:true })` — and
`CollisionWorld.addMesh` puts it in `raycastGroup` (`CollisionWorld.js:64`),
which `Engine.js:55` adds to the **render scene**. It has `colorWrite=false`,
so it draws nothing, but it still costs a draw call and its triangles each
frame. That is the direct answer to "name anything that looks cheap but must be
expensive": the invisible collision proxies, and the merged districts you cannot
see because you are looking the other way.

**Fix, in priority order:**

1. **WORLD** — cascade the sun. `src/world/WorldModule.js:58, 226-237`. Replace
   the single `shadowExtent: 62` ortho with three cascades — roughly ±40 m at
   1024², ±160 m at 1024², ±600 m at 1024² — split on view depth and each
   snapped to its own texel size in `update()` (the snapping code at
   `WorldModule.js:795-800` generalises directly; use
   `texel = extent*2 / mapSize` per cascade). Same total shadow memory as today's
   single 2048². If three cascades is too much for one round, the cheap
   intermediate is a single cascade fitted to the view frustum: extent =
   `min(300, farPlaneOfInterest * tan(fov/2))` with the box centred at
   `camera.position + forward * extent * 0.6` instead of at the camera, which
   alone puts the overpass inside the box. Raise `shadowFar` to `sunDistance +
   extent * 2`.
2. **RENDER** — give `clear` a sky. `src/render/weather.js:26-30`:
   `cirrusCover 0.55 → 0.40`, `stratusCover 0.72 → 0.48`, `stratusOpacity
   0.55 → 0.38`, `stratusDark 0.35 → 0.44`. And `src/render/Sky.js:212`:
   `horizonFade` from `smoothstep(0.0, 0.16, dir.y)` to
   `smoothstep(-0.01, 0.055, dir.y)` so cloud survives down to ~3°, which is
   where a wasteland horizon actually lives.
3. **RENDER** — cool the distance. `src/render/weather.js:20, 42`:
   `hazeColor [0.80,0.74,0.62] → [0.62,0.68,0.78]`, `fogTint [1,1,1] →
   [0.92,0.97,1.06]`. Keep the ochre in the near ground; the whole point of
   §5's aerial perspective is the *split* between warm near and cool far.
4. **WORLD** — put a landmark on the horizon of the spawn framing. `VIEWPOINTS.spawn`
   (`WorldModule.js:77`) derives from `SPAWN.lookAt`. Aim it at
   `LANDMARKS.waterTower` or `LANDMARKS.mast` so the frame has a silhouette to
   resolve on, and let the overpass run *toward* it as a leading line instead of
   out of frame.
5. **HUD** — take the scanlines off the world. `src/ui/hud/style.js:115-121`:
   scope `.atf-scan` to the `.atf-crt` clusters (which already have their own
   masked `::after` scanline at line 131) and drop the full-viewport instance,
   or default `--scan-global` to `0` and leave the toggle for people who want it.
   The `atf-flicker` animation on `.atf-stage` (line 114) should move with it —
   it currently flickers the whole 3D frame.
6. **WORLD** — cull something. Split merged districts into ~100 m tiles so the
   frustum can reject them, and drop `scatter.build({ shadowMax: 2600 })`
   (`WorldModule.js:405`) to a few hundred once the cascades land — today all
   2600 instances are submitted to a shadow pass whose ortho box discards
   essentially all of them.

---

### 02-golden-hour ........... FAIL (lighting 2, and every axis inherits 01)

**What I see.** Shot 01. The gun has swayed a few pixels. The sky above the
overpass is perhaps 2% warmer in the top-left corner, which is within the frame
of the `atf-flicker` animation and I would not testify to it.

**What Fallout does here.** New Vegas at 17:30 is a different photograph, not a
different filter: the sun disc is on the horizon, the shadow of every rock runs
30-60 m toward the camera, the sunward faces of buildings go orange while the
shaded faces go blue from sky fill alone, and the sky above the sun goes
saturated amber while the anti-solar half stays cold. Golden hour is a
*direction* event first and a colour event second.

**The gap.** See AF-1. The engine is not the problem — `TimeOfDay.js`'s
keyframe table is well built (dense near the horizon, never neutral white at any
hour, exactly what §5 asks for) and would have delivered this. The harness asked
a method that isn't there.

To answer the question directly: **time of day did not change the lighting
*or* the colour grade, because time of day did not change.** I cannot tell you
whether golden hour looks good. Nobody has seen it yet.

**Fix, in priority order:**

1. **RENDER** — add the aliases the rest of the project already expects. In
   `_installDebugHook()`, `src/render/RenderPipeline.js` around line 751, beside
   `timeOfDay` and `weather`, add
   `setTimeOfDay: (h) => self.setTimeOfDay(h, true),`
   `setWeather: (id, i = 1, blend = 0) => self.setWeather(id, i, blend),`
   `setGrade: (id, blend = 0) => self.setGrade(id, blend),`
   `setVatsGrade: (on, blend = 0) => self.setVatsGrade(!!on, blend),`.
   Two lines of the four are load-bearing for this round. This is the single
   highest-value edit in the review.
2. **Harness** (`tools/shots.config.mjs`, unowned — flagging for whoever holds
   it) — stop optional-chaining the *method*. `window.__renderDebug__?.setTimeOfDay(17.6)`
   throws loudly if the method vanishes again; `?.setTimeOfDay?.(...)` lies. A
   round that silently captures the wrong frame is worse than a round that
   crashes.
3. **RENDER** — while you are there, `setTimeOfDay` on the debug hook should
   pass `immediate = true` (the service one at line 694 does not), or the 900 ms
   `wait` in the shot config races the grade cross-fade.

---

### 03-terrain-detail ........ FAIL (materials 3, composition 2, colour 4)

**What I see.** The entire frame is one surface: a brown-ochre cracked-mud /
pebble mottle, uniform in hue, uniform in cell size from the bottom of frame to
the top, uniform in roughness. There are no pebbles distinct from the crust, no
gravel, no scrub, no debris, no tyre track, no bone, no decal, no colour change
of any kind. There is a faint diagonal directional streaking through the pattern.
Lighting is flat: no self-shadowing in the cracks, no rim on the raised slabs,
no directional gradient across 8 m of ground.

**What Fallout does here.** Point FO4 or FNV at the ground and you get, inside a
2 m circle: a base dirt, a lighter gravel scatter with individual readable
stones, at least one dead-grass or ash patch of a different *hue*, and usually a
decal — a scorch, a stain, a tyre print. The stones catch the low sun on their
sunward edge and drop a hard little shadow on their lee side. Texel density is
high enough that a pebble at 1 m is a pebble, not a dot.

**The gap — and the repeat distance you asked for.**

The dominant octave is **`fineScale = 0.40` repeats/m → a 2.5 m tile**
(`TerrainMaterial.js:33`). Shot 03 is pitched -0.85 rad from ~1.7 m eye height,
so it covers roughly 1.5 m to 9 m of ground: the 2.5 m motif repeats **about
three times** up the frame. The mid octave is 9.5 m (`midScale 0.105`) and the
coarse is 48.8 m (`coarseScale 0.0205`).

But the repeat is the symptom. Two deeper causes:

*One texture, three zooms.* `createTerrainTextures` builds a **single** 512²
`DataTexture` (`TerrainTextures.js:76, 144`, and the header comment says so
deliberately), and `TerrainMaterial.js:158-160` samples that same texture at all
three scales. Three scalings of one image are perfectly correlated: they add
contrast, not shape. That is precisely why it reads as "one stippled carpet" —
because it is one pattern, three times. 512² over a 2.5 m tile is 205 texels/m
(0.5 cm/texel), so this is emphatically **not** a resolution problem. It is a
variety problem.

*Three layers, one colour.* The splat classification in `SplatMaps.js:63-180` is
genuinely good work — slope drives talus, curvature drives fines, the crater
drives a downwind ash plume. On the flat valley floor around spawn, the layers
that win are 0 (dirt), 1 (cracked earth) and 2 (sand). Their albedos
(`SplatMaps.js:192-196`) are `#b59a74`, `#c4b89e`, `#d6c7a3` — **three tints of
the same buff.** The height-blend in the shader can interlock them perfectly and
you will still not see it, because they are the same colour. The genuinely
different layers — 3 gravel `#9a938a` cold grey, 6 dead grass `#a39c63` olive
drab — never get weight on flat low ground.

*No macro colour drift.* `gAlbedo *= 0.86 + 0.28 * gMv` (`TerrainMaterial.js:229`)
is a **±14% brightness** modulation and nothing else. The macro texture never
touches hue and never touches which layer wins, so there is no 60-200 m patch
structure — which is the "no macro variation" the RENDER agent reported and you
independently saw. Confirmed, and this line is where it lives.

*Bump is not reading.* `bumpScale = 0.22` with `fadeNear 14 / fadeFar 58`. At
0.22 the derivative normal perturbation is too weak to make a crack self-shadow
under a 20° sun, and the roughness spread `clamp(gRough * (0.93 + 0.12·fine))`
around layer roughness values of 0.90-0.99 gives a **0.06 total spread** — every
surface in frame is the same matte. RUBRIC §2: "roughness variation that tells
you what happened to it."

**Fix, in priority order:**

1. **WORLD** — separate the layer colours. `SplatMaps.js:192-198`. Push layer 1
   (cracked earth) cool and pale — `a: 0xc9c8bc, b: 0x9c9c94` — and layer 2
   (sand) genuinely bleached — `a: 0xdfd6bd`. Then give layer 6 (dead grass,
   olive `#a39c63`) real weight on flat low ground: today `wt[6]` needs
   conditions the valley floor doesn't meet. Target the Fallout criterion
   literally: **three visibly different hues within 10 m.**
2. **WORLD** — make the macro drive *layers*, not brightness.
   `TerrainMaterial.js:201`: change `float v = gW[i] + gBH * uBlendSharp;` to
   add a per-layer macro bias, e.g.
   `+ (gMacro[i>3?1:0] - 0.5) * uMacroBias * uLayerP[i].z`, so a 200 m patch
   actually flips which surface dominates. Keep `uMacroBias` around 0.25.
3. **WORLD** — decorrelate the octaves. Generate a **second** 512² detail
   texture in `TerrainTextures.js` with a different worley cell count and
   different pebble seed, and sample the mid octave from it
   (`TerrainMaterial.js:159`). Costs one more texture unit and 1 MB. This is the
   single change that stops the ground looking like wallpaper.
4. **WORLD** — `bumpScale 0.22 → 0.45`, and widen roughness: give the layer
   `rough` values a real spread (gravel 0.78, cracked crust 0.88, sand 0.99,
   vitrified 0.34 already good) and multiply by the *shading* height so crack
   floors are glossier than slab tops.
5. **STORY** — put something on the ground. `EnvironmentStory.js` owns the
   props; a ground shot with nothing in it is a composition failure regardless
   of how good the shader is. Scatter decals (ART already exports `decal(id)`)
   and small readable debris in the 0-15 m band around walkable routes.

---

### 04-ruins .................. FAIL (materials 3, technical 4, lighting 5, composition 6)

**What I see.** The best-composed frame of the six. A ruined structure with an
exposed roof truss and a broken wall enters from the right and reads as a
building; a mesa cuts behind it; a road runs from the bottom-centre to the
horizon; the "COLD SPRING" discovery card sits over the vanishing point. There
**is** ground shadowing here — a large dark region under and left of the ruin —
which is the control that proves the shadow pipeline works when the caster is
inside the cascade.

And then the bottom-centre third of the frame degenerates. A fan of hard
**vertical streaks**, roughly 600 × 350 px, where the ground texture collapses
into 1-D smears radiating downward. It is the most conspicuous artefact in the
round.

**What Fallout does here.** A ruined-town approach in FO3 gives you: material
change at every damage boundary (painted clapboard → bare stud → charred stud →
rusted nail line), rust bleeding *downward* from every fastener, a floor plane
visible through the broken wall so the interior reads as a space, and — most
importantly — the roof truss casting a striped shadow through itself onto
whatever is below. Ruins are legible because the damage tells a sequence.

**The gap.**

*The streaks.* My leading hypothesis is the terrain quadtree **skirt**.
`TerrainQuadtree.js:14-22` drops a vertical apron from each node border and
shades it "with the border normal" — but `TerrainMaterial.js:151` computes the
triplanar blend from `vWNrm`, which on a skirt is the *horizontal* border
normal, so `gBl` collapses to the `p.xz` projection. On a vertical apron `p.xz`
is **constant down the whole drop**, and a constant UV down a tall polygon is
exactly a vertical smear. `skirtBias 2.6` on a 50 m leaf (cell 1.25 m) gives a
4.25 m apron, which at 15 m subtends about the band we see. Secondary
hypothesis: the undefined-derivative warning from AF-3 corrupting `dFdx(gBumpH)`
on this hardware.

Thirty-second diagnostic for whoever owns it: in the console set
`__ATOMFALL__.services.get('world').terrainMaterial.userData.uniforms.uBumpScale.value = 0`.
If the streaks survive, it is geometry (skirt), not the derivative bump, and the
fix is in `TerrainQuadtree`/`TerrainMaterial`; if they vanish, it is the
derivative and the fix is to hoist the bump height out of the loop.

*Materials.* The ruin is one value. The truss, the wall, the window openings and
the roof all sit within a narrow dark-brown band with no edge wear, no rust
streaking below fasteners, no chalked paint on the sun-facing side. CONTRACTS §5
is explicit: "rust bleeding downward from fasteners… roughness maps carry the
story." At this distance I cannot identify a single material by sight.

*Interior.* The window openings are flat light rectangles — sky, or an unlit
interior with no depth. RUBRIC §3: "Does the frame tell you something about what
happened here?" It tells me a building fell down. It does not tell me how, or
when, or on whom.

*Silhouette.* The truss is the one thing in the round that reads as period
industrial structure. Credit where due. But it is the only §5-compliant
silhouette in six shots — no chrome fins, no bulbous forms, no dial gauges, no
riveted plate anywhere in the environment.

**Fix, in priority order:**

1. **WORLD** — kill the streak band. Run the diagnostic above; if it is the
   skirt, either tag skirt vertices with a vertex attribute and force their
   triplanar blend to the `p.zy`/`p.xy` projections, or (cheaper and better)
   stop relying on skirts — clamp neighbouring node edge heights to the coarser
   LOD's sample so the seam closes and shrink `skirtBias` to ~0.6.
2. **WORLD** — hoist the derivative out of the loop regardless.
   `TerrainMaterial.js:243-257`: compute `gBumpH` before the `<normal_fragment_maps>`
   block into a plain varying-free local at top-level scope and take `dFdx`/`dFdy`
   there, so the D3D X3595 warning goes away and the behaviour stops being
   implementation-defined.
3. **ART** — edge wear and rust runs on the ruin material set. ART already has
   `registerMaterial(id, factory)` and a decal API; a cavity/edge mask driving
   (a) lighter chalked albedo on upward faces and (b) a downward-streaked rust
   gradient below fastener rows would do more for this frame than any geometry.
4. **STORY** — one story in props inside the ruin. §5: "Every interior needs one
   story told in props alone." A collapsed dining table with two chairs and one
   overturned pram reads at 40 m; an empty shell does not.

---

### 11-radstorm ............... FAIL (atmosphere 1, technical 3, silhouette 3) — **unreviewable**

**What I see.** Not a radiation storm. A Pip-Boy fills the left third of frame,
tilted, mid-raise. The V.A.T.S. overlay covers everything: "V.A.T.S. VAULT-TEC
ASSISTED TARGETING SYSTEM" across the top, `TARGET CONDITION / RAIDER / 68/68 /
LEFT LEG 95%` on the left, `ACTION POINTS 82/82 / KILL PROBABILITY 0% / NO SHOTS
QUEUED` across the bottom. Behind it: a daylight sky, a mesa, a road, vehicles.
The whole frame carries a green cast. **That green is the V.A.T.S. grade, not
the radstorm** — `WEATHER.radstorm` would give `skyTint [0.80, 1.15, 0.55]`,
`aurora 0.90`, `lightning 14` strikes/min, `nearDust 2.20`, `warp 0.85` and
`grain 0.16`, and none of those are present.

The most damaging thing in this frame is not the weather. It is the **arm**. The
player's forearm is a pale cream/yellow flat-shaded box-cylinder with hard
facets and no texture, and the hand is a **separate flat card polygon floating
detached in space** next to it, with a black wire artefact between them. It does
not connect to the Pip-Boy, it does not connect to the sleeve, and it is
untextured. RUBRIC's automatic-failure list includes "untextured default-grey
material anywhere in frame"; this is the same failure in cream.

**What Fallout does here.** FO4's rad storm is a *sequence*: the sky yellows and
lowers, visibility collapses to 40 m, sheet lightning fires every few seconds and
each strike momentarily overexposes the whole scene, green particulate blows
horizontally across the frame at ankle height, the Geiger counter clicks faster,
and the screen picks up static and a warp. It is oppressive because five systems
move at once, not because a filter changed.

**The gap.** I cannot review the radstorm. It was never enabled (AF-1). What I
*can* say, from `weather.js:114-129`, is that the preset is well specified —
lightning, aurora, warp, heavy particulate, `sunMul 0.40`, `fogDensity 0.0062`
— and would very likely read as oppressive rather than as a filter, if it ran.
That is a genuine compliment backed by a named file, and it is also the
strongest possible argument for fixing AF-1 before anything else.

**Fix, in priority order:**

1. **RENDER** — the `setWeather` alias (see 02, fix 1). Nothing here can be
   judged until it lands.
2. **Harness** — shots 11 and 12 must exit V.A.T.S. and close the Pip-Boy first:
   `__ATOMFALL__.services.get('vats')?.exit?.()` and
   `...get('pipboy')?.close?.()` at the top of both setups.
3. **COMBAT / ENTITIES** — the detached, untextured forearm and the flat card
   hand. Whoever owns the first-person arm rig: the hand is not parented to or
   skinned with the forearm, and neither has a material. This is visible in both
   11 and 12 and would be visible in 07/08 too.

---

### 12-night ................... FAIL (lighting 1, technical 3) — **unreviewable**

**What I see.** Broad daylight. Same frame as 11 — same Pip-Boy, same V.A.T.S.
overlay, same mesa, same road, same floating black barrel on the right that
touches nothing and has no contact shadow under it. The only pixel-level
difference from 11 is `RIGHT LEG 59%` instead of `LEFT LEG 95%`, and a slightly
different Pip-Boy tilt.

**What Fallout does here.** FO3 night is the game's best-looking state: the key
swings to a cold blue moon at low intensity, blacks go genuinely black in the
shadow of a wall while the moonlit ground stays readable, every emissive in the
world (a campfire, a terminal, a broken neon sign) becomes a focal point at
100 m, and silhouette does all the work — you identify a raider by outline
before you can see a texture on him.

**The gap.** You asked whether the blacks are crushed, milky, or correct, and
whether anything reads by silhouette. **I cannot answer either.** Time of day
never changed (AF-1), so this frame is 16:30. There is no night in round 5.

I will note that the code is set up to do this well and it would be a shame to
have shipped it untested: `RenderPipeline._applySun` lines 519-526 swings the
key light over to the moon direction once `sunDirection.y < -0.02`, which is
exactly the right call and gives real moonlit shadows rather than a blue ambient
lift; `Sky.js:147-174` has hashed stars with twinkle, a tilted galactic band,
and a moon disc with crater texture and halo. All of it is currently dead code
as far as this review is concerned.

**Fix, in priority order:**

1. **RENDER** — the `setTimeOfDay` alias (see 02, fix 1).
2. **Harness** — exit V.A.T.S., close the Pip-Boy, and reframe: shot 12's brief
   says "ruins under moonlight" but the camera is wherever shot 11 left it. Add
   a `__worldDebug__.goto('town')` to the setup.
3. **WORLD** — the black barrel on the right of frame floats. It has no contact
   shadow and no ground intersection. Once the cascades land it will get a
   shadow; check its Y placement against `heightAt` regardless.

---

## BLIND COMPARISON CALL

I wrote the "what I see" paragraphs before writing the "what Fallout does"
paragraphs, per RUBRIC §"a note on what side-by-side can and cannot mean here".

| Shot | Better | Three concrete reasons |
|---|---|---|
| 01 | **Fallout** | (1) FO3/FNV put one readable silhouette on the horizon and lead the eye to it; ours has an empty horizon and a landmark cropped by the frame edge. (2) FNV's Goodsprings flats show three surface hues inside 10 m; ours shows one. (3) Long hard shadows ground every object in FNV; ours grounds nothing past 62 m. |
| 02 | **Fallout** | Same three, plus the sun is at 20° here and at 5° there — a golden-hour frame with no long shadows and no warm/cool split is not a golden-hour frame. |
| 03 | **Fallout** | (1) Readable individual stones with their own micro-shadows vs our undifferentiated mottle. (2) A hue change inside 2 m vs three tints of one buff. (3) A decal or a stain telling you something happened vs nothing. |
| 04 | **Fallout, but closest** | (1) FO3 ruins change material at every damage boundary; ours is one value. (2) FO3's roof trusses shadow-stripe the ground below them; ours can't, no cascade. (3) FO3 interiors carry one prop story; ours is an empty shell. |
| 11 | **Not comparable** | The frame does not contain a radiation storm. |
| 12 | **Not comparable** | The frame does not contain night. |

**Three concrete things Fallout does that ours also does** — required by RUBRIC
before any "ours is better" claim, and worth recording as the things not to
break:

1. **Progressive aerial perspective rather than a fog wall.** In 01 the near
   mesa, the mid ridge and the far mountains are three distinguishable depths
   that desaturate smoothly. FO3 in particular hits a hard fog plane; ours does
   not. `AtmospherePass` earns its cost. It is tinted the wrong colour, which is
   a two-line fix; the falloff shape itself is better than the reference.
2. **A clean tone response with no sky banding.** The 01/02 sky is almost pure
   gradient over about 400 px of vertical ramp and I cannot find a banding step
   in it. `Sky.js:220-223` dithers relatively (multiplicative plus additive) so
   it survives the tone curve at both ends. FO3 bands visibly at dawn. RUBRIC §5
   asks specifically about banding; this passes cleanly.
3. **Genuine atompunk material work on the Pip-Boy.** The one place §5's
   material brief is actually met is the device in 11/12: a wood-veneer bezel
   with visible grain, a knurled steel dial, a needle gauge with a printed
   scale, and chipped-paint speckle on the green housing that reads as wear
   rather than as noise. "Wood veneer on machines, dial gauges instead of
   screens" — that is the brief, executed. The world does not do this anywhere.

---

## TOP 5 FIXES ACROSS THE ROUND

Ranked by visual impact per unit of work.

**1. Add the four `set*` aliases to `__renderDebug__`. — RENDER**
`src/render/RenderPipeline.js`, `_installDebugHook()`, ~line 751. Add
`setTimeOfDay`, `setWeather`, `setGrade`, `setVatsGrade` beside the existing
`timeOfDay`/`weather`/`grade`/`vats`. Four lines. It unblocks 3 of 12 shots and
turns on golden hour, radstorm and night — all three of which are already fully
authored in `TimeOfDay.js` and `weather.js` and have never been rendered. There
is no other four-line change in this repo with a comparable visual delta.
*(Paired harness note, unowned: `tools/shots.config.mjs` should exit V.A.T.S.
and close the Pip-Boy at the top of shots 11 and 12, and should stop
optional-chaining the method name so a missing API throws instead of lying.)*

**2. Cascade the sun shadow. — WORLD**
`src/world/WorldModule.js:58, 226-237, 784-807`. `shadowExtent: 62` gives a
124 m ortho box centred on the camera against a vista that runs to ~800 m, so
every landmark in every wide shot is outside the shadow camera and casts
nothing. Go to three cascades (±40 / ±160 / ±600 m, 1024² each — same memory as
today's single 2048²), each texel-snapped with the existing snapping code, and
`shadowFar = sunDistance + extent * 2`. Also lift
`QUADTREE_TUNING.shadowSize` (`TerrainQuadtree.js:39`) above 110 so hills
shadow the valley, and turn `veg.build({ castShadow: false })`
(`WorldModule.js:420`) back on for the near cascade only. This is the single
biggest quality change available and it is the difference between "objects sit
on the ground" and "objects float in front of it."

**3. Give the sky cloud structure. — RENDER**
`src/render/weather.js:26-30` — `clear` asks for `stratusCover 0.72` against a
deck function whose output clusters around 0.5, so `smoothstep(0.72, 0.92, d)`
is zero across the dome. Set `stratusCover 0.48`, `stratusOpacity 0.38`,
`cirrusCover 0.40`, `stratusDark 0.44`. Then `src/render/Sky.js:212` —
`horizonFade = smoothstep(0.0, 0.16, dir.y)` erases all cloud below 9.2°, which
in a first-person vista is most of the visible sky; change to
`smoothstep(-0.01, 0.055, dir.y)`. While in `weather.js`, flip `hazeColor` from
warm ivory `[0.80,0.74,0.62]` to blue-grey `[0.62,0.68,0.78]` per CONTRACTS §5.
Six numbers, and the top half of every wide shot stops being wallpaper.

**4. Break the terrain out of one colour and one pattern. — WORLD (+ ART for decals)**
Three edits, in impact order. (a) `SplatMaps.js:192-196`: dirt, cracked earth
and sand are `#b59a74` / `#c4b89e` / `#d6c7a3` — three tints of the same buff,
so the height-blend does its job invisibly. Push cracked earth cool-pale and get
layer 6's olive drab onto flat ground. (b) `TerrainMaterial.js:229`: the macro
field currently does ±14% brightness and nothing else — feed it into the layer
weight at line 201 instead so 60-200 m patches change *surface type*. (c)
`TerrainTextures.js`: generate a second 512² detail texture and sample the mid
octave from it — today all three "octaves" are one image at three zooms, which
is why the ground reads as a single stipple with a **2.5 m** visible repeat.

**5. Make the frame cull. — WORLD**
Triangle counts are identical between shots taken from the same position with
different camera yaw (01 and 02 both 2,052,205; 05 and 06 both 2,225,783), which
means the frustum is rejecting essentially nothing. Districts are merged into
one mesh each (`WorldModule.js:433-448`) so a several-hundred-metre district is
one always-visible bounding sphere; split them into ~100 m tiles. And the
invisible collision proxies built at `WorldModule.js:472-501` go into
`collision.raycastGroup`, which `Engine.js:55` adds to the render scene — they
have `colorWrite = false` so they draw nothing, but they cost a draw call and
their triangles every frame. Give them `visible = false` and raycast them
explicitly, or move `raycastGroup` out of the scene graph (that last one is a
core change — flag it, don't make it). Same note for entity hitboxes:
`RigFactory.js:179` sets `frustumCulled = false` on every limb box, which is why
draw calls jump ~40 for two spawned humanoids. 2.05 M triangles and 249 calls
currently buy a frame containing one bridge, two grey mountains and a flat plain
— that is not worth it, and shot 11 at 19 fps and shot 12 at 24 fps are the bill
arriving.

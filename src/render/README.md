# RENDER — `src/render/**`

Owns the post-processing composer, the sky, the atmosphere, weather, the colour
grade and every screen effect. Registers the `render` service.

Nothing outside `src/render/**` is touched. No new dependencies.

---

## Round 6 — what changed, and what other modules can now rely on

Five defects from `review/round-5/CRITIQUE-environment.md`, in the order they
matter.

1. **The sky had no clouds and a blown horizon.** `*Cover` is a *threshold*
   into a noise field whose distribution was never measured. Measured now:
   `Sky.deck()` returns mean **0.500**, sd **0.070**, max **0.786**. `clear`
   asked for `stratusCover 0.72`, so `smoothstep(0.72, 0.92, d)` was zero over
   the entire dome — a permanently cloudless sky, for five rounds. Now
   `stratusCover 0.48 / stratusOpacity 0.38 / cirrusCover 0.40`, and the
   smoothstep ramps narrowed from `+0.20 / +0.26` to `+0.12 / +0.17` so the
   deck has edges instead of dissolving into haze. `Sky.js`'s `horizonFade`
   went from `smoothstep(0.0, 0.16)` — which erased everything below 9.2°, i.e.
   most of the sky a first-person camera can see — to `smoothstep(-0.01,
   0.055)`, and is no longer multiplied by `above` a second time.
   `dust`/`radstorm`/`fog` had cover thresholds in the same dead zone
   (`dust.cirrusCover` was 0.75) and were pulled back into range.
2. **Aerial perspective went the wrong colour.** `hazeColor` was warm ochre
   `[0.80, 0.74, 0.62]`; CONTRACTS §5 wants distance going pale blue-grey. Now
   `[0.62, 0.68, 0.78]`, with `fogTint [0.92, 0.97, 1.06]`. The near ground
   keeps its ochre, so the frame has the warm-near/cool-far split §5 is
   actually asking for. Measured on the captures: the daylight horizon band was
   `166/162/154` (warm, clipping at 255); it is now `137/139/140` (cool, peak
   239 — no clipping anywhere in the sky).
3. **`scene.environment` is claimed unconditionally** — see below.
4. **The viewmodel is inside the post chain** — see below.
5. **The foreign-ambient subtraction is gone** — see below.

### `scene.environment` — the probe policy

RENDER owns the IBL (CONTRACTS §3) and now **takes it unconditionally**.

The old policy was "install a sky probe only if nobody else has one". ART has
the identical policy on `engine:booted`, which fires before the first frame, so
ART always won and every metal in the project was lit by a fixed noon sky no
matter what the clock said. Where neither side committed, a `metalness = 1`
surface has nothing to reflect and renders **pure black**.

- `_maybeRefreshEnvironment` overwrites `scene.environment` whatever is there,
  and re-asserts it every frame if something stomps it (a two-comparison test,
  no allocation).
- The bake is a **64² PMREM of the sky dome alone**, `environmentIntensity =
  0.55`. A prefiltered probe is low-frequency by construction; the sun disc is
  the directional light's job, not the probe's.
- It re-bakes only when the sun has moved more than **3°** or the sky exposure
  has shifted by more than 0.05, with a hard floor of **1.2 s** between bakes.
  With the clock frozen (the default) it bakes once. Never per frame.
- `__renderDebug__.state().environmentOwned` reports whether the claim held.

**ART, COMBAT and ENTITIES: you can raise metalness back.** The workarounds
noted in your READMEs — gunmetal dropped to 0.34–0.52, entity metals 0.68 →
0.30 — were compensating for a missing probe. There is now always an
environment map on `ctx.scene`, refreshed with time of day, so a physical
metalness of 1.0 on chrome, vault plate and galvanised steel is safe again.
(`render.environment` exposes the texture if you want it on your own scene.)

### The viewmodel goes through the chain

`engine.viewmodelHandled = true`, and `AtmospherePass` calls
`engine.drawViewmodel()` immediately after the world lands in its private
colour+depth target, before AO and aerial perspective resolve. The depth clear
inside `drawViewmodel` still happens, so the barrel-never-clips-a-wall
guarantee is intact; `target === undefined` leaves the bound render target
alone, which is what a pass wants.

The weapon now receives AO, aerial perspective, bloom, grade and every screen
effect. Verified by eye: in `11-radstorm` the pistol is green-graded, warped and
grain-covered along with the world behind it — previously it sat in front of the
storm as a clean, differently-lit object.

**Known issue, and it is not RENDER's to fix.** `ctx.viewScene` has its own
lighting rig (`systems/combat/Viewmodel.js` — a `HemisphereLight` at intensity
2.30 plus a key) that does not track time of day. Now that the weapon shares the
frame's exposure this reads as a near-white pistol against a night wasteland
(measured: gun mean `37/42/60` against ground `7/10/23` in `12-night`). It was
equally wrong before — it just used to be pasted on after the composer, where
nobody looked. **COMBAT: scale that rig off the service**, which now publishes
`render.keyIntensity`, `render.ambientIntensity` and `render.ambientColor` live.
A `HemisphereLight` in `viewScene` is also the project's second ambient, which
CONTRACTS §3 does not allow.

---

## The chain

`ctx.composer` is an `EffectComposer` whose ping-pong buffers are `HalfFloatType`
with **no depth buffer** — depth is owned by `AtmospherePass` (see below).

| # | Order | Pass | File | What it does |
|---|---|---|---|---|
| 1 | 10 | `AtmospherePass` | `passes/AtmospherePass.js` | Renders `ctx.scene` into a private HDR target with a `DepthTexture`; half-res normal-oriented SSAO + depth-aware blur; analytic height-fog aerial perspective whose in-scatter colour is `skyRadiance(viewRay)` |
| 2 | 20 | `GodRayPass` | `passes/GodRayPass.js` | Quarter-res radial march from the sun's projected screen position, occlusion-masked against the depth buffer; 5-tap tent upsample, additive composite |
| 3 | 30 | `UnrealBloomPass` | *(three addon)* | High-threshold bloom. Internal resolution scaled by quality |
| 4 | 40 | `GradePass` | `GradePass.js` | Filmic grade with cross-faded presets |
| 5 | 50 | `ScreenFxPass` | `passes/ScreenFxPass.js` | Rad-storm warp, barrel distortion, chromatic aberration, rad static, damage pulse, heartbeat vignette, rad vignette, flash, vignette, film grain, gate dust, output dither |
| 6 | 80 | `SMAAPass` | *(three addon)* | Edge antialiasing |
| 7 | 90 | `OutputPass` | *(three addon)* | ACES + sRGB. **Tone mapping happens exactly once, here** — the renderer owns `ACESFilmicToneMapping` and no pass re-applies it |

`addPass(pass, order)` inserts by order; use `order` in the gaps (e.g. 45 for
something between grade and screen effects, 60–79 for anything that must run
after screen effects but before AA).

### Why `AtmospherePass` renders the scene instead of `RenderPass`

AO, god rays and aerial perspective all need the scene's depth buffer. Attaching
a `DepthTexture` to the composer's ping-pong targets does not work: every stock
fullscreen pass draws a quad with depth writes enabled and would flood the depth
texture with zeroes halfway through the frame. So `AtmospherePass` owns a
private colour+depth target, renders the world into it, and hands
`.depthTexture` to `GodRayPass`. It is always enabled — only the AO sub-step
toggles.

`AtmospherePass` also draws the viewmodel, via `AtmospherePass.onSceneRendered`
→ `engine.drawViewmodel()`, between step 1 and step 2 — so the weapon shares the
frame's depth buffer and goes through everything downstream. `Engine._frame()`
skips its own viewmodel draw because `engine.viewmodelHandled` is true. Nothing
here changes `renderer.autoClear` outside a pass.

---

## Sky — `Sky.js` + `shaders/SkyCommon.js`

A 3200 m sphere pinned to the camera. `depthTest: true`, `depthWrite: false`,
`renderOrder: 10000` — so it sits beyond the world and only fills empty pixels
(the depth test rejects everything the world covers), every sky texel keeps
depth 1.0 for the god-ray occlusion mask, and RENDER's sky wins if another
module still has a backdrop dome in the scene.

`shaders/SkyCommon.js` holds the scattering model as a GLSL string that
`Sky.js` **and** `AtmospherePass` both include, sharing the same uniform objects
by reference. Distant geometry therefore lifts toward exactly the sky colour
behind it — the reason there is no fog wall.

Model: single-scattering Rayleigh + Mie, Kasten–Young air mass, plus

- **horizon haze** — mixes toward `uHazeColor` at constant luminance, then a
  reciprocal `uHorizonRolloff` so the horizon is pale and dusty instead of a
  blown white bar;
- **`uSkyRolloff`** — a global reciprocal compression that keeps the Mie
  forward-scatter aureole *shaped* without letting it white out the solar half
  of the sky;
- **sun disc** reddened by its own `skyTransmittance(sunElevation)`, limb
  darkened, plus a two-lobe aureole;
- **two cloud decks** — heavy dirty stratus at 1150 m, thin cirrus at 3400 m,
  projected onto horizontal planes so they converge at the horizon, drifting on
  wind. Each deck beats three incommensurate octaves of the tiling noise atlas
  so the repeat is pushed past the haze;
- **night** — hashed stars with a galactic band, a cratered moon, and a green
  auroral contamination glow (`uAurora`, driven by rad storms);
- **dither** on output, because an 8-bit sky gradient bands badly.

`NoiseTextures.js` bakes one seamless 256² RGBA fBm atlas from `core/Noise.js`
(R broad mass, G fine detail, BA domain-warp field). One texture, one draw call.

---

## Grade presets — `grades.js`

`setGrade(preset, blendSeconds)` cross-fades every parameter. `setGrade(null)`
hands control back to the time-of-day schedule.

| id | look |
|---|---|
| `default` | neutral bleached wasteland; cool shadows, warm highlights, light bleach |
| `dawn` | cold blue hour tipping into the first warm rake |
| `noon` | hard flat overhead sun, low saturation, sharp black point, strongest bleach |
| `dusk` | long orange rake, deep cool shadows, warm print |
| `night` | moonlit, heavily desaturated, blue, lifted enough to read silhouettes |
| `radstorm` | sickly green-yellow, high contrast, chemical |
| `interior` | warm tungsten practicals, deep shadows |
| `vats` | near-monochrome amber-green, contrast 1.42, saturation 0.16, phosphor Sobel edge glow |
| `lowHealth` | blood-washed, desaturated except the reds |
| `deathScreen` | colour drains out, exposure sinks, heavy bleach |

Grade selection priority (recomputed every frame):
`deathScreen` → `vats` → `lowHealth` (below 55% of the low-HP ramp) →
manual `setGrade` → `radstorm` (weather) → time-of-day preset.

Grade maths, in order, on **linear HDR before tone mapping**: exposure →
ASC-CDL `(c·gain + lift)^gamma` → contrast in log2 about 18% grey →
three-band per-channel curves → luminance-preserving saturation → split toning →
bleach bypass → V.A.T.S. Sobel edge glow.

---

## Weather — `weather.js`

`setWeather(id, intensity = 1, blendSeconds = 6)`. `intensity` is a lerp out of
`clear`, so `setWeather('dust', 0.4)` is a light dust haze. Switching is a timed
lerp between two blended structs — nothing snaps. Emits
`world:weather { id, intensity }`.

| id | notes |
|---|---|
| `clear` | baseline dusty-blue day |
| `overcast` | flat grey lid, sun at 42%, ambient up, shafts nearly gone |
| `dust` | ochre storm, visibility collapses, shafts get *stronger*, heavy particulate |
| `radstorm` | green-yellow sky, lightning that flashes the sun light and the grade, screen warp, heavy grain, aurora |
| `ashfall` | colour drains out, big slow flakes |
| `fog` | short visibility, but the fog colour is still the sky |

Every preset carries the same keys, so any of them can be blended generically:
`turbidity mie rayleigh hazeStrength hazeFalloff hazeColor skyTint skyDesat
skyExposureMul · cirrusCover cirrusOpacity stratusCover stratusOpacity
stratusDark cloudLit cloudShadow · windSpeed windDir · fogDensity fogHeight
fogMax fogTint desatPerMeter desatMax · godray godrayDensity · sunMul ambientMul
ambientTint · nearDust farDebris dustColor dustFall dustSize · grain screenDust
warp vignette bloomMul · aurora lightning`.

`*Cover` is a **threshold** into the noise field — lower means more cloud. Read
it against the field's actual distribution before changing it: `Sky.deck()`
returns **mean 0.500, sd 0.070, max 0.786**, so anything above ~0.62 is a
cloudless sky and anything below ~0.30 is a solid lid. Useful range is roughly
0.40–0.55 for broken cloud. The smoothstep ramps in `Sky.js` (`+0.12` stratus,
`+0.17` cirrus) are sized against that sd; widening them dissolves the deck
into haze streaks.

**Particulate** (`Particulates.js`): two `Points` systems, two draw calls, zero
per-frame CPU work. Drift, fall and box wrap all happen in the vertex shader
around the camera, so the field is infinite and nothing is allocated. Near motes
(1400) catch the light by forward scattering; far debris (700) gusts at distance.

---

## Time of day — `TimeOfDay.js`

`setTimeOfDay(hours)` — sunrise 06:00, culmination 62°, sunset 18:00, east →
south → west. Drives sun direction, colour and intensity, hemisphere light,
sky exposure, and the grade preset. Emits `world:timeOfDay { hours }`.

`setDayLength(minutes)` — real minutes per in-game day. **0 (default) freezes
the clock at 16:30** so screenshots are reproducible.

The key light is never neutral white at any hour; the keyframe table is dense
within ±0.15 of the horizon so dawn and dusk last.

### The sun light

If `ctx.get('world')?.sun` exists, RENDER drives **that** light and never
creates a second one. If it does not exist yet (RENDER boots at order 8, WORLD
at 10) RENDER stands up its own shadow-casting `DirectionalLight` and hands it
over the moment `service:ready { name: 'world' }` fires. Either way there is
exactly **one** shadow-casting light from this module.

The sun is driven from `lateUpdate`, not `update`, because WORLD repositions the
same light every frame in its own `update` (it texel-snaps the shadow target so
shadow edges do not crawl). The division that falls out is a good one: WORLD
keeps the snapped target, RENDER owns direction, colour and intensity.

**There is one ambient and RENDER owns it.** This module used to sum every
foreign hemisphere/ambient light and *subtract* it from its own intensity. That
silently mis-graded the whole project whenever another module retuned its light,
and the failure mode — "everything looks slightly flat" — is the kind nobody
catches. WORLD's second `HemisphereLight` is gone (it is now behind
`this._standalone`), so the compensation is gone with it. In its place,
`_checkForeignAmbient` runs on boot and on every `service:ready` and emits a
**one-time `console.warn` per offending light**, naming it. A regression here is
now loud instead of silent.

### RENDER owns atmospherics

`ctx.scene.fog` and `ctx.scene.background` are held at `null` every frame. A
`FogExp2` would double up with the post aerial-perspective term and produce
exactly the fog wall the art direction forbids. If WORLD wants distance haze
tuned differently, use `ctx.get('render').atmosphere.params` — do not set
`scene.fog`.

`atmosphere.params.fogBase` tracks `world.heightAt(camera)` so the fog column
hugs the terrain the player is standing on rather than world y = 0 — otherwise
a valley floor and a mesa top would get the same amount of haze.

`scene.environment` is a 64² PMREM prefilter of the sky at
`environmentIntensity = 0.55`, claimed unconditionally and re-asserted every
frame. See "the probe policy" at the top of this file.

---

## Screen effects

Bus channels consumed:

| event | effect |
|---|---|
| `player:damaged` | radial red pulse + momentary desaturation + small shake |
| `player:rads` | green vignette + green static, scaled by `rads / maxRads` |
| low HP (polled from `ctx.state`) | pulsing red edge vignette on a heartbeat envelope that speeds up as HP drops; `lowHealth` grade past the threshold |
| `player:died` | `deathScreen` grade |
| `combat:explosion` | white flash + aberration spike + shake, attenuated by distance from the camera |
| `vats:enter` / `vats:exit` | grade cross-fade + slight lens pull |
| `world:weather` | applied if emitted by another module (RENDER's own emissions are tagged and ignored) |
| `engine:quality` | quality scaling |
| `service:ready` (`world`) | adopts WORLD's sun |

`flash(color, strength)` and `shake(amount)` are on the service. **`shake` never
moves the camera** — it emits `combat:recoil { trauma }` so `PlayerController`
stays the only owner of camera motion.

---

## Quality scaling — `engine:quality`

| level | render scale | AO | god rays | bloom res | SMAA |
|---|---|---|---|---|---|
| `high` | 1.00 | 12 samples | 40 samples | 1.00 | on |
| `medium` | 0.90 | 8 samples | 24 samples | 0.70 | on |
| `low` | 0.72 | **off** | **off** | 0.50 | on |

`setRenderScale(0.45 … 1.0)` runs the whole composer below native resolution and
upsamples in `OutputPass`. SMAA stays on at every level — aliased silhouettes
are a worse look than a soft frame.

---

## Service

```js
const render = ctx.get('render');

render.composer
render.addPass(pass, order)      render.removePass(pass)
render.setTimeOfDay(hours)       render.setDayLength(minutes)
render.setWeather(id, intensity, blendSeconds)
render.setGrade(preset, blendSeconds)     // null → back to time-of-day
render.setVatsGrade(on, blendSeconds)
render.setRenderScale(scale)
render.flash(color, strength)    render.shake(amount)

render.sunDirection   // THREE.Vector3, scene → sun (live, do not mutate)
render.lightDirection // where the key light actually comes from — the moon
                      // takes over from the sun below the horizon
render.sunColor       // THREE.Color (live)
render.keyIntensity   // live sun/moon intensity, weather applied
render.ambientIntensity  render.ambientColor   // the one hemisphere light
render.environment    // the sky PMREM currently on scene.environment
render.hours          render.weather        // { id, intensity }
render.gradePresets   render.weatherIds

render.bloom          // UnrealBloomPass — .strength .radius .threshold
render.grade          // GradePass — .offset { exposure, saturation, contrast }
render.sky            // Sky — .uniforms
render.atmosphere     // AtmospherePass — .params, .aoEnabled, .fogTint
render.godrays        // GodRayPass — .params, .rayColor, .enabled
render.screenFx       // ScreenFxPass — .material.uniforms
render.skyUniforms    // the shared scattering block
```

### Tuning uniforms

**Sky** (`render.skyUniforms` — shared with the aerial-perspective pass):
`uSunDirection uSunTint uSunIntensity uSkyExposure uRayleigh uMie uMieG
uTurbidity uHazeColor uHazeStrength uHazeFalloff uHorizonRolloff uSkyRolloff
uGroundColor uNightColor uSkyTint uSkyDesat`

**Sky dome only** (`render.sky.uniforms`): `uSunDiscSize uSunDiscGain uAureole
uCirrusCover uCirrusScale uCirrusHeight uCirrusOpacity uStratusCover
uStratusScale uStratusHeight uStratusOpacity uStratusDark uCloudLit
uCloudShadow uWind uStars uMoonDirection uMoonGain uAurora uAuroraColor uDither`

**Atmosphere** (`render.atmosphere.params`): `aoRadius aoBias aoIntensity
aoPower aoStrength fogDensity fogHeight fogBase fogMax fogStart aerialGain
desatPerMeter desatMax`

**God rays** (`render.godrays.params`): `density decay weight exposure falloff
radius dust`

**Screen** (`render.screenFx.material.uniforms`): `uDistortion uAberration
uLensPull uGrain uDust uVignette uVignetteSoft uDither uDamage uRads uLowHp
uHeartbeat uStatic uWarp uDesat uFlashColor uFlash`

**Grade** (`render.grade.offset`): `exposure saturation contrast` — multiplied
on top of whatever preset is active, so another system can push exposure without
fighting the preset machine.

---

## Debug hook

`window.__renderDebug__` forces any combination in one call:

```js
__renderDebug__.set({
  hours: 6.4,          // 0–24
  weather: 'dust',     // clear | overcast | dust | radstorm | ashfall | fog
  intensity: 0.8,      // 0–1
  grade: 'dusk',       // any preset id, or null for the time-of-day schedule
  vats: false,
  quality: 'high',     // high | medium | low
  renderScale: 1.0,
  dayLength: 0,        // real minutes per in-game day; 0 = frozen
  blend: 0,            // seconds; 0 = instant, for screenshots
  ao: true, godrays: true, bloom: true, screenFx: true, smaa: true,
});                    // → returns state()

__renderDebug__.state()          // hours, weather, grade, sun elevation, pass list,
                                 // draw calls, environmentOwned, viewmodelHandled
__renderDebug__.timeOfDay(17.3)
__renderDebug__.weather('radstorm', 1, 0)
__renderDebug__.grade('vats', 0)
__renderDebug__.vats(true)

// Aliases matching the CONTRACTS §3 service names. Use whichever you like —
// both spellings exist and both are instant (no cross-fade), because every
// caller of these is a screenshot. The `set*` names exist because round 5
// captured three shots of plain afternoon while reporting them as golden hour,
// rad storm and night: the harness called `?.setTimeOfDay?.(...)`, only
// `timeOfDay` existed, and the optional chain swallowed it.
__renderDebug__.setTimeOfDay(17.3)
__renderDebug__.setWeather('radstorm', 1, 0)
__renderDebug__.setGrade('vats', 0)
__renderDebug__.setVatsGrade(true, 0)
__renderDebug__.flash(0xffffff, 0.8)
__renderDebug__.shake(0.6)
__renderDebug__.bloomParams(strength, radius, threshold)
__renderDebug__.params.sky / .atmosphere / .godrays / .screenFx / .weather
__renderDebug__.grades / .weathers / .qualities
__renderDebug__.pipeline           // the module instance
```

Isolating passes (`{ ao: false }`, `{ bloom: false }`) is the fastest way to
attribute an artefact to a stage.

---

## What this still needs from other modules

- **WORLD** — geometry. God rays, AO and aerial perspective all need occluders
  and a horizon landmark to read at all; against a flat plane there is nothing
  for them to do. Publish `world.sun` and RENDER will drive it. Do **not** set
  `scene.fog`, and prefer reading `ctx.get('render').sunDirection` over writing
  `sun.position` — RENDER re-applies it in `lateUpdate` either way. Do not add
  an ambient light; RENDER no longer compensates for one and will warn instead.
- **ART** — emissive materials above ~2.6 linear if something is meant to bloom
  (terminal phosphor, fires, muzzle flashes). Below that it will not glow, which
  is deliberate. `scene.environment` is RENDER's; drop the
  `if (!ctx.scene.environment)` claim on `engine:booted` — it currently wins the
  race and pins every metal in the project to a noon sky.
- **COMBAT** — `combat:explosion { position, radius }` for the flash/shake. And
  the viewmodel rig: scale it off `render.keyIntensity` /
  `render.ambientIntensity` / `render.ambientColor`. The weapon is inside the
  post chain now, so a fixed daylight rig reads as a white cut-out at night.
- **VATS** — `vats:enter` / `vats:exit`. Already wired. The V.A.T.S. overlay is
  opaque over roughly the middle 70% of the frame, which makes shot 10
  unreviewable as a *render* — the world is only visible in two narrow strips.
- **ENTITIES / VATS** — metalness can go back up; see the probe policy above.

## What this needs from core

- Nothing outstanding. The viewmodel hook asked for in round 5 landed
  (`engine.viewmodelHandled` + `engine.drawViewmodel(target)`) and is in use.
- Module files are imported with `/* @vite-ignore */`, so `npm run build` does
  not bundle or typecheck any feature module. The build passes without proving
  anything about this code; correctness was verified against the dev server.

# ARMLINK 3000 MK IV

Built by **VALCORP DYNAMICS**. The module, its class and its service key are
still `pipboy` — that identifier is fixed by the manifest in `src/main.js`,
which this module does not own — but no trademarked string reaches a pixel.

A wrist-mounted computer, modelled and simulated — not a 2D overlay.

`Tab` raises it. The arm swings up on a spring with overshoot (~0.45s), the
wrist lags the forearm, and the player's other hand arrives a beat later to
operate the knob. Lowering is faster. The world keeps running behind it; only
the player's own controls are taken away.

---

## Files

| Path | What it is |
|---|---|
| `PipBoyModule.js` | Module entry. Lifecycle, input, raise/lower springs, service, per-frame uniform drive. |
| `screen/Layout.js` | Canvas geometry constants. Standalone to break a controller↔screens import cycle. |
| `screen/PhosphorCanvas.js` | Grayscale intensity canvas + the 1-bit baked bitmap font. |
| `screen/CRTMaterial.js` | The CRT shader and the persistence ping-pong. |
| `screen/ScreenController.js` | Tab/sub-tab state machine, chrome, hit-testing. |
| `screen/BootSequence.js` | The ~2s firmware boot. |
| `screen/Mascot.js` | ATOM ANDY — the cel-style figure and the limb diagram. |
| `screen/ItemPreview.js` | 256² render target for the rotating item mesh. |
| `screen/screens/*.js` | One file per top-level tab. |
| `device/PipBoyDevice.js` | The procedural model: housing, cuff, controls, arm, hands, lights. |
| `device/DeviceTextures.js` | Procedural paint/leather/canvas/decal/glass-wear textures. |
| `data/ItemCatalog.js` | Fallback item defs + `mergeWeaponDefs` for COMBAT. |
| `data/ItemMeshes.js` | Procedural item silhouettes for the preview. |
| `data/PipBoyContent.js` | Seed notes, holotapes and quests. |
| `harness.html` | **Dev only.** Isolated page that boots engine + world + player + Armlink and nothing else. Not referenced by `index.html`, not bundled. |

---

## Tabs

Navigate with `Q`/`E` (top-level), `A`/`D` or ←/→ (sub-tabs), `W`/`S` or ↑/↓
(cursor), `Enter`/`Space` (confirm), `Backspace`/`Esc` (back, then close),
`1`–`5` (jump to tab), `R` (green ⇄ amber phosphor). Mouse drives an on-screen
cursor drawn by the shader; left click selects, a second click confirms, right
click goes back, wheel scrolls.

| Tab | Sub-tabs | Notes |
|---|---|---|
| **STAT** | STATUS · S.P.E.C.I.A.L. · SKILLS · PERKS · EFFECTS | STATUS draws the mascot with per-limb condition, leader-line callouts, crippled-limb flashing, and HP/AP/RAD meters. Two animated poses + blinking. PERKS are derived from level and SPECIAL until a perk system exists; push more with `addPerk`. EFFECTS synthesises rad sickness, cripples and overencumbrance from `GameState`. |
| **INV** | WEAPONS · APPAREL · AID · MISC · AMMO · JUNK | Rows show weight / value / damage-or-DR. The panel renders the **actual item mesh** to a 256² target which the CRT shader composites into the raster and posterises. Enter equips weapons/apparel or consumes aid. Total weight vs capacity, and `state.player.carryWeight` is kept in sync. |
| **DATA** | QUESTS · NOTES · HOLOTAPES · STATS | Quests read `state.quests` with defensive normalisation (any of `title/label/name`, `objectives/steps`, `done/completed`); falls back to seed quests only while that Map is empty. Notes open a full-page reader. Holotapes play with animated reels, a timecode and a progressively revealed transcript. STATS renders `GameState.stats`, derived attributes and faction standing. |
| **MAP** | LOCAL · WORLD | Real marching-squares contours sampled from `world.heightAt`, cross-hatching from `isSafe`, landmarks with per-type glyphs, undiscovered sites as blank ticks, a directional player arrow, compass rose and scale bar. Enter fast-travels (emits `player:teleport`). Cached offscreen; re-marched only when the view moves. |
| **RADIO** | — | Tuning dial, station list, live oscilloscope trace. Talks to `ctx.get('audio')?.radio`. |

---

## Service

```js
ctx.get('pipboy')
{
  open(tab?, subTab?),            // returns false if dialogue/VATS owns the screen
  close(), toggle(), isOpen(),
  setTab(tab, subTab),            // subTab by id string or index
  addNote({ title, body, source }),
  addHolotape({ title, source, lines: [] }),
  addPerk({ name, rank, desc }),
  registerItems({ id: def, ... }), // extend/override the item catalogue
  markDirty(),                     // force a canvas repaint
  setPhosphor('green' | 'amber'),
  screenTexture,                   // CanvasTexture of the raw UI, for RENDER/HUD reuse
  crt,                             // CRTScreen — .material.uniforms for tuning
}
```

Emits `pipboy:opened { tab }` and `pipboy:closed`.

### Pushing data in

- **Items** — `registerItems({ my_item: { id, name, cat, weight, value, damage?, dr?, effect?, mesh?, desc } })`. `cat` is one of `weapons|apparel|aid|misc|ammo|junk`. Then `state.addItem('my_item', n)` as usual.
- **COMBAT weapons** — nothing to do. `weaponDefs` is merged automatically at init and again on `service:ready`.
- **Notes / holotapes** — `addNote` / `addHolotape`, or push plain strings onto `state.notes`.
- **Quests** — write to `state.quests`; the seed list disappears as soon as that Map is non-empty.
- **Anything else** — mutate `GameState` and the relevant bus event triggers a repaint. Already wired: `player:damaged/healed/rads/levelUp/limbCrippled`, `inventory:changed/equipped`, `world:discovered`, `state:flag`.

---

## Shader uniforms

`ctx.get('pipboy').crt.material.uniforms` — or `window.__pipboyDebug__.uniforms()`.

| Uniform | Default | Effect |
|---|---|---|
| `uPhosphor` | green `(0.16, 1.0, 0.34)` | Phosphor colour. The canvas is grayscale, so amber mode is this one value. |
| `uBright` | driven | Envelope. Driven per frame by the raise amount and the "breathing" ripple. |
| `uCurve` | `0.062` | Barrel distortion. **Three things describe the same piece of glass and must move together**: this, `FACE_CURVE` in `device/PipBoyDevice.js` (which bows the bezel opening, the raster outline and the glass so the tube has a curved *silhouette*, not just curved content), and the safe area in `screen/Layout.js` (~7% margin, because the barrel term pushes the outer ~6% of each edge off the raster). Change one, re-measure the others. |
| `uScanline` | `0.66` | Scanline depth. |
| `uScanCount` | `150` | Scanlines across the raster. Deliberately coarse: a "correct" 240–380 does not resolve at the size the tube occupies and turns into a grey veil. |
| `uMaskAmt` / `uMaskPitch` | `0.50` / `118` | Aperture-grille strength and triad count. Same resolvability reasoning. |
| `uGlow` | `0.30` | Halation + hot bloom. Above ~0.5 lit strokes clip to white. |
| `uPersistAmt` | `0.42` | How much of the phosphor trail shows through. |
| `uConverge` | `0.0016` | RGB convergence error, scaled by radius. |
| `uNoise` | driven | Base hiss + damage bursts + a permanent term from rads. |
| `uRoll` / `uRollSize` | driven | Vertical hold failure and the tear at the seam. |
| `uFlicker` | driven | One-frame dip on every interaction. |
| `uPower` | driven | 0 = dark glass, 1 = lit. Follows the raise. |
| `uWipe` | driven | Boot wipe, 0→1. |
| `uCursor` / `uCursorOn` | driven | Mouse reticle, drawn in-shader so moving it costs no repaint. |
| `uPreviewRect` / `uPreviewMix` | driven | Where the item render target is composited into the raster. |

---

## Debug hook

```js
__pipboyDebug__('INV', 'aid')   // skip boot, snap fully raised, jump to a screen
__pipboyDebug__.tabs()          // { STAT: ['status', ...], ... }
__pipboyDebug__.uniforms()      // live shader uniforms
__pipboyDebug__.device()        // the PipBoyDevice instance
__pipboyDebug__.pose(x,y,z, rx,ry,rz)  // move the raised pose; the anchor is the SCREEN CENTRE in camera space
__pipboyDebug__.close()
```

---

## Framing

The raised pose is **not** a distance in metres. `RASTER_FRAME_FRACTION` in
`PipBoyModule.js` states the raster's share of frame width, and `_solveFraming()`
back-solves the distance every time the viewmodel camera's projection changes.

This matters because the viewmodel FOV is not ours — `PlayerController` rewrites
it every frame from its own lerp and runs first. A fixed 0.155 m anchor measured
44% of frame width in the isolated harness at FOV 46 and 59% in the shipped game
nearer FOV 34, which put the device through all four edges and cropped the arm
out of shot. The solver reads `projectionMatrix.elements[0]` (exactly
`tan(fov/2) * aspect`) **after** this module writes the FOV in `lateUpdate`, so
it is correct whoever set it and however they set it.

Verified invariant across FOV 34–52: raster 38–39% of frame width, no frame edge
touched, sleeve and wrist always in shot.

`RASTER_FRAME_FRACTION` is capped by geometry at about **0.38**. The housing is
164 x 112 mm with a 0.14 rad roll, so its vertical extent is ~1.34x the raster
width; at 16:9 anything larger pushes the top and bottom rails off frame.
**Reaching the 45–55% of the reference needs a shorter housing** (halfH 56 mm →
~48 mm, moving the stencil to the top face), not a nearer camera.

Acceptance test for any framing change — measure it, do not eyeball it:
1. wrist, cuff and a hand's length of forearm visible;
2. the housing touches no frame edge (the *arm* should exit bottom-left);
3. housing hue 66–80° at saturation ≤ 0.45; skin near hue 24°.

Current measurements: housing **hue 70°**, skin **hue 28°**, arm ~15.6k skin px
and ~14.8k sleeve px in a 731x415 frame.

`__pipboyDebug__.framing()` reports what the solver landed on;
`__pipboyDebug__.pose(x,y,z,rx,ry,rz)` pins it for manual tuning and
`__pipboyDebug__.pose(null)` hands control back.

## Cost

Measured in the harness: **33 draw calls, ~7.3k triangles** while raised, and
one while closed (`root.visible = false`). Offscreen per frame while open: two
512×384 persistence quads, plus the 256² item preview at 20fps on INV only.

The UI canvas is repainted **only when dirty**, plus a per-screen animation
rate: 7fps on STAT/STATUS (mascot), 6fps on MAP, 12fps on RADIO, 8fps during
holotape playback, 0fps everywhere else. Nothing in `update()` allocates.

---

## Notes for other agents

- **ART** — the device deliberately uses its own materials for the housing and
  screen glass. ART's library is authored for architecture (`tile` in metres),
  so `material('painted_steel_faded')` on a 0.19 m prop magnifies one corner of
  a 2 m texture into blobs, and the wear maps here are authored *to this
  model's layout* (rust under the actual rivets, chipping on the corners that
  get knocked). We do consume `bakelite_cream` via `materialForSize` for the
  moulded parts, and read `art.palette` for colour agreement. **A set of
  prop-scale material ids would be adopted immediately** — see
  `ART_SAFE_IDS` in `device/PipBoyDevice.js`.
- **Lights** — the module adds two viewmodel lights (key + hemi) to
  `ctx.viewScene`, and one non-shadow-casting `PointLight` to `ctx.scene` for
  the phosphor spill onto nearby world geometry. That world light is kept at
  intensity 0 rather than removed so toggling never triggers a shader rebuild.
  Disable with `pipboyModule.spillEnabled = false`.

  **Both green lights use `decay = 1` with a hard, short `distance`, and this
  is deliberate.** At decay 2 the screen light delivered `0.30 / 0.05² = 120`
  units to the housing against a key of 2.1 — 57x — which hue-shifted the
  entire prop 40° toward green, took the housing to saturation 0.54 (the
  project ceiling is 0.45), turned the cream gauge faces green and rendered
  authored `#a9805e` skin as pistachio. See `SCREEN_LIGHT_RANGE` /
  `SCREEN_LIGHT_INTENSITY` in `device/PipBoyDevice.js`. The range is
  intentionally shorter than the distance from the raster to the hand, so the
  CRT cannot tint skin however bright the screen gets. If you retune it,
  **verify by sampling a capture, not by eye**: the housing must land near hue
  66–80° at saturation ≤ 0.40, and the hand near hue 24°.
- **Input** — while open, `ctx.input.enabled` is set to `false` and
  `player:freeze { frozen: true }` is emitted, so other modules see no actions.
  If you poll raw `ctx.input.keys` rather than `action()/pressed()`, also check
  `ctx.get('pipboy')?.isOpen()`.
- **Inventory seeding** — if `state.inventory` is still empty at init, a
  starter kit is added and the flag `pipboy:seeded` is set. Stock the player
  before order 64 and this never runs.
- **Capture harnesses** — `close()` is authoritative: it lowers the device and
  restores input/freeze regardless of how the device was raised, including by
  `__pipboyDebug__`. Pass `close(true)` to skip the ~0.35s lower animation
  entirely. The review hook goes through `openPipboy()` and only settles the
  raise spring at its existing target, so it can no longer strand the device up
  with no matching open state.

# ROUND 5 — ADVERSARIAL VISUAL REVIEW: UI, WEAPONS, CHARACTERS

Scope: shots 01, 05, 06, 07, 08, 09, 10. Axes 7 (UI) and 8 (character/motion) weighted,
with 2 (materials), 4 (silhouette), 5 (colour) and 6 (hygiene) applied where they bite.
All measurements below are taken off the supplied 1600×900 PNGs with a pixel sampler,
not eyeballed. Source line references were checked in the repo.

---

## ROUND 5 VERDICT: **FAIL**

Seven of seven shots reviewed fail at least one axis under 7. Two of them (09, 10) do not
show the subject they were captured for at all, and a third (06) does not show the state
it claims. The single most important discovery of this review is not a look problem: it is
that **aim-down-sights is a silent no-op for every gun in the game**, and the screenshots
are the only reason anyone found out.

---

## AUTOMATIC FAILURES

**AF-1 — Shots 09 and 10 do not show their subject. Two of twelve captures are void.**
`09-enemy-encounter` and `10-vats` were both captured with the Pip-Boy fully raised. In 09
the device covers the lower two-thirds of frame and the single visible hostile is 90%
occluded by the housing, with the antenna rod passing through its shoulder. In 10 the
device covers the target entirely — you are reviewing a V.A.T.S. frame in which the target
is not visible.
`tools/shots.config.mjs:56` (RESET) calls `pipboy.close()` ≥3.5 s before each capture, and
the lower spring at `src/ui/pipboy/PipBoyModule.js:458-462` is overdamped (ζ ≈ 0.92, settles
in ~0.2 s), so the device should be down. Start the bisect at `shots.config.mjs:128`:
`optional('__pipboyDebug__', [''], 'STAT')` — the `''` candidate is resolved by
`shots.config.mjs:29` (`typeof hook === 'function' && name === '' ? hook : hook[name]`) into
a call on `__pipboyDebug__` **itself**, i.e. `PipBoyModule.js:205`'s `dbg()`, which bypasses
the animation entirely and hard-assigns `this.raise = 1; this.raiseVel = 0;
this.wristLag = 1; this.handRaise = 1;` then calls `_applyPose(1)`. Whether `close()` fails
to unwind that hard-assigned pose or something re-raises it, the observable result is two
dead shots.

**AF-2 — ADS is a silent no-op. Shot 06 is not aiming down sights.**
Measured, not inferred: the ruined structure, the horizon, the road and the mountains are
pixel-identical between `05` and `06` — a full-frame difference image is at grain level over
the entire world. `PlayerController.js:356` implements a real 68° → 44° ADS FOV, which would
have scaled everything 1.67× about centre. It did not fire. The weapon's front-sight
assembly moved from source (1085, 509) to (1093, 519): **8 px right, 10 px down — away from
the camera axis, which sits 291 px away at (800, 450).** The crosshair gap is 38 px on all
four sides in hip fire and 37/37/40/38 px in ADS — unchanged, and not hidden. There is no
sight picture, no FOV change, no depth of field. The gun jitters by a dozen pixels of idle
sway and that is the whole of "aiming".

Root cause, two independent bugs stacked:
1. `tools/shots.config.mjs:119` calls `optional('__combatDebug__', ['aim'], true)`. The hook
   is named **`ads`** (`CombatModule.js:1151`). `optional()` swallows the miss, so
   `_forceAds` never latches. The harness's direct `player.setAiming(true)` on the next line
   is then overwritten every frame by `CombatModule.js:257`
   (`ctx.get('player')?.setAiming?.(wantAds && ...)`) with `wantAds === false`.
2. Even once ADS engages it will still do nothing, because
   **only one ballistic weapon in the project registers a `sight` anchor.**
   `grep "empty('sight'" src/systems/combat/weapons/*.js` returns exactly one hit in
   `Ballistic.js:717` — inside `buildMinigun` (which starts at line 603). `buildPistol10mm`
   (20), `buildCombatShotgun` (178), `buildHuntingRifle` (316) and `buildAssaultRifle` (446)
   all lack it. `Viewmodel._computeAdsPose` then hits
   ```js
   // Viewmodel.js:361
   if (!anchor) { this.adsPos.copy(this.hipPos); return; }
   ```
   and silently returns the hip pose. **ADS is broken for every gun you can aim; the only
   weapon with a working ADS anchor is the minigun, which has no sights.**

**AF-3 — CONTRACTS §5 trademark rule violated in five places.**
§5: *"Do not copy trademarked names or logos — invent equivalents."*
- `src/ui/pipboy/device/PipBoyDevice.js:192` — `TEX.stencilDecal('PIP-BOY 3000 MK IV')`,
  stencilled on the housing and legible in shots 07, 08, 09, 10.
- `src/systems/combat/data/WeaponDefs.js:43` — `name: 'N99 10mm Pistol'`, shown on the HUD
  in every weapon shot.
- `WeaponDefs.js:60` — `desc: 'Robco N99. ...'`.
- `index.html:64` — `ROBCO INDUSTRIES (TM) TERMLINK PROTOCOL` on the boot terminal,
  reproduced verbatim including the "(TM)".
- The STAT-tab mascot is a direct Vault Boy pastiche: grinning cartoon figure, one arm
  raised, thumb up, jumpsuit collar. `src/ui/pipboy/screen/Mascot.js`.

**AF-4 — Console is not clean. `report.json` carries two warnings.**
CONTRACTS §7.2 requires *zero errors **or warnings***. `[entities] unknown archetype
"feral_ghoul"` is the ENTITIES module warning that the shot-09 spawn silently failed
(the real id is `ghoul`, `src/entities/Archetypes.js:103`). The shader warning
`X3595: gradient instruction used in a loop with varying iteration` is a real
undefined-derivative hazard, not cosmetic.

**AF-5 — The Pip-Boy housing exceeds the project's own chroma ceiling.**
`src/art/palette.js:8-10` states: *"Nothing here has chroma above ~0.45 except the signage
neons and the single phosphor accent."* Measured housing pixels in shot 07:
`#517843` (s 0.44), `#3D5A2F` (s 0.478), `#2D4F25` (s 0.532), `#274A22` (s 0.541).
Hue measures 104°–112° — pure green. Target `oliveDrab` `#55583a` is hue 66°, saturation
0.34. See shot 07 below for the root cause; it is one line.

---

## PER SHOT

### 01-opening-vista — **FAIL** (UI 6, silhouette 5)
*Reviewed for the HUD at rest and the weapon in a wide frame.*

**What I see.** Four green tick marks around dead centre and a 1-px centre dot. Bottom-left:
a solid green mannequin, a `RAD` semicircular gauge, a `WG` bar, an `HP` bar and a large
white `145`. Bottom-centre: a linear compass ribbon on a dark plate, `LVL 1` and a dashed
XP rule under it. Bottom-right: `N99 10MM PISTOL`, a `CND` pip row, a boxed `SEMI`, `12/96`,
an `AP` bar. Top-left: `COLLAPSED OVERPASS` in dim green, barely separable from the pale
sky. The pistol sits in the lower-right corner. Two humanoids stand at ~120 m and ~250 m.

**Measured facts.**
- The crosshair is genuinely symmetric — inner gap 38.6 / 37.9 / 37.9 / 37.9 px. Credit
  where due; I expected it to be off and it is not. But that 38 px radius means a 76 px
  hole at the aim point on a 900 px frame with only a 1-px dot in it, and it is identical
  in hip fire and ADS.
- The compass carries **zero markers**. `HUD` publishes `compass.addMarker(m)`
  (CONTRACTS §3) and nothing is calling it. There is one half-clipped down-chevron jammed
  against the ribbon's left edge with no icon and no label. The ribbon ends are hard-cut by
  the plate rectangle, so bearings pop in and out at a vertical line rather than feathering.
- The compass ribbon and the XP rule run **underneath the weapon and hands** out to
  x ≈ 1083. HUD chrome and the viewmodel occupy the same real estate.
- The XP rule is a dashed line whose lit and unlit dashes differ by so little value that the
  fill level is unreadable against sand.

**What Fallout does here.** Fallout 3/NV put the compass bottom-left as a shallow arc with
red hostile chevrons, white undiscovered-location markers and a quest arrow riding it — the
compass is the primary threat-awareness instrument, not a protractor. The AP and HP bars
flank it. The discovery banner (`COLLAPSED OVERPASS`'s equivalent) sweeps in centre-top at
roughly 4× this size with a stinger, holds two seconds, and swipes out. The crosshair for a
pistol at rest is a tight four-tick cluster maybe 30 px across at this resolution, and it
collapses further on ADS. Nothing on the HUD sits under the weapon.

**The gap.** Ours renders heading and nothing else. The single most information-dense element
in a Fallout HUD is inert here. The discovery banner is a whisper. The weapon and the HUD
fight for the bottom third.

**Fix, in priority order.**
1. **HUD** — wire `compass.addMarker` to WORLD's `landmarks` array and ENTITIES'
   `hostilesNear`. `src/ui/hud/Compass.js` already has the tape and tick machinery; it needs
   a marker layer that projects world bearing onto the tape and clamps off-screen markers to
   the ends with a distinct edge glyph. Without this the compass is decoration.
2. **HUD** — feather the ribbon ends. `.atf-cmp-fade` (`style.js:274-278`) already lays two
   linear gradients over the ribbon at `calc(var(--u) * 5)`; they are being drawn but at
   `rgba(3,8,6,0.9)` against a plate that is already near that value, so they do nothing.
   Raise the fade width and let the ticks actually die out.
3. **HUD** — move the bottom-centre cluster's right extent inside x < 1000 so the XP rule
   stops running under the gun, or right-align the XP rule to the compass width.
4. **HUD** — the discovery banner needs `--t5` and the centre-top slot, not `--t1` in a
   corner over sky.

---

### 05-weapon-viewmodel — **FAIL** (lighting 4, silhouette 4, materials 5, character 5)

**What I see.** A dark grey pistol in the lower right, built from stacked rectangular
prisms, speckled with isolated single white pixels. Two chocolate-brown masses around the
grip with no readable finger separation. A red-brown diamond-checker patch on the grip's
left face — the only saturated red in the frame. A third tan mass rising from the bottom
frame edge.

**Measured facts.**
- **The weapon is two to two and a half stops darker than the ground it is held over.**
  Slide `#252321` (L 14%), gloves `#30251C` / `#241A13` / `#332820` (L 11–16%), the sand
  1 cm away `#6A5541` (L 35%) and `#4E3F31` (L 25%), the sky 75%. The viewmodel is the
  darkest object in a frame in which it is the player's own hands.
  This is *not* a missing-light problem: `Viewmodel.js:125-126` gives it a dedicated
  `HemisphereLight(…, 2.30)` and `DirectionalLight(0xfff2dc, 3.20)`, matched to the world sun
  at 3.2. It is (a) a near-black parkerised albedo, and (b) the viewmodel is composited
  inside the scene pass (correct per CONTRACTS §3) and therefore eats
  `ScreenFxPass.js:38`'s `uVignette: 0.62` at r ≈ 0.75 — the vignette is strongest exactly
  where the gun lives.
- **The white speckle is isolated single texels at maximum value** scattered over the slide,
  frame and grip. It reads as glitter, not as wear. At 1600×900 it is already 1-px; in motion
  it will crawl and alias.
- **The gun is a stack of un-bevelled boxes.** Slide: box. Frame: box. Grip: box. Magazine
  well: box. Every silhouette edge is a hard 90°. §5 is explicit: *"Curves, not angles"*, and
  rubric axis 4 names *"naked boxes… with no bevel or detail"*. The irons are modelled
  (`Ballistic.js:80`, `ironSights(b, { rearZ: 0.0300, frontZ: -0.1330, y: GY })`) but from
  this 3/4 angle they present as a hollow rectangular hoop at the muzzle and a solid pale
  post at the breech — you cannot read them as a notch-and-blade pair.
- **The hands are modelled far better than they render.** `weapons/Arms.js:45-165` builds
  three-segment digits with knuckle plates, a domed palm heel, a rolled gauntlet cuff and a
  brass buckle. At 14% luminance with no rim light and no value break between glove and
  glove, none of it survives. The right hand does contact the grip; the support hand at the
  bottom-left reads as a detached wedge with visible background between it and the weapon.
- The grip's checker is *correct as an idea* — pistol grip panels are checkered — but it is
  the highest-chroma element in frame and its checker pitch is ~2 screen px, so it moirés.

**What Fallout does here.** The 10mm in Fallout 3 sits centre-right, roughly 25% of frame
width, held at a slight cant so the slide's top plane catches the sky and separates it from
the ground behind. Slide serrations are geometry, not stripes, and they catch a running
highlight down the length. There is a hard rim on the top edge from the sky and a warm
bounce on the underside from the ground. The glove reads as leather — you can count four
knuckles. Wear is *localised*: bright bare steel on the slide's leading edges and the muzzle
crown, blued and grimy everywhere else, never a uniform sprinkle. The trigger guard is a
readable hole in the silhouette.

**The gap.** Three things: value (ours is a silhouette, theirs is the sharpest object on
screen), silhouette (ours is prismatic, theirs has a bevel on every edge and a hole in the
guard), and wear placement (ours is uniform noise, theirs is edge- and cavity-driven).

**Fix, in priority order.**
1. **COMBAT** — exempt the viewmodel from the vignette, or lift it. The cheapest correct fix
   is to raise the viewmodel key/fill for the weapon materials only rather than fight
   `ScreenFxPass`; target the slide top plane at ~35–40% luminance so it sits above the
   ground value. Verify by sampling: the slide should read lighter than the sand behind it.
2. **COMBAT** — clamp the metal noise. The speckle is isolated max-value texels; remap the
   noise to `0.35 + n * 0.25` in `systems/combat/MaterialLibrary.js` and put the variation
   in *roughness*, not albedo. Add a roughness floor of ~0.45 on `wornSteel`/`blued` to kill
   the specular aliasing that the 1-px sparkle is partly reading as.
3. **COMBAT** — bevel the silhouette. `bevelBox` is already the primitive in use; the
   bevel radii on the slide (0.0007–0.0012) are an order of magnitude too small to catch a
   highlight at this screen size. Take the slide's top-edge bevel to ~0.0025 and let the key
   run a hard line down it. That one highlight will do more than any texture work.
4. **COMBAT** — move the grip checkering out of albedo into a normal + roughness pair and
   drop its albedo contrast to near zero. It should read as texture under raking light, not
   as a pattern.
5. **COMBAT** — the support hand needs to physically touch the forend. `Arms.js` builds a
   `support` pose; the pistol's `gripL` empty is at `[-0.0300, -0.0320, 0.0230]`
   (`Ballistic.js:166`) with the comment *"it keeps the left glove inside the frame"* —
   it is keeping it inside the frame but not on the gun.

---

### 06-weapon-ads — **FAIL** (composition 2, UI 4, everything from 05)

Covered in full under **AF-2**. Summarising the visual delta so it is on the record:

**What I see.** Shot 05 with the gun 13 px lower-right and very slightly brighter. That is
the entire difference.

**What Fallout does here.** ADS on the 10mm brings the rear notch onto the optical axis at
screen centre, drops FOV by ~15°, hides the crosshair completely, adds a shallow depth-of-
field so the sight is sharp and the horizon softens, reduces sway to about a third, and
takes ~180 ms with an ease-out so the sight settles rather than snapping. You cannot mistake
the two states for one another at a glance.

**The gap.** Ours has none of those five. Not one.

**Fix, in priority order.**
1. **COMBAT** — add the missing sight anchors. In `weapons/Ballistic.js`, alongside the
   existing `b.empty('muzzle', …)` / `b.empty('eject', …)` block in each builder, add the
   rear-notch reference. For `buildPistol10mm` the irons are already placed at `y = GY`
   (`GY = 0.0645`, line 23) with `rearZ: 0.0300`, so:
   `b.empty('sight', [0, GY, 0.0300]);` next to line 166. Same treatment for
   `buildCombatShotgun`, `buildHuntingRifle`, `buildAssaultRifle`.
2. **COMBAT** — make the fallback loud. `Viewmodel.js:361`'s
   `if (!anchor) { this.adsPos.copy(this.hipPos); return; }` is how a broken core feature
   shipped through four review rounds. Add
   `console.warn('[combat] no sight anchor on ' + entry.def.id + ' — ADS will not align')`.
   This is exactly the failure mode `shots.config.mjs:5-11` was written to prevent.
3. **COMBAT** — fix `shots.config.mjs:119`: `['aim']` → `['ads']`. And stop using
   `optional()` for anything the shot's *stated subject* depends on — use `call()` so the
   shot fails loudly. The file's own docblock rule 1 says exactly this; `optional()` is the
   loophole that reintroduced the bug.
4. **COMBAT/HUD** — hide the crosshair when `viewmodel.adsT > 0.5`. `src/ui/hud/Crosshair.js`
   already has a state machine; it needs an `ads` state that fades the ticks out.

---

### 07-pipboy — **FAIL** (colour 3, character 3, silhouette 4, hygiene 4, UI 5)

**Answering the specific question first: the forearm is not missing. It is present, and so is
the hand — and both are unreadable, for different reasons.**

`PipBoyDevice._buildArm()` (line 618) builds a 0.30 m sleeve and a left hand, and
`_handGeometry()` (642) builds a palm plus four two-segment fingers plus a thumb. On screen:
- The **sleeve** is the teal cylinder entering from the left. `CylinderGeometry(0.051, 0.070,
  0.30, 14, 1, true)` — radius 51→70 mm, i.e. a 102–140 mm-diameter forearm. A human forearm
  is 70–90 mm. It is ~1.6× too fat, and it tapers the *wrong way*: the wide end (0.070) is at
  `-x`, which is correct for elbow-to-wrist, but the visible taper across the frame is
  imperceptible, so it reads as a straight pipe.
- **There is no wrist.** The cuff ring sits at `x = -0.090` (line 629) and the hand group at
  `x = +0.090` (633), with the hand's palm starting at `x ≈ +0.078`. That is a **168 mm gap
  containing no geometry at all**. The device covers part of it; the rest shows world
  through, which is precisely why the device reads as floating rather than strapped.
- The **hand is the pale slab structure filling the right third of the frame.** It reads as a
  paddle with four detached blocks because the finger joints are open:
  the palm's `+x` face is at `x = 0.040`; the proximal phalanx is placed at
  `bx + len*0.42 = 0.0566` with `len ≈ 0.030`, so its inner face is at `x = 0.0416` —
  **1.6 mm clear of the palm** — and it is then rotated `-curl*0.35 ≈ -0.19 rad` about its
  own *centre*, dropping the inner end a further ~2.8 mm. That is the black slot you can see
  between the palm and every finger.
- The fingers are `roundedBox(len, 0.014, 0.0135, 0.006, **1**)` — a 6 mm radius on a 14 mm
  box with **one** rounding segment, i.e. a single chamfer. They are octagonal prisms, which
  is why they read as slabs.

**And now the colour, which is one bug that explains four separate complaints.**
Measured skin: `#9AA265` — hue 68°, olive. `DeviceTextures.skin()` base is `#a9805e` — hue
24°, a warm brown. Measured gauge face: `#A1B88A` — hue 90°. `bakelite_cream` is `#c9be9a` —
hue 44°. Measured housing: hue 104–112°, saturation up to 0.541. `paintedHousing`'s tint is
`#4d5340` (hue 79°) multiplied by a `color` that resolves to near-neutral 0.74 grey — the
albedo maths lands on roughly `#454A3A`, correct olive drab.

**Every one of those surfaces is hue-shifted 40°–46° toward green and saturated well past
the project's ceiling, and the cause is `PipBoyDevice.js:731`:**
```js
this.screenLight = new THREE.PointLight(0x62ff92, 0, 0.42, 2.0);   // decay 2
…
setEmission(v) { this.screenLight.intensity = v * 0.30; }          // line 740
```
With `useLegacyLights` off, a decay-2 point light delivers `intensity / d²`. The housing
front face is ~5 cm from the emitter: `0.30 / 0.05² = 120`. The key light is 2.1. **The
screen light is roughly 57× the key on the housing, ~7.5× on the hand at 20 cm, and still
~3× on the sleeve at 30 cm** (inside the 0.42 m cutoff). The device is not painted emerald;
it is being floodlit acid green by its own CRT.

**The floating artefacts you flagged — one confirmed, one refuted, one you missed.**
- **The green sphere is real and it is detached.** It is the antenna's ball tip,
  `PipBoyDevice.js:292-293`. The whip `ant2` (line 290-291) terminates at approximately
  `(-hw - 0.0248, hh + 0.0377)`; the tip sphere is hard-typed at `(-hw - 0.030, hh + 0.052)`
  — **15.2 mm away from the rod's end, with a 2.6 mm radius.** A ~12.6 mm visible gap, which
  is exactly what the image shows. The whip itself is a naked 6-segment cylinder with a
  barber-pole stripe and no taper into the mount — rubric axis 4, naked cylinder plus naked
  sphere, on the device that is supposed to be the art bible's showpiece.
- **The dark box is not yours.** The same dark box appears at the same world position in
  shot 05 (~415, 400) with no Pip-Boy in frame. It is a distant world prop that renders as a
  flat dark-navy rectangle with no shading gradient and no aerial perspective, while
  everything else at that depth is pale tan. That is a WORLD/RENDER issue, not unparented
  Pip-Boy geometry. Worth handing to them.
- **The one you missed: there is a bright white triangular wedge punched through the
  housing's top-left corner**, clearly visible in 07 and 09. It looks like a hole in the
  mesh. It is `PipBoyDevice.js:282-285` — *"the corner someone dropped on a stairwell"* —
  an **additive** `BoxGeometry(0.020, 0.016, 0.020)` in `matMetal` (roughness 0.52,
  metalness 0.88, i.e. very bright) rotated `(0.5, 0.7, 0.35)` and placed *proud of* the
  corner. Damage modelled as a bright box stuck onto the outside does not read as damage; it
  reads as a rendering error.

**Framing — sharpening your point 2.** The device is not "pushed right". Its screen centre
sits at roughly (655, 600) — left of centre and below it. The problem is **yaw**: the screen
plane is rotated roughly 25° away from the camera, so the raster is keystoned hard (its left
edge is visibly taller than its right) and the type sits in a trapezoid. Combined with the
screen occupying ~37% of frame width, the readable area is large but the *legible* area is
small. Fallout holds the device with the glass nearly normal to the eye — you can read it
without your brain doing perspective correction — at roughly 45–55% of frame width, centred,
and lower.

**CRT authenticity — measured.**
- **The screen has no curvature.** `CRTMaterial.js:95` implements barrel distortion, but the
  bezel rectangle's edges are dead straight lines in the render. The distortion is inside the
  raster only; the *glass* silhouette is flat, so the tube never reads as a tube.
- **The scanlines on the screen are not the screen's.** On the map screen the text baseline
  is tilted ~8° with the device, and the scanlines are **dead horizontal in screen space at
  the same 4 px pitch as the sky**. See AF-6 below. The CRT's own `uScanline: 0.66`
  (`CRTMaterial.js:259`) is being drowned by a full-viewport overlay.
- **No phosphor bleed or persistence.** Glyph strokes are 1 px, hard, with a faint halo.
  A Fallout Pip-Boy glyph has a vertical smear below it and a bloom bulge that merges
  adjacent strokes at the same brightness.
- **Screen light spill onto surrounding geometry: yes — catastrophically.** This is the one
  axis-7 question where the answer is "too much" rather than "none", and it is the root of
  the colour failure above.

**What Fallout does here.** Fallout 4's Pip-Boy: the forearm fills the lower-left of frame in
a clearly-tapering sleeve with visible fabric folds, the device is *clamped* to it with two
buckled straps whose tails hang and whose buckles catch a specular, the wrist and the back of
the hand are visible past the device's far end with four readable knuckles, and there is a
hard contact shadow where the housing's cuff meets the sleeve. The glass is convex — the
bezel's inner edge bows and the raster's corners pull in. Text blooms. The housing is a
matte, chalked olive-drab that stays olive-drab even with the screen at full brightness,
because the screen glow is a *local* rim on the bezel's inner lip and the top of the wrist,
not a flood.

**The gap.** Ours: no wrist, no strap contact, no contact shadow, a fat untapered pipe, a
paddle hand with open joints, flat glass, no bleed, and the whole assembly the wrong hue
because one point light is 57× overpowered.

**Fix, in priority order.**
1. **PIPBOY** — retune the screen light. `PipBoyDevice.js:731,740`. With decay 2 at ~5 cm you
   need an intensity around `v * 0.004`, not `v * 0.30`. Better: give the CRT a
   `RectAreaLight` sized to the raster (both materials in play are `MeshStandardMaterial`, so
   it is supported) at a physically sane intensity, or set `decay = 1` and drop `distance` to
   0.18 so it cannot reach the hand or the sleeve at all. **Acceptance test:** sample the
   housing in the next capture — it must land near hue 66–80° with saturation ≤ 0.40, and the
   hand must land near hue 24°.
2. **PIPBOY** — close the finger joints. `_handGeometry`, line 652: move the pivot to the
   knuckle instead of the segment centre, or as a two-minute stopgap set `bx = 0.036` so the
   proximal overlaps the palm by 4 mm before it rotates. Raise the `roundedBox` segment count
   from 1 to 2 on the digits so they stop being octagonal prisms.
3. **PIPBOY** — build the wrist. There is a 168 mm hole between `cuffRing` (line 629,
   `x = -0.090`) and `leftHand` (line 633, `x = +0.090`). A tapering cylinder from 0.052 down
   to ~0.032 across that span, in `matSuit` up to the cuff and `matSkin` past it, is the
   single change that makes the device read as strapped to an arm rather than floating over
   one.
4. **PIPBOY** — derive the antenna tip from the whip's transform instead of hard-typing it
   (lines 290-293), and taper the whip. Two naked primitives on the hero prop.
5. **PIPBOY** — the corner damage at lines 282-285 must be a *subtraction* from the housing
   silhouette or a dark recessed inset, never a bright additive box on the outside. As drawn
   it reads as a hole punched in the model.
6. **PIPBOY** — reduce the device's yaw so the glass faces the eye, and drop its screen-space
   size to ~50% width. The keystone is costing you more legibility than the resolution is.
7. **PIPBOY/ART** — strip `'PIP-BOY 3000 MK IV'` (line 192) and replace the Vault Boy mascot.
   §5 names the substitution pattern: invent the equivalent.

**Draw-call question: is 33 calls well spent?** 297 vs 266 = **+31 calls**, comfortably inside
§6's ≤ 40. Count is not the problem. The problem is *allocation*: roughly a third of those
calls (sleeve, cuff ring, left hand, right hand, index finger, other cuff) go to the arm —
the worst-reading geometry in the frame — while the entire housing rides on one merged call
and the rivets and buttons are already instanced. The arm never deforms; merge sleeve + cuff
+ hand into one static geometry and you recover 4–5 calls to spend on the wrist and on a
second bezel bevel loop. Separately, the screen `PointLight` is forcing an extra lighting
permutation across every Pip-Boy material — removing or scoping it is a shader-cost win as
well as the colour fix.

---

### 08-pipboy-map — **FAIL** (UI 4, typography 5, hygiene 5)

**Answering the specific question: no, it is not legible as a map.**

**What I see.** A rectangular border. A uniform square grid, ~8 × 6 cells, every line the same
1-px weight and brightness — no major/minor distinction. A player arrow in a circle in the
upper-left quadrant. One cluster of contour lines confined to the bottom-right corner, clipped
mid-line by the border. **That is the entire map.** No roads, no landmarks, no location icons,
no labels, no scale bar, no north mark on the map body. The right-hand panel confirms it:
`NOTHING DISCOVERED`.

**Measured facts.**
- The map body is roughly **85% empty**. The player marker sits in blank space with nothing to
  locate itself against — you cannot tell where you are, only that you exist.
- The right panel is showing **raw engine coordinates**: `X -145`, `Z -174`, plus `SURF SAND`
  and `ZONE OUTER`. That is a debug readout on a player-facing screen. Fallout has never once
  shown a player a world-space float.
- **Two different "selected chip" idioms on one screen**: the top tab row highlights `MAP`
  with a tight filled box, and the `WORLD/LOCAL` toggle below highlights `LOCAL` with a wider,
  differently-padded filled box.
- The bottom strip duplicates `LEVEL 1`, `HP 145/145` and `92/92 AP` at roughly a quarter of
  the legibility they already have on the HUD.
- Glyph edges show heavy stair-stepping and the dark background shows a cross-hatch dither
  beating against the pixel grid — moiré. The screen texture is being sampled without adequate
  anisotropy at this oblique angle. `DeviceTextures.toTexture` sets `aniso = 4`; the CRT
  render target in `CRTMaterial`/`PhosphorCanvas` should be checked for the same and for
  `minFilter = LinearMipmapLinearFilter`.
- The contour cluster runs off the map border and is hard-clipped mid-line, which reads as a
  clipping bug rather than as terrain continuing.

**What Fallout does here.** The Fallout 3 local map is a filled, hatched top-down render of
the actual cell geometry with walls as solid strokes; the world map is a painted terrain plate
with rivers, roads and a dozen named location icons, discovered ones filled and undiscovered
hollow, with a legend. The player marker is a bright arrow on a circle at the centre of a
readable neighbourhood. Grid lines, where present, are subordinate to content — thin, dim, and
under everything. You can navigate from it. That is the entire point of the tab.

**The gap.** Ours has grid and chrome, and no map. The one piece of actual cartography — the
contour cluster — is in a corner and clipped.

**Fix, in priority order.**
1. **PIPBOY** — draw terrain. `world.heightAt(x, z)` is published (CONTRACTS §3). March a
   coarse grid over the visible extent and emit iso-contours at fixed height steps across the
   *whole* map, not one corner. That alone turns a form into a map.
2. **PIPBOY** — draw `world.landmarks` (published: `{ id, label, position, radius }`) as
   icons with labels, hollow until `world:discovered` fires for them. The data is already
   there; the map is simply not reading it.
3. **PIPBOY** — delete the raw `X`/`Z`/`SURF`/`ZONE` readout, or move it behind a debug flag.
   Replace it with the nearest landmark's name and distance.
4. **PIPBOY** — one selected-chip style. Pick the tab-row treatment and apply it to the
   `WORLD/LOCAL` toggle.
5. **PIPBOY** — differentiate grid weights (every 5th line at 2× brightness) and put the grid
   *under* the contours in draw order.
6. **PIPBOY** — clip the contours to the map viewport with a fade, and drop the bottom
   HP/AP/LEVEL duplication entirely; it competes with the map for the smallest type on the
   screen.

---

### 09-enemy-encounter — **FAIL, capture void** (composition 1, character 3)

See **AF-1**. What can still be read from the sliver of frame the Pip-Boy leaves:

**Answering the specific questions.**
- **Archetype from silhouette: no.** The one visible figure is ~28 source px tall. A black
  rounded head-blob wider than the shoulders are deep, sitting on the torso with no neck. A
  dark red-brown torso box. No shoulder pads, no spikes, no pack, no armour plates, no hunch.
  It could be a raider, a settler or a trader. Nothing in the outline says which.
- **Posed or T-posing: neither, and that is the problem.** Not T-posing — the right arm is
  crossing the body holding a dark cylinder (a weapon at low ready). But the left arm is a
  straight vertical bar with no elbow bend, and **both legs are perfectly vertical and
  parallel with no separation at the top**. Weight is split 50/50, hips are level, shoulders
  are level. There is no contrapposto, no asymmetry, no idle. Rubric axis 8: *"Is the pose
  alive — weight on one leg, asymmetry — or symmetric and stiff?"* — symmetric and stiff.
- **Feet on the ground: cannot be verified.** The Pip-Boy housing occludes the frame at
  exactly the ground line under this figure. This is the axis the shot exists to test and the
  shot cannot answer it.

**And the reason the shot has nothing interesting in it:** `shots.config.mjs:151` spawns
`'feral_ghoul'` ×14. `src/entities/Archetypes.js:103` registers the id as **`ghoul`**, with
`posture: { hunch: 0.62, headForward: 0.34, pelvisTilt: 0.14, shoulderDrop: 0.2 }` — a proper
hunched, forward-thrust silhouette that would have answered the archetype question
immediately. `optional()` swallowed the failure and ENTITIES logged the warning nobody read.
The 9 raiders that *did* spawn are almost all behind the Pip-Boy.

**What Fallout does here.** A feral ghoul at 30 m is unmistakable before you can see a texture
on it: knees deep in a crouch, torso pitched 30° forward, arms hanging past the knees, head
thrust ahead of the shoulders, sprinting in a broken lope. A raider reads by shoulder
furniture — a tyre pauldron, a spiked helmet, an asymmetric silhouette that is wider on one
side. Fallout builds archetypes to be identifiable at 8 px of screen height because that is
when you need to decide whether to run.

**Fix, in priority order.**
1. **PIPBOY** — AF-1. Nothing else in this shot can be reviewed until the device goes down.
2. **COMBAT/harness** — `shots.config.mjs:151` `'feral_ghoul'` → `'ghoul'`;
   `:149`/`:160` `'assault_rifle'` → `'assaultRifle'` (`WeaponDefs.js:110`);
   `:117` `'hunting_rifle'` → `'huntingRifle'`. Then switch these from `optional()` to
   `call()` so a wrong id fails the shot instead of silently producing a different scene.
3. **ENTITIES** — asymmetry in the idle. `entities/anim/Animator.js` + `rigs/Skeletons.js`:
   the base idle needs weight shifted to one leg, a hip drop of ~3–4°, a shoulder counter-tilt,
   and one arm hanging while the other holds. A single static asymmetric rest pose costs
   nothing per-frame and doubles the readability of every NPC in the game.
4. **ENTITIES** — silhouette furniture on `raider`. The archetype has
   `params: { height: 1.79, broad: 1.02, bulk: 1 }` — dead-average human proportions. At
   30 px tall a raider must be identifiable from outline alone: one asymmetric shoulder mass,
   a helmet or hair spike, a hip-slung bag. Any one of those three breaks the generic-person
   silhouette.

---

### 10-vats — **FAIL** (lighting 4, hygiene 4, UI 5, colour 5)

**Answering the specific question: V.A.T.S. is emphatically NOT "barely different" — the
grade shift is one of the strongest things in the whole capture set. The failures are
elsewhere.**

**Measured grade shift.** Same sky pixel, shot 05 → shot 10:
`#C0BEBB` (L 190) → `#394432` (L 64). `#989791` (L 150) → `#151A13` (L 25). Hue swings from
neutral to 97° green. That is a **three-stop crush plus a hard green-olive push**, and it is
instantly legible as a different mode. Credit given: this is the correct *direction* per §5,
it lands on green rather than the generic desaturate-and-blue that most games reach for, and
the corner brackets on the frame are a genuinely good targeting-frame device.

**But it is crushed too far.** `(100, 400)` measures `#101512` — **6% luminance**. Large
regions of the frame, including the ground the target stands on, are in near-total darkness.
You cannot evaluate a limb you cannot see. Fallout's V.A.T.S. lifts contrast and desaturates
but *keeps the target lit* — the whole point of the mode is to look carefully at a body.

**Limb overlay: present but vestigial.** There is exactly **one** in-world target tag —
`RAIDER … 95% … LEG` at roughly (1060–1160, 300–350), ~9 px type in pale cyan against a pale
grey sky, half-clipped by the Pip-Boy. There are no per-limb boxes on the target. Fallout
draws a floating bracket **and** a percentage over *each* limb simultaneously, in world space,
so the comparison between head/torso/arm/leg is a single glance rather than a cycle-and-read.

**Percentages: three of them, mutually contradictory, in three places.**
- Left panel: `HEAD 71%`, with the four-corner reticle drawn over the paperdoll's head.
- In-world tag: `95%` on `LEG`.
- Bottom-right: `KILL PROBABILITY 0%`.
Which limb is selected? Unresolvable at a glance, which is the exact failure rubric axis 7
names. And `0%` is set in the largest type in the bottom strip — **the biggest number on
screen is a meaningless zero** produced by an empty queue.

**The TARGET CONDITION panel is the best-built UI element in the entire capture set** and I
want that on the record with specifics: a titled rule, the target name, an HP bar with its
numeric directly beneath it, a **properly limb-segmented paperdoll** (head, torso, both arms,
both legs are visibly separate shapes — unlike the HUD's solid green mannequin), a four-corner
bracket marking the selected limb, and a footer with the selected limb and its percentage in
the largest type. Three cleanly stepped type sizes. That is real information design.

Its faults are specific and fixable:
- The plate is too transparent — the world's gravel and a lit tan slab read clearly through
  the lower third, and `CONDITION 100%` sits directly over lit ground.
- The paperdoll is the generic body. The panel says `RAIDER` and shows a mannequin with no
  armour, no weapon, no archetype.
- Only the selected limb carries a number. The other five are un-annotated.
- `HEAD 71%` and `CONDITION 100%` are two different quantities in the same unit, adjacent,
  distinguished only by size.

**Colour system: this is the real colour failure.** The V.A.T.S. chrome measures `#527780` —
hue 191°, **cyan**. The world it sits on has been graded to hue 97° **green**. The HUD in
every other shot is phosphor green. §5 permits *one* acid green accent and reserves it for
Pip-Boy and terminal phosphor. V.A.T.S. **is** the Pip-Boy's targeting computer — it is the
one place green is licensed — and it is the only UI in the game rendered in cyan. The game
now ships three UI colour systems: green HUD, green Pip-Boy, cyan V.A.T.S.

**Other measured faults.**
- **The AP bar is the most visually dominant element in the frame** — ~30 pale segments across
  ~880 px (55% of screen width) — and at `82/82` it carries zero information. Its label
  (`ACTION POINTS`) sits above its left end and its value (`82 / 82`) above its right end,
  **880 px apart**. You cannot bind them in 200 ms.
- `NEXT -17` with an orange caret is the only warm element and the single most
  decision-relevant number in the mode (the AP cost of the queued shot). It is ~9 px, below
  the bar while everything else is above it, and it is the lowest-weight thing on screen.
- The `CRITICAL` meter is an empty outlined rectangle with faint divisions and no fill, no
  numeric, and no explanation of what fills it. It reads as unfinished.
- The keybind strip is **seven** hints at ~9 px, **7 px from the bottom frame edge**. That is
  a debug keymap dump, not a contextual prompt.
- **Three different edge margins in one layout**: left panel 20 px, `V.A.T.S.` title 45 px
  from top, keybind strip 7 px from bottom.
- `T×0.06 / TIME DILATION` top-left — a raw float multiplier on a player-facing screen.
- The weapon name reads `N99 10mm Pistol` (title case) top-right, while the HUD in shots 01/05
  renders the same string as `N99 10MM PISTOL` in a different face. Same value, two casings,
  two type treatments.
- **31 fps**, versus 223 in shot 05 with only 266 → 309 draw calls. The 7× cost is in the
  grade/overlay path, not geometry. §6 targets 60 fps at 1080p **on integrated graphics**;
  31 fps at 1600×900 on a hardware GPU means V.A.T.S. will be unplayable on the stated target
  hardware. (Shots 11 and 12 measure 19 and 24 fps, which is the same warning louder.)

**What Fallout does here.** Fallout 3's V.A.T.S.: the camera pulls to a cinematic angle on the
target, time crawls with a low mechanical hum, the grade goes high-contrast green-grey with
heavy bloom, and **every limb of the target carries its own floating bracket and percentage
simultaneously**, so you compare six options at once. The AP bar is modest, bottom-centre,
and the queued shots appear as discrete ticks consumed off it so the cost is spatial. Two
prompts, not seven. The target is the brightest thing in frame.

**Fix, in priority order.**
1. **PIPBOY** — AF-1. The target is behind the device.
2. **VATS** — draw a bracket and a percentage on **every** limb of the target in world space,
   not one tag for the selected limb. `vats.hitChance(entity, limb)` is already published
   (CONTRACTS §3) and `Entity.hitboxes` gives you `{ limb, mesh }` to project from. This is
   the single change that makes the mode read as V.A.T.S.
3. **VATS** — recolour the whole overlay from cyan to the project's phosphor green.
   `src/systems/vats/Phosphor.js` centralises the palette; §5 licenses green here and
   nowhere else.
4. **VATS** — pull the grade back. Target the *character* at ≥ 25% luminance. In
   `VatsOverlay.js:43` the fallback filter is
   `saturate(0.18) contrast(1.32) brightness(0.88) sepia(0.42) hue-rotate(24deg)` — the
   `contrast(1.32)` on top of `brightness(0.88)` is what is putting the ground at 6%.
   Lift brightness and add a lift to the blacks rather than multiplying them down.
5. **VATS** — rebalance the bottom strip. Shrink the AP bar to ~40% width, move `82 / 82`
   adjacent to its label, promote `NEXT -17` to `--t3` and put it *above* the bar next to the
   caret, demote `KILL PROBABILITY` when the queue is empty (show `—`, not `0%`), and cut the
   keybind strip to the two or three actions valid in the current phase.
6. **VATS** — one edge margin. Adopt HUD's `--edge` (24 px) on all four sides.
7. **VATS** — plate opacity on the target panel: the world must not be readable through it.
8. **VATS** — profile the 31 fps. 309 calls is not the cause; a full-screen 2D canvas repaint
   plus a backdrop-filter plus the grade pass is. `VatsOverlay._signature()` already exists to
   skip redundant repaints — check that it is actually short-circuiting.

---

## HUD TYPOGRAPHY — the specific question, answered honestly

**The system exists and is well documented. The implementation drifts from it in three
places, and one deliberate effect destroys the part that matters most.**

What is right, and I expected it not to be:
- `src/ui/hud/style.js:74-88` defines a real token set: `--u: 8px`, `--edge: 3u = 24px`,
  and a six-step type scale `--t1`…`--t6`. The docblock at lines 9-21 states the rule
  explicitly: *"SPACING — everything is n * --u. There is no other spacing value."*
  Most projects at this stage have no scale at all.
- Measured right-cluster right edge ≈ 21 px, left-cluster left edge ≈ 25 px, top banner
  ≈ 28 px. Those are all ±5 px of the declared 24 px. The margin discipline is genuine.

What is wrong:
1. **The docblock and the code disagree on the type scale.** Lines 10-11 declare
   `--t1 1.15u` and `--t2 1.50u`; lines 84-85 implement `1.3u` and `1.62u`. Two of five steps
   are wrong in the one place a reader would go to check.
2. **The "visor curvature" transform breaks the one thing the sheet promises.** Lines 157-170
   apply `rotateY(±4deg) rotateX(±2.4deg)` to each corner cluster with the origin at that
   corner. The declared invariant is *"--edge 3u — screen margin, identical on all four
   sides."* Measured: left 25, right 21, **bottom 10**. The bottom cluster is 14 px inside its
   own margin because `rotateX(-2.4deg)` about `left bottom` pushes its content down. The
   effect is costing you the grid it is drawn on.
3. **Colour is used for emphasis with no stated rule.** `HP 145` is white, `/145` is green;
   ammo `12` is white, `/96` is green; `RAD`'s value `0` is white; compass cardinals `NE`/`E`
   are white but bearings `15 30 60` are green; `LVL` is green but `1` is white. There is a
   pattern here (current value white, capacity green) but it is not applied to `AP 82/82`,
   which renders both halves in green-grey. §5 also constrains this: the acid green is the
   *accent*, and white-on-green as a second emphasis channel is not in the palette.
4. **Four different segmented-bar idioms across two clusters**: HP/AP use tall thin segments
   (measured pitch 6.3 px and 6.9 px respectively — *not even the same pitch*), WG uses short
   wide squares, CND uses small squares with visible unlit ghosts, and V.A.T.S. adds a fifth.
   Four ways to draw "a quantity out of a maximum" on one screen.
5. **The left cluster has a dark backing plate; the right cluster has none.** `.atf-crt::before`
   (line 124) draws an elliptical plate. In shot 05 the ammo cluster survives only because the
   bottom-right happens to be dark ground under a vignette. Over bright sand or sky the white
   `12` and the dim `CND` label will disappear.
6. **The face is period-wrong and OS-dependent.** `--f-cond` resolves to Bahnschrift on the
   capture machine — a 2017 Microsoft DIN derivative, a neo-grotesque. §5 asks for *"condensed
   slab serifs and Futura-style geometric sans."* DIN is neither. Worse, the stack is seven
   deep and ends at generic `sans-serif`: on a machine without Bahnschrift, DIN Alternate,
   Roboto Condensed, Oswald, Arial Narrow, Franklin Gothic or Haettenschweiler, **the HUD
   renders in a browser default font** — which is on the rubric's automatic-failure list. This
   project generates every texture, mesh and sound in code; the HUD should draw its glyphs to
   a canvas atlas rather than gamble on the player's font cache.
7. **The RAD gauge's needle is not clamped to its own arc.** At `0` rads the white needle
   points down-left, roughly 25° *past* the arc's start tick, hanging outside the dial. The
   needle also has no hub — its tail terminates in space. `src/ui/hud/Vitals.js`: map the
   needle angle onto the arc's actual start/end angles and add a pivot cap.
8. **The HP paperdoll has no limb segmentation.** It is a solid green mannequin, so limb
   damage — a core Fallout mechanic that GameState tracks and `player:limbCrippled` fires for
   — has nowhere to display. Contrast with the V.A.T.S. target panel, which *does* segment its
   paperdoll correctly. The two paperdolls in this game are inconsistent with each other and
   the wrong one is on the player's own HUD.

---

## AF-6 — THE SCANLINES: CONFIRMED, MEASURED, AND NOT WHO YOU THINK

Your point 6 is correct, and the measurement pins it precisely.

Sampling a bare-sky column at x = 900 in shot 01 (no HUD element within 700 px):
```
y=100 L=193   y=104 L=194   y=108 L=208   y=112 L=198
y=101 L=193   y=105 L=207   y=109 L=197   y=113 L=198
y=102 L=171   y=106 L=162   y=110 L=164   y=114 L=175
y=103 L=127   y=107 L=129   y=111 L=137   y=115 L=131
```
**Period exactly 4 px. Dark line at y ≡ 3 (mod 4), i.e. phase-anchored to viewport y = 0.**
Dark/bright ratio measured across five sample points spanning L = 19 to L = 193: 0.66, 0.66,
0.62, 0.69, 0.59 — **constant regardless of underlying luminance, therefore multiplicative
black at α ≈ 0.34.**

It is not the HUD. `src/ui/Hud.js:68-70` states *"there is no global scanline layer — scanlines
are scoped to HUD clusters and panels so the 3D viewport is never veiled"*, `style.js:113-117`
repeats it, and `--scan` is **3 px** with an elliptical mask (`style.js:33, 128-135`). It is
not V.A.T.S. (`Phosphor.js:189-208`, 3 px pitch, effective α 0.067, and it appears in shots
without V.A.T.S.). It is not `ScreenFxPass` — that shader has no line term at all. And it
composites **over** the HUD (visible across the green paperdoll in shot 05), so it sits above
z-index 500.

**The only recipe in the repository that matches is `index.html:31-35`:**
```css
#boot::after {
  background: repeating-linear-gradient(
    to bottom,
    rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px,
    rgba(0,0,0,0.32) 3px, rgba(0,0,0,0.32) 4px);
  mix-blend-mode: multiply;
}
```
4 px period, dark from 3 px to 4 px, α 0.32, multiply — an exact match on all four
parameters, at z-index 9000. `main.js:136-138` hides `#boot` with a class that sets
`opacity: 0` and only reaches `display: none` on a 950 ms `setTimeout`, and the harness guard
at `tools/shoot.mjs:196-200` accepts `getComputedStyle(b).opacity === '0'` as sufficient.

I could not run the build to prove the mechanism, and I am not going to pretend otherwise.
But the parameters match to four decimal places and nothing else in the codebase produces a
4 px multiplicative band. **Bisect it in one minute:** open the built page, run
`document.getElementById('boot')?.remove()` in the console, and see whether the sky banding
goes away.

This one line is degrading every pixel of all twelve shots. It also destroys the Pip-Boy's
CRT illusion specifically: on the map screen the text baseline tilts ~8° with the device while
the bands stay dead horizontal at the same 4 px pitch as the sky — proving to the eye that the
"scanlines" belong to the window, not to the tube. `index.html` is a core file per
CONTRACTS §1, so **this requires a core change and no agent may make it unilaterally.**

---

## BLIND COMPARISON CALL

I wrote each "what I see" before writing each "what Fallout does". Per the rubric, an
"ours is better" verdict requires naming three concrete things Fallout does that we also do.
I am not calling ours better on any shot, so for fairness I name what we genuinely match
anyway — a review that only attacks is as useless as one that only praises.

| Shot | Better | Three concrete things Fallout does that ours also does |
|---|---|---|
| 01 | **Fallout** | Corner-anchored phosphor clusters with a dark backing plate; a linear compass tape with major/minor ticks and cardinal letters; a segmented HP bar paired with a large numeric readout. Fallout wins on the compass carrying markers, the discovery banner having weight, and the HUD staying clear of the weapon. |
| 05 | **Fallout** | A right-hand-side pistol viewmodel with two hands on the weapon; a dedicated viewmodel light rig separate from the world sun; procedural wear in the roughness channel. Fallout wins on weapon value (theirs is the sharpest object on screen, ours is the darkest), bevelled silhouette edges, and localised edge-wear instead of uniform sparkle. |
| 06 | **Fallout**, by a mile | Nothing to compare — ours does not enter the state. |
| 07 | **Fallout** | Analogue dial gauges instead of screens (§5, and the two gauges here are genuinely the most period-correct objects in the capture set); a bezel standing proud of the raster with corner screws; buckled canvas straps under the housing. Fallout wins on the arm reading as an arm, the glass reading as convex, and the housing staying olive under a lit screen. |
| 08 | **Fallout** | A tabbed `STAT/INV/DATA/MAP/RADIO` taxonomy with sub-tabs; a circled player-heading arrow; a status strip along the bottom. Fallout wins on the map containing a map. |
| 09 | **Fallout** | Unscoreable — the subject is occluded. |
| 10 | **Fallout** | A genuine full-scene grade shift into green on entry (this is done *well* and I want that recorded); a limb-segmented target paperdoll with a selected-limb bracket; a targeting-frame corner-bracket chrome. Fallout wins on all limbs being annotated at once, on the target remaining lit, and on the mode not costing 7× the frame time. |

---

## TOP 5 FIXES ACROSS THE ROUND
*Ranked by visual impact per unit of work.*

**1. Remove the 4 px full-viewport scanline overlay. — `HUD` (needs a `CORE` change)**
One line. It is currently multiplying every pixel of all twelve shots by 0.66 on a 4 px
cycle, veiling the sky, the terrain, the weapon, the HUD and the Pip-Boy's own CRT — and it
is the reason the Pip-Boy screen never reads as a physical tube, because the bands stay
horizontal while the tube tilts. Evidence and bisect procedure in **AF-6**. The suspect is
`index.html:31-35` (`#boot::after`, z-index 9000), which is a core file — HUD must request
the change per CONTRACTS §1 rather than edit it.
*Impact: every frame in the project. Work: one line.*

**2. Retune the Pip-Boy screen light. — `PIPBOY`**
`PipBoyDevice.js:731` + `:740`. A decay-2 `PointLight` at `intensity = v * 0.30` delivers
~120 units at the 5 cm housing face against a 2.1 key — roughly 57× overpowered. This single
value is why the housing measures hue 104–112° / saturation 0.54 instead of olive drab's
66° / 0.34, why the "cream" bakelite gauge faces measure hue 90°, and why the hand's warm
`#a9805e` skin renders as pistachio `#9AA265`. Fixing it corrects the colour of four shots
and clears **AF-5**. Acceptance test: housing hue 66–80°, saturation ≤ 0.40; hand hue ≈ 24°.
*Impact: the entire colour identity of the hero prop. Work: two numbers.*

**3. Register the missing `sight` anchors and make the ADS fallback loud. — `COMBAT`**
`weapons/Ballistic.js` — add `b.empty('sight', [0, GY, 0.0300]);` (and the equivalent) to
`buildPistol10mm`, `buildCombatShotgun`, `buildHuntingRifle`, `buildAssaultRifle`. Then turn
`Viewmodel.js:361`'s silent `this.adsPos.copy(this.hipPos)` into a `console.warn`. **ADS is
currently a no-op on every gun in the game**, and the only weapon with a working anchor is
the minigun. Also fix `shots.config.mjs:119` `['aim']` → `['ads']` and stop using
`optional()` for a shot's stated subject.
*Impact: restores a core gameplay feature that has been dead for five rounds. Work: five lines.*

**4. Make the Pip-Boy actually lower between shots. — `PIPBOY`**
Two of twelve captures (09, 10) are void because the device is still raised ≥3.5 s after
`pipboy.close()`. Start at `PipBoyModule.js:205-214`, where the review-harness hook
hard-assigns `raise = 1; raiseVel = 0; wristLag = 1; handRaise = 1` and calls `_applyPose(1)`
outside the spring — and note that `shots.config.mjs:128`'s `['']` candidate resolves, via
`shots.config.mjs:29`, to a call on that hook. While you are in there, fix the two wrong ids
that silently emptied shot 09: `'feral_ghoul'` → `'ghoul'`, `'assault_rifle'` → `'assaultRifle'`.
*Impact: recovers two dead review shots, i.e. 17% of the round. Work: a bisect and a few tokens.*

**5. Strip the trademarked names and the mascot. — `ART` (with `PIPBOY`, `COMBAT`, `CORE`)**
`PipBoyDevice.js:192` `'PIP-BOY 3000 MK IV'`; `WeaponDefs.js:43` `'N99 10mm Pistol'` and `:60`
`'Robco N99…'`; `index.html:64` `'ROBCO INDUSTRIES (TM) TERMLINK PROTOCOL'`; and the Vault Boy
pastiche in `screen/Mascot.js`. CONTRACTS §5 is unambiguous and even supplies the substitution
pattern. Two of these are legible in six of the twelve shots. Near-zero work, and it is the
only item on this list that gets worse the longer it sits.
*Impact: contract compliance, and it is visible on screen. Work: five string edits and one
mascot redraw.*

**Runners-up, in order:** close the Pip-Boy hand's finger joints and build the 168 mm wrist
(`PipBoyDevice.js:633, 652`); annotate every limb in V.A.T.S. and recolour it from cyan to
phosphor green (`VATS`); wire `compass.addMarker` to landmarks and hostiles (`HUD`); draw
terrain contours and landmark icons on the map tab (`PIPBOY`); lift the weapon viewmodel out
of the vignette and clamp its metal noise (`COMBAT`); give NPC idles an asymmetric weighted
rest pose (`ENTITIES`).

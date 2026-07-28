# COMBAT — weapons, ballistics, armour

Owns `src/systems/combat/**`. Registers as service **`combat`** at boot order 34.

The viewmodel is on screen 100% of the game, so most of the effort here went
into the object in the bottom-right corner: twelve weapons built from
primitives, a two-bone-IK pair of arms whose hands are parented *into* the
weapon, and a pose stack (sway → bob → recoil → clip) that keeps them all
moving together.

---

## Quick start for reviewers

**Armoury bench** — a COMBAT-only harness on flat ground with a surface wall to
shoot at. Every weapon, mod, armour set and animation is one click away, and it
does not depend on any other agent's module:

```
http://127.0.0.1:5173/src/systems/combat/preview.html
```

Query flags (all optional, all survive a hot reload):

| flag | effect |
|---|---|
| `?w=plasmaRifle` | equip on load |
| `?clean=1` | hide the bench UI (also toggled with `\`) |
| `?light=3.4` | freeze the viewmodel key/fill level |
| `?ads=1` | hold aim-down-sights |
| `?autofire=55` | pull the trigger every 55 ms, so a still frame catches a flash |
| `?mod=sgt_scope&mod=bbl_long` | install mods (repeatable) |
| `?armor=power` | wear an armour set |
| `?turn=-1.15&dist=0.30&hand=right` | turntable close-up at a fixed angle |

**In the real game**, `window.__combatDebug__` is always installed:

```js
__combatDebug__.giveAll()            // every weapon into the quick slots
__combatDebug__.infiniteAmmo(true)   // bottomless magazines and reserves
__combatDebug__.equip('minigun')     // instant equip, no draw animation
__combatDebug__.next()               // cycle to the next weapon
__combatDebug__.mod('bbl_suppressor')
__combatDebug__.powerArmor(true)     // T-49 frame: arms, HUD frame, footsteps
__combatDebug__.ads(true)            // hold a sight picture without a mouse
__combatDebug__.aim(true)            // alias, for tooling that reaches for `aim`
__combatDebug__.light(k, amb)        // pin viewmodel light; light(null) resumes sync
__combatDebug__.jam() / .repair()
__combatDebug__.shoot() / .reload() / .inspect()
__combatDebug__.stats()              // { calls, viewDrawnTris, viewMeshes, … }
__combatDebug__.arms()               // where each hand is, in % of screen
__combatDebug__.pose(dx, dy, dz)     // nudge the hip pose live
__combatDebug__.light(key, fill)
```

The same loadout can be driven from the URL so it survives a reload:
`#combat=noboot,ammo,plasmaRifle,power,ads`

---

## Service surface

```js
ctx.get('combat')
```

### Contract methods

| method | returns |
|---|---|
| `equippedWeapon()` | plain snapshot (see below) or `null` |
| `weaponDefs` `armorDefs` `ammoDefs` `modDefs` `armorSets` | the definition tables |
| `equip(weaponId)` | `boolean` — plays the draw animation |
| `fire(opts?)` | `boolean` — `{ direction, guaranteed, force, chargeMul }` |
| `reload()` | `boolean` |
| `holster(bool)` | — |
| `computeHit(origin, dir, spread)` | `HitResult \| null` |
| `currentSpread()` | radians, half-angle of the current cone |
| `damageResistanceOf(entity)` | `{ ballistic, energy, rad }` — omit `entity` for the player |
| `applyDamageToPlayer(amount, opts)` | final damage after resistance |
| `setFireEnabled(bool)` | VATS gate on free fire |
| `fireAtTarget(entity, limb, opts?)` | queued VATS shot |

### Extras other modules asked for

`isAiming()` · `adsAmount()` · `isBusy()` · `state()` · `quickslots()` ·
`setQuickslot(i, id)` · `ownedWeapons()` · `giveWeapon(id, opts)` ·
`installMod(weaponId, modId)` · `availableMods(weaponId)` ·
`repairWeapon(weaponId, amount)` · `equipArmor(slot, id)` ·
`equipArmorSet(name)` · `wornArmor()` · `armorResistances()` ·
`repairArmor(slot, amount)` · `bodyProfile()` · `resistanceCurve(dmg, dr)` ·
`createWorldModel(defId)` · `spawnPickup(defId, position)` · `surfaceFx(id)`

### `equippedWeapon()` snapshot

```js
{ id, name, class, skill, damage, baseDamage, pellets, apCost, fireRate,
  fireMode, magazine, ammoInMag, ammoType, ammoName, reserve, condition,
  jammed, heat, range, critMult, weight, value, spread, sightType, mods, desc }
```

`damage` is already scaled by skill and condition — HUD can print it directly.

### `HitResult`

Shared, mutable object — **copy anything you keep**.

```js
{ point: Vector3, normal: Vector3, distance, entity|null, limb|null,
  multiplier, surface, object, isEntity, spread }
```

---

## Events

### Emitted

| event | payload |
|---|---|
| `combat:fire` | `{ weapon, origin, direction, ammo, loudness, charged, melee?, thrown? }` |
| `combat:hit` | `{ entity, limb, damage, crit, point, normal, weapon, resisted }` |
| `combat:kill` | `{ entity, weapon, limb }` |
| `combat:recoil` | `{ pitch, yaw, trauma }` — PlayerController already listens |
| `combat:reload` | `{ weapon, phase }` phases: `start` `magOut` `magIn` `boltOpen` `boltClose` `boltRelease` `coverOpen` `coverClose` `ready` `done` |
| `combat:impact` | `{ point, normal, surface, caliber, ricochet, energy, weapon, melee? }` |
| `combat:explosion` | `{ position, radius, damage, source, fire }` |
| `combat:weaponChanged` | `{ weapon, weaponId }` |
| `combat:dryFire` | `{ weapon }` |
| `combat:jam` | `{ weapon }` |
| `combat:fireMode` | `{ weapon, mode }` |
| `combat:brass` | `{ position, caliber, bounce }` — a case hitting the ground |
| `combat:armorChanged` | `{ slot, armorId, resistances, body }` |
| `combat:bodyChanged` | `{ body, footstepWeight, viewArms, meleeBonus, carryBonus }` |
| `ui:notify` | jams, empty pouches, cell ruptures, core depletion |
| `player:*` | via `GameState` (damage, XP, kills) |

`combat:brass`, `combat:dryFire`, `combat:jam`, `combat:fireMode`,
`combat:armorChanged` and `combat:bodyChanged` are **additions** to the channel
list in CONTRACTS.md — all additive, nothing renamed.

### Consumed

`pipboy:opened/closed` · `dialogue:opened/closed` · `vats:enter/exit` ·
`player:died` · `player:footstep` · `engine:quality` · `world:timeOfDay` ·
`combat:bodyChanged`

---

## Weapons

Model space for every weapon: **+X right, +Y up, −Z muzzle**, origin at the
trigger/grip pivot. `view.pos` in the def is therefore literally where the
trigger hand sits relative to the eye.

| id | name | class | dmg | rate | mag | ammo | mode | reload |
|---|---|---|---|---|---|---|---|---|
| `pistol10mm` | Halloran D-40 10mm Pistol | pistol | 24 | 5.4/s | 12 | 10mm | semi | magazine 1.85 s |
| `combatShotgun` | Ranger Combat Shotgun | shotgun | 13 ×8 pellets | 2.1/s | 12 | shell | semi | drum 3.1 s |
| `huntingRifle` | Widowmaker Hunting Rifle | rifle | 62 | 0.9/s | 5 | .308 | bolt | stripper clip 3.4 s |
| `assaultRifle` | Halloran H-14 Assault Rifle | automatic | 20 | 9.2/s | 40 | 5.56 | auto/burst/semi | drum 2.6 s |
| `laserRifle` | Meridian ML-4 Laser Rifle | energy | 34 | 4.0/s | 24 | cell | semi | cell 2.4 s |
| `plasmaRifle` | Glow-Caster Plasma Rifle | energy | 58 | 1.6/s | 16 | plasma | charge ×2.35 | cell 2.9 s |
| `minigun` | Thresher Minigun | heavy | 12 | 15.5/s | 240 | 5.56 | auto, 0.72 s spin-up | belt 4.6 s |
| `baseballBat` | Barbwire Ash Bat | melee | 42 | 1.15/s | — | — | swing | — |
| `combatKnife` | Trench Knife | melee | 22 | 2.6/s | — | — | swing, ×4 sneak | — |
| `sledgehammer` | Yard Sledge | melee | 68 | 0.75/s | — | — | swing, staggers | — |
| `fragGrenade` | Mk-II Frag Grenade | thrown | 145 | — | 1 | frag | cookable, 3 s fuse | — |
| `molotov` | Molotov Cocktail | thrown | 40 | — | 1 | molotov | fragile, 9 s fire | — |

`B` cycles the fire selector on weapons with `altFireModes` (currently the H-14).

### Fire modes

`semi` · `auto` · `burst` (3-round, 75 ms spacing) · `bolt` (deferred cycle
animation between shots) · `charge` (hold to charge; over-charging past 1.45 s
ruptures the cell in your hands) · `melee` · `thrown` (hold to cook).

---

## Ammunition

Tracked as inventory items in `ctx.state` — `countItem('ammo_556')` is the
single source of truth, there is no parallel counter.

| id | name | kind | weight | value | notes |
|---|---|---|---|---|---|
| `ammo_10mm` | 10mm Round | ballistic | 0.012 | 1 | brass case |
| `ammo_shell` | 12ga Shotgun Shell | ballistic | 0.04 | 3 | red hull |
| `ammo_308` | .308 Cartridge | ballistic | 0.024 | 5 | 0.42 penetration |
| `ammo_556` | 5.56mm Round | ballistic | 0.014 | 2 | 22% tracer chance |
| `ammo_cell` | Microfusion Cell | energy | 0.02 | 6 | 190 m/s red bolt |
| `ammo_plasma` | Plasma Cartridge | energy | 0.03 | 9 | 74 m/s arcing green bolt, splash |
| `ammo_fusion` | Fusion Core | energy | 2.0 | 180 | minigun `mag_fusion` mod **and** power-armour fuel |
| `ammo_frag` | Fragmentation Grenade | thrown | 0.5 | 25 | |
| `ammo_molotov` | Molotov Cocktail | thrown | 0.6 | 18 | |

A starting loadout is granted once, guarded by the `combat:seeded` state flag.

---

## Mods

Four slots. **Every mod is visible** — each builder registers `mod_<modId>`
nodes and installing one shows it while hiding its slot siblings, so swapping a
drum for a stick magazine changes the silhouette.

**barrel** — `bbl_std` · `bbl_long` (tighter, longer, slower ADS) ·
`bbl_ported` (muzzle brake, −38% recoil, louder) · `bbl_suppressor` (quiet,
−8% damage, +35% sneak damage, tiny flash) · `bbl_choke` (shotgun, −45% pellet
spread) · `bbl_focus` (energy, +9 damage, runs hot) · `bbl_shredder` (minigun,
eight barrels, +18% rate)

**sight** — `sgt_iron` · `sgt_reflex` (faster ADS, floating chevron) ·
`sgt_scope` (3.6×, **rendered through a real render target** with a duplex
reticle) · `sgt_nightscope` (3.2×, image-intensifier housing)

**magazine** — `mag_std` · `mag_ext` (×1.6) · `mag_drum` (×2.4, heavier, more
sway) · `mag_quick` (−34% reload) · `mag_fusion` (minigun; switches ammo type to
fusion cores)

**grip** — `grp_bakelite` · `grp_wood` · `grp_rubber` · `grp_target` ·
`grp_stock` (recoil pad) · `grp_bipod` (−55% crouched spread) · `grp_leather`

Stat tokens: `+field` additive, `*field` multiplicative, `=field` assignment.

---

## Armour

Slots `head` · `chest` · `arms` · `legs`. Sets: **vault**, **leather**,
**raider**, **combat**, **power**. Wearing four pieces of one family grants the
set bonus. Each piece has `ballistic`, `energy`, `rad`, `weight`, `value` and a
`condition` that degrades where you get hit and scales its protection.

### Damage resistance is a curve, not a subtraction

```
reduction = DR / (DR + 2.2 · incomingDamage)      capped at 0.85
final     = max(0.12 · damage, damage · (1 − reduction))
```

Two consequences that matter for balance: stacking DR approaches the cap
asymptotically and never reaches immunity, and **a big hit punches through
armour that shrugs off a small one**, because incoming damage sits in the
denominator. A .308 gets most of the way through a raider cuirass; a 10mm round
does not. Published as `resistanceCurve(damage, dr)` so VATS can show the
player the same number COMBAT will use.

### Power armour (T-49)

Three or more power pieces flips the body profile, which:

- swaps the viewmodel arms for plated, riveted, hydraulic gauntlets
- adds a helmet HUD frame overlay (owned here, not by HUD — it is a property of
  the armour and appears the instant the frame seals)
- emits `combat:bodyChanged` with `footstepWeight: 3.4` for AUDIO
- adds +80 carry weight and +25 melee damage
- burns one `ammo_fusion` per ~20 minutes of wear

---

## Viewmodel

```
rig      copies ctx.viewCamera every late frame — this is eye space
 └ sway   spring lag + idle breathing + walk bob, all additive
    └ hold hip↔ADS blend + recoil + the active animation clip
       └ weapon model (hands parented into it)
 └ arms   shoulders fixed in rig space, two-bone IK to the hands
 └ viewFx muzzle flash, barrel smoke, heat haze
```

**Sway** feeds camera-rotation deltas into a spring's *velocity*, so the weapon
lags, overshoots slightly and settles. Damped to 30% while aiming.

**Bob** is a 1:2 Lissajous — horizontal at stride frequency, vertical at double
— scaled by the player's actual speed, with a jolt layered on each
`player:footstep`. Damped to 16% while aiming; sprinting lowers the weapon out
of the sight line.

**Recoil** is two-part: an instantaneous offset so the very next frame already
shows muzzle rise, plus velocity into a spring for a slow, readable recovery.
Separately, `climb` accumulates per shot and bleeds off at 0.15/s — an H-14
burst walks the cone from 3.4° to 11° over fourteen rounds. `combat:recoil` is
emitted at 55% of the viewmodel's own kick so the camera reacts too.

**ADS** is not a hand-tuned pose. Every weapon is authored with its sight line
running along −Z, so the solve is `pos = (−Sx, −Sy, eyeZ − Sz)` with zero
rotation, where `S` is the rear-sight anchor. Iron sights and reflex sights
overlay in place; scopes render `ctx.scene` from a narrow-FOV camera into a
512² target and show a duplex reticle over it (disabled at `low` quality, and
it self-disables on any error rather than taking the frame down).

> **This was broken for five review rounds, and the fix has an invariant
> attached.** The solver was correct and I verified it in-engine. What I never
> verified was the *state the reviewer captures in*: `setAiming()` was called
> only on the pointer-locked branch of `_readInput`, so the headless harness —
> which drives ADS through `_forceAds` with no pointer lock — moved the
> viewmodel into the sight pose while the camera FOV never followed. Hip fire
> and ADS came out pixel-identical in the world region, and my claim "the sight
> lands within 1% of centre" was simultaneously true and worthless.
>
> Regression test. This is the only acceptable evidence that ADS works:
>
> ```
> node tools/shoot.mjs --only 05-weapon-viewmodel,06-weapon-ads --size 1600x900
> python tools/pxdiff.py review/round-N/05-weapon-viewmodel.png \
>                        review/round-N/06-weapon-ads.png
> ```
>
> Broken (round 5): `mean |diff| 1.00`, 0.5% of world pixels differ by >8.
> Working (round 14): `mean |diff| 47.41`, 65.5% differ by >8, 28.1% by >32.
> **If that number falls back toward zero, ADS is a no-op again — regardless of
> what any in-engine measurement says.**

`Viewmodel._auditAnchors` runs at weapon-build time and `console.warn`s, naming
the weapon, when a def declares irons or an optic with no matching anchor (and
for missing muzzle and grip anchors). The runtime fallback in `_computeAdsPose`
warns once per weapon as well. This bug class has no visual symptom — a silent
fallback to the hip pose looks exactly like "the player isn't aiming" — so it
has to announce itself.

**Arms** are the reason the reload reads as hand-animated: hands are parented
to a *node of the weapon*, so a clip that rebinds the support hand to the
`magazine`, `bolt` or `chargingHandle` node drags the whole arm with it without
extra authoring. The IK stretches up to 1.85× when a support hand is further
from the far shoulder than a real arm reaches — the stretched half is below the
frame. The right hand's index finger sits on the trigger, not around the grip.

**Clips** (`Animations.js`) are keyframe tracks with smootherstep easing per
segment, retimed by the weapon's own `reloadTime`, so a `mag_quick` mod speeds
up the whole performance rather than gating it. Reload staging is chosen by
`reloadKind`: `magazine` · `drum` · `bolt` (lift, draw, stripper clip, close,
turn down) · `cell` · `belt`. Plus `equip`, `holster`, `inspect` (fires after
13 s of standing still), `bash`, `jam`, `cycle`, `swing`, `throw`.

---

## Effects

- **Muzzle flash** — randomised star + jet cone + three petals, re-rolled every
  ~15 ms for three discrete frames, with a random roll. Never a white sphere.
- **Brass** — 22 pooled cases with gravity, bounce off the heightfield and a
  shrink-out; `combat:brass` fires on each bounce for AUDIO.
- **Tracers** — 18 pooled stretched bodies; 22% of 5.56 rounds.
- **Energy bolts** — 14 pooled projectiles with real travel time; plasma arcs.
- **Impacts** — a 320-particle CPU pool with per-surface recipes: sparks and a
  ricochet flag off metal, dust and a chip off concrete, splinters off wood,
  wet spray off flesh. Surfaces resolve from `userData.surface`, then material
  identity, then `world.surfaceAt`.
- **Smoke** — pooled billboards in rig space, spawned per shot and lingering
  after sustained fire.
- **Heat shimmer** — a scrolling-noise shader quad in front of energy barrels
  once `heat > 0.12`.

---

## Performance

Measured on the bench with `__combatDebug__.stats()` (visible triangles in
`viewScene`, **including both arms and hands**):

| weapon | tris | weapon | tris |
|---|---|---|---|
| pistol10mm | 11.5k | minigun | 15.3k |
| huntingRifle | 13.5k | laserRifle | 16.0k |
| assaultRifle | 13.8k | plasmaRifle | 16.7k |
| combatShotgun | 14.1k | knife / grenade | 5.9k / 5.4k |

The two energy rifles sit ~10% over the 15k target; their coil stacks and vent
rings are the remaining fat if it needs to come down further.

**Lights: two, and no ambient.** One `PointLight` in `viewScene` for the muzzle
flash, one shared `PointLight` in the world that energy bolts, world-side
muzzles and explosions take turns claiming. Neither casts shadows. The
viewmodel key is a single `DirectionalLight`.

There was also a `HemisphereLight` in here — the project's *second* ambient,
against CONTRACTS §3, which gives all ambient and IBL to RENDER. It is gone.
The fill is the environment probe now, which is what an ambient term physically
is.

**No per-frame allocation** in `update`/`lateUpdate` — springs write into a
module-level scratch pair, every pool is sized at construction, and all
vectors are instance fields.

**Materials** are eight 192² procedural sheets (albedo + roughness + normal)
tinted into ~30 materials, ~6 MB VRAM, ~1.5 s of boot.

### Lighting is driven, not authored

`Viewmodel._syncLighting` pulls from the render service every frame:

| source | drives |
|---|---|
| `render.keyIntensity` | `key.intensity`, × 1.22 — a viewmodel is read for craft, so it sits slightly above the world key. A multiplier, not a floor, so night stays night. |
| `render.sunColor` | `key.color` |
| `render.ambientIntensity` | `MaterialLibrary.setEnvIntensity` — the viewmodel's ambient term |
| `render.environment` | mirrored onto our materials via `setEnvironment` |

The probe is copied **per material** rather than assigned to
`viewScene.environment`, because that scene is shared with PIPBOY and belongs to
nobody in particular. COMBAT tracks time of day without touching contested state.

When RENDER is absent — the armoury bench, or a degraded boot — the module bakes
its own 256×128 sky PMREM once and holds fixed levels. Both paths are live.

Measured after wiring, weapon region vs ground:

| | weapon rgb | ground rgb |
|---|---|---|
| night, before | 37 / 42 / 60 | 7 / 10 / 23 |
| night, now | 9 / 14 / 28 | 6 / 9 / 25 |
| rad storm, now | 26 / 43 / 18 | 21 / 39 / 13 |

The weapon carries the same blue cast at night and the same green cast in a rad
storm as the terrain, instead of reading as a lit cut-out pasted over a dark
frame.

> **Note on metalness.** Gunmetal is at physical values — blued 0.94, steel 0.90,
> brass and copper 0.95, chrome 1.0. It was clamped to 0.34–0.52 for several
> rounds because a metal surface has no diffuse term and, with no reflection
> probe, honest metalness rendered every weapon as a black cut-out. RENDER now
> claims `scene.environment` unconditionally and rebakes a sky PMREM as the sun
> moves, so the clamp is gone. **If the guns ever go black again, check that
> `ctx.get('render').environment` is non-null before touching these numbers.**
>
> Raising metalness surfaced a second problem worth recording. At 0.94 the probe
> lookup *is* the whole shading result, so the normal map threw enough variance
> to alias into hard specular sparkle: the scope body measured 4.13% of pixels
> clipped against a median of 49, which reads as crumpled foil rather than
> steel. The fix was roughness and normal strength, not metalness — every sheet
> `normalStrength` × 0.62, roughness floor 0.08 → 0.26, `normalScale` 0.55 →
> 0.26. Result 0.00% clipped, p99 241 → 66. `tools/pxsample.py` is the check.

---

## What this needs from other modules

### ENTITIES

Hit resolution depends on the published shape. Specifically:

- `entity.hitboxes: Array<{ limb, mesh, multiplier }>` with `mesh` in the scene
  graph and `limb` one of `GameState.LIMBS`. Ballistics raycasts these meshes
  directly and takes whichever is nearer, world geometry or a limb.
- `entity.isAlive` must flip **synchronously** inside `applyDamage` — that is
  how `combat:kill` and the XP award are detected.
- Optional but wanted: `entity.resistances = { ballistic, energy, rad }`.
  Without it, `damageResistanceOf` falls back to a health-scaled guess and VATS
  will quote slightly different numbers than the shot delivers.
- Optional: `entity.isAlert === false` triggers the sneak-attack multiplier.

### ART

Already consumed defensively: `art.palette` tints our palette, and
`art.material(id)` is cloned for `rubber`, `leather`, `canvas` and `glass` if
offered. Weapon hero surfaces stay ours (texel density). If ART publishes
`decal()`, our fallback bullet-hole decals switch themselves off.

### AUDIO

Every weapon def carries an `audio` block with the ids we call: `gun_pistol_fire`,
`gun_shotgun_fire`, `gun_rifle_fire`, `gun_rifle_auto`, `gun_laser_fire`,
`gun_plasma_fire`, `gun_plasma_charge`, `gun_minigun_fire`, `gun_minigun_spinup`,
`gun_minigun_spindown`, `gun_dry`, `gun_dry_energy`, `gun_jam`, `gun_equip`,
`gun_equip_heavy`, `gun_pistol_reload`, `gun_drum_reload`, `gun_bolt_reload`,
`gun_bolt_cycle`, `gun_cell_reload`, `gun_belt_reload`, `melee_swing_light`,
`melee_swing_heavy`, `melee_whoosh`, `melee_hit_blunt`, `melee_hit_blade`,
`melee_hit_crush`, `melee_equip`, `melee_equip_heavy`, `grenade_throw`,
`grenade_pin`, `molotov_throw`, `explosion_frag`, `explosion_fire`.
Unknown ids are swallowed, so nothing breaks while the bank is being built.
`combat:impact` carries `surface` and `ricochet`; `combat:bodyChanged` carries
`footstepWeight` for the power-armour footstep bank.

### VATS

`setFireEnabled(false)` on entry and `fireAtTarget(entity, limb)` per queued
shot are implemented. `fireAtTarget` produces a guaranteed-direction, zero-spread
shot with the full VFX chain, and routes through the same `_resolveHit` as free
fire so the damage numbers agree. Pass `{ miss: true }` for a queued shot VATS
has already rolled as a miss.

### Core (no change required, but noted)

Nothing needed. Two things were worked around rather than requested:

1. `Input` has no digit bindings, so quick-slot selection reads
   `ctx.input.keys.has('Digit1'…)` directly with its own edge detection. A
   `slot1`–`slot9` binding block in `DEFAULT_BINDINGS` would be tidier.
2. `PlayerController` drives `ctx.viewCamera.fov` between 52 and 40 every frame.
   The 52° hip value is narrow for a viewmodel, which is why every weapon is
   held 0.4–0.6 m from the eye. If that were raised to ~65 the whole arsenal
   would want re-posing (one number per weapon in `WeaponDefs.view.pos`).

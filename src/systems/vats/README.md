# V.A.T.S. — Vault-Cor Assisted Targeting System

Owner: **VATS**. Owns `src/systems/vats/**` and `ctx.time.scale`. Registers the
service `vats`.

Press **Q**. Time drops to six percent — it does not stop. The world grade
shifts to the near-monochrome amber-green plate, the camera comes off the rails
and starts to drift, and a bracketed overlay puts an honest percentage on every
limb of every hostile you can see. You spend Action Points to queue shots, then
commit, and a camera rig that has been told where to stand plays it back.

---

## Files

| File | What it is |
|---|---|
| `VatsModule.js` | Module entry, state machine, input, time dilation, service, debug hooks |
| `Targeting.js` | Target acquisition, limb resolution/synthesis, occlusion sampling, screen projection |
| `HitChance.js` | The hit probability model and all its constants |
| `ShotQueue.js` | Queue, AP economy, cumulative kill probability |
| `CinematicCamera.js` | The execution and kill-cam camera rig |
| `VatsOverlay.js` | The canvas overlay |
| `Phosphor.js` | CRT drawing primitives (brackets, seg bars, fringe text, silhouette paths) |
| `DummyTarget.js` | Simulation hostile, used **only** when ENTITIES is offline |

---

## The hit-chance formula

Implemented in `HitChance.js#computeHitChance`. **The displayed number is the
number that is rolled** — `Math.random() < shot.chance`, no fudge anywhere.

The model is a two-dimensional Gaussian aim error fired at a circular target:

```
r      = atan(limbRadius / distance)              angular radius of the limb
sigma  = spread · VATS_ASSIST · mult              angular sigma of the aim error
P      = 1 − exp(−r² / 2·sigma²)                  Rayleigh CDF
P     *= visibility^0.75                          partial cover
chance = clamp(P, 0.05, 0.95)
```

`VATS_ASSIST = 0.20` — the targeting computer holds the weapon five times
tighter than free aim. This is the one calibration constant and it is declared,
not hidden. It is set so a mid-skill character with a 3.4° assault rifle reads
roughly **torso 95 / legs 55 / head 45 / arms 33 at 11m**, and **torso 45 /
head 12 at 30m**, which is where Fallout's own numbers sit.

`mult` is the product of eight penalty factors. Everything that makes you worse
at shooting makes `sigma` larger; nothing acts anywhere else.

| Factor | Formula | Range |
|---|---|---|
| `fSkill` | `1.55 − 0.9·(skill/100)` | 1.55 (skill 0) → 0.65 (skill 100) |
| `fPerception` | `1.18 − 0.036·PE` | 1.14 (PE 1) → 0.82 (PE 10) |
| `fRange` | `d≤R: 0.82 + 0.18·smoothstep(0.15,1,d/R)`<br>`d>R: 1 + 1.9·(d/R − 1)^1.35` | 0.82 point-blank, rises steeply past effective range |
| `fMove` | `1 + clamp(targetSpeed,0,7)·0.085` | 1.00 → 1.60 |
| `fCondition` | `1 + (1 − weaponCondition)·0.55` | 1.00 → 1.55 |
| `fArms` | `1 + (1 − min(leftArm,rightArm))·0.85` | 1.00 → 1.85 |
| `fStance` | crouch+still 0.80, crouch+moving 0.90, standing 1.00, moving 1.12 | |
| `fLight` | `1 + (1 − light)·0.22` | 1.00 → 1.22 |

`light` comes from `ctx.state.world.time` (1.0 in daylight, 0.65 at dawn/dusk,
0.34 at night) until someone publishes a real light probe — see *What I need*.

**Limb radius** is the effective silhouette radius, not a bounding sphere: half
the geometric mean of the two largest extents of the limb's world AABB. An arm
therefore reads as `length × thickness`, not as its diagonal.

Limb positions come from `entity.hitboxes[].mesh` when they resolve to somewhere
plausibly *on the body* — an LOD-swapped rig, a detached proxy or a stale world
matrix puts a "limb" near the world origin, so anything further than
`height·1.4 + 0.6` from the body centre falls through to a synthesised skeleton
at human proportions instead of painting a marker in the wrong postcode. That
also means V.A.T.S. gives six selectable limbs on a rig that publishes none.

**Visibility** is the fraction of raycast sample points on the limb with clear
line of sight — a five-point rosette on the focused target, two points on the
others, cached per `(entity, limb)` for 100ms and refreshed from a round-robin
queue with a hard budget of 42 rays per frame. Rays that hit the target's own
body are filtered out. A fully occluded limb has `chance = 0` and is not
selectable.

**Buckshot.** For `pellets > 1` the chance becomes
`1 − (1−p)·(1−p_pellet)^(pellets−1)` with `sigma_pellet = 1.45·sigma`, i.e. the
probability that *at least one* pellet lands on the limb.

`vats.hitChance(entity, limb)` returns exactly this number, and works whether or
not V.A.T.S. is open (outside V.A.T.S. it runs a synchronous three-ray probe).
`window.__vatsDebug__.breakdown(limb)` returns the full factor breakdown for the
focused target.

### Crit

```
pCrit = clamp(derived().critChance · 2.2 + (limb==='head' ? 0.06 : 0) + luck·0.004, 0.02, 0.85)
damage = baseDamage · limbMultiplier · (crit ? derived().critMultiplier : 1)
```

A luck-driven **crit meter** fills by `0.16 + luck·0.012` per hit (`0.34 + …` on
a crit). At full charge it banks; **X** arms it and the next queued shot is a
guaranteed critical, marked `✦` on its chip.

---

## AP costs

```
cost = round( clamp(1 − (AGI − 5)·0.025, 0.6, 1.4) · weaponDef.apCost )   min 1
```

`apCost` comes from `combat.weaponDefs`; with COMBAT offline the module falls
back to a declared simulation pistol (`apCost 17`, `spread 2.6°`, `range 55`).

AP is **spent at queue time and refunded in full on cancel**, which is what makes
the bar a resource rather than a cooldown. AP regeneration is pinned while
V.A.T.S. is open (the module holds a ceiling, since `PlayerController` regens
every frame). The AP bar draws the committed points as an amber ghost band
beyond the bright remaining pool, with a caret showing where the next shot lands
and `INSUFFICIENT AP` when it does not fit.

Running out of AP with shots on the board auto-commits after a 0.7s beat.

**Cumulative kill probability** (`ShotQueue#killProbability`) enumerates all 2ⁿ
hit/miss branches for the shots aimed at one target, folds each shot's own crit
probability into its expected damage, and sums the branches whose cumulative
damage meets the target's remaining health. Above 14 shots it falls back to a
normal approximation. Damage resistance comes from
`combat.damageResistanceOf(entity)` as `1/(1 + armour/45)`.

---

## Time dilation

`ctx.time.scale` is owned here and nowhere else. Every change is a ramp on an
ease-in-out-sine; nothing snaps.

| Moment | Scale | Ramp |
|---|---|---|
| Enter | 1 → **0.06** | 180ms |
| Targeting | 0.06 | — |
| Execution | **0.18** | 140ms |
| Impact crush (per hit) | **0.05** | 30ms in, 90ms hold, 140ms out |
| Kill cam | **0.14** | 250ms |
| Exit | → 1 | 250ms |

The world is never paused. Enemies animate, dust drifts, brass falls — at 6%.
The overlay prints `T×0.06` in the top-left so the dilation is legible in a
still frame.

---

## The camera rig

**Targeting.** The camera stays anchored to the player's eye but never stops
moving: a slow lissajous drift (±0.30m lateral, ±0.13m vertical, a 0.16m pull
back), the orientation slerped 34% of the way toward looking straight at the
focused limb, a ~0.35° roll wobble, and the FOV pulled from 68 to 62. Mouse look
is halved and routed into the player's own yaw/pitch so leaving V.A.T.S. lands
exactly where the camera already is.

**Execution.** `CinematicCamera` takes `ctx.camera` outright and the viewmodel
is hidden (`ctx.viewScene.visible = false`) so no floating arms appear in a
third-person frame.

Four setups, all solved from the shooter→target axis:

| Setup | Solve | FOV |
|---|---|---|
| `overShoulder` | 1.45m behind and 0.66m off the shooter's shoulder, 0.38m up, dollying wider | 52 → 47 |
| `heroLow` | 2.75m off the axis at 62% of the span, 0.62m *below* the lower of the two, dollying forward | 41 → 38 |
| `profile` | 3.6m off the axis at the midpoint, 0.95m up, sliding along the axis | 50 → 46 |
| `impactTight` | 1.0m off-axis at the limb, 0.62m in front, pushing in to 0.74m | 36 → 32 |
| `killcamPush` | 2.05m out and 1.55m in front of the body, pushing in to 0.86m while orbiting | 40 → 30 |

Rules the rig enforces:

- **Cuts land on the shot, never between them.** A new setup is snapped into
  place on the exact frame the trigger is pulled; the dwell and the recovery
  that follow are one continuous eased move.
- Consecutive cuts alternate sides of the axis, so it reads as two cameras
  covering the action rather than one camera hopping.
- Every move is an ease-in-out-sine dolly from A to B over the whole beat, plus
  two out-of-phase sine terms of ~12mm for handheld life. Nothing whips.
- Every solved position is swept back along the ray from its pivot against
  `ctx.collision.raycast` and floored 0.28m above `heightAt`, so the lens never
  ends up inside a wall or under the terrain.
- The kill cam tracks the ragdoll's root, so a tumbling body stays framed.
- Coming home is a 450ms ease-in-out-cubic slerp onto the player's own eye and
  FOV. Never a cut.

Both solvers use `Matrix4.lookAt`, never `Object3D.lookAt` — the Object3D helper
points an object's **+Z** at its target and a camera looks down **−Z**, so using
it aims the rig 180 degrees away from the action. Measured on a real kill: the
camera holds `dot(forward, toTarget) ≥ 0.91` for the whole execution, cuts from
1.17m to 2.97m on the killing shot, then dollies 2.97m → 1.58m with FOV 40 → 30
before blending home to the eye at FOV 68.

**Beat timing (unscaled):** fire → 0.68s dwell → [1.2s kill cam, +0.55s if the
shot dismembered] → 0.30s recovery → next shot. After the last shot, 0.40s then
the exit ramp.

---

## The overlay

One full-screen `<canvas>` at `z-index 620`, above the HUD. Everything is drawn:
bracket chrome, monospace readouts (`Consolas`/`DIN`-class stacks — no browser
default face anywhere), chromatic fringe on every glyph, a cached scanline
pattern over the whole plate, and a CRT corner vignette. Phosphor colour is the
cold blue-white the HUD switches to in `.atf-hud.is-vats`
(`rgb(158, 232, 255)`), deliberately *against* the amber-green world grade so the
numbers never sink into it. Amber is warnings and crits, ruby is
crippled/severed.

What is on screen:

- Screen-corner frame brackets, the `V . A . T . S .` header and the
  `T×0.06` dilation readout.
- **Focused target**: a body frame with the name and range, plus all six limbs
  as bracketed boxes with `NN%` and a limb tag. The selected limb gets a heavy
  double bracket, a glow, edge ticks and a subtle scale pulse. Crippled limbs go
  amber and read `CRIPPLED`; severed limbs are hatched, read `SEVERED`, and
  cannot be selected. Partially covered limbs print `COVER NN%`.
- **Other targets**: the same six limb markers at low alpha plus a body frame,
  the name and the best limb, so the frame does not turn to soup.
- **Target dossier** (left): name, segmented HP bar, and a phosphor silhouette
  with every limb filled by condition — selected limb bracketed and lit,
  crippled limbs pulsing ruby, severed limbs hatched — under a large readout of
  the selected limb's chance and condition.
- **Bottom**: the shot chips (index, target, limb, %, AP, `✦` for a banked
  crit), the segmented AP bar with the committed band and the next-shot caret,
  `KILL PROBABILITY`, and the crit meter.
- **Execution**: a plate near the impact showing the chance that was rolled and
  then `HIT` / `MISS` / `CRITICAL` with the damage, on a leader line to the limb.
  A kill draws the `TARGET ELIMINATED` banner (or `LEFT ARM SEVERED`) with a
  letter-spacing settle.
- **Rejections**: a bracketed amber plate — `NO TARGET ACQUIRED`,
  `NO ACTION POINTS REMAINING` — shown even when V.A.T.S. did not open.

Redraw policy: the canvas repaints only when a frame signature changes (any
projected marker moved, any value changed) and never above 40Hz. At most 8
targets × 6 limbs are ever projected. The canvas is `display: none` while idle,
not merely transparent — a permanently composited full-screen layer costs real
frames on weak hardware.

**Cost: zero added draw calls.** Measured on the dev build, `renderer.info.
render.calls` is 337 both idle and with V.A.T.S. engaged — the overlay is a DOM
canvas and the only WebGL object the module can add is the simulation target,
which exists only when ENTITIES is offline.

---

## Controls

| Key | Action |
|---|---|
| `Q` | Enter / cancel (refunds) |
| `Esc` | Cancel (refunds) |
| mouse move | Turn; the target nearest the reticle takes focus |
| `Tab` / `Shift+Tab` | Cycle target explicitly (pins for 1.5s) |
| wheel, `A` / `D` | Cycle limb |
| `Space`, `E`, RMB | Queue a shot at the selected limb |
| `Enter`, LMB | Execute the queue |
| `Backspace` | Remove the last shot and refund it |
| `X` | Arm the banked critical for the next queued shot |

---

## Service

```js
ctx.get('vats') = {
  isActive(): boolean,
  // opts.allowSim  (default true)  fall back to a simulation target when nothing real is in view
  // opts.respectUi (default false) refuse while the Pip-Boy or a conversation is open
  enter(opts?): boolean,
  exit(): boolean,
  cancel(): boolean,              // refunds every queued shot
  queueShot(entity?, limb?): boolean,
  unqueueLast(): boolean,
  execute(): boolean,
  hitChance(entity, limb): number, // 0..1, the number actually rolled
  queue(): Shot[],
  apRemaining(): number,
  targets(): Entity[],
  focusedTarget(): Entity | null,
  focusedLimb(): string,
  setEnabled(bool): void,
}
```

## Events

Emitted:

| Channel | Payload |
|---|---|
| `vats:enter` | — |
| `vats:exit` | — |
| `vats:queued` | `{ entity, limb, chance }` |
| `vats:shotResolved` | `{ hit, entity, limb, damage, crit }` |
| `vats:killcam` | `{ entity }` |
| `player:freeze` | `{ frozen }` — movement is frozen, look is not |
| `ui:notify` | `{ text, kind }` on a rejected entry |

Consumed: `pipboy:opened` (closed again while V.A.T.S. is up — the Pip-Boy and
V.A.T.S. both want `Tab`), `player:died` (cancels).

Services consumed, all optional-chained: `entities.hostilesNear / applyDamage /
ragdoll`, `combat.equippedWeapon / weaponDefs / damageResistanceOf /
fireAtTarget / setFireEnabled`, `render.setVatsGrade / flash / shake`,
`audio.play / stop`, `player.eyePosition / isCrouching / speed`,
`pipboy.close / isOpen`, `dialogue.isOpen`.

## Debug hooks

```js
__vatsDebug__()              // force-enter, spawning a simulation target if needed
__vatsDebug__('killcam')     // ditto, then play a kill cam
__vatsDebug__.demo(dist?)    // spawn if needed + enter
__vatsDebug__.spawn(dist?)   // simulation hostile only
__vatsDebug__.enter/exit/cancel/execute()
__vatsDebug__.queue(n, limb?)
__vatsDebug__.killcam(limb?) // guaranteed lethal shot -> full kill cam
__vatsDebug__.chance(entity?, limb?)
__vatsDebug__.breakdown(limb?)   // every factor in the hit-chance chain
__vatsDebug__.state()
```

## Degraded behaviour

With **ENTITIES offline** the module spawns one `DummyTarget` — a scavenger in a
road-worn jacket with a riveted pauldron, publishing the exact `Entity` shape
from CONTRACTS §3 — and labels it `SIMULATION TARGET — ENTITY BUS OFFLINE` on
screen. Every code path is then the same one real entities take.

The simulation body is reaped 2.5s after it falls, and always on exit, so a
mannequin never lingers in the world.

With **COMBAT offline** the declared simulation pistol supplies the weapon
stats, and V.A.T.S. resolves damage itself through `entities.applyDamage`.
With COMBAT online it owns the shot: `fireAtTarget(entity, limb, { miss })`
supplies the muzzle flash, tracer, decal, ammo and recoil, and its reported
damage is authoritative. COMBAT applies real spread to a rolled miss, so a
"missed" bullet can still clip the body — when that happens the readout is
upgraded to HIT rather than reporting a miss that did damage.

With **RENDER offline** the module applies its own amber-green world grade via a
`backdrop-filter` plate at `z-index 610` instead of `setVatsGrade`.

With **AUDIO offline** every `play`/`stop` is a guarded no-op.

## What I still need

See the module report; in short: `combat.fireAtTarget(entity, limb, opts)` and
`combat.setFireEnabled(bool)` (both already optional-chained here), per-limb
condition on `Entity`, dedicated `vats.*` sounds in the AUDIO library, and for
PIPBOY to ignore `Tab` while `vats.isActive()`.

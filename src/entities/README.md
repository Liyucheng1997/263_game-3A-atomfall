# ENTITIES — inhabitants of the wasteland

Everything that lives, moves, thinks and dies. Provides the `entities` service.

No model files, no animation clips, no textures on disk. Every character is a
`THREE.SkinnedMesh` generated from a parameterised skeleton at boot, animated
procedurally, and converted into a verlet ragdoll when it dies.

```
src/entities/
  EntityManager.js       module entry, service, spawn/damage/death, debug hook
  Entity.js              one actor — health, limbs, hitboxes, AI blackboard
  Archetypes.js          the def table (stats, wardrobe, AI profile, combat)
  rigs/
    GeoBuilder.js        skinned geometry accumulator (lathes, boxes, spheres)
    Skeletons.js         parameterised joint layouts + bind bases
    Bodies.js            flesh + wardrobe layers per archetype
    Materials.js         3 shared materials, procedural CanvasTextures
    RigFactory.js        geometry cache, instancing, hitbox construction
  anim/
    Animator.js          layered procedural pose + foot/look/aim IK
    IK.js                basis quaternions, two-bone IK
  ragdoll/
    Ragdoll.js           verlet particles, constraints, hinges, sleep
    Gore.js              particle burst, decals, detached limb chunks
  ai/
    Perception.js        vision cone, LOS, hearing, detection meter
    Brain.js             hierarchical state machine per archetype
    Locomotion.js        steering, turn rate, terrain follow, capsule resolve
    NavGrid.js           context steering + lazy A* over the heightfield
  spawn/
    SpawnDirector.js     world placement + distance activation
```

---

## Archetypes

| id | name | faction | hostile | HP | XP | behaviour | silhouette cue |
|---|---|---|---|---|---|---|---|
| `raider` | Raider | raiders | yes | 68 | 25 | ranged, cover, patrol | 3 variants: mohawk + scrap plate · gas mask + hood · welding goggles + spiked pauldron |
| `raider_brawler` | Raider Brawler | raiders | yes | 92 | 30 | melee charge | 2 variants: spiked pauldron · pot helmet + backpack |
| `ghoul` | Feral Ghoul | ghouls | yes | 54 | 22 | **dormant → burst sprint**, melee | hunched, ragged strips, raw lesions, long arms |
| `settler` | Settler | settlers | no | 52 | 0 | civilian, patrol, flees | workwear, apron, tool belt |
| `trader` | Wasteland Trader | settlers | no | 66 | 0 | civilian, road route | wide-brim hat, trade pack, bandolier |
| `brute` | Brute Mutant | mutants | yes | 290 | 95 | slow melee, heavy hitter | 2.5m, bolted plate harness, tiny head, huge shoulders |
| `radroach` | Radroach | creatures | yes | 15 | 6 | pack swarm | low, six-legged, tripod gait |
| `mongrel` | Mongrel Dog | creatures | yes | 46 | 18 | pack, circles and lunges | quadruped, spiked collar |
| `eyebot` | RC-7 Observer | robots | yes | 64 | 28 | hovering, ranged bursts | chrome sphere, dial gauges, 3 manipulator arms, thruster glow |
| `turret` | Sentry Turret | robots | yes | 110 | 34 | static, traverses and fires | riveted drum base, twin barrels, red optic |
| `butler` | Domestic Unit | robots | **no** | 88 | 0 | civilian, non-combatant | eyebot rig at 1.5×, hovering at 1.4m, livery band, brass buttons, bow tie, chrome tray with a cloche |

Variants are wardrobe sets baked into their own cached geometry. Plus the named
**looks** below, that is 30 geometries, ~35k triangles for the whole cast. A
humanoid is ~1.5–2.5k triangles.

### Named looks — scripted speakers

A `look` is a one-off wardrobe keyed by name in `def.looks`, alongside the
numbered `variants` the spawn director rolls between. The spawn director never
picks one, so a wandering settler can never turn up dressed as the mayor.
Pass it as `variant` (`spawn`) or `look` (`spawnNpc`); it is cached under
`defId#lookName` exactly like a numbered variant and pre-baked at boot.

A look may also carry `rigParams` (skeleton proportions) and `posture` (the
constant lean the animator applies), which is how Corwin Ashe stands upright on
the same rig that makes a feral ghoul stalk.

| look | archetype | who | silhouette |
|---|---|---|---|
| `voight` | `settler` | Doctor Ilsa Voight | short, lab coat to the knee, cross-body satchel, head mirror on the forehead |
| `kessick` | `settler` | Ordell Kessick | heavy, olive town coat, homburg, no pack |
| `lark` | `settler` | Brother Simeon Lark | tallest and thinnest in the cast, bone cassock to the ankle, twin rust stoles, brass-capped staff |
| `dray` | `trader` | Hosper Dray | wide-brim hat, duster, trade pack, bandolier |
| `mullen` | `raider` | Chart Mullen | five-spiked left pauldron, welding goggles on the brow, no chest plate |
| `ashe` | `ghoul` | Corwin Ashe | upright (`posture` override), headphones, chest harness of vacuum tubes |
| `ambrose` | `ghoul` | Ambrose Mullen | 1.9m, gaunt, long-armed, still hunched, rags |
| `pennywhistle` | `butler` | Mr. Pennywhistle | hovering enamel sphere, blue optic, maroon livery, tray and cloche |

---

## Hitboxes

Six per entity, on every archetype, with the exact names from CONTRACTS so
V.A.T.S. never needs a special case:

| limb | damage multiplier | bone (humanoid) |
|---|---|---|
| `head` | **3.0** | `head` |
| `torso` | 1.0 | `spine2` |
| `leftArm` | 0.65 | `upperArmL` |
| `rightArm` | 0.65 | `upperArmR` |
| `leftLeg` | 0.7 | `thighL` |
| `rightLeg` | 0.7 | `thighR` |

Hitbox meshes are children of `ctx.collision.raycastGroup` with their world
transform synced from the bone every `lateUpdate`. `mesh.visible` stays `true`
(CollisionWorld skips invisible hits) while the shared material has
`visible = false`, so they cost **zero draw calls**. `userData` carries
`{ isHitbox: true, limb, multiplier }`.

Per-limb health is a fraction of max health (head/legs 0.34, arms 0.30). At zero
the limb is crippled; a heavy hit (crit, ≥20% max HP, or the killing blow)
severs it — arms come off at the elbow, legs below the knee, and a head or leg
loss is fatal.

---

## AI

**States** — `dormant → rise` · `idle` · `patrol` · `investigate` · `search` ·
`combat` · `flee` · `dead`.

**Combat sub-behaviours** by profile:
- `ranged` — hold preferred range, strafe on a timer, break line of sight and
  take cover while reloading or below 42% health, burst-fire with reloads.
- `melee` — charge, wind-up, strike, give ground briefly, re-engage.
- `pack` — assigned slots around the target so dogs and roaches surround
  instead of queueing, plus separation steering.
- `civilian` — wander a route, flee from gunfire and damage.
- `turret` — traverse yaw/pitch at a limited rate, fire when aligned.

**Perception** — vision cone with distance falloff, line of sight via
`ctx.collision.hasLineOfSight` (filtered so other characters' hitboxes never
block), close-range sense, and hearing driven by `player:footstep`,
`player:jump`, `player:land`, `combat:fire` and `combat:explosion`.

**Detection meter** ramps at a rate set by distance, stance (crouch ×0.42,
sprint ×2.1, standing still ×0.6) and proximity, and drains when sight is lost:

| meter | state |
|---|---|
| `< 0.28` | `hidden` |
| `0.28 – 0.85` | `caution` |
| `≥ 0.85` | `danger` |

Ghouls start prone and dormant with detection suppressed until the player is
within 11m or makes real noise, then play a 0.85s rise and sprint.

**Navigation** — context steering over 16 candidate headings scored by goal
progress minus slope (max grade 0.62) minus collision-box penetration, with a
coarse lazy A* fallback when an actor is genuinely stuck. Heightfield samples
are memoised per 2.2m cell.

---

## Animation

Rebuilt from bind every frame: posture → locomotion → additive → IK.

- Gait phase advances by **distance travelled**, not by a timer, so stride
  always matches ground speed.
- **Foot IK** plants each foot on `world.heightAt`, locks it in world space
  during stance, aligns the sole to the terrain normal, and lowers the pelvis
  when a leg cannot reach. This plus distance-driven phase is what removes
  skating.
- Head/eye look-at toward the player, clamped to ±72° yaw.
- Two-bone arm IK points the weapon at the aim point, with the support hand
  brought across to the fore-grip.
- Additive layers: idle breathing and weight shift, directional flinch,
  stagger, fire recoil, reload, melee swing, crouch, limp on a crippled leg.
- LOD: full IK under 40m, no IK 40–78m, pose at ~11Hz beyond that, hidden
  beyond 165m.

## Ragdoll

One verlet particle per joint (plus a tip particle per leaf bone), distance
constraints from bind bone lengths, a stiff brace lattice across the torso, and
hinge-plane limits so knees and elbows only fold the correct way. Collides with
the terrain heightfield and `ctx.collision` boxes with friction and a little
restitution. 8 iterations, fixed 1/60 substeps (max 3/frame), per-substep
displacement clamped to 19cm — it cannot explode. Sleeps after ~0.55s of
stillness and stays as a persistent corpse (12 max, oldest recycled).

The killing blow's impulse is injected into the particles of the hit limb, so a
shotgun to the chest throws the body and a leg shot drops it in place.

Gore is capped hard: one `Points` (256 particles), one `InstancedMesh` of blood
decals (40), one `InstancedMesh` of limb chunks (20) — three draw calls total.

---

## Service — `ctx.get('entities')`

```js
{
  spawn(defId, position, opts?): Entity,   // opts: {variant, yaw, route, pack, dormant, hostile, id}
  spawnNpc(defId, position, opts?): Entity,  // peaceful, stationary, scripted
  faceNpc(entity, point|null),               // turn the body toward a world point
  makeHostile(entity, alert?),               // hand a scripted NPC to the combat brain
  despawn(entity),
  all(): Entity[],
  byId(id): Entity|undefined,
  hostilesNear(pos, radius): Entity[],
  nearestHostile(pos, maxDist): Entity|null,
  applyDamage(entity, amount, { limb, source, crit, impulse, point, energy, final, raw }): number,
  ragdoll(entity, impulse: Vector3, limb?),
  defs,                       // the archetype table
  setDetectionEnabled(bool),
  detectionLevel(): 'hidden'|'caution'|'danger',
  limbs: ['head','torso','leftArm','rightArm','leftLeg','rightLeg'],
  limbMultipliers(): Record<limb, number>,
}
```

`Entity`:
```js
{ id, defId, faction, isHostile, isAlive, root: Object3D, state,
  health, maxHealth, limbHealth, limbCondition, limbSevered,
  hitboxes: [{ limb, mesh, multiplier }],
  headPosition(out): Vector3, muzzlePosition(out): Vector3,
  // scripted NPCs only
  stationary, lookAtPlayer, lookRange, turnRange, homeYaw, essential, displayName }
```

### `spawnNpc` — peaceful, stationary speakers

```js
entities.spawnNpc('settler', position, {
  id: 'voight',                  // claims a stable id; entities.byId('voight') finds it
  name: 'Doctor Ilsa Voight',    // -> entity.displayName
  look: 'voight',                // a key in def.looks (falls back to opts.id, then variant 0)
  faction: 'settlers',
  yaw: 2.4,
  stationary: true,              // default true
  lookAtPlayer: true,            // default true
  lookRange: 12, turnRange: 4.6, // head-tracking / body-turn distances
  essential: true,               // default true — survives __entityDebug__ killAll/clear
})
```

The rig, animation, foot IK, hitboxes, damage and ragdoll are the ordinary
ones — only the driver changes. A stationary actor runs a separate branch in
`Brain.update`: no perception, no detection meter, no combat, no flee, no
patrol. It breathes and shifts its weight, glances around on its authored
heading, turns its head and torso toward the player inside `lookRange`, and
squares up to them inside `turnRange`. It is non-hostile, so V.A.T.S. — which
targets through `hostilesNear` — never offers it as an enemy, and the ghoul
archetype's default `dormant` is cleared so a lucid ghoul does not lie in the
dirt playing dead.

`makeHostile(entity)` unroots it and hands it to the ordinary combat brain,
which is what DIALOGUE's `hostile` effect calls.

Hitbox meshes carry `userData.entityId` so a consumer holding only a raycast
hit can tell whose limb it is — they live under `collision.raycastGroup`, not
under the entity, so a parent-chain test cannot find them.

---

## Bus events

**Emitted**

| channel | payload |
|---|---|
| `combat:kill` | `{ entity, weapon, limb }` — contract channel |
| `combat:impact` | `{ point, normal, surface, caliber }` — NPC shots and melee |
| `ui:notify` | `{ text, kind:'kill' }` |
| `entity:spawned` / `entity:despawned` | `{ entity }` |
| `entity:damaged` | `{ entity, amount, limb, crit, source, health, maxHealth }` |
| `entity:dismembered` | `{ entity, limb, position }` |
| `ai:detection` | `{ entity, level, meter, previous }` — per actor |
| `ai:stealthState` | `{ level, meter }` — **aggregate, for the HUD stealth readout** |
| `ai:state` | `{ entity, state }` |
| `ai:alert` | `{ entity, position }` |
| `ai:ghoulRise` | `{ entity, position }` |
| `npc:fire` | `{ entity, origin, direction, weapon, energy }` |
| `npc:reload` / `npc:melee` / `npc:hit` | `{ entity, … }` |

**Consumed** — `player:footstep`, `player:jump`, `player:land`, `player:died`,
`combat:fire`, `combat:explosion`, `combat:hit`.

`combat:hit` is accepted as an alternative to calling `applyDamage` directly:
a `combat:hit` arriving within 60ms of our own bookkeeping for the same entity
is treated as the same hit and ignored, so either integration style works
without double-applying.

---

## Debug — `window.__entityDebug__`

```js
__entityDebug__.spawn('brute', 8)        // spawn in front of the player
__entityDebug__.spawnAll(10)             // one of every archetype, in an arc
__entityDebug__.variants('raider')       // every wardrobe variant side by side
__entityDebug__.spawnNpc('settler', 'voight', 5)   // one peaceful, stationary NPC
__entityDebug__.looks()                  // every named speaker look, in an arc
__entityDebug__.kill()                   // kill the last spawned / nearest
__entityDebug__.ragdoll(null, 400)       // launch a corpse along the view ray
__entityDebug__.damage(null, 30, 'head', true)
__entityDebug__.dismember(null, 'rightArm')
__entityDebug__.killAll()                // hostiles only; killAll(true) = everything
__entityDebug__.clear()                  // keeps `essential` NPCs; clear(true) = everything
__entityDebug__.showHitboxes(true)       // wireframe limb volumes
__entityDebug__.detection(false)         // freeze the detection meter
__entityDebug__.gore(false)
__entityDebug__.freeze(true)             // pause AI + physics
__entityDebug__.list()                   // id / def / state / hp / dist / lod
__entityDebug__.info()                   // counts, triangles, nav stats
```

---

## Budget

- 3 shared materials (`body`, `metal`, `glow`) for the entire cast plus one
  invisible hitbox material.
- 2–3 draw calls per visible character, +3 for the whole gore system.
- 21 cached geometries, ~21k triangles total; a humanoid is ~1.5–2.5k.
- 24 live actors max with distance activation over 41 planned spawn points.
- No allocation in `update()` / `lateUpdate()` — all scratch vectors are fields
  or module constants.

---

## What this still needs from others

**WORLD** — currently consumes `heightAt`, `normalAt`, `surfaceAt`, `isSafe`,
`landmarks`, `spawnPoint`, `halfExtent`. Spawn placement gets much better if
`landmarks` entries carry ids/labels matching `ruin|factory|station|camp|…` for
raider camps and `crater|glow|rad|…` for the ghoul nest — it already falls back
to a seeded ring layout when they are absent. Interior volumes (a list of
`{ box, kind }`) would let roaches spawn indoors properly.

**COMBAT** — already wired. It calls `applyDamage(entity, dmg, { limb, source:
'player', crit })` with a number it has *already* multiplied by the limb
multiplier, crit-rolled and resisted, and it emits `combat:kill` and awards XP
itself. So when COMBAT is loaded and `source === 'player'`, this module treats
the amount as final and does not re-apply the formula, emit a second
`combat:kill`, or double the XP — see `_isFinalDamage`. Pass `{ final: true }`
to force that behaviour or `{ raw: true }` to force the full formula.

Two things would improve the feel: pass an `impulse` (world units, roughly
100–400 for a rifle, 600+ for a close shotgun) into `applyDamage` so the death
throw is weapon-shaped rather than the generic away-from-player push used now;
and note that the post-death `entities.ragdoll(e, dir * dmg * 0.16, limb)` call
lands a very small nudge in these units. NPC weapons are resolved internally and
announce themselves on `npc:fire` if you would rather own them.

**VATS** — hitboxes are live meshes in `collision.raycastGroup` with
`userData.isHitbox`, `userData.limb` and `userData.multiplier`. `entity.hitboxes`
is the authoritative list and always contains all six limb names in the order
`head, torso, leftArm, rightArm, leftLeg, rightLeg`.

**HUD** — listen to `ai:stealthState` for the HIDDEN / CAUTION / DANGER readout
and `ai:detection` if you want a per-target indicator.

**DIALOGUE** — wired. All eight speakers are real rigs spawned through
`spawnNpc` with their npcId as `entity.id` and their name as the `look`, so
`entities.byId('voight')` is the shared handle. The archetype mapping lives in
the named-looks table above and in `src/systems/dialogue/README.md §3`.

**Core** — no changes required.

---

## A trap that cost a whole module

`GeoBuilder.vert()` writes `color.r/.g/.b` into the vertex-colour buffer. Half
the wardrobe passed `jitter(...)` (a `THREE.Color`) and half passed a raw
`PAL.*` **hex number** — and a Number has no `.r`, so every raw-hex part pushed
three `undefined`s, which `Float32BufferAttribute` stores as **NaN**.

NaN vertex colours do not produce a local artefact. They produce NaN fragments
in the HDR target, and the bloom pass's separable blur spreads NaN along a row
and then down a column, so a handful of bad pixels on one character turn into a
screen-filling **black rectangle**. Every archetype except `ghoul` was affected,
which is why DIALOGUE's agent reported that ENTITIES rigs "rendered as a single
unlit mesh" and reverted to blocky stand-ins.

`SkinGeoBuilder.color()` now coerces hex/string/Color, and `finish()` scrubs and
warns about any non-finite value in position, uv or colour before it can reach
the GPU. **If you add a builder that writes a vertex stream, run it through the
same coercion** — a single NaN anywhere in this project is a black screen, not a
black polygon.

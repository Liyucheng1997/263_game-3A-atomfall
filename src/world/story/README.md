# STORY — environmental storytelling

Owner: **STORY**. Owns `src/world/EnvironmentStory.js` and `src/world/story/**`.
Registered as the `story` service. Boots at order 14, after WORLD.

Fallout's best writing has no words in it. Two skeletons in a bathtub with a
bottle between them. A pram at the bottom of a lake. A chair turned away from a
desk to face the window. The technique never changes: **stage a set of objects
that implies a sequence of events, and then say nothing at all.** The player
assembles the story, and because they did the work, they remember it.

This module owns twenty-two of those scenes.

---

## The twenty-two vignettes

Each line is the read the reviewer should get in three seconds, standing at the
authored approach angle. Use `__storyDebug__('<id>')` to be put exactly there.

| id | label | the story it tells | anchor rule |
|---|---|---|---|
| `story.bathroom` | ROSEHILL BATHROOM | Two people barricaded themselves in a bathroom with one bottle and got in the tub together. | interior, `coldspring` +(-46, 38) |
| `story.childroom` | A CHILD'S ROOM | The bed is made and a small suitcase stands packed by the door, and nobody ever picked it up. | interior, `coldspring` +(-28, 62) |
| `story.sundaylunch` | BRAYFORD HOUSE | Four places laid, four chairs pushed back, and the front door still standing open. | interior, `coldspring` +(22, 44) |
| `story.greenhouse` | THE GLASSHOUSE | Rows and rows of dead seed trays, and one at the end with green in it and the can still beside it. | interior, `coldspring` +(78, -22) |
| `story.cellar` | STORM CELLAR | He counted 411 days, stacked the empty tins in a neat pyramid, and went up the steps. | basement, `coldspring` +(58, 74) |
| `story.motel` | STARLIGHT MOTOR COURT | Confetti still in the fold of the open case, and the tin cans still tied to the bumper outside. | interior + roadside, `overpass` +(-58, 44) |
| `story.doorstep` | FOUNDATION, MILL ROAD | The house is a slab and a doorstep, and the dog is still curled up on the step waiting. | open ground, `coldspring` +(-88, -14) |
| `story.vaultqueue` | VAULT-COR 12, WEST PORTAL | The queue is still in order, still holding its luggage, and the door in front of it never opened. | landmark, `vault` +(16, 26) |
| `story.office` | HOLLIS & SON, 3RD FLOOR | He turned his chair away from his desk to face the window, and that is how he is still sitting. | interior, `coldspring` +(12, -58) |
| `story.schoolroom` | COLD SPRING ELEMENTARY, ROOM 4 | Everything burned except the wall the fallen blackboard covered, which still has the drill posters on it. | interior, `coldspring` +(-72, -66) |
| `story.cinema` | THE ROXY | Somebody painted a field and a blue sky onto the cinema screen, and left the paint can in the aisle. | interior, `coldspring` +(96, 58) |
| `story.radio` | RELAY AX-9, STUDIO B | The DJ is still at the desk with his headphones on, and somebody wired the ON AIR light to a car battery. | interior, `relay` +(18, 22) |
| `story.pharmacy` | BRINDLE'S DRUG STORE | Every shelf was cleared to the wood except the one nobody had any use for. | interior, `coldspring` +(-8, -96) |
| `story.graves` | PLOT ABOVE THE ROAD | One grave is finished and marked; the second is dug halfway and the shovel is still in the spoil. | open ground, `coldspring` +(-118, 92) |
| `story.familycar` | SHOULDER, MILE 41 | The wagon is stripped and every door is open, the cases are still on the roof, and four sets of prints lead away. | roadside, `overpass` +(34, -66) |
| `story.checkpoint` | CONTROL POINT FOUR | The sandbags and the tripod face away from the city, and all the spent brass is on the soldiers' side. | roadside, `overpass` +(-88, -24) |
| `story.busstop` | MILL ROAD HALT | He is sitting up straight with his hat on and his case on his knees, waiting for the 7:40. | roadside, `coldspring` +(124, 26) |
| `story.playground` | BUNKER HILL PLAYGROUND | A raider camp built inside a children's playground: sandbags in the sandpit, a cook fire in the paddling pool. | open ground, `coldspring` +(66, 106) |
| `story.vending` | CORNER OF SIXTH | He cut the chain, prised the machine open with a crowbar, and it was already empty. | roadside, `coldspring` +(46, -102) |
| `story.pram` | THE DRY BED | A pram standing upright in the middle of a river that is not there any more. | riverbed, `coldspring` +(-58, -178) |
| `story.flashwall` | THE BLEACHED WALL | The one wall left standing is bleached white, and it has the outlines of two people and a dog printed on it. | crater ring, r 232 m, bearing 236° |
| `story.drivein` | STARLITE DRIVE-IN, ROW C | Every car is still parked facing the screen, and in one of them two people are leaning together. | landmark, `drivein` +(0, 34) |

Rules every one of them obeys:

- **Never labelled.** No sign says what happened. Where there is writing at all,
  it is about something else — a shopping list, a work order, a parking memo, a
  bus timetable, a name in crayon, a dog's name on a bowl.
- **Aftermath, not event.**
- **One idea per scene.** If it needed two beats it became two scenes.
- **Composed for one viewpoint.** The missing wall *is* the framing; the doorway
  tells the player where to stand.

### Notes (Pip-Boy DATA tab)

Four vignettes carry a readable note, handed to `pipboy.addNote(note)` if that
method exists, otherwise pushed onto `state.notes`. Every one is about something
other than the disaster:

| note id | title | scene |
|---|---|---|
| `note.bathroom` | LIST, IN PENCIL | bathroom |
| `note.greenhouse` | WORK ORDER, TAPED TO A POST | greenhouse |
| `note.office` | MEMORANDUM — UNSENT | office |
| `note.radio` | CUE CARD, TAPED TO THE DESK | radio station |

---

## Service

```js
ctx.get('story') = {
  vignettes(),                        // [{id,label,story,tags,position,viewpoint,discovered}]
  nearest(position, radius = 60),     // {id,label,story,position,distance} | null
  placeVignette(defId, position, rotationY),   // build another instance at runtime
  notes(),                            // [{id,title,body,source,found}]  — for the Pip-Boy DATA tab
  setDebugMarkers(bool),              // wireframe pips at scene centres + ideal viewpoints
  focus(id),                          // teleport the player to the ideal viewing angle
  ids(),
}
```

### Debug hook for the visual reviewer

```js
__storyDebug__('story.bathroom')   // teleport to the authored viewing position + yaw + pitch
__storyDebug__.next()              // walk the whole set, one scene at a time
__storyDebug__.list()              // ids and labels
__storyDebug__.markers(true)       // green pip = scene centre, orange pip = ideal viewpoint
```

It activates the scene first, so it works from anywhere on the map.

### Events emitted

| event | when |
|---|---|
| `world:discovered {locationId,label}` | via `state.discover()` on entering a scene's sightline (+15 XP) |
| `player:xp` | bonus 25–70 XP when the scene is read *from its intended angle* |
| `story:note {id,title,body,source}` | a note is picked up (+10 XP) |
| `world:lootOpened {container}` | an in-character container is emptied |
| `ui:prompt` / `ui:promptClear` | `TAKE …` prompt within reach of loot or a note |
| `ui:notify` | only for loot, notes, and the debug teleport — never for discovery |
| `story:ambient {kind:'radioStatic',position,on,id}` | **request to AUDIO**, see below |

---

## How it is built

```
EnvironmentStory.js        module, placement, discovery, loot, light pool, debug hook
story/
  StoryKit.js              palette, seeded rng, geometry cache, part/bucket system, bake
  Anchors.js               landmark-relative anchor resolution, fallback layout, viewpoints
  Writing.js               procedural graffiti / tallies / posters / decals / painted screen
  AmbientLife.js           sine-driven motion for doors, curtains, ventilators, papers
  props/
    Skeleton.js            posable procedural skeleton + 14 poses + accessories + a dog
    Structure.js           slabs, ruined wall runs, doorways, broken windows, rubble
    Furniture.js           baths, beds, desks, cinema seats, prams, playground equipment
    Smalls.js              bottles, suitcases, teddies, radios, toolboxes, brass, cables
    Vehicle.js             finned sedans/wagons, coaches, drive-in speaker posts
  vignettes/
    _util.js, index.js, domestic.js, civic.js, roadside.js, blastzone.js
```

### The two ideas that carry the system

1. **Parts, not meshes.** A builder emits dozens of tiny meshes tagged with a
   colour and a shading *bucket* (`matte`, `metal`, `gloss`, `shell`, `glow`,
   `struct`). None of them is ever drawn: `bakeGroup` flattens the whole scene
   into **one merged mesh per bucket** with the colours written into a
   vertex-colour attribute. A room of skeletons, furniture and litter costs
   three or four draw calls.
2. **Dynamic islands.** Anything that must move is marked `userData.dynamic` and
   survives the bake as its own small merged mesh with its transform intact, so
   ambient motion costs one matrix update rather than a skinned hierarchy.

### Skeletons

`makeSkeleton({ pose, wear, child, jitter, seed })` builds an articulated rig —
pelvis, three spine segments, eight rib ovals, clavicles, skull with jaw and
orbits, and full limb chains with hands and feet. The root is the **pelvis**, not
the feet, because authors place a pelvis on a chair seat or in a bathtub, not a
pair of feet in mid-air. Poses are tables of Euler angles in degrees; because
limb chains are X-dominant the angles add, so `hip: -85, knee: +85` reads as
"sitting" in the source.

Fourteen poses: `stand`, `queue`, `reachDoor`, `seated`, `waiting`, `bath`,
`slumped`, `deskSlump`, `driving`, `duckCover`, `supine`, `curled`, `kneeling`,
`reachUp`. Accessories (`fedora`, `hardHat`, `helmet`, `cap`, `nurseCap`,
`headphones`, `glasses`, `tie`, `apron`, `labcoat`, `scarf`, `gasMask`, `boots`,
`shoes`) do the character work — a skeleton in a fedora with a tie is in the
1950s register in a way that a bare skeleton never is.

### Performance

- **Draw calls:** 3–6 per *active* vignette (one per bucket in use, plus one per
  lettered decal). Scenes activate by distance (`discoverRadius + 26 m`), so at
  rest the typical resident count is 0–2 scenes.
- **Lights:** a fixed pool of **3 unshadowed point lights**, created once and
  re-aimed at whichever active scenes are nearest. The count never changes, so
  no material ever recompiles. **No shadow-casting light is added** — the sun
  stays WORLD's.
- **Collision:** only registered for things the player can bump into (walls,
  the bathtub, the vault portal, the car, the counter) — roughly 2 boxes per
  scene, tagged `{ story: id }` so they can be removed together.
- **Geometry:** shared cache keyed by dimensions; inline one-off geometry is
  disposed at bake time. No per-frame allocation in `update()`.
- Proximity work runs on a 0.12 s tick, not every frame.

---

## What this module needs from others

**WORLD**
- `landmarks` with the ids `coldspring`, `vault`, `overpass`, `relay`, `drivein`,
  `crater` — already published, and consumed defensively. If they disappear the
  module falls back to a spiral demo layout around `spawnPoint` and logs it.
- The vignettes assume **flat-ish ground** at their anchors. Each scene plants
  itself on the highest corner of its own footprint and carries a slab with a
  skirt, so slopes are survivable — but `story.vaultqueue`, `story.drivein` and
  `story.cinema` have large footprints (14×24 m, 30×26 m, 13×16 m) and would
  look best on a graded pad. If you add a `pads` or `flattenAt(x,z,r)` API I
  will use it.
- `story.office` is composed so that the window looks **north-east toward the
  crater**. If the town moves, the `rotY: 8` on that anchor wants revisiting.

**ART**
- `art.material('concrete_cracked')` is consumed for the `struct` bucket
  (cloned, so ART's cache is untouched) — it works, and any tiling PBR material
  under that id will keep working. Everything else uses my own fallback surfaces.
- If ART exposes a `decal(id)` catalogue of grime/scorch alphas I will swap my
  procedural ones for them; the hook is `Writing.js`.

**PIPBOY**
- I call `pipboy.addNote({ id, title, body, source })` if that method exists,
  and fall back to `state.notes.push(...)`. `story.notes()` returns the whole
  set (with a `found` flag) for the DATA tab.

**AUDIO**
- Two scenes want a **looping radio hiss**. I emit
  `story:ambient { kind:'radioStatic', position, on, id }` when they activate and
  deactivate, rather than guessing at a looping-handle API. If you give me
  `audio.loopAt(id, position) -> handle` I will call it directly instead.
- A wind-chime / loose-sheet-metal one-shot near `story.playground` and
  `story.doorstep` would earn its keep.

**HUD**
- Nothing required. If the compass wants pips for found vignettes,
  `story.vignettes()` already returns positions and a `discovered` flag.

**Core** — nothing. No changes requested.

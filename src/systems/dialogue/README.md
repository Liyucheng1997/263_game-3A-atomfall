# DIALOGUE — conversations, quests, terminals, locks

Service key `dialogue`, module order 42, entry `DialogueModule.js`.

Everything in here is self-sufficient. With only the engine and this module the
whole slice is playable: eight speakers, one main line, five side quests, four
terminals, three locks, and its own CRT layer and interaction prompt. When HUD,
PIPBOY, AUDIO or ENTITIES are present it defers to them instead of duplicating
them.

```
DialogueModule.js          entry — service, interaction probe, world wiring
engine/
  Conditions.js            declarative conditions, check description + rolls
  Effects.js               every consequence content is allowed to have
  DialogueGraph.js         node/choice walker, per-NPC memory
  Barks.js                 proximity / event / standing one-liners
ui/
  DialogueUI.js            the conversation layer (DOM)
  CameraDirector.js        conversation framing, camera collision, key light
  styles.js                one stylesheet for every surface
  sfx.js                   semantic sound name -> AUDIO patch id
quests/
  QuestEngine.js           stage machine driven off bus events
  questData.js             the six quests
terminal/
  TerminalMinigame.js      ROBCO TERMLINK
  LockpickMinigame.js      bobby pin / cylinder / sweet spot
  words.js                 password banks, junk glyphs, difficulty table
content/
  index.js                 manifest: npcs, locks, props, terminal placement
  terminals.js             terminal entries, holotapes, notes
  npcs/*.js                the writing
world/
  Standins.js              merged prop geometry (1 draw call per object)
```

**Bodies are ENTITIES rigs.** `Standins.js` no longer builds figures — the
blocky merged humanoids are deleted, not disabled. See §3, "Speakers".

---

## 1. Node and choice schema

```js
{
  id:      'root',
  speaker: 'Doctor Ilsa Voight',        // defaults to the NPC's name
  emotion: 'wary',                      // cue; emitted as dialogue:emotion
  text:    string | (ctx, scope) => string | string[],   // array rotates by visit
  onEnter: Effect | Effect[],           // applied once, on entry
  choices: Choice[],
  next:    'nodeId' | (ctx, scope) => 'nodeId',   // used when there are no choices
  end:     true,                        // closes the conversation
}
```

```js
{
  id:        'ask_about_well',
  text:      string | fn,
  tag:       'Lie' | 'Truth' | 'Barter' | 'Intimidate' | 'Threaten' | 'Kind' | 'Query',
  when:      Condition,                 // visibility, declarative
  condition: (ctx, scope) => boolean,   // visibility, predicate over ctx.state
  check:     { skill:'speech', dc:45, mode:'roll'|'gate' }
           | { special:'intelligence', dc:7 },
  effects:   Effect | Effect[],         // always applied
  successEffects / failureEffects,
  success / failure: 'nodeId',
  next:      'nodeId' | fn,
  once:      true,                      // hide once taken
  exit:      true,                      // close after applying effects
}
```

`scope` is `{ state, ctx, npc, npcId, memory, quests, module, graph }`.

### Conditions (`when`)

Every key present must pass. Numbers mean "at least"; `{ gte, lte, gt, lt, eq }`
for anything else.

| key | meaning |
|---|---|
| `flag` / `notFlag` / `anyFlag` | `GameState.flags` |
| `faction: { raiders: -20 }` | standing at least / compare object |
| `special: { intelligence: 6 }` | SPECIAL |
| `skill: { speech: 40 }` | raw skill |
| `item` / `noItem` | `'stimpak'` or `{ id, count }` |
| `caps`, `level`, `rads`, `hpBelow` | player numbers |
| `quest: { id, status, stage, stageAtLeast, outcome }` | quest state |
| `time: { from: 20, to: 5 }` | `state.world.time`, wraps midnight |
| `wearing: 'raider'` | substring of equipped armor/headgear |
| `memory: { talks: 2 }` | this NPC's memory record |
| `discovered` | `state.discovered` |
| `not`, `any`, `all`, `fn` | composition |

### Checks — the visible part

A check is **always rendered**, whether or not you can take it. That is the
whole point of the format: `[Science 60]` sitting there greyed out with
`you: 45` beside it tells you what a different build would have got.

* **`gate`** — you meet the number or you do not. No dice. All SPECIAL checks
  are gates, plus the handful of skill lines where partial knowledge is
  meaningless. Below the number the line is greyed and unselectable.
* **`roll`** (default) — attemptable from half the number upward, resolved
  through `GameState.skillCheck(skill, dc - 50)`. Read a DC of 50 as "exactly
  as hard as your raw skill number". The UI prints the live percentage next to
  the requirement, and on selection a `[SUCCESS]` / `[FAILED]` banner.

**Failure always goes somewhere.** No check in this content dead-ends: failing
the Speech 60 with Mullen gets you a better line about her business model;
failing the lie to Voight gets you the scene where she tells you she already
knew, and keeps the cache anyway.

### Effects

`flag`, `clearFlag`, `faction`, `caps`, `give`, `take`, `xp`, `skill`, `heal`,
`damage`, `rads`, `discover`, `quest:{start|advance|complete|fail|objective}`,
`memory`, `notify`, `subtitle`, `note`, `holotape`, `sound`, `hostile`,
`killNpc`, `leaves`, `emit`, `fn`. Unknown keys are ignored rather than thrown.

### Memory

Each NPC carries `{ met, talks, disposition, taken, lastNode, dead, hostile }`
plus anything content writes via the `memory` effect. `tree.greetings` is an
ordered list of `{ when, node }` evaluated on every `start()`, which is how
NPCs greet you differently on return, react to your standing, and notice what
you are wearing (Voight has a greeting that fires only if you turn up in
Laundromat leathers).

---

## 2. Quest schema

```js
{
  id, name, type: 'main'|'side', location, giver, brief,
  rewards: { xp, caps, items },
  stages: [{
    id, log,                            // journal entry, player's voice
    objectives: [{ id, text, kind, key, count, optional, when, xp, onComplete }],
    onEnter, onComplete,
    next: 'stageId',                    // default: the next stage in the array
    terminal: true,                     // this stage does not auto-advance
  }],
  outcomes: { capped: { label, log, effects } },
}
```

Objective kinds: `flag`, `talk` (npcId), `kill` (defId or `'any'`, counted),
`collect` (item defId, counted), `reach` (locationId), `hack` (terminalId),
`protect` (a flag that, if set, fails the quest), `custom` (`check(state)`).

Tracking listens to `state:flag`, `inventory:changed`, `world:discovered`,
`combat:kill` and `state:faction`, and re-derives on a 0.75 s floor. Nothing in
the content calls "advance" by hand unless the writing needs it to.

The record stored in `state.quests` is also what **PIPBOY's DATA tab reads
directly out of `GameState`** — it carries `title`, `desc`, `location`,
`completed` and an objectives *array*, alongside the internal `_obj` progress
map. Keep that shape if you touch it.

---

## 3. The content

Setting: **Brackwater Basin**, twenty years after. A settlement built inside a
municipal swimming-pool complex around a four-hundred-foot artesian well.

### Speakers

Every speaker is a **real ENTITIES rig**. `DialogueModule._buildSpeakers` calls

```js
entities.spawnNpc(npc.archetype, position, {
  id: npc.id, name: npc.name, look: npc.look ?? npc.id,
  faction: npc.faction, yaw: npc.facing,
  stationary: true, lookAtPlayer: true,
})
```

so the archetype column below is load-bearing, not aspirational. `look`
defaults to the npc id, which is also the key ENTITIES files the wardrobe under
in `def.looks` — see `src/entities/README.md`, "Named looks". The npc id
becomes `entity.id`, so `entities.byId('voight')` is the shared handle for
everyone. If ENTITIES has already spawned something under that id we defer to
it and spawn nothing.

| id | who | archetype · look | silhouette | the thing about them |
|---|---|---|---|---|
| `voight` | **Doctor Ilsa Voight** | `settler` · `voight` | short, lab coat to the knee, satchel, head mirror | Veterinary surgeon who became a hospital by being the nearest thing to one. Counts in doses. Says the worst sentence in the room in the voice she uses for the weather. |
| `kessick` | **Ordell Kessick**, mayor | `settler` · `kessick` | heavy, olive town coat, homburg | Speaks entirely in the first person plural. Never lies — reframes. Has been quietly diluting the town's water with a clean cistern for six years, off a list of nine names he refuses to edit. |
| `mullen` | **Chart Mullen** | `raider` · `mullen` | five-spiked left pauldron, goggles on the brow, no chest plate | Took a laundromat because it has one door and a tank on the roof, and charges a toll on the road it sits beside. Much better at this than the job requires, and bored by that. Runs six drums of clean water a week to Holloway Farm and takes cheese for it. |
| `dray` | **Hosper Dray**, trader | `trader` · `dray` | wide-brim hat, duster, trade pack | Will not say a price out loud. Prices get remembered, and remembered prices are how people find out what you're worth. Tells you about a man in Cold Fork instead, and waits. |
| `ashe` | **Corwin Ashe**, ghoul | `ghoul` · `ashe` | upright, headphones, chest harness of vacuum tubes | Broadcast engineer, twenty-nine years on the same mast, ghoulified in place. Extremely tired of being asked what it was like — the before was mostly filing. Wants one carrier wave back on 1290 so the band isn't empty. |
| `pennywhistle` | **Mr. Pennywhistle** | `butler` · `pennywhistle` | hovering enamel sphere, blue optic, livery band, tray and cloche | General Atomic domestic unit, still holding the soup for a family that stopped coming to dinner in 2077. Reduced the covers from five to four on a threshold he chose himself, and has re-logged the same fault 4,109 times. |
| `lark` | **Brother Simeon Lark** | `settler` · `lark` | tallest and thinnest, cassock to the ankle, twin stoles, brass-capped staff | Church of the Second Flash. The bomb was not the end of the world, it was the world's confession. Gentle, certain, and entirely wrong; sat with a dying woman for nine hours when the doctor couldn't. |
| `ambrose` | **Ambrose Mullen** | `ghoul` · `ambrose` | 1.9m, gaunt, long-armed, hunched, rags | Nine feet of grating with the paint worn off it. The branching here is all on the player's side. |

An NPC def may also carry `frame: { fov, distance }` to override the
conversation shot — Pennywhistle is a metre and a half across with the tray
out, so the default portrait distance puts the camera inside him.

**Without ENTITIES** the speakers have no bodies: the module registers an empty
`Object3D` anchor at each position, so every conversation, quest, bark, terminal
and lock still runs, there is simply nobody standing there. That is deliberate.
The old merged stand-in figures were the worst-looking thing in the build, and a
placeholder that only appears when a dependency is missing is a placeholder
nobody ever looks at.

### Main line — `mq_clean_draw`, "A CLEAN DRAW" (5 stages)

1. **Bad Water** — Voight has eleven cases of radiation sickness in a town
   drawing from four hundred feet of rock. Sample the wellhead, not the tank —
   and she is specific about that in a way that means something.
2. **Paper Trail** — the sample has borate and glycol in it. That is a reactor's
   cooling water, poured, not fallen. Two routes to the vent authorisation:
   hack the Kilo-9 duty terminal, or let Corwin Ashe tell you (he logged it).
3. **The Toll Road** — the quarry road runs through the Laundromat.
   **Mid-point reversal:** the raider charging you a toll is the person keeping
   the outlying farm alive, and the town cut *her* off in '75.
4. **Sublevel Four** — the breach on the coolant standpipe is by design, and the
   throttle wheel was removed in 2077 specifically so one hand could not undo
   it. Closing it seals the stratum *and* collapses the artesian head — they are
   the same pressure.
5. **Reckoning** — the mayor's own ledger, and three doors with no clean answer.

**Endings — the world is visibly different in each:**

| outcome | what happens |
|---|---|
| `capped` | The standpipe closes, the well dies in a week, forty-three people walk nine days of Ridge road and thirty-nine arrive. The valley recovers in a generation; nobody who walked it sees that. Voight is hollowed out, Lark walked at the front, Kessick at the back. Emits `world:interact {target:'kettle_spring', state:'evacuated'}`. |
| `dilute` | You take the cistern key and the four-in-the-morning with it. The town lives; five a year keep dying; Voight leaves in the spring. A `[Science 45]` gate opens a second bore and takes the list from nine names to nineteen — still a list. `state:'diluted'`. |
| `expose` | Everyone hears it at once and then it is theirs. Three families to the Laundromat, two to the farm, Kessick in a storm cellar with the keys still in his pocket. Chart Mullen has clean water and nine rifles. Naming a hand for the keyring (`[Speech 60]` for Voight, or Mullen if you have her truce) changes who ends up holding it. `state:'fractured'`. |

Kessick can also be shot in the pump house — `[Guns 55]`, and then nobody alive
knows which of the three valves is which.

### Side quests — all with at least two real resolutions

| quest | resolutions |
|---|---|
| **`sq_eleven_doses`** — Eleven Doses | `delivered` (whole cache to the clinic) · `split` (sold half and told her, or lied about it and got away with it) · `sold` (lied and got caught — she takes it anyway and asks you to leave) |
| **`sq_the_toll`** — The Toll | `paid` (40 caps, or 20 with `[Barter 45]`) · `renegotiated` (`[Speech 60]` — the road opens permanently and she starts selling water) · `muscled` (`[Speech 75]` intimidate) · `blood` (kill her — **Holloway Farm stops receiving water that week**, `world:interact {target:'holloway_farm', state:'dry'}`) |
| **`sq_last_broadcast`** — The Last Broadcast | `carrier` (a dead carrier on 1290, forever, for anyone) · `pump` (the same tube is Kettle Spring's pump rectifier; he takes the box off you before he can make the speech) · `ledger` (the mast reads Kessick's accounts once, flat, then the tone over the top of it forever) |
| **`sq_dinner_service`** — Mr. Pennywhistle's Dinner Service | `guest` (become a category — a guest of the house may go where the house goes) · `shutdown` (`[Int 7]` → `[Science 45]` walks his own logs into it; he thanks you and tells you where the key is so it is handed over tidily rather than found) · `repurposed` (pull the domestic core; Kettle Spring gets a pump technician that answers queries and has no record of Master Peter) |
| **`sq_where_ambrose_went`** — Where Ambrose Went | `truth` (the short sentence; the road is yours for good) · `lie` (`[Speech 60]`; the gallery is dry and she has had the survey since March) · `shown` (take her down yourself — **the Wash-O-Rama crew disband**, `world:interact {target:'wash_o_rama', state:'abandoned'}`) |

### Terminals

`kilo9_duty` (advanced), `pool_office` (novice), `pumphouse_ledger` (advanced),
`sublevel_gallery` (novice). Reading is not decoration — entries add map
markers, unlock the pump-house yard gate, safe the gallery turret ring, hand
over `ledger_page`, and advance the main quest.

The paperwork does the work:

* **Kilo-9 mast maintenance log** — three or four lines an entry through
  September. Guy tension, rectifier temperatures, the card count, a cake he
  never commented on. From 24 October it is one line. From the 29th, one word.
* **Requisition 22-B** — Parks & Recreation, 400 interment liners, justification
  `POOL CLOSURE. STORAGE AVAILABLE IN MAIN BASIN FOLLOWING DRAINDOWN.` and a
  supplementary note asking, twice, about smaller sizes.
* **Form 1140-C** — 41,200 gallons of primary coolant dispositioned into the
  aquifer at 14:11. `RESIDENT POPULATION WITHIN 5 MI: 0`, because the township
  is recorded as a seasonal recreation facility.
* **Rosalind Ashcroft's homework** — "My Family's Part In The National Effort",
  four pages, 18/20, *careful with 'privilege' — two i's, please ask your
  mother to sign.*
* **Household orders, Unit 4** — flour, peaches and boy's shoes until the 19th
  of October. From the 26th, tinned peaches only, weekly, unchanged.
  1,014 outstanding.
* **Kessick's draw ledger** — a table of blend ratios and the sentence
  *"Ilsa's kit reads to 0.4 rem… I am aware of what that sentence is."*

Holotapes: `kilo9_signoff`, `ashcroft_porch`, `ambrose_last`.

---

## 4. Terminal hacking

The full TERMLINK: two-column hex memory dump, 17 rows a side, 12 glyphs a row;
equal-length candidate words hidden in the junk; four attempts drawn as filled
blocks; `Likeness=n` positional feedback; matched bracket runs inside a single
row that remove a dud or replenish the allowance (and the last one always
replenishes); a lockout at zero. **Backing out before the fourth guess resets
the allowance**, exactly as it always has.

Difficulty is the terminal's, not yours: `novice/advanced/expert/master` require
`skills.science` 0/20/45/70. A margin of 25 or more over the requirement buys a
pre-analysis pass that strips two duds off the top. Everything prints character
by character on the **wall clock** (not `rawDt`, which the engine clamps to
100 ms and which therefore makes a typewriter crawl on a slow renderer), with a
key click on `ui.key`.

A lockout is never a soft-lock: the main quest's vent objective can also be
satisfied by talking to Corwin Ashe, and the survey has a second route.

## 5. Lockpicking

Bobby pin sets an angle, torque turns the cylinder, and the cylinder only turns
as far as the angle deserves. Hold past that and the pin bows, then snaps.
`skills.lockpick` widens the sweet spot rather than automating anything. Lock
difficulties require lockpick 0/15/35/55/75. Locks: `lorry_doors` (average, the
medical cache), `porch_door` (easy, the Ashcroft console radio and its spare
tube), `header_cage` (hard, the pump house's three valves).

---

## 6. Service

```js
ctx.get('dialogue') === {
  start(npcId, nodeId?), isOpen(), close(),
  registerTree(npcId, tree), registerNpc(def),
  quest(id),                                  // CONTRACTS §3 shape
  quests: { all(), active(), completed(), get(id), defs(),
            start(id), advance(id, stage), complete(id, outcome), fail(id, reason) },
  journal(), notes(), holotapes(), npcs(),
  openTerminal(terminalId), openLock(lockDef),
  addInteractable({ id, object, prompt, onUse, npcId?, anchorOffset?, visible?, range? }),
  removeInteractable(id),
  bark(npcId, category),
}
```

Emits `dialogue:opened/closed/choice/check/emotion/bark/hostile/npcDied`,
`quest:started/stage/objective/completed/failed/log`,
`terminal:opened/hacked/entry/lockout/closed`, `lock:picked`,
plus `ui:notify`, `ui:subtitle`, `ui:prompt`, `ui:promptClear` and
`player:freeze`.

### Debug hooks

```js
__dialogueDebug__()             // list every speaker
__dialogueDebug__('voight')     // open that conversation instantly
__dialogueDebug__('kessick', 'confront')   // jump straight to a node
__terminalDebug__('kilo9_duty')        // open a terminal at the password screen
__terminalDebug__('pool_office', true) // …or straight at the entry list
__lockDebug__('lorry_doors')    // open a lock
__questDebug__()                // console.table of every quest and outcome
__dialogueAudit__()             // dangling / unreachable node report (currently clean)
```

---

## 7. Cooperation notes

**Interaction.** Raycast-free cone probe from the camera each 60 ms, 3.2 m,
against our own interactable list. Emits `ui:prompt` / `ui:promptClear`; the
module's own prompt element only draws when HUD is absent, so the player is
never told to press E twice. Same rule for barks and `ui:subtitle`.

**Camera.** `player:freeze {frozen:true}` on open, released on close. The
framing runs in `lateUpdate` and blends against whatever pose PlayerController
wrote this frame, so at blend 0 the director is mathematically invisible — no
state is stashed or restored. The shot raycasts against `ctx.collision` so it
cannot set up inside a wall, filtering out the subject's own hitboxes.

Those hitboxes are ENTITIES meshes parented to `collision.raycastGroup`, **not**
to the rig, so the parent-chain test in `CameraDirector._isSubject` can never
find them. `focus()` therefore takes an explicit `hitboxes` array (the
entity's `hitboxes`), kept as a Set. Without it the framing ray clamps on the
speaker's own chest and you spend the conversation looking at a shoulder.

`start()` calls `entities.faceNpc(entity, cameraPos)` and keeps it live in
`lateUpdate`, so the turn goes through the rig's own turn rate and head IK
instead of snapping a transform.

**Cost.** Eight rigs at 2–3 draw calls each, plus terminals, cabinets and props
merged to one draw call each: ~29 added at rest against the 40 budget (the
merged stand-ins were ~21, so switching to real bodies costs about 8). Two
**non-shadow-casting** point lights (key + fill) exist only while a
conversation is open — see below.

### What I need from others

* **core** — `GameState` has no generic key/value store, so per-NPC memory
  (`talks`, `disposition`, per-choice `taken`) lives in this module and is not
  covered by `serialize()`. A `state.vars` map, or memory included in the save,
  would fix that. There is also no `spendSkillPoint` / skill-allocation path.
* **core / character creation** — every skill starts at a flat 15, which is a
  placeholder rather than a build. Against a flat 15 *every* check in the game
  is a locked grey line, which destroys the whole point of showing requirements.
  This module therefore seeds a plausible spread (`BASELINE_SKILLS` in
  `content/index.js`) **once, at boot, and only if every skill is still exactly
  15** — the instant anything else allocates points it becomes a no-op. Delete
  it the moment a real character-creation module lands.
* **ENTITIES** — **done.** Bodies are theirs and every speaker is now a real rig
  spawned through `entities.spawnNpc(archetype, position, { id, name, look,
  faction, yaw, stationary, lookAtPlayer })`, with the npcId as `entity.id`.
  `killNpc` goes through `applyDamage` so a speaker ragdolls; the `hostile`
  effect goes through `entities.makeHostile`, which unroots them so they
  actually fight. If ENTITIES ever spawns a body under one of our ids first, we
  defer to it and spawn nothing. Nothing further is needed.
* **RENDER / WORLD** — a speaker standing in front of a dark structure renders
  as a black silhouette under a single low sun. We solved it locally with one
  warm key and one cool fill point light, `castShadow = false`, alive only while
  a conversation is open. If RENDER would rather own a portrait-lighting pass,
  take it and we will delete ours.
* **PIPBOY** — `addNote` and `addHolotape` are wired (queued until the service
  appears, then flushed). Quests are read straight off `state.quests` by
  DataScreen, which works; an `addQuest` on the service would let us push
  outcome labels and per-stage logs too.
* **AUDIO** — we use `ui.key`, `ui.select`, `ui.tab`, `ui.back`, `ui.error`,
  `ui.discover`, `ui.toggle`, `ui.quest`, `world.interact` via `ui/sfx.js`.
  Two patches we do not have and would like: a voice-blip for the subtitle
  print (currently `ui.key` at low volume) and a heavy relay/servo for the
  terminal unlock.
* **main.js** — no manifest change needed; the existing entry is correct.

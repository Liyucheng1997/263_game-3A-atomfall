# HUD — `src/ui/Hud.js` + `src/ui/hud/**`

The heads-up display. Not a floating info panel: the glow of the Pip-Boy's
cathode-ray tube reflected onto the inside of the player's visor. One phosphor
green, scanlines, bloom, a chromatic fringe, and a faint outward curve toward
the screen corners. The centre of frame stays clean.

Built as **DOM + CSS + inline SVG** layered over the WebGL canvas — vector-crisp
at any device pixel ratio, animated on the compositor, and free of the
per-frame texture uploads a canvas overlay would cost. Adds **zero draw calls**.

---

## Files

| File | What it owns |
|---|---|
| `../Hud.js` | Module class. Builds the layer tree, wires the bus, provides the `hud` service, runs the per-frame update, owns the `O` / `P` keys. |
| `style.js` | The entire visual language: type scale, spacing unit, phosphor palette, scanlines, CRT flicker, animations. One injected `<style>`. |
| `dom.js` | `el` / `svg` helpers plus the two primitives everything is built from: `Text` (write-on-change text node) and `SegBar` (segmented block bar). |
| `Vitals.js` | Limb diagram, health, radiation needle gauge, carry weight. |
| `Ammo.js` | Weapon name / magazine / reserve / condition / fire mode, and the AP bar. |
| `Compass.js` | The compass tape and its markers. |
| `Crosshair.js` | Dynamic crosshair, hitmarkers, kill confirmation, floating damage numbers. |
| `Stealth.js` | `[HIDDEN]` / `[CAUTION]` / `[DANGER]` / `[DETECTED]`. |
| `Feedback.js` | Directional damage arcs, low-health blood vignette and visor cracks, crippled-limb alert, status effect row. |
| `Notifications.js` | Teletype toasts, subtitles, the location-discovered banner. |
| `Prompt.js` | `[E] SEARCH FOOTLOCKER` interaction prompt with a drawn kind icon. |
| `Overlays.js` | Death screen, level-up flourish + allocation panel, quality/settings overlay. |
| `debug.js` | `window.__hudDebug__`. |

---

## Design system

Everything is a multiple of one spacing unit and one type scale. There are no
other values anywhere in the sheet.

```
--u      base unit, written from JS as a whole pixel: clamp(6, round(vh*0.0078), 12)
--edge   3u    screen margin, identical on all four sides
--gap    1u    intra-cluster gap
--pad    1.5u  panel padding

--t1  1.30u  micro captions     HP / AP / RAD / WG / CND labels
--t2  1.62u  labels             weapon name, compass numerals, fire mode
--t3  2.00u  body               notifications, subtitles, prompts, stats
--t4  2.90u  readouts           health number, magazine count
--t5  4.60u  headings           stealth state, discovery banner, panel titles
--t6  7.20u  full-screen titles YOU DIED, LEVEL UP flourish
```

`--u`, `--sw` (bar segment width), `--sgap`, `--blade` and `--scan` are computed
in `Hud.resize()` and written as **whole pixels**, so segmented bars, compass
ticks and scanlines land on device pixels instead of being smeared across two of
them by sub-pixel flex layout.

**Colour.** `--phos-rgb: 65,255,126` is the single accent, per the art
direction — the phosphor belongs to the Pip-Boy and nothing else. Amber
(`#ffb03a`) marks caution, ruby (`#ff4a44`) marks danger, bone (`#d9d2be`) is
for spoken text and hitmarkers. V.A.T.S. swaps `--phos-rgb` wholesale for a cold
`158,232,255` and everything follows.

**Type.** `Bahnschrift` / `DIN Alternate` / `Roboto Condensed` / `Arial Narrow`
for display (condensed geometric sans, wide tracking, uppercase, variable-width
axis at `wdth 82`), `Consolas` / `Lucida Console` for numerals and terminal
text. No web fonts — nothing in this project is downloaded.

**Bars are segmented blocks, never gradients.** Segments that were just *lost*
stay lit in red for 0.42s so a hit is legible even when you were not looking at
the bar.

**Curvature.** Each corner cluster is rotated a few degrees on a shared
`perspective`, so the layout bows outward toward the screen corners as if
projected onto curved glass.

---

## Layout

```
 ┌ toasts (teletype)                              status effects · perf ┐
 │                                                                      │
 │                            [ DANGER ]                                │
 │                          ─ ·   · ─   (crosshair, hitmarkers)         │
 │                        [E] SEARCH FOOTLOCKER                         │
 │                                                                      │
 │                          speaker / subtitle                          │
 │ doll  RAD ⌒ 430  WG ▮▮▮      compass tape          WEAPON   12 / 96  │
 └      HP ████████ 145/145     LVL 4 ▬▬▬▬▬▬▬             AP ████████  ─┘
```

---

## Events consumed

| Channel | Effect |
|---|---|
| `ui:notify {text, kind, completed?}` | Queued teletype toast. Kinds: `info` `xp` `quest` `discovery` `warning` `danger` `item`. `completed: true` adds the strikethrough sweep. |
| `ui:subtitle {text, ms, speaker}` | Centred subtitle above the compass; queued if one is already up. |
| `ui:prompt {text, key, icon\|kind}` | Interaction prompt. Icon is inferred from the text when not given. |
| `ui:promptClear` | Hides the prompt. |
| `world:discovered {locationId, label}` | Big centred banner, a `discovery` toast, and the matching compass marker switches to the discovered style. |
| `world:lootOpened {container}` | `item` toast. |
| `player:damaged {amount, limb, source, position?}` | Directional arc pointing at the source (uses `position`, `origin`, `source.position` or `source.root.position` when available). |
| `player:limbCrippled {limb}` | Full-screen `LEFT LEG CRIPPLED` alert, `danger` toast, limb goes red and flashes. |
| `player:died {source}` | Death screen. |
| `player:rads {rads, delta}` | Kicks the radiation needle. |
| `player:xp {amount, reason}` | `xp` toast. |
| `player:levelUp {level}` | Flourish, XP bar flash, then the allocation panel 2.6s later. |
| `player:stance {crouching}` | Forces an immediate stealth re-poll. |
| `combat:fire` | Crosshair bloom kick, ammo refresh. |
| `combat:hit {limb, crit, damage}` | Hitmarker (distinct for crits and headshots) + floating damage number. |
| `combat:kill {entity}` | Kill hitmarker, `TARGET DOWN` tag, `info` toast. |
| `combat:reload {weapon, phase, duration}` | `RELOADING` tag plus a bar that runs for exactly `duration` seconds. |
| `game:reloaded` | Dismisses the death screen (see the `[R]` handshake below). |
| `player:respawned {capsLost}` | `warning` toast for the caps the death cost you. |
| `combat:weaponChanged` | Weapon readout refresh. |
| `inventory:changed` | Weapon/reserve refresh. |
| `ai:stealthState {level, meter}` | The one detection channel (CONTRACTS §4). `level` drives the readout, `meter` (0..1) fills the ramp under it, and `danger`/`detected` is what turns compass enemy markers red. |
| `pipboy:opened` / `pipboy:closed` | HUD fades out / back in. |
| `dialogue:opened` / `dialogue:closed` | Crosshair hides / returns. |
| `vats:enter` / `vats:exit` | V.A.T.S. grade; the AP block scales up and becomes the focal element. |
| `engine:quality` | Re-syncs the settings overlay. |

Everything is optional. `world`, `combat`, `entities`, `audio` and `player`
services are all probed with `ctx.get()` and every read is guarded — the HUD
runs correctly with none of them online.

## Events emitted

| Channel | When |
|---|---|
| `player:freeze {frozen}` | Death screen, level-up panel — so the player controller stops without the HUD reaching into it. |
| `game:reload` | `R` on the death screen. The screen does **not** clear on the keypress; it prints `RESTORING...` and waits for core's `game:reloaded`, so it can never dismiss on a request nothing handled. |

---

## Service — `ctx.get('hud')`

```js
notify(text, kind = 'info', opts?)      // opts.completed → strikethrough
showSubtitle(text, ms = 3200, speaker = '')
showDiscovery(label)
setCrosshair(state)                     // 'default' | 'hidden' | 'ads' | 'interact'
setPrompt(text, key = 'E', icon = null) // icon: container|door|npc|corpse|terminal|loot
clearPrompt()
setStealthState(level, meter?)          // 'hidden'|'caution'|'danger'|'detected'|null
                                        // ENTITIES normally drives this via ai:stealthState;
                                        // this is for scripted set-pieces
setVisible(bool)
showDeathScreen(source?)
hideDeathScreen()
showDamageDirection(deg)                // 0 = dead ahead, +90 = right
compass: {
  addMarker({ id, position, kind, label }),   // kind: landmark|discovered|quest|enemy
  removeMarker(id),
  clear(),
}
get isDead(): boolean
```

The compass seeds itself from `world.landmarks` at boot and re-scans
`entities.hostilesNear()` at 5Hz for enemy markers, so most consumers never need
`addMarker` — it is there for quest objectives and one-off pings. Whether an
enemy marker reads as *aware* comes from `ai:stealthState`, not from per-entity
fields, because the `Entity` contract does not define any.

---

## Keys

| Key | Action |
|---|---|
| `O` | Quality / settings overlay |
| `P` | Performance readout (FPS, draw calls, triangles, HUD ms, HUD peak ms) |
| `R` | Reload, on the death screen only |
| `W`/`S`, `A`/`D`, `Enter`, `Esc` | Level-up panel navigation, assign, confirm, cancel |
| `1` `2` `3` | Quality low / medium / high, while the settings overlay is open |

---

## `window.__hudDebug__`

Every state can be forced without playing the game.

```js
__hudDebug__.demo()               // one call: the most information-dense state
__hudDebug__.health(0.14)         // ratio
__hudDebug__.heal()
__hudDebug__.cripple('leftLeg')
__hudDebug__.rads(420)  .weight(214)  .ap(0.15)  .xp(0.62)
__hudDebug__.stealth('detected', 0.9)   // mirrors ai:stealthState { level, meter }
__hudDebug__.reload()                   // full [R] handshake: game:reload -> game:reloaded
__hudDebug__.reloadDemo(2.4)            // runs the weapon reload bar for N seconds
__hudDebug__.notify(text, kind)   .notifyAll()   .questDone(text)
__hudDebug__.prompt(text, key)    .clearPrompt()
__hudDebug__.subtitle(text, speaker, ms)         .discover('PROSPECT DINER')
__hudDebug__.hit('crit'|'head'|'')  .kill()  .damage(-120)
__hudDebug__.markers()            // populate the compass
__hudDebug__.levelUp()  .levelPanel()  .closeLevelPanel()
__hudDebug__.death('FERAL GHOUL')  .hideDeath()
__hudDebug__.settings(true)  .perf(true)  .vats(true)  .visible(false)  .scanlines(false)
```

---

## Performance

Measured on the production build at 1600x900 on hardware GL with the full demo
state up (492 nodes): **0.045 ms per frame** in a 600-frame isolation loop, and
**0.44 ms rolling / 1.50 ms peak** in the live frame alongside every other
module, against a 0.6 ms budget. Zero draw calls, zero triangles, zero textures
added to the renderer.

Re-measure any time with `__hudDebug__.perf(true)` (or `P`) — the readout shows
rolling and peak HUD milliseconds alongside FPS and draw calls.

The rules that keep it there:

- **Text nodes are written only when their value changes** (`Text` in `dom.js`).
  Same for class flags (`Flag`) and bar segments (`SegBar` touches only the
  segments that crossed the threshold).
- **Continuous motion is `transform` and `opacity` only.** The compass tape is a
  single `translate3d` per frame; markers, crosshair blades, damage numbers and
  the radiation needle are the same. Nothing writes a layout-affecting property
  per frame.
- **No forced synchronous layout *or* style flush.** Restarting a CSS animation
  normally means `void node.offsetWidth` (lays out the whole document) or
  `node.getAnimations()` (resolves style for the whole document). In a page
  this size either one costs tens of milliseconds, and with hitmarkers firing
  per bullet it showed up as a **57 ms** HUD frame spike. `replay()` instead
  toggles an `atf-alt` class that switches `animation-name` between two
  identical keyframe sets (`atf-hit-a` / `atf-hit-b`, emitted from one body in
  `style.js`). Changing the name restarts the animation with zero forced work.
  Peak HUD frame time went 57.5 ms → 1.5 ms.
- **The only layout *reads* are in `resize()`.**
- **Polling is throttled**: weapon readout 4Hz, hostile scan 5Hz, status
  effects 2Hz. Nothing else asks another service anything.
- **No per-frame allocation.** Vectors, marker records and the damage-number,
  arc and hitmarker pools are all allocated once.
- Animation is driven from `ctx.time.rawDt`, never `dt` — V.A.T.S. time dilation
  must not slow the interface.

---

## Contract dependencies — all settled

Everything the HUD once probed for is now pinned in `CONTRACTS.md` §4, and the
defensive code has been deleted:

| Was guessed at | Now |
|---|---|
| four detection channels + six awareness fields | `ai:stealthState { level, meter }`, one listener |
| ~5 field-name variants per weapon field | the exact `WeaponInstance` shape |
| `currentSpread()` radians-or-degrees heuristic | radians, half-angle, documented |
| `combat:reload` duration guessed at 2.2 s | `duration` on the event |
| `player.special` / `player.skills` written directly | `state.allocate(kind, key, n)` |
| `game:reload` emitted into the void | core respawns and answers `game:reloaded` |
| teletype tick played into a missing id | AUDIO ships `ui_type` |

Still worth knowing, not blocking:

- **WORLD** — `landmarks` is read once at HUD boot. Landmarks registered later
  need `ctx.get('hud').compass.addMarker(...)`, or emit `world:discovered` and
  I will pick them up.
- **DIALOGUE / STORY** — quest objectives: `ui:notify {text, kind:'quest',
  completed}` for the toast, `hud.compass.addMarker({id, position,
  kind:'quest'})` for the marker.

## Not the HUD: the full-viewport scanline layer

The banding across the sky in the review captures is **not** from this module.
The HUD no longer has any full-screen scanline layer at all — scanlines are
scoped to `.atf-crt` clusters and to the full-screen panels.

The remaining source is DIALOGUE's `div.af-dlg-layer.af-vig.af-scan` at
z-index 820: it spans the whole viewport, its `::after` carries a
`repeating-linear-gradient`, and it stays visible with `opacity: 1` when no
dialogue is open. Hiding just that element leaves the viewport completely
clean with the HUD still up. Reproduce with:

```js
document.querySelectorAll('.af-scan').forEach(n => n.style.display = 'none');
```

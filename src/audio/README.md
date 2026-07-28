# AUDIO — ATOMFALL

**There are no audio files in this project and there never will be.** Every
sound you hear is built at runtime out of oscillators, three shared noise
buffers, biquad filters, waveshapers and five procedurally generated impulse
responses. This directory is a synthesiser, not a sample player.

The module never throws into boot and never blocks it. If the browser has no
Web Audio, or the player never clicks, everything here sits silent and the game
runs exactly as it did before.

---

## Contents

| Path | What it is |
|---|---|
| `AudioModule.js` | Entry point. Event wiring, service, listener, occlusion, debug hooks. |
| `synth/AudioEngine.js` | Mixer, bus tree, voice pool, patch registry, reverb, muffling. |
| `synth/Voice.js` | One playing sound. Node factories that self-schedule and self-clean. |
| `synth/buffers.js` | Noise buffers, impulse-response generator, waveshaper curves. |
| `synth/rng.js` | Seeded RNG and numeric helpers. |
| `library/common.js` | The shared layer primitives: `burst`, `tone`, `click`, `metalModes`, `scatter`, `whoosh`, `formantVoice`. |
| `library/*.js` | ~95 layered patches, grouped by domain. |
| `systems/Geiger.js` | Poisson click train. |
| `systems/Ambience.js` | Cross-fading ambient bed + sparse world events. |
| `systems/CombatMusic.js` | Threat-driven drone score. |
| `radio/*` | AM chain, 1950s dance band, DJ, station logic. |
| `audition.html` | Dev tool — one button per sound. See "Auditioning" below. |

---

## Design notes

**Layering is the whole trick.** A gunshot is not one sound, it is six that
happen at once with different time constants: a 3ms transient, a pitch-swept
body thump, a filtered noise blast, a mid "honk" around 500Hz that carries the
loudness, a brown-noise tail routed into the reverb, and one or two discrete
reflections coming back off the wasteland. Then the action cycles 28ms later.
Remove any one layer and it collapses into a pop.

**Nothing repeats.** Every impact, footstep, reload click and creature
vocalisation rolls its own pitch, level, decay, grain count and grain timing.
Footstep stance changes the *spectrum* (crouching takes the top two octaves off
and leaves the cloth layer in) rather than just the fader.

**Ambient beds run their noise buffers at different playback rates** (0.61,
0.83, 1.0, 1.19) with filters modulated by slow LFOs at incommensurate rates
(0.019, 0.031, 0.043, 0.071, 0.097 Hz). The 3-second source buffer never lines
up with itself again inside a session, so the loop is inaudible.

**Silence is a feature.** Exploration is mostly wind and a distant creak. That
is what makes the Geiger counter land when the ground starts getting hot.

---

## Signal flow

```
                        ┌─ ui ───────────────────────────┐
                        ├─ tinnitus ─────────────────────┤
  sfx ─┐                │                                ▼
  amb ─┤                │                          ┌──────────┐   ┌─────────┐
  mus ─┼─> worldSum ─> muffleLP ─> lowShelf ──────>│  master  │──>│ limiter │──> out
  rad ─┤       ▲                                   └──────────┘   └─────────┘
       │       │
       └─ reverb send ─> convolver A/B (cross-fading) ─┘
```

- **Muffling** (power armour, underwater, post-explosion deafness) closes
  `muffleLP` from 21kHz down to ~360Hz and lifts a low shelf. It deliberately
  bypasses the **ui** bus — the Pip-Boy is strapped to your arm; it does not go
  quiet when a grenade goes off. The tinnitus ring also bypasses it, so it cuts
  through the deafness it is describing.
- **Reverb** is a convolver pair so environments cross-fade without a click.
  IRs are generated at unlock, one per tick, from decaying noise with a
  time-varying lowpass plus discrete early reflections.

### Buses

| Bus | Default | Contents |
|---|---|---|
| `master` | 0.90 | everything |
| `sfx` | 1.00 | weapons, impacts, footsteps, creatures, Geiger, foley |
| `ambience` | 0.85 | wind/rumble/night beds, distant world events |
| `music` | 0.62 | combat drone, exploration pad |
| `ui` | 0.85 | Pip-Boy, VATS, level-up, player pain, tinnitus |
| `radio` | 0.80 | the AM receiver |

`setBusVolume` sets the player's choice; `duck(bus, amount)` is a temporary
ride (VATS, dialogue, radio-over-music) applied on top so ducking can never
overwrite a preference.

### Reverb environments

`wasteland` · `interior` · `duct` · `cave` · `room`

Selected automatically from the biome by `AmbienceSystem.refresh()`, or forced
with `audio.setEnvironment(id)`.

---

## Sound ids

Fire any of these with `window.__audioDebug__('<id>')`.

### Weapons
`weapon.pistol` · `weapon.shotgun` · `weapon.rifle` · `weapon.assaultRifle` ·
`weapon.smg` · `weapon.suppressed` · `weapon.laser` · `weapon.plasma` ·
`weapon.throw` · `weapon.minigun.spinup` · `weapon.minigun.loop` ·
`weapon.minigun.spindown` · `weapon.melee.swing` · `weapon.melee.impact`
(`opts.surface`: `flesh|metal|wood`) · `weapon.dryfire` · `weapon.jam` ·
`weapon.draw` · `weapon.holster`

`weapon.minigun.loop` is a sustained voice: an impulse-train LFO gating
band-limited noise at ~28 rounds/sec over a continuous roar and a barrel sub.
`AudioModule` starts it on the first `combat:fire` and spins it down 220ms
after the last one.

### Reload mechanics
`reload.magRelease` · `reload.magOut` · `reload.magIn` · `reload.bolt` ·
`reload.chargingHandle` · `reload.shellInsert` · `reload.pump` ·
`reload.cylinder` · `reload.generic`

All built from one primitive — a struck bar with 3-4 resonant modes — at
different pitches, decays and brightnesses, which is what the real thing is.

### Impacts (`opts.caliber`, `opts.crit`, `opts.ricochet`)
`impact.metal` · `impact.concrete` · `impact.wood` · `impact.dirt` ·
`impact.sand` · `impact.glass` · `impact.flesh` · `impact.water` ·
`impact.energy`

`impactIdFor(surface)` maps COMBAT's surface tags (`metal, concrete, stone,
wood, dirt, sand, ash, asphalt, rubble, glass, flesh, water, energy, plasma`)
onto these.

### Footsteps (`opts.intensity`, `opts.powerArmor`, `opts.armour`)
`footstep.dirt` · `footstep.sand` · `footstep.gravel` · `footstep.asphalt` ·
`footstep.metal` · `footstep.wood` · `footstep.rubble` · `footstep.water` ·
`footstep.grass` · `footstep.ash` · `footstep.irradiated` ·
`footstep.concrete` · `footstep.stone`

Plus `player.jump` · `player.land` (`opts.impact`) · `foley.cloth` ·
`foley.armorClank` · `foley.servo`

Intensity comes straight from `player:footstep` — 0.35 crouch, 0.7 walk,
1.0 sprint.

### Creatures
`creature.raider.shout` · `creature.raider.grunt` · `creature.raider.death` ·
`creature.ghoul.shriek` · `creature.ghoul.rasp` · `creature.mutant.roar` ·
`creature.mutant.grunt` · `creature.radroach.chitter` · `creature.dog.snarl` ·
`creature.dog.bark` · `creature.robot.servo` · `creature.robot.hover` ·
`creature.robot.speak` · `creature.robot.alert` · `creature.death.generic` ·
`player.hurt` · `player.death`

All source-filter synthesis: a buzzy glottal source (saw + noise) through three
resonant formants. It sounds not-quite-human, which for a ghoul is correct.

### Geiger
`geiger.click` — 1.5ms of resonant noise. The click is not the point; the
interval is.

### UI
`ui.tab` · `ui.select` · `ui.back` · `ui.toggle` · `ui.error` · `ui.key` ·
`ui.crtOn` · `ui.crtOff` · `ui.pipboyHum` · `ui.levelUp` · `ui.xp` ·
`ui.quest` · `ui.notify` · `ui.discover` · `ui.hitmarker` (`opts.crit`) ·
`ui.vatsEnter` · `ui.vatsExit` · `ui.vatsQueue` · `ui.vatsShot` ·
`ui_type` (alias HUD's typewriter uses)

`ui.crtOn` is a mains thunk, a degauss shudder, a flyback whine settling on
7.81kHz, and static clearing. `ui.vatsEnter` is a bandpass dragged down two and
a half octaves, a collapsing sawtooth, a reverse swell, and a thunk of time
stopping.

### World
Ambient beds (sustained, `opts.duration`, level ridden via `voice.dest.gain`):
`amb.wind` (`opts.intensity`, `opts.altitude`) · `amb.rumble` ·
`amb.interior` · `amb.night` · `amb.flies` · `amb.static` · `world.radStorm`

One-shots: `world.creak` · `world.collapse` · `world.tarp` · `world.bell` ·
`world.thunder` (`opts.close`) · `world.debris` · `world.crow` ·
`world.interact` · `world.lootOpen` · `world.carrier.up` ·
`world.carrier.down`

### Combat / score
`combat.explosion` (`opts.size`) · `combat.explosion.distant` ·
`combat.tinnitus` (`opts.duration`) · `music.combatBed` · `music.wasteland`

---

## The radio

Three stations on one receiver, all through the same AM chain: highpass 310Hz,
lowpass ~3.4kHz with carrier drift, a presence peak at 1.75kHz, a valve
saturation stage, a hard limiter, an always-present hiss/crackle bed, 60Hz
carrier hum, and random fades and dropouts.

| # | id | Label | What it is |
|---|---|---|---|
| 0 | `atom-radio` | ATOM RADIO 101.5 | Music + DJ. |
| 1 | `emergency` | EMERGENCY BROADCAST 1240 | Two-tone attention signal, Morse ident (`ebs de kt7`), a five-digit numbers-station message, then dead-air carrier hum. Loops. |
| 2 | `distress` | UNKNOWN BEACON 88.7 | Morse SOS, a recorded plea naming a real landmark from the `world` service, then static. Loops. Drops a compass marker if HUD is up. |

### The band

`radio/Band.js` is a lookahead sequencer that renders one bar at a time.
Every instrument is a synth pretending to be an acoustic one:

- **upright bass** — triangle with a 45ms pitch drop, a sine sub, and a finger
  click; walks root / chord-tone / chromatic approach into the next bar
- **brushed kit** — a swish that swells across each beat, a ride built from
  four high-Q metal modes plus a stick attack, hi-hat on 2 and 4, a feathered kick
- **piano** — five inharmonic partials plus a felt-hammer transient, playing
  rootless voicings on Charleston-ish offbeats
- **muted trumpet** — sawtooth through a harmon-mute resonance at 1.65kHz, with
  a pitch scoop into each note and vibrato that arrives late, the way players do it
- **crooner** — formant-filtered saw with portamento between notes, rotating
  vowels, and late vibrato

Forms in `radio/theory.js`: twelve-bar blues, a ii-V-I crooner ballad, an AABA
standard with a bridge to the subdominant, and a jump blues. Tempo, key,
melodic contour and arrangement are seeded per track, so a track sounds the
same from its first bar to its last. Swing is 0.60-0.66.

Titles and artists are invented period pastiche (*Nobody Waltzes Anymore*,
The Atomic Aces). Nothing trademarked appears anywhere.

### The DJ

**Rusty Rhodes**, broadcasting from the top of the old Kettleman grain
elevator. Between tracks he back-announces, idents, reads the news, and
introduces the next record.

The news is generated from `ctx.state`: your kill count, how many locations
you have discovered, any faction standing past ±35, your rad level, your level,
and the weather. Play differently and the radio says different things.

Delivery is `speechSynthesis` when the browser exposes it (guarded on every
access — missing in headless Chrome, empty on first call in Firefox, silently
dead on some Linux builds), otherwise a vocoded syllable train derived from the
line's own word and punctuation structure, complete with declining sentence
contour and pauses at commas. Either way the actual line goes out on
`ui:subtitle`, so the writing works regardless.

---

## Service

`ctx.provide('audio', …)`:

```js
const audio = ctx.get('audio');

audio.play(id, opts)                 // -> Voice | null
audio.playAt(id, position, opts)     // spatialised (HRTF, distance, occlusion)
audio.stop(id, fade, opts)           // stops every live voice of that id
audio.stopAll(fade)

audio.setAmbience(id)                // 'wasteland' 'ruins' 'interior' 'metro'
                                     // 'cave' 'night' 'storm' 'silence' | null = auto
audio.setEnvironment(id)             // reverb space, see above
audio.setListener(camera)            // override the camera driving the listener
audio.setMuffled(0..1)
audio.deafen(amount, seconds)
audio.setPowerArmor(bool)            // adds servo/hydraulic layers + a muffle floor

audio.setMasterVolume(v)
audio.setBusVolume(bus, v)           // master sfx ambience music ui radio
audio.getBusVolume(bus)
audio.duck(bus, amount, tau)

audio.geiger.setField(0..1)          // local radiation field
audio.geiger.setDose(0..1)           // accumulated rads
audio.geiger.pulse(amount)
audio.geiger.setEnabled(bool)
audio.geiger.rate()                  // clicks/sec

audio.music.setEnabled(bool)
audio.music.threat()                 // 0..1
audio.music.bump(amount)

audio.radio.on() / off() / toggle() / next() / prev()
audio.radio.select(idOrIndex)
audio.radio.isOn() / currentStation() / stations

audio.ids()                          // every registered sound id
audio.isReady()                      // context exists AND is running
```

Common `opts`: `volume`, `delay`, `pan` (non-spatial), `position`, `reverb`,
`refDistance`, `rolloff`, `maxAudible`, `priority`, `bus`, `duration`
(sustained patches), plus patch-specific keys documented above.

`opts.id` tags a voice with your own handle so `stop(yourId)` stops exactly the
one you started. Ambient beds are flagged internally as protected: playing
`amb.rumble` yourself and later calling `stop('amb.rumble')` stops *your* voice
and leaves the world's ambience alone. `stop(id, fade, { force: true })`
overrides that.

`audio.radio.stations` entries carry `{ id, name, label, desc, blurb, freq,
quality }` — `name`/`desc`/numeric `freq` are what PIPBOY's dial reads.
`audio.radio.select(idOrIndex)` tunes directly; `stationIndex()` returns the
tuned index or `-1` when the set is off.

---

## Events consumed

**Player** — `player:footstep` `player:jump` `player:land` `player:stance`
`player:damaged` `player:died` `player:rads` `player:levelUp` `player:xp`
`player:limbCrippled`

**Combat** — `combat:fire` `combat:hit` `combat:impact` `combat:kill`
`combat:reload` `combat:weaponChanged` `combat:explosion` `combat:dryFire`
`combat:jam` `combat:fireMode` `combat:brass`

**Entities / AI** — `ai:alert` `ai:ghoulRise` `ai:detection` `ai:stealthState`
`npc:fire` `npc:melee` `npc:reload` `entity:damaged` `entity:dismembered`

**VATS** — `vats:enter` `vats:exit` `vats:queued` `vats:shotResolved`
`vats:killcam`

**World** — `world:discovered` `world:weather` `world:timeOfDay`
`world:interact` `world:lootOpened`

**UI** — `ui:notify` `pipboy:opened` `pipboy:closed` `dialogue:opened`
`dialogue:closed` `dialogue:choice`

**Engine** — `game:started` `engine:quality`

## Events emitted

`ui:subtitle` (DJ lines, EBS and distress transmissions) ·
`ui:notify` (station changes, beacon triangulation) ·
`audio:ready` (once, when the context is live)

---

## Spatialisation

`playAt` builds a `PannerNode` with `panningModel: 'HRTF'`, inverse distance
rolloff, and optional cones. The listener position and orientation are pushed
every frame in `lateUpdate` from the camera's world matrix (Three looks down
-Z, so forward is the negated third basis column), with a 20ms ramp so fast
turns do not zipper.

**Occlusion** uses `ctx.collision.hasLineOfSight`. Blocked voices get a lowpass
closing toward ~590Hz and a 45% level cut, ramped over 80ms. The test is
amortised — four voices re-checked per frame, which is indistinguishable from
all of them and costs nothing.

Sounds beyond `maxAudible` (default 160m, 900m for explosions, 5km for thunder)
are never created at all.

---

## Performance

- Noise buffers (white / pink / brown / crackle / velvet) and all five impulse
  responses are generated **once** at unlock. No `AudioBuffer` is ever allocated
  per shot — a gunshot creates `AudioBufferSourceNode`s pointing at a shared
  buffer.
- Waveshaper curves and `PeriodicWave`s are cached by key on the engine.
- Voice cap **24** on the `sfx` bus with priority-based stealing (ambience,
  music and radio are exempt and live in their own pools). Stolen voices are
  flagged so they stop counting immediately — the cap holds at exactly 24 even
  when 100 sounds are requested in a single frame.
- Dead voices are swept and fully disconnected every frame. Every oscillator and
  buffer source is created through `Voice`, which schedules its `stop()` at
  creation time; nothing can be left running.
- `engine:quality` drops the cap to 20 (medium) / 14 (low).
- The radio bypasses the voice pool entirely (`radio/patchlet.js`), so a busy
  band can never starve gunfire of voices. Radio nodes clean themselves up on
  the source's `ended` event.

---

## Autoplay policy

`AudioContext` is created lazily on the first real user gesture
(`pointerdown`/`mousedown`/`keydown`/`touchstart`/`click`) or on `game:started`,
whichever comes first, and the listeners are removed once it succeeds. Impulse
responses are then built one per tick in the background; until they land the
wet send is simply silent. If `AudioContext` is unavailable or construction
throws, `engine.failed` latches and every call becomes a no-op returning `null`.

Nothing in this module throws into `init` or `update`.

---

## Debugging

```js
__audioDebug__('weapon.shotgun')      // fire any sound
__audioDebug__('impact.metal', { caliber: 'heavy', ricochet: 1 })
__audioDebug__.list()                 // every id
__audioDebug__.all(0.9)               // audition the entire library in sequence
__audioDebug__.all(0.9, 'reload')     // ...filtered

__audioDebug__.radio()                // FORCE THE RADIO ON
__audioDebug__.radio(1)               // ...on station 1
__audioDebug__.station(2)             // switch station
__audioDebug__.stations()
__audioDebug__.radioOff()

__audioDebug__.geiger(25)             // force 25 clicks/sec; no arg releases
__audioDebug__.muffle(0.8)            // power-armour / underwater
__audioDebug__.deafen(0.9)            // explosion deafness + tinnitus
__audioDebug__.ambience('storm')      // force a bed
__audioDebug__.env('duct')            // force a reverb space
__audioDebug__.threat(1)              // push the combat score
__audioDebug__.volume(0.5)
__audioDebug__.bus('radio', 1)
__audioDebug__.voices()               // live voice count
__audioDebug__.engine                 // the AudioEngine itself
```

The context is suspended until the page has been clicked once; `__audioDebug__`
resumes it for you and warns if it cannot.

### Auditioning

`src/audio/audition.html` is a standalone dev page with one button per sound,
station switches, reverb-space and ambience-bed pickers, and live master /
muffle / Geiger sliders. Open `http://localhost:5173/src/audio/audition.html`
and click once to engage. It is not part of the production build.

---

## What this module needs from others

Everything below is **optional** — each is guarded and the module runs without
it. These are quality wins, not requirements.

- **WORLD** — already consumed: `surfaceAt`, `biomeAt`, `heightAt`, `isSafe`,
  `landmarks`. Two asks:
  1. an **indoor / enclosed** signal (a flag on `biomeAt`, or `world.isIndoors(x,z)`).
     Right now enclosure is inferred from biome substrings (`metro`, `cave`,
     `vault`, `interior`), which drives both the ambient bed and the reverb space.
  2. `world:weather` currently only reaches us on change — an initial emit at
     boot, or a `world.weather` getter, would let the bed start correct rather
     than defaulting to clear.
- **COMBAT** — reload phases are mapped from `Animations.js` (`start`, `magOut`,
  `magIn`, `boltRelease`, `boltOpen`, `boltClose`, `coverOpen`, `coverClose`,
  `eject`, `draw`, `ready`). Any **new** phase name logs one `console.info` and
  plays nothing; ping me and I will add it. A `pump` phase for the shotgun would
  let me use the (already written) `reload.pump`.
- **ENTITIES** — an event when an NPC starts a *melee wind-up* rather than at
  the moment of contact would let me lead the swing. A per-archetype `voice`
  tag on the def (`human|ghoul|mutant|dog|vermin|robot`) would be more robust
  than my regex over `defId`.
- **Player controller (core)** — a power-armour flag. I currently look for a
  `powerArmor` / `power_armor` state flag and expose `audio.setPowerArmor(v)`;
  whoever owns that state just needs to call it, or set the flag.
- **PIPBOY** — the Pip-Boy radio tab should drive `audio.radio.*` directly; the
  full station list, labels and blurbs are on `audio.radio.stations`. UI clicks
  can use `audio.play('ui.tab')`, `'ui.select'`, `'ui.back'`, `'ui.toggle'`,
  `'ui.key'`.
- **HUD** — `ui:subtitle` carries DJ dialogue, emergency broadcasts and the
  distress beacon. If HUD renders it, the radio's writing lands even when
  `speechSynthesis` is unavailable.
- **Core** — no changes needed. The manifest entry already exists.

import * as THREE from 'three';

import { AudioEngine } from './synth/AudioEngine.js';
import { registerWeapons } from './library/weapons.js';
import { registerReload } from './library/reload.js';
import { registerImpacts, impactIdFor } from './library/impacts.js';
import { registerFootsteps, surfaceKey } from './library/footsteps.js';
import { registerCreatures } from './library/creatures.js';
import { registerUi } from './library/ui.js';
import { registerWorld } from './library/world.js';
import { registerMusic } from './library/music.js';
import { GeigerCounter } from './systems/Geiger.js';
import { AmbienceSystem } from './systems/Ambience.js';
import { CombatMusic } from './systems/CombatMusic.js';
import { RadioSystem } from './radio/RadioSystem.js';
import { clamp, rand, chance } from './synth/rng.js';

/**
 * Weapon -> patch. Matched against `${id} ${class}` from COMBAT's `describe()`,
 * which today yields e.g. "huntingRifle rifle" / "minigun heavy". Written as
 * patterns rather than a lookup table so a weapon COMBAT adds later still
 * lands on something sensible instead of on a pistol.
 */
function weaponPatch(w) {
  const s = `${w && (w.id || w.defId || w.name) ? (w.id || w.defId || w.name) : ''} ${w && (w.class || w.weaponClass || w.type) ? (w.class || w.weaponClass || w.type) : ''}`.toLowerCase();
  if (/minigun|gatling|chaingun/.test(s)) return 'weapon.minigun';
  if (/shotgun|scatter|boomstick/.test(s)) return 'weapon.shotgun';
  if (/thrown|grenade|molotov|throw|frag/.test(s)) return 'weapon.throw';
  if (/suppress|silen/.test(s)) return 'weapon.suppressed';
  if (/plasma|alien/.test(s)) return 'weapon.plasma';
  if (/laser|gauss|energy/.test(s)) return 'weapon.laser';
  if (/assault|carbine|automatic/.test(s)) return 'weapon.assaultRifle';
  if (/smg|submachine/.test(s)) return 'weapon.smg';
  if (/sniper|hunting|lever|bolt|marksman|rifle/.test(s)) return 'weapon.rifle';
  if (/melee|unarmed|bat\b|knife|blade|sledge|machete|axe|knuckle|club|wrench|spear/.test(s)) return 'weapon.melee.swing';
  if (/pistol|revolver|handgun|10mm|pipe/.test(s)) return 'weapon.pistol';
  return 'weapon.pistol';
}

/**
 * Reload phases. The left-hand keys are COMBAT's animation event names,
 * lowercased and stripped of punctuation. `null` means "this phase is real but
 * makes no noise" — important, because falling through to a full generic
 * reload on an unrecognised phase would sound like a second gun.
 */
const RELOAD_PHASES = {
  start: 'reload.magRelease',
  begin: 'reload.magRelease',
  magrelease: 'reload.magRelease',
  magout: 'reload.magOut',
  eject: 'reload.magOut',
  out: 'reload.magOut',
  magin: 'reload.magIn',
  in: 'reload.magIn',
  boltrelease: 'reload.bolt',
  boltclose: 'reload.bolt',
  boltopen: 'reload.chargingHandle',
  charge: 'reload.chargingHandle',
  charginghandle: 'reload.chargingHandle',
  rack: 'reload.chargingHandle',
  coveropen: 'reload.magRelease',
  coverclose: 'reload.magIn',
  insert: 'reload.shellInsert',
  shell: 'reload.shellInsert',
  load: 'reload.shellInsert',
  pump: 'reload.pump',
  cylinder: 'reload.cylinder',
  draw: 'weapon.draw',
  ready: null,
  end: null,
  done: null,
  finish: null,
  complete: null,
};

/**
 * Creature voice sets, keyed loosely so an archetype ENTITIES adds later still
 * makes a noise. Order matters — 'raider_brawler' has to match before 'raider'
 * would, and it does, because both land on the same set.
 */
const VOX_SETS = {
  human: { alert: 'creature.raider.shout', idle: 'creature.raider.grunt', pain: 'creature.raider.grunt', death: 'creature.raider.death' },
  ghoul: { alert: 'creature.ghoul.shriek', idle: 'creature.ghoul.rasp', pain: 'creature.ghoul.shriek', death: 'creature.ghoul.shriek' },
  mutant: { alert: 'creature.mutant.roar', idle: 'creature.mutant.grunt', pain: 'creature.mutant.grunt', death: 'creature.mutant.roar' },
  vermin: { alert: 'creature.radroach.chitter', idle: 'creature.radroach.chitter', pain: 'creature.radroach.chitter', death: 'creature.radroach.chitter' },
  dog: { alert: 'creature.dog.bark', idle: 'creature.dog.snarl', pain: 'creature.dog.bark', death: 'creature.dog.snarl' },
  robot: { alert: 'creature.robot.alert', idle: 'creature.robot.speak', pain: 'creature.robot.servo', death: 'creature.robot.alert' },
  generic: { alert: 'creature.raider.shout', idle: 'creature.raider.grunt', pain: 'creature.raider.grunt', death: 'creature.death.generic' },
};

function voxSet(entity) {
  const s = `${entity && (entity.defId || entity.id) ? (entity.defId || entity.id) : ''} ${entity && entity.faction ? entity.faction : ''}`.toLowerCase();
  if (/ghoul|feral/.test(s)) return VOX_SETS.ghoul;
  if (/brute|mutant|behemoth|super/.test(s)) return VOX_SETS.mutant;
  if (/mongrel|dog|hound|wolf/.test(s)) return VOX_SETS.dog;
  if (/roach|insect|bug|mole|rat/.test(s)) return VOX_SETS.vermin;
  if (/eyebot|turret|robot|sentry|protect|handy|assaultron/.test(s)) return VOX_SETS.robot;
  if (/raider|settler|trader|human|brotherhood|enclave|merc|gunner/.test(s)) return VOX_SETS.human;
  return VOX_SETS.generic;
}

const voxFor = (entity, kind) => voxSet(entity)[kind] || VOX_SETS.generic[kind];

/** NPC weapons come through as a calibre tag, not a weapon def. */
function npcWeaponPatch(caliber, energy) {
  if (energy) return 'weapon.laser';
  const s = String(caliber || 'small').toLowerCase();
  if (/shot|pellet|buck/.test(s)) return 'weapon.shotgun';
  if (/heavy|rifle|large|magnum|\.308|556/.test(s)) return 'weapon.rifle';
  if (/auto|smg/.test(s)) return 'weapon.smg';
  return 'weapon.pistol';
}

/**
 * ATOMFALL — AUDIO
 *
 * Every sound in this game is generated at runtime by the Web Audio API. There
 * are no audio files and there never will be. What arrives at the speakers is
 * oscillators, three noise buffers, biquad filters, five procedurally built
 * impulse responses, and a great deal of layering.
 *
 * The module owns:
 *   - the mixer and voice pool               (synth/AudioEngine)
 *   - ~90 layered patches                    (library/*)
 *   - a Poisson-distributed Geiger counter   (systems/Geiger)
 *   - an adaptive ambient bed                (systems/Ambience)
 *   - a drone-based combat score             (systems/CombatMusic)
 *   - a 1950s dance band on a broken AM set  (radio/*)
 *
 * It never throws into the boot sequence and never blocks it. If the browser
 * has no Web Audio, or the user never gestures, the whole thing sits silent and
 * the game runs exactly as before.
 */
export class AudioModule {
  constructor() {
    this.name = 'audio';
    this.label = 'TUNING GALAXY NEWS RADIO';
    this.order = 46;

    this.engine = new AudioEngine({ maxVoices: 24 });
    this.geiger = new GeigerCounter(this.engine);
    this.ambience = new AmbienceSystem(this.engine);
    this.combatMusic = null;
    this.radio = null;

    this._offs = [];
    this._unlocked = false;
    this._gestureBound = false;
    this._deafness = 0;
    this._muffleBase = 0;
    this._powerArmor = false;
    this._worldPoll = 0;
    this._xpThrottle = 0;
    this._minigun = { active: false, loop: null, last: 0 };
    this._lastFootstep = 0;
    this._reloadSeen = new Map();
    this._vats = false;
    this._painThrottle = 0;
    this._idleVoxTimer = rand(6, 14);

    this._camPos = new THREE.Vector3();
    this._probe = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._up = new THREE.Vector3();
  }

  // -------------------------------------------------------------------- boot

  async init(ctx) {
    this.ctx = ctx;

    // Patches are pure data — safe to register before any AudioContext exists.
    try {
      registerWeapons(this.engine);
      registerReload(this.engine);
      registerImpacts(this.engine);
      registerFootsteps(this.engine);
      registerCreatures(this.engine);
      registerUi(this.engine);
      registerWorld(this.engine);
      registerMusic(this.engine);
    } catch (err) {
      console.warn('[audio] patch registration failed; running silent', err);
    }

    this.combatMusic = new CombatMusic(this.engine, ctx);
    this.radio = new RadioSystem(this.engine, ctx);

    this._bindGestures();
    this._wireEvents(ctx);
    this._installDebug();

    ctx.provide('audio', this._service());

    // If the page already has user activation (hot reload, second boot) we can
    // come up immediately; otherwise this is a cheap no-op.
    this._tryUnlock();
  }

  _bindGestures() {
    if (this._gestureBound || typeof window === 'undefined') return;
    this._gestureBound = true;
    const handler = () => this._tryUnlock();
    this._gestureHandler = handler;
    for (const ev of ['pointerdown', 'mousedown', 'keydown', 'touchstart', 'click']) {
      window.addEventListener(ev, handler, { passive: true });
    }
  }

  _releaseGestures() {
    if (!this._gestureHandler || typeof window === 'undefined') return;
    for (const ev of ['pointerdown', 'mousedown', 'keydown', 'touchstart', 'click']) {
      window.removeEventListener(ev, this._gestureHandler);
    }
    this._gestureHandler = null;
  }

  /** @returns {boolean} true once the context exists and is (or can be) running. */
  _tryUnlock() {
    if (this._unlocked) {
      if (this.engine.ac && this.engine.ac.state === 'suspended') this.engine.unlock();
      return this.engine.ready;
    }
    if (this.engine.failed) return false;
    if (!this.engine.unlock()) return false;
    if (!this.engine.ready) return false;
    this._unlocked = true;
    this._releaseGestures();

    // Reverb impulse responses are the only expensive thing we build, and they
    // are built after the context exists, one per tick, so nothing stalls.
    this.engine.buildImpulseResponses().catch(() => {});
    this.engine.setEnvironment('wasteland', 0.01);

    this.engine.occlusionTest = (pos) => this._occlusion(pos);
    this.ambience.start();
    if (this.ctx) this.ctx.bus.emit('audio:ready', { ready: true });
    return true;
  }

  // ------------------------------------------------------------------ events

  _on(channel, fn) {
    this._offs.push(this.ctx.bus.on(channel, (p) => {
      if (!this.engine.ready) return;
      try { fn(p || {}); } catch (err) { this._warn(channel, err); }
    }));
  }

  _warn(channel, err) {
    if (!this._warned) this._warned = new Set();
    if (this._warned.has(channel)) return;
    this._warned.add(channel);
    console.warn(`[audio] handler for "${channel}" failed`, err);
  }

  _wireEvents(ctx) {
    const bus = ctx.bus;
    this._offs.push(bus.on('game:started', () => {
      this._tryUnlock();
      if (this.engine.ready) this.ambience.start();
    }));

    // ------------------------------------------------------------- player
    this._on('player:footstep', (p) => {
      const key = surfaceKey(p.surface);
      const opts = { intensity: p.intensity ?? 0.7, powerArmor: this._powerArmor, volume: 1 };
      if (p.position) this.engine.playAt(`footstep.${key}`, p.position, opts);
      else this.engine.play(`footstep.${key}`, Object.assign(opts, { pan: rand(-0.15, 0.15) }));
      if (this._powerArmor && chance(0.35)) this.engine.play('foley.servo', { volume: 0.5, duration: rand(0.3, 0.5) });
    });

    this._on('player:jump', () => {
      this.engine.play('player.jump', { volume: 0.9, pan: rand(-0.1, 0.1) });
    });

    this._on('player:land', (p) => {
      const world = this.ctx.get('world');
      const pos = p.position || (this.ctx.camera && this.ctx.camera.position);
      const surface = pos && world && world.surfaceAt ? world.surfaceAt(pos.x, pos.z) : 'dirt';
      this.engine.play('player.land', {
        impact: p.impact ?? 0.4, surface: surfaceKey(surface), powerArmor: this._powerArmor,
      });
    });

    this._on('player:stance', () => this.engine.play('foley.cloth', { volume: 0.8 }));

    this._on('player:damaged', (p) => {
      this.engine.play('player.hurt', { amount: p.amount });
      this.combatMusic.bump(0.5);
    });

    this._on('player:died', () => {
      this.engine.play('player.death', {});
      this._deafness = Math.max(this._deafness, 0.55);
      this.combatMusic.setEnabled(false);
      setTimeout(() => { try { this.combatMusic.setEnabled(true); } catch { /* ignore */ } }, 6000);
    });

    this._on('player:rads', (p) => {
      const st = this.ctx.state;
      if (st && st.player) this.geiger.setDose((p.rads ?? st.player.rads) / (st.player.maxRads || 1000));
      if ((p.delta ?? 0) > 0) this.geiger.pulse(clamp(p.delta * 0.4, 0.2, 3));
    });

    this._on('player:levelUp', () => this.engine.play('ui.levelUp', {}));

    this._on('player:xp', () => {
      const now = this.engine.now();
      if (now - this._xpThrottle < 0.12) return;
      this._xpThrottle = now;
      this.engine.play('ui.xp', {});
    });

    this._on('player:limbCrippled', () => {
      this.engine.play('ui.error', { volume: 1.1 });
      this.engine.play('impact.flesh', { volume: 0.7, crit: true });
    });

    // ------------------------------------------------------------- combat
    this._on('combat:fire', (p) => {
      const patch = weaponPatch(p.weapon);
      this.combatMusic.bump(0.28);
      if (patch === 'weapon.minigun') return this._minigunFire(p);
      const volume = clamp(p.loudness ?? 1, 0.2, 1.6) * (p.charged ? 1.15 : 1);
      if (patch === 'weapon.melee.swing') {
        this.engine.play('weapon.melee.swing', { volume });
        return;
      }
      const origin = p.origin;
      const cam = this.ctx.camera && this.ctx.camera.position;
      // COMBAT reuses one scratch vector for `origin`, so never hold onto it.
      const firstPerson = !origin || !cam || origin.distanceTo === undefined
        || origin.distanceTo(cam) < 3;
      if (firstPerson) this.engine.play(patch, { volume, pan: rand(-0.08, 0.08) });
      else this.engine.playAt(patch, { x: origin.x, y: origin.y, z: origin.z }, { volume });
    });

    this._on('combat:dryFire', () => this.engine.play('weapon.dryfire', {}));
    this._on('combat:jam', () => {
      this.engine.play('weapon.jam', {});
      this.engine.play('ui.error', { volume: 0.5 });
    });
    this._on('combat:fireMode', () => this.engine.play('ui.toggle', { volume: 0.7 }));
    this._on('combat:brass', (p) => {
      // Effects already spawns the shell mesh; we only ring it when it lands.
      if (p.bounce > 1) return;
      const opts = { volume: clamp(0.25 + (p.caliber ?? 0.6) * 0.35, 0.15, 0.7) };
      if (p.position) this.engine.playAt('foley.armorClank', { x: p.position.x, y: p.position.y, z: p.position.z }, opts);
      else this.engine.play('foley.armorClank', opts);
    });

    this._on('combat:hit', (p) => {
      // COMBAT emits `combat:impact` for this same shot, which already plays
      // the flesh layer — doubling it just makes mud. Confirmation only, plus
      // an extra gore layer when it was a crit.
      this.engine.play('ui.hitmarker', { crit: !!p.crit, volume: p.limb === 'head' ? 1.15 : 1 });
      if (p.crit) {
        const pos = p.point || (p.entity && p.entity.root && p.entity.root.position);
        if (pos) this.engine.playAt('impact.flesh', pos, { crit: true, caliber: 'heavy', volume: 0.9 });
      }
      this.combatMusic.bump(0.2);
    });

    this._on('combat:impact', (p) => {
      const id = p.energy && p.surface !== 'flesh' ? 'impact.energy' : impactIdFor(p.surface);
      const opts = { caliber: p.caliber, ricochet: p.ricochet ? 0.55 : 0 };
      if (p.point) this.engine.playAt(id, p.point, opts);
      else this.engine.play(id, opts);
    });

    this._on('combat:kill', (p) => {
      const id = voxFor(p.entity, 'death');
      const pos = p.entity && p.entity.root && p.entity.root.position;
      if (pos) this.engine.playAt(id, pos, { volume: 0.95 });
      else this.engine.play(id, { volume: 0.8 });
      this.combatMusic.bump(0.3);
    });

    // ------------------------------------------------------- entities / AI
    this._on('ai:alert', (p) => {
      const pos = p.position || (p.entity && p.entity.root && p.entity.root.position);
      if (pos) this.engine.playAt(voxFor(p.entity, 'alert'), pos, {});
      this.combatMusic.bump(0.6);
    });

    this._on('ai:ghoulRise', (p) => {
      const pos = p.position || (p.entity && p.entity.root && p.entity.root.position);
      if (!pos) return;
      this.engine.playAt('impact.dirt', pos, { volume: 0.8, caliber: 'heavy' });
      this.engine.playAt('creature.ghoul.shriek', pos, { volume: 1, delay: 0.22 });
      this.combatMusic.bump(0.7);
    });

    this._on('ai:detection', (p) => {
      if (p.level === 'danger' && p.previous !== 'danger') {
        const pos = p.entity && p.entity.root && p.entity.root.position;
        if (pos) this.engine.playAt(voxFor(p.entity, 'alert'), pos, { volume: 0.9 });
        this.combatMusic.bump(0.45);
      } else if (p.level === 'caution' && p.previous === 'hidden') {
        const pos = p.entity && p.entity.root && p.entity.root.position;
        if (pos) this.engine.playAt(voxFor(p.entity, 'idle'), pos, { volume: 0.6 });
      }
    });

    this._on('ai:stealthState', (p) => this.combatMusic.setDetection(p.level));

    this._on('npc:fire', (p) => {
      const id = npcWeaponPatch(p.weapon, p.energy);
      const pos = p.origin || (p.entity && p.entity.root && p.entity.root.position);
      if (pos) this.engine.playAt(id, pos, { volume: 0.85 });
      this.combatMusic.bump(0.3);
    });

    this._on('npc:melee', (p) => {
      const pos = p.entity && p.entity.root && p.entity.root.position;
      if (pos) this.engine.playAt('weapon.melee.swing', pos, { volume: 0.9 });
    });

    this._on('npc:reload', (p) => {
      const pos = p.entity && p.entity.root && p.entity.root.position;
      if (pos) this.engine.playAt('reload.generic', pos, { volume: 0.7 });
    });

    this._on('entity:damaged', (p) => {
      const now = this.engine.now();
      if (now - this._painThrottle < 0.35) return;
      this._painThrottle = now;
      const pos = p.entity && p.entity.root && p.entity.root.position;
      if (pos && Math.random() < 0.7) this.engine.playAt(voxFor(p.entity, 'pain'), pos, { volume: 0.7 });
    });

    this._on('entity:dismembered', (p) => {
      const pos = p.position || (p.entity && p.entity.root && p.entity.root.position);
      if (pos) this.engine.playAt('impact.flesh', pos, { volume: 1.2, crit: true, caliber: 'heavy' });
    });

    this._on('vats:killcam', () => this.engine.play('ui.vatsShot', { volume: 1.2 }));

    this._on('combat:reload', (p) => {
      const phase = String(p.phase ?? '').toLowerCase().replace(/[^a-z]/g, '');
      if (phase && phase in RELOAD_PHASES) {
        const id = RELOAD_PHASES[phase];
        if (id) this.engine.play(id, {});
        return;
      }
      if (phase) {
        // A phase we do not recognise: better silent than a second gun.
        this._warnPhaseOnce(phase);
        return;
      }
      // No phase data at all — play one plausible full reload per attempt.
      const key = `${(p.weapon && (p.weapon.id || p.weapon.name)) || 'w'}`;
      const now = this.engine.now();
      if ((this._reloadSeen.get(key) ?? -9) > now - 1.4) return;
      this._reloadSeen.set(key, now);
      this.engine.play('reload.generic', {});
    });

    this._on('combat:weaponChanged', () => this.engine.play('weapon.draw', {}));

    this._on('combat:explosion', (p) => {
      const size = clamp((p.radius ?? 6) / 6, 0.6, 2.2);
      const cam = this.ctx.camera && this.ctx.camera.position;
      let dist = 40;
      if (p.position && cam && p.position.distanceTo) dist = p.position.distanceTo(cam);
      if (p.position) this.engine.playAt('combat.explosion', p.position, { size, volume: 1 });
      else this.engine.play('combat.explosion', { size });
      this.combatMusic.bump(0.7);

      // Concussion: close blasts take your hearing for a few seconds.
      if (dist < 16) {
        const amount = clamp(1 - dist / 16, 0, 1);
        this._deafness = Math.max(this._deafness, 0.35 + amount * 0.6);
        this.engine.play('combat.tinnitus', { volume: 0.5 + amount * 0.9, duration: 4 + amount * 5 });
      }
    });

    // --------------------------------------------------------------- VATS
    this._on('vats:enter', () => {
      this._vats = true;
      this.engine.play('ui.vatsEnter', {});
      this.engine.setDuck('ambience', 0.32, 0.25);
      this.engine.setDuck('music', 0.35, 0.25);
      this.engine.setDuck('radio', 0.25, 0.25);
      this.engine.setDuck('sfx', 0.75, 0.25);
    });
    this._on('vats:exit', () => {
      this._vats = false;
      this.engine.play('ui.vatsExit', {});
      for (const b of ['ambience', 'music', 'radio', 'sfx']) this.engine.setDuck(b, 1, 0.35);
    });
    this._on('vats:queued', () => this.engine.play('ui.vatsQueue', {}));
    this._on('vats:shotResolved', (p) => {
      this.engine.play('ui.vatsShot', { volume: p.hit ? 1 : 0.6 });
    });

    // -------------------------------------------------------------- world
    this._on('world:discovered', () => this.engine.play('ui.discover', {}));
    this._on('world:weather', (p) => {
      this.ambience.setWeather(p.id, p.intensity);
      if ((p.id === 'radstorm' || p.id === 'storm') && (p.intensity ?? 0) > 0.4) {
        this.engine.play('world.thunder', { volume: 0.7, close: false });
      }
    });
    this._on('world:timeOfDay', (p) => this.ambience.setTimeOfDay(p.hours ?? 12));
    this._on('world:interact', () => this.engine.play('world.interact', {}));
    this._on('settings:changed', (s) => { if (s?.volume !== undefined) this.engine.setMasterVolume(s.volume); });
    this._on('world:lootOpened', () => this.engine.play('world.lootOpen', {}));

    // ----------------------------------------------------------------- UI
    this._on('ui:notify', () => this.engine.play('ui.notify', { volume: 0.8 }));
    this._on('pipboy:opened', () => {
      this.engine.play('ui.crtOn', {});
      if (!this._pipHum) this._pipHum = this.engine.play('ui.pipboyHum', { volume: 1 });
      this.engine.setDuck('ambience', 0.55, 0.3);
    });
    this._on('pipboy:closed', () => {
      this.engine.play('ui.crtOff', {});
      if (this._pipHum) { this._pipHum.stop(this.engine.now(), 0.4); this._pipHum = null; }
      this.engine.setDuck('ambience', 1, 0.5);
    });
    this._on('dialogue:opened', () => {
      this.engine.setDuck('ambience', 0.45, 0.3);
      this.engine.setDuck('music', 0.4, 0.3);
      this.engine.setDuck('radio', 0.2, 0.3);
    });
    this._on('dialogue:closed', () => {
      for (const b of ['ambience', 'music', 'radio']) this.engine.setDuck(b, 1, 0.4);
    });
    this._on('dialogue:choice', () => this.engine.play('ui.select', {}));

    this._on('engine:quality', (p) => {
      if (p.level === 'low') { this.engine.maxVoices = 14; this.engine.spatial = true; }
      else if (p.level === 'medium') this.engine.maxVoices = 20;
      else this.engine.maxVoices = 24;
    });
  }

  /** Reported once per unknown phase so COMBAT can tell us what to map. */
  _warnPhaseOnce(phase) {
    if (!this._phases) this._phases = new Set();
    if (this._phases.has(phase)) return;
    this._phases.add(phase);
    console.info(`[audio] no sound mapped for reload phase "${phase}" — add it to RELOAD_PHASES`);
  }

  _minigunFire(p) {
    const m = this._minigun;
    const now = this.engine.now();
    m.last = now;
    if (!m.active) {
      m.active = true;
      this.engine.play('weapon.minigun.spinup', { duration: 0.9 });
      m.loop = this.engine.play('weapon.minigun.loop', { volume: 0.9, rate: 28 });
    }
    void p;
  }

  // ---------------------------------------------------------------- occlusion

  /** 0 = clear, ~0.8 = solid geometry between the listener and the source. */
  _occlusion(pos) {
    const ctx = this.ctx;
    if (!ctx || !ctx.collision || !ctx.collision.hasLineOfSight || !ctx.camera) return 0;
    this._probe.set(pos.x, pos.y, pos.z);
    const d = this._probe.distanceTo(ctx.camera.position);
    if (d < 1.5 || d > 90) return 0;
    try {
      return ctx.collision.hasLineOfSight(ctx.camera.position, this._probe) ? 0 : 0.82;
    } catch {
      return 0;
    }
  }

  // -------------------------------------------------------------------- frame

  update(ctx) {
    const engine = this.engine;
    if (!engine.ready) return;
    const dt = ctx.time.rawDt || 0.016;

    engine.update(dt);

    // Deafness decays; power armour / underwater is a floor under it.
    if (this._deafness > 0.0005) this._deafness *= Math.exp(-dt * 0.45);
    else this._deafness = 0;
    const muffle = clamp(Math.max(this._muffleBase, this._deafness), 0, 1);
    if (Math.abs(muffle - engine.muffled) > 0.004) engine.setMuffled(muffle);

    this.geiger.update(dt);
    this.ambience.update(dt);
    this.combatMusic.update(dt);
    if (this.radio) {
      this.radio.update(dt);
      this.combatMusic.mixScale = this.radio.isOn() ? 0.4 : 1;
    }

    // Minigun tail-off — COMBAT gives us fire events, not a trigger state.
    const m = this._minigun;
    if (m.active && engine.now() - m.last > 0.22) {
      m.active = false;
      if (m.loop) { m.loop.stop(engine.now(), 0.12); m.loop = null; }
      engine.play('weapon.minigun.spindown', { duration: 1.5 });
    }

    this._worldPoll -= dt;
    if (this._worldPoll <= 0) {
      this._worldPoll = 0.4;
      this._pollWorld(ctx);
    }

    this._idleVoxTimer -= dt;
    if (this._idleVoxTimer <= 0) {
      this._idleVoxTimer = rand(5, 13);
      this._idleVocalisation(ctx);
    }
  }

  /**
   * Somebody out there mutters, rasps, or clicks. Sparse and positional — it is
   * how you learn a raider camp is over that ridge before you can see it.
   */
  _idleVocalisation(ctx) {
    const entities = ctx.get('entities');
    if (!entities || !entities.all || !ctx.camera) return;
    let list;
    try { list = entities.all(); } catch { return; }
    if (!list || !list.length) return;

    const cam = ctx.camera.position;
    const candidates = [];
    for (const e of list) {
      if (!e || e.isAlive === false || e.dormant) continue;
      const p = e.root && e.root.position;
      if (!p) continue;
      const dx = p.x - cam.x, dy = p.y - cam.y, dz = p.z - cam.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 55 * 55 || d2 < 4) continue;
      candidates.push(e);
    }
    if (!candidates.length) return;
    const e = candidates[Math.floor(Math.random() * candidates.length)];
    this.engine.playAt(voxFor(e, 'idle'), e.root.position, { volume: rand(0.4, 0.75) });
  }

  lateUpdate(ctx) {
    const cam = this._listenerOverride || ctx.camera;
    if (!this.engine.ready || !cam) return;
    cam.updateMatrixWorld();
    const e = cam.matrixWorld.elements;
    this._camPos.set(e[12], e[13], e[14]);
    // Three's camera looks down -Z; the Web Audio listener wants a forward
    // vector, so it is the negated third basis column.
    this.engine.setListenerTransform(
      e[12], e[13], e[14],
      -e[8], -e[9], -e[10],
      e[4], e[5], e[6]
    );
    this.ambience.setListener(this._camPos);
  }

  /** Biome, weather, altitude and radiation, sampled four times a second. */
  _pollWorld(ctx) {
    const world = ctx.get('world');
    const cam = ctx.camera;
    if (!cam) return;
    const x = cam.position.x;
    const z = cam.position.z;

    let field = 0;
    if (world) {
      try {
        if (world.biomeAt) this.ambience.setBiome(world.biomeAt(x, z));
        if (world.heightAt) {
          const ground = world.heightAt(x, z);
          this.ambience.setAltitude(clamp((cam.position.y - ground) / 45, 0, 1));
        }
        if (world.isSafe && !world.isSafe(x, z)) field += 0.45;
        if (world.surfaceAt) {
          const s = world.surfaceAt(x, z);
          if (s === 'irradiated') field += 0.55;
          else if (s === 'ash') field += 0.08;
        }
        if (world.biomeAt) {
          const b = String(world.biomeAt(x, z)).toLowerCase();
          if (b.includes('irrad') || b.includes('glow') || b.includes('crater')) field += 0.4;
        }
      } catch { /* WORLD may still be settling */ }
    }

    const st = ctx.state;
    if (st) {
      if (st.world) {
        this.ambience.setTimeOfDay(st.world.time ?? 12);
        field += clamp(st.world.radStormIntensity ?? 0, 0, 1) * 0.4;
      }
      if (st.player) this.geiger.setDose((st.player.rads || 0) / (st.player.maxRads || 1000));
      if (st.flags && st.flags.has) {
        const pa = st.flags.has('powerArmor') || st.flags.has('power_armor') || st.flags.has('powerarmour');
        if (pa !== this._powerArmor) this.setPowerArmor(pa);
      }
    }
    this.geiger.setField(clamp(field, 0, 1));
  }

  // ------------------------------------------------------------------ service

  setPowerArmor(on) {
    this._powerArmor = !!on;
    this._muffleBase = this._powerArmor ? 0.22 : 0;
  }

  _service() {
    const engine = this.engine;
    const self = this;
    return {
      play: (id, opts) => { self._tryUnlock(); return engine.play(id, opts || {}); },
      playAt: (id, position, opts) => { self._tryUnlock(); return engine.playAt(id, position, opts || {}); },
      stop: (id, fade, opts) => engine.stop(id, fade, opts),
      stopAll: (fade) => engine.stopAll(fade),

      setAmbience: (id) => self.ambience.setAmbience(id),
      setEnvironment: (id) => engine.setEnvironment(id),
      setListener: (camera) => { self._listenerOverride = camera || null; },
      setMuffled: (amount) => { self._muffleBase = clamp(amount, 0, 1); engine.setMuffled(Math.max(self._muffleBase, self._deafness)); },
      deafen: (amount, seconds) => {
        self._deafness = clamp(amount, 0, 1);
        if (seconds) engine.play('combat.tinnitus', { duration: seconds });
      },
      setPowerArmor: (v) => self.setPowerArmor(v),

      setMasterVolume: (v) => engine.setMasterVolume(v),
      setBusVolume: (bus, v) => engine.setBusVolume(bus, v),
      getBusVolume: (bus) => engine.getBusVolume(bus),
      duck: (bus, amount, tau) => engine.setDuck(bus, amount, tau),

      geiger: {
        setField: (v) => self.geiger.setField(v),
        setDose: (v) => self.geiger.setDose(v),
        pulse: (v) => self.geiger.pulse(v),
        setEnabled: (v) => { self.geiger.enabled = !!v; },
        rate: () => self.geiger.rate,
      },

      music: {
        setEnabled: (v) => self.combatMusic.setEnabled(v),
        threat: () => self.combatMusic.threat,
        bump: (v) => self.combatMusic.bump(v),
      },

      radio: {
        on: () => { self._tryUnlock(); return self.radio.on(); },
        off: () => self.radio.off(),
        toggle: () => { self._tryUnlock(); return self.radio.toggle(); },
        next: () => self.radio.next(),
        prev: () => self.radio.prev(),
        select: (id) => self.radio.select(id),
        isOn: () => self.radio.isOn(),
        currentStation: () => self.radio.currentStation(),
        get stations() { return self.radio.stations; },
      },

      ids: () => engine.ids(),
      isReady: () => engine.ready && engine.running,
    };
  }

  // -------------------------------------------------------------------- debug

  _installDebug() {
    if (typeof window === 'undefined') return;
    const self = this;

    /**
     * window.__audioDebug__('weapon.shotgun')      fire any sound
     * window.__audioDebug__.list()                 every registered id
     * window.__audioDebug__.radio()                force the radio on
     * window.__audioDebug__.station(1)             switch station
     * window.__audioDebug__.geiger(20)             force a click rate
     * window.__audioDebug__.muffle(0.8)            deafness test
     * window.__audioDebug__.ambience('storm')      force an ambient bed
     * window.__audioDebug__.all(0.6)               audition the whole library
     */
    const debug = function (id, opts) {
      if (!self._tryUnlock()) {
        if (!self.engine.ready) {
          console.warn('[audio] no AudioContext yet — click the page once, then retry.');
          return null;
        }
      }
      if (self.engine.ac && self.engine.ac.state === 'suspended') self.engine.unlock();
      if (!id) return self.engine.ids();
      const v = self.engine.play(id, opts || {});
      if (!v) console.warn(`[audio] "${id}" did not play (unknown id, culled, or voice cap)`);
      return v;
    };

    debug.list = () => self.engine.ids();
    debug.engine = self.engine;
    debug.module = self;
    debug.radio = (station) => {
      self._tryUnlock();
      if (station !== undefined) self.radio.select(station);
      self.radio.on();
      return self.radio.currentStation();
    };
    debug.station = (i) => { self._tryUnlock(); self.radio.on(); self.radio.select(i); return self.radio.currentStation(); };
    debug.radioOff = () => self.radio.off();
    debug.stations = () => self.radio.stations;
    debug.geiger = (rate) => { self._tryUnlock(); self.geiger.force(rate === undefined ? null : rate); return self.geiger.rate; };
    debug.muffle = (a) => { self._tryUnlock(); self._muffleBase = clamp(a || 0, 0, 1); self.engine.setMuffled(self._muffleBase); };
    debug.deafen = (a) => { self._tryUnlock(); self._deafness = clamp(a ?? 0.9, 0, 1); self.engine.play('combat.tinnitus', { duration: 6 }); };
    debug.ambience = (id) => { self._tryUnlock(); self.ambience.setAmbience(id); return id; };
    debug.env = (id) => { self._tryUnlock(); self.engine.setEnvironment(id); return id; };
    debug.threat = (v) => { self.combatMusic.bump(v ?? 1); return self.combatMusic.threat; };
    debug.volume = (v) => self.engine.setMasterVolume(v);
    debug.bus = (b, v) => self.engine.setBusVolume(b, v);
    debug.voices = () => self.engine.voices.length;

    /** Audition every patch in sequence — the fastest way to review the library. */
    debug.all = (gap = 0.9, filter = '') => {
      self._tryUnlock();
      const ids = self.engine.ids().filter((i) => i.includes(filter) && !i.startsWith('amb.') && !i.startsWith('music.'));
      ids.forEach((id, i) => {
        setTimeout(() => {
          console.info(`[audio] ${i + 1}/${ids.length} ${id}`);
          self.engine.play(id, {});
        }, i * gap * 1000);
      });
      return ids.length;
    };

    window.__audioDebug__ = debug;
  }

  // ------------------------------------------------------------------ cleanup

  dispose() {
    for (const off of this._offs) { try { off(); } catch { /* ignore */ } }
    this._offs.length = 0;
    this._releaseGestures();
    try { this.radio && this.radio.dispose(); } catch { /* ignore */ }
    try { this.combatMusic && this.combatMusic.dispose(); } catch { /* ignore */ }
    try { this.ambience.stop(); } catch { /* ignore */ }
    try { this.engine.dispose(); } catch { /* ignore */ }
    if (typeof window !== 'undefined' && window.__audioDebug__ && window.__audioDebug__.module === this) {
      delete window.__audioDebug__;
    }
  }
}

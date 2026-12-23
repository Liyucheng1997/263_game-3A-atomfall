import * as THREE from 'three';
import { Targeting } from './Targeting.js';
import { VatsOverlay } from './VatsOverlay.js';
import { CinematicCamera } from './CinematicCamera.js';
import { ShotQueue, makeShot } from './ShotQueue.js';
import { DummyTarget } from './DummyTarget.js';
import {
  LIMBS, LIMB_SHORT, LIMB_LABEL, FALLBACK_WEAPON, critMeterGain,
} from './HitChance.js';

/**
 * V.A.T.S. — the Vault-Cor Assisted Targeting System.
 *
 * Press Q and the world drops to six percent speed. It does not stop: the dust
 * keeps drifting, the raider keeps breathing, the brass keeps falling. That
 * difference is the entire effect. You pick limbs off a body with a bracketed
 * overlay and an honest percentage, spend Action Points to buy each shot, and
 * then let go and watch a camera that has clearly been told where to stand.
 *
 * Owns `ctx.time.scale` outright — nothing else in the project writes it.
 *
 * Owns `ctx.camera` between `enter()` and the end of the exit blend, writing in
 * `lateUpdate` so the player controller has already had its say.
 *
 * Everything it consumes from ENTITIES, COMBAT, RENDER and AUDIO is optional
 * chained; with all four offline the module still enters, still targets, still
 * executes, and says so on screen.
 */

const RANGE = 45;
const ENTER_RAMP = 0.18;
const EXIT_RAMP = 0.25;
const TARGET_SCALE = 0.06;
const EXEC_SCALE = 0.18;
const CRUSH_SCALE = 0.05;
const CRUSH_TIME = 0.09;
const KILLCAM_SCALE = 0.14;

const SHOT_DWELL = 0.68;
const SHOT_RECOVER = 0.30;
const KILLCAM_TIME = 1.2;
const DISMEMBER_BONUS = 0.55;

const easeInOutSine = (t) => -(Math.cos(Math.PI * t) - 1) / 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const WORLD_UP = new THREE.Vector3(0, 1, 0);

export class VatsModule {
  constructor() {
    this.name = 'vats';
    this.label = 'CALIBRATING V.A.T.S.';
    this.order = 38;

    this.phase = 'idle';         // idle | entering | targeting | executing | killcam | exiting
    this.enabled = true;

    this.targeting = new Targeting();
    this.probe = new Targeting();
    this.overlay = new VatsOverlay();
    this.cine = new CinematicCamera();
    this.queue = new ShotQueue();

    this.focus = null;
    this.focusLimb = 'torso';
    this.crit = { charge: 0, banked: false, armed: false };

    this._t = 0;                 // unscaled seconds since boot
    this._phaseT = 0;
    this._fade = 0;
    this._driftAmp = 0;
    this._pulse = 0;

    this._ramp = { from: 1, to: 1, t: 1, dur: 1 };
    this._baseScale = 1;
    this._crushUntil = -1;

    this._sim = [];
    this._simulated = false;
    this._apCeiling = Infinity;

    this._exec = { index: 0, stage: 'idle', t: 0, kill: null };
    this._readout = null;
    this._banner = null;
    this._message = null;
    this._messageUntil = 0;
    this._flashMessageUntil = 0;
    this._autoT = 0;

    this._look = { dx: 0, dy: 0 };
    this._wheel = 0;
    this._keys = [];
    this._pin = 0;

    this._homePos = new THREE.Vector3();
    this._homeQuat = new THREE.Quaternion();
    this._eye = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._lookAt = new THREE.Vector3();
    this._lookQuat = new THREE.Quaternion();
    this._m = new THREE.Matrix4();
    this._drone = false;
    this._offs = [];
  }

  // ---------------------------------------------------------------- lifecycle

  async init(ctx) {
    this.ctx = ctx;

    const hasRenderGrade = typeof ctx.get('render')?.setVatsGrade === 'function';
    this.overlay.mount(!hasRenderGrade);
    this.overlay.resize(ctx.container.clientWidth, ctx.container.clientHeight);

    this._onKey = (e) => this._key(e);
    this._onKeyUp = (e) => { if (e.code === 'Tab' && this.isActive()) e.preventDefault(); };
    this._onWheel = (e) => {
      if (!this.isActive() || this.phase !== 'targeting') return;
      this._wheel += Math.sign(e.deltaY);
    };
    this._onMouseDown = (e) => {
      if (!this.isActive() || this.phase !== 'targeting') return;
      if (e.button === 0) this.execute();
      else if (e.button === 2) this.queueShot();
    };
    this._onMouseMove = (e) => {
      if (!this.isActive() || this.phase !== 'targeting') return;
      this._look.dx += e.movementX ?? 0;
      this._look.dy += e.movementY ?? 0;
    };

    window.addEventListener('keydown', this._onKey);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mousemove', this._onMouseMove);

    // The Pip-Boy shares the Tab key; if it opens under us, close it again.
    this._offs.push(ctx.bus.on('pipboy:opened', () => {
      if (this.isActive()) ctx.get('pipboy')?.close?.();
    }));
    this._offs.push(ctx.bus.on('player:died', () => { if (this.isActive()) this.cancel(); }));

    ctx.provide('vats', {
      isActive: () => this.isActive(),
      enter: (o) => this.enter(o),
      exit: () => this.exit(),
      cancel: () => this.cancel(),
      queueShot: (entity, limb) => this.queueShot(entity, limb),
      unqueueLast: () => this.unqueueLast(),
      execute: () => this.execute(),
      hitChance: (entity, limb) => this.hitChance(entity, limb),
      queue: () => this.queue.shots.slice(),
      apRemaining: () => this._apRemaining(),
      targets: () => this.targeting.targets.map((t) => t.entity),
      focusedTarget: () => this.focus?.entity ?? null,
      focusedLimb: () => this.focusLimb,
      setEnabled: (v) => { this.enabled = !!v; if (!v && this.isActive()) this.cancel(); },
    });

    this._installDebug();
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mousemove', this._onMouseMove);
    for (const off of this._offs) off?.();
    this._offs.length = 0;
    this.overlay.dispose();
    this._clearSim();
    if (this.ctx) this.ctx.time.scale = 1;
    if (window.__vatsDebug__) delete window.__vatsDebug__;
  }

  resize(w, h) {
    this.overlay.resize(w, h);
  }

  isActive() {
    return this.phase !== 'idle';
  }

  // -------------------------------------------------------------------- input

  _key(e) {
    if (e.repeat) return;
    const active = this.isActive();

    if (e.code === 'KeyQ') {
      if (active) this.cancel();
      else this.enter({ allowSim: false, respectUi: true });
      return;
    }
    if (!active) return;

    switch (e.code) {
      case 'Escape':
        this.cancel();
        break;
      case 'Enter': case 'NumpadEnter':
        this.execute();
        break;
      case 'Space': case 'KeyE':
        e.preventDefault();
        this.queueShot();
        break;
      case 'Backspace':
        e.preventDefault();
        this.unqueueLast();
        break;
      case 'KeyX':
        this._armCrit();
        break;
      case 'Tab':
        e.preventDefault();
        this._cycleTarget(e.shiftKey ? -1 : 1);
        break;
      case 'KeyA': case 'ArrowLeft':
        this._cycleLimb(-1);
        break;
      case 'KeyD': case 'ArrowRight':
        this._cycleLimb(1);
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------- enter / exit

  enter(opts = {}) {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || this.isActive()) return false;

    // `allowSim` — fall back to a simulation target when nothing real is in
    // view (programmatic/debug entry). `respectUi` — defer to an open Pip-Boy
    // or conversation, which only the keyboard path should do.
    const allowSim = opts.allowSim !== false;
    const respectUi = opts.respectUi ?? false;

    if (ctx.state.player.ap <= 0) {
      this._reject('NO ACTION POINTS REMAINING');
      return false;
    }
    if (respectUi && (ctx.get('dialogue')?.isOpen?.() || ctx.get('pipboy')?.isOpen?.())) return false;

    this._simulated = false;
    let found = this._acquire(true);

    if (!found.length && allowSim) {
      this._spawnSim();
      found = this._acquire(true);
      if (!found.length) {
        // The first placement was blocked; try again much closer.
        this._clearSim();
        this._spawnSim(6.5);
        found = this._acquire(true);
      }
    }
    if (!found.length) {
      this._reject('NO TARGET ACQUIRED');
      return false;
    }
    // The banner is driven by what is actually on the board, not by which code
    // path put it there — a simulation body left over from a previous demo
    // still has to announce itself.
    this._simulated = found.some((t) => t.entity?.simulated === true);

    this.phase = 'entering';
    this._phaseT = 0;
    this.queue.clear();
    this._readout = null;
    this._banner = null;
    this._message = null;
    this.crit.armed = false;
    this._apCeiling = ctx.state.player.ap;
    this._exec.index = 0;
    this._exec.stage = 'idle';

    this.focus = this._nearestToReticle() ?? found[0];
    this.focusLimb = this._defaultLimb(this.focus);

    this._setScale(TARGET_SCALE, ENTER_RAMP);
    this._baseScale = TARGET_SCALE;

    this.overlay.setVisible(true);
    ctx.bus.emit('vats:enter');
    ctx.get('render')?.setVatsGrade?.(true, 0.2);
    ctx.get('combat')?.setFireEnabled?.(false);
    ctx.bus.emit('player:freeze', { frozen: true });

    this._sfx('ui.back', { volume: 0.95 });
    this._sfx('combat.tinnitus', { volume: 0.16 });
    this._startDrone();
    return true;
  }

  /** Cancel: refund every queued shot and leave. */
  cancel() {
    if (!this.isActive()) return false;
    if (this.phase === 'executing' || this.phase === 'killcam') return false;
    this._refundAll();
    this._sfx('ui.back', { volume: 0.7 });
    this._beginExit();
    return true;
  }

  exit() {
    if (!this.isActive()) return false;
    this._beginExit();
    return true;
  }

  _beginExit() {
    const ctx = this.ctx;
    this.phase = 'exiting';
    this._phaseT = 0;
    this._setScale(1, EXIT_RAMP);
    this._baseScale = 1;
    this.overlay.setVisible(false);
    this._stopDrone();

    if (this.cine.active) this.cine.startBlendHome(ctx.camera, 0.45);

    ctx.bus.emit('vats:exit');
    ctx.get('render')?.setVatsGrade?.(false, 0.4);
    ctx.get('combat')?.setFireEnabled?.(true);
    ctx.bus.emit('player:freeze', { frozen: false });
  }

  _finishExit() {
    this.phase = 'idle';
    this.ctx.time.scale = 1;
    this.ctx.viewScene.visible = true;
    this._apCeiling = Infinity;
    this.cine.end();
    this.targeting.reset();
    this.focus = null;
    this.queue.clear();
    this._readout = null;
    this._banner = null;
    this._driftAmp = 0;
    this._fade = 0;
    this._reapSims(true);
  }

  _reject(text) {
    this._sfx('ui.error', { volume: 0.9 });
    this.ctx.bus.emit('ui:notify', { text: `V.A.T.S. — ${text}`, kind: 'warning' });
    this._message = text;
    this._messageUntil = this._t + 1.6;
    // Flash the message even when the overlay is down, so the module is never
    // silent about why it refused.
    if (!this.isActive()) {
      this.overlay.setVisible(true);
      this._fade = 1;
      this._flashMessageUntil = this._t + 1.6;
    }
  }

  // ------------------------------------------------------------------ queueing

  queueShot(entity = null, limb = null) {
    if (this.phase !== 'targeting' && this.phase !== 'entering') return false;
    const slotTarget = entity ? this.targeting.find(entity) : this.focus;
    if (!slotTarget?.entity) return false;
    const l = limb ?? this.focusLimb;
    const ls = slotTarget.limbs.get(l);
    if (!ls || ls.destroyed || ls.chance <= 0) {
      this._sfx('ui.error', { volume: 0.6 });
      this._message = ls?.destroyed ? 'LIMB DESTROYED' : 'NO FIRING SOLUTION';
      this._messageUntil = this._t + 1.1;
      return false;
    }

    const weapon = this._weaponDef();
    const cost = ShotQueue.apCostFor(weapon, this.ctx.state.player.special.agility);
    if (this._apRemaining() < cost) {
      this._sfx('ui.error', { volume: 0.7 });
      this._message = 'INSUFFICIENT ACTION POINTS';
      this._messageUntil = this._t + 1.1;
      return false;
    }

    const d = this.ctx.state.derived();
    const shot = makeShot({
      entity: slotTarget.entity,
      limb: l,
      chance: ls.chance,
      ap: cost,
      damage: ShotQueue.damageFor(this.ctx, slotTarget.entity, l, weapon, ls.multiplier),
      critMult: d.critMultiplier * (weapon.critMult ?? 1.5) / 1.5,
      multiplier: ls.multiplier,
      luck: this.ctx.state.player.special.luck,
      baseCrit: d.critChance,
      forcedCrit: this.crit.armed,
      name: slotTarget.name,
    });
    if (this.crit.armed) {
      this.crit.armed = false;
      this.crit.banked = false;
      this.crit.charge = 0;
    }

    this.queue.push(shot);
    this.ctx.state.spendAp(cost);
    this._apCeiling = this.ctx.state.player.ap;
    this._sfx('ui.key', { volume: 0.85 });
    this.ctx.bus.emit('vats:queued', { entity: shot.entity, limb: l, chance: shot.chance });
    return true;
  }

  unqueueLast() {
    if (this.phase !== 'targeting') return false;
    const s = this.queue.pop();
    if (!s) return false;
    this._refund(s.ap);
    if (s.crit) { this.crit.banked = true; this.crit.charge = 1; }
    this._sfx('ui.back', { volume: 0.6 });
    return true;
  }

  _refund(n) {
    const p = this.ctx.state.player;
    p.ap = clamp(p.ap + n, 0, p.maxAp);
    this._apCeiling = p.ap;
    this.ctx.bus.emit('player:ap', { ap: p.ap });
  }

  _refundAll() {
    let total = 0;
    for (const s of this.queue.shots) total += s.ap;
    if (total > 0) this._refund(total);
    this.queue.clear();
  }

  _apRemaining() {
    return Math.max(0, this.ctx.state.player.ap);
  }

  _armCrit() {
    if (!this.crit.banked) {
      this._sfx('ui.error', { volume: 0.5 });
      return false;
    }
    this.crit.armed = !this.crit.armed;
    this._sfx(this.crit.armed ? 'ui.xp' : 'ui.back', { volume: 0.8 });
    return this.crit.armed;
  }

  // ----------------------------------------------------------------- execution

  execute() {
    if (this.phase !== 'targeting') return false;
    if (!this.queue.length) {
      this._sfx('ui.error', { volume: 0.7 });
      this._message = 'QUEUE EMPTY — [SPACE] TO COMMIT A SHOT';
      this._messageUntil = this._t + 1.4;
      return false;
    }
    this.phase = 'executing';
    this._phaseT = 0;
    this._exec.index = 0;
    this._exec.stage = 'fire';
    this._exec.t = 0;
    this._exec.kill = null;
    this._message = null;
    this._setScale(EXEC_SCALE, 0.14);
    this._baseScale = EXEC_SCALE;
    this.cine.begin();
    this.ctx.viewScene.visible = false;
    this._sfx('ui.tab', { volume: 1 });
    this._stopDrone();
    return true;
  }

  _stepExecution(rawDt) {
    const ex = this._exec;
    ex.t += rawDt;

    switch (ex.stage) {
      case 'fire': {
        const shot = this.queue.shots[ex.index];
        if (!shot) { this._endExecution(); return; }
        this._fireShot(shot, ex.index);
        ex.stage = 'dwell';
        ex.t = 0;
        break;
      }
      case 'dwell': {
        if (ex.t >= SHOT_DWELL) {
          if (ex.kill) {
            this._beginKillCam(ex.kill);
          } else {
            ex.stage = 'recover';
            ex.t = 0;
          }
        }
        break;
      }
      case 'recover': {
        if (ex.t >= SHOT_RECOVER) {
          ex.index++;
          if (ex.index >= this.queue.shots.length) this._endExecution();
          else { ex.stage = 'fire'; ex.t = 0; }
        }
        break;
      }
      case 'killcam': {
        const dur = KILLCAM_TIME + (ex.kill?.dismembered ? DISMEMBER_BONUS : 0);
        if (ex.t >= dur) {
          ex.kill = null;
          ex.stage = 'recover';
          ex.t = 0;
          this.phase = 'executing';
          this._setScale(EXEC_SCALE, 0.3);
          this._baseScale = EXEC_SCALE;
        }
        break;
      }
      case 'done': {
        if (ex.t >= 0.4) this._beginExit();
        break;
      }
      default:
        break;
    }
  }

  _endExecution() {
    this._exec.stage = 'done';
    this._exec.t = 0;
    // The queue is left on screen through the outro; `_finishExit` clears it.
  }

  _fireShot(shot, index) {
    const ctx = this.ctx;
    const entity = shot.entity;
    const slot = this.targeting.find(entity);
    const ls = slot?.limbs.get(shot.limb);

    // Where the camera should be pointed for this beat.
    this._eyeOf(this._eye);
    if (ls) this._v.copy(ls.center);
    else if (entity.root) entity.root.getWorldPosition(this._v).add(this._v2.set(0, 1.1, 0));
    else this._v.copy(this._eye);

    const dead = entity.isAlive === false || (entity.health ?? 1) <= 0;

    this.cine.cutTo(ctx, {
      shooter: this._eye,
      target: this._v,
      duration: SHOT_DWELL + SHOT_RECOVER,
      prefer: index === this.queue.shots.length - 1 ? 'impactTight' : undefined,
      track: entity.root ?? null,
    });

    if (dead) {
      this._readout = {
        x: 0, y: 0, chance: shot.chance, hit: false, result: 'TARGET DOWN',
        limb: shot.limb, damage: 0, age: 0, sig: `${index}-down`,
      };
      this._refund(Math.round(shot.ap * 0.5));
      return;
    }

    // ---- the roll --------------------------------------------------------
    // This is the whole contract with the player: the displayed percentage is
    // the number rolled here, and nothing downstream is allowed to overrule it.
    let hit = Math.random() < shot.chance;
    let crit = hit && (shot.crit || Math.random() < shot.pCrit);
    const d = ctx.state.derived();
    let damage = hit ? shot.damage * (crit ? d.critMultiplier : 1) * (shot.forceLethal ? 99 : 1) : 0;

    // COMBAT owns the muzzle flash, tracer, impact decal, ammo and recoil when
    // it is online — and its own damage resolution, which is authoritative. The
    // `miss` flag is what keeps its visuals honest about our roll.
    let combatDamage = 0;
    let combatHandled = false;
    if (!shot.forceLethal) {
      const capture = ctx.bus.on('combat:hit', (p) => {
        if (p?.entity !== entity) return;
        combatDamage += p.damage ?? 0;
        if (p.crit) crit = true;
      });
      try {
        const r = ctx.get('combat')?.fireAtTarget?.(entity, shot.limb, {
          vats: true, miss: !hit, crit, chance: shot.chance,
        });
        combatHandled = r !== undefined && r !== null && r !== false;
      } catch { combatHandled = false; }
      capture();
    }

    // COMBAT applies real spread to a rolled miss, so a "missed" bullet can
    // still clip the body. If it landed, say so — the readout reports what
    // actually happened, never a number we wish had come up.
    if (combatDamage > 0) hit = true;

    let dismembered = false;
    if (hit) {
      if (entity.simulated) {
        const r = entity.damage(damage, shot.limb);
        dismembered = !!r?.dismembered;
      } else if (combatHandled) {
        // Top up to the critical multiplier if COMBAT resolved a normal hit
        // and V.A.T.S. had a critical banked for this shot.
        damage = combatDamage || damage;
        if (shot.crit && combatDamage > 0) {
          const extra = combatDamage * (d.critMultiplier - 1);
          if (extra > 0) {
            try {
              ctx.get('entities')?.applyDamage?.(entity, extra, { limb: shot.limb, source: 'vats', crit: true });
            } catch { /* entity bus busy */ }
            damage = combatDamage + extra;
          }
        }
      } else {
        try {
          ctx.get('entities')?.applyDamage?.(entity, damage, { limb: shot.limb, source: 'vats', crit });
        } catch { /* entity bus busy */ }
        ctx.state.stats.hits++;
        if (shot.limb === 'head') ctx.state.stats.headshots++;
      }
      if (!dismembered) dismembered = this._isSevered(entity, shot.limb);

      this._crush(CRUSH_SCALE, CRUSH_TIME);
      ctx.get('render')?.flash?.(crit ? 0xffd08a : 0xcfefff, crit ? 0.34 : 0.16);
      if (crit) ctx.get('render')?.shake?.(0.22);
      this._sfx(crit ? 'ui.xp' : 'impact.flesh', { volume: crit ? 1 : 0.9 });
      this.crit.charge = clamp(this.crit.charge + critMeterGain(ctx.state.player.special.luck, crit), 0, 1);
      if (this.crit.charge >= 1) this.crit.banked = true;
    } else {
      this._sfx('impact.concrete', { volume: 0.5 });
    }
    if (!combatHandled) ctx.state.stats.shotsFired++;

    this._readout = {
      x: 0, y: 0,
      chance: shot.chance,
      hit,
      result: crit ? 'CRITICAL' : hit ? 'HIT' : 'MISS',
      limb: shot.limb,
      damage,
      age: 0,
      sig: `${index}-${hit ? 1 : 0}-${crit ? 1 : 0}`,
      entity,
    };

    ctx.bus.emit('vats:shotResolved', { hit, entity, limb: shot.limb, damage, crit });

    const nowDead = entity.isAlive === false || (entity.health ?? 1) <= 0;
    if (hit && nowDead) {
      this._exec.kill = { entity, limb: shot.limb, crit, dismembered };
    } else if (hit && dismembered) {
      this._exec.kill = { entity, limb: shot.limb, crit, dismembered, wounded: true };
    }
  }

  _beginKillCam(kill) {
    const ctx = this.ctx;
    const ex = this._exec;
    ex.stage = 'killcam';
    ex.t = 0;
    this.phase = 'killcam';
    this._setScale(KILLCAM_SCALE, 0.25);
    this._baseScale = KILLCAM_SCALE;

    const entity = kill.entity;
    const slot = this.targeting.find(entity);
    const ls = slot?.limbs.get(kill.limb);
    this._eyeOf(this._eye);
    if (ls) this._v.copy(ls.center);
    else if (entity.root) entity.root.getWorldPosition(this._v).add(this._v2.set(0, 1.0, 0));

    this.cine.killCam(ctx, {
      shooter: this._eye,
      target: this._v,
      track: entity.root ?? null,
      duration: KILLCAM_TIME + (kill.dismembered ? DISMEMBER_BONUS : 0),
    });

    if (!kill.wounded) {
      // ENTITIES normally ragdolls on its own death handling — only push one
      // ourselves if the body is still standing there rigid.
      if (!entity.ragdollBody) {
        try {
          this._v2.copy(this._v).sub(this._eye).normalize().multiplyScalar(kill.crit ? 9 : 5.5);
          ctx.get('entities')?.ragdoll?.(entity, this._v2, kill.limb);
        } catch { /* entity bus busy */ }
      }
      if (entity.simulated) { entity.kill(); ctx.state.stats.kills++; }
    }

    const label = kill.dismembered
      ? `${LIMB_LABEL[kill.limb]} SEVERED`
      : kill.wounded ? `${LIMB_LABEL[kill.limb]} CRIPPLED` : 'TARGET ELIMINATED';
    this._banner = {
      text: kill.wounded ? label : 'TARGET ELIMINATED',
      sub: kill.wounded ? '' : `${LIMB_SHORT[kill.limb]}${kill.crit ? ' · CRITICAL' : ''}${kill.dismembered ? ' · DISMEMBERED' : ''}`,
      age: 0,
      sig: `${entity.id ?? 'e'}-${kill.limb}`,
    };
    this._sfx('ui.quest', { volume: 1 });
    ctx.get('render')?.flash?.(0xffe0b0, 0.22);
    if (!kill.wounded) ctx.bus.emit('vats:killcam', { entity });
  }

  // -------------------------------------------------------------------- frame

  update(ctx) {
    const rawDt = ctx.time.rawDt;
    this._t += rawDt;
    this._pulse = (this._pulse + rawDt * 1.35) % 1;

    this._tickScale(rawDt);

    if (this._flashMessageUntil && this._t > this._flashMessageUntil && !this.isActive()) {
      this._flashMessageUntil = 0;
      this.overlay.setVisible(false);
      this._message = null;
    }
    if (!this.isActive()) return;

    // AP never regenerates inside V.A.T.S. — the pool is the whole economy.
    if (ctx.state.player.ap > this._apCeiling) {
      ctx.state.player.ap = this._apCeiling;
    }

    this._phaseT += rawDt;
    if (this._message && this._t > this._messageUntil) this._message = null;
    if (this._readout) this._readout.age += rawDt;
    if (this._banner) this._banner.age += rawDt;

    for (const s of this._sim) s.update(ctx.time.dt);
    if (this.phase === 'targeting') this._reapSims();

    switch (this.phase) {
      case 'entering':
        this._fade = Math.min(1, this._phaseT / 0.14);
        this._driftAmp = Math.min(1, this._phaseT / 0.5);
        if (this._phaseT >= ENTER_RAMP) { this.phase = 'targeting'; this._phaseT = 0; }
        this._refreshTargets(rawDt);
        break;
      case 'targeting':
        this._fade = 1;
        this._driftAmp = Math.min(1, this._driftAmp + rawDt * 2);
        this._handleTargetingInput(rawDt);
        this._refreshTargets(rawDt);
        this._autoCommit();
        break;
      case 'executing':
      case 'killcam':
        this._fade = 1;
        this.targeting.refreshPose(ctx, this._t);
        this._stepExecution(rawDt);
        break;
      case 'exiting':
        this._fade = Math.max(0, 1 - this._phaseT / 0.2);
        this._driftAmp = Math.max(0, this._driftAmp - rawDt * 4);
        if (!this.cine.active && this._phaseT >= EXIT_RAMP) this._finishExit();
        break;
      default:
        break;
    }
  }

  lateUpdate(ctx) {
    if (!this.isActive()) {
      // A rejected entry still puts its reason on screen for a beat.
      if (this._flashMessageUntil > this._t) {
        this.overlay.render(this._overlayState(), this._t);
      }
      return;
    }
    const rawDt = ctx.time.rawDt;

    this._homePos.copy(ctx.camera.position);
    this._homeQuat.copy(ctx.camera.quaternion);

    if (this.cine.active) {
      const released = this.cine.apply(ctx, rawDt, this._homePos, this._homeQuat);
      if (released && this.phase === 'exiting') this._finishExit();
    } else {
      this._targetingCamera(ctx, rawDt);
      ctx.viewCamera.position.copy(ctx.camera.position);
      ctx.viewCamera.quaternion.copy(ctx.camera.quaternion);
    }

    if (this._fade > 0) {
      this.targeting.project(ctx, this.overlay.w, this.overlay.h);
      this._placeReadout();
      this.overlay.render(this._overlayState(), this._t);
    }
  }

  /**
   * The targeting camera. It never stops moving: a slow lissajous drift around
   * the player's eye, blended a third of the way toward looking straight at the
   * focused limb, with the FOV pulled in a touch. Frozen framing is what makes
   * a hard pause feel like a hard pause.
   */
  _targetingCamera(ctx, rawDt) {
    const cam = ctx.camera;
    const amp = this._driftAmp;
    if (amp <= 0.001) return;

    this._right.set(1, 0, 0).applyQuaternion(this._homeQuat);
    this._up.set(0, 1, 0).applyQuaternion(this._homeQuat);
    this._fwd.set(0, 0, -1).applyQuaternion(this._homeQuat);

    const t = this._t;
    cam.position.copy(this._homePos)
      .addScaledVector(this._right, Math.sin(t * 0.31) * 0.30 * amp)
      .addScaledVector(this._up, Math.sin(t * 0.23 + 1.4) * 0.13 * amp)
      .addScaledVector(this._fwd, (-0.16 + Math.sin(t * 0.19) * 0.06) * amp);

    // One ray a frame keeps the drift from pushing the lens through a wall the
    // player is standing against.
    this._v.copy(cam.position).sub(this._homePos);
    const off = this._v.length();
    if (off > 0.02) {
      this._v.divideScalar(off);
      let hit = null;
      try { hit = ctx.collision?.raycast?.(this._homePos, this._v, off + 0.2, null); } catch { hit = null; }
      if (hit && hit.distance < off) {
        cam.position.copy(this._homePos).addScaledVector(this._v, Math.max(0, hit.distance - 0.16));
      }
    }

    let blend = 0;
    if (this.focus) {
      const ls = this.focus.limbs.get(this.focusLimb) ?? this.focus.limbs.get('torso');
      this._lookAt.copy(ls.center);
      blend = 0.34 * amp;
    } else {
      this._lookAt.copy(this._homePos).addScaledVector(this._fwd, 20);
    }
    // Matrix4.lookAt — Object3D.lookAt points +Z at the target and a camera
    // looks down −Z, which would swing the frame *away* from what you picked.
    this._m.lookAt(cam.position, this._lookAt, WORLD_UP);
    this._lookQuat.setFromRotationMatrix(this._m);

    cam.quaternion.copy(this._homeQuat).slerp(this._lookQuat, blend);
    cam.rotateZ(Math.sin(t * 0.27) * 0.006 * amp);

    const fov = 68 - 6 * amp;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  // ------------------------------------------------------------------ helpers

  _handleTargetingInput(rawDt) {
    const ctx = this.ctx;

    // Mouse look is halved and routed straight into the player's own yaw/pitch
    // so leaving V.A.T.S. lands exactly where the camera already is.
    const p = ctx.get('player')?.__c;
    if (p && (this._look.dx || this._look.dy)) {
      const s = ctx.input.sensitivity * 0.5;
      p.yaw -= this._look.dx * s;
      p.pitch = clamp(p.pitch - this._look.dy * s * (ctx.input.invertY ? -1 : 1), -1.55, 1.55);
    }
    this._look.dx = 0;
    this._look.dy = 0;

    if (this._wheel) {
      this._cycleLimb(this._wheel > 0 ? 1 : -1);
      this._wheel = 0;
    }

    // Look-to-select, with a short pin after an explicit Tab so the two input
    // methods never fight each other.
    if (this._pin > 0) this._pin -= rawDt;
    else {
      const near = this._nearestToReticle();
      if (near && near !== this.focus) this._setFocus(near);
    }
  }

  _refreshTargets(rawDt) {
    const ctx = this.ctx;
    this._eyeOf(this._v2);
    this.targeting.acquire(ctx, {
      origin: this._v2,
      radius: RANGE,
      extra: this._sim.length ? this._sim : null,
      now: this._t,
    });
    this.targeting.refreshPose(ctx, this._t);
    this.targeting.stepOcclusion(ctx, this._t, this.focus?.entity ?? null);
    this.targeting.scoreAll(ctx, this._chanceInputs());

    if (this.focus && !this.targeting.targets.includes(this.focus)) {
      this.focus = this.targeting.targets[0] ?? null;
      if (this.focus) this.focusLimb = this._defaultLimb(this.focus);
    }
    if (!this.focus && this.targeting.targets.length) {
      this._setFocus(this.targeting.targets[0]);
    }
    if (this.targeting.targets.length && this._message === 'NO TARGET IN RANGE') this._message = '';
    if (!this.targeting.targets.length && this.phase === 'targeting' && !this.queue.length) {
      this._message = 'NO TARGET IN RANGE';
      this._messageUntil = this._t + 0.4;
    }
  }

  _autoCommit() {
    if (!this.queue.length) return;
    const cost = ShotQueue.apCostFor(this._weaponDef(), this.ctx.state.player.special.agility);
    if (this._apRemaining() >= cost) return;
    // Out of points with shots on the board — commit after a beat.
    this._autoT = (this._autoT ?? 0) + this.ctx.time.rawDt;
    this._message = 'ACTION POINTS DEPLETED — COMMITTING';
    this._messageUntil = this._t + 1;
    if (this._autoT > 0.7) { this._autoT = 0; this.execute(); }
  }

  _acquire(force) {
    this._eyeOf(this._v2);
    return this.targeting.acquire(this.ctx, {
      origin: this._v2,
      radius: RANGE,
      extra: this._sim.length ? this._sim : null,
      now: this._t,
      force,
    });
  }

  _eyeOf(out) {
    const p = this.ctx.get('player');
    if (p?.eyePosition && p.eyePosition.y !== 0) return out.copy(p.eyePosition);
    return out.copy(this._homePos.lengthSq() ? this._homePos : this.ctx.camera.position);
  }

  _nearestToReticle() {
    const w = this.overlay.w || window.innerWidth;
    const h = this.overlay.h || window.innerHeight;
    this.targeting.project(this.ctx, w, h);
    let best = null;
    let bestD = Infinity;
    for (const t of this.targeting.targets) {
      if (!t.onScreen) continue;
      const dx = t.sx - w * 0.5;
      const dy = t.sy - h * 0.5;
      const d = Math.hypot(dx, dy) + t.distance * 2;
      // Hysteresis: the current focus has to be beaten by a clear margin.
      const bias = t === this.focus ? 0.78 : 1;
      if (d * bias < bestD) { bestD = d * bias; best = t; }
    }
    return best;
  }

  _setFocus(t) {
    if (!t || t === this.focus) return;
    this.focus = t;
    this.focusLimb = this._defaultLimb(t);
    this._sfx('ui.select', { volume: 0.55 });
  }

  _defaultLimb(t) {
    if (!t) return 'torso';
    let best = 'torso';
    let bestScore = -1;
    for (const l of LIMBS) {
      const s = t.limbs.get(l);
      if (!s || s.destroyed) continue;
      const score = s.chance * (l === 'torso' ? 1.08 : 1);
      if (score > bestScore) { bestScore = score; best = l; }
    }
    return best;
  }

  _cycleTarget(dir) {
    const list = this.targeting.targets;
    if (!list.length) return;
    const i = Math.max(0, list.indexOf(this.focus));
    const next = list[(i + dir + list.length) % list.length];
    this._pin = 1.5;
    this.focus = null;
    this._setFocus(next);
    this._sfx('ui.tab', { volume: 0.7 });
  }

  _cycleLimb(dir) {
    if (!this.focus) return;
    let i = LIMBS.indexOf(this.focusLimb);
    for (let n = 0; n < LIMBS.length; n++) {
      i = (i + dir + LIMBS.length) % LIMBS.length;
      const s = this.focus.limbs.get(LIMBS[i]);
      if (s && !s.destroyed) {
        this.focusLimb = LIMBS[i];
        this._sfx('ui.select', { volume: 0.7 });
        return;
      }
    }
  }

  // ------------------------------------------------------------- hit chance

  /** True once ENTITIES/COMBAT has actually taken the limb off. */
  _isSevered(entity, limb) {
    if (entity.limbSevered && (entity.limbSevered[limb] === true || entity.limbSevered?.has?.(limb))) return true;
    if (entity.severedBones?.has?.(limb)) return true;
    if (entity.destroyedLimbs?.has?.(limb)) return true;
    return false;
  }

  /**
   * COMBAT's `equippedWeapon()` already returns a flat, mod-adjusted stat block
   * with everything the maths needs — prefer it over the raw def so silencers
   * and long barrels actually move the percentage.
   */
  _weaponDef() {
    const combat = this.ctx.get('combat');
    try {
      const inst = combat?.equippedWeapon?.();
      if (inst) {
        if (typeof inst.spread === 'number' && typeof inst.apCost === 'number') return inst;
        const def = inst.def ?? inst.weaponDef ?? combat?.weaponDefs?.[inst.defId ?? inst.id];
        if (def) return def;
      }
    } catch { /* combat still booting */ }
    return FALLBACK_WEAPON;
  }

  _weaponCondition() {
    try {
      const inst = this.ctx.get('combat')?.equippedWeapon?.();
      const c = inst?.condition;
      if (typeof c === 'number') return c > 1 ? c / 100 : c;
    } catch { /* noop */ }
    return 0.82;
  }

  _chanceInputs() {
    const ctx = this.ctx;
    const st = ctx.state.player;
    const def = this._weaponDef();
    const player = ctx.get('player');
    const hours = ctx.state.world?.time ?? 12;
    const daylight = hours > 6.5 && hours < 18.5 ? 1 : hours > 5 && hours < 20 ? 0.65 : 0.34;
    this._eyeOf(this._eye);
    return {
      eye: this._eye,
      spread: def.spread ?? FALLBACK_WEAPON.spread,
      range: def.range ?? FALLBACK_WEAPON.range,
      pellets: def.pellets ?? 1,
      skill: st.skills[def.skill ?? 'smallGuns'] ?? 15,
      perception: st.special.perception,
      weaponCondition: this._weaponCondition(),
      armCondition: Math.min(st.limbs.leftArm, st.limbs.rightArm),
      crouching: !!player?.isCrouching,
      playerMoving: (player?.speed ?? 0) > 0.4,
      light: daylight,
    };
  }

  /** Public: the exact number that will be rolled. */
  hitChance(entity, limb) {
    if (!entity || !LIMBS.includes(limb)) return 0;
    const live = this.targeting.find(entity);
    if (live && this.isActive()) return live.limbs.get(limb)?.chance ?? 0;
    const slot = this.probe.solo(this.ctx, entity, this._t);
    if (!slot) return 0;
    const ls = slot.limbs.get(limb);
    if (!ls) return 0;
    return this.probe.score(this.ctx, slot, ls, this._chanceInputs()).chance;
  }

  // ------------------------------------------------------------- time scale

  _setScale(to, dur) {
    this._ramp.from = this.ctx.time.scale;
    this._ramp.to = to;
    this._ramp.t = 0;
    this._ramp.dur = Math.max(0.016, dur);
  }

  _crush(scale, seconds) {
    this._crushUntil = this._t + seconds;
    this._setScale(scale, 0.03);
  }

  _tickScale(rawDt) {
    const r = this._ramp;
    if (this._crushUntil > 0 && this._t > this._crushUntil) {
      this._crushUntil = -1;
      this._setScale(this._baseScale, 0.14);
    }
    if (r.t < r.dur) {
      r.t = Math.min(r.dur, r.t + rawDt);
      const u = easeInOutSine(r.t / r.dur);
      this.ctx.time.scale = r.from + (r.to - r.from) * u;
    } else if (this.isActive() || Math.abs(this.ctx.time.scale - 1) > 1e-4) {
      this.ctx.time.scale = r.to;
    }
  }

  // ---------------------------------------------------------------- overlay

  _placeReadout() {
    const r = this._readout;
    if (!r) return;
    const e = r.entity;
    const slot = e ? this.targeting.find(e) : null;
    const ls = slot?.limbs.get(r.limb);
    if (ls && ls.onScreen) { r.x = ls.sx; r.y = ls.sy; }
    else if (!r.x && !r.y) { r.x = this.overlay.w * 0.5; r.y = this.overlay.h * 0.46; }
  }

  _overlayState() {
    const q = this.queue.shots;
    let sig = '';
    for (const s of q) sig += `${s.limb}${Math.round(s.chance * 100)}${s.ap}${s.crit ? 'C' : ''}|`;
    sig += `${q.length}|${this._exec.index}|${this.phase}`;

    const weapon = this._weaponDef();
    const nextCost = ShotQueue.apCostFor(weapon, this.ctx.state.player.special.agility);

    return {
      phase: this.phase,
      fade: this._fade,
      pulse: this._pulse,
      timeScale: this.ctx.time.scale,
      targets: this.targeting.targets,
      focus: this.focus,
      focusLimb: this.focusLimb,
      queue: q,
      queueSig: sig,
      activeShot: this._exec.index,
      ap: this.ctx.state.player.ap,
      maxAp: this.ctx.state.player.maxAp,
      pendingCost: this.queue.spent,
      nextCost: this.phase === 'targeting' ? nextCost : 0,
      killProb: this.queue.bestKillProbability(),
      crit: this.crit,
      weaponName: weapon.name ?? 'UNARMED',
      readout: this._readout && this._readout.age < 1.35 ? this._readout : null,
      banner: this._banner && this._banner.age < 1.6 ? this._banner : null,
      message: this._message,
      simulated: this._simulated,
    };
  }

  // ------------------------------------------------------------------ audio

  _sfx(id, opts) {
    try { this.ctx.get('audio')?.play?.(id, opts); } catch { /* audio offline */ }
  }

  _startDrone() {
    if (this._drone) return;
    this._drone = true;
    try { this.ctx.get('audio')?.play?.('amb.rumble', { volume: 0.22, loop: true, id: 'vats.drone' }); }
    catch { /* audio offline */ }
  }

  _stopDrone() {
    if (!this._drone) return;
    this._drone = false;
    try { this.ctx.get('audio')?.stop?.('amb.rumble'); } catch { /* audio offline */ }
  }

  // ------------------------------------------------------------ simulation

  _spawnSim(distance = 11) {
    this._reapSims(true);
    if (this._sim.length) return this._sim[0];
    const ctx = this.ctx;
    this._eyeOf(this._v);
    this._fwd.set(0, 0, -1).applyQuaternion(ctx.camera.quaternion);
    this._fwd.y = 0;
    if (this._fwd.lengthSq() < 1e-5) this._fwd.set(0, 0, -1);
    this._fwd.normalize();
    // Try a few placements — the player may be on an overpass deck or in a
    // doorway, and a simulation target you cannot see is no use to anyone.
    const eyeY = this._v.y;
    let placed = null;
    for (const d of [distance, distance * 0.7, distance * 0.45]) {
      const x = this._v.x + this._fwd.x * d;
      const z = this._v.z + this._fwd.z * d;
      let ground = eyeY - 1.68;
      try { ground = ctx.collision?.heightAt?.(x, z) ?? ground; } catch { /* no terrain */ }
      for (const y of [ground, eyeY - 1.68]) {
        this._v2.set(x, y + 1.52, z);
        let clear = true;
        try { clear = ctx.collision?.hasLineOfSight?.(this._v, this._v2) ?? true; } catch { clear = true; }
        if (clear) { placed = new THREE.Vector3(x, y, z); break; }
      }
      if (placed) break;
    }
    if (!placed) placed = new THREE.Vector3(this._v.x + this._fwd.x * 6, eyeY - 1.68, this._v.z + this._fwd.z * 6);

    const dummy = new DummyTarget(ctx, placed);
    dummy.root.lookAt(this._v.x, placed.y + 1.4, this._v.z);
    dummy.root.rotation.x = 0;
    dummy.root.rotation.z = 0;
    this._sim.push(dummy);
    return dummy;
  }

  /** Clear out simulation bodies that have finished falling over. */
  _reapSims(force = false) {
    for (let i = this._sim.length - 1; i >= 0; i--) {
      const s = this._sim[i];
      if (!s.isAlive && (force || s._dead > 2.5)) { s.dispose(); this._sim.splice(i, 1); }
    }
  }

  _clearSim() {
    for (const s of this._sim) s.dispose();
    this._sim.length = 0;
  }

  // -------------------------------------------------------------------- debug

  _installDebug() {
    const self = this;
    /** `__vatsDebug__()` force-enters with a simulation target if needed. */
    const dbg = function vatsDebug(mode) {
      if (mode === 'killcam') return dbg.killcam();
      return dbg.demo();
    };

    dbg.demo = (distance = 11) => {
      if (self.isActive()) return true;
      self.ctx.state.player.ap = Math.max(self.ctx.state.player.ap, 1);
      if (!self.targeting.acquire(self.ctx, {
        origin: self._eyeOf(self._v2), radius: RANGE, force: true, now: self._t,
      }).length) {
        self._clearSim();          // re-place rather than reuse a stale body
        self._spawnSim(distance);
      }
      return self.enter({ allowSim: true });
    };

    dbg.spawn = (distance = 11) => self._spawnSim(distance);
    dbg.enter = (o) => self.enter(o ?? { allowSim: true });
    dbg.exit = () => self.exit();
    dbg.cancel = () => self.cancel();
    dbg.queue = (n = 1, limb = null) => {
      let ok = 0;
      for (let i = 0; i < n; i++) if (self.queueShot(null, limb)) ok++;
      return ok;
    };
    dbg.execute = () => self.execute();

    /**
     * Force a kill cam on demand: clear whatever is queued, put one guaranteed
     * lethal critical on the focused target and commit it. This is the hook the
     * visual reviewer uses to capture a kill-cam frame.
     */
    dbg.killcam = (limb = 'head') => {
      if (!self.isActive()) dbg.demo();
      if (self.phase !== 'targeting' && self.phase !== 'entering') return false;
      if (!self.focus) return false;
      while (self.queue.length) self.unqueueLast();
      self.focusLimb = limb;
      if (!self.queueShot(null, limb)) {
        // Occluded or destroyed limb — force it through anyway for the capture.
        const t = self.focus;
        const ls = t.limbs.get(limb);
        if (ls) { ls.destroyed = false; ls.chance = Math.max(ls.chance, 0.5); ls.visibility = 1; }
        if (!self.queueShot(null, limb)) return false;
      }
      const s = self.queue.shots[self.queue.shots.length - 1];
      if (s) { s.chance = 1; s.forceLethal = true; s.crit = true; }
      return self.execute();
    };

    dbg.chance = (entity, limb) => self.hitChance(entity ?? self.focus?.entity, limb ?? self.focusLimb);
    dbg.state = () => ({
      phase: self.phase,
      timeScale: self.ctx.time.scale,
      targets: self.targeting.targets.length,
      focus: self.focus?.name ?? null,
      limb: self.focusLimb,
      queue: self.queue.shots.map((s) => ({ limb: s.limb, chance: +s.chance.toFixed(3), ap: s.ap })),
      ap: self.ctx.state.player.ap,
      crit: { ...self.crit },
      simulated: self._simulated,
      message: self._message,
      sims: self._sim.length,
    });
    /** Screen-space dump of the focused target, for diagnosing the overlay. */
    dbg.project = () => {
      const t = self.focus;
      if (!t) return null;
      self.targeting.project(self.ctx, self.overlay.w, self.overlay.h);
      const out = { name: t.name, onScreen: t.onScreen, sx: Math.round(t.sx), sy: Math.round(t.sy), limbs: {} };
      for (const l of LIMBS) {
        const s = t.limbs.get(l);
        out.limbs[l] = {
          sx: Math.round(s.sx), sy: Math.round(s.sy), sr: Math.round(s.sr),
          on: s.onScreen, vis: +s.visibility.toFixed(2), pct: Math.round(s.chance * 100),
          dead: s.destroyed, c: [+s.center.x.toFixed(2), +s.center.y.toFixed(2), +s.center.z.toFixed(2)],
          r: +s.radius.toFixed(2),
        };
      }
      out.canvas = [self.overlay.w, self.overlay.h];
      out.cam = self.ctx.camera.position.toArray().map((n) => +n.toFixed(2));
      return out;
    };

    dbg.breakdown = (limb = null) => {
      const t = self.focus;
      if (!t) return null;
      const ls = t.limbs.get(limb ?? self.focusLimb);
      return ls?.detail ?? null;
    };

    window.__vatsDebug__ = dbg;
  }
}

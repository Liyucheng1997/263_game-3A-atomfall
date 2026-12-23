import { injectStyle, releaseStyle } from './hud/style.js';
import { el, Text, SegBar, clamp, clamp01, replay } from './hud/dom.js';
import { Vitals } from './hud/Vitals.js';
import { Ammo } from './hud/Ammo.js';
import { Compass } from './hud/Compass.js';
import { Crosshair } from './hud/Crosshair.js';
import { Stealth } from './hud/Stealth.js';
import { Feedback } from './hud/Feedback.js';
import { Notifications } from './hud/Notifications.js';
import { Prompt } from './hud/Prompt.js';
import { Overlays } from './hud/Overlays.js';
import { Objectives } from './hud/Objectives.js';
import { installDebug } from './hud/debug.js';

/**
 * ATOMFALL — heads-up display.
 *
 * The HUD is not a panel floating in front of the camera. It is the glow of the
 * Pip-Boy's tube reflected onto the inside of the player's visor: one phosphor
 * green, scanlines, bloom, a chromatic fringe, and a faint outward curve toward
 * the corners. The centre of the screen stays clean.
 *
 * Implementation is DOM + CSS + inline SVG layered over the WebGL canvas:
 * vector-crisp at any device pixel ratio, animated on the compositor, and free
 * of the per-frame texture uploads a canvas overlay would cost. Everything is
 * driven from `ctx.time.rawDt`, so V.A.T.S. time dilation never slows the
 * interface down.
 *
 * Budget discipline:
 *   - text nodes are written only when their value changes (see dom.js `Text`)
 *   - continuous motion is `transform` / `opacity` only — no layout properties
 *   - the only layout *reads* happen in resize()
 *   - entity and weapon polling run at 4-5Hz, never per frame
 *
 * Provides service `hud` (see README.md).
 */
export class Hud {
  constructor() {
    this.name = 'hud';
    this.label = 'PROJECTING HUD';
    this.order = 60;

    this.wanted = true;           // what the game asked for
    this.scanlines = true;
    this.perfOn = false;
    this.damageNumbers = true;

    this._pipboyOpen = false;
    this._vats = false;
    this._now = 0;
    this._selfMs = 0;
    this._peakMs = 0;
    this._pendingLevelUp = 0;
    this._offs = [];
  }

  // ------------------------------------------------------------------- init

  init(ctx) {
    this.ctx = ctx;
    injectStyle();

    const root = el('div', 'atf-hud', document.body);
    root.setAttribute('aria-hidden', 'true');
    this.root = root;
    const stage = el('div', 'atf-stage', root);
    this.stage = stage;

    // Full-screen effect layers sit under the readouts. Note there is no
    // global scanline layer — scanlines are scoped to HUD clusters and panels
    // so the 3D viewport is never veiled.
    this.feedback = new Feedback(stage, ctx);

    // ---- corner clusters --------------------------------------------------
    this.vitals = new Vitals(stage, ctx);
    this.ammo = new Ammo(stage, ctx);

    // Both top corners get the CRT plate too — phosphor over a bright sky is
    // otherwise unreadable, and the wasteland sky is bright most of the day.
    const tl = el('div', 'atf-corner atf-tl atf-crt', stage);
    const tr = el('div', 'atf-corner atf-tr atf-crt', stage);
    this.fxRow = el('div', 'atf-fx', tr);
    this.perf = el('div', 'atf-perf', tr);
    this.perfText = new Text(this.perf);
    this.feedback.attachEffectRow(this.fxRow);

    const bc = el('div', 'atf-bc', stage);
    this.notifications = new Notifications(tl, bc, ctx);
    this.notifications.attachBanner(stage);
    this.compass = new Compass(bc, ctx);
    this._buildXp(bc);

    // ---- centre -----------------------------------------------------------
    const centre = el('div', 'atf-centre', stage);
    this.crosshair = new Crosshair(centre, ctx);
    this.stealth = new Stealth(centre, ctx);
    this.prompt = new Prompt(centre);
    this.objectives = new Objectives(stage, ctx);

    // ---- full-screen states ----------------------------------------------
    this.overlays = new Overlays(stage, ctx, this);

    this._wireEvents(ctx);
    this._installKeys();
    this.resize(ctx.container.clientWidth, ctx.container.clientHeight, ctx);

    ctx.provide('hud', this._service());
    installDebug(this, ctx);
  }

  _buildXp(parent) {
    const wrap = el('div', 'atf-xp', parent);
    const lvl = el('div', 'atf-xp-lvl', wrap);
    lvl.textContent = 'LVL ';
    this.xpLevel = new Text(el('b', null, lvl, '1'));
    this.xpBar = new SegBar(wrap, 40, 'thin');
    this.xpRoot = wrap;
    this._xpRatio = -1;
  }

  // ----------------------------------------------------------------- events

  _wireEvents(ctx) {
    const bus = ctx.bus;
    const on = (ch, fn) => this._offs.push(bus.on(ch, fn));

    on('ui:notify', (p) => this.notifications.notify(p?.text, p?.kind, p ?? {}));
    on('ui:subtitle', (p) => this.notifications.showSubtitle(p?.text, p?.ms ?? 3200, p?.speaker));
    on('ui:prompt', (p) => this.prompt.set(p?.text, p?.key ?? 'E', p?.icon ?? p?.kind ?? null));
    on('ui:promptClear', () => this.prompt.clear());

    on('world:discovered', (p) => {
      this.notifications.showDiscovery(p?.label ?? p?.locationId);
      this.notifications.notify(p?.label ?? 'NEW LOCATION', 'discovery');
      this.compass.onDiscovered(p?.locationId);
    });
    on('world:lootOpened', (p) => {
      if (p?.container) this.notifications.notify(String(p.container), 'item');
    });

    on('player:xp', (p) => {
      if (p?.amount > 0) {
        this.notifications.notify(p.reason ? `+${Math.round(p.amount)} XP — ${p.reason}` : `+${Math.round(p.amount)} XP`, 'xp');
      }
    });
    on('player:levelUp', (p) => {
      const lv = p?.level ?? ctx.state.player.level;
      this.overlays.showLevelUpFlourish(lv);
      this.notifications.notify(`LEVEL ${lv} ATTAINED`, 'xp');
      replay(this.xpRoot, 'flourish');
      this._pendingLevelUp = this._now + 2.6;
    });
    on('player:died', (p) => this.overlays.showDeath(p?.source));
    on('player:limbCrippled', (p) => {
      this.notifications.notify(`${String(p?.limb ?? 'limb').replace(/([A-Z])/g, ' $1')} CRIPPLED`, 'danger');
    });

    on('combat:kill', (p) => {
      const label = p?.entity?.label ?? p?.entity?.defId ?? null;
      if (label) this.notifications.notify(`${String(label).replace(/_/g, ' ')} KILLED`, 'info');
    });

    on('pipboy:opened', () => { this._pipboyOpen = true; this._applyVisibility(); });
    on('pipboy:closed', () => { this._pipboyOpen = false; this._applyVisibility(); });
    on('dialogue:opened', () => this.crosshair.setState('hidden'));
    on('dialogue:closed', () => this.crosshair.setState('default'));

    on('vats:enter', () => this._setVats(true));
    on('vats:exit', () => this._setVats(false));

    on('engine:quality', () => this.overlays.syncSettings());
  }

  _installKeys() {
    this._onKeyDown = (e) => {
      if (e.repeat) return;
      // Capture phase + stopPropagation so a modal genuinely eats the key
      // instead of it also reaching Input and, say, raising the Pip-Boy.
      if (this.overlays.onKey(e.code)) { e.preventDefault(); e.stopPropagation(); return; }
      if (this._pipboyOpen) return;
      if (e.code === 'KeyO') { e.preventDefault(); this.overlays.toggleSettings(); }
      else if (e.code === 'KeyP') { e.preventDefault(); this.setPerf(!this.perfOn); }
    };
    window.addEventListener('keydown', this._onKeyDown, true);
  }

  // ------------------------------------------------------------------ state

  _setVats(on) {
    if (on === this._vats) return;
    this._vats = on;
    this.root.classList.toggle('is-vats', on);
    // V.A.T.S. does the aiming for you — the reticle would only be noise.
    this.crosshair.setState(on ? 'hidden' : 'default');
  }

  _applyVisibility() {
    const visible = this.wanted && !this._pipboyOpen;
    this.root.classList.toggle('is-hidden', !visible);
  }

  setVisible(v) {
    this.wanted = !!v;
    this._applyVisibility();
    this.overlays.syncSettings();
  }

  /** Death: everything but the death panel fades to nothing. */
  setDying(v) { this.root.classList.toggle('is-dying', !!v); }

  /** A full-screen panel is up: readouts drop back so the panel reads first. */
  setModal(v) { this.root.classList.toggle('is-modal', !!v); }

  setScanlines(v) {
    this.scanlines = !!v;
    this.root.classList.toggle('no-scan', !this.scanlines);
    this.overlays.syncSettings();
  }

  setPerf(v) {
    this.perfOn = !!v;
    this.perf.classList.toggle('on', this.perfOn);
    this.overlays.syncSettings();
  }

  setDamageNumbers(v) {
    this.damageNumbers = !!v;
    this.crosshair.showDamageNumbers = this.damageNumbers;
    this.overlays.syncSettings();
  }

  // ----------------------------------------------------------------- layout

  resize(w, h, ctx) {
    if (!this.root || !w || !h) return;
    // Whole-pixel metrics: segmented bars and tick marks must land on device
    // pixels or the whole thing turns to mush at fractional DPR.
    const u = clamp(Math.round(h * 0.0078), 6, 12);
    const sw = Math.max(3, Math.round(u * 0.78));
    const sgap = Math.max(1, Math.round(u * 0.3));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scan = Math.max(1.5, Math.round((3 / dpr) * 100) / 100);

    const s = this.root.style;
    s.setProperty('--u', `${u}px`);
    s.setProperty('--sw', `${sw}px`);
    s.setProperty('--sgap', `${sgap}px`);
    s.setProperty('--scan', `${scan}px`);
    s.setProperty('--blade', `${Math.round(u * 1.8)}px`);

    this.compass.layout(w);
    this.crosshair.setMetrics(Math.round(u * 1.8), u);
  }

  // ------------------------------------------------------------------ frame

  lateUpdate(ctx) {
    const t0 = this.perfOn ? performance.now() : 0;
    const dt = ctx.time.rawDt;          // never `dt` — V.A.T.S. must not slow the HUD
    this._now += dt;
    const now = this._now;

    this.vitals.update(ctx, now, dt);
    this.ammo.update(ctx, now, dt);
    this.compass.update(ctx, now);
    this.crosshair.update(ctx, now, dt);
    this.stealth.update(ctx, now, dt);
    this.feedback.update(ctx, now);
    this.notifications.update(ctx, now, dt);
    this.objectives.update(ctx);
    this._updateXp(ctx, now);

    if (this._pendingLevelUp && now >= this._pendingLevelUp) {
      this._pendingLevelUp = 0;
      if (!this.overlays.deathOn) this.overlays.openLevelUp();
    }

    if (this.perfOn && now >= (this._nextPerf ?? 0)) {
      this._nextPerf = now + 0.25;
      const r = ctx.renderer.info.render;
      this.perfText.set(
        `${ctx.time.fps.toFixed(0).padStart(3)} FPS\n` +
        `${String(r.calls).padStart(4)} DRAW\n` +
        `${(r.triangles / 1000).toFixed(0).padStart(4)}K TRI\n` +
        `${this._selfMs.toFixed(2).padStart(5)} MS HUD\n` +
        `${this._peakMs.toFixed(2).padStart(5)} MS PEAK`
      );
      this._peakMs = 0;
    }
    if (this.perfOn) {
      const ms = performance.now() - t0;
      this._selfMs += (ms - this._selfMs) * 0.1;
      if (ms > this._peakMs) this._peakMs = ms;
    }
  }

  _updateXp(ctx, now) {
    const p = ctx.state.player;
    const ratio = clamp01(p.xp / Math.max(1, p.xpToNext));
    const q = Math.round(ratio * 40) / 40;
    if (q !== this._xpRatio) {
      this._xpRatio = q;
      this.xpBar.set(ratio, now);
    }
    this.xpBar.tick(now);
    this.xpLevel.set(String(p.level));
  }

  // ---------------------------------------------------------------- service

  _service() {
    const hud = this;
    return {
      notify: (text, kind = 'info', opts) => hud.notifications.notify(text, kind, opts),
      showSubtitle: (text, ms = 3200, speaker = '') => hud.notifications.showSubtitle(text, ms, speaker),
      showDiscovery: (label) => hud.notifications.showDiscovery(label),
      setCrosshair: (state) => hud.crosshair.setState(state),
      setPrompt: (text, key = 'E', icon = null) => hud.prompt.set(text, key, icon),
      clearPrompt: () => hud.prompt.clear(),
      // ENTITIES normally drives this through `ai:stealthState`; this is here
      // for one-off scripted pushes (STORY set-pieces, tutorials).
      setStealthState: (level, meter) => hud.stealth.set(level, meter),
      setVisible: (v) => hud.setVisible(v),
      showDeathScreen: (source) => hud.overlays.showDeath(source),
      hideDeathScreen: () => hud.overlays.hideDeath(),
      showDamageDirection: (deg) => hud.feedback.showArc(deg),
      compass: {
        addMarker: (m) => hud.compass.addMarker(m),
        removeMarker: (id) => hud.compass.removeMarker(id),
        clear: () => hud.compass.clear(),
      },
      get isDead() { return hud.overlays.deathOn; },
    };
  }

  // ---------------------------------------------------------------- cleanup

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown, true);
    for (const off of this._offs) off?.();
    this._offs.length = 0;
    this.vitals?.dispose();
    this.ammo?.dispose();
    this.compass?.dispose();
    this.crosshair?.dispose();
    this.stealth?.dispose();
    this.feedback?.dispose();
    this.objectives?.dispose();
    this.root?.remove();
    releaseStyle();
    if (window.__hudDebug__) delete window.__hudDebug__;
  }
}

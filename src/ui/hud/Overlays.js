import { el, Text, replay, hhmmss, leader } from './dom.js';

/**
 * Full-screen states: the death screen, the level-up flourish and allocation
 * panel, and the quality/settings overlay.
 *
 * All three are inert until shown; the death screen is the only one that takes
 * over input, and it does so by emitting `player:freeze` rather than reaching
 * into the player controller.
 */

const SPECIAL = [
  ['strength', 'STRENGTH'], ['perception', 'PERCEPTION'], ['endurance', 'ENDURANCE'],
  ['charisma', 'CHARISMA'], ['intelligence', 'INTELLIGENCE'], ['agility', 'AGILITY'], ['luck', 'LUCK'],
];

const SKILLS = [
  ['smallGuns', 'SMALL GUNS'], ['energyWeapons', 'ENERGY WEAPONS'], ['explosives', 'EXPLOSIVES'],
  ['melee', 'MELEE'], ['unarmed', 'UNARMED'], ['sneak', 'SNEAK'], ['lockpick', 'LOCKPICK'],
  ['science', 'SCIENCE'], ['repair', 'REPAIR'], ['medicine', 'MEDICINE'], ['speech', 'SPEECH'],
  ['barter', 'BARTER'], ['survival', 'SURVIVAL'],
];

export class Overlays {
  constructor(root, ctx, hud) {
    this.ctx = ctx;
    this.hud = hud;
    this._startedAt = ctx.time.elapsed;

    this._buildDeath(root);
    this._buildLevelUp(root);
    this._buildSettings(root);
    this._buildPause(root);
    this._loadPrefs();
  }

  // ------------------------------------------------------------------ death

  _buildDeath(root) {
    this.death = el('div', 'atf-full atf-death', root);
    el('div', 'closer', this.death);
    const card = el('div', 'atf-death-card', this.death);
    el('h1', null, card, 'YOU DIED');
    el('div', 'atf-rule', card);
    this.deathStats = new Text(el('pre', 'atf-death-stats', card, ''));
    el('div', 'atf-rule', card);
    this.deathCta = el('div', 'atf-death-cta', card, '[ R ]  RETURN TO THE WASTELAND');
    this.deathOn = false;
    this._reloadRequested = false;

    // Core answers `game:reload` with a respawn and then `game:reloaded`.
    this.ctx.bus.on('game:reloaded', () => this.hideDeath());
    this.ctx.bus.on('player:respawned', ({ capsLost } = {}) => {
      if (capsLost > 0) this.hud.notifications.notify(`${capsLost} CAPS LOST`, 'warning');
    });
  }

  showDeath(source = 'UNKNOWN') {
    if (this.deathOn) return;
    this.deathOn = true;
    this._reloadRequested = false;
    this.deathCta.textContent = '[ R ]  RETURN TO THE WASTELAND';
    const s = this.ctx.state;
    const p = s.player;
    const cause = String(
      typeof source === 'string' ? source : (source?.label ?? source?.defId ?? source?.name ?? 'UNKNOWN')
    ).toUpperCase();
    this.deathStats.set([
      leader('CAUSE OF DEATH', cause),
      leader('LEVEL REACHED', String(p.level)),
      leader('CONFIRMED KILLS', String(s.stats?.kills ?? 0)),
      leader('SITES DISCOVERED', String(s.discovered?.size ?? 0)),
      leader('DISTANCE WALKED', `${Math.round(s.stats?.distanceWalked ?? 0)} M`),
      leader('CAPS ON PERSON', String(p.caps ?? 0)),
      leader('TIME SURVIVED', hhmmss(this.ctx.time.elapsed - this._startedAt)),
    ].join('\n'));
    this.death.classList.add('on');
    this.hud.setDying(true);
    this.ctx.bus.emit('player:freeze', { frozen: true });
  }

  hideDeath() {
    if (!this.deathOn) return;
    this.deathOn = false;
    this.death.classList.remove('on');
    this.hud.setDying(false);
    this.ctx.bus.emit('player:freeze', { frozen: false });
  }

  // --------------------------------------------------------------- level up

  _buildLevelUp(root) {
    this.flourish = el('div', 'atf-lvl-flourish', root);
    el('div', 'small', this.flourish, 'PROFICIENCY THRESHOLD REACHED');
    this.flourishBig = new Text(el('div', 'big', this.flourish, 'LEVEL 2'));

    this.lvl = el('div', 'atf-full atf-lvl interactive', root);
    const panel = el('div', 'atf-panel', this.lvl);
    el('h2', null, panel, 'LEVEL UP');
    this.lvlSub = new Text(el('div', 'sub', panel, ''));
    el('div', 'atf-rule', panel);
    this.lvlPoints = new Text(el('b', null, el('div', 'atf-points', panel, 'POINTS REMAINING ')));

    el('div', 'sub', panel, 'S.P.E.C.I.A.L.');
    const sgrid = el('div', 'atf-grid', panel);
    el('div', 'sub', panel, 'SKILLS');
    const kgrid = el('div', 'atf-grid', panel);

    this.rows = [];
    const mkRow = (host, key, label, group) => {
      const row = el('div', 'atf-alloc', host);
      el('div', 'nm', row, label);
      // SPECIAL costs 4 points a rank (GameState.allocate) — say so, rather
      // than letting the player discover it by watching the counter drop.
      if (group === 'special') el('div', 'cost', row, '×4');
      const vl = new Text(el('div', 'vl', row, '0'));
      const dl = new Text(el('div', 'dl', row, ''));
      const entry = { key, label, group, row, vl, dl, spent: 0 };
      row.addEventListener('mouseenter', () => this._select(this.rows.indexOf(entry)));
      row.addEventListener('click', () => { this._select(this.rows.indexOf(entry)); this._spend(1); });
      row.addEventListener('contextmenu', (e) => { e.preventDefault(); this._select(this.rows.indexOf(entry)); this._spend(-1); });
      this.rows.push(entry);
    };
    for (const [k, l] of SPECIAL) mkRow(sgrid, k, l, 'special');
    for (const [k, l] of SKILLS) mkRow(kgrid, k, l, 'skill');

    el('div', 'atf-rule', panel);
    const foot = el('div', 'foot', panel);
    foot.textContent = 'W / S SELECT  ·  A / D  OR CLICK TO ASSIGN  ·  ENTER CONFIRM';
    this.lvlSel = -1;
    this.lvlOn = false;
    this._pending = 0;
  }

  showLevelUpFlourish(level) {
    this.flourishBig.set(`LEVEL ${level}`);
    replay(this.flourish, 'on');
  }

  openLevelUp() {
    if (this.lvlOn) return;
    const p = this.ctx.state.player;
    this.lvlOn = true;
    this._pending = p.skillPoints ?? 0;
    for (const r of this.rows) r.spent = 0;
    this.lvlSub.set(`${p.name ?? 'VAULT DWELLER'} — LEVEL ${p.level}`);
    this._refreshLevelUp();
    this.rows[this.lvlSel]?.row.classList.remove('sel');
    this.lvlSel = -1;
    this._select(0);
    this.lvl.classList.add('on');
    this.hud.setModal(true);
    this.ctx.bus.emit('player:freeze', { frozen: true });
    this.ctx.input.exitLock?.();
  }

  closeLevelUp(commit = true) {
    if (!this.lvlOn) return;
    this.lvlOn = false;
    if (commit) {
      // Everything goes through GameState.allocate — it owns the cost rules,
      // the caps, refreshDerived() and the state:allocated event. The panel
      // only stages the choice; it never writes player.special / player.skills.
      const rejected = [];
      for (const r of this.rows) {
        if (!r.spent) continue;
        const res = this.ctx.state.allocate(r.group, r.key, r.spent);
        if (!res?.ok) rejected.push(`${r.label}: ${res?.reason ?? 'refused'}`);
      }
      if (rejected.length) {
        console.warn('[hud] allocation rejected', rejected);
        this.hud.notifications.notify('ALLOCATION REFUSED', 'warning');
      }
    }
    this.lvl.classList.remove('on');
    this.hud.setModal(false);
    this.ctx.bus.emit('player:freeze', { frozen: false });
  }

  _select(i) {
    if (i < 0 || i >= this.rows.length || i === this.lvlSel) return;
    this.rows[this.lvlSel]?.row.classList.remove('sel');
    this.lvlSel = i;
    this.rows[i].row.classList.add('sel');
  }

  _spend(delta) {
    const r = this.rows[this.lvlSel];
    if (!r) return;
    const p = this.ctx.state.player;
    const base = r.group === 'special' ? (p.special[r.key] ?? 0) : (p.skills[r.key] ?? 0);
    const capV = r.group === 'special' ? 10 : 100;
    const cost = r.group === 'special' ? 4 : 1;   // matches GameState.allocate
    if (delta > 0) {
      if (this._pending < cost || base + r.spent >= capV) return;
      r.spent += 1;
      this._pending -= cost;
    } else {
      if (r.spent <= 0) return;
      r.spent -= 1;
      this._pending += cost;
    }
    this._refreshLevelUp();
  }

  _refreshLevelUp() {
    const p = this.ctx.state.player;
    this.lvlPoints.set(String(this._pending));
    for (const r of this.rows) {
      const base = r.group === 'special' ? (p.special[r.key] ?? 0) : (p.skills[r.key] ?? 0);
      r.vl.set(String(base + r.spent));
      r.dl.set(r.spent ? `+${r.spent}` : '');
    }
  }

  // --------------------------------------------------------------- settings

  _buildSettings(root) {
    this.settings = el('div', 'atf-full atf-set interactive', root);
    const panel = el('div', 'atf-panel', this.settings);
    el('h2', null, panel, 'SYSTEM CONFIG');
    el('div', 'sub', panel, 'PIP-OS v7.1.0.8 — DISPLAY SUBSYSTEM');
    el('div', 'atf-rule', panel);

    this.qualityBtns = {};
    const qrow = el('div', 'atf-opt', panel);
    el('div', 'lbl', qrow, 'RENDER QUALITY');
    for (const lv of ['low', 'medium', 'high', 'ultra']) {
      const b = el('button', 'atf-btn', qrow, lv);
      b.addEventListener('click', () => this.setQuality(lv));
      this.qualityBtns[lv] = b;
    }

    // --- the ones that decide whether a shooter feels right in the hand
    this.sliders = {};
    const slider = (key, label, min, max, step, fmt) => {
      const row = el('div', 'atf-opt', panel);
      el('div', 'lbl', row, label);
      const s = el('input', 'atf-range', row);
      Object.assign(s, { type: 'range', min, max, step });
      const v = el('span', 'val', row, '');
      s.addEventListener('input', () => { this.prefs[key] = Number(s.value); this._applyPrefs(); });
      this.sliders[key] = { s, v, fmt };
    };
    slider('sens', 'MOUSE SENSITIVITY', 0.2, 3, 0.05, (x) => x.toFixed(2));
    slider('fov', 'FIELD OF VIEW', 60, 105, 1, (x) => `${x}°`);
    slider('bob', 'HEAD BOB', 0, 1.5, 0.05, (x) => `${Math.round(x * 100)}%`);
    slider('volume', 'MASTER VOLUME', 0, 1, 0.05, (x) => `${Math.round(x * 100)}%`);
    const irow = el('div', 'atf-opt', panel);
    el('div', 'lbl', irow, 'INVERT LOOK');
    this.invBtn = el('button', 'atf-btn', irow, 'OFF');
    this.invBtn.addEventListener('click', () => { this.prefs.invert = !this.prefs.invert; this._applyPrefs(); });

    const srow = el('div', 'atf-opt', panel);
    el('div', 'lbl', srow, 'HUD SCANLINES');
    this.scanBtn = el('button', 'atf-btn on', srow, 'ON');
    this.scanBtn.addEventListener('click', () => this.hud.setScanlines(!this.hud.scanlines));

    const prow = el('div', 'atf-opt', panel);
    el('div', 'lbl', prow, 'PERFORMANCE READOUT');
    this.perfBtn = el('button', 'atf-btn', prow, 'OFF');
    this.perfBtn.addEventListener('click', () => this.hud.setPerf(!this.hud.perfOn));

    const drow = el('div', 'atf-opt', panel);
    el('div', 'lbl', drow, 'DAMAGE NUMBERS');
    this.dmgBtn = el('button', 'atf-btn on', drow, 'ON');
    this.dmgBtn.addEventListener('click', () => this.hud.setDamageNumbers(!this.hud.damageNumbers));

    const hrow = el('div', 'atf-opt', panel);
    el('div', 'lbl', hrow, 'HUD VISIBLE');
    this.visBtn = el('button', 'atf-btn on', hrow, 'ON');
    this.visBtn.addEventListener('click', () => this.hud.setVisible(!this.hud.wanted));

    el('div', 'atf-rule', panel);
    el('div', 'foot', panel, 'O BACK  ·  P PERFORMANCE READOUT  ·  1 2 3 QUALITY');
    this.settingsOn = false;
  }

  // ----------------------------------------------------------------- pause

  /**
   * Losing the pointer pauses. Esc used to hand the mouse back and leave the
   * raiders shooting; now the world holds still until you click back in.
   */
  _buildPause(root) {
    this.pause = el('div', 'atf-full atf-pause interactive', root);
    const card = el('div', 'atf-panel', this.pause);
    el('h2', null, card, 'PAUSED');
    el('div', 'atf-rule', card);
    const keys = el('div', 'atf-keys', card);
    for (const [k, t] of [['W A S D', 'MOVE'], ['SHIFT', 'SPRINT'], ['C', 'CROUCH / SLIDE'], ['SPACE', 'JUMP / CLIMB'], ['MOUSE 1 · 2', 'FIRE · AIM'], ['R', 'RELOAD'], ['Q', 'V.A.T.S.'], ['E', 'USE / SEARCH'], ['Z', 'STIMPAK'], ['F', 'TORCH'], ['V', 'BASH'], ['1 – 9', 'WEAPONS'], ['TAB', 'ARMLINK'], ['O', 'SETTINGS']]) { el('b', null, keys, k); el('span', null, keys, t); }
    el('div', 'atf-rule', card);
    const row = el('div', 'atf-opt mid', card);
    const go = el('button', 'atf-btn on', row, 'RESUME'), set = el('button', 'atf-btn', row, 'SETTINGS'), fresh = el('button', 'atf-btn', row, 'NEW GAME');
    go.addEventListener('click', () => this.ctx.input.requestLock());
    set.addEventListener('click', () => this.toggleSettings(true));
    fresh.addEventListener('click', () => {
      if (fresh.textContent !== 'ERASE SAVE?') { fresh.textContent = 'ERASE SAVE?'; return; }
      this.ctx.get('survival')?.clearSave(); location.search = '?new';
    });
    this.freshBtn = fresh;
    this.ctx.bus.on('input:pointerLock', ({ locked }) => {
      if (locked) { this.setPaused(false); this.toggleSettings(false); return; }
      const busy = this.deathOn || this.lvlOn || this.ctx.get('dialogue')?.isOpen?.() || this.ctx.get('pipboy')?.isOpen?.();
      if (!busy) this.setPaused(true);
    });
  }

  setPaused(v) {
    if (this.ctx.paused === v) return;
    this.ctx.paused = v;
    this.freshBtn.textContent = 'NEW GAME';
    this.pause.classList.toggle('on', v);
    this.hud.setModal(v);
    this.ctx.bus.emit('game:paused', { paused: v });
    if (v) this.ctx.get('survival')?.save?.();
  }

  // ----------------------------------------------------------- preferences

  _loadPrefs() {
    this.prefs = { sens: 1, fov: 78, bob: 0.55, volume: 0.8, invert: false, quality: null };
    try { Object.assign(this.prefs, JSON.parse(localStorage.getItem('atomfall.prefs') ?? '{}')); } catch { /* defaults */ }
    this._applyPrefs(false);
    if (this.prefs.quality) this.setQuality(this.prefs.quality);
  }

  _applyPrefs(store = true) {
    const p = this.prefs, i = this.ctx.input;
    i.sensitivity = 0.0020 * p.sens;
    i.invertY = p.invert;
    for (const [k, { s, v, fmt }] of Object.entries(this.sliders)) { s.value = p[k]; v.textContent = fmt(p[k]); }
    this.invBtn.textContent = p.invert ? 'ON' : 'OFF';
    this.invBtn.classList.toggle('on', p.invert);
    this.ctx.bus.emit('settings:changed', p);
    if (store) try { localStorage.setItem('atomfall.prefs', JSON.stringify(p)); } catch { /* private mode */ }
  }

  setQuality(level) {
    this.prefs.quality = level;
    this._applyPrefs();
    try { this.ctx.setQuality(level); } catch (err) { console.warn('[hud] setQuality failed', err); }
    this.syncSettings();
  }

  toggleSettings(force) {
    const next = force === undefined ? !this.settingsOn : !!force;
    if (next === this.settingsOn) return;
    this.settingsOn = next;
    this.settings.classList.toggle('on', next);
    this.pause.classList.toggle('on', !next && !!this.ctx.paused); // one panel at a time
    this.hud.setModal(next || this.ctx.paused);
    if (next) {
      this.syncSettings();
      this.ctx.input.exitLock?.();
    }
  }

  syncSettings() {
    const q = this.ctx.quality;
    for (const k in this.qualityBtns) this.qualityBtns[k].classList.toggle('on', k === q);
    this.scanBtn.textContent = this.hud.scanlines ? 'ON' : 'OFF';
    this.scanBtn.classList.toggle('on', this.hud.scanlines);
    this.perfBtn.textContent = this.hud.perfOn ? 'ON' : 'OFF';
    this.perfBtn.classList.toggle('on', this.hud.perfOn);
    this.dmgBtn.textContent = this.hud.damageNumbers ? 'ON' : 'OFF';
    this.dmgBtn.classList.toggle('on', this.hud.damageNumbers);
    this.visBtn.textContent = this.hud.wanted ? 'ON' : 'OFF';
    this.visBtn.classList.toggle('on', this.hud.wanted);
  }

  /** @returns {boolean} true if the key was consumed */
  onKey(code) {
    if (this.deathOn) {
      if (code === 'KeyR' && !this._reloadRequested) {
        // Ask core to respawn and wait for `game:reloaded` before dismissing,
        // so the screen never clears on a request nothing handled.
        this._reloadRequested = true;
        this.deathCta.textContent = 'RESTORING...';
        this.ctx.bus.emit('game:reload');
        return true;
      }
      return false;
    }
    if (this.lvlOn) {
      switch (code) {
        case 'KeyW': case 'ArrowUp': this._select(this.lvlSel - 1); return true;
        case 'KeyS': case 'ArrowDown': this._select(this.lvlSel + 1); return true;
        case 'KeyD': case 'ArrowRight': case 'Equal': case 'NumpadAdd': this._spend(1); return true;
        case 'KeyA': case 'ArrowLeft': case 'Minus': case 'NumpadSubtract': this._spend(-1); return true;
        case 'Enter': case 'NumpadEnter': this.closeLevelUp(true); return true;
        case 'Escape': this.closeLevelUp(false); return true;
        default: return true;   // swallow everything while the modal is up
      }
    }
    if (this.settingsOn) {
      if (code === 'KeyO' || code === 'Escape') { this.toggleSettings(false); return true; }
      if (code === 'Digit1') { this.setQuality('low'); return true; }
      if (code === 'Digit2') { this.setQuality('medium'); return true; }
      if (code === 'Digit3') { this.setQuality('high'); return true; }
    }
    return false;
  }
}

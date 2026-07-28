import { el, Text, Flag, SegBar, clamp01 } from './dom.js';

/**
 * Bottom-right cluster: weapon readout and the AP bar.
 *
 *      N99 10MM PISTOL              [SEMI]
 *      CND ▮▮▮▮▮▮▯▯▯▯          12 / 96
 *      AP  ████████████████░░░░
 *
 * COMBAT publishes `WeaponInstance` with exactly these fields (CONTRACTS.md §4):
 *   { defId, name, magazine, magazineSize, reserve, condition, fireMode,
 *     isReloading, reloadDuration }
 * so nothing here probes for field-name variants. The panel still degrades to
 * UNARMED when COMBAT is absent or nothing is equipped.
 */
export class Ammo {
  constructor(root, ctx) {
    this.ctx = ctx;
    this.root = el('div', 'atf-corner atf-br atf-crt', root);

    const wpn = el('div', 'atf-wpn', this.root);
    this.name = new Text(el('div', 'atf-wpn-name', wpn, 'UNARMED'));

    const meta = el('div', 'atf-wpn-meta', wpn);
    el('div', 'atf-cap', meta, 'CND');
    this.cndBar = new SegBar(meta, 10, 'thin');
    this.mode = new Text(el('div', 'atf-wpn-mode', meta, '—'));

    // Reload: a bar that actually runs for `reloadDuration` seconds, so the
    // wait has a readable end instead of a word that blinks for a while.
    this.reloadRow = el('div', 'atf-reload', wpn);
    el('div', 'atf-reloading', this.reloadRow, 'RELOADING');
    this.reloadFill = el('i', null, el('div', 'atf-reload-bar', this.reloadRow));
    this.reloadRow.style.display = 'none';

    const arow = el('div', 'atf-ammo-row', wpn);
    const magNode = el('div', 'atf-ammo-mag', arow, '—');
    this.mag = new Text(magNode);
    this.magLow = new Flag(magNode, 'low');
    this.magEmpty = new Flag(magNode, 'empty');
    el('div', 'atf-ammo-sep', arow, '/');
    this.res = new Text(el('div', 'atf-ammo-res', arow, '—'));

    // ---- action points --------------------------------------------------
    const ap = el('div', 'atf-ap-block', this.root);
    const apRow = el('div', 'atf-vit-row', ap);
    el('div', 'atf-cap', apRow, 'AP');
    this.apBar = new SegBar(apRow, 22, 'tall');
    this.apNum = new Text(el('div', 'atf-hp-max', apRow, ''));

    this._lastAp = -1;
    this._regenUntil = 0;
    this._dirty = true;
    this._reloading = false;
    this._reloadStart = 0;
    this._reloadEnd = 0;
    this._reloadShown = null;
    this._reloadFrac = -1;

    const mark = () => { this._dirty = true; };
    this._offs = [
      ctx.bus.on('combat:weaponChanged', mark),
      ctx.bus.on('combat:fire', mark),
      ctx.bus.on('inventory:changed', mark),
      ctx.bus.on('combat:reload', (p) => {
        mark();
        const phase = p?.phase;
        if (phase === 'end' || phase === 'done' || phase === 'finish') {
          this._reloadEnd = 0;
        } else {
          const d = Number(p?.duration);
          this._reloadStart = ctx.time.elapsed;
          this._reloadEnd = this._reloadStart + (Number.isFinite(d) && d > 0 ? d : 2);
        }
      }),
    ];
  }

  update(ctx, now, dt) {
    const p = ctx.state.player;

    // ---- AP: drains on sprint/V.A.T.S., and the refill is the point -----
    const ap = p.ap;
    const maxAp = Math.max(1, p.maxAp);
    const r = clamp01(ap / maxAp);
    this.apBar.set(r, now);
    this.apBar.tick(now);
    const shown = Math.round(ap);
    if (shown !== this._shownAp) {
      this._shownAp = shown;
      this.apNum.set(`${shown}/${Math.round(maxAp)}`);
      this.apBar.mode('crit', r < 0.18);
    }
    if (this._lastAp >= 0 && ap > this._lastAp + 0.01 && r < 0.999) this._regenUntil = now + 0.25;
    this._lastAp = ap;
    const regen = now < this._regenUntil;
    if (regen !== this._regenOn) {
      this._regenOn = regen;
      this.apBar.mode('regen', regen);
    }

    // ---- weapon ---------------------------------------------------------
    if (this._dirty || now >= (this._nextPoll ?? 0)) {
      this._nextPoll = now + 0.25;
      this._dirty = false;
      this._refreshWeapon(ctx);
    }
    this._updateReload(ctx);
  }

  _updateReload(ctx) {
    const t = ctx.time.elapsed;
    const running = this._reloading || t < this._reloadEnd;
    if (running !== this._reloadShown) {
      this._reloadShown = running;
      this.reloadRow.style.display = running ? '' : 'none';
    }
    if (!running) return;
    const span = Math.max(0.001, this._reloadEnd - this._reloadStart);
    const frac = clamp01((t - this._reloadStart) / span);
    const q = Math.round(frac * 50) / 50;
    if (q !== this._reloadFrac) {
      this._reloadFrac = q;
      this.reloadFill.style.transform = `scaleX(${q.toFixed(3)})`;
    }
  }

  _refreshWeapon(ctx) {
    const w = ctx.get('combat')?.equippedWeapon?.() ?? null;

    if (!w) {
      this._reloading = false;
      this.name.set('UNARMED');
      this.mode.set('—');
      this.mag.set('—');
      this.res.set('—');
      this.cndBar.set(0, 0);
      this.magLow.set(false);
      this.magEmpty.set(false);
      return;
    }

    this._reloading = !!w.isReloading;
    this.name.set(String(w.name ?? w.defId ?? 'FIELD WEAPON').toUpperCase());
    this.mode.set(String(w.fireMode ?? '—').toUpperCase());

    const inMag = w.magazine ?? 0;
    const magSize = w.magazineSize ?? 0;
    this.mag.set(String(Math.max(0, Math.round(inMag))));
    this.magEmpty.set(inMag <= 0);
    this.magLow.set(inMag > 0 && magSize > 0 && inMag / magSize <= 0.34);
    this.res.set(String(Math.max(0, Math.round(w.reserve ?? 0))));

    const cnd = clamp01(w.condition ?? 1);
    this.cndBar.set(cnd, 0);
    this.cndBar.mode('crit', cnd < 0.25);
    this.cndBar.mode('warn', cnd >= 0.25 && cnd < 0.5);
  }

  dispose() {
    for (const off of this._offs) off?.();
  }
}

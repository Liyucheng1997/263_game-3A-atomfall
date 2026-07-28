import { LAYOUT } from './Layout.js';
import { StatScreen } from './screens/StatScreen.js';
import { InvScreen } from './screens/InvScreen.js';
import { DataScreen } from './screens/DataScreen.js';
import { MapScreen } from './screens/MapScreen.js';
import { RadioScreen } from './screens/RadioScreen.js';

export { LAYOUT };

/**
 * Tab state machine + the persistent chrome around every screen.
 *
 * The chrome is deliberately the same on every tab — heavy rules top and
 * bottom, tabs as solid inverted blocks, a vitals strip along the bottom —
 * because that constancy is what makes the thing feel like an *operating
 * system* rather than five unrelated pages.
 */
export class ScreenController {
  constructor(ctx, host) {
    this.ctx = ctx;
    this.host = host;                 // PipBoyModule — for markDirty/click/etc.

    this.screens = {
      STAT: new StatScreen(ctx, host),
      INV: new InvScreen(ctx, host),
      DATA: new DataScreen(ctx, host),
      MAP: new MapScreen(ctx, host),
      RADIO: new RadioScreen(ctx, host),
    };
    this.tabs = ['STAT', 'INV', 'DATA', 'MAP', 'RADIO'];
    this.tab = 'STAT';

    /** Per-tab sub-tab index and per-(tab,sub) cursor, so the Armlink always
     *  reopens exactly where you left it — Fallout does this and it matters. */
    this.subIndex = { STAT: 0, INV: 0, DATA: 0, MAP: 0, RADIO: 0 };
    this.cursor = new Map();
    this.scroll = new Map();

    /** Hit regions rebuilt on every redraw for mouse targeting. */
    this.hits = [];
  }

  get screen() { return this.screens[this.tab]; }
  get subTabs() { return this.screen.subTabs ?? []; }
  get subTab() { return this.subTabs[this.subIndex[this.tab]] ?? { id: 'main', label: '' }; }

  key() { return `${this.tab}/${this.subTab.id}`; }
  get sel() { return this.cursor.get(this.key()) ?? 0; }
  set sel(v) { this.cursor.set(this.key(), v); }
  get scrollTop() { return this.scroll.get(this.key()) ?? 0; }
  set scrollTop(v) { this.scroll.set(this.key(), v); }

  setTab(tab, subTab) {
    const t = String(tab ?? '').toUpperCase();
    if (this.screens[t]) this.tab = t;
    if (subTab !== undefined && subTab !== null) {
      const list = this.subTabs;
      const idx = typeof subTab === 'number'
        ? subTab
        : list.findIndex((s) => s.id.toLowerCase() === String(subTab).toLowerCase());
      if (idx >= 0) this.subIndex[this.tab] = Math.min(idx, Math.max(0, list.length - 1));
    }
    this.screen.onEnter?.(this.api());
  }

  cycleTab(dir) {
    const i = this.tabs.indexOf(this.tab);
    this.tab = this.tabs[(i + dir + this.tabs.length) % this.tabs.length];
    this.screen.onEnter?.(this.api());
  }

  cycleSub(dir) {
    const n = this.subTabs.length;
    if (n <= 1) return false;
    this.subIndex[this.tab] = (this.subIndex[this.tab] + dir + n) % n;
    this.screen.onEnter?.(this.api());
    return true;
  }

  moveCursor(dir) {
    const n = Math.max(0, this.screen.count?.(this.api()) ?? 0);
    if (n === 0) return false;
    this.sel = (this.sel + dir + n) % n;
    this._ensureVisible(n);
    return true;
  }

  _ensureVisible(n) {
    const rows = this.screen.visibleRows ?? 0;
    if (!rows || n <= rows) { this.scrollTop = 0; return; }
    let top = this.scrollTop;
    if (this.sel < top) top = this.sel;
    if (this.sel >= top + rows) top = this.sel - rows + 1;
    this.scrollTop = Math.max(0, Math.min(top, n - rows));
  }

  confirm() { return this.screen.confirm?.(this.api()) ?? false; }
  back() { return this.screen.back?.(this.api()) ?? false; }
  wheel(delta) { return this.screen.wheel?.(this.api(), delta) ?? this.moveCursor(delta > 0 ? 1 : -1); }

  api() {
    return {
      ctx: this.ctx,
      host: this.host,
      state: this.ctx.state,
      time: this.host.uiTime,
      sel: this.sel,
      setSel: (v) => { this.sel = v; },
      scrollTop: this.scrollTop,
      setScroll: (v) => { this.scrollTop = v; },
      subTab: this.subTab.id,
      catalog: this.host.catalog,
      dirty: () => this.host.markDirty(),
      click: (kind) => this.host.click(kind),
      hit: (x, y, w, h, payload) => this.hits.push({ x, y, w, h, ...payload }),
      preview: this.host.preview,
      setPreviewRect: (r) => this.host.setPreviewRect(r),
    };
  }

  // ------------------------------------------------------------------- draw

  draw(pc) {
    this.hits.length = 0;
    const api = this.api();
    pc.clear();
    pc.wash(0.035);

    this._drawTabs(pc);
    this._drawSubTabs(pc);

    pc.clipRect(0, LAYOUT.bodyY - 6, LAYOUT.W, LAYOUT.bodyH + 12);
    try {
      this.screen.draw(pc, api);
    } catch (err) {
      pc.text('SCREEN FAULT', LAYOUT.padX, LAYOUT.bodyY + 40, { scale: 2 });
      pc.text(String(err?.message ?? err).slice(0, 70), LAYOUT.padX, LAYOUT.bodyY + 90, { alpha: 0.7 });
      if (!this._faultLogged) { console.error('[pipboy] screen draw failed', err); this._faultLogged = true; }
    }
    pc.unclip();

    this._drawFooter(pc);
  }

  _drawTabs(pc) {
    const y = LAYOUT.tabY;
    const scale = 2;
    const gaps = 34;
    let total = 0;
    for (const t of this.tabs) total += pc.measure(t, { scale }) + gaps;
    total -= gaps;
    let x = (LAYOUT.W - total) * 0.5;

    for (const t of this.tabs) {
      const w = pc.measure(t, { scale });
      if (t === this.tab) {
        pc.textInverted(t, x, y, { scale, padX: 10, padY: 5 });
      } else {
        pc.text(t, x, y, { scale, alpha: 0.42 });
      }
      this.hits.push({ x: x - 10, y: y - 5, w: w + 20, h: 40 + 10, kind: 'tab', tab: t });
      x += w + gaps;
    }

    pc.hline(LAYOUT.ruleY, LAYOUT.padX, LAYOUT.W - LAYOUT.padX, 0.9, 4);
    // Corner ticks — the frame reads as machined, not as a CSS border.
    pc.fill(LAYOUT.padX, LAYOUT.ruleY - 8, 4, 8, 0.9);
    pc.fill(LAYOUT.W - LAYOUT.padX - 4, LAYOUT.ruleY - 8, 4, 8, 0.9);
  }

  _drawSubTabs(pc) {
    const subs = this.subTabs;
    if (!subs.length) return;
    const y = LAYOUT.subY;
    const gaps = 30;
    let total = 0;
    for (const s of subs) total += pc.measure(s.label) + gaps;
    total -= gaps;
    let x = (LAYOUT.W - total) * 0.5;
    const active = this.subIndex[this.tab];

    for (let i = 0; i < subs.length; i++) {
      const w = pc.measure(subs[i].label);
      if (i === active) {
        pc.textInverted(subs[i].label, x, y, { padX: 7, padY: 3 });
      } else {
        pc.text(subs[i].label, x, y, { alpha: 0.40 });
      }
      this.hits.push({ x: x - 7, y: y - 4, w: w + 14, h: 28, kind: 'sub', index: i });
      x += w + gaps;
    }
    pc.hline(LAYOUT.subRuleY, LAYOUT.padX, LAYOUT.W - LAYOUT.padX, 0.5, 2);
  }

  _drawFooter(pc) {
    const st = this.ctx.state.player;
    const y = LAYOUT.footY;
    pc.hline(LAYOUT.footRuleY, LAYOUT.padX, LAYOUT.W - LAYOUT.padX, 0.9, 4);

    // HP
    const hpFrac = st.maxHp ? st.hp / st.maxHp : 0;
    pc.text('HP', LAYOUT.padX, y, { alpha: 0.65 });
    pc.text(`${Math.ceil(st.hp)}/${st.maxHp}`, LAYOUT.padX + 34, y);
    pc.bar(LAYOUT.padX, y + 26, 210, 14, hpFrac, { segments: 24 });

    // Level + XP
    const cx = LAYOUT.W * 0.5;
    const xpFrac = st.xpToNext ? st.xp / st.xpToNext : 0;
    pc.textCenter(`LEVEL ${st.level}`, cx, y);
    pc.bar(cx - 150, y + 26, 300, 14, xpFrac, { segments: 30 });

    // AP
    const apFrac = st.maxAp ? st.ap / st.maxAp : 0;
    const rx = LAYOUT.W - LAYOUT.padX;
    pc.textRight(`${Math.ceil(st.ap)}/${st.maxAp}`, rx - 34, y);
    pc.textRight('AP', rx, y, { alpha: 0.65 });
    pc.bar(rx - 210, y + 26, 210, 14, apFrac, { segments: 24 });

    // Rads eat the top of the HP bar, exactly like a real dosimeter overlay.
    const radFrac = st.maxRads ? st.rads / st.maxRads : 0;
    if (radFrac > 0.001) {
      const w = 210 * Math.min(1, radFrac);
      pc.hatch(LAYOUT.padX + 210 - w + 3, y + 29, Math.max(0, w - 6), 8, 0.85, 6);
    }
  }

  // -------------------------------------------------------------- hit-testing

  /** @param {number} u,v normalised screen coords */
  hitAt(u, v) {
    const x = u * LAYOUT.W;
    const y = v * LAYOUT.H;
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i];
      if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) return h;
    }
    return null;
  }

  dispose() {
    for (const s of Object.values(this.screens)) s.dispose?.();
  }
}

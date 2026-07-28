import { LAYOUT } from '../Layout.js';
import { CATEGORY_TABS } from '../../data/ItemCatalog.js';

const LIST_X = LAYOUT.padX + 12;
const LIST_W = 496;
const PANEL_X = 542;
const ROW_H = 36;

/**
 * INV — six category pages over the same list widget.
 *
 * The right-hand panel is the point of this screen: the selected item is
 * rendered as an actual rotating mesh into a 256px target and composited into
 * the raster by the CRT shader, so it picks up the scanlines, the mask and the
 * phosphor trail like everything else on the tube.
 */
export class InvScreen {
  constructor(ctx, host) {
    this.ctx = ctx;
    this.host = host;
    this.subTabs = CATEGORY_TABS.map((c) => ({ id: c.id, label: c.label }));
    this.visibleRows = 12;
  }

  rows(api) {
    return this.host.itemsIn(api.subTab);
  }

  count(api) {
    return this.rows(api).length;
  }

  onEnter(api) {
    this._sync(api);
  }

  _sync(api) {
    const rows = this.rows(api);
    const sel = Math.min(api.sel, rows.length - 1);
    api.preview.setItem(rows[sel]?.def ?? null);
  }

  draw(pc, api) {
    const rows = this.rows(api);
    const sel = Math.max(0, Math.min(api.sel, rows.length - 1));
    api.preview.setItem(rows[sel]?.def ?? null);

    // Column header
    const hy = LAYOUT.bodyY + 4;
    pc.text('ITEM', LIST_X, hy, { alpha: 0.45, font: pc.tiny });
    pc.textRight('WG', LIST_X + LIST_W - 170, hy, { alpha: 0.45, font: pc.tiny });
    pc.textRight('VAL', LIST_X + LIST_W - 96, hy, { alpha: 0.45, font: pc.tiny });
    pc.textRight(api.subTab === 'apparel' ? 'DR' : 'DMG', LIST_X + LIST_W - 8, hy, { alpha: 0.45, font: pc.tiny });
    pc.dotted(hy + 18, LIST_X, LIST_X + LIST_W, 0.28);

    if (!rows.length) {
      pc.text('( EMPTY )', LIST_X, LAYOUT.bodyY + 70, { alpha: 0.4 });
      pc.text('NOTHING IN THIS CATEGORY.', LIST_X, LAYOUT.bodyY + 104, { alpha: 0.28, font: pc.tiny });
      api.setPreviewRect(null);
      this._drawWeightBar(pc, api);
      return;
    }

    const top = Math.max(0, Math.min(api.scrollTop, Math.max(0, rows.length - this.visibleRows)));
    const y0 = LAYOUT.bodyY + 32;

    for (let i = top; i < Math.min(rows.length, top + this.visibleRows); i++) {
      const r = rows[i];
      const rowY = y0 + (i - top) * ROW_H;
      const equipped = this.host.isEquipped(r.item);
      let name = r.def.name;
      if (r.count > 1) name += ` (${r.count})`;
      const prefix = equipped ? '{ E } ' : '';
      const label = fit(pc, prefix + name, LIST_W - 190);

      const stat = api.subTab === 'apparel'
        ? (r.def.dr != null ? String(r.def.dr) : '-')
        : (r.def.damage != null ? String(r.def.damage) : (r.def.effect ? '*' : '-'));

      if (i === sel) {
        pc.textInverted(label, LIST_X, rowY, { padX: 8, padY: 3, boxW: LIST_W });
        pc.g.globalCompositeOperation = 'destination-out';
        pc.textRight(fmtW(r.def.weight * r.count), LIST_X + LIST_W - 170, rowY);
        pc.textRight(String(Math.round(r.def.value * r.count)), LIST_X + LIST_W - 96, rowY);
        pc.textRight(stat, LIST_X + LIST_W - 12, rowY);
        pc.g.globalCompositeOperation = 'source-over';
      } else {
        pc.text(label, LIST_X, rowY, { alpha: equipped ? 1 : 0.8 });
        pc.textRight(fmtW(r.def.weight * r.count), LIST_X + LIST_W - 170, rowY, { alpha: 0.6 });
        pc.textRight(String(Math.round(r.def.value * r.count)), LIST_X + LIST_W - 96, rowY, { alpha: 0.6 });
        pc.textRight(stat, LIST_X + LIST_W - 12, rowY, { alpha: 0.7 });
      }
      api.hit(LIST_X, rowY - 3, LIST_W, ROW_H - 2, { kind: 'row', index: i });
    }

    // Scroll indicator — a real elevator, not a fade-out.
    if (rows.length > this.visibleRows) {
      const trackY = y0;
      const trackH = this.visibleRows * ROW_H;
      const x = LIST_X + LIST_W + 8;
      pc.fill(x, trackY, 3, trackH, 0.18);
      const th = Math.max(24, trackH * (this.visibleRows / rows.length));
      const tp = (top / Math.max(1, rows.length - this.visibleRows)) * (trackH - th);
      pc.fill(x - 2, trackY + tp, 7, th, 0.85);
    }

    this._drawPanel(pc, api, rows[sel]);
    this._drawWeightBar(pc, api);
  }

  _drawPanel(pc, api, row) {
    const x = PANEL_X;
    const w = LAYOUT.W - x - LAYOUT.padX - 6;
    const y = LAYOUT.bodyY + 2;
    const h = LAYOUT.bodyH - 46;
    pc.frame(x, y, w, h, 0.45, 2);
    if (!row) { api.setPreviewRect(null); return; }

    pc.fill(x + 2, y + 2, w - 4, 34, 0.9);
    pc.g.globalCompositeOperation = 'destination-out';
    pc.text(fit(pc, row.def.name, w - 26), x + 12, y + 9);
    pc.g.globalCompositeOperation = 'source-over';

    // The preview window. We only reserve the hole here — the shader fills it.
    const pvX = x + 20;
    const pvY = y + 48;
    const pvS = Math.min(w - 40, 250);
    pc.frame(pvX, pvY, pvS, pvS, 0.30, 2);
    // Corner registration marks so the window reads as an instrument viewport.
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const cx = pvX + dx * (pvS - 18);
      const cy = pvY + dy * (pvS - 18);
      pc.fill(cx, cy + (dy ? 16 : 0), 18, 2, 0.7);
      pc.fill(cx + (dx ? 16 : 0), cy, 2, 18, 0.7);
    }
    api.setPreviewRect({ x: pvX + 6, y: pvY + 6, w: pvS - 12, h: pvS - 12 });

    let ty = pvY + pvS + 18;
    const stats = [];
    if (row.def.damage != null) stats.push(['DAMAGE', String(row.def.damage)]);
    if (row.def.apCost != null) stats.push(['AP COST', String(row.def.apCost)]);
    if (row.def.ammoType) stats.push(['AMMO', ammoName(api, row.def.ammoType)]);
    if (row.def.dr != null) stats.push(['DAMAGE RES', String(row.def.dr)]);
    if (row.def.effect) stats.push(['EFFECT', row.def.effect]);
    stats.push(['WEIGHT', fmtW(row.def.weight)]);
    stats.push(['VALUE', String(Math.round(row.def.value))]);
    if (row.count > 1) stats.push(['QUANTITY', String(row.count)]);

    for (const [l, v] of stats) {
      pc.text(l, x + 20, ty, { alpha: 0.5, font: pc.tiny });
      pc.textRight(String(v).slice(0, 22), x + w - 20, ty, { alpha: 0.92, font: pc.tiny });
      ty += 21;
    }

    // Condition — every wasteland weapon is halfway to falling apart.
    if (row.condition != null) {
      ty += 6;
      pc.text('CND', x + 20, ty, { alpha: 0.5, font: pc.tiny });
      pc.bar(x + 62, ty - 1, w - 96, 11, row.condition, { segments: 16, frameLevel: 0.3 });
      ty += 24;
    }

    ty += 4;
    pc.dotted(ty - 6, x + 20, x + w - 20, 0.28);
    for (const line of pc.wrap(row.def.desc ?? '', Math.floor((w - 40) / pc.tiny.cellW))) {
      if (ty > y + h - 18) break;
      pc.text(line, x + 20, ty, { alpha: 0.72, font: pc.tiny });
      ty += 17;
    }

    const action = this.host.actionLabel(row);
    if (action) {
      const ay = y + h - 34;
      pc.textInverted(`[ENTER] ${action}`, x + 20, ay, { padX: 8, padY: 4, font: pc.tiny });
    }
  }

  _drawWeightBar(pc, api) {
    const p = api.state.player;
    const y = LAYOUT.bodyY + LAYOUT.bodyH - 30;
    const carry = this.host.totalWeight;
    const over = carry > p.maxCarryWeight;
    pc.text('TOTAL WEIGHT', LIST_X, y, { alpha: 0.5, font: pc.tiny });
    pc.bar(LIST_X + 130, y - 2, 260, 13, carry / (p.maxCarryWeight || 1), { segments: 26 });
    pc.textRight(`${carry.toFixed(1)}/${p.maxCarryWeight}`, LIST_X + LIST_W - 12, y, {
      alpha: over ? 1 : 0.8, font: pc.tiny,
    });
    if (over) pc.text('OVER', LIST_X + LIST_W - 60, y - 20, { alpha: 1, font: pc.tiny });
  }

  wheel(api, delta) {
    const rows = this.rows(api);
    const max = Math.max(0, rows.length - this.visibleRows);
    api.setScroll(Math.max(0, Math.min(max, api.scrollTop + Math.sign(delta))));
    return true;
  }

  confirm(api) {
    const rows = this.rows(api);
    const row = rows[Math.min(api.sel, rows.length - 1)];
    if (!row) return false;
    return this.host.useItem(row);
  }
}

/** Truncates to whatever actually fits the column at the current font. */
function fit(pc, str, px) {
  const n = Math.max(1, Math.floor(px / pc.charW));
  return String(str).length > n ? String(str).slice(0, n - 1) + '·' : String(str);
}

function fmtW(w) {
  return (Math.round((w ?? 0) * 10) / 10).toFixed(1);
}

function ammoName(api, id) {
  return (api.catalog[id]?.name ?? id).replace(/_/g, ' ');
}

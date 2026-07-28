import { LAYOUT } from '../Layout.js';

const LIST_X = LAYOUT.padX + 12;
const LIST_W = 440;
const PANEL_X = 486;

/**
 * DATA — quests, readable notes, playable holotapes, and the life-to-date
 * counters.
 *
 * Quests come from `state.quests`, whatever shape DIALOGUE ends up putting
 * there; we normalise defensively rather than demand a schema. Notes and tapes
 * arrive through the service (`addNote` / `addHolotape`) so STORY can drop
 * environmental writing straight onto the player's wrist.
 */
export class DataScreen {
  constructor(ctx, host) {
    this.ctx = ctx;
    this.host = host;
    this.subTabs = [
      { id: 'quests', label: 'QUESTS' },
      { id: 'notes', label: 'NOTES' },
      { id: 'holotapes', label: 'HOLOTAPES' },
      { id: 'stats', label: 'STATS' },
    ];
    this.visibleRows = 12;
    this.reading = null;        // note being read full-screen
    this.readScroll = 0;
    this.playing = null;        // holotape being played
    this.playTime = 0;
  }

  // -------------------------------------------------------------------- data

  quests(api) {
    const out = [];
    const src = api.state.quests;
    if (src && typeof src.forEach === 'function') {
      src.forEach((q, id) => out.push(normaliseQuest(q, id)));
    }
    if (!out.length) return this.host.fallbackQuests;
    return out;
  }

  notes(api) {
    const merged = [...this.host.notes];
    for (const n of api.state.notes ?? []) {
      const norm = typeof n === 'string' ? { title: n.slice(0, 40), body: n } : n;
      if (!merged.some((m) => m.title === norm.title)) merged.push(norm);
    }
    return merged;
  }

  count(api) {
    switch (api.subTab) {
      case 'notes': return this.notes(api).length;
      case 'holotapes': return this.host.holotapes.length;
      case 'stats': return 0;
      default: return this.quests(api).length;
    }
  }

  onEnter() {
    this.reading = null;
    this.playing = null;
  }

  // -------------------------------------------------------------------- draw

  draw(pc, api) {
    if (this.reading) return this._drawReader(pc, api);
    switch (api.subTab) {
      case 'notes': return this._drawNotes(pc, api);
      case 'holotapes': return this._drawTapes(pc, api);
      case 'stats': return this._drawStats(pc, api);
      default: return this._drawQuests(pc, api);
    }
  }

  // ------------------------------------------------------------------ quests

  _drawQuests(pc, api) {
    const list = this.quests(api);
    const sel = Math.max(0, Math.min(api.sel, list.length - 1));
    const y0 = LAYOUT.bodyY + 12;

    if (!list.length) {
      pc.text('NO ACTIVE OBJECTIVES', LIST_X, y0 + 20, { alpha: 0.45 });
      return;
    }

    list.forEach((q, i) => {
      const rowY = y0 + i * 34;
      const mark = q.completed ? '[X]' : '[ ]';
      const label = `${mark} ${q.title}`.slice(0, 34);
      if (i === sel) pc.textInverted(label, LIST_X, rowY, { padX: 8, padY: 3, boxW: LIST_W });
      else pc.text(label, LIST_X, rowY, { alpha: q.completed ? 0.45 : 0.86 });
      api.hit(LIST_X, rowY - 3, LIST_W, 32, { kind: 'row', index: i });
    });

    const q = list[sel];
    const x = PANEL_X;
    const w = LAYOUT.W - x - LAYOUT.padX - 6;
    const y = LAYOUT.bodyY + 4;
    const h = LAYOUT.bodyH - 24;
    pc.frame(x, y, w, h, 0.45, 2);
    pc.fill(x + 2, y + 2, w - 4, 34, 0.9);
    pc.g.globalCompositeOperation = 'destination-out';
    pc.text(q.title.slice(0, 34), x + 12, y + 9);
    pc.g.globalCompositeOperation = 'source-over';

    let ty = y + 52;
    pc.text(q.completed ? 'STATUS: COMPLETE' : 'STATUS: ACTIVE', x + 14, ty, { alpha: 0.6, font: pc.tiny });
    if (q.location) pc.textRight(q.location.toUpperCase(), x + w - 14, ty, { alpha: 0.6, font: pc.tiny });
    ty += 28;
    pc.dotted(ty - 8, x + 14, x + w - 14, 0.3);

    for (const line of pc.wrap(q.desc ?? '', Math.floor((w - 30) / pc.charW))) {
      pc.text(line, x + 14, ty, { alpha: 0.8 });
      ty += 25;
    }

    ty += 14;
    pc.text('OBJECTIVES', x + 14, ty, { alpha: 0.5, font: pc.tiny });
    ty += 24;
    for (const o of q.objectives ?? []) {
      const done = !!o.done;
      pc.text(done ? '-' : '>', x + 14, ty, { alpha: done ? 0.4 : 1 });
      for (const line of pc.wrap(o.text, Math.floor((w - 60) / pc.charW))) {
        pc.text(line, x + 40, ty, { alpha: done ? 0.38 : 0.95 });
        ty += 25;
      }
      if (done) pc.hline(ty - 15, x + 38, x + 38 + pc.measure(o.text), 0.35, 2);
      ty += 6;
      if (ty > y + h - 30) break;
    }
  }

  // ------------------------------------------------------------------- notes

  _drawNotes(pc, api) {
    const list = this.notes(api);
    const y0 = LAYOUT.bodyY + 12;
    if (!list.length) {
      pc.text('NO DOCUMENTS ON FILE', LIST_X, y0 + 20, { alpha: 0.45 });
      return;
    }
    const sel = Math.max(0, Math.min(api.sel, list.length - 1));
    list.forEach((n, i) => {
      const rowY = y0 + i * 36;
      if (i === sel) pc.textInverted(n.title.slice(0, 34), LIST_X, rowY, { padX: 8, padY: 3, boxW: LIST_W });
      else pc.text(n.title.slice(0, 34), LIST_X, rowY, { alpha: 0.84 });
      api.hit(LIST_X, rowY - 3, LIST_W, 32, { kind: 'row', index: i });
    });

    const n = list[sel];
    const x = PANEL_X;
    const w = LAYOUT.W - x - LAYOUT.padX - 6;
    const y = LAYOUT.bodyY + 4;
    const h = LAYOUT.bodyH - 24;
    pc.frame(x, y, w, h, 0.45, 2);
    let ty = y + 20;
    pc.text(n.title.slice(0, 32), x + 14, ty);
    ty += 30;
    if (n.source) { pc.text(n.source, x + 14, ty, { alpha: 0.5, font: pc.tiny }); ty += 22; }
    pc.dotted(ty - 4, x + 14, x + w - 14, 0.3);
    ty += 10;
    for (const line of pc.wrap(n.body ?? '', Math.floor((w - 30) / pc.tiny.cellW))) {
      if (ty > y + h - 46) { pc.text('...', x + 14, ty, { alpha: 0.5, font: pc.tiny }); break; }
      pc.text(line, x + 14, ty, { alpha: 0.78, font: pc.tiny });
      ty += 18;
    }
    pc.textInverted('[ENTER] READ', x + 14, y + h - 32, { padX: 8, padY: 4, font: pc.tiny });
  }

  _drawReader(pc, api) {
    const n = this.reading;
    const x = LAYOUT.padX + 60;
    const w = LAYOUT.W - (LAYOUT.padX + 60) * 2;
    const y = LAYOUT.bodyY + 6;
    const h = LAYOUT.bodyH - 20;
    pc.frame(x, y, w, h, 0.55, 2);
    // Paper edge: a torn left margin so it reads as a scrap, not a dialog box.
    for (let i = 0; i < h; i += 9) {
      pc.fill(x + 6 + ((i * 7919) % 5), y + i, 3, 6, 0.25);
    }

    pc.textCenter(n.title.slice(0, 40), LAYOUT.W / 2, y + 18, { scale: 1 });
    pc.hline(y + 46, x + 24, x + w - 24, 0.5, 2);

    const cols = Math.floor((w - 90) / pc.charW);
    const lines = pc.wrap(n.body ?? '', cols);
    const rows = Math.floor((h - 96) / 26);
    const top = Math.max(0, Math.min(this.readScroll, Math.max(0, lines.length - rows)));
    for (let i = 0; i < rows && top + i < lines.length; i++) {
      pc.text(lines[top + i], x + 42, y + 64 + i * 26, { alpha: 0.9 });
    }
    if (lines.length > rows) {
      pc.textRight(`${top + 1}-${Math.min(lines.length, top + rows)} / ${lines.length}`,
        x + w - 24, y + h - 28, { alpha: 0.5, font: pc.tiny });
    }
    pc.text('[TAB/BKSP] CLOSE   [W/S] SCROLL', x + 24, y + h - 28, { alpha: 0.5, font: pc.tiny });
  }

  // --------------------------------------------------------------- holotapes

  _drawTapes(pc, api) {
    const list = this.host.holotapes;
    const y0 = LAYOUT.bodyY + 12;
    if (!list.length) {
      pc.text('NO HOLOTAPES LOADED', LIST_X, y0 + 20, { alpha: 0.45 });
      return;
    }
    const sel = Math.max(0, Math.min(api.sel, list.length - 1));
    list.forEach((t, i) => {
      const rowY = y0 + i * 36;
      const playing = this.playing === t;
      const label = `${playing ? '>' : ' '} ${t.title}`.slice(0, 34);
      if (i === sel) pc.textInverted(label, LIST_X, rowY, { padX: 8, padY: 3, boxW: LIST_W });
      else pc.text(label, LIST_X, rowY, { alpha: 0.84 });
      api.hit(LIST_X, rowY - 3, LIST_W, 32, { kind: 'row', index: i });
    });

    const t = list[sel];
    const x = PANEL_X;
    const w = LAYOUT.W - x - LAYOUT.padX - 6;
    const y = LAYOUT.bodyY + 4;
    const h = LAYOUT.bodyH - 24;
    pc.frame(x, y, w, h, 0.45, 2);
    pc.text(t.title.slice(0, 32), x + 14, y + 18);
    pc.text(t.source ?? 'UNKNOWN SOURCE', x + 14, y + 46, { alpha: 0.5, font: pc.tiny });

    // Reel-to-reel transport, animated while playing.
    const ry = y + 76;
    const spin = this.playing === t ? api.time * 2.4 : 0;
    for (const rx of [x + 84, x + w - 84]) {
      pc.circle(rx, ry + 44, 38, { level: 0.65, width: 2 });
      pc.circle(rx, ry + 44, 12, { level: 0.65, width: 2 });
      for (let i = 0; i < 6; i++) {
        const a = spin + (i / 6) * Math.PI * 2;
        pc.poly([rx + Math.cos(a) * 13, ry + 44 + Math.sin(a) * 13,
          rx + Math.cos(a) * 36, ry + 44 + Math.sin(a) * 36], { level: 0.55, width: 2 });
      }
    }
    pc.poly([x + 84, ry + 8, x + w - 84, ry + 8], { level: 0.5, width: 2 });

    const total = (t.lines?.length ?? 0) * 2.6 + 1;
    const played = this.playing === t ? Math.min(this.playTime, total) : 0;
    pc.bar(x + 20, ry + 100, w - 40, 12, played / total, { segments: 30 });
    pc.text(timecode(played), x + 20, ry + 120, { alpha: 0.6, font: pc.tiny });
    pc.textRight(timecode(total), x + w - 20, ry + 120, { alpha: 0.6, font: pc.tiny });

    // Transcript, revealed line by line as it plays.
    let ty = ry + 152;
    const shown = this.playing === t ? Math.floor(this.playTime / 2.6) : (t.lines?.length ?? 0);
    const lines = t.lines ?? [];
    const start = Math.max(0, Math.min(shown, lines.length) - 8);
    for (let i = start; i < Math.min(lines.length, shown + 1); i++) {
      const fresh = this.playing === t && i === shown;
      for (const seg of pc.wrap(lines[i], Math.floor((w - 40) / pc.tiny.cellW))) {
        if (ty > y + h - 40) break;
        pc.text(seg, x + 20, ty, { alpha: fresh ? 1 : 0.66, font: pc.tiny });
        ty += 18;
      }
      ty += 4;
    }

    pc.textInverted(this.playing === t ? '[ENTER] STOP' : '[ENTER] PLAY',
      x + 14, y + h - 32, { padX: 8, padY: 4, font: pc.tiny });
  }

  // ------------------------------------------------------------------- stats

  _drawStats(pc, api) {
    const s = api.state.stats ?? {};
    const p = api.state.player;
    const d = api.state.derived();
    const groups = [
      ['COMBAT', [
        ['PEOPLE KILLED', s.kills ?? 0],
        ['SHOTS FIRED', s.shotsFired ?? 0],
        ['SHOTS CONNECTED', s.hits ?? 0],
        ['ACCURACY', `${s.shotsFired ? Math.round((s.hits / s.shotsFired) * 100) : 0}%`],
        ['HEADSHOTS', s.headshots ?? 0],
      ]],
      ['EXPLORATION', [
        ['DISTANCE WALKED', `${(s.distanceWalked ?? 0).toFixed(0)} M`],
        ['LOCATIONS FOUND', api.state.discovered?.size ?? 0],
        ['LOCKS PICKED', s.locksPicked ?? 0],
        ['TERMINALS HACKED', s.terminalsHacked ?? 0],
      ]],
      ['GENERAL', [
        ['LEVEL', p.level],
        ['EXPERIENCE', `${p.xp} / ${p.xpToNext}`],
        ['CAPS', p.caps],
        ['CARRIED', `${this.host.totalWeight.toFixed(1)} / ${p.maxCarryWeight}`],
        ['CRIT CHANCE', `${(d.critChance * 100).toFixed(1)}%`],
        ['DAYS SURVIVED', api.state.world?.day ?? 1],
      ]],
    ];

    let x = LIST_X + 10;
    for (const [title, rows] of groups) {
      let y = LAYOUT.bodyY + 20;
      pc.text(title, x, y, { alpha: 0.55 });
      pc.hline(y + 24, x, x + 300, 0.4, 2);
      y += 44;
      for (const [l, v] of rows) {
        pc.text(l, x, y, { alpha: 0.72, font: pc.tiny });
        pc.textRight(String(v), x + 296, y, { alpha: 0.95, font: pc.tiny });
        y += 24;
      }
      x += 328;
    }

    // Faction standing — a bar per faction, centred on neutral.
    let fy = LAYOUT.bodyY + 300;
    pc.text('FACTION STANDING', LIST_X + 10, fy, { alpha: 0.55 });
    pc.hline(fy + 24, LIST_X + 10, LAYOUT.W - LAYOUT.padX - 12, 0.4, 2);
    fy += 46;
    const factions = api.state.factions;
    if (factions?.forEach) {
      factions.forEach((val, name) => {
        const bx = LIST_X + 10;
        const bw = 620;
        pc.text(name.toUpperCase(), bx, fy, { alpha: 0.72, font: pc.tiny });
        pc.frame(bx + 200, fy - 2, bw, 14, 0.3, 2);
        const mid = bx + 200 + bw / 2;
        pc.fill(mid - 1, fy - 6, 2, 22, 0.5);
        const k = Math.max(-1, Math.min(1, val / 100));
        const w = Math.abs(k) * (bw / 2 - 4);
        if (k >= 0) pc.fill(mid + 1, fy + 1, w, 8, 0.95);
        else pc.hatch(mid - 1 - w, fy + 1, w, 8, 0.9, 5);
        pc.textRight(String(val), LAYOUT.W - LAYOUT.padX - 16, fy, { alpha: 0.85, font: pc.tiny });
        fy += 26;
      });
    }
  }

  // ----------------------------------------------------------------- control

  wheel(api, delta) {
    if (this.reading) { this.readScroll = Math.max(0, this.readScroll + Math.sign(delta)); return true; }
    return false;
  }

  confirm(api) {
    if (this.reading) { this.reading = null; return true; }
    if (api.subTab === 'notes') {
      const list = this.notes(api);
      const n = list[Math.min(api.sel, list.length - 1)];
      if (n) { this.reading = n; this.readScroll = 0; return true; }
    }
    if (api.subTab === 'holotapes') {
      const t = this.host.holotapes[Math.min(api.sel, this.host.holotapes.length - 1)];
      if (t) {
        if (this.playing === t) { this.playing = null; this.host.audio?.stop?.('pipboy_holotape'); }
        else { this.playing = t; this.playTime = 0; this.host.audio?.play?.('pipboy_holotape'); }
        return true;
      }
    }
    return false;
  }

  back() {
    if (this.reading) { this.reading = null; return true; }
    if (this.playing) { this.playing = null; return true; }
    return false;
  }

  /** Drives holotape playback; returns true when the screen needs a redraw. */
  update(dt) {
    if (!this.playing) return false;
    const before = Math.floor(this.playTime / 2.6);
    this.playTime += dt;
    const after = Math.floor(this.playTime / 2.6);
    if (after >= (this.playing.lines?.length ?? 0) + 1) { this.playing = null; return true; }
    return after !== before || true;
  }
}

function timecode(sec) {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** DIALOGUE has not landed yet; accept whatever shape the quest store holds. */
function normaliseQuest(q, id) {
  if (!q || typeof q !== 'object') return { title: String(id).toUpperCase(), objectives: [], desc: '' };
  const objectives = (q.objectives ?? q.steps ?? []).map((o) =>
    typeof o === 'string' ? { text: o, done: false } : { text: o.text ?? o.label ?? '', done: !!(o.done ?? o.completed) }
  );
  return {
    title: String(q.title ?? q.label ?? q.name ?? id).toUpperCase(),
    desc: q.desc ?? q.description ?? '',
    location: q.location,
    completed: !!(q.completed ?? q.complete ?? q.done),
    objectives,
  };
}

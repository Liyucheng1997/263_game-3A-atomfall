import { LAYOUT } from '../Layout.js';

const MAP_X = LAYOUT.padX + 8;
const MAP_Y = LAYOUT.bodyY + 4;
const MAP_W = 700;
const MAP_H = LAYOUT.bodyH - 20;
const PANEL_X = MAP_X + MAP_W + 14;

/**
 * MAP — a surveyor's plot, not a satellite photo.
 *
 * Terrain is drawn as real marching-squares contour lines sampled from WORLD's
 * heightfield, which is both cheaper and far more period-correct than a shaded
 * relief: a 2077 wrist computer plots vectors on a tube, it does not hold a
 * bitmap. Hostile ground is cross-hatched from `isSafe`.
 *
 * The contour raster is cached to an offscreen canvas and only re-marched when
 * the player has moved a meaningful distance, so panning around costs nothing.
 */
export class MapScreen {
  constructor(ctx, host) {
    this.ctx = ctx;
    this.host = host;
    this.subTabs = [
      { id: 'local', label: 'LOCAL' },
      { id: 'world', label: 'WORLD' },
    ];
    this.visibleRows = 12;

    this._cache = document.createElement('canvas');
    this._cache.width = MAP_W;
    this._cache.height = MAP_H;
    this._cacheKey = '';
  }

  get world() { return this.ctx.get('world'); }

  markers(api) {
    const w = this.world;
    const list = [];
    const seen = new Set();
    for (const lm of w?.landmarks ?? []) {
      if (!lm?.position) continue;
      seen.add(lm.id);
      list.push({
        id: lm.id,
        label: (lm.label ?? lm.id).toUpperCase(),
        x: lm.position.x, z: lm.position.z,
        radius: lm.radius ?? 20,
        discovered: api.state.discovered?.has(lm.id) ?? false,
      });
    }
    // Anything the player discovered that WORLD did not enumerate still counts.
    for (const id of api.state.discovered ?? []) {
      if (seen.has(id)) continue;
      list.push({ id, label: String(id).toUpperCase(), x: 0, z: 0, radius: 10, discovered: true, unlocated: true });
    }
    return list;
  }

  count(api) {
    return this.markers(api).filter((m) => m.discovered && !m.unlocated).length;
  }

  draw(pc, api) {
    const local = api.subTab !== 'world';
    const w = this.world;
    const player = this.ctx.get('player');
    const px = player?.position?.x ?? 0;
    const pz = player?.position?.z ?? 0;
    const yaw = player?.yaw ?? 0;

    const half = local ? 90 : Math.max(60, w?.halfExtent ?? 400);
    const cx = local ? px : 0;
    const cz = local ? pz : 0;
    const scale = Math.min(MAP_W, MAP_H) / (half * 2);

    const toScreen = (wx, wz) => [
      MAP_X + MAP_W / 2 + (wx - cx) * scale,
      MAP_Y + MAP_H / 2 + (wz - cz) * scale,
    ];

    this._ensureContours(local, cx, cz, half, scale);

    pc.frame(MAP_X, MAP_Y, MAP_W, MAP_H, 0.5, 2);
    pc.clipRect(MAP_X + 2, MAP_Y + 2, MAP_W - 4, MAP_H - 4);

    // Contour raster
    pc.g.globalAlpha = 1;
    pc.g.drawImage(this._cache, MAP_X, MAP_Y);

    // Survey grid over the top, labelled in world metres.
    const gridStep = local ? 20 : Math.max(50, Math.round(half / 4 / 50) * 50);
    const g0x = Math.ceil((cx - half) / gridStep) * gridStep;
    for (let gx = g0x; gx <= cx + half; gx += gridStep) {
      const [sx] = toScreen(gx, 0);
      pc.vline(sx, MAP_Y + 2, MAP_Y + MAP_H - 2, gx === 0 ? 0.4 : 0.14, gx === 0 ? 2 : 1);
      if (gx !== 0) pc.text(String(gx), sx + 3, MAP_Y + MAP_H - 16, { alpha: 0.22, font: pc.tiny });
    }
    const g0z = Math.ceil((cz - half) / gridStep) * gridStep;
    for (let gz = g0z; gz <= cz + half; gz += gridStep) {
      const [, sy] = toScreen(0, gz);
      pc.hline(sy, MAP_X + 2, MAP_X + MAP_W - 2, gz === 0 ? 0.4 : 0.14, gz === 0 ? 2 : 1);
    }

    // Markers
    const markers = this.markers(api).filter((m) => !m.unlocated);
    const travelable = markers.filter((m) => m.discovered);
    const sel = Math.max(0, Math.min(api.sel, travelable.length - 1));
    markers.forEach((m) => {
      const [sx, sy] = toScreen(m.x, m.z);
      if (sx < MAP_X - 20 || sx > MAP_X + MAP_W + 20 || sy < MAP_Y - 20 || sy > MAP_Y + MAP_H + 20) return;
      if (m.discovered) {
        this._icon(pc, sx, sy, m, travelable[sel] === m, api.time);
        pc.text(m.label.slice(0, 22), sx + 16, sy - 8, { alpha: travelable[sel] === m ? 1 : 0.62, font: pc.tiny });
      } else {
        // Undiscovered: an unlabelled surveyor's tick. You know something is
        // there; you do not know what.
        pc.poly([sx - 6, sy, sx + 6, sy], { level: 0.3, width: 2 });
        pc.poly([sx, sy - 6, sx, sy + 6], { level: 0.3, width: 2 });
      }
      const idx = travelable.indexOf(m);
      if (idx >= 0) api.hit(sx - 14, sy - 14, 28 + m.label.length * 6, 28, { kind: 'row', index: idx });
    });

    // Player arrow, oriented. Always on top.
    const [ax, ay] = toScreen(px, pz);
    const s = Math.sin(-yaw), c = Math.cos(-yaw);
    const rot = (dx, dy) => [ax + dx * c - dy * s, ay + dx * s + dy * c];
    // World +Z is screen +Y; yaw 0 looks down +Z.
    const tip = rot(0, 15), l = rot(-10, -9), r = rot(10, -9), tail = rot(0, -4);
    pc.poly([...tip, ...l, ...tail, ...r], { level: 1, close: true, fill: true });
    pc.circle(ax, ay, 22 + Math.sin(api.time * 2.2) * 2.5, { level: 0.35, width: 2 });

    pc.unclip();

    // Compass rose + scale bar
    this._compass(pc, MAP_X + MAP_W - 58, MAP_Y + 54, yaw);
    const barM = local ? 20 : gridStep;
    const barPx = barM * scale;
    pc.fill(MAP_X + 16, MAP_Y + MAP_H - 26, barPx, 4, 0.8);
    pc.fill(MAP_X + 16, MAP_Y + MAP_H - 32, 3, 16, 0.8);
    pc.fill(MAP_X + 16 + barPx - 3, MAP_Y + MAP_H - 32, 3, 16, 0.8);
    pc.text(`${barM} M`, MAP_X + 20 + barPx, MAP_Y + MAP_H - 34, { alpha: 0.6, font: pc.tiny });

    if (!w || w.isFallback) {
      pc.textCenter('NO SURVEY DATA — DEAD RECKONING ONLY', MAP_X + MAP_W / 2, MAP_Y + 16, { alpha: 0.55 });
    }

    this._panel(pc, api, travelable, sel, px, pz, local);
  }

  _icon(pc, x, y, m, selected, time) {
    const lvl = selected ? 1 : 0.8;
    // A different glyph per rough site type, keyed off the label so it stays
    // stable without demanding metadata WORLD may not provide.
    const kind = glyphFor(m.label);
    switch (kind) {
      case 'town':
        pc.poly([x - 8, y + 7, x - 8, y - 3, x, y - 9, x + 8, y - 3, x + 8, y + 7], { level: lvl, width: 2, close: true });
        pc.fill(x - 2, y + 1, 5, 6, lvl);
        break;
      case 'ruin':
        pc.poly([x - 9, y + 7, x - 9, y - 4, x - 3, y - 4, x - 3, y - 9, x + 3, y - 9, x + 3, y + 2, x + 9, y + 2, x + 9, y + 7], { level: lvl, width: 2 });
        break;
      case 'tech':
        pc.circle(x, y, 8, { level: lvl, width: 2 });
        pc.poly([x, y - 12, x, y - 8], { level: lvl, width: 2 });
        pc.poly([x - 4, y, x + 4, y], { level: lvl, width: 2 });
        pc.poly([x, y - 4, x, y + 4], { level: lvl, width: 2 });
        break;
      case 'hazard':
        pc.poly([x, y - 10, x + 9, y + 7, x - 9, y + 7], { level: lvl, width: 2, close: true });
        pc.fill(x - 1, y - 4, 3, 7, lvl);
        pc.fill(x - 1, y + 4, 3, 2, lvl);
        break;
      default:
        pc.circle(x, y, 7, { level: lvl, width: 2 });
        pc.circle(x, y, 2.5, { level: lvl, fill: true });
    }
    if (selected) {
      const r = 15 + Math.sin(time * 4) * 2;
      for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        pc.poly([x + dx * r, y + dy * r, x + dx * (r - 6), y + dy * r], { level: 1, width: 2 });
        pc.poly([x + dx * r, y + dy * r, x + dx * r, y + dy * (r - 6)], { level: 1, width: 2 });
      }
    }
  }

  _compass(pc, x, y, yaw) {
    pc.circle(x, y, 30, { level: 0.45, width: 2 });
    pc.circle(x, y, 26, { level: 0.25, width: 1 });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const r0 = i % 2 === 0 ? 20 : 24;
      pc.poly([x + Math.cos(a) * r0, y + Math.sin(a) * r0, x + Math.cos(a) * 29, y + Math.sin(a) * 29],
        { level: i % 2 === 0 ? 0.8 : 0.4, width: 2 });
    }
    pc.text('N', x - 5, y - 46, { alpha: 0.8, font: pc.tiny });
    const a = -yaw - Math.PI / 2;
    pc.poly([x, y, x + Math.cos(a) * 22, y + Math.sin(a) * 22], { level: 1, width: 3 });
    pc.circle(x, y, 3, { level: 1, fill: true });
  }

  _panel(pc, api, list, sel, px, pz, local) {
    const x = PANEL_X;
    const w = LAYOUT.W - x - LAYOUT.padX - 6;
    const y = MAP_Y;
    const h = MAP_H;
    pc.frame(x, y, w, h, 0.45, 2);
    pc.fill(x + 2, y + 2, w - 4, 30, 0.9);
    pc.g.globalCompositeOperation = 'destination-out';
    pc.text(local ? 'LOCAL' : 'WORLD', x + 10, y + 7);
    pc.g.globalCompositeOperation = 'source-over';

    let ty = y + 44;
    pc.text('POSITION', x + 10, ty, { alpha: 0.5, font: pc.tiny });
    ty += 20;
    pc.text(`X ${px.toFixed(0).padStart(6)}`, x + 10, ty, { alpha: 0.9, font: pc.tiny });
    ty += 18;
    pc.text(`Z ${pz.toFixed(0).padStart(6)}`, x + 10, ty, { alpha: 0.9, font: pc.tiny });
    ty += 18;
    const surf = this.world?.surfaceAt?.(px, pz);
    const biome = this.world?.biomeAt?.(px, pz);
    if (surf) { pc.text(`SURF ${String(surf).toUpperCase()}`, x + 10, ty, { alpha: 0.7, font: pc.tiny }); ty += 18; }
    if (biome) { pc.text(`ZONE ${String(biome).toUpperCase()}`, x + 10, ty, { alpha: 0.7, font: pc.tiny }); ty += 18; }
    const safe = this.world?.isSafe?.(px, pz);
    if (safe === false) { pc.text('!! HOT ZONE !!', x + 10, ty, { alpha: 1, font: pc.tiny }); ty += 18; }

    ty += 10;
    pc.dotted(ty - 6, x + 10, x + w - 10, 0.3);
    pc.text(`DISCOVERED ${list.length}`, x + 10, ty, { alpha: 0.5, font: pc.tiny });
    ty += 24;

    const rows = Math.floor((h - (ty - y) - 44) / 22);
    const top = Math.max(0, Math.min(sel - Math.floor(rows / 2), Math.max(0, list.length - rows)));
    for (let i = top; i < Math.min(list.length, top + rows); i++) {
      const m = list[i];
      const d = Math.hypot(m.x - px, m.z - pz);
      const label = `${m.label.slice(0, 18).padEnd(18)}${d.toFixed(0).padStart(4)}M`;
      if (i === sel) pc.textInverted(label, x + 10, ty, { padX: 5, padY: 2, boxW: w - 20, font: pc.tiny });
      else pc.text(label, x + 10, ty, { alpha: 0.75, font: pc.tiny });
      ty += 22;
    }

    if (list.length) {
      pc.textInverted('[ENTER] FAST TRAVEL', x + 10, y + h - 28, { padX: 6, padY: 3, font: pc.tiny });
    } else {
      pc.text('NOTHING DISCOVERED', x + 10, y + h - 28, { alpha: 0.4, font: pc.tiny });
    }
  }

  // -------------------------------------------------------------- contouring

  _ensureContours(local, cx, cz, half, scale) {
    const q = local ? 12 : Math.max(20, half / 20);
    const key = `${local}|${Math.round(cx / q)}|${Math.round(cz / q)}|${Math.round(half)}`;
    if (key === this._cacheKey) return;
    this._cacheKey = key;

    const g = this._cache.getContext('2d');
    g.fillStyle = '#000';
    g.fillRect(0, 0, MAP_W, MAP_H);

    const world = this.world;
    const heightAt = world?.heightAt;
    const N = 64;
    const step = (half * 2) / N;
    const grid = new Float32Array((N + 1) * (N + 1));
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j <= N; j++) {
      for (let i = 0; i <= N; i++) {
        const wx = cx - half + i * step;
        const wz = cz - half + j * step;
        let hv = 0;
        if (heightAt) { try { hv = heightAt.call(world, wx, wz) || 0; } catch { hv = 0; } }
        grid[j * (N + 1) + i] = hv;
        if (hv < lo) lo = hv;
        if (hv > hi) hi = hv;
      }
    }

    const originX = MAP_W / 2 - half * scale;
    const originY = MAP_H / 2 - half * scale;
    const cell = step * scale;
    const px = (i) => originX + i * cell;
    const py = (j) => originY + j * cell;

    // Hostile ground first, underneath the contours.
    if (world?.isSafe) {
      g.strokeStyle = 'rgba(150,150,150,0.30)';
      g.lineWidth = 1;
      g.beginPath();
      const HN = 32;
      const hstep = (half * 2) / HN;
      for (let j = 0; j < HN; j++) {
        for (let i = 0; i < HN; i++) {
          const wx = cx - half + (i + 0.5) * hstep;
          const wz = cz - half + (j + 0.5) * hstep;
          let ok = true;
          try { ok = world.isSafe(wx, wz) !== false; } catch { ok = true; }
          if (ok) continue;
          const x0 = originX + i * hstep * scale;
          const y0 = originY + j * hstep * scale;
          const s = hstep * scale;
          for (let k = -s; k < s; k += 6) { g.moveTo(x0 + k, y0 + s); g.lineTo(x0 + k + s, y0); }
        }
      }
      g.stroke();
    }

    if (!(hi - lo > 0.2)) {
      // Flat or absent heightfield: fall back to a plotting grid so the tube is
      // never just an empty rectangle.
      g.strokeStyle = 'rgba(90,90,90,0.5)';
      g.lineWidth = 1;
      g.beginPath();
      for (let i = 0; i <= 20; i++) {
        g.moveTo((i / 20) * MAP_W, 0); g.lineTo((i / 20) * MAP_W, MAP_H);
        g.moveTo(0, (i / 20) * MAP_H); g.lineTo(MAP_W, (i / 20) * MAP_H);
      }
      g.stroke();
      return;
    }

    const levels = 9;
    for (let L = 1; L < levels; L++) {
      const iso = lo + ((hi - lo) * L) / levels;
      const major = L % 3 === 0;
      g.strokeStyle = major ? 'rgba(235,235,235,0.85)' : 'rgba(150,150,150,0.42)';
      g.lineWidth = major ? 1.8 : 1.1;
      g.beginPath();
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const a = grid[j * (N + 1) + i];
          const b = grid[j * (N + 1) + i + 1];
          const c = grid[(j + 1) * (N + 1) + i + 1];
          const d = grid[(j + 1) * (N + 1) + i];
          const code = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (c > iso ? 2 : 0) | (d > iso ? 1 : 0);
          if (code === 0 || code === 15) continue;
          const t = (p, q2) => (iso - p) / (q2 - p || 1e-6);
          const top = [px(i) + cell * t(a, b), py(j)];
          const right = [px(i + 1), py(j) + cell * t(b, c)];
          const bottom = [px(i) + cell * t(d, c), py(j + 1)];
          const left = [px(i), py(j) + cell * t(a, d)];
          const seg = (p0, p1) => { g.moveTo(p0[0], p0[1]); g.lineTo(p1[0], p1[1]); };
          switch (code) {
            case 1: case 14: seg(left, bottom); break;
            case 2: case 13: seg(bottom, right); break;
            case 3: case 12: seg(left, right); break;
            case 4: case 11: seg(top, right); break;
            case 5: seg(left, top); seg(bottom, right); break;
            case 6: case 9: seg(top, bottom); break;
            case 7: case 8: seg(left, top); break;
            case 10: seg(left, bottom); seg(top, right); break;
            default: break;
          }
        }
      }
      g.stroke();
    }
  }

  confirm(api) {
    const list = this.markers(api).filter((m) => m.discovered && !m.unlocated);
    const m = list[Math.min(api.sel, list.length - 1)];
    if (!m) return false;
    return this.host.fastTravel(m);
  }

  dispose() {
    this._cache.width = this._cache.height = 0;
  }
}

function glyphFor(label) {
  const s = label.toLowerCase();
  if (/vault|bunker|silo|station|plant|lab|relay|tower/.test(s)) return 'tech';
  if (/crater|glow|pit|zone|hot|waste|dump/.test(s)) return 'hazard';
  if (/ruin|rubble|collapse|wreck/.test(s)) return 'ruin';
  if (/town|settle|camp|market|farm|homestead|diner|motel/.test(s)) return 'town';
  return 'site';
}

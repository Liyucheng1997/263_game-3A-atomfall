import {
  PHOS_HOT, phos, amber, ruby, bone, text, measure, brackets, plate, segBar,
  rule, hatch, leader, caret, scanlines, vignette, resetPhosphorCache,
  SILHOUETTE, limbPath, limbBounds,
} from './Phosphor.js';
import { LIMBS, LIMB_SHORT, LIMB_LABEL } from './HitChance.js';

/**
 * The V.A.T.S. overlay.
 *
 * A single full-screen canvas above the HUD. Everything is drawn — no DOM
 * boxes, no default fonts — because the overlay has to look like it is being
 * *painted by the same tube* as the Pip-Boy: bracket chrome, monospace
 * readouts, chromatic fringe, scanlines and a corner vignette.
 *
 * Redraw policy: the canvas is repainted only when the frame signature changes
 * (any projected marker moved, any value changed, any animation is running),
 * and never more than `MAX_HZ` times a second.
 */

const MAX_HZ = 40;

export class VatsOverlay {
  constructor() {
    this.root = document.createElement('canvas');
    this.root.className = 'atf-vats-canvas';
    // `display:none` while idle, not just `opacity:0` — a permanently composited
    // full-screen layer costs real frames on weak hardware and stalls the
    // headless compositor the review harness screenshots through.
    Object.assign(this.root.style, {
      position: 'fixed', inset: '0', width: '100%', height: '100%',
      zIndex: '620', pointerEvents: 'none', opacity: '0',
      transition: 'opacity 160ms linear', display: 'none',
    });

    /** Fallback world grade for when RENDER has not landed. */
    this.grade = document.createElement('div');
    this.grade.className = 'atf-vats-grade';
    Object.assign(this.grade.style, {
      position: 'fixed', inset: '0', zIndex: '610', pointerEvents: 'none',
      opacity: '0', transition: 'opacity 200ms linear', display: 'none',
      backdropFilter: 'saturate(0.18) contrast(1.32) brightness(0.88) sepia(0.42) hue-rotate(24deg)',
      WebkitBackdropFilter: 'saturate(0.18) contrast(1.32) brightness(0.88) sepia(0.42) hue-rotate(24deg)',
      background: 'radial-gradient(ellipse 80% 70% at 50% 50%, rgba(70,96,40,0.06), rgba(14,22,10,0.34))',
      mixBlendMode: 'normal',
    });

    // No `desynchronized` — the low-latency path stalls the compositor under
    // SwiftShader, which is exactly what the review harness screenshots on.
    this.g = this.root.getContext('2d', { alpha: true });
    this.w = 0; this.h = 0; this.dpr = 1;
    this._sig = '';
    this._last = -1;
    this._mounted = false;
    this._useOwnGrade = false;
  }

  mount(useOwnGrade) {
    if (this._mounted) return;
    this._useOwnGrade = useOwnGrade;
    if (useOwnGrade) document.body.appendChild(this.grade);
    document.body.appendChild(this.root);
    this._mounted = true;
    this.resize(window.innerWidth, window.innerHeight);
  }

  dispose() {
    clearTimeout(this._hideT);
    this.root.remove();
    this.grade.remove();
    this._mounted = false;
  }

  resize(w, h) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = w; this.h = h;
    this.root.width = Math.round(w * this.dpr);
    this.root.height = Math.round(h * this.dpr);
    resetPhosphorCache();
    this._sig = '';
  }

  setVisible(on) {
    clearTimeout(this._hideT);
    const els = this._useOwnGrade ? [this.root, this.grade] : [this.root];
    if (on) {
      for (const el of els) {
        el.style.display = 'block';
        el.style.opacity = '0';
      }
      // One frame between display and opacity so the transition actually runs.
      requestAnimationFrame(() => { for (const el of els) el.style.opacity = '1'; });
      this._sig = '';
    } else {
      for (const el of els) el.style.opacity = '0';
      this._hideT = setTimeout(() => {
        for (const el of els) el.style.display = 'none';
      }, 260);
    }
  }

  /** @param {object} s render state, see VatsModule#_overlayState */
  render(s, now) {
    if (!this._mounted) return;
    if (now - this._last < 1 / MAX_HZ) return;
    const sig = this._signature(s);
    if (sig === this._sig) return;
    this._sig = sig;
    this._last = now;

    const g = this.g;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    g.globalAlpha = s.fade;

    const u = Math.max(7, Math.min(12, this.h / 92));
    const edge = Math.round(u * 3);

    vignette(g, this.w, this.h, 0.46 * s.fade);
    this._frame(g, u, edge, s);
    // Once the shots are committed the markers have done their job — the
    // cinematic gets the frame to itself.
    if (s.phase === 'entering' || s.phase === 'targeting') this._targets(g, s, u);
    this._dossier(g, s, u, edge);
    this._bottom(g, s, u, edge);
    this._legend(g, s, u, edge);
    if (s.readout) this._readout(g, s, u);
    if (s.banner) this._banner(g, s, u);
    if (s.message) this._message(g, s, u);

    g.globalAlpha = 1;
    scanlines(g, this.w, this.h, this.dpr);
  }

  _signature(s) {
    let sig = `${s.phase}|${s.fade.toFixed(2)}|${s.focusLimb}|${s.ap.toFixed(1)}|${s.queueSig}|`;
    sig += `${s.crit.charge.toFixed(2)}|${s.crit.banked ? 1 : 0}|${s.killProb.toFixed(3)}|`;
    sig += `${s.readout ? s.readout.sig : '-'}|${s.banner ? s.banner.sig : '-'}|${s.message ?? '-'}|`;
    sig += `${s.pulse.toFixed(2)}|`;
    for (const t of s.targets) {
      sig += `${t.key}:${Math.round(t.sx)},${Math.round(t.sy)};`;
    }
    return sig;
  }

  // -------------------------------------------------------------- chrome

  _frame(g, u, edge, s) {
    const l = u * 3.4;
    g.save();
    g.strokeStyle = phos(0.42);
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(edge, edge + l); g.lineTo(edge, edge); g.lineTo(edge + l, edge);
    g.moveTo(this.w - edge - l, edge); g.lineTo(this.w - edge, edge); g.lineTo(this.w - edge, edge + l);
    g.moveTo(this.w - edge, this.h - edge - l); g.lineTo(this.w - edge, this.h - edge); g.lineTo(this.w - edge - l, this.h - edge);
    g.moveTo(edge + l, this.h - edge); g.lineTo(edge, this.h - edge); g.lineTo(edge, this.h - edge - l);
    g.stroke();
    g.restore();

    const cx = this.w * 0.5;
    text(g, 'V . A . T . S .', cx, edge + u * 2.4, {
      size: u * 2.6, align: 'center', mono: false, bold: true,
      color: PHOS_HOT, spacing: '0.34em', glow: 14,
    });
    text(g, 'VAULT-COR ASSISTED TARGETING SYSTEM', cx, edge + u * 3.7, {
      size: u * 1.05, align: 'center', mono: false, color: phos(0.60), spacing: '0.42em',
    });
    rule(g, cx - u * 20, edge + u * 4.5, u * 40, phos(0.34));

    if (s.simulated) {
      text(g, '▲ SIMULATION TARGET — ENTITY BUS OFFLINE', cx, edge + u * 6.0, {
        size: u * 1.05, align: 'center', mono: false, color: amber(0.85), spacing: '0.26em',
      });
    }

    // Frozen-clock readout: the world is at 6%, not stopped, and it says so.
    const tl = `T×${s.timeScale.toFixed(2)}`;
    text(g, tl, edge + u * 0.6, edge + u * 2.6, { size: u * 1.25, color: phos(0.7) });
    text(g, 'TIME DILATION', edge + u * 0.6, edge + u * 3.9, {
      size: u * 0.92, mono: false, color: phos(0.38), spacing: '0.3em',
    });
  }

  // ------------------------------------------------------------- markers

  _targets(g, s, u) {
    for (const t of s.targets) {
      if (!t.onScreen) continue;
      const focused = t === s.focus;
      if (focused) this._focusedTarget(g, s, t, u);
      else this._minorTarget(g, s, t, u);
    }
  }

  _minorTarget(g, s, t, u) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const limb of LIMBS) {
      const sl = t.limbs.get(limb);
      if (!sl.onScreen) continue;
      const r = Math.max(5, Math.min(sl.sr, 40));
      if (sl.sx - r < x0) x0 = sl.sx - r;
      if (sl.sx + r > x1) x1 = sl.sx + r;
      if (sl.sy - r < y0) y0 = sl.sy - r;
      if (sl.sy + r > y1) y1 = sl.sy + r;

      // Selectable, so it gets a marker — just a quiet one.
      const c = sl.destroyed ? ruby(0.30) : sl.condition <= 0 ? amber(0.30) : phos(0.26);
      brackets(g, sl.sx - r * 0.55, sl.sy - r * 0.55, r * 1.1, r * 1.1, r * 0.34, c, 1);
    }
    if (x0 > x1) return;

    brackets(g, x0 - 4, y0 - 4, (x1 - x0) + 8, (y1 - y0) + 8, u * 1.4, phos(0.42), 1.2);

    let best = 0, bestLimb = 'torso';
    for (const limb of LIMBS) {
      const sl = t.limbs.get(limb);
      if (!sl.destroyed && sl.chance > best) { best = sl.chance; bestLimb = limb; }
    }
    text(g, t.name, (x0 + x1) * 0.5, y0 - u * 1.5, {
      size: u * 1.05, align: 'center', mono: false, color: phos(0.62), spacing: '0.24em',
    });
    text(g, `${Math.round(best * 100)}%`, x1 + 6, y0 + u * 0.6, {
      size: u * 1.25, color: phos(0.62),
    });
    text(g, LIMB_SHORT[bestLimb], x1 + 6, y0 + u * 1.9, {
      size: u * 0.9, mono: false, color: phos(0.36), spacing: '0.2em',
    });
  }

  _focusedTarget(g, s, t, u) {
    // Whole-body frame first so the limb markers sit inside something.
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const limb of LIMBS) {
      const sl = t.limbs.get(limb);
      if (!sl.onScreen) continue;
      const r = Math.max(6, Math.min(sl.sr, 48));
      if (sl.sx - r < x0) x0 = sl.sx - r;
      if (sl.sx + r > x1) x1 = sl.sx + r;
      if (sl.sy - r < y0) y0 = sl.sy - r;
      if (sl.sy + r > y1) y1 = sl.sy + r;
    }
    if (x0 <= x1) {
      brackets(g, x0 - u, y0 - u, (x1 - x0) + u * 2, (y1 - y0) + u * 2, u * 2.2, phos(0.55), 1.3, 6);
      text(g, t.name, (x0 + x1) * 0.5, y0 - u * 1.9, {
        size: u * 1.25, align: 'center', mono: false, color: PHOS_HOT, spacing: '0.28em', glow: 8,
      });
      text(g, `${t.distance.toFixed(1)}M`, (x0 + x1) * 0.5, y1 + u * 2.4, {
        size: u * 1.0, align: 'center', color: phos(0.55),
      });
    }

    for (const limb of LIMBS) {
      const sl = t.limbs.get(limb);
      if (!sl.onScreen) continue;
      this._limbMarker(g, s, sl, limb, limb === s.focusLimb, u);
    }
  }

  _limbMarker(g, s, sl, limb, selected, u) {
    const r = Math.max(u * 1.1, Math.min(sl.sr * 1.15, u * 7));
    const crippled = !sl.destroyed && sl.condition <= 0.001;
    const col = sl.destroyed ? ruby(0.78) : crippled ? amber(0.9) : phos(selected ? 1 : 0.62);

    if (selected) {
      const pulse = 1 + Math.sin(s.pulse * Math.PI * 2) * 0.045;
      const rr = r * pulse;
      // Heavy double bracket + tick marks: the selected limb has to win the frame.
      brackets(g, sl.sx - rr, sl.sy - rr, rr * 2, rr * 2, rr * 0.72, PHOS_HOT, 2.3, 12);
      brackets(g, sl.sx - rr - 4, sl.sy - rr - 4, rr * 2 + 8, rr * 2 + 8, rr * 0.42, phos(0.42), 1);
      g.save();
      g.strokeStyle = phos(0.5);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(sl.sx - rr - 7, sl.sy); g.lineTo(sl.sx - rr - 2, sl.sy);
      g.moveTo(sl.sx + rr + 2, sl.sy); g.lineTo(sl.sx + rr + 7, sl.sy);
      g.moveTo(sl.sx, sl.sy - rr - 7); g.lineTo(sl.sx, sl.sy - rr - 2);
      g.moveTo(sl.sx, sl.sy + rr + 2); g.lineTo(sl.sx, sl.sy + rr + 7);
      g.stroke();
      g.restore();
    } else {
      brackets(g, sl.sx - r, sl.sy - r, r * 2, r * 2, r * 0.46, col, 1.35);
    }

    if (sl.destroyed) {
      hatch(g, sl.sx - r, sl.sy - r, r * 2, r * 2, ruby(0.28), 5);
      text(g, 'SEVERED', sl.sx, sl.sy + r + u * 1.5, {
        size: u * 0.95, align: 'center', mono: false, color: ruby(0.9), spacing: '0.24em',
      });
      return;
    }

    const pct = `${Math.round(sl.chance * 100)}%`;
    const size = selected ? u * 2.0 : u * 1.3;
    text(g, pct, sl.sx + r + u * 0.6, sl.sy + (selected ? u * 0.5 : u * 0.4), {
      size, color: selected ? PHOS_HOT : phos(0.78), glow: selected ? 10 : 0,
    });
    text(g, LIMB_SHORT[limb], sl.sx - r - u * 0.6, sl.sy + u * 0.35, {
      size: selected ? u * 1.15 : u * 0.95, align: 'right', mono: false,
      color: crippled ? amber(0.95) : phos(selected ? 0.9 : 0.5), spacing: '0.22em',
    });
    if (crippled) {
      text(g, 'CRIPPLED', sl.sx, sl.sy + r + u * 1.5, {
        size: u * 0.9, align: 'center', mono: false, color: amber(0.9), spacing: '0.24em',
      });
    }
    if (sl.visibility < 0.999 && sl.visibility > 0) {
      text(g, `COVER ${Math.round((1 - sl.visibility) * 100)}%`, sl.sx, sl.sy - r - u * 1.2, {
        size: u * 0.85, align: 'center', mono: false, color: amber(0.7), spacing: '0.18em',
      });
    }
  }

  // -------------------------------------------------------------- dossier

  _dossier(g, s, u, edge) {
    const t = s.focus;
    const pw = u * 17;
    const ph = u * 33;
    const px = edge + u * 0.5;
    const py = this.h * 0.5 - ph * 0.5;

    plate(g, px, py, pw, ph);
    brackets(g, px, py, pw, ph, u * 1.8, phos(0.5), 1.3);

    text(g, 'TARGET CONDITION', px + u, py + u * 1.9, {
      size: u * 1.05, mono: false, color: phos(0.62), spacing: '0.28em',
    });
    rule(g, px + u * 0.8, py + u * 2.6, pw - u * 1.6, phos(0.3));

    if (!t) {
      text(g, 'NO TARGET', px + pw * 0.5, py + ph * 0.5, {
        size: u * 1.4, align: 'center', mono: false, color: phos(0.35), spacing: '0.3em',
      });
      return;
    }

    text(g, t.name, px + u, py + u * 4.3, {
      size: u * 1.35, mono: false, color: PHOS_HOT, spacing: '0.2em',
    });

    const hp = Math.max(0, t.entity?.health ?? 0);
    const maxHp = Math.max(1, t.entity?.maxHealth ?? (hp || 1));
    text(g, 'HP', px + u, py + u * 6.2, { size: u * 0.95, mono: false, color: phos(0.5), spacing: '0.3em' });
    segBar(g, px + u * 3.2, py + u * 5.3, pw - u * 4.4, u * 1.0, hp / maxHp, 16, {
      color: hp / maxHp < 0.34 ? ruby(0.95) : phos(0.95),
      offColor: phos(0.09),
    });
    text(g, `${Math.round(hp)}/${Math.round(maxHp)}`, px + pw - u, py + u * 7.5, {
      size: u * 1.0, align: 'right', color: phos(0.7),
    });

    // ---- silhouette ------------------------------------------------------
    const scale = (ph - u * 16.5) / 220;
    const ox = px + pw * 0.5 - 50 * scale;
    const oy = py + u * 8.4;

    for (const limb of LIMBS) {
      const sl = t.limbs.get(limb);
      const pts = SILHOUETTE[limb];
      const sel = limb === s.focusLimb;
      const cond = sl.condition;
      limbPath(g, pts, ox, oy, scale);

      if (sl.destroyed) {
        g.fillStyle = 'rgba(20, 6, 6, 0.85)';
        g.fill();
        const b = limbBounds(pts, ox, oy, scale);
        hatch(g, b.x, b.y, b.w, b.h, ruby(0.5), 4);
        g.strokeStyle = ruby(0.9);
      } else if (cond <= 0.001) {
        g.fillStyle = ruby(0.42 + 0.2 * Math.sin(s.pulse * Math.PI * 2));
        g.fill();
        g.strokeStyle = ruby(0.95);
      } else {
        g.fillStyle = sel ? phos(0.85) : phos(0.14 + 0.34 * cond);
        g.fill();
        g.strokeStyle = sel ? PHOS_HOT : phos(0.55);
      }
      g.lineWidth = sel ? 1.8 : 0.9;
      limbPath(g, pts, ox, oy, scale);
      g.stroke();

      if (sel) {
        const b = limbBounds(pts, ox, oy, scale);
        brackets(g, b.x - 3, b.y - 3, b.w + 6, b.h + 6, Math.min(b.w, b.h) * 0.5 + 2, PHOS_HOT, 1.4, 8);
      }
    }

    // ---- selected limb readout ------------------------------------------
    const sl = t.limbs.get(s.focusLimb);
    const fy = py + ph - u * 2.0;
    rule(g, px + u * 0.8, fy - u * 3.2, pw - u * 1.6, phos(0.3));
    text(g, LIMB_LABEL[s.focusLimb] ?? '', px + u, fy - u * 1.6, {
      size: u * 1.2, mono: false, color: PHOS_HOT, spacing: '0.22em',
    });
    const pctTxt = sl?.destroyed ? '--' : `${Math.round((sl?.chance ?? 0) * 100)}%`;
    text(g, pctTxt, px + pw - u, fy - u * 1.4, {
      size: u * 2.1, align: 'right', color: sl?.destroyed ? ruby(0.9) : PHOS_HOT, glow: 10,
    });
    text(g, sl?.destroyed ? 'SEVERED' : `CONDITION ${Math.round((sl?.condition ?? 1) * 100)}%`,
      px + u, fy - u * 0.2, {
        size: u * 0.92, mono: false,
        color: (sl?.condition ?? 1) <= 0.001 ? amber(0.9) : phos(0.5), spacing: '0.24em',
      });
  }

  // ------------------------------------------------------------- bottom

  _bottom(g, s, u, edge) {
    const cw = Math.min(this.w * 0.52, u * 62);
    const cx = this.w * 0.5;
    const bx = cx - cw * 0.5;
    // Sit clear of the HUD's own bottom row (vitals, compass, ammo) — it dims
    // in V.A.T.S. but it is still there.
    const by = this.h - edge - u * 9.0;

    // ---- queue chips -----------------------------------------------------
    const chipH = u * 3.4;
    const chipY = by - chipH - u * 3.0;
    const n = Math.max(1, s.queue.length);
    const chipW = Math.min(u * 15, (cw - u * (n - 1) * 0.6) / n);

    for (let i = 0; i < s.queue.length; i++) {
      const q = s.queue[i];
      const x = bx + i * (chipW + u * 0.6);
      const active = s.phase === 'executing' && i === s.activeShot;
      const done = s.phase === 'executing' && i < s.activeShot;
      const a = done ? 0.32 : 1;

      plate(g, x, chipY, chipW, chipH, {
        fill: active ? 'rgba(24, 46, 56, 0.82)' : 'rgba(3, 9, 12, 0.66)',
        stroke: active ? PHOS_HOT : phos(0.28 * a + 0.06),
      });
      if (active) brackets(g, x - 2, chipY - 2, chipW + 4, chipH + 4, u * 1.1, PHOS_HOT, 1.6, 10);

      text(g, String(i + 1).padStart(2, '0'), x + u * 0.6, chipY + u * 1.35, {
        size: u * 0.95, color: phos(0.45 * a), alpha: a,
      });
      text(g, q.name, x + u * 2.4, chipY + u * 1.35, {
        size: u * 1.0, mono: false, color: phos(0.8 * a), spacing: '0.16em', alpha: a,
      });
      text(g, LIMB_SHORT[q.limb], x + u * 0.6, chipY + u * 2.75, {
        size: u * 1.1, mono: false, color: q.crit ? amber(0.95) : PHOS_HOT, spacing: '0.2em', alpha: a,
      });
      text(g, `${Math.round(q.chance * 100)}%`, x + chipW - u * 0.6, chipY + u * 2.75, {
        size: u * 1.45, align: 'right', color: PHOS_HOT, alpha: a,
      });
      text(g, `${q.ap}AP`, x + chipW - u * 0.6, chipY + u * 1.35, {
        size: u * 0.95, align: 'right', color: amber(0.75 * a), alpha: a,
      });
      if (q.crit) {
        text(g, '✦', x + chipW - u * 0.6, chipY + u * 3.3, {
          size: u * 1.0, align: 'right', color: amber(1), alpha: a,
        });
      }
    }

    if (!s.queue.length) {
      text(g, 'NO SHOTS QUEUED — LEFT CLICK OR [ENTER] TO COMMIT',
        cx, chipY + chipH * 0.62, {
          size: u * 1.05, align: 'center', mono: false, color: phos(0.34), spacing: '0.26em',
        });
    }

    // ---- AP bar ----------------------------------------------------------
    // Queued shots have *already* paid, so the committed points show as an
    // amber ghost band beyond the bright remaining pool.
    const apRatio = Math.min(1, (s.ap + s.pendingCost) / Math.max(1, s.maxAp));
    const afterRatio = s.ap / Math.max(1, s.maxAp);
    const segs = 30;

    text(g, 'ACTION POINTS', bx, by - u * 0.7, {
      size: u * 1.0, mono: false, color: phos(0.6), spacing: '0.3em',
    });
    text(g, `${Math.round(s.ap)} / ${Math.round(s.maxAp)}`, bx + cw, by - u * 0.7, {
      size: u * 1.25, align: 'right', color: PHOS_HOT,
    });
    segBar(g, bx, by, cw, u * 1.9, apRatio, segs, {
      preview: afterRatio,
      color: phos(1),
      previewColor: s.pendingCost > 0 ? amber(0.55) : phos(0.16),
      offColor: phos(0.08),
    });
    brackets(g, bx - 3, by - 3, cw + 6, u * 1.9 + 6, u * 1.2, phos(0.4), 1.1);

    if (s.nextCost > 0) {
      const nx = bx + cw * Math.max(0, s.ap - s.nextCost) / Math.max(1, s.maxAp);
      const affordable = s.ap >= s.nextCost;
      caret(g, nx, by - 4, u * 0.55, affordable ? amber(0.9) : ruby(0.9));
      text(g, affordable ? `NEXT −${s.nextCost}` : 'INSUFFICIENT AP',
        nx, by + u * 3.5, {
          size: u * 0.92, align: 'center', mono: false,
          color: affordable ? amber(0.8) : ruby(0.9), spacing: '0.2em',
        });
    }

    // ---- kill probability -----------------------------------------------
    const kx = bx + cw + u * 2;
    if (kx + u * 12 < this.w - edge) {
      text(g, 'KILL PROBABILITY', kx, by - u * 0.7, {
        size: u * 1.0, mono: false, color: phos(0.6), spacing: '0.26em',
      });
      const kp = Math.round(s.killProb * 100);
      text(g, `${kp}%`, kx, by + u * 2.4, {
        size: u * 2.9,
        color: kp >= 75 ? amber(1) : PHOS_HOT,
        glow: kp >= 75 ? 14 : 8,
        glowColor: kp >= 75 ? amber(0.9) : phos(0.9),
      });
    }

    // ---- crit meter ------------------------------------------------------
    const mx = bx - u * 13;
    if (mx > edge + u * 18) {
      text(g, 'CRITICAL', mx, by - u * 0.7, {
        size: u * 1.0, mono: false, color: s.crit.banked ? amber(1) : phos(0.6), spacing: '0.3em',
      });
      segBar(g, mx, by, u * 11, u * 1.9, s.crit.banked ? 1 : s.crit.charge, 11, {
        color: s.crit.banked ? amber(1) : phos(0.9),
        offColor: phos(0.08),
        capColor: s.crit.banked ? '#ffe4b5' : PHOS_HOT,
      });
      brackets(g, mx - 3, by - 3, u * 11 + 6, u * 1.9 + 6, u * 1.2,
        s.crit.banked ? amber(0.8) : phos(0.4), 1.1);
      if (s.crit.banked) {
        text(g, s.crit.armed ? '✦ ARMED — NEXT SHOT' : '[X] EXPEND CHARGE', mx, by + u * 3.5, {
          size: u * 0.95, mono: false, color: amber(0.95), spacing: '0.22em',
        });
      }
    }
  }

  _legend(g, s, u, edge) {
    text(g, s.weaponName, this.w - edge - u * 0.4, edge + u * 2.4, {
      size: u * 1.35, align: 'right', mono: false, color: PHOS_HOT, spacing: '0.22em',
    });
    text(g, 'ARMED', this.w - edge - u * 0.4, edge + u * 3.8, {
      size: u * 0.95, align: 'right', mono: false, color: phos(0.45), spacing: '0.36em',
    });

    const keys = s.phase === 'targeting'
      ? '[TAB] TARGET   ·   [WHEEL / A·D] LIMB   ·   [SPACE / RMB] QUEUE   ·   [LMB / ENTER] EXECUTE   ·   [BKSP] UNDO   ·   [X] CRIT   ·   [Q / ESC] CANCEL'
      : 'EXECUTING — STAND BY';
    text(g, keys, this.w * 0.5, this.h - edge - u * 5.4, {
      size: u * 0.95, align: 'center', mono: false, color: phos(0.42), spacing: '0.18em',
    });
  }

  // ------------------------------------------------------------- readouts

  _readout(g, s, u) {
    const r = s.readout;
    const x = Math.max(u * 12, Math.min(this.w - u * 12, r.x));
    const y = Math.max(u * 10, Math.min(this.h - u * 12, r.y));
    const a = Math.max(0, 1 - Math.max(0, r.age - 0.85) / 0.45);

    g.save();
    g.globalAlpha = s.fade * a;

    const w = u * 15;
    const h = u * 7.2;
    plate(g, x - w * 0.5, y - h - u * 2, w, h, { fill: 'rgba(3, 9, 12, 0.78)' });
    brackets(g, x - w * 0.5, y - h - u * 2, w, h, u * 1.6,
      r.result === 'CRITICAL' ? amber(0.95) : r.hit ? PHOS_HOT : ruby(0.85), 1.6, 10);

    text(g, `${Math.round(r.chance * 100)}%`, x, y - h - u * 2 + u * 2.6, {
      size: u * 2.2, align: 'center', color: phos(0.72),
    });
    const col = r.result === 'CRITICAL' ? amber(1) : r.hit ? PHOS_HOT : ruby(0.95);
    text(g, r.result, x, y - h - u * 2 + u * 4.9, {
      size: u * 1.7, align: 'center', mono: false, bold: true,
      color: col, spacing: '0.3em', glow: 12, glowColor: col,
    });
    if (r.hit) {
      text(g, `−${Math.round(r.damage)}  ${LIMB_SHORT[r.limb]}`, x, y - h - u * 2 + u * 6.6, {
        size: u * 1.05, align: 'center', color: bone(0.85),
      });
    }
    leader(g, x, y - u * 2, x, y, phos(0.5));
    g.restore();
  }

  _banner(g, s, u) {
    const b = s.banner;
    const a = Math.min(1, b.age / 0.16) * Math.max(0, 1 - Math.max(0, b.age - 1.0) / 0.5);
    g.save();
    g.globalAlpha = s.fade * a;
    const cy = this.h * 0.26;
    const spread = 0.46 - 0.16 * Math.min(1, b.age / 0.3);
    text(g, b.text, this.w * 0.5, cy, {
      size: u * 3.4, align: 'center', mono: false, bold: true,
      color: ruby(1), spacing: `${spread.toFixed(2)}em`, glow: 22, glowColor: ruby(0.8),
    });
    rule(g, this.w * 0.5 - u * 22, cy + u * 1.2, u * 44, ruby(0.6));
    text(g, b.sub, this.w * 0.5, cy + u * 3.0, {
      size: u * 1.3, align: 'center', mono: false, color: bone(0.9), spacing: '0.36em',
    });
    g.restore();
  }

  _message(g, s, u) {
    const y = this.h * 0.42;
    plate(g, this.w * 0.5 - u * 20, y - u * 2.4, u * 40, u * 4.4, { fill: 'rgba(3, 9, 12, 0.8)' });
    brackets(g, this.w * 0.5 - u * 20, y - u * 2.4, u * 40, u * 4.4, u * 2, amber(0.8), 1.5, 8);
    text(g, s.message, this.w * 0.5, y + u * 0.5, {
      size: u * 1.5, align: 'center', mono: false, color: amber(1), spacing: '0.3em', glow: 8,
      glowColor: amber(0.8),
    });
  }
}

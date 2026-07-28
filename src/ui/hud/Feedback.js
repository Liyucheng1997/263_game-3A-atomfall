import * as THREE from 'three';
import { el, svg, Text, replay, clamp01, mmss, wrapDeg } from './dom.js';

/**
 * Damage and status feedback: directional hit arcs, the low-health blood
 * vignette and visor cracks, the crippled-limb alert, and the status effect
 * row.
 *
 * The arcs are a pool of four rotated elements — a hit while three are already
 * playing recycles the oldest rather than allocating.
 */

const LIMB_LABEL = {
  head: 'HEAD', torso: 'TORSO', leftArm: 'LEFT ARM', rightArm: 'RIGHT ARM',
  leftLeg: 'LEFT LEG', rightLeg: 'RIGHT LEG',
};

/** Status icons are drawn, not fonts — a trefoil is a trefoil at any DPR. */
const ICONS = {
  rad: (g) => {
    svg('circle', { cx: 12, cy: 12, r: 2.2 }, g);
    for (let i = 0; i < 3; i++) {
      const a0 = (-90 + i * 120 - 26) * Math.PI / 180;
      const a1 = (-90 + i * 120 + 26) * Math.PI / 180;
      const p = (a, r) => `${(12 + Math.cos(a) * r).toFixed(2)} ${(12 + Math.sin(a) * r).toFixed(2)}`;
      svg('path', { d: `M${p(a0, 4.4)} L${p(a0, 9.6)} A9.6 9.6 0 0 1 ${p(a1, 9.6)} L${p(a1, 4.4)} Z` }, g);
    }
  },
  chem: (g) => {
    svg('path', { d: 'M9 3 h6 M12 3 v5 M8.5 8 h7 l-1 12 h-5 z' }, g);
    svg('path', { d: 'M9 14 h6' }, g);
  },
  bleed: (g) => {
    svg('path', { d: 'M12 3 C12 3 5.5 11.5 5.5 15.4 A6.5 6.5 0 0 0 18.5 15.4 C18.5 11.5 12 3 12 3 Z' }, g);
  },
  rested: (g) => {
    svg('path', { d: 'M4 17 h16 M4 17 v-4 a3 3 0 0 1 3 -3 h10 a3 3 0 0 1 3 3 v4 M7 10 v-3 h10 v3' }, g);
  },
  buff: (g) => {
    svg('path', { d: 'M12 4 l2.4 5.2 5.6 0.7 -4.2 3.9 1.1 5.6 -4.9 -2.8 -4.9 2.8 1.1 -5.6 -4.2 -3.9 5.6 -0.7 z' }, g);
  },
};

function iconFor(id = '') {
  const s = String(id).toLowerCase();
  if (s.includes('rad')) return 'rad';
  if (s.includes('bleed') || s.includes('hemo')) return 'bleed';
  if (s.includes('addict') || s.includes('chem') || s.includes('withdraw') || s.includes('jet') || s.includes('med')) return 'chem';
  if (s.includes('rest') || s.includes('sleep') || s.includes('well')) return 'rested';
  return 'buff';
}

function isBad(id = '') {
  const s = String(id).toLowerCase();
  return s.includes('rad') || s.includes('bleed') || s.includes('addict')
      || s.includes('withdraw') || s.includes('poison') || s.includes('crippl');
}

export class Feedback {
  constructor(root, ctx) {
    this.ctx = ctx;

    // ---- screen-edge blood vignette + visor cracks -----------------------
    this.vig = el('div', 'atf-vig', root);
    this.cracks = el('div', 'atf-cracks', root);
    const cs = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' }, this.cracks);
    // Cracks hug the visor edge — a masked ellipse (style.js) keeps them out
    // of the centre of frame where they would fight the sights.
    const CRACKS = [
      ['M0 6 L7 11 L4 17 L11 21', 0], ['M7 11 L12 7', 1],
      ['M0 41 L6 45 L3 52', 0],
      ['M100 8 L93 13 L96 20 L89 24', 0], ['M93 13 L88 9', 1],
      ['M100 48 L94 52 L97 59', 0],
      ['M2 98 L8 90 L16 93 L20 86', 0], ['M8 90 L5 84', 1],
      ['M98 96 L92 88 L84 91 L80 84', 0],
      ['M31 0 L29 5 L34 9', 1],
      ['M69 100 L71 94 L66 90', 1],
    ];
    for (const [d, hair] of CRACKS) {
      svg('path', { d, class: hair ? 'hair' : '', 'vector-effect': 'non-scaling-stroke' }, cs);
    }

    // ---- directional damage arcs ----------------------------------------
    this.arcHost = el('div', 'atf-arcs', root);
    this.arcs = [];
    for (let i = 0; i < 4; i++) {
      const a = el('div', 'atf-arc', this.arcHost);
      el('i', null, a);
      this.arcs.push({ node: a, until: 0 });
    }
    this._arcNext = 0;

    // ---- crippled limb alert --------------------------------------------
    this.crip = el('div', 'atf-crip-alert', root);
    this.cripText = new Text(this.crip);

    // ---- status effect row (top-right) ----------------------------------
    this.fxRow = null;   // assigned by Hud
    this._fxNodes = new Map();

    this._dir = new THREE.Vector3();
    this._vigLevel = -1;
    this._crackLevel = -1;
    this._nextFx = 0;

    this._offs = [
      ctx.bus.on('player:damaged', (p) => this.onDamage(p)),
      ctx.bus.on('player:limbCrippled', (p) => this.onCrippled(p)),
    ];
  }

  attachEffectRow(row) {
    this.fxRow = row;
  }

  // ------------------------------------------------------------------ events

  onDamage(p) {
    const pos = p?.position ?? p?.origin
      ?? (p?.source && typeof p.source === 'object'
        ? (p.source.position ?? p.source.root?.position ?? null)
        : null);

    let rel = null;
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.z)) {
      this.ctx.camera.getWorldDirection(this._dir);
      const yaw = (Math.atan2(this._dir.x, this._dir.z) * 180) / Math.PI;
      const bearing = (Math.atan2(pos.x - this.ctx.camera.position.x, pos.z - this.ctx.camera.position.z) * 180) / Math.PI;
      rel = wrapDeg(bearing - yaw);
    } else if (p?.source === 'fall') {
      rel = 180;
    }
    this.showArc(rel ?? (Math.random() - 0.5) * 90);
  }

  /** @param {number} deg 0 = directly ahead, +90 = right */
  showArc(deg) {
    const slot = this.arcs[this._arcNext];
    this._arcNext = (this._arcNext + 1) % this.arcs.length;
    slot.node.style.transform = `rotate(${deg.toFixed(1)}deg)`;
    replay(slot.node, 'on');
  }

  onCrippled(p) {
    const label = LIMB_LABEL[p?.limb] ?? String(p?.limb ?? 'LIMB').toUpperCase();
    this.cripText.set(`${label} CRIPPLED`);
    replay(this.crip, 'on');
  }

  // ------------------------------------------------------------------ update

  update(ctx, now) {
    const p = ctx.state.player;
    const ratio = clamp01(p.hp / Math.max(1, p.maxHp));

    // Blood vignette ramps in below 55% and gains a heartbeat below 22%.
    const vig = ratio > 0.55 ? 0 : clamp01((0.55 - ratio) / 0.5);
    const q = Math.round(vig * 10) / 10;
    if (q !== this._vigLevel) {
      this._vigLevel = q;
      this.vig.style.opacity = q.toFixed(2);
      this.vig.classList.toggle('beat', q > 0.62);
    }
    const cracks = ratio > 0.2 ? 0 : clamp01((0.2 - ratio) / 0.2);
    const cq = Math.round(cracks * 10) / 10;
    if (cq !== this._crackLevel) {
      this._crackLevel = cq;
      this.cracks.style.opacity = cq.toFixed(2);
    }

    // Status effects refresh twice a second — nothing here changes per frame.
    if (now >= this._nextFx) {
      this._nextFx = now + 0.5;
      this._syncEffects(ctx);
    }
  }

  _syncEffects(ctx) {
    if (!this.fxRow) return;
    const p = ctx.state.player;
    const now = ctx.time.elapsed;

    /** @type {Array<{id,label,left}>} */
    const active = [];
    for (const e of p.effects ?? []) {
      if (!e) continue;
      const left = Number.isFinite(e.expiresAt) ? e.expiresAt - now : NaN;
      if (Number.isFinite(left) && left <= 0) continue;
      active.push({ id: e.id ?? e.label ?? 'effect', label: e.label ?? e.id ?? '', left });
    }

    // Radiation sickness is derived, not stored — every Fallout HUD shows it.
    const radRatio = p.rads / Math.max(1, p.maxRads);
    if (radRatio >= 0.2) {
      active.push({
        id: 'rad_sickness',
        label: radRatio >= 0.6 ? 'CRIT RAD' : radRatio >= 0.4 ? 'ADV RAD' : 'RAD SICK',
        left: NaN,
      });
    }
    // A crippled limb bleeds until it is treated.
    for (const k in p.limbs) {
      if (p.limbs[k] <= 0.001) { active.push({ id: 'bleeding', label: 'BLEEDING', left: NaN }); break; }
    }

    const seen = new Set();
    for (const a of active) {
      seen.add(a.id);
      let n = this._fxNodes.get(a.id);
      if (!n) {
        const box = el('div', `atf-fx-item ${isBad(a.id) ? 'bad' : 'good'}`, this.fxRow);
        const s = svg('svg', { viewBox: '0 0 24 24' }, box);
        (ICONS[iconFor(a.id)] ?? ICONS.buff)(s);
        n = { box, timer: new Text(el('u', null, box)) };
        this._fxNodes.set(a.id, n);
      }
      n.timer.set(Number.isFinite(a.left) ? mmss(a.left) : (a.label || '').slice(0, 8));
    }
    for (const [id, n] of this._fxNodes) {
      if (!seen.has(id)) { n.box.remove(); this._fxNodes.delete(id); }
    }
  }

  dispose() {
    for (const off of this._offs) off?.();
  }
}

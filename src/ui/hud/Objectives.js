import * as THREE from 'three';
import { el, Text, clamp } from './dom.js';

/**
 * The objective tracker and its on-screen marker.
 *
 * Top right: what you are doing, and the nearest camp worth clearing. In the
 * world: one diamond with a distance, pinned to the frame edge when the target
 * is behind you, fading out as you arrive and while you aim.
 */
const CSS = `
.atf-tl:not(:has(.atf-toast)), .atf-tr:not(:has(.on)):not(:has(.atf-fx > *)) { background: none !important; box-shadow: none !important; border-color: transparent !important; }
.atf-tl:not(:has(.atf-toast))::before, .atf-tl:not(:has(.atf-toast))::after, .atf-tr:not(:has(.atf-fx > *))::before, .atf-tr:not(:has(.atf-fx > *))::after { display: none !important; }
.atf-objv { position: absolute; top: var(--edge); right: var(--edge); width: min(56ch, 38vw); text-align: right; font-size: var(--t2); line-height: 1.5; letter-spacing: 0.06em; color: var(--phos); text-shadow: 0 0 3px rgba(0,0,0,.95), 0 0 9px rgba(0,0,0,.8); transition: opacity .3s; }
.atf-objv h4 { font: inherit; font-size: var(--t1); letter-spacing: .22em; color: var(--phos-hot); margin: 0 0 .3em; }
.atf-objv p { margin: 0; opacity: .94; } .atf-objv p.opt { opacity: .62; }
.atf-objv .bty { margin-top: .9em; color: #ffcf7a; }
.atf-way { position: absolute; left: 0; top: 0; will-change: transform; text-align: center; font-size: var(--t1); letter-spacing: .08em; color: var(--phos-hot); text-shadow: 0 0 3px #000, 0 0 8px rgba(0,0,0,.9); pointer-events: none; }
.atf-way i { display: block; width: 11px; height: 11px; margin: 0 auto 5px; transform: rotate(45deg); border: 2px solid currentColor; background: rgba(0,0,0,.35); box-shadow: 0 0 8px rgba(0,0,0,.7); }
.atf-way.bty { color: #ffcf7a; } .atf-way.bty i { width: 8px; height: 8px; }
.is-vats .atf-objv, .is-vats .atf-way { opacity: 0 !important; }`;

export class Objectives {
  constructor(root, ctx) {
    this.ctx = ctx;
    this.style = el('style', null, document.head, CSS);
    this.box = el('div', 'atf-objv', root);
    this.title = new Text(el('h4', null, this.box, ''));
    this.rows = [0, 1, 2].map(() => { const n = el('p', null, this.box, ''); return { n, t: new Text(n) }; });
    this.bty = new Text(el('p', 'bty', this.box, ''));
    this.marks = ['', 'bty'].map((c) => { const n = el('div', `atf-way ${c}`, root); el('i', null, n); return { n, t: new Text(el('span', null, n, '')), op: -1 }; });
    this.o = null; this._v = new THREE.Vector3();
    this._off = ctx.bus.on('objective:changed', (o) => { this.o = o; this._text(); });
  }

  _text() {
    const o = this.o;
    this.title.set(o.title ?? '');
    this.rows.forEach((r, i) => { const l = o.lines[i]; r.t.set(l ? `${l.optional ? '○' : '◆'} ${l.text}` : ''); r.n.className = l?.optional ? 'opt' : ''; });
    this.bty.set(o.bounty ? `BOUNTY  ${o.bounty.name}  ${o.bounty.left} LEFT  ·  ${o.bounty.caps} CAPS` : '');
  }

  update(ctx) {
    this._mark(ctx, this.marks[0], this.o?.target, 3.2);
    this._mark(ctx, this.marks[1], this.o?.bounty?.position, 26);
  }

  _mark(ctx, m, pos, near) {
    let op = 0;
    if (pos) {
      const cam = ctx.camera, w = ctx.container.clientWidth, h = ctx.container.clientHeight, d = cam.position.distanceTo(pos);
      this._v.copy(pos).project(cam);
      const behind = this._v.z > 1; let x = this._v.x, y = this._v.y;
      if (behind) { x = -x; y = -1; }
      const cx = clamp(x, -0.9, 0.9), cy = clamp(y, -0.62, 0.78);
      m.n.style.transform = `translate3d(${((cx * 0.5 + 0.5) * w).toFixed(1)}px,${((0.5 - cy * 0.5) * h).toFixed(1)}px,0) translate(-50%,-50%)`;
      m.t.set(`${Math.round(d)} M`);
      op = d < near ? 0 : ctx.get('player')?.isAiming ? 0.18 : cx !== x || cy !== y ? 0.55 : 0.92;
    }
    if (op !== m.op) { m.op = op; m.n.style.opacity = op; }
  }

  dispose() { this._off?.(); this.style.remove(); this.box.remove(); this.marks.forEach((m) => m.n.remove()); }
}

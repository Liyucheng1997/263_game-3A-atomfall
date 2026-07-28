import * as THREE from 'three';
import { el, clamp, clamp01, wrapDeg, wrap360 } from './dom.js';

/**
 * The compass tape.
 *
 * A 110-degree window onto a 1080-degree tape (three full turns) so the strip
 * never runs out of content and never has to be re-laid-out: one
 * `translate3d` per frame moves the whole thing on the compositor. Minor ticks
 * every 5 degrees and major ticks every 15 are repeating-linear-gradients, so
 * they cost one paint at build time and nothing afterwards.
 *
 * Bearings use the compass convention  0 = +Z = North, 90 = +X = East,
 * derived from the camera's world direction rather than the player's yaw so it
 * is correct regardless of which way core defines "forward".
 */

const FOV_DEG = 110;          // degrees visible across the strip
const TURNS = 3;              // tape length, in full rotations
const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export class Compass {
  constructor(parent, ctx) {
    this.ctx = ctx;
    this.root = el('div', 'atf-compass atf-crt', parent);
    this.tape = el('div', 'atf-cmp-tape', this.root);
    el('div', 'atf-cmp-minor', this.tape);
    el('div', 'atf-cmp-major', this.tape);
    el('div', 'atf-cmp-base', this.root);
    el('div', 'atf-cmp-fade', this.root);
    el('div', 'atf-cmp-head', this.root);

    this.labels = [];
    for (let turn = 0; turn < TURNS; turn++) {
      for (let d = 0; d < 360; d += 15) {
        const isCard = d % 45 === 0;
        const node = el('div', `atf-cmp-lab${isCard ? ' card' : ''}${d === 0 ? ' n' : ''}`, this.tape);
        node.textContent = isCard ? CARDINALS[d / 45] : String(d);
        this.labels.push({ node, deg: turn * 360 + d });
      }
    }

    /** @type {Map<string, {id,kind,label,position,node,labelNode,dist,_cls}>} */
    this.markers = new Map();
    this.pxPerDeg = 4.8;
    this.width = 528;
    this._lastTx = NaN;
    this._tmp = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._entPos = new THREE.Vector3();
    this._nextScan = 0;
    this._laidOut = false;
    this.alertLevel = null;

    this._offs = [
      ctx.bus.on('ai:stealthState', (p) => { this.alertLevel = p?.level ?? null; }),
    ];
    this._seedWorldMarkers();
  }

  // ------------------------------------------------------------------ layout

  /** Called on resize; picks a width where 5 degrees is a whole pixel. */
  layout(vw) {
    const minor = clamp(Math.round(Math.min(Math.max(vw * 0.34, 400), 640) / (FOV_DEG / 5)), 3, 40);
    this.pxPerDeg = minor / 5;
    this.width = minor * (FOV_DEG / 5);
    const style = this.root.style;
    style.setProperty('--minor', `${minor}px`);
    this.root.parentElement?.style.setProperty('--cw', `${this.width}px`);
    this.tape.style.width = `${TURNS * 360 * this.pxPerDeg}px`;
    for (const l of this.labels) l.node.style.left = `${(l.deg * this.pxPerDeg).toFixed(1)}px`;
    this._laidOut = true;
    this._lastTx = NaN;
  }

  // ----------------------------------------------------------------- markers

  addMarker({ id, position, kind = 'landmark', label = '' } = {}) {
    if (!id || !position) return;
    let m = this.markers.get(id);
    if (!m) {
      const node = el('div', `atf-mk ${kind}`, this.root);
      el('b', null, node);
      m = { id, kind, node, position: new THREE.Vector3(), _cls: kind, _x: -9999, _op: -1 };
      this.markers.set(id, m);
    }
    m.position.copy(position);
    m.kind = kind;
    // Labels are carried for other consumers (Pip-Boy map) but never drawn:
    // a Fallout compass is glyphs only, and text at this size is noise.
    m.label = label;
    if (m._cls !== kind) {
      m.node.className = `atf-mk ${kind}`;
      m._cls = kind;
    }
    return m;
  }

  removeMarker(id) {
    const m = this.markers.get(id);
    if (!m) return;
    m.node.remove();
    this.markers.delete(id);
  }

  clear() {
    for (const m of this.markers.values()) m.node.remove();
    this.markers.clear();
  }

  /** Landmarks published by WORLD; discovered ones render brighter. */
  _seedWorldMarkers() {
    const world = this.ctx.get('world');
    const list = world?.landmarks;
    if (!Array.isArray(list)) return;
    for (const lm of list) {
      if (!lm?.position) continue;
      const discovered = this.ctx.state.discovered?.has?.(lm.id);
      this.addMarker({
        id: `lm:${lm.id}`,
        position: lm.position,
        kind: discovered ? 'discovered' : 'landmark',
        label: lm.label ?? '',
      });
    }
  }

  onDiscovered(locationId) {
    const m = this.markers.get(`lm:${locationId}`);
    if (m) this.addMarker({ id: m.id, position: m.position, kind: 'discovered', label: m.label });
  }

  // ------------------------------------------------------------------ update

  update(ctx, now) {
    if (!this._laidOut) return;

    ctx.camera.getWorldDirection(this._dir);
    const yawDeg = wrap360((Math.atan2(this._dir.x, this._dir.z) * 180) / Math.PI);

    const tx = this.width * 0.5 - (yawDeg + 360) * this.pxPerDeg;
    if (Math.abs(tx - this._lastTx) > 0.05) {
      this._lastTx = tx;
      this.tape.style.transform = `translate3d(${tx.toFixed(1)}px,0,0)`;
    }

    // Hostiles are re-scanned at 5Hz, never per frame.
    if (now >= this._nextScan) {
      this._nextScan = now + 0.2;
      this._scanEntities(ctx);
    }

    const cam = ctx.camera.position;
    const halfW = this.width * 0.5;
    const edge = 9;
    for (const m of this.markers.values()) {
      const dx = m.position.x - cam.x;
      const dz = m.position.z - cam.z;
      const dist = Math.hypot(dx, dz);
      const bearing = (Math.atan2(dx, dz) * 180) / Math.PI;
      const rel = wrapDeg(bearing - yawDeg);
      let x = halfW + rel * this.pxPerDeg;
      const clamped = x < edge || x > this.width - edge;
      x = clamp(x, edge, this.width - edge);
      if (Math.abs(x - m._x) > 0.4) {
        m._x = x;
        m.node.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
      }
      // Fade with distance; enemies stay readable much further out.
      const range = m.kind === 'enemy' ? 90 : m.kind === 'quest' ? 900 : 420;
      const op = clamp01(1.05 - dist / range) * (clamped ? 0.55 : 1);
      const q = Math.round(op * 12) / 12;
      if (q !== m._op) {
        m._op = q;
        m.node.style.opacity = q.toFixed(2);
      }
      if (clamped !== m._clamped) {
        m._clamped = clamped;
        m.node.classList.toggle('clamped', clamped);
      }
    }
  }

  _scanEntities(ctx) {
    const ents = ctx.get('entities');
    if (!ents?.hostilesNear) return;
    const cam = ctx.camera.position;
    let list;
    try {
      list = ents.hostilesNear(cam, 90);
    } catch { return; }
    if (!Array.isArray(list)) return;

    const seen = this._seen ?? (this._seen = new Set());
    seen.clear();
    // "Aware" comes from the one canonical detection source rather than from
    // per-entity fields the Entity contract does not define.
    const engaged = this.alertLevel === 'danger' || this.alertLevel === 'detected';
    for (const e of list) {
      if (!e || e.isAlive === false || !e.root) continue;
      const id = `en:${e.id}`;
      seen.add(id);
      const aware = engaged && e.isHostile !== false;
      const m = this.addMarker({ id, position: e.root.position, kind: 'enemy', label: '' });
      if (m && m._aware !== aware) {
        m._aware = aware;
        m.node.classList.toggle('aware', aware);
      }
    }
    for (const key of [...this.markers.keys()]) {
      if (key.startsWith('en:') && !seen.has(key)) this.removeMarker(key);
    }
  }

  dispose() {
    for (const off of this._offs) off?.();
  }
}

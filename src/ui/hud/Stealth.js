import { el, replay, clamp01, approach } from './dom.js';

/**
 * The stealth readout — [HIDDEN] / [CAUTION] / [DANGER] / [DETECTED].
 *
 * ENTITIES owns detection and publishes it on exactly one channel:
 *   `ai:stealthState { level, meter }`
 * where `level` is one of the four states and `meter` is the 0..1 ramp toward
 * being seen (CONTRACTS.md §4). No probing, no polling.
 *
 * Typography carries the label — wide tracking, bracketed — and the meter
 * underneath fills as something closes in, so the step from CAUTION to DANGER
 * is something you feel coming rather than something that happens to you.
 */

const STATES = {
  hidden:   { label: 'HIDDEN',   cls: 'hidden-s' },
  caution:  { label: 'CAUTION',  cls: 'caution' },
  danger:   { label: 'DANGER',   cls: 'danger' },
  detected: { label: 'DETECTED', cls: 'detected' },
};

export class Stealth {
  constructor(parent, ctx) {
    this.ctx = ctx;
    this.node = el('div', 'atf-stealth', parent);
    this.node.innerHTML = '<em>[</em><b></b><em>]</em>';
    this.textNode = this.node.querySelector('b');
    this.textNode.style.fontWeight = '400';
    this.meterFill = el('i', null, el('div', 'atf-stealth-meter', this.node));

    this._state = null;
    this._meter = 0;
    this._meterShown = -1;

    this._offs = [
      ctx.bus.on('ai:stealthState', (p) => this.set(p?.level, p?.meter)),
      ctx.bus.on('player:died', () => this.set(null)),
    ];
  }

  /**
   * @param {'hidden'|'caution'|'danger'|'detected'|null} level
   * @param {number} [meter] 0..1 ramp toward detection
   */
  set(level, meter) {
    if (Number.isFinite(meter)) this._meter = clamp01(meter);

    const next = level && STATES[level] ? level : null;
    if (next === this._state) return;
    this._state = next;

    if (!next) {
      this.node.className = 'atf-stealth';
      this._meter = 0;
      return;
    }
    const s = STATES[next];
    this.textNode.textContent = s.label;
    this.node.className = `atf-stealth show ${s.cls}`;
    if (next === 'detected') {
      this._meter = 1;
      replay(this.node, 'detected');
    }
  }

  update(ctx, now, dt) {
    if (!this._state) return;
    // Smooth the ramp so the bar reads as pressure building rather than as a
    // stepped value snapping at whatever rate ENTITIES happens to publish.
    const from = this._meterShown < 0 ? this._meter : this._meterShown;
    const shown = approach(from, this._meter, 9, dt);
    const q = Math.round(shown * 60) / 60;
    if (q !== this._meterShown) {
      this._meterShown = q;
      this.meterFill.style.transform = `scaleX(${q.toFixed(3)})`;
    }
  }

  dispose() {
    for (const off of this._offs) off?.();
  }
}

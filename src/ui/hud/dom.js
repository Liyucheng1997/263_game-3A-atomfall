/**
 * Tiny DOM/SVG helpers plus the two primitives every HUD widget is built from:
 * `Text` (a write-only-on-change text node) and `SegBar` (a segmented block bar).
 *
 * The HUD runs every frame, so the rule throughout this module is: *never touch
 * the DOM unless the value actually changed*, and never force the browser to
 * resolve layout or style synchronously — see `replay()` below.
 */

const SVGNS = 'http://www.w3.org/2000/svg';

export function el(tag, cls, parent, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  if (parent) parent.appendChild(n);
  return n;
}

export function svg(tag, attrs, parent) {
  const n = document.createElementNS(SVGNS, tag);
  if (attrs) for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;

/** Frame-rate independent exponential approach. */
export const approach = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

/** Wrap degrees into (-180, 180]. */
export function wrapDeg(d) {
  d = ((d + 180) % 360 + 360) % 360 - 180;
  return d;
}

/** Wrap degrees into [0, 360). */
export function wrap360(d) {
  return ((d % 360) + 360) % 360;
}

/** A text node that only writes through when its value changes. */
export class Text {
  constructor(node) {
    this.node = node;
    this._v = undefined;
  }
  set(v) {
    if (v === this._v) return false;
    this._v = v;
    this.node.textContent = v;
    return true;
  }
}

/** A class-flag that only writes through when it flips. */
export class Flag {
  constructor(node, cls) {
    this.node = node;
    this.cls = cls;
    this._on = false;
  }
  set(on) {
    on = !!on;
    if (on === this._on) return false;
    this._on = on;
    this.node.classList.toggle(this.cls, on);
    return true;
  }
}

/**
 * Segmented block bar. Fallout bars are discrete cells, never a smooth fill —
 * they read faster at a glance and they are period-correct.
 *
 * Segments that were just *lost* stay lit in red for a beat (`ghost`) so a hit
 * is legible even when you were not looking at the bar.
 */
export class SegBar {
  constructor(parent, count, cls = '') {
    this.root = el('div', `atf-seg${cls ? ' ' + cls : ''}`, parent);
    this.count = count;
    this.cells = new Array(count);
    for (let i = 0; i < count; i++) this.cells[i] = el('i', null, this.root);
    this._n = -1;
    this._ghostFrom = -1;
    this._ghostTo = -1;
    this._ghostEnd = 0;
    this.ghostMs = 0.42;
  }

  /** @param {number} ratio 0..1 @param {number} now seconds (rawDt clock) */
  set(ratio, now = 0) {
    const n = clamp(Math.round(ratio * this.count), 0, this.count);
    if (this._n < 0) {
      for (let i = 0; i < this.count; i++) this.cells[i].className = i < n ? 'on' : '';
      this._n = n;
      return;
    }
    if (n === this._n) return;
    const prev = this._n;
    this._n = n;
    if (n > prev) {
      for (let i = prev; i < n; i++) this.cells[i].className = 'on';
    } else {
      for (let i = n; i < prev; i++) this.cells[i].className = 'gh';
      this._ghostFrom = this._ghostFrom < 0 ? n : Math.min(this._ghostFrom, n);
      this._ghostTo = Math.max(this._ghostTo, prev);
      this._ghostEnd = now + this.ghostMs;
    }
  }

  tick(now) {
    if (this._ghostFrom < 0 || now < this._ghostEnd) return;
    for (let i = this._ghostFrom; i < this._ghostTo; i++) {
      if (i >= this._n) this.cells[i].className = '';
    }
    this._ghostFrom = this._ghostTo = -1;
  }

  /** Toggle a modifier class on the bar (crit / warn / regen). */
  mode(cls, on) {
    this.root.classList.toggle(cls, !!on);
  }
}

/**
 * Restart a CSS animation, for free.
 *
 * Both usual tricks synchronously resolve the *whole document*: `void
 * node.offsetWidth` forces layout, `node.getAnimations()` forces style. In a
 * page this size either costs tens of milliseconds, and with hitmarkers firing
 * once per bullet that measured as a 57ms HUD frame spike.
 *
 * Instead, every replayable animation is declared twice under `-a` and `-b`
 * names generated from one body (see ONESHOT in style.js). Toggling `atf-alt`
 * swaps which name the rule selects; changing `animation-name` is itself a
 * restart, and the browser resolves it during its own next style pass. No DOM
 * read, no forced layout, no forced style flush.
 */
export function replay(node, cls) {
  node.classList.toggle('atf-alt');
  node.classList.add(cls);
}

/** Format seconds as M:SS (status effect timers). */
export function mmss(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const m = Math.floor(sec / 60);
  return `${m}:${String(sec % 60).padStart(2, '0')}`;
}

/** Format seconds as HH:MM:SS (death screen). */
export function hhmmss(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

/** Dot-leader row used on the death screen — very period, very cheap. */
export function leader(label, value, width = 34) {
  const dots = Math.max(2, width - label.length - String(value).length);
  return `${label} ${'.'.repeat(dots)} ${value}`;
}

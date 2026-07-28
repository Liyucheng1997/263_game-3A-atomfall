import { el, replay } from './dom.js';

/**
 * Teletype notifications (upper left), dialogue/radio subtitles (bottom
 * centre) and the location-discovered banner.
 *
 * Toasts print character by character with a tick from AUDIO, because a line
 * that simply appears reads as a web notification and a line that *types*
 * reads as a machine talking to you.
 */

/** Kind → CSS-drawn glyph (see style.js `.atf-toast.k-* i::before`). */
const KINDS = new Set(['info', 'xp', 'quest', 'discovery', 'warning', 'danger', 'item']);

const MAX_VISIBLE = 5;
const HOLD = 4.4;      // seconds a finished line stays up
const FADE = 0.4;

export class Notifications {
  constructor(host, centreHost, ctx) {
    this.ctx = ctx;
    this.host = host;
    this._now = 0;

    /** @type {Array<object>} */
    this.live = [];
    this.queue = [];
    this._tickAt = 0;

    // ---- subtitles -------------------------------------------------------
    this.sub = el('div', 'atf-sub', centreHost);
    this.subSpeaker = el('b', null, this.sub);
    this.subText = el('span', null, this.sub);
    this._subUntil = 0;
    this._subOn = false;
    this.subQueue = [];

    // ---- discovery banner -------------------------------------------------
    this.banner = el('div', 'atf-banner', null);
    el('div', 'kicker', this.banner, 'LOCATION DISCOVERED');
    el('div', 'atf-rule', this.banner);
    this.bannerName = el('div', 'name', this.banner);
    el('div', 'atf-rule', this.banner);
  }

  /** The banner lives on the root, not in the top-left column. */
  attachBanner(root) {
    root.appendChild(this.banner);
  }

  // -------------------------------------------------------------- toasts

  notify(text, kind = 'info', opts = {}) {
    if (text === undefined || text === null) return;
    const line = String(text).trim();
    if (!line) return;
    const k = KINDS.has(kind) ? kind : 'info';
    const item = {
      text: line.toUpperCase(),
      kind: k,
      strike: !!(opts.completed ?? opts.done),
      shown: 0,
      state: 'typing',
      until: 0,
      node: null,
      span: null,
    };
    if (this.live.length >= MAX_VISIBLE) this.queue.push(item);
    else this._mount(item);
  }

  _mount(item) {
    const node = el('div', `atf-toast k-${item.kind}`, this.host);
    el('i', null, node);
    item.span = el('span', null, node);
    item.node = node;
    // Long lines still finish inside a second — the tick is flavour, not a wait.
    item.rate = Math.max(38, item.text.length / 0.85);
    this.live.push(item);
  }

  // ------------------------------------------------------------- subtitles

  showSubtitle(text, ms = 3200, speaker = '') {
    if (!text) { this._hideSub(); return; }
    this.subQueue.push({ text: String(text), ms: Math.max(600, ms | 0), speaker: String(speaker || '') });
    if (!this._subOn) this._nextSub();
  }

  _nextSub() {
    const s = this.subQueue.shift();
    if (!s) { this._hideSub(); return; }
    this.subSpeaker.textContent = s.speaker.toUpperCase();
    this.subSpeaker.style.display = s.speaker ? '' : 'none';
    this.subText.textContent = s.text;
    this.sub.classList.add('on');
    this._subOn = true;
    this._subUntil = this._now + s.ms / 1000;
  }

  _hideSub() {
    this.sub.classList.remove('on');
    this._subOn = false;
  }

  // -------------------------------------------------------------- discovery

  showDiscovery(label) {
    this.bannerName.textContent = String(label ?? 'UNKNOWN SITE').toUpperCase();
    replay(this.banner, 'on');
  }

  // ----------------------------------------------------------------- update

  update(ctx, now, dt) {
    this._now = now;

    // ---- typewriter -----------------------------------------------------
    let ticked = false;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const t = this.live[i];
      if (t.state === 'typing') {
        const before = Math.floor(t.shown);
        t.shown = Math.min(t.text.length, t.shown + t.rate * dt);
        const after = Math.floor(t.shown);
        if (after !== before) {
          t.span.textContent = t.text.slice(0, after);
          if (!ticked && after % 3 === 0 && now - this._tickAt > 0.035) {
            ticked = true;
            this._tickAt = now;
            this._tick();
          }
        }
        if (t.shown >= t.text.length) {
          t.state = 'hold';
          t.until = now + HOLD;
          t.node.classList.add('done');
          if (t.strike) t.node.classList.add('strike');
        }
      } else if (t.state === 'hold') {
        if (now >= t.until) {
          t.state = 'out';
          t.until = now + FADE;
          t.node.classList.add('out');
        }
      } else if (now >= t.until) {
        t.node.remove();
        this.live.splice(i, 1);
      }
    }
    while (this.live.length < MAX_VISIBLE && this.queue.length) this._mount(this.queue.shift());

    // ---- subtitles ------------------------------------------------------
    if (this._subOn && now >= this._subUntil) {
      if (this.subQueue.length) this._nextSub();
      else this._hideSub();
    }
  }

  _tick() {
    const audio = this.ctx.get('audio');
    if (!audio?.play) return;
    try { audio.play('ui_type', { volume: 0.18 }); } catch { /* AUDIO not ready */ }
  }
}

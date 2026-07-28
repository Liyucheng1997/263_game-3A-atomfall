import { LAYOUT } from '../Layout.js';

/**
 * RADIO — station list, a tuning dial the physical knob drives, and a signal
 * trace that actually moves.
 *
 * AUDIO's contract only exposes `on/off/next/isOn`, so station *selection* is
 * implemented by stepping `next()` until our index matches. If AUDIO later
 * exposes a station list we adopt it; until then these invented broadcasters
 * stand in, and the tab still does something audible.
 */
const FALLBACK_STATIONS = [
  { id: 'wasteland', freq: 89.3, name: 'WASTELAND WIRELESS', desc: 'Twelve records, one deranged host, and the weather when he remembers.' },
  { id: 'classical', freq: 94.1, name: 'VALCORP CLASSICAL', desc: 'Automated broadcast from an emergency transmitter nobody switched off.' },
  { id: 'enclave', freq: 99.5, name: 'FEDERAL EMERGENCY NET', desc: 'Recorded address on a fourteen-minute loop. Reassuring, in the way a locked door is reassuring.' },
  { id: 'distress', freq: 104.7, name: 'UNIDENTIFIED DISTRESS', desc: 'Repeating five-tone sequence and a voice counting backwards. Origin unresolved.' },
  { id: 'relay', freq: 108.0, name: 'RELAY BEACON 12', desc: 'Carrier only. Something is still powering the mast.' },
];

export class RadioScreen {
  constructor(ctx, host) {
    this.ctx = ctx;
    this.host = host;
    this.subTabs = [];
    this.visibleRows = 8;
    this.tuned = -1;
    this._trace = new Float32Array(96);
  }

  get radio() { return this.ctx.get('audio')?.radio; }

  get stations() {
    const audio = this.ctx.get('audio');
    const list = audio?.radio?.stations;
    if (Array.isArray(list) && list.length) {
      return list.map((s, i) => (typeof s === 'string'
        ? { id: s, name: s.toUpperCase(), freq: 88 + i * 4.2, desc: '' }
        : { id: s.id ?? `st${i}`, name: (s.name ?? s.id ?? '').toUpperCase(), freq: s.freq ?? 88 + i * 4.2, desc: s.desc ?? '' }));
    }
    return FALLBACK_STATIONS;
  }

  count() { return this.stations.length; }

  draw(pc, api) {
    const list = this.stations;
    const sel = Math.max(0, Math.min(api.sel, list.length - 1));
    const on = this.radio?.isOn?.() ?? this.tuned >= 0;

    // ------------------------------------------------------------- dial
    const dx = LAYOUT.padX + 20;
    const dy = LAYOUT.bodyY + 20;
    const dw = LAYOUT.W - (LAYOUT.padX + 20) * 2;

    pc.frame(dx, dy, dw, 96, 0.5, 2);
    pc.text('FREQUENCY  MC/S', dx + 14, dy + 10, { alpha: 0.5, font: pc.tiny });

    const f0 = 87, f1 = 109;
    const fx = (f) => dx + 20 + ((f - f0) / (f1 - f0)) * (dw - 40);
    pc.hline(dy + 62, dx + 20, dx + dw - 20, 0.6, 2);
    for (let f = 88; f <= 108; f += 1) {
      const major = f % 2 === 0;
      pc.vline(fx(f), dy + 62 - (major ? 14 : 8), dy + 62, major ? 0.7 : 0.35, 2);
      if (f % 4 === 0) pc.text(String(f), fx(f) - 12, dy + 68, { alpha: 0.5, font: pc.tiny });
    }
    // Station pips on the dial
    for (const s of list) {
      pc.fill(fx(s.freq) - 2, dy + 20, 4, 12, 0.8);
    }
    // The needle follows the physical tuning knob.
    const nf = list[sel].freq;
    pc.vline(fx(nf), dy + 14, dy + 78, 1, 3);
    pc.poly([fx(nf) - 7, dy + 14, fx(nf) + 7, dy + 14, fx(nf), dy + 24], { level: 1, close: true, fill: true });

    // ------------------------------------------------------------- list
    const lx = LAYOUT.padX + 20;
    let ly = dy + 128;
    pc.text('RECEIVABLE STATIONS', lx, ly, { alpha: 0.5, font: pc.tiny });
    ly += 26;
    list.forEach((s, i) => {
      const rowY = ly + i * 38;
      const live = on && this.tuned === i;
      const label = `${s.freq.toFixed(1).padStart(5)}  ${s.name}`.slice(0, 40);
      if (i === sel) pc.textInverted(label, lx, rowY, { padX: 8, padY: 4, boxW: 560 });
      else pc.text(label, lx, rowY, { alpha: live ? 1 : 0.72 });
      if (live) {
        const bars = 4 + Math.floor(Math.abs(Math.sin(api.time * 6 + i)) * 4);
        for (let b = 0; b < 8; b++) pc.fill(lx + 578 + b * 7, rowY + 20 - b * 2, 5, 4 + b * 2, b < bars ? 1 : 0.2);
      }
      api.hit(lx, rowY - 4, 560, 38, { kind: 'row', index: i });
    });

    // ------------------------------------------------------------- panel
    const px = 700;
    const pw = LAYOUT.W - px - LAYOUT.padX - 6;
    const py = dy + 128;
    const ph = LAYOUT.bodyH - 160;
    pc.frame(px, py, pw, ph, 0.45, 2);
    pc.fill(px + 2, py + 2, pw - 4, 30, 0.9);
    pc.g.globalCompositeOperation = 'destination-out';
    pc.text(on ? 'RECEIVING' : 'STANDBY', px + 10, py + 7);
    pc.g.globalCompositeOperation = 'source-over';

    // Oscilloscope trace — noise when off, a modulated carrier when tuned.
    const ox = px + 12;
    const oy = py + 46;
    const ow = pw - 24;
    const oh = 96;
    pc.frame(ox, oy, ow, oh, 0.3, 2);
    const pts = [];
    for (let i = 0; i < this._trace.length; i++) {
      const t = i / (this._trace.length - 1);
      const carrier = on
        ? Math.sin(t * 26 + api.time * 8) * (0.4 + 0.35 * Math.sin(api.time * 2.1 + t * 4))
        : 0;
      const noise = (Math.sin(i * 12.9898 + Math.floor(api.time * 18) * 78.233) * 43758.5453 % 1) * (on ? 0.16 : 0.85);
      const v = carrier + noise * 0.5;
      pts.push(ox + 4 + t * (ow - 8), oy + oh / 2 - v * (oh / 2 - 6));
    }
    pc.poly(pts, { level: on ? 1 : 0.4, width: 2 });

    let ty = oy + oh + 18;
    const s = list[sel];
    pc.text(s.name.slice(0, 24), px + 12, ty, { alpha: 0.95, font: pc.tiny });
    ty += 22;
    pc.text(`${s.freq.toFixed(1)} MC/S`, px + 12, ty, { alpha: 0.6, font: pc.tiny });
    ty += 26;
    pc.dotted(ty - 8, px + 12, px + pw - 12, 0.3);
    for (const line of pc.wrap(s.desc ?? '', Math.floor((pw - 24) / pc.tiny.cellW))) {
      if (ty > py + ph - 60) break;
      pc.text(line, px + 12, ty, { alpha: 0.72, font: pc.tiny });
      ty += 18;
    }

    pc.textInverted(on && this.tuned === sel ? '[ENTER] OFF' : '[ENTER] TUNE',
      px + 12, py + ph - 32, { padX: 8, padY: 4, font: pc.tiny });

    if (!this.ctx.get('audio')) {
      pc.text('RECEIVER OFFLINE — NO AUDIO SUBSYSTEM', lx, LAYOUT.bodyY + LAYOUT.bodyH - 24, {
        alpha: 0.4, font: pc.tiny,
      });
    }
  }

  confirm(api) {
    const list = this.stations;
    const i = Math.min(api.sel, list.length - 1);
    const r = this.radio;
    if (this.tuned === i && (r?.isOn?.() ?? true)) {
      this.tuned = -1;
      r?.off?.();
      this.host.notify('RADIO OFF');
    } else {
      // Step the shared receiver forward until it lands on our index.
      if (r) {
        if (!r.isOn?.()) r.on?.();
        const steps = ((i - Math.max(0, this.tuned)) + list.length) % list.length;
        for (let k = 0; k < steps; k++) r.next?.();
      }
      this.tuned = i;
      this.host.notify(`TUNED ${list[i].freq.toFixed(1)} — ${list[i].name}`);
    }
    return true;
  }
}

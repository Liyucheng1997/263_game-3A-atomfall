import { AmChain } from './AmChain.js';
import { Band } from './Band.js';
import { Dj, STATION_NAME } from './Dj.js';
import { Patchlet } from './patchlet.js';
import { rand, pick, clamp } from '../synth/rng.js';

const MORSE = {
  a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....',
  i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.',
  q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-',
  y: '-.--', z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-',
  5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.',
};

/** Schedules a Morse string; returns the time it ends. */
function morse(engine, out, text, when, { wpm = 13, freq = 620, level = 0.16 } = {}) {
  const unit = 1.2 / wpm;
  const p = new Patchlet(engine, out);
  let t = when;
  for (const chRaw of text.toLowerCase()) {
    if (chRaw === ' ') { t += unit * 4; continue; }
    const code = MORSE[chRaw];
    if (!code) continue;
    for (const sym of code) {
      const d = sym === '.' ? unit : unit * 3;
      const o = p.osc('sine', freq, t, d + 0.02);
      const g = p.gain(0.0001);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(level, t + 0.006);
      g.gain.setValueAtTime(level, t + d - 0.006);
      g.gain.exponentialRampToValueAtTime(0.0005, t + d);
      g.gain.linearRampToValueAtTime(0, t + d + 0.01);
      o.connect(g); g.connect(out);
      t += d + unit;
    }
    t += unit * 2;
  }
  p.finish();
  return t;
}

/** The classic two-tone Emergency Broadcast attention signal. */
function attentionTone(engine, out, when, duration = 6, level = 0.13) {
  const p = new Patchlet(engine, out);
  for (const f of [853, 960]) {
    const o = p.osc('sine', f, when, duration + 0.05);
    const g = p.gain(0.0001);
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(level, when + 0.02);
    g.gain.setValueAtTime(level, when + duration - 0.05);
    g.gain.exponentialRampToValueAtTime(0.0005, when + duration);
    g.gain.linearRampToValueAtTime(0, when + duration + 0.01);
    o.connect(g); g.connect(out);
  }
  p.finish();
  return when + duration;
}

/** Slow carrier hum for dead air between EBS cycles. */
function carrierHum(engine, out, when, duration, level = 0.05) {
  const p = new Patchlet(engine, out);
  for (const [f, g] of [[110, 1], [220, 0.4], [55, 0.6]]) {
    const o = p.osc('sine', f, when, duration + 0.1);
    const gg = p.gain(0.0001);
    gg.gain.setValueAtTime(0.0001, when);
    gg.gain.linearRampToValueAtTime(level * g, when + 0.5);
    gg.gain.setValueAtTime(level * g, when + duration - 0.5);
    gg.gain.exponentialRampToValueAtTime(0.0005, when + duration);
    gg.gain.linearRampToValueAtTime(0, when + duration + 0.02);
    o.connect(gg); gg.connect(out);
  }
  p.finish();
  return when + duration;
}

const DISTRESS_LINES = [
  'This is an automated distress beacon. Our position is compromised.',
  'We have wounded. We have no water. Repeat, we have no water.',
  'If anyone receives this transmission, the door code is seven four seven four.',
  'We are sealing the inner hatch. God help whoever opens it.',
  'This message will repeat.',
];

const NUMBERS_PREAMBLE = [
  'Attention. Attention. Message follows.',
  'Group count fourteen. Message begins.',
];

/**
 * The radio.
 *
 * Three stations on one receiver: a music station with a live DJ, a looping
 * emergency broadcast, and a distress beacon anchored to a real place on the
 * map. Everything goes through one shared AM chain so they all sound like the
 * same tired speaker.
 */
export class RadioSystem {
  constructor(engine, ctx) {
    this.engine = engine;
    this.ctx = ctx;
    this.built = false;
    this._on = false;
    this.index = 0;
    /**
     * `name`/`desc`/numeric `freq` are what PIPBOY's RadioScreen reads for its
     * dial; `label`/`blurb` are kept for anything already using them.
     */
    this.stations = [
      {
        id: 'atom-radio', freq: 101.5, quality: 0.85,
        name: `${STATION_NAME} 101.5`, label: `${STATION_NAME} 101.5`,
        desc: 'Rusty Rhodes, live from the Kettleman grain elevator. Records, and the news whether you want it.',
        blurb: 'The voice of the valley.',
      },
      {
        id: 'emergency', freq: 92.7, quality: 0.45,
        name: 'EMERGENCY BROADCAST 92.7', label: 'EMERGENCY BROADCAST 92.7',
        desc: 'Attention signal, callsign in Morse, then five-figure groups. Nobody is listening on the other end.',
        blurb: 'Automated. Two hundred years of it.',
      },
      {
        id: 'distress', freq: 88.7, quality: 0.2,
        name: 'UNKNOWN BEACON 88.7', label: 'UNKNOWN BEACON 88.7',
        desc: 'S O S, and a recording of somebody who sealed a door behind them. Triangulates to a real place on the map.',
        blurb: 'A signal from somewhere out there.',
      },
    ];
    this._state = null;
    this._tuning = 0;
    this._announced = new Set();
  }

  build() {
    if (this.built || !this.engine.ready) return false;
    const ac = this.engine.ac;
    this.pre = ac.createGain();
    this.pre.gain.value = 1;
    this.chain = new AmChain(this.engine, this.engine.bus('radio'));
    this.pre.connect(this.chain.input);
    this.chain.output.gain.value = 0;      // silent until switched on
    this.band = new Band(this.engine, this.pre);
    this.dj = new Dj(this.engine, this.ctx, this.pre);
    this.built = true;
    return true;
  }

  // ------------------------------------------------------------------ control

  isOn() { return this._on; }

  currentStation() { return this.stations[this.index]; }

  /** Index of the tuned station, or -1 when the set is off. */
  stationIndex() { return this._on ? this.index : -1; }

  on() {
    if (!this.built && !this.build()) return false;
    if (this._on) return true;
    this._on = true;
    const t = this.engine.now();
    this.chain.output.gain.cancelScheduledValues(t);
    this.chain.output.gain.setTargetAtTime(1, t, 0.15);
    this._tuneIn(true);
    this._notify(`RADIO: ${this.currentStation().label}`);
    return true;
  }

  off() {
    if (!this._on) return;
    this._on = false;
    const t = this.engine.now();
    if (this.chain) this.chain.output.gain.setTargetAtTime(0.0001, t, 0.12);
    this._teardownStation();
    this._notify('RADIO OFF');
  }

  toggle() {
    if (this._on) this.off(); else this.on();
    return this._on;
  }

  next() { this._select((this.index + 1) % this.stations.length); }
  prev() { this._select((this.index - 1 + this.stations.length) % this.stations.length); }

  select(idOrIndex) {
    if (typeof idOrIndex === 'number') return this._select(clamp(idOrIndex, 0, this.stations.length - 1));
    const i = this.stations.findIndex((s) => s.id === idOrIndex);
    if (i >= 0) this._select(i);
  }

  _select(i) {
    if (!this.built && !this.build()) return;
    if (i === this.index && this._state) return;
    this.index = i;
    this._teardownStation();
    if (this._on) {
      this._sweep();
      this._tuneIn(false);
      this._notify(`RADIO: ${this.currentStation().label}`);
    }
  }

  _notify(text) {
    if (this.ctx && this.ctx.bus) this.ctx.bus.emit('ui:notify', { text, kind: 'radio' });
  }

  /** Dial noise: a heterodyne whistle sliding across the band. */
  _sweep() {
    const p = new Patchlet(this.engine, this.pre);
    const t = this.engine.now();
    const dur = 0.55;
    const o = p.osc('sine', 2400, t, dur + 0.05);
    o.frequency.setValueAtTime(rand(2200, 3400), t);
    o.frequency.exponentialRampToValueAtTime(rand(500, 900), t + dur);
    const g = p.gain(0.0001);
    p.env(g.gain, t, 0.09, 0.02, dur);
    o.connect(g); g.connect(this.pre);
    const n = p.noise('white', t, dur + 0.05);
    const bp = p.filter('bandpass', 1400, 1.2);
    const ng = p.gain(0.0001);
    p.env(ng.gain, t, 0.16, 0.01, dur);
    n.connect(bp); bp.connect(ng); ng.connect(this.pre);
    p.finish();
    if (this.chain) {
      this.chain.fade.gain.cancelScheduledValues(t);
      this.chain.fade.gain.setValueAtTime(0.05, t);
      this.chain.fade.gain.setTargetAtTime(1, t + dur * 0.8, 0.2);
    }
  }

  _tuneIn(immediate) {
    const s = this.currentStation();
    this.chain.setQuality(s.quality);
    this.chain.setTuned(1, immediate ? 0.2 : 0.35);
    const now = this.engine.now();
    this._state = { id: s.id, phase: 'start', next: now + (immediate ? 0.35 : 0.9), lastTrack: null, lines: [], step: 0 };
  }

  _teardownStation() {
    if (this.band) this.band.panic();
    if (this.dj) this.dj.cancel();
    if (this._patch) { this._patch.kill(); this._patch = null; }
    this._state = null;
  }

  // ------------------------------------------------------------------- update

  update(dt) {
    if (!this.built || !this._on || !this.engine.ready) return;
    this.chain.update(dt);
    const now = this.engine.now();
    const st = this._state;
    if (!st) return;

    switch (st.id) {
      case 'atom-radio': this._updateMusicStation(st, now); break;
      case 'emergency': this._updateEmergency(st, now); break;
      case 'distress': this._updateDistress(st, now); break;
      default: break;
    }
  }

  // --------------------------------------------------------- station: music

  _updateMusicStation(st, now) {
    this.band.update(now, 0.9);

    if (st.phase === 'start') {
      if (now < st.next) return;
      st.phase = 'break';
      const track = this.band.prepare();
      st.pending = track;
      st.lines = this.dj.buildSegment(track, st.lastTrack);
      st.step = 0;
      st.next = now;
      return;
    }

    if (st.phase === 'break') {
      if (this.dj.speaking || now < st.next) return;
      if (st.step >= st.lines.length) {
        st.phase = 'playing';
        this.band.begin(now + 0.4);
        st.next = now + this.band.track.seconds;
        return;
      }
      const line = st.lines[st.step++];
      const est = this.dj.speak(line, () => { st.next = this.engine.now() + rand(0.25, 0.6); });
      st.next = now + est + 0.4;
      return;
    }

    if (st.phase === 'playing') {
      if (this.band.isPlaying()) return;
      st.lastTrack = this.band.track;
      st.phase = 'break';
      const track = this.band.prepare();
      st.pending = track;
      st.lines = this.dj.buildSegment(track, st.lastTrack);
      st.step = 0;
      st.next = now + 0.6;
    }
  }

  // ----------------------------------------------------- station: emergency

  _updateEmergency(st, now) {
    if (now < st.next) return;
    const out = this.pre;
    switch (st.phase) {
      case 'start':
      case 'tone': {
        st.next = attentionTone(this.engine, out, now + 0.1, 5.5) + 0.5;
        st.phase = 'ident';
        this._subtitle('AUTOMATED EMERGENCY BROADCAST SYSTEM — THIS IS NOT A TEST', 5500);
        break;
      }
      case 'ident': {
        st.next = morse(this.engine, out, 'ebs ebs de kt7 kt7', now + 0.2, { wpm: 15, freq: 660 }) + 0.6;
        st.phase = 'message';
        this._subtitle('— · · · —   E B S   D E   K T 7', 6000);
        break;
      }
      case 'message': {
        const text = pick(NUMBERS_PREAMBLE);
        const groups = [];
        for (let i = 0; i < 4; i++) {
          let g = '';
          for (let k = 0; k < 5; k++) g += Math.floor(Math.random() * 10);
          groups.push(g.split('').join(' '));
        }
        const full = `${text} ${groups.join('.  ')}. Message ends.`;
        const est = this.dj.speak(full, null);
        st.next = now + est + 1.2;
        st.phase = 'deadair';
        break;
      }
      case 'deadair':
      default: {
        const d = rand(7, 13);
        carrierHum(this.engine, out, now, d);
        this._subtitle('', 1);
        st.next = now + d;
        st.phase = 'tone';
        break;
      }
    }
  }

  // ------------------------------------------------------ station: distress

  _updateDistress(st, now) {
    if (now < st.next) return;
    const out = this.pre;

    if (!st.place) {
      st.place = this._pickLandmark();
      if (st.place && !this._announced.has(st.place.id)) {
        this._announced.add(st.place.id);
        this._notify(`BEACON TRIANGULATED: ${String(st.place.label || st.place.id).toUpperCase()}`);
        this._addCompassMarker(st.place);
      }
    }

    switch (st.phase) {
      case 'start':
      case 'sos': {
        st.next = morse(this.engine, out, 'sos sos sos', now + 0.2, { wpm: 11, freq: 580, level: 0.18 }) + 0.8;
        st.phase = 'voice';
        st.line = 0;
        this._subtitle('· · ·   — — —   · · ·', 7000);
        break;
      }
      case 'voice': {
        const where = st.place ? String(st.place.label || st.place.id) : 'grid reference unknown';
        const lines = [`This is a recorded message from ${where}.`, ...DISTRESS_LINES];
        if (st.line >= lines.length) {
          st.phase = 'silence';
          st.next = now + rand(4, 8);
          break;
        }
        const est = this.dj.speak(lines[st.line++], null);
        st.next = now + est + rand(0.5, 1.4);
        break;
      }
      case 'silence':
      default: {
        carrierHum(this.engine, out, now, 5, 0.03);
        this._subtitle('', 1);
        st.next = now + rand(5, 9);
        st.phase = 'sos';
        break;
      }
    }
  }

  _pickLandmark() {
    const world = this.ctx && this.ctx.get && this.ctx.get('world');
    const marks = world && world.landmarks;
    if (marks && marks.length) return marks[Math.floor(Math.random() * marks.length)];
    return { id: 'unknown-beacon', label: 'Sector 7, Kettleman Flats', position: null };
  }

  _addCompassMarker(place) {
    try {
      const hud = this.ctx && this.ctx.get && this.ctx.get('hud');
      if (hud && hud.compass && hud.compass.addMarker && place.position) {
        hud.compass.addMarker({ id: `beacon:${place.id}`, position: place.position, label: 'BEACON', kind: 'quest' });
      }
    } catch { /* HUD is optional */ }
  }

  _subtitle(text, ms) {
    if (this.ctx && this.ctx.bus && text) this.ctx.bus.emit('ui:subtitle', { text, ms });
  }

  dispose() {
    this._teardownStation();
    if (this.dj) this.dj.dispose();
    if (this.chain) this.chain.dispose();
    try { if (this.pre) this.pre.disconnect(); } catch { /* ignore */ }
    this.built = false;
  }
}

import { Patchlet } from './patchlet.js';
import { FORMS, expandForm, chordAtBeat, chordTones, voicing, scaleTones, snap } from './theory.js';
import { mtof, mulberry32, clamp } from '../synth/rng.js';

const TITLES = [
  'Moon Over the Crater', 'Geiger County Blues', 'Ration Card Rag',
  'Sixty-Cycle Sweetheart', 'Cobalt Skies', 'Rust on My Corvaire',
  'I\'ll Be Home Before the Sirens', 'Bottlecap Boogie', 'Two-Headed Heart',
  'Slow Dance at the Shelter Door', 'Chrome Fin Serenade', 'Dust in the Percolator',
  'A Kiss Before the All-Clear', 'Nobody Waltzes Anymore', 'Tailfin Twilight',
];

const ARTISTS = [
  'Dottie Vance & Her Fallout Four', 'The Chrome Fin Five', 'Lonnie Cassidy',
  'Marlene Duquesne', 'The Atomic Aces', 'The Buddy Kirk Orchestra',
  'Sal Riviera and the Vault-Tones', 'Peggy Nettle', 'The Red Comet Ramblers',
];

/** Melody rhythm cells, in eighth-note slots: [position, length]. */
const CELLS = [
  [[0, 2], [2, 1], [3, 1], [4, 2], [6, 2]],
  [[0, 1], [1, 1], [2, 2], [4, 1], [5, 1], [6, 2]],
  [[2, 1], [3, 1], [4, 2], [6, 2]],
  [[0, 4], [4, 4]],
  [[0, 2], [4, 2], [6, 2]],
  [[1, 1], [2, 2], [4, 1], [6, 2]],
  [[0, 8]],
  [[3, 1], [4, 3], [7, 1]],
  [],
  [],
];

/**
 * The band.
 *
 * A lookahead sequencer that renders one bar at a time into raw Web Audio
 * nodes. Every instrument is a synthesiser patch pretending to be an
 * acoustic one:
 *
 *   upright bass  triangle with a pitch drop and a finger click
 *   brushed kit   band-limited noise: a swish, a ride with metal modes, a chick
 *   piano         five inharmonic partials plus a hammer transient
 *   muted trumpet sawtooth through a harmon-mute resonance, with a scoop
 *   crooner       formant-filtered saw with portamento and late vibrato
 *
 * Through the AM chain none of them has to survive close inspection — a 3.5kHz
 * lowpass and a lot of compression is a very forgiving place to be a synth.
 */
export class Band {
  constructor(engine, out) {
    this.engine = engine;
    this.out = out;
    this.playing = false;
    this.bar = 0;
    this.nextBarTime = 0;
    this.track = null;
    this._rnd = Math.random;
    this._live = [];
  }

  isPlaying() { return this.playing; }

  /** Build a track without starting it, so the DJ can announce it first. */
  prepare(seed = (Math.random() * 1e9) | 0) {
    const rnd = mulberry32(seed);
    this._rnd = rnd;
    const form = FORMS[Math.floor(rnd() * FORMS.length)];
    const expanded = expandForm(form);
    const bpm = form.tempo[0] + rnd() * (form.tempo[1] - form.tempo[0]);
    const key = 53 + Math.floor(rnd() * 7) - 3; // F-ish, the horn keys
    const choruses = form.bars.length > 16 ? 2 : form.bars.length > 12 ? 2 : 3;
    const introBars = 4;
    const outroBars = 2;
    const totalBars = introBars + form.bars.length * choruses + outroBars;

    this.track = {
      seed, form, expanded, bpm, key, choruses, introBars, outroBars, totalBars,
      swing: form.feel === 'ballad' ? 0.6 : 0.635 + rnd() * 0.025,
      beat: 60 / bpm,
      title: TITLES[Math.floor(rnd() * TITLES.length)],
      artist: ARTISTS[Math.floor(rnd() * ARTISTS.length)],
      seconds: totalBars * 4 * (60 / bpm),
      vocalFirst: rnd() < 0.55,
      vowelIdx: 0,
    };
    return this.track;
  }

  /** Start the prepared track (preparing one first if needed). */
  begin(when) {
    if (!this.track) this.prepare();
    this.bar = 0;
    this.melodyNote = this.track.key + 19;
    this._prevVox = 0;
    this.nextBarTime = when;
    this.playing = true;
    this.endsAt = when + this.track.seconds;
    return this.track;
  }

  startTrack(when, seed) {
    this.prepare(seed);
    return this.begin(when);
  }

  stop(when = 0) {
    this.playing = false;
    void when;
  }

  /** Immediately silence everything (station change). */
  panic() {
    this.playing = false;
    for (const p of this._live) p.kill();
    this._live.length = 0;
  }

  update(now, lookahead = 0.8) {
    if (!this.playing || !this.track) return;
    let guard = 0;
    while (this.nextBarTime < now + lookahead && guard++ < 8) {
      if (this.bar >= this.track.totalBars) { this.playing = false; break; }
      this._renderBar(this.bar, this.nextBarTime);
      this.nextBarTime += this.track.beat * 4;
      this.bar++;
    }
    // prune dead patchlets
    if (this._live.length > 64) this._live.splice(0, this._live.length - 64);
  }

  // ------------------------------------------------------------------ arrange

  _renderBar(bar, t0) {
    const tr = this.track;
    const rnd = this._rnd;
    const beat = tr.beat;
    const formLen = tr.form.bars.length;

    const isIntro = bar < tr.introBars;
    const isOutro = bar >= tr.totalBars - tr.outroBars;
    const posInForm = isIntro ? bar % formLen : (bar - tr.introBars) % formLen;
    const chorus = isIntro ? -1 : Math.floor((bar - tr.introBars) / formLen);

    const beatBase = isIntro
      ? (tr.expanded.totalBeats - (tr.introBars - bar) * 4)
      : posInForm * 4;

    // --- rhythm section
    for (let b = 0; b < 4; b++) {
      const bt = t0 + b * beat;
      const ch = chordAtBeat(tr.expanded, beatBase + b);
      // walking bass: root on 1, chord tone on 3, approach into the next bar
      const next = chordAtBeat(tr.expanded, beatBase + b + 1);
      const midi = this._walk(b, ch, next, tr.key);
      this._bass(bt, midi, beat * (isOutro && b > 0 ? 2.4 : 0.92), isIntro ? 0.5 : 0.62);

      if (!isOutro) {
        this._swish(bt, beat * 0.9, 0.1 + (b % 2 ? 0.02 : 0.05));
        this._ride(bt, b === 0 ? 0.19 : 0.15);
        if (b === 1 || b === 3) {
          this._ride(t0 + (b + tr.swing) * beat, 0.11);
          this._hat(bt, 0.11);
        }
        if (b === 0 && rnd() < 0.5) this._kick(bt, 0.16);
      } else if (b === 0) {
        this._crash(t0, 0.22);
      }
    }

    // --- piano comping: Charleston-ish, never on every beat
    if (!isOutro) {
      const hits = isIntro
        ? [[0, 1.6], [3, 1.2]]
        : rnd() < 0.5 ? [[0, 1.1], [3, 1.4]] : rnd() < 0.5 ? [[2, 1.3], [6, 1.5]] : [[1, 1.2], [4, 1.8]];
      for (const [p, len] of hits) {
        const bt = this._eighth(t0, p);
        const ch = chordAtBeat(tr.expanded, beatBase + Math.floor(p / 2));
        this._piano(bt, voicing(tr.key, ch), beat * len, isIntro ? 0.16 : 0.12);
      }
    } else {
      const ch = chordAtBeat(tr.expanded, beatBase);
      this._piano(t0, voicing(tr.key, ch), beat * 5, 0.16);
    }

    // --- lead
    if (isIntro || isOutro) return;
    const vocalChorus = tr.vocalFirst ? chorus % 2 === 0 : chorus % 2 === 1;
    const restBar = posInForm % 8 === 7 && rnd() < 0.5;
    if (restBar) return;

    const cell = CELLS[Math.floor(rnd() * CELLS.length)];
    for (const [p, len] of cell) {
      const bt = this._eighth(t0, p);
      const ch = chordAtBeat(tr.expanded, beatBase + Math.floor(p / 2));
      const strong = p % 2 === 0;
      const pool = strong ? chordTones(tr.key, ch) : scaleTones(tr.key, ch);
      const drift = Math.round((rnd() - 0.5) * 7);
      let target = clamp(this.melodyNote + drift, tr.key + 4, tr.key + 22);
      target = snap(target, pool);
      this.melodyNote = target;
      const dur = this._eighth(t0, p + len) - bt;
      if (vocalChorus) this._vox(bt, target, dur * 0.94, 0.14);
      else this._trumpet(bt, target, dur * 0.92, 0.13);
    }
  }

  _walk(beatIndex, ch, next, key) {
    const tones = chordTones(key, ch);
    const bassOct = -24;
    if (beatIndex === 0) return tones[0] + bassOct;
    if (beatIndex === 2) return tones[2] + bassOct;
    if (beatIndex === 3) {
      const targetRoot = chordTones(key, next)[0] + bassOct;
      return targetRoot + (this._rnd() < 0.5 ? -1 : 1);
    }
    return tones[Math.floor(this._rnd() * tones.length)] + bassOct;
  }

  _eighth(t0, p) {
    const beat = this.track.beat;
    return t0 + Math.floor(p / 2) * beat + (p % 2 ? this.track.swing * beat : 0);
  }

  _track(p) {
    this._live.push(p);
    p.finish();
  }

  // -------------------------------------------------------------- instruments

  _bass(t, midi, dur, level) {
    const p = new Patchlet(this.engine, this.out);
    const f = mtof(midi);
    const out = p.gain(0.0001);
    p.env(out.gain, t, level, 0.01, dur * 1.5);

    const o1 = p.osc('triangle', f, t, dur * 1.6);
    o1.frequency.setValueAtTime(f * 1.07, t);
    o1.frequency.exponentialRampToValueAtTime(f, t + 0.045);
    const lp = p.filter('lowpass', 300, 1.5);
    o1.connect(lp); lp.connect(out);

    const o2 = p.osc('sine', f, t, dur * 1.6);
    const g2 = p.gain(0.55);
    o2.connect(g2); g2.connect(out);

    // finger on the string
    const n = p.noise('white', t, 0.02);
    const nf = p.filter('bandpass', 2200, 1.4);
    const ng = p.gain(0.0001);
    p.env(ng.gain, t, level * 0.22, 0.001, 0.018);
    n.connect(nf); nf.connect(ng); ng.connect(out);

    out.connect(this.out);
    this._track(p);
  }

  _swish(t, dur, level) {
    const p = new Patchlet(this.engine, this.out);
    const n = p.noise('white', t, dur + 0.05, 0.9);
    const bp = p.filter('bandpass', 2400, 0.7);
    bp.frequency.setValueAtTime(1900, t);
    bp.frequency.linearRampToValueAtTime(3200, t + dur);
    const g = p.gain(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.01);
    n.connect(bp); bp.connect(g); g.connect(this.out);
    this._track(p);
  }

  _ride(t, level) {
    const p = new Patchlet(this.engine, this.out);
    const ex = p.noise('white', t, 0.02);
    const exg = p.gain(0.0001);
    p.env(exg.gain, t, 1, 0.0004, 0.006);
    ex.connect(exg);
    const sum = p.gain(level);
    const modes = [3180, 4720, 6310, 8210];
    modes.forEach((f, i) => {
      const bp = p.filter('bandpass', f * (0.97 + Math.random() * 0.06), 30 + i * 8);
      const g = p.gain(0.0001);
      p.env(g.gain, t, 1 / (1 + i * 0.7), 0.001, 0.55 * Math.pow(0.78, i));
      exg.connect(bp); bp.connect(g); g.connect(sum);
    });
    // stick attack
    const n = p.noise('white', t, 0.03);
    const hp = p.filter('highpass', 6000, 0.7);
    const ng = p.gain(0.0001);
    p.env(ng.gain, t, level * 0.7, 0.0006, 0.025);
    n.connect(hp); hp.connect(ng); ng.connect(this.out);
    sum.connect(this.out);
    this._track(p);
  }

  _hat(t, level) {
    const p = new Patchlet(this.engine, this.out);
    const n = p.noise('white', t, 0.09);
    const hp = p.filter('highpass', 7200, 0.8);
    const g = p.gain(0.0001);
    p.env(g.gain, t, level, 0.001, 0.055);
    n.connect(hp); hp.connect(g); g.connect(this.out);
    this._track(p);
  }

  _kick(t, level) {
    const p = new Patchlet(this.engine, this.out);
    const o = p.osc('sine', 92, t, 0.2);
    o.frequency.setValueAtTime(96, t);
    o.frequency.exponentialRampToValueAtTime(44, t + 0.09);
    const lp = p.filter('lowpass', 180, 1);
    const g = p.gain(0.0001);
    p.env(g.gain, t, level, 0.003, 0.15);
    o.connect(lp); lp.connect(g); g.connect(this.out);
    this._track(p);
  }

  _crash(t, level) {
    const p = new Patchlet(this.engine, this.out);
    const n = p.noise('white', t, 2.2);
    const hp = p.filter('highpass', 2600, 0.6);
    const bp = p.filter('peaking', 5200, 1.2);
    bp.gain.value = 6;
    const g = p.gain(0.0001);
    p.env(g.gain, t, level, 0.004, 1.9);
    n.connect(hp); hp.connect(bp); bp.connect(g); g.connect(this.out);
    this._track(p);
  }

  _piano(t, midis, dur, level) {
    const p = new Patchlet(this.engine, this.out);
    const out = p.gain(1);
    for (const m of midis) {
      const f = mtof(m);
      const partials = [[1, 1, 1], [2, 0.42, 0.8], [3, 0.2, 0.6], [4.06, 0.11, 0.45], [5.2, 0.05, 0.3]];
      for (const [mult, amp, dm] of partials) {
        if (f * mult > 9000) continue;
        const o = p.osc('sine', f * mult, t, dur * dm + 0.1);
        const g = p.gain(0.0001);
        p.env(g.gain, t, level * amp, 0.004, dur * dm);
        o.connect(g); g.connect(out);
      }
    }
    // hammer / felt
    const n = p.noise('white', t, 0.02);
    const bp = p.filter('bandpass', 2800, 1.2);
    const ng = p.gain(0.0001);
    p.env(ng.gain, t, level * 0.5, 0.001, 0.016);
    n.connect(bp); bp.connect(ng); ng.connect(out);
    out.connect(this.out);
    this._track(p);
  }

  _trumpet(t, midi, dur, level) {
    const p = new Patchlet(this.engine, this.out);
    const f = mtof(midi);
    const o = p.osc('sawtooth', f, t, dur + 0.12);
    o.frequency.setValueAtTime(f * 0.945, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.055);

    // late vibrato — players do not start with it
    const vib = p.osc('sine', 5.6, t, dur + 0.12);
    const vibG = p.gain(0.0001);
    vibG.gain.setValueAtTime(0.0001, t);
    vibG.gain.linearRampToValueAtTime(14, t + Math.min(0.32, dur * 0.7));
    vib.connect(vibG); vibG.connect(o.detune);

    // harmon mute: a strong resonance around 1.6k over a 4k roll-off
    const mute = p.filter('bandpass', 1650, 2.6);
    const peak = p.filter('peaking', 2900, 1.4);
    peak.gain.value = 7;
    const lp = p.filter('lowpass', 4300, 0.9);
    const body = p.gain(0.55);

    const g = p.gain(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + 0.05);
    g.gain.setValueAtTime(level, t + Math.max(0.06, dur * 0.75));
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur + 0.08);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.1);

    o.connect(mute); mute.connect(peak); peak.connect(lp); lp.connect(g);
    o.connect(body); body.connect(lp);
    // breath
    const n = p.noise('white', t, dur + 0.1);
    const nf = p.filter('bandpass', 2600, 1);
    const ng = p.gain(level * 0.1);
    n.connect(nf); nf.connect(ng); ng.connect(g);
    g.connect(this.out);
    this._track(p);
  }

  _vox(t, midi, dur, level) {
    const p = new Patchlet(this.engine, this.out);
    const f = mtof(midi);
    const prev = this._prevVox || f;
    this._prevVox = f;

    const o = p.osc('sawtooth', f, t, dur + 0.14);
    o.frequency.setValueAtTime(prev, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.07); // crooner portamento

    const vib = p.osc('sine', 5.1, t, dur + 0.14);
    const vibG = p.gain(0.0001);
    vibG.gain.setValueAtTime(0.0001, t);
    vibG.gain.linearRampToValueAtTime(18, t + Math.min(0.4, dur * 0.8));
    vib.connect(vibG); vibG.connect(o.detune);

    const src = p.gain(1);
    o.connect(src);
    const br = p.noise('white', t, dur + 0.14);
    const brf = p.filter('bandpass', 2000, 0.9);
    const brg = p.gain(0.16);
    br.connect(brf); brf.connect(brg); brg.connect(src);

    // rotate vowels so a phrase has syllables rather than one long vowel
    const vowels = [[560, 1000, 2500], [730, 1090, 2440], [400, 900, 2350], [500, 1700, 2450]];
    const vw = vowels[(this._vowelIdx = ((this._vowelIdx || 0) + 1) % vowels.length)];
    const sum = p.gain(1);
    vw.forEach((ff, i) => {
      const bf = p.filter('bandpass', ff, i === 0 ? 6 : 8);
      const g = p.gain([1, 0.55, 0.3][i]);
      src.connect(bf); bf.connect(g); g.connect(sum);
    });
    const direct = p.gain(0.14);
    src.connect(direct); direct.connect(sum);

    const lp = p.filter('lowpass', 3600, 0.8);
    const g = p.gain(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(level, t + 0.06);
    g.gain.setValueAtTime(level, t + Math.max(0.08, dur * 0.72));
    g.gain.exponentialRampToValueAtTime(0.0005, t + dur + 0.1);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.12);
    sum.connect(lp); lp.connect(g); g.connect(this.out);
    this._track(p);
  }
}

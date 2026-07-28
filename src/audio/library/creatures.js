import { burst, tone, metalModes, scatter, formantVoice, FORMANTS, rand, chance } from './common.js';

/**
 * Creature vocalisations.
 *
 * All of it is source-filter synthesis: a buzzy glottal source through three
 * resonant formants. Real speech synthesis needs decades of corpora; a
 * *monster* needs three bandpass filters and a bad attitude. The uncanny
 * almost-voice quality you get for free is the point.
 */
export function registerCreatures(engine) {
  const M = { bus: 'sfx', priority: 6, reverb: 0.45, refDistance: 5, rolloff: 1.1, maxAudible: 140 };

  // ------------------------------------------------------------------ humans

  engine.define('creature.raider.shout', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const base = rand(105, 165);
    formantVoice(v, {
      t, dur: rand(0.45, 0.75), pitch: base, pitchEnd: base * rand(1.25, 1.7), pitchTime: 0.18,
      vowel: 'a', formantEnd: [900, 1300, 2500],
      level: 0.34 * lv, attack: 0.02, drive: 3.4, breath: 0.3, vibrato: 22, vibratoRate: 6.5,
      hp: 180, lp: 5200,
    });
    burst(v, { t, dur: 0.05, noise: 'white', filter: 'bandpass', f0: 2400, f1: 1200, q: 1.2, level: 0.08 * lv });
  }, M);

  engine.define('creature.raider.grunt', (e, v, o) => {
    const lv = o.volume ?? 1;
    formantVoice(v, {
      t: v.t0, dur: rand(0.22, 0.38), pitch: rand(88, 130), pitchEnd: rand(60, 85),
      vowel: 'er', level: 0.26 * lv, attack: 0.012, drive: 2.4, breath: 0.45, hp: 120, lp: 3600,
    });
  }, M);

  engine.define('creature.raider.death', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const base = rand(120, 175);
    formantVoice(v, {
      t, dur: rand(0.7, 1.1), pitch: base * 1.4, pitchEnd: base * 0.45, pitchTime: 0.7,
      vowel: 'a', formantEnd: FORMANTS.o, level: 0.32 * lv, attack: 0.015, drive: 3.8,
      breath: 0.5, vibrato: 30, vibratoRate: 7.5, hp: 150, lp: 4200,
    });
    burst(v, { t: t + 0.7, dur: 0.5, noise: 'white', filter: 'bandpass', f0: 900, f1: 380, q: 1.8, level: 0.1 * lv, attack: 0.06 });
  }, Object.assign({}, M, { priority: 7 }));

  // ------------------------------------------------------------------ ghouls

  engine.define('creature.ghoul.shriek', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const base = rand(210, 320);
    formantVoice(v, {
      t, dur: rand(0.6, 0.95), pitch: base * 0.7, pitchEnd: base * rand(1.6, 2.2), pitchTime: 0.3,
      formants: [880, 2050, 3300], formantEnd: [1150, 2500, 3900],
      level: 0.3 * lv, attack: 0.015, drive: 5.5, driveKind: 'fold', breath: 0.55, tonal: 0.9,
      vibrato: 55, vibratoRate: 11, hp: 300, lp: 6500, q: 12,
    });
    // ragged over-blown top end
    burst(v, { t: t + 0.05, dur: 0.5, noise: 'white', filter: 'bandpass', f0: 3400, f1: 5200, q: 1.4, level: 0.12 * lv, attack: 0.03, drive: 3 });
  }, Object.assign({}, M, { priority: 7, maxAudible: 180 }));

  engine.define('creature.ghoul.rasp', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const dur = rand(1.1, 1.8);
    // breathing: two lungs that do not work
    const n = v.noise({ type: 'white', t, dur: dur + 0.1 });
    const bp = v.filter('bandpass', 620, 3.5);
    v.sweep(bp.frequency, { t, from: 480, to: 1100, time: dur * 0.45 });
    const g = v.gain(0.0001);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.16 * lv, t + dur * 0.3);
    g.gain.exponentialRampToValueAtTime(0.02 * lv, t + dur * 0.5);
    g.gain.linearRampToValueAtTime(0.11 * lv, t + dur * 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.gain.linearRampToValueAtTime(0, t + dur + 0.01);
    v.markEnd(t + dur + 0.05);
    const dr = v.shaper('soft', 3);
    n.connect(bp); bp.connect(dr); dr.connect(g); g.connect(v.dest);
    // vocal fry underneath
    formantVoice(v, {
      t: t + dur * 0.25, dur: dur * 0.45, pitch: rand(52, 74), pitchEnd: rand(40, 55),
      vowel: 'growl', level: 0.12 * lv, attack: 0.08, drive: 4, breath: 0.6, lp: 1800,
    });
  }, Object.assign({}, M, { priority: 4, reverb: 0.35, maxAudible: 45 }));

  // ----------------------------------------------------------------- mutants

  engine.define('creature.mutant.roar', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const base = rand(58, 82);
    formantVoice(v, {
      t, dur: rand(1.0, 1.5), pitch: base * 1.15, pitchEnd: base * 0.8, pitchTime: 0.9,
      formants: [340, 780, 2100], formantEnd: [420, 1000, 2300],
      level: 0.42 * lv, attack: 0.04, hold: 0.5, drive: 4.5, driveKind: 'tube',
      breath: 0.4, tonal: 1, vibrato: 14, vibratoRate: 4.2, lp: 3400, q: 6,
    });
    // chest resonance
    tone(v, { t, type: 'sine', f0: base * 0.5, f1: base * 0.38, dur: 1.1, sweepTime: 0.9, level: 0.3 * lv, lp: 200 });
    // gravel in the throat
    burst(v, { t: t + 0.06, dur: 0.9, noise: 'brown', filter: 'bandpass', f0: 420, f1: 260, q: 2, level: 0.15 * lv, attack: 0.05, drive: 3 });
  }, Object.assign({}, M, { priority: 8, reverb: 0.6, maxAudible: 260 }));

  engine.define('creature.mutant.grunt', (e, v, o) => {
    const lv = o.volume ?? 1;
    formantVoice(v, {
      t: v.t0, dur: rand(0.3, 0.5), pitch: rand(62, 86), pitchEnd: rand(45, 60),
      formants: [300, 700, 1900], level: 0.3 * lv, attack: 0.02, drive: 3.4, breath: 0.35, lp: 2400,
    });
  }, Object.assign({}, M, { maxAudible: 90 }));

  // ---------------------------------------------------------------- vermin

  engine.define('creature.radroach.chitter', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const n = 8 + Math.floor(rand(0, 8));
    for (let i = 0; i < n; i++) {
      const tt = t + i * rand(0.022, 0.05);
      burst(v, {
        t: tt, dur: 0.012, noise: 'white', filter: 'bandpass',
        f0: rand(3800, 7200), f1: rand(2600, 4200), q: 7, level: rand(0.05, 0.14) * lv, attack: 0.0005,
      });
    }
    // carapace scrape
    burst(v, { t: t + 0.05, dur: 0.35, noise: 'white', filter: 'bandpass', f0: 5200, f1: 3200, q: 4, level: 0.05 * lv, attack: 0.02, rate: 0.8 });
  }, Object.assign({}, M, { priority: 3, reverb: 0.25, maxAudible: 35 }));

  engine.define('creature.dog.snarl', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const dur = rand(0.5, 0.8);
    // amplitude flutter at ~34Hz is what makes a snarl a snarl
    const src = v.osc({ type: 'sawtooth', freq: rand(115, 155), t, dur: dur + 0.05 });
    const flut = v.osc({ type: 'sine', freq: rand(28, 40), t, dur: dur + 0.05 });
    const flutG = v.gain(0.45);
    flut.connect(flutG);
    const am = v.gain(0.55);
    flutG.connect(am.gain);
    src.connect(am);
    const n = v.noise({ type: 'white', t, dur: dur + 0.05 });
    const ng = v.gain(0.4);
    n.connect(ng); ng.connect(am);
    const sum = v.gain(1);
    for (let i = 0; i < 3; i++) {
      const f = v.filter('bandpass', [420, 1350, 2600][i], [6, 8, 9][i]);
      const g = v.gain([1, 0.55, 0.28][i]);
      am.connect(f); f.connect(g); g.connect(sum);
    }
    const dr = v.shaper('tube', 3.6);
    const out = v.gain(0.0001);
    v.env(out.gain, { t, peak: 0.3 * lv, attack: 0.05, hold: dur * 0.5, decay: dur * 0.5 });
    sum.connect(dr); dr.connect(out); out.connect(v.dest);
  }, Object.assign({}, M, { maxAudible: 70 }));

  engine.define('creature.dog.bark', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    for (let i = 0; i < (chance(0.5) ? 2 : 3); i++) {
      const tt = t + i * rand(0.16, 0.26);
      formantVoice(v, {
        t: tt, dur: 0.14, pitch: rand(210, 300), pitchEnd: rand(110, 160), pitchTime: 0.1,
        formants: [430, 1420, 2650], level: 0.32 * lv, attack: 0.004, drive: 3.6, breath: 0.4, hp: 200,
      });
    }
  }, Object.assign({}, M, { priority: 7, maxAudible: 160 }));

  // ------------------------------------------------------------------ robots

  engine.define('creature.robot.servo', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const dur = o.duration ?? rand(0.35, 0.7);
    const f0 = rand(320, 520);
    const s = v.osc({ type: 'sawtooth', freq: f0, t, dur: dur + 0.05 });
    v.sweep(s.frequency, { t, from: f0, to: f0 * rand(1.5, 2.4), time: dur * 0.7 });
    const bp = v.filter('bandpass', 1400, 6);
    const g = v.gain(0.0001);
    v.env(g.gain, { t, peak: 0.14 * lv, attack: 0.02, hold: dur * 0.5, decay: dur * 0.5 });
    s.connect(bp); bp.connect(g); g.connect(v.dest);
    burst(v, { t, dur, noise: 'white', filter: 'bandpass', f0: 3800, f1: 2400, q: 1.4, level: 0.04 * lv, attack: 0.03 });
    metalModes(v, { t: t + dur * 0.92, freqs: [1200, 2300, 3900], decay: 0.04, level: 0.1 * lv, spread: 0.08 });
  }, Object.assign({}, M, { priority: 4, maxAudible: 40 }));

  engine.define('creature.robot.hover', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const dur = o.duration ?? 8;
    for (const [f, g] of [[118, 0.14], [237, 0.09], [356, 0.05]]) {
      const osc = v.osc({ type: 'sawtooth', freq: f, t, dur: dur + 0.2 });
      const lfo = v.osc({ type: 'sine', freq: 0.7 + Math.random(), t, dur: dur + 0.2 });
      const lg = v.gain(9);
      lfo.connect(lg); lg.connect(osc.detune);
      const bp = v.filter('bandpass', f * 2.2, 3);
      const gg = v.gain(0.0001);
      v.adsr(gg.gain, { t, peak: g * lv, a: 0.4, d: 0.2, s: 0.9, dur, r: 0.6 });
      osc.connect(bp); bp.connect(gg); gg.connect(v.dest);
    }
    const n = v.noise({ type: 'pink', t, dur: dur + 0.2 });
    const nf = v.filter('bandpass', 2600, 1.2);
    const ng = v.gain(0.0001);
    v.adsr(ng.gain, { t, peak: 0.05 * lv, a: 0.4, d: 0.2, s: 0.9, dur, r: 0.6 });
    n.connect(nf); nf.connect(ng); ng.connect(v.dest);
  }, Object.assign({}, M, { priority: 4, reverb: 0.3, maxAudible: 60 }));

  /**
   * Tinny vocoded robot speech. A pulse carrier through stepped formants with
   * ring modulation and a telephone band — no words, all delivery.
   */
  engine.define('creature.robot.speak', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    const syllables = o.syllables ?? (3 + Math.floor(rand(0, 5)));
    const vowels = ['a', 'e', 'i', 'o', 'u', 'er'];
    let tt = t;
    const carrierPitch = o.pitch ?? rand(115, 165);
    for (let i = 0; i < syllables; i++) {
      const d = rand(0.08, 0.17);
      formantVoice(v, {
        t: tt, dur: d, pitch: carrierPitch * rand(0.94, 1.1),
        pitchEnd: carrierPitch * (i === syllables - 1 ? 0.78 : rand(0.95, 1.12)),
        vowel: vowels[Math.floor(Math.random() * vowels.length)],
        wave: 'square', level: 0.22 * lv, attack: 0.006, drive: 3, driveKind: 'crush',
        breath: 0.08, tonal: 1, hp: 420, lp: 3000, q: 11,
      });
      tt += d + rand(0.01, 0.05);
    }
    // ring-mod fizz on top
    burst(v, { t, dur: tt - t, noise: 'white', filter: 'bandpass', f0: 2200, f1: 1800, q: 2.4, level: 0.025 * lv, attack: 0.02 });
    metalModes(v, { t: tt + 0.02, freqs: [1800, 3200], decay: 0.03, level: 0.06 * lv });
  }, Object.assign({}, M, { priority: 6, reverb: 0.3, maxAudible: 50 }));

  engine.define('creature.robot.alert', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    for (let i = 0; i < 3; i++) {
      const tt = t + i * 0.16;
      const osc = v.osc({ type: 'square', freq: 880 * (1 + i * 0.26), t: tt, dur: 0.11 });
      const g = v.gain(0.0001);
      v.env(g.gain, { t: tt, peak: 0.14 * lv, attack: 0.004, hold: 0.05, decay: 0.05 });
      const f = v.filter('bandpass', 1600, 2.2);
      osc.connect(f); f.connect(g); g.connect(v.dest);
    }
  }, Object.assign({}, M, { priority: 7, maxAudible: 80 }));

  // ------------------------------------------------------------------ player

  engine.define('player.hurt', (e, v, o) => {
    const t = v.t0;
    const lv = (o.volume ?? 1) * (0.6 + Math.min(1, (o.amount ?? 10) / 30) * 0.6);
    formantVoice(v, {
      t, dur: rand(0.22, 0.4), pitch: rand(110, 150), pitchEnd: rand(70, 100),
      vowel: chance(0.5) ? 'a' : 'er', level: 0.24 * lv, attack: 0.006, drive: 2.6,
      breath: 0.55, hp: 140, lp: 3400,
    });
    // the involuntary intake of breath
    burst(v, { t: t + 0.02, dur: 0.2, noise: 'white', filter: 'bandpass', f0: 1400, f1: 700, q: 1.6, level: 0.07 * lv, attack: 0.02 });
  }, { bus: 'ui', priority: 8, reverb: 0.1 });

  engine.define('player.death', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    formantVoice(v, {
      t, dur: 1.6, pitch: 150, pitchEnd: 48, pitchTime: 1.3,
      vowel: 'o', formantEnd: FORMANTS.u, level: 0.3 * lv, attack: 0.02, drive: 3,
      breath: 0.6, lp: 2600, vibrato: 20, vibratoRate: 5,
    });
    burst(v, { t: t + 1.1, dur: 1.4, noise: 'pink', filter: 'lowpass', f0: 900, f1: 200, level: 0.12 * lv, attack: 0.15 });
    // the heartbeat that stops
    for (let i = 0; i < 4; i++) {
      const bt = t + 0.2 + i * (0.75 + i * 0.22);
      tone(v, { t: bt, type: 'sine', f0: 62, f1: 34, dur: 0.4, sweepTime: 0.15, level: 0.3 * lv * (1 - i * 0.22), lp: 160 });
    }
  }, { bus: 'ui', priority: 12, reverb: 0.3, stealable: false });

  engine.define('creature.death.generic', (e, v, o) => {
    const t = v.t0;
    const lv = o.volume ?? 1;
    formantVoice(v, {
      t, dur: rand(0.6, 0.95), pitch: rand(120, 190), pitchEnd: rand(45, 70), pitchTime: 0.7,
      vowel: 'o', level: 0.28 * lv, attack: 0.01, drive: 3.4, breath: 0.5, lp: 3200,
    });
    burst(v, { t: t + 0.4, dur: 0.45, noise: 'pink', filter: 'lowpass', f0: 1200, f1: 300, level: 0.12 * lv, attack: 0.05 });
    scatter(v, { t: t + 0.55, count: 4, spread: 0.35, f0: 900, q: 1.4, level: 0.08 * lv, dur: 0.06 });
  }, Object.assign({}, M, { priority: 7 }));
}

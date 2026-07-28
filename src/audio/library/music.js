import { mtof, rand } from '../synth/rng.js';
import { burst } from './common.js';

const SUSTAIN = 3600;

/**
 * Score.
 *
 * A wasteland is mostly silence, and silence is what makes the Geiger counter
 * land — so there is no melody anywhere in here. Combat gets a drone that
 * tightens: a sub, a fifth, a minor-second cluster that only appears when
 * things are actually bad, and a filter that opens as the threat rises.
 *
 * Both patches publish `voice.controls` so CombatMusic can ride them.
 */
export function registerMusic(engine) {
  const M = { bus: 'music', priority: 12, reverb: 0.5, stealable: false };

  engine.define('music.combatBed', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? SUSTAIN;
    const root = o.root ?? 38; // D2

    const master = v.gain(0.0001);
    master.gain.setValueAtTime(0.0001, t);
    master.gain.linearRampToValueAtTime(1, t + (o.fadeIn ?? 2.5));
    master.connect(v.dest);

    // --- sub: the floor drops out from under the scene
    const subMix = v.gain(0.45);
    for (const det of [-6, 7]) {
      const osc = v.osc({ type: 'sawtooth', freq: mtof(root - 12), t, dur, detune: det });
      const lp = v.filter('lowpass', 110, 1.2);
      osc.connect(lp); lp.connect(subMix);
    }
    subMix.connect(master);

    // --- open fifth drone, filter opens with threat
    const droneFilter = v.filter('lowpass', 320, 3.2);
    const droneMix = v.gain(0.3);
    for (const [n, det] of [[root, -5], [root, 6], [root + 7, 3], [root + 7, -4], [root + 12, 8]]) {
      const osc = v.osc({ type: 'sawtooth', freq: mtof(n), t, dur, detune: det });
      const g = v.gain(n === root + 12 ? 0.35 : 0.6);
      osc.connect(g); g.connect(droneFilter);
    }
    droneFilter.connect(droneMix);
    droneMix.connect(master);

    // slow throb so it breathes instead of sitting there
    const throb = v.osc({ type: 'sine', freq: 0.31, t, dur });
    const throbG = v.gain(0.11);
    throb.connect(throbG); throbG.connect(droneMix.gain);

    // --- tension layers, gated by the `tension` control
    const tension = v.gain(0.0001);
    tension.connect(master);

    // minor second against the root — the interval that makes people uneasy
    for (const [n, det] of [[root + 13, 0], [root + 13, 9], [root + 1, -7]]) {
      const osc = v.osc({ type: 'sawtooth', freq: mtof(n), t, dur, detune: det });
      const bp = v.filter('bandpass', mtof(n) * 3, 2.4);
      const g = v.gain(0.11);
      osc.connect(bp); bp.connect(g); g.connect(tension);
    }
    // bowed-metal shimmer
    {
      const n = v.noise({ type: 'white', t, dur, rate: 0.93 });
      const bp = v.filter('bandpass', 3100, 9);
      const lfo = v.osc({ type: 'sine', freq: 0.13, t, dur });
      const lg = v.gain(900);
      lfo.connect(lg); lg.connect(bp.frequency);
      const g = v.gain(0.1);
      n.connect(bp); bp.connect(g); g.connect(tension);
    }
    // heartbeat pulse
    {
      const osc = v.osc({ type: 'sine', freq: mtof(root - 12), t, dur });
      const gate = v.gain(0);
      const lfo = v.osc({ type: 'sine', freq: 1.15, t, dur });
      const shape = v.shaper('hard', 4);
      const depth = v.gain(0.35);
      lfo.connect(shape); shape.connect(depth); depth.connect(gate.gain);
      const dc = v.constant({ value: 0.12, t, dur });
      dc.connect(gate.gain);
      osc.connect(gate); gate.connect(tension);
    }

    v.markEnd(t + dur);
    v.controls = {
      master: master.gain,
      tension: tension.gain,
      cutoff: droneFilter.frequency,
      drone: droneMix.gain,
    };
  }, M);

  /** Sparse exploration pad. Shows up rarely and leaves before it outstays. */
  engine.define('music.wasteland', (e, v, o) => {
    const t = v.t0;
    const dur = o.duration ?? 42;
    const root = o.root ?? 41;
    const master = v.gain(0.0001);
    v.adsr(master.gain, { t, peak: 1, a: 9, d: 2, s: 0.85, dur: dur - 12, r: 11 });
    master.connect(v.dest);

    for (const [n, det, g] of [[root - 12, 0, 0.3], [root, -6, 0.22], [root + 7, 5, 0.16], [root + 15, 0, 0.09]]) {
      const osc = v.osc({ type: 'triangle', freq: mtof(n), t, dur: dur + 1, detune: det });
      const lp = v.filter('lowpass', 700 + Math.random() * 500, 1.1);
      const lfo = v.osc({ type: 'sine', freq: 0.021 + Math.random() * 0.03, t, dur: dur + 1 });
      const lg = v.gain(220);
      lfo.connect(lg); lg.connect(lp.frequency);
      const gg = v.gain(g);
      osc.connect(lp); lp.connect(gg); gg.connect(master);
    }
    // one lonely bowed overtone, mostly reverb
    burst(v, {
      t: t + rand(6, 16), dur: 7, noise: 'white', filter: 'bandpass',
      f0: mtof(root + 24), f1: mtof(root + 19), q: 22, level: 0.05, attack: 3, dest: master,
    });
    v.reverb(0.7);
  }, Object.assign({}, M, { priority: 11 }));
}

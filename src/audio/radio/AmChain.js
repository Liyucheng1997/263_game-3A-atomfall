import { clamp, rand, chance } from '../synth/rng.js';

/**
 * AM broadcast chain.
 *
 * This is where a synth band stops sounding like a synth band. Real AM in 1957:
 *
 *   - the channel is about 300Hz to 3.5kHz and nothing survives outside it
 *   - the station's limiter is working extremely hard, so everything is loud
 *     and nothing has any dynamic range at all
 *   - the receiver's output stage is a single valve, so it saturates
 *   - the carrier drifts, the signal fades, and the band is never actually quiet
 *
 * Signal:  in -> HP300 -> LP(drifting ~3.5k) -> presence peak -> valve
 *             -> limiter -> fade gain -> out
 *          static bed and carrier hum join after the fade.
 */
export class AmChain {
  constructor(engine, destination) {
    const ac = engine.ac;
    this.engine = engine;
    this.ac = ac;

    this.input = ac.createGain();
    this.input.gain.value = 1;

    this.hp = ac.createBiquadFilter();
    this.hp.type = 'highpass';
    this.hp.frequency.value = 310;
    this.hp.Q.value = 0.8;

    this.lp = ac.createBiquadFilter();
    this.lp.type = 'lowpass';
    this.lp.frequency.value = 3500;
    this.lp.Q.value = 1.1;

    this.presence = ac.createBiquadFilter();
    this.presence.type = 'peaking';
    this.presence.frequency.value = 1750;
    this.presence.Q.value = 1.1;
    this.presence.gain.value = 5.5;

    this.thin = ac.createBiquadFilter();
    this.thin.type = 'peaking';
    this.thin.frequency.value = 520;
    this.thin.Q.value = 1.2;
    this.thin.gain.value = -3;

    this.drive = ac.createGain();
    this.drive.gain.value = 2.6;
    this.valve = ac.createWaveShaper();
    this.valve.curve = engine.curve('tube', 2.4);
    try { this.valve.oversample = '2x'; } catch { /* ignore */ }

    this.limiter = ac.createDynamicsCompressor();
    this.limiter.threshold.value = -26;
    this.limiter.knee.value = 4;
    this.limiter.ratio.value = 12;
    this.limiter.attack.value = 0.004;
    this.limiter.release.value = 0.09;

    this.makeup = ac.createGain();
    this.makeup.gain.value = 1.55;

    /** Signal strength — dips during fades and drops to 0 between stations. */
    this.fade = ac.createGain();
    this.fade.gain.value = 1;

    this.output = ac.createGain();
    this.output.gain.value = 1;

    this.input
      .connect(this.hp);
    this.hp.connect(this.lp);
    this.lp.connect(this.thin);
    this.thin.connect(this.presence);
    this.presence.connect(this.drive);
    this.drive.connect(this.valve);
    this.valve.connect(this.limiter);
    this.limiter.connect(this.makeup);
    this.makeup.connect(this.fade);
    this.fade.connect(this.output);
    this.output.connect(destination);

    // --- always-on noise floor -------------------------------------------
    this.staticGain = ac.createGain();
    this.staticGain.gain.value = 0.06;
    const hiss = ac.createBufferSource();
    hiss.buffer = engine.noiseBuffer('white');
    hiss.loop = true;
    hiss.playbackRate.value = 1.03;
    const hissBp = ac.createBiquadFilter();
    hissBp.type = 'bandpass';
    hissBp.frequency.value = 1900;
    hissBp.Q.value = 0.55;
    hiss.connect(hissBp); hissBp.connect(this.staticGain);
    this.staticGain.connect(this.output);
    try { hiss.start(ac.currentTime); } catch { /* ignore */ }
    this._hiss = hiss;

    const crackle = ac.createBufferSource();
    crackle.buffer = engine.noiseBuffer('crackle');
    crackle.loop = true;
    crackle.playbackRate.value = 0.87;
    const crBp = ac.createBiquadFilter();
    crBp.type = 'bandpass';
    crBp.frequency.value = 2400;
    crBp.Q.value = 0.9;
    this.crackleGain = ac.createGain();
    this.crackleGain.gain.value = 0.05;
    crackle.connect(crBp); crBp.connect(this.crackleGain);
    this.crackleGain.connect(this.output);
    try { crackle.start(ac.currentTime); } catch { /* ignore */ }
    this._crackle = crackle;

    // carrier hum — 60Hz mains leaking into the detector
    const hum = ac.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 60;
    this.humGain = ac.createGain();
    this.humGain.gain.value = 0.006;
    hum.connect(this.humGain); this.humGain.connect(this.output);
    try { hum.start(ac.currentTime); } catch { /* ignore */ }
    this._hum = hum;

    this._dropTimer = rand(6, 22);
    this._driftPhase = Math.random() * Math.PI * 2;
    this._tuned = 1;
    this._noiseFloor = 0.06;
  }

  /** 1 = locked on, 0 = between stations (all hiss, no programme). */
  setTuned(amount, ramp = 0.25) {
    this._tuned = clamp(amount, 0, 1);
    const t = this.ac.currentTime;
    this.fade.gain.cancelScheduledValues(t);
    this.fade.gain.setTargetAtTime(this._tuned, t, ramp);
    this.staticGain.gain.setTargetAtTime(this._noiseFloor + (1 - this._tuned) * 0.5, t, ramp);
  }

  /** Station-dependent noise floor: a distress beacon is a weak signal. */
  setQuality(q) {
    this._noiseFloor = 0.16 - clamp(q, 0, 1) * 0.11;
    const t = this.ac.currentTime;
    this.staticGain.gain.setTargetAtTime(this._noiseFloor + (1 - this._tuned) * 0.5, t, 0.4);
    this.crackleGain.gain.setTargetAtTime(0.02 + (1 - clamp(q, 0, 1)) * 0.11, t, 0.4);
    this.lp.frequency.setTargetAtTime(2600 + clamp(q, 0, 1) * 1100, t, 0.4);
  }

  update(dt) {
    const t = this.ac.currentTime;

    // Carrier drift: the tuning capacitor is 40 years old.
    this._driftPhase += dt * 0.21;
    const drift = Math.sin(this._driftPhase) * 0.5 + Math.sin(this._driftPhase * 2.37) * 0.3;
    this.lp.frequency.setTargetAtTime(3400 + drift * 520, t, 0.6);
    this.presence.frequency.setTargetAtTime(1750 + drift * 260, t, 0.6);

    // Fades and dropouts.
    this._dropTimer -= dt;
    if (this._dropTimer <= 0) {
      this._dropTimer = rand(9, 34);
      const deep = chance(0.28);
      const dur = deep ? rand(0.5, 1.6) : rand(0.1, 0.4);
      const depth = deep ? rand(0.06, 0.25) : rand(0.35, 0.7);
      const g = this.fade.gain;
      g.cancelScheduledValues(t);
      g.setTargetAtTime(this._tuned * depth, t, 0.06);
      g.setTargetAtTime(this._tuned, t + dur, 0.18);
      const s = this.staticGain.gain;
      s.cancelScheduledValues(t);
      s.setTargetAtTime(this._noiseFloor + (1 - depth) * 0.3, t, 0.06);
      s.setTargetAtTime(this._noiseFloor + (1 - this._tuned) * 0.5, t + dur, 0.25);
    }
  }

  dispose() {
    for (const n of [this._hiss, this._crackle, this._hum]) {
      try { n.stop(); } catch { /* ignore */ }
      try { n.disconnect(); } catch { /* ignore */ }
    }
    for (const n of [this.input, this.hp, this.lp, this.thin, this.presence, this.drive,
      this.valve, this.limiter, this.makeup, this.fade, this.output, this.staticGain, this.crackleGain, this.humGain]) {
      try { n.disconnect(); } catch { /* ignore */ }
    }
  }
}

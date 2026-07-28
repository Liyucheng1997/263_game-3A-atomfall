import { clamp } from '../synth/rng.js';

/**
 * The Geiger counter.
 *
 * A radiation detector does not tick on a timer — each click is an independent
 * ionisation event, so the intervals are exponentially distributed. That is the
 * whole trick: at a low rate you get long silences broken by unpredictable
 * double-clicks, and as the rate climbs the silences vanish before the volume
 * changes at all. Your body notices before you do.
 *
 * Rate contributions:
 *   background        ~0.3/s   always
 *   accumulated rads  up to 14/s
 *   local hot zone    up to 48/s
 */
export class GeigerCounter {
  constructor(engine) {
    this.engine = engine;
    this.enabled = true;
    this.background = 0.3;
    this.radsRate = 0;
    this.fieldRate = 0;
    this.spike = 0;
    this.volume = 0.5;
    this._acc = 0;
    this._gap = 0.4;
    this._pan = 0;
    this._forced = null;
  }

  get rate() {
    if (this._forced !== null) return this._forced;
    return clamp(this.background + this.radsRate + this.fieldRate + this.spike, 0, 60);
  }

  /** 0..1 normalised accumulated dose. */
  setDose(dose01) {
    this.radsRate = clamp(dose01, 0, 1) ** 1.5 * 14;
  }

  /** 0..1 strength of the radiation field the player is standing in. */
  setField(field01) {
    this.fieldRate = clamp(field01, 0, 1) ** 1.6 * 48;
  }

  /** A dose event — a short burst of activity on top of everything else. */
  pulse(amount = 1) {
    this.spike = Math.min(30, this.spike + amount * 8);
  }

  /** Debug override; pass null to release. */
  force(rate) {
    this._forced = rate;
  }

  update(dt) {
    this.spike *= Math.exp(-dt * 1.6);
    if (!this.enabled || !this.engine.running) return;
    const rate = this.rate;
    if (rate <= 0.001) return;

    // Above ~34/s the ear stops resolving individual events, so we stop paying
    // for them and let level compression carry the panic instead.
    const emitRate = Math.min(rate, 34);
    const density = clamp(rate / 34, 0, 1);
    const level = this.volume * (0.55 + 0.45 * (1 - density * 0.55));

    this._acc += dt;
    let fired = 0;
    while (this._acc >= this._gap && fired < 6) {
      this._acc -= this._gap;
      this._gap = -Math.log(1 - Math.random()) / emitRate;
      if (this._gap < 0.006) this._gap = 0.006;
      this._pan = (Math.random() * 2 - 1) * 0.22;
      this.engine.play('geiger.click', { volume: level * (0.6 + Math.random() * 0.55), pan: this._pan });
      fired++;
    }
    if (this._acc > 2) this._acc = 2;
  }
}

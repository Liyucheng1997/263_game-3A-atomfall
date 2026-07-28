import { clamp, rand } from '../synth/rng.js';

/**
 * Combat score director.
 *
 * Threat is a single 0..1 value fed from three places: hostiles the ENTITIES
 * service says are near and alive, recent violence on the bus, and the player's
 * own health. It rises fast and falls slowly — combat should feel like it takes
 * a moment to be over, because it does.
 *
 * Below the threshold, nothing plays at all. That silence is the point.
 */
export class CombatMusic {
  constructor(engine, ctx) {
    this.engine = engine;
    this.ctx = ctx;
    this.threat = 0;
    this.target = 0;
    this.enabled = true;
    this.voice = null;
    this._pollTimer = 0;
    this._calm = 0;
    this._hostiles = 0;
    this._eventHeat = 0;
    this._exploreTimer = rand(70, 190);
    this._exploreVoice = null;
    this.mixScale = 1;
    /** 0 hidden · 0.4 caution · 1 danger, fed from ENTITIES' stealth readout. */
    this.detection = 0;
  }

  /** @param {'hidden'|'caution'|'danger'|number} level */
  setDetection(level) {
    if (typeof level === 'number') { this.detection = clamp(level, 0, 1); return; }
    this.detection = level === 'danger' ? 1 : level === 'caution' ? 0.4 : 0;
  }

  /** Something violent happened; nudge the score. */
  bump(amount = 0.35) {
    this._eventHeat = clamp(this._eventHeat + amount, 0, 1.4);
  }

  setEnabled(v) {
    this.enabled = v;
    if (!v) this._release(0.6);
  }

  update(dt) {
    if (!this.engine.ready) return;
    this._eventHeat *= Math.exp(-dt * 0.34);

    this._pollTimer -= dt;
    if (this._pollTimer <= 0) {
      this._pollTimer = 0.45;
      this._hostiles = this._pollHostiles();
    }

    // Being *seen* is the strongest signal there is — a single raider who has
    // spotted you is more tense than three who have not.
    let t = clamp(this._hostiles * 0.28, 0, 0.6) + this._eventHeat * 0.6 + this.detection * 0.55;

    const st = this.ctx && this.ctx.state;
    if (st && st.player && st.player.maxHp) {
      const hurt = 1 - clamp(st.player.hp / st.player.maxHp, 0, 1);
      if (t > 0.05) t += hurt * 0.35;
    }
    this.target = clamp(t, 0, 1);

    // Attack fast, release slow.
    const rate = this.target > this.threat ? 2.6 : 0.42;
    this.threat += (this.target - this.threat) * clamp(dt * rate, 0, 1);
    if (this.threat < 0.004) this.threat = 0;

    if (!this.enabled) return;

    if (this.threat > 0.05) {
      this._calm = 0;
      this._ensure();
      this._ride();
      if (this._exploreVoice) {
        this._exploreVoice.stop(this.engine.now(), 3);
        this._exploreVoice = null;
      }
    } else {
      this._calm += dt;
      if (this.voice && this._calm > 2.5) this._release(4.5);
      this._explore(dt);
    }
  }

  _pollHostiles() {
    const ctx = this.ctx;
    if (!ctx) return 0;
    const entities = ctx.get && ctx.get('entities');
    if (!entities || !entities.hostilesNear) return 0;
    try {
      const p = ctx.camera && ctx.camera.position;
      if (!p) return 0;
      const near = entities.hostilesNear(p, 42) || [];
      let n = 0;
      for (const ent of near) {
        if (!ent || ent.isAlive === false) continue;
        // Weight by whatever "has noticed you" signal the module exposes.
        const aware = ent.detected ?? ent.awareness ?? ent.hasTarget ?? ent.alerted;
        if (aware === false) continue;
        n += typeof aware === 'number' ? clamp(aware, 0, 1) : 1;
      }
      return n;
    } catch {
      return 0;
    }
  }

  _ensure() {
    if (this.voice && !this.voice.dead) return;
    this.voice = this.engine.play('music.combatBed', { fadeIn: 1.6, root: 38 });
  }

  _ride() {
    const v = this.voice;
    if (!v || !v.controls) return;
    const now = this.engine.now();
    const th = this.threat;
    const scale = this.mixScale;
    try {
      v.controls.master.cancelScheduledValues(now);
      v.controls.master.setTargetAtTime(clamp(0.25 + th * 0.85, 0, 1) * scale, now, 0.6);
      v.controls.tension.setTargetAtTime(Math.pow(clamp(th, 0, 1), 2.1) * 0.95, now, 0.9);
      v.controls.cutoff.setTargetAtTime(260 + th * th * 2100, now, 0.8);
      v.controls.drone.setTargetAtTime(0.22 + th * 0.2, now, 0.7);
    } catch { /* control nodes gone — the next _ensure rebuilds */ }
  }

  _release(fade = 4) {
    if (!this.voice) return;
    const now = this.engine.now();
    try {
      this.voice.controls.tension.setTargetAtTime(0.0001, now, fade * 0.2);
      this.voice.controls.master.setTargetAtTime(0.0001, now, fade * 0.3);
    } catch { /* ignore */ }
    this.voice.stop(now + fade, 1.5);
    this.voice = null;
  }

  /** Very occasionally, a pad drifts through the silence and leaves again. */
  _explore(dt) {
    if (this._exploreVoice && this._exploreVoice.dead) this._exploreVoice = null;
    if (this._exploreVoice) return;
    this._exploreTimer -= dt;
    if (this._exploreTimer > 0) return;
    this._exploreTimer = rand(150, 340);
    const roots = [41, 39, 36, 43];
    this._exploreVoice = this.engine.play('music.wasteland', {
      root: roots[Math.floor(Math.random() * roots.length)],
      duration: rand(34, 55),
    });
  }

  dispose() {
    this._release(0.2);
    if (this._exploreVoice) this._exploreVoice.stop(this.engine.now(), 0.5);
  }
}

import { clamp, rand, chance } from '../synth/rng.js';

/**
 * Adaptive ambient bed.
 *
 * Layers are independent looping voices whose levels are cross-faded from
 * biome, weather, time of day and whether the player is indoors. Nothing here
 * ever hard-cuts: every change is a `setTargetAtTime` on a bed that is already
 * running, so walking from open ground into a metro sounds like walking rather
 * than like a state machine.
 *
 * On top of the beds, sparse one-shots (creaking metal, a distant collapse, a
 * crow, a cracked bell) are fired on Poisson intervals from the same weights.
 */
const LAYERS = ['wind', 'rumble', 'night', 'interior', 'flies', 'radstorm'];

const PATCH = {
  wind: 'amb.wind',
  rumble: 'amb.rumble',
  night: 'amb.night',
  interior: 'amb.interior',
  flies: 'amb.flies',
  radstorm: 'world.radStorm',
};

/** Sparse event table: [patch id, weight, min gap, max gap]. */
const EVENTS = {
  outdoor: [
    ['world.creak', 1.0, 9, 34],
    ['world.tarp', 0.8, 12, 46],
    ['world.crow', 0.7, 20, 90],
    ['world.debris', 0.6, 18, 70],
    ['world.collapse', 0.35, 60, 220],
    ['world.bell', 0.2, 110, 400],
  ],
  interior: [
    ['world.creak', 1.2, 7, 26],
    ['world.debris', 0.8, 14, 55],
    ['world.tarp', 0.3, 25, 90],
  ],
  storm: [
    ['world.thunder', 1.0, 11, 38],
    ['world.creak', 0.9, 8, 26],
    ['world.tarp', 1.0, 6, 22],
  ],
};

export class AmbienceSystem {
  constructor(engine) {
    this.engine = engine;
    this.layers = new Map();
    this.biome = 'wasteland';
    this.hours = 9;
    this.weather = 'clear';
    this.weatherIntensity = 0;
    this.indoor = false;
    this.altitude = 0;
    this.override = null;
    this._eventTimer = rand(4, 12);
    this._targets = {};
    this._started = false;
    this._listener = { x: 0, y: 0, z: 0 };
    this._forward = { x: 0, y: 0, z: -1 };
  }

  start() {
    if (this._started) return;
    this._started = true;
    this.refresh();
  }

  stop() {
    for (const [, l] of this.layers) l.voice.stop(this.engine.now(), 1.5);
    this.layers.clear();
    this._started = false;
  }

  setBiome(b) { if (b && b !== this.biome) { this.biome = b; this.refresh(); } }
  setTimeOfDay(h) { const n = Math.round(h * 4) / 4; if (n !== this._hq) { this._hq = n; this.hours = h; this.refresh(); } }
  setWeather(id, intensity) {
    this.weather = id || 'clear';
    this.weatherIntensity = clamp(intensity ?? 0.4, 0, 1);
    this.refresh();
  }
  setIndoor(v) { if (v !== this.indoor) { this.indoor = v; this.refresh(); } }
  setAltitude(a) {
    const q = Math.round(clamp(a, 0, 1) * 5) / 5;
    if (q !== this.altitude) { this.altitude = q; this.refresh(); }
  }

  /** Force a named bed (debug / scripted spaces). Pass null to release. */
  setAmbience(id) {
    this.override = id || null;
    this.refresh();
  }

  // ------------------------------------------------------------------ mixing

  weights() {
    if (this.override) {
      const w = { wind: 0, rumble: 0, night: 0, interior: 0, flies: 0, radstorm: 0 };
      if (this.override in w) w[this.override] = 1;
      else if (PATCH[this.override]) w[this.override] = 1;
      else {
        // Named preset shortcuts
        const presets = {
          wasteland: { wind: 0.75, rumble: 0.5 },
          cave: { rumble: 0.85, wind: 0.12 },
          metro: { interior: 0.8, rumble: 0.5 },
          interior: { interior: 0.8, rumble: 0.25 },
          ruins: { wind: 0.6, rumble: 0.45, flies: 0.2 },
          night: { wind: 0.4, night: 0.8, rumble: 0.35 },
          storm: { wind: 1, rumble: 0.7, radstorm: 0.8 },
          silence: {},
        };
        Object.assign(w, presets[this.override] || presets.wasteland);
      }
      return w;
    }

    const night = this.hours < 6.2 || this.hours > 19.4;
    const dusk = (this.hours >= 17.5 && this.hours <= 20) || (this.hours >= 5 && this.hours <= 7);
    const storm = this.weather === 'radstorm' || this.weather === 'storm' || this.weather === 'rad-storm';
    const dusty = this.weather === 'dust' || this.weather === 'sandstorm' || this.weather === 'fog';

    const biome = (this.biome || '').toLowerCase();
    const irradiated = biome.includes('irrad') || biome.includes('glow') || biome.includes('crater');
    const enclosed = this.indoor || biome.includes('metro') || biome.includes('cave') || biome.includes('vault') || biome.includes('interior');

    const w = { wind: 0, rumble: 0, night: 0, interior: 0, flies: 0, radstorm: 0 };

    if (enclosed) {
      w.interior = 0.75;
      w.rumble = 0.45;
      w.wind = 0.1 + this.weatherIntensity * 0.15;
    } else {
      const base = 0.42 + this.altitude * 0.3;
      w.wind = clamp(base + this.weatherIntensity * (storm || dusty ? 0.55 : 0.22), 0, 1.1);
      w.rumble = 0.4 + this.altitude * 0.1;
      if (night) w.night = 0.7;
      if (dusk) w.night = 0.35;
      if (biome.includes('swamp') || biome.includes('ruin') || biome.includes('camp')) w.flies = 0.35;
    }

    if (storm) {
      w.radstorm = 0.5 + this.weatherIntensity * 0.5;
      w.night *= 0.4;
      w.flies = 0;
    }
    if (irradiated) w.radstorm = Math.max(w.radstorm, 0.3);

    return w;
  }

  refresh() {
    if (!this._started || !this.engine.ready) return;
    const w = this.weights();
    for (const name of LAYERS) this._setLayer(name, w[name] || 0);
    // Reverb space follows the same reasoning as the bed.
    const biome = (this.biome || '').toLowerCase();
    let env = 'wasteland';
    if (biome.includes('cave') || biome.includes('metro') || biome.includes('tunnel')) env = 'cave';
    else if (this.indoor || biome.includes('vault') || biome.includes('interior')) env = 'interior';
    else if (biome.includes('duct') || biome.includes('pipe')) env = 'duct';
    this.engine.setEnvironment(env);
  }

  _setLayer(name, target) {
    const engine = this.engine;
    const now = engine.now();
    const existing = this.layers.get(name);
    this._targets[name] = target;

    if (target <= 0.001) {
      if (existing) {
        existing.voice.dest.gain.setTargetAtTime(0.0001, now, 1.1);
        existing.voice.stop(now + 4, 1.5);
        this.layers.delete(name);
      }
      return;
    }

    if (!existing) {
      const opts = { volume: 1, gain: 0.0001, loop: true };
      if (name === 'wind') {
        opts.intensity = clamp(0.25 + this.weatherIntensity * 0.6 + this.altitude * 0.3, 0, 1);
        opts.altitude = this.altitude;
      }
      const v = engine.play(PATCH[name], opts);
      if (!v) return;
      v.protectedVoice = true;
      v.dest.gain.setTargetAtTime(target, now, 1.6);
      this.layers.set(name, { voice: v, target });
      return;
    }

    if (Math.abs(existing.target - target) > 0.02) {
      existing.target = target;
      existing.voice.dest.gain.setTargetAtTime(target, now, 1.4);
    }
  }

  // ------------------------------------------------------------------ events

  setListener(pos, forward) {
    this._listener = pos;
    if (forward) this._forward = forward;
  }

  update(dt) {
    if (!this._started || !this.engine.ready) return;

    // Layers can be stolen or expire; put anything missing back.
    for (const name of LAYERS) {
      const t = this._targets[name] || 0;
      const l = this.layers.get(name);
      if (t > 0.001 && (!l || l.voice.dead)) {
        if (l) this.layers.delete(name);
        this._setLayer(name, t);
      }
    }

    this._eventTimer -= dt;
    if (this._eventTimer > 0) return;

    const storm = this.weather === 'radstorm' || this.weather === 'storm';
    const table = storm ? EVENTS.storm : this.indoor ? EVENTS.interior : EVENTS.outdoor;
    const total = table.reduce((a, e) => a + e[1], 0);
    let roll = Math.random() * total;
    let chosen = table[0];
    for (const e of table) {
      roll -= e[1];
      if (roll <= 0) { chosen = e; break; }
    }
    const [id, , minGap, maxGap] = chosen;
    this._eventTimer = rand(minGap, maxGap);

    // Place it somewhere plausible: mid-distance, off to one side, never on top
    // of the player's head.
    const L = this._listener;
    const dist = id === 'world.collapse' || id === 'world.bell' || id === 'world.thunder'
      ? rand(120, 380)
      : rand(9, 45);
    const a = Math.random() * Math.PI * 2;
    const pos = {
      x: L.x + Math.cos(a) * dist,
      y: L.y + rand(-2, 8),
      z: L.z + Math.sin(a) * dist,
    };
    this.engine.playAt(id, pos, { volume: chance(0.3) ? rand(0.5, 0.8) : 1 });
  }
}

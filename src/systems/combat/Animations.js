import { clamp } from '../../core/Noise.js';

/**
 * Procedural animation.
 *
 * Clips are keyframe tracks, not curves-by-formula, because staging is what
 * makes a reload read as hand-animated: the weapon has to *drop and roll* so
 * the player can see the well, the magazine has to leave before the next one
 * arrives, and the bolt has to release last. Each segment is eased with
 * smootherstep so poses settle instead of sliding linearly.
 *
 * Track kinds
 *   `weapon`            additive pose offset on the viewmodel root
 *   `<nodeName>`        additive local offset on a rig node (+ optional `v`)
 *   `gripL` / `gripR`   support/trigger hand: `bind` reparents to a node
 *
 * Times are normalised 0..1; the player scales them by the clip duration, which
 * comes from the weapon's `reloadTime` / `equipTime`, so mods that change reload
 * speed retime the whole performance rather than just gating it.
 */

const smootherstep = (t) => t * t * t * (t * (t * 6 - 15) + 10);

function lerp3(a, b, t, out) {
  out[0] = a[0] + (b[0] - a[0]) * t;
  out[1] = a[1] + (b[1] - a[1]) * t;
  out[2] = a[2] + (b[2] - a[2]) * t;
  return out;
}

const ZERO = [0, 0, 0];

/** Sample one track at normalised time `t`. Mutates and returns `out`. */
export function sampleTrack(keys, t, out) {
  out.p = ZERO; out.r = ZERO; out.v = undefined; out.bind = undefined; out.pose = undefined;
  if (!keys || keys.length === 0) return out;
  if (t <= keys[0].t) {
    out.p = keys[0].p ?? ZERO; out.r = keys[0].r ?? ZERO;
    out.v = keys[0].v; out.bind = keys[0].bind; out.pose = keys[0].pose;
    return out;
  }
  const last = keys[keys.length - 1];
  if (t >= last.t) {
    out.p = last.p ?? ZERO; out.r = last.r ?? ZERO;
    out.v = last.v; out.bind = last.bind; out.pose = last.pose;
    return out;
  }
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
  const a = keys[i], bk = keys[i + 1];
  const span = Math.max(1e-6, bk.t - a.t);
  const k = smootherstep(clamp((t - a.t) / span, 0, 1));
  out.p = lerp3(a.p ?? ZERO, bk.p ?? ZERO, k, out._p);
  out.r = lerp3(a.r ?? ZERO, bk.r ?? ZERO, k, out._r);
  // stepped channels hold the earlier key so a rebind never blends
  out.v = a.v; out.bind = a.bind; out.pose = a.pose;
  return out;
}

export function makeSampleSlot() {
  return { p: ZERO, r: ZERO, v: undefined, bind: undefined, pose: undefined, _p: [0, 0, 0], _r: [0, 0, 0] };
}

// ---------------------------------------------------------------- clip player

export class ClipPlayer {
  constructor() {
    this.clip = null;
    this.time = 0;
    this.duration = 0;
    this._eventIdx = 0;
    this._slot = makeSampleSlot();
    this.onEvent = null;
  }

  get playing() { return this.clip !== null; }
  get normalized() { return this.duration > 0 ? clamp(this.time / this.duration, 0, 1) : 0; }

  play(clip, duration, onEvent = null) {
    if (!clip) return false;
    this.clip = clip;
    this.duration = Math.max(0.01, duration ?? clip.duration ?? 1);
    this.time = 0;
    this._eventIdx = 0;
    this.onEvent = onEvent;
    return true;
  }

  stop() {
    this.clip = null;
    this.time = 0;
    this.onEvent = null;
  }

  /** Advance and fire crossed events. Returns true while still playing. */
  advance(dt) {
    if (!this.clip) return false;
    this.time += dt;
    const n = this.normalized;
    const ev = this.clip.events;
    if (ev) {
      while (this._eventIdx < ev.length && ev[this._eventIdx].t <= n) {
        this.onEvent?.(ev[this._eventIdx]);
        this._eventIdx++;
      }
    }
    if (this.time >= this.duration) {
      // Take the callback first: `stop()` clears it, and notifying afterwards
      // meant "end" was never delivered — so equipping a weapon never finished
      // and the gun in your hands could not be fired.
      const finished = this.clip, notify = this.onEvent;
      this.stop();
      notify?.({ t: 1, phase: 'end', clip: finished.id });
      return false;
    }
    return true;
  }

  /** @param {(name:string, slot:object)=>void} visit */
  sampleAll(visit) {
    if (!this.clip) return;
    const n = this.normalized;
    for (const name of Object.keys(this.clip.tracks)) {
      visit(name, sampleTrack(this.clip.tracks[name], n, this._slot));
    }
  }
}

// -------------------------------------------------------------- clip factory

const D = Math.PI / 180;

/** Weapon-root poses reused across clips. Camera space: +x right, +y up, −z fwd. */
const POSE = {
  rest: { p: [0, 0, 0], r: [0, 0, 0] },
  lowered: { p: [-0.020, -0.075, 0.045], r: [22 * D, 26 * D, -16 * D] },
  loweredDeep: { p: [-0.030, -0.130, 0.070], r: [40 * D, 34 * D, -22 * D] },
  tiltIn: { p: [-0.045, -0.050, 0.030], r: [10 * D, 40 * D, -34 * D] },
  away: { p: [0.030, -0.240, 0.060], r: [-46 * D, -18 * D, 12 * D] },
};

const K = (t, pose, extra = {}) => ({ t, p: pose.p, r: pose.r, ...extra });

/** Magazine-fed reload: drop, fetch, seat, slap, release. */
function magazineReload(meta) {
  const drop = meta.magDrop ?? -0.16;
  const dropZ = meta.magDropZ ?? 0.04;
  return {
    id: 'reload',
    tracks: {
      weapon: [
        K(0.00, POSE.rest),
        K(0.14, POSE.tiltIn),
        K(0.62, POSE.tiltIn),
        K(0.78, POSE.lowered),
        K(1.00, POSE.rest),
      ],
      magazine: [
        { t: 0.00, p: [0, 0, 0], v: true },
        { t: 0.16, p: [0, 0, 0], v: true },
        { t: 0.30, p: [0, drop, dropZ], v: true },
        { t: 0.33, p: [0, drop * 2.2, dropZ * 2.2], v: false },
        { t: 0.50, p: [0, drop * 1.8, dropZ * 1.4], v: true },
        { t: 0.66, p: [0, 0, 0], v: true },
        { t: 1.00, p: [0, 0, 0], v: true },
      ],
      slide: [
        { t: 0.00, p: [0, 0, 0] },
        { t: 0.76, p: [0, 0, 0] },
        { t: 0.82, p: [0, 0, meta.slideTravel ?? 0.024] },
        { t: 0.90, p: [0, 0, 0] },
      ],
      gripL: [
        { t: 0.00, bind: 'gripL', pose: 'auto', p: [0, 0, 0] },
        { t: 0.14, bind: null },
        { t: 0.30, bind: 'magazine', pose: 'pistol', p: [-0.010, -0.030, 0.010], r: [0, 0, 0] },
        { t: 0.68, bind: 'magazine', pose: 'pistol', p: [-0.010, -0.038, 0.010], r: [0, 0, 0] },
        { t: 0.74, bind: null },
        { t: 0.86, bind: 'gripL', pose: 'auto', p: [0, 0, 0] },
      ],
    },
    events: [
      { t: 0.05, phase: 'start' },
      { t: 0.30, phase: 'magOut' },
      { t: 0.66, phase: 'magIn' },
      { t: 0.84, phase: 'boltRelease' },
      { t: 0.95, phase: 'ready' },
    ],
  };
}

/** Pan/drum swap — two hands, a lot of weight, a satisfying clunk. */
function drumReload(meta) {
  const drop = meta.magDrop ?? -0.14;
  return {
    id: 'reload',
    tracks: {
      weapon: [
        K(0.00, POSE.rest),
        K(0.16, POSE.loweredDeep),
        K(0.70, POSE.loweredDeep),
        K(0.86, POSE.lowered),
        K(1.00, POSE.rest),
      ],
      magazine: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 0.22, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 0.36, p: [0, drop * 0.5, 0.02], r: [0.5, 0, 0], v: true },
        { t: 0.40, p: [0, drop * 1.8, 0.06], r: [1.2, 0, 0], v: false },
        { t: 0.56, p: [0, drop * 1.6, 0.05], r: [-0.7, 0, 0], v: true },
        { t: 0.74, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 1.00, p: [0, 0, 0], r: [0, 0, 0], v: true },
      ],
      drum: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 0.22, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 0.36, p: [0, -0.05, 0.02], r: [0.4, 0, 0], v: true },
        { t: 0.40, p: [0, -0.22, 0.08], r: [1.1, 0, 0], v: false },
        { t: 0.56, p: [0, -0.20, 0.06], r: [-0.6, 0, 0], v: true },
        { t: 0.74, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 1.00, p: [0, 0, 0], r: [0, 0, 0], v: true },
      ],
      chargingHandle: [
        { t: 0.00, p: [0, 0, 0] },
        { t: 0.80, p: [0, 0, 0] },
        { t: 0.88, p: [0, 0, 0.030] },
        { t: 0.94, p: [0, 0, 0] },
      ],
      gripL: [
        { t: 0.00, bind: 'gripL', pose: 'auto' },
        { t: 0.18, bind: 'drum', pose: 'support', p: [-0.055, 0.010, 0], r: [0, 0, 0] },
        { t: 0.42, bind: null },
        { t: 0.56, bind: 'drum', pose: 'support', p: [-0.058, 0.010, 0], r: [0, 0, 0] },
        { t: 0.78, bind: null },
        { t: 0.86, bind: 'chargingHandle', pose: 'pistol', p: [0.020, 0, 0], r: [0, 0, 0] },
        { t: 0.94, bind: 'gripL', pose: 'auto' },
      ],
    },
    events: [
      { t: 0.05, phase: 'start' },
      { t: 0.38, phase: 'magOut' },
      { t: 0.74, phase: 'magIn' },
      { t: 0.88, phase: 'boltRelease' },
      { t: 0.96, phase: 'ready' },
    ],
  };
}

/** Stripper-clip bolt reload: lift, draw, charge, close, turn down. */
function boltReload(meta) {
  const throwZ = meta.boltThrow ?? 0.050;
  const lift = meta.boltLift ?? 1.05;
  return {
    id: 'reload',
    tracks: {
      weapon: [
        K(0.00, POSE.rest),
        K(0.12, { p: [-0.040, -0.060, 0.030], r: [6 * D, 34 * D, -26 * D] }),
        K(0.80, { p: [-0.040, -0.060, 0.030], r: [6 * D, 34 * D, -26 * D] }),
        K(1.00, POSE.rest),
      ],
      bolt: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0] },
        { t: 0.14, p: [0, 0, 0], r: [0, 0, 0] },
        { t: 0.24, p: [0, 0, 0], r: [0, 0, lift] },
        { t: 0.34, p: [0, 0, throwZ], r: [0, 0, lift] },
        { t: 0.68, p: [0, 0, throwZ], r: [0, 0, lift] },
        { t: 0.80, p: [0, 0, 0], r: [0, 0, lift] },
        { t: 0.90, p: [0, 0, 0], r: [0, 0, 0] },
      ],
      clip: [
        { t: 0.00, p: [0, 0.10, 0.10], v: false },
        { t: 0.38, p: [0, 0.10, 0.10], v: false },
        { t: 0.44, p: [0, 0.045, 0.020], v: true },
        { t: 0.58, p: [0, 0.004, 0], v: true },
        { t: 0.66, p: [0, 0.004, 0], v: true },
        { t: 0.70, p: [0, 0.10, 0.10], v: false },
      ],
      gripL: [
        { t: 0.00, bind: 'gripL', pose: 'auto' },
        { t: 0.16, bind: 'bolt', pose: 'pistol', p: [0.034, -0.012, 0.004], r: [0, 0, 0] },
        { t: 0.38, bind: null },
        { t: 0.46, bind: 'clip', pose: 'pistol', p: [0, 0.020, 0.006], r: [0, 0, 0] },
        { t: 0.68, bind: null },
        { t: 0.74, bind: 'bolt', pose: 'pistol', p: [0.034, -0.012, 0.004], r: [0, 0, 0] },
        { t: 0.92, bind: 'gripL', pose: 'auto' },
      ],
    },
    events: [
      { t: 0.05, phase: 'start' },
      { t: 0.24, phase: 'boltOpen' },
      { t: 0.58, phase: 'magIn' },
      { t: 0.80, phase: 'boltClose' },
      { t: 0.96, phase: 'ready' },
    ],
  };
}

/** Cell swap: the fun part is the capacitor lever at the end. */
function cellReload() {
  return {
    id: 'reload',
    tracks: {
      weapon: [
        K(0.00, POSE.rest),
        K(0.14, POSE.tiltIn),
        K(0.66, POSE.tiltIn),
        K(0.84, POSE.lowered),
        K(1.00, POSE.rest),
      ],
      magazine: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 0.18, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 0.30, p: [0, -0.070, 0.020], r: [0.35, 0, 0], v: true },
        { t: 0.34, p: [0, -0.200, 0.060], r: [0.9, 0, 0], v: false },
        { t: 0.50, p: [0, -0.180, 0.050], r: [-0.4, 0, 0], v: true },
        { t: 0.66, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 1.00, p: [0, 0, 0], r: [0, 0, 0], v: true },
      ],
      chargingHandle: [
        { t: 0.00, p: [0, 0, 0] },
        { t: 0.72, p: [0, 0, 0] },
        { t: 0.82, p: [0, 0, 0.034] },
        { t: 0.92, p: [0, 0, 0] },
      ],
      gripL: [
        { t: 0.00, bind: 'gripL', pose: 'auto' },
        { t: 0.16, bind: 'magazine', pose: 'pistol', p: [-0.012, -0.030, 0], r: [0, 0, 0] },
        { t: 0.36, bind: null },
        { t: 0.50, bind: 'magazine', pose: 'pistol', p: [-0.012, -0.034, 0], r: [0, 0, 0] },
        { t: 0.70, bind: null },
        { t: 0.78, bind: 'chargingHandle', pose: 'pistol', p: [0.022, 0, 0], r: [0, 0, 0] },
        { t: 0.94, bind: 'gripL', pose: 'auto' },
      ],
    },
    events: [
      { t: 0.05, phase: 'start' },
      { t: 0.32, phase: 'magOut' },
      { t: 0.66, phase: 'magIn' },
      { t: 0.82, phase: 'boltRelease' },
      { t: 0.96, phase: 'ready' },
    ],
  };
}

/** Belt reload: heave the pack round, open the cover, lay the belt, slam it. */
function beltReload() {
  return {
    id: 'reload',
    tracks: {
      weapon: [
        K(0.00, POSE.rest),
        K(0.14, { p: [-0.060, -0.110, 0.060], r: [14 * D, 48 * D, -30 * D] }),
        K(0.78, { p: [-0.060, -0.110, 0.060], r: [14 * D, 48 * D, -30 * D] }),
        K(1.00, POSE.rest),
      ],
      pack: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 0.18, p: [0.050, 0.030, -0.060], r: [0, -0.6, 0], v: true },
        { t: 0.70, p: [0.050, 0.030, -0.060], r: [0, -0.6, 0], v: true },
        { t: 0.88, p: [0, 0, 0], r: [0, 0, 0], v: true },
      ],
      belt: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0], v: true },
        { t: 0.26, p: [0.020, 0.050, -0.020], r: [0, 0, 0.4], v: true },
        { t: 0.34, p: [0.060, 0.120, -0.040], r: [0, 0, 0.9], v: false },
        { t: 0.52, p: [0.040, 0.090, -0.030], r: [0, 0, 0.5], v: true },
        { t: 0.72, p: [0, 0, 0], r: [0, 0, 0], v: true },
      ],
      barrels: [
        { t: 0.00, r: [0, 0, 0] },
        { t: 0.86, r: [0, 0, 0] },
        { t: 1.00, r: [0, 0, 1.1] },
      ],
      gripL: [
        { t: 0.00, bind: 'gripL', pose: 'auto' },
        { t: 0.16, bind: 'belt', pose: 'support', p: [0, 0.030, 0], r: [0, 0, 0] },
        { t: 0.76, bind: null },
        { t: 0.90, bind: 'gripL', pose: 'auto' },
      ],
    },
    events: [
      { t: 0.05, phase: 'start' },
      { t: 0.26, phase: 'coverOpen' },
      { t: 0.62, phase: 'magIn' },
      { t: 0.80, phase: 'coverClose' },
      { t: 0.96, phase: 'ready' },
    ],
  };
}

/** Bolt-action cycle between shots — the reason a bolt gun feels deliberate. */
function boltCycle(meta) {
  const throwZ = meta.boltThrow ?? 0.050;
  const lift = meta.boltLift ?? 1.05;
  return {
    id: 'cycle',
    tracks: {
      weapon: [
        K(0.00, POSE.rest),
        K(0.20, { p: [-0.020, -0.026, 0.014], r: [3 * D, 15 * D, -11 * D] }),
        K(0.72, { p: [-0.020, -0.026, 0.014], r: [3 * D, 15 * D, -11 * D] }),
        K(1.00, POSE.rest),
      ],
      bolt: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0] },
        { t: 0.16, p: [0, 0, 0], r: [0, 0, lift] },
        { t: 0.38, p: [0, 0, throwZ], r: [0, 0, lift] },
        { t: 0.62, p: [0, 0, throwZ], r: [0, 0, lift] },
        { t: 0.82, p: [0, 0, 0], r: [0, 0, lift] },
        { t: 0.94, p: [0, 0, 0], r: [0, 0, 0] },
      ],
      gripL: [
        { t: 0.00, bind: 'gripL', pose: 'auto' },
        { t: 0.12, bind: 'bolt', pose: 'pistol', p: [0.034, -0.012, 0.004], r: [0, 0, 0] },
        { t: 0.90, bind: 'gripL', pose: 'auto' },
      ],
    },
    events: [
      { t: 0.20, phase: 'boltOpen' },
      { t: 0.42, phase: 'eject' },
      { t: 0.82, phase: 'boltClose' },
    ],
  };
}

function equipClip() {
  return {
    id: 'equip',
    tracks: {
      weapon: [
        { t: 0.00, p: [0.040, -0.300, 0.100], r: [-60 * D, -26 * D, 26 * D] },
        { t: 0.60, p: [-0.006, 0.014, -0.010], r: [5 * D, 4 * D, -4 * D] },
        { t: 0.82, p: [0.002, -0.005, 0.003], r: [-2 * D, -1 * D, 1 * D] },
        { t: 1.00, p: [0, 0, 0], r: [0, 0, 0] },
      ],
    },
    events: [{ t: 0.10, phase: 'draw' }, { t: 0.72, phase: 'ready' }],
  };
}

function holsterClip() {
  return {
    id: 'holster',
    tracks: {
      weapon: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0] },
        { t: 0.22, p: [-0.004, 0.020, -0.008], r: [4 * D, 2 * D, -2 * D] },
        { t: 1.00, p: [0.040, -0.320, 0.110], r: [-64 * D, -28 * D, 28 * D] },
      ],
    },
    events: [{ t: 0.05, phase: 'stow' }],
  };
}

/** Idle inspect — turn the gun over, check the chamber, drop it back. */
function inspectClip() {
  return {
    id: 'inspect',
    tracks: {
      weapon: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0] },
        { t: 0.22, p: [-0.055, -0.035, -0.055], r: [-6 * D, 62 * D, -14 * D] },
        { t: 0.46, p: [-0.060, -0.030, -0.060], r: [-2 * D, 92 * D, 8 * D] },
        { t: 0.70, p: [-0.040, -0.048, -0.030], r: [16 * D, 40 * D, -30 * D] },
        { t: 1.00, p: [0, 0, 0], r: [0, 0, 0] },
      ],
      slide: [
        { t: 0.00, p: [0, 0, 0] },
        { t: 0.52, p: [0, 0, 0] },
        { t: 0.60, p: [0, 0, 0.016] },
        { t: 0.70, p: [0, 0, 0] },
      ],
    },
    events: [{ t: 0.55, phase: 'inspect' }],
  };
}

/** Stock/butt bash — short, brutal, and it ends where it started. */
function bashClip() {
  return {
    id: 'bash',
    tracks: {
      weapon: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0] },
        { t: 0.18, p: [0.070, 0.030, 0.075], r: [8 * D, -34 * D, 26 * D] },
        { t: 0.38, p: [-0.060, -0.020, -0.140], r: [-4 * D, 26 * D, -20 * D] },
        { t: 0.62, p: [-0.020, -0.030, -0.020], r: [10 * D, 14 * D, -8 * D] },
        { t: 1.00, p: [0, 0, 0], r: [0, 0, 0] },
      ],
    },
    events: [{ t: 0.34, phase: 'impact' }],
  };
}

/** Jam clear: the gun bucks, you rack it twice, you swear. */
function jamClip(meta) {
  const travel = meta.slideTravel ?? meta.boltTravel ?? 0.028;
  return {
    id: 'jam',
    tracks: {
      weapon: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0] },
        { t: 0.08, p: [0.010, 0.014, 0.020], r: [-8 * D, 0, 4 * D] },
        { t: 0.24, p: [-0.038, -0.056, 0.026], r: [8 * D, 36 * D, -28 * D] },
        { t: 0.80, p: [-0.038, -0.056, 0.026], r: [8 * D, 36 * D, -28 * D] },
        { t: 1.00, p: [0, 0, 0], r: [0, 0, 0] },
      ],
      slide: [
        { t: 0.00, p: [0, 0, 0] },
        { t: 0.30, p: [0, 0, 0] },
        { t: 0.40, p: [0, 0, travel] },
        { t: 0.50, p: [0, 0, 0] },
        { t: 0.60, p: [0, 0, travel] },
        { t: 0.70, p: [0, 0, 0] },
      ],
      chargingHandle: [
        { t: 0.00, p: [0, 0, 0] },
        { t: 0.30, p: [0, 0, 0] },
        { t: 0.40, p: [0, 0, travel * 1.3] },
        { t: 0.50, p: [0, 0, 0] },
        { t: 0.60, p: [0, 0, travel * 1.3] },
        { t: 0.70, p: [0, 0, 0] },
      ],
      gripL: [
        { t: 0.00, bind: 'gripL', pose: 'auto' },
        { t: 0.26, bind: 'chargingHandle', pose: 'pistol', p: [0.024, 0, 0] },
        { t: 0.76, bind: 'gripL', pose: 'auto' },
      ],
    },
    events: [
      { t: 0.04, phase: 'jam' },
      { t: 0.40, phase: 'clear1' },
      { t: 0.60, phase: 'clear2' },
      { t: 0.90, phase: 'ready' },
    ],
  };
}

/** Melee swing: windup, whip through, follow-through, recover. */
function swingClip(heavy = false) {
  const s = heavy ? 1.4 : 1.0;
  return {
    id: 'swing',
    tracks: {
      weapon: [
        { t: 0.00, p: [0, 0, 0], r: [0, 0, 0] },
        { t: 0.22, p: [0.090 * s, 0.070 * s, 0.090 * s], r: [-28 * D * s, -48 * D, 44 * D] },
        { t: 0.44, p: [-0.110 * s, -0.030 * s, -0.150 * s], r: [26 * D * s, 62 * D, -58 * D] },
        { t: 0.62, p: [-0.130 * s, -0.090 * s, -0.040], r: [40 * D * s, 78 * D, -70 * D] },
        { t: 1.00, p: [0, 0, 0], r: [0, 0, 0] },
      ],
    },
    events: [{ t: 0.20, phase: 'windup' }, { t: 0.42, phase: 'impact' }],
  };
}

/** Overhand throw with a pin pull at the top of the windup. */
function throwClip(hasPin) {
  const tracks = {
    weapon: [
      { t: 0.00, p: [0, 0, 0], r: [0, 0, 0] },
      { t: 0.26, p: [0.030, -0.030, 0.070], r: [16 * D, -30 * D, 26 * D] },
      { t: 0.48, p: [0.060, 0.120, 0.130], r: [-56 * D, -22 * D, 18 * D] },
      { t: 0.62, p: [-0.020, 0.050, -0.220], r: [26 * D, 8 * D, -12 * D] },
      { t: 0.72, p: [0.010, -0.120, 0.040], r: [40 * D, 20 * D, -20 * D] },
      { t: 1.00, p: [0, 0, 0], r: [0, 0, 0] },
    ],
  };
  if (hasPin) {
    tracks.pin = [
      { t: 0.00, p: [0, 0, 0], v: true },
      { t: 0.20, p: [0, 0, 0], v: true },
      { t: 0.32, p: [0.080, -0.030, 0.050], v: true },
      { t: 0.36, p: [0.140, -0.120, 0.090], v: false },
    ];
    tracks.spoon = [
      { t: 0.00, r: [0, 0, 0], v: true },
      { t: 0.58, r: [0, 0, 0], v: true },
      { t: 0.64, r: [0, 0, -1.2], v: false },
    ];
  }
  return {
    id: 'throw',
    tracks,
    events: [
      { t: 0.30, phase: 'pin' },
      { t: 0.60, phase: 'release' },
      { t: 0.95, phase: 'ready' },
    ],
  };
}

const RELOADERS = {
  magazine: magazineReload,
  drum: drumReload,
  bolt: boltReload,
  cell: cellReload,
  belt: beltReload,
};

/**
 * Build the clip set for one weapon. Reload staging is chosen by
 * `def.reloadKind`; everything else is shared.
 */
export function makeClips(def, meta = {}) {
  const clips = {
    equip: equipClip(),
    holster: holsterClip(),
    inspect: inspectClip(),
    bash: bashClip(),
    jam: jamClip(meta),
  };
  const reloader = RELOADERS[def.reloadKind];
  if (reloader) clips.reload = reloader(meta);
  if (def.fireMode === 'bolt') clips.cycle = boltCycle(meta);
  if (def.fireMode === 'melee') {
    clips.swing = swingClip(def.class === 'melee' && def.weight > 6);
    clips.bash = clips.swing;
  }
  if (def.fireMode === 'thrown') {
    clips.throw = throwClip(def.id === 'fragGrenade');
    clips.bash = clips.throw;
  }
  return clips;
}

export { POSE as ANIM_POSES };

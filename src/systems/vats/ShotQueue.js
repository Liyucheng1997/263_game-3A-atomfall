import { critChanceFor, DEFAULT_LIMB_MULT } from './HitChance.js';

/**
 * The queue and the AP economy.
 *
 * A queued shot is a promise the player has already paid for: the AP comes out
 * of the pool the moment it is queued, and goes straight back on cancel. That
 * is what makes the AP bar a resource you *spend* rather than a cooldown you
 * *wait out*, and it is the whole reason V.A.T.S. is a decision.
 *
 * `killProbability` is the tactical read. It enumerates every hit/miss outcome
 * for the shots aimed at one target (the queue is AP-bounded to roughly six
 * shots, so 2^n is trivial) and sums the probability mass of the branches where
 * cumulative damage meets or exceeds the target's remaining health.
 */

const MAX_ENUM = 14;

export class ShotQueue {
  constructor() {
    /** @type {Array<{entity:object, limb:string, chance:number, ap:number, crit:boolean, damage:number, pCrit:number, name:string}>} */
    this.shots = [];
    this.spent = 0;
    this._killCache = 0;
    this._dirty = true;
  }

  clear() {
    this.shots.length = 0;
    this.spent = 0;
    this._dirty = true;
  }

  get length() { return this.shots.length; }

  push(shot) {
    this.shots.push(shot);
    this.spent += shot.ap;
    this._dirty = true;
    return shot;
  }

  pop() {
    const s = this.shots.pop();
    if (s) this.spent -= s.ap;
    this._dirty = true;
    return s ?? null;
  }

  countFor(entity) {
    let n = 0;
    for (const s of this.shots) if (s.entity === entity) n++;
    return n;
  }

  /**
   * AP cost of one trigger pull. Agility buys you shots — the classic
   * Fallout trade where AGI is the V.A.T.S. stat.
   */
  static apCostFor(weaponDef, agility = 5) {
    const base = Math.max(1, weaponDef?.apCost ?? 25);
    const mod = clamp(1 - (agility - 5) * 0.025, 0.6, 1.4);
    return Math.max(1, Math.round(base * mod));
  }

  /**
   * Expected damage of a single shot at a limb, before the hit roll.
   * Uses COMBAT's damage resistance when it is online.
   */
  static damageFor(ctx, entity, limb, weaponDef, limbMultiplier) {
    const raw = (weaponDef?.damage ?? 20) * Math.max(1, weaponDef?.pellets ?? 1);
    const mult = limbMultiplier ?? DEFAULT_LIMB_MULT[limb] ?? 1;
    let dmg = raw * mult;
    let dr = null;
    try { dr = ctx.get('combat')?.damageResistanceOf?.(entity) ?? null; } catch { dr = null; }
    if (dr) {
      const energy = weaponDef?.class === 'energy' || weaponDef?.ammoType === 'ammo_cell';
      const armour = Math.max(0, energy ? (dr.energy ?? 0) : (dr.ballistic ?? 0));
      // Fallout-style diminishing armour: never a hard wall, always a tax.
      dmg *= 1 / (1 + armour / 45);
    }
    return Math.max(1, dmg);
  }

  /**
   * Probability that the queued shots leave `entity` dead.
   * @returns {number} 0..1
   */
  killProbability(entity) {
    const mine = this.shots.filter((s) => s.entity === entity);
    if (!mine.length) return 0;
    const hp = Math.max(1, entity.health ?? entity.hp ?? entity.maxHealth ?? 100);

    if (mine.length > MAX_ENUM) {
      // Normal approximation for absurd queues.
      let mu = 0, varr = 0;
      for (const s of mine) {
        const d = expected(s);
        mu += s.chance * d;
        varr += s.chance * (1 - s.chance) * d * d;
      }
      const sd = Math.sqrt(Math.max(1e-6, varr));
      return clamp(0.5 * (1 + erf((mu - hp) / (sd * Math.SQRT2))), 0, 1);
    }

    const n = mine.length;
    let p = 0;
    for (let mask = 0; mask < (1 << n); mask++) {
      let prob = 1;
      let dmg = 0;
      for (let i = 0; i < n; i++) {
        const s = mine[i];
        if (mask & (1 << i)) { prob *= s.chance; dmg += expected(s); }
        else prob *= 1 - s.chance;
      }
      if (prob <= 0) continue;
      if (dmg >= hp) p += prob;
    }
    return clamp(p, 0, 1);
  }

  /** Every distinct target in the queue, in the order first queued. */
  targets() {
    const out = [];
    for (const s of this.shots) if (!out.includes(s.entity)) out.push(s.entity);
    return out;
  }

  /**
   * Aggregate read shown on the overlay: the best P(target drops) across the
   * targets in the queue. Cached — the overlay asks for it every frame and the
   * enumeration allocates.
   */
  bestKillProbability() {
    if (!this._dirty) return this._killCache;
    this._dirty = false;
    let best = 0;
    for (const e of this.targets()) best = Math.max(best, this.killProbability(e));
    this._killCache = best;
    return best;
  }
}

/** Expected damage of a shot, folding in its own crit probability. */
function expected(s) {
  const pc = s.crit ? 1 : s.pCrit;
  return s.damage * (1 - pc) + s.damage * s.critMult * pc;
}

export function makeShot({ entity, limb, chance, ap, damage, critMult, luck, baseCrit, forcedCrit, name, multiplier }) {
  return {
    entity,
    limb,
    chance,
    ap,
    damage,
    critMult: critMult ?? 1.5,
    multiplier: multiplier ?? 1,
    pCrit: critChanceFor(baseCrit, limb, luck),
    crit: !!forcedCrit,
    name: name ?? 'HOSTILE',
    resolved: null,
  };
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Abramowitz & Stegun 7.1.26 — plenty accurate for a HUD readout. */
function erf(x) {
  const s = x < 0 ? -1 : 1;
  const a = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * a);
  const poly = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  return s * (1 - poly * Math.exp(-a * a));
}

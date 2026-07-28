import { clamp, lerp } from '../../core/Noise.js';
import { WEAPON_DEFS } from './data/WeaponDefs.js';
import { MOD_DEFS, MOD_SLOTS, applyMods } from './data/ModDefs.js';
import { AMMO_DEFS } from './data/AmmoDefs.js';

/**
 * A weapon the player actually owns: a def, four mod slots, a magazine, and a
 * condition value that everything else reads from.
 *
 * Condition is the connective tissue of the whole system. It scales damage,
 * opens the spread cone, and past `jamBelow` it starts eating shots outright —
 * so a gun you have not maintained *feels* wrong before the Pip-Boy tells you
 * so. `repair()` is the way back, gated on the repair skill by the caller.
 */
export class WeaponInstance {
  constructor(defId, opts = {}) {
    this.def = WEAPON_DEFS[defId];
    if (!this.def) throw new Error(`WeaponInstance: unknown weapon "${defId}"`);
    this.id = defId;

    /** @type {Record<string,string>} slot -> modId */
    this.mods = {};
    for (const slot of MOD_SLOTS) {
      const list = this.def.mods?.[slot];
      if (list?.length) this.mods[slot] = list[0];
    }
    if (opts.mods) Object.assign(this.mods, opts.mods);

    this.condition = clamp(opts.condition ?? 0.92, 0, 1);
    this.ammoInMag = opts.ammoInMag ?? this.def.magazine ?? 0;
    this.heat = 0;
    this.jammed = false;
    this.fireModeIndex = 0;
    this.shotsFired = 0;
    this.roundsSinceClean = 0;

    this._stats = null;
    this.refresh();
    this.ammoInMag = Math.min(this.ammoInMag, this.magazine);
  }

  // ------------------------------------------------------------------ stats

  /** Resolve base def + installed mods into a flat stat block. Cached. */
  refresh() {
    const d = this.def;
    const s = {
      damage: d.damage,
      spread: d.spread,
      pelletSpread: d.pelletSpread ?? 0,
      range: d.range,
      fireRate: d.fireRate,
      magazine: d.magazine,
      reloadTime: d.reloadTime ?? 2,
      adsTime: d.ads?.time ?? 0.2,
      adsSpread: d.ads?.spreadMul ?? 0.3,
      recoilPitch: 1, recoilYaw: 1, recoilKick: 1, recoilClimb: 1,
      swayScale: d.swayScale ?? 1,
      crouchSpread: 1,
      heatPerShot: d.heatPerShot ?? 0,
      loudness: 1,
      sneakDamage: 1,
      muzzleScale: 1,
      spinUp: d.spinUp ?? 0,
      weight: d.weight,
      value: d.value,
      ammoType: d.ammoType,
      sightType: d.ads?.type ?? 'iron',
      scopeMag: d.ads?.scopeMag ?? 0,
      nightVision: false,
    };
    applyMods(s, Object.values(this.mods));
    s.magazine = Math.max(1, Math.round(s.magazine));
    s.value = Math.round(s.value);
    this._stats = s;
    return s;
  }

  get stats() { return this._stats; }
  get magazine() { return this._stats.magazine; }
  get ammoType() { return this._stats.ammoType; }
  get ammoDef() { return AMMO_DEFS[this._stats.ammoType] ?? null; }
  get sightType() { return this._stats.sightType; }
  get isEmpty() { return this.def.magazine > 0 && this.ammoInMag <= 0; }
  get isMelee() { return this.def.fireMode === 'melee'; }
  get isThrown() { return this.def.fireMode === 'thrown'; }
  get isEnergy() { return this.def.skill === 'energyWeapons'; }

  /** Fire modes cycle with the selector; `bolt`/`melee`/`thrown` never do. */
  get fireMode() {
    const modes = this.def.altFireModes;
    if (!modes?.length) return this.def.fireMode;
    return modes[this.fireModeIndex % modes.length];
  }

  cycleFireMode() {
    if (!this.def.altFireModes?.length) return this.def.fireMode;
    this.fireModeIndex = (this.fireModeIndex + 1) % this.def.altFireModes.length;
    return this.fireMode;
  }

  // ---------------------------------------------------------------- damage

  /**
   * Condition tax: a gun at 40% throws a quarter less energy downrange and its
   * cone opens by 60%. Deliberately non-linear so the last stretch of wear is
   * the one that hurts.
   */
  get conditionDamageMul() { return lerp(0.55, 1.0, Math.pow(this.condition, 0.65)); }
  get conditionSpreadMul() { return lerp(1.9, 1.0, Math.pow(this.condition, 0.8)); }

  effectiveDamage(skillValue = 25, chargeMul = 1) {
    const s = this._stats;
    // Skill scales the *usable* damage the way Fallout does: a novice with a
    // rifle still hurts, an expert wrings the last 25% out of it.
    const skillMul = lerp(0.75, 1.25, clamp(skillValue / 100, 0, 1));
    return s.damage * this.conditionDamageMul * skillMul * chargeMul;
  }

  // -------------------------------------------------------------- condition

  degrade(shots = 1) {
    const per = this.def.condition?.degradePerShot ?? 0;
    if (per <= 0) return;
    this.condition = clamp(this.condition - per * shots, 0, 1);
    this.roundsSinceClean += shots;
  }

  /** @returns {number} condition actually restored */
  repair(amount, repairSkill = 25) {
    const cap = clamp(0.55 + repairSkill * 0.0045, 0.55, 1.0);
    const before = this.condition;
    this.condition = clamp(Math.min(this.condition + amount, cap), 0, 1);
    if (this.condition > before) { this.jammed = false; this.roundsSinceClean = 0; }
    return this.condition - before;
  }

  /** Roll for a jam. Called once per trigger pull, before the shot resolves. */
  rollJam(rng = Math.random) {
    const c = this.def.condition;
    if (!c || this.condition >= (c.jamBelow ?? 0)) return false;
    const deficit = ((c.jamBelow ?? 0) - this.condition) / Math.max(0.001, c.jamBelow ?? 1);
    const chance = (c.jamChance ?? 0.05) * deficit * (1 + this.heat * 0.8);
    if (rng() < chance) { this.jammed = true; return true; }
    return false;
  }

  clearJam() { this.jammed = false; }

  // ------------------------------------------------------------------ heat

  addHeat(v) { this.heat = clamp(this.heat + v, 0, 1.6); }
  coolDown(dt) {
    const rate = this.def.heatCool ?? 0.4;
    this.heat = Math.max(0, this.heat - rate * dt);
  }

  // ------------------------------------------------------------------ mods

  canInstall(modId) {
    const mod = MOD_DEFS[modId];
    if (!mod) return false;
    return (this.def.mods?.[mod.slot] ?? []).includes(modId);
  }

  install(modId) {
    const mod = MOD_DEFS[modId];
    if (!mod || !this.canInstall(modId)) return false;
    this.mods[mod.slot] = modId;
    this.refresh();
    this.ammoInMag = Math.min(this.ammoInMag, this.magazine);
    return true;
  }

  /** Every mod this weapon accepts, grouped by slot, for the Pip-Boy UI. */
  availableMods() {
    const out = {};
    for (const slot of MOD_SLOTS) {
      const ids = this.def.mods?.[slot] ?? [];
      if (ids.length) out[slot] = ids.map((id) => MOD_DEFS[id]).filter(Boolean);
    }
    return out;
  }

  // ------------------------------------------------------------------ ammo

  consume(n = 1) {
    if (this.def.magazine <= 0) return true;
    if (this.ammoInMag < n) return false;
    this.ammoInMag -= n;
    this.shotsFired += n;
    return true;
  }

  /** @returns {number} rounds loaded */
  fillFrom(available) {
    const need = this.magazine - this.ammoInMag;
    const take = Math.max(0, Math.min(need, available));
    this.ammoInMag += take;
    return take;
  }

  serialize() {
    return { id: this.id, mods: { ...this.mods }, condition: this.condition, ammoInMag: this.ammoInMag };
  }

  static deserialize(data) {
    return new WeaponInstance(data.id, data);
  }
}

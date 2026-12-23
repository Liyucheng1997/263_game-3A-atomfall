import { clamp } from './Noise.js';

/**
 * Authoritative, serializable player + world state. No Three.js objects live
 * here — only plain data — so a save is `JSON.stringify(state.serialize())`.
 *
 * Modules never mutate fields directly; they call the methods below, which
 * emit bus events so UI (Pip-Boy, HUD) stays in sync without polling.
 */

export const SPECIAL_KEYS = ['strength', 'perception', 'endurance', 'charisma', 'intelligence', 'agility', 'luck'];

export const SKILL_KEYS = [
  'smallGuns', 'energyWeapons', 'explosives', 'melee', 'unarmed',
  'sneak', 'lockpick', 'science', 'repair', 'medicine', 'speech', 'barter', 'survival',
];

export const LIMBS = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];

const XP_CURVE = (lvl) => Math.round(75 * lvl + 12.5 * lvl * lvl);

export class GameState {
  constructor(bus) {
    this.bus = bus;

    this.player = {
      name: 'SHELTER BORN',   // invented equivalent — CONTRACTS §5 forbids the trademarked term
      level: 1,
      xp: 0,
      xpToNext: XP_CURVE(1),
      skillPoints: 0,

      special: { strength: 6, perception: 6, endurance: 6, charisma: 4, intelligence: 7, agility: 6, luck: 5 },
      skills: {},   // filled below — derived from SPECIAL, not a flat number

      hp: 145,
      maxHp: 145,
      ap: 82,
      maxAp: 82,
      rads: 0,
      maxRads: 1000,

      /** Per-limb condition 0..1. Crippled at 0 — drives aim sway, limp, blur. */
      limbs: Object.fromEntries(LIMBS.map((k) => [k, 1])),

      carryWeight: 0,
      maxCarryWeight: 200,
      caps: 137,

      /** Status effects: { id, label, expiresAt, mods } */
      effects: [],
    };

    this.player.skills = this._initialSkills();
    // Vitals follow the attributes from the first second, not the first level-up.
    { const d = this.derived(); Object.assign(this.player, { maxHp: d.maxHp, hp: d.maxHp, maxAp: d.maxAp, ap: d.maxAp, maxCarryWeight: d.maxCarryWeight }); }

    /**
     * Free-form persistent store for modules that need to remember things
     * across a session — per-NPC conversation memory, puzzle progress, and so
     * on. Included in `serialize()`, unlike a module-local Map.
     */
    this.memory = new Map();

    /** @type {Array<{id:string, defId:string, count:number, meta?:object}>} */
    this.inventory = [];
    this.equipped = { weapon: null, armor: null, headgear: null };

    this.quests = new Map();
    this.factions = new Map([
      ['brotherhood', 0],
      ['raiders', -25],
      ['settlers', 10],
      ['enclave', -60],
      ['ghouls', 0],
    ]);

    this.flags = new Set();
    this.discovered = new Set();
    this.notes = [];

    this.world = { time: 8.25, day: 1, weather: 'clear', radStormIntensity: 0 };

    this.stats = { kills: 0, shotsFired: 0, hits: 0, headshots: 0, locksPicked: 0, terminalsHacked: 0, distanceWalked: 0 };
  }

  /**
   * Starting skills derived from SPECIAL, in the series' own tradition:
   * `2 + 2×governing attribute + luck/2`, with three tag skills favoured.
   *
   * A flat starting value across every skill makes each dialogue check render
   * as an identically-locked grey line, which drains the appeal of showing the
   * checks at all — the interest comes from a jagged profile where your build
   * visibly opens some doors and closes others.
   */
  _initialSkills() {
    const s = this.player.special;
    const governing = {
      smallGuns: s.agility, energyWeapons: s.perception, explosives: s.perception,
      melee: s.strength, unarmed: s.endurance, sneak: s.agility,
      lockpick: s.perception, science: s.intelligence, repair: s.intelligence,
      medicine: s.intelligence, speech: s.charisma, barter: s.charisma,
      survival: s.endurance,
    };
    const tagged = new Set(['smallGuns', 'science', 'speech']);
    const out = {};
    for (const key of SKILL_KEYS) {
      const base = 2 + 2 * (governing[key] ?? 5) + Math.floor(s.luck / 2);
      out[key] = clamp(base + (tagged.has(key) ? 15 : 0), 1, 100);
    }
    return out;
  }

  /** Persistent key/value store — see `this.memory`. */
  remember(key, value) {
    this.memory.set(key, value);
    this.bus.emit('state:memory', { key, value });
  }

  recall(key, fallback = undefined) {
    return this.memory.has(key) ? this.memory.get(key) : fallback;
  }

  // ---------------------------------------------------------------- derived

  /** Fallout-style derived attributes, recomputed on demand. */
  derived() {
    const s = this.player.special;
    const lvl = this.player.level;
    return {
      maxHp: 95 + s.endurance * 12 + lvl * 5,
      maxAp: 65 + s.agility * 4 + Math.floor(lvl * 0.8),
      maxCarryWeight: 150 + s.strength * 10,
      critChance: 0.01 * s.luck + 0.02,
      critMultiplier: 1.5 + s.luck * 0.05,
      apRegen: 7.5 + s.agility * 0.9,
      /** Spread multiplier — higher agility & perception tighten the cone. */
      steadiness: clamp(1.35 - s.agility * 0.045 - s.perception * 0.03, 0.35, 1.4),
      /** How fast a limb cripples under fire. */
      limbToughness: 0.6 + s.endurance * 0.07,
      sneakBase: 0.18 + s.agility * 0.03 + this.player.skills.sneak * 0.004,
      radResist: clamp(s.endurance * 0.02, 0, 0.85),
    };
  }

  refreshDerived() {
    const d = this.derived();
    const hpRatio = this.player.maxHp ? this.player.hp / this.player.maxHp : 1;
    this.player.maxHp = d.maxHp;
    this.player.maxAp = d.maxAp;
    this.player.maxCarryWeight = d.maxCarryWeight;
    this.player.hp = clamp(Math.round(d.maxHp * hpRatio), 1, d.maxHp);
    this.bus.emit('state:derived', d);
    return d;
  }

  // ------------------------------------------------------------------ vitals

  damage(amount, { limb = 'torso', source = 'unknown' } = {}) {
    if (amount <= 0) return 0;
    const before = this.player.hp;
    this.player.hp = clamp(this.player.hp - amount, 0, this.player.maxHp);

    if (this.player.limbs[limb] !== undefined) {
      const d = this.derived();
      const limbLoss = (amount / 100) / d.limbToughness;
      const was = this.player.limbs[limb];
      this.player.limbs[limb] = clamp(was - limbLoss, 0, 1);
      if (was > 0 && this.player.limbs[limb] <= 0) {
        this.bus.emit('player:limbCrippled', { limb });
      }
    }

    this.bus.emit('player:damaged', { amount, limb, source, hp: this.player.hp });
    if (before > 0 && this.player.hp <= 0) this.bus.emit('player:died', { source });
    return amount;
  }

  heal(amount, limb = null) {
    this.player.hp = clamp(this.player.hp + amount, 0, this.player.maxHp);
    if (limb && this.player.limbs[limb] !== undefined) {
      this.player.limbs[limb] = clamp(this.player.limbs[limb] + amount / 60, 0, 1);
    }
    this.bus.emit('player:healed', { amount, hp: this.player.hp });
  }

  addRads(amount) {
    const resist = this.derived().radResist;
    const applied = amount * (1 - resist);
    this.player.rads = clamp(this.player.rads + applied, 0, this.player.maxRads);
    this.bus.emit('player:rads', { rads: this.player.rads, delta: applied });
    return applied;
  }

  spendAp(amount) {
    if (this.player.ap < amount) return false;
    this.player.ap -= amount;
    this.bus.emit('player:ap', { ap: this.player.ap });
    return true;
  }

  regenAp(dt) {
    const d = this.derived();
    if (this.player.ap < this.player.maxAp) {
      this.player.ap = clamp(this.player.ap + d.apRegen * dt, 0, this.player.maxAp);
    }
  }

  // -------------------------------------------------------------- progression

  awardXp(amount, reason = '') {
    this.player.xp += amount;
    this.bus.emit('player:xp', { amount, reason, total: this.player.xp });
    while (this.player.xp >= this.player.xpToNext) {
      this.player.xp -= this.player.xpToNext;
      this.player.level += 1;
      this.player.skillPoints += 10 + Math.floor(this.player.special.intelligence * 0.5);
      this.player.xpToNext = XP_CURVE(this.player.level);
      this.refreshDerived();
      this.player.hp = this.player.maxHp;
      this.bus.emit('player:levelUp', { level: this.player.level });
    }
  }

  /**
   * Spend earned points on a SPECIAL attribute or a skill.
   *
   * The level-up UI should route through here rather than writing
   * `player.skills` directly, so validation, derived-stat refresh and the
   * change event all happen in one place.
   *
   * @param {'special'|'skill'} kind
   * @returns {{ ok: boolean, reason?: string, value?: number }}
   */
  allocate(kind, key, points = 1) {
    if (points <= 0) return { ok: false, reason: 'points must be positive' };
    if (this.player.skillPoints < points) return { ok: false, reason: 'not enough points' };

    if (kind === 'special') {
      if (!SPECIAL_KEYS.includes(key)) return { ok: false, reason: `unknown attribute "${key}"` };
      // SPECIAL is expensive and capped — one point of it is worth many skill points.
      const cost = points * 4;
      if (this.player.skillPoints < cost) return { ok: false, reason: 'SPECIAL costs 4 points each' };
      if (this.player.special[key] + points > 10) return { ok: false, reason: 'attribute is capped at 10' };
      this.player.special[key] += points;
      this.player.skillPoints -= cost;
      this.refreshDerived();
      this.bus.emit('state:allocated', { kind, key, value: this.player.special[key], remaining: this.player.skillPoints });
      return { ok: true, value: this.player.special[key] };
    }

    if (kind === 'skill') {
      if (!SKILL_KEYS.includes(key)) return { ok: false, reason: `unknown skill "${key}"` };
      if (this.player.skills[key] + points > 100) return { ok: false, reason: 'skill is capped at 100' };
      this.player.skills[key] += points;
      this.player.skillPoints -= points;
      this.bus.emit('state:allocated', { kind, key, value: this.player.skills[key], remaining: this.player.skillPoints });
      return { ok: true, value: this.player.skills[key] };
    }

    return { ok: false, reason: `unknown kind "${kind}"` };
  }

  /**
   * Restore the player after death. There is no save system, so this is a
   * respawn rather than a load: vitals and limbs are restored, rads are halved,
   * and caps are docked as the cost of dying. Progression is kept.
   */
  respawn() {
    this.refreshDerived();
    this.player.hp = this.player.maxHp;
    this.player.ap = this.player.maxAp;
    this.player.rads = Math.floor(this.player.rads * 0.5);
    for (const limb of LIMBS) this.player.limbs[limb] = 1;
    this.player.effects = this.player.effects.filter((e) => e.persistThroughDeath);
    const toll = Math.min(this.player.caps, 25 + this.player.level * 5);
    this.player.caps -= toll;
    this.bus.emit('player:respawned', { capsLost: toll });
    return { capsLost: toll };
  }

  /** Fallout-style percentile roll against a skill, with luck nudging ties. */
  skillCheck(skill, difficulty) {
    const value = this.player.skills[skill] ?? 0;
    const luck = this.player.special.luck;
    const roll = Math.random() * 100;
    const target = value + luck * 1.5;
    const pass = roll <= target - difficulty;
    this.bus.emit('state:skillCheck', { skill, difficulty, value, roll, pass });
    return pass;
  }

  // ---------------------------------------------------------------- inventory

  addItem(defId, count = 1, meta = undefined) {
    const stack = this.inventory.find((i) => i.defId === defId && !i.meta && !meta);
    if (stack) stack.count += count;
    else this.inventory.push({ id: `${defId}#${Math.random().toString(36).slice(2, 8)}`, defId, count, meta });
    this.bus.emit('inventory:changed', { defId, count });
    return true;
  }

  removeItem(defId, count = 1) {
    const idx = this.inventory.findIndex((i) => i.defId === defId);
    if (idx < 0) return false;
    const item = this.inventory[idx];
    item.count -= count;
    if (item.count <= 0) this.inventory.splice(idx, 1);
    this.bus.emit('inventory:changed', { defId, count: -count });
    return true;
  }

  countItem(defId) {
    return this.inventory.filter((i) => i.defId === defId).reduce((a, b) => a + b.count, 0);
  }

  equip(slot, itemId) {
    this.equipped[slot] = itemId;
    this.bus.emit('inventory:equipped', { slot, itemId });
  }

  // ------------------------------------------------------------ world / quest

  setFlag(flag) {
    if (this.flags.has(flag)) return;
    this.flags.add(flag);
    this.bus.emit('state:flag', { flag });
  }

  hasFlag(flag) {
    return this.flags.has(flag);
  }

  adjustFaction(faction, delta) {
    const next = clamp((this.factions.get(faction) ?? 0) + delta, -100, 100);
    this.factions.set(faction, next);
    this.bus.emit('state:faction', { faction, value: next, delta });
  }

  discover(locationId, label) {
    if (this.discovered.has(locationId)) return;
    this.discovered.add(locationId);
    this.awardXp(15, `discovered ${label}`);
    this.bus.emit('world:discovered', { locationId, label });
  }

  /** Inverse of `serialize()`. Unknown or missing fields keep their defaults. */
  deserialize(json) {
    const d = JSON.parse(json);
    Object.assign(this.player, d.player);
    this.inventory = d.inventory ?? [];
    Object.assign(this.equipped, d.equipped);
    this.quests = new Map(d.quests ?? []);
    this.factions = new Map(d.factions ?? []);
    this.memory = new Map(d.memory ?? []);
    this.flags = new Set(d.flags ?? []);
    this.discovered = new Set(d.discovered ?? []);
    Object.assign(this.world, d.world);
    Object.assign(this.stats, d.stats);
    this.player.effects = [];
    this.refreshDerived();
    this.bus.emit('state:restored');
  }

  serialize() {
    return JSON.stringify({
      player: this.player,
      inventory: this.inventory,
      equipped: this.equipped,
      quests: [...this.quests.entries()],
      factions: [...this.factions.entries()],
      memory: [...this.memory.entries()],
      flags: [...this.flags],
      discovered: [...this.discovered],
      world: this.world,
      stats: this.stats,
    });
  }
}

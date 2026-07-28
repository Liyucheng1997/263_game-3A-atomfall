import { clamp, lerp } from '../../core/Noise.js';
import { ARMOR_DEFS, ARMOR_SLOTS, ARMOR_SETS, DEFAULT_LOADOUT, BODY_PROFILES } from './data/ArmorDefs.js';

/**
 * Armour, damage resistance, and the power-armour frame.
 *
 * Resistance is a **diminishing-returns curve, never flat subtraction**:
 *
 *     reduction = DR / (DR + K · incomingDamage)
 *
 * Two properties fall out of that and both matter for balance. Stacking DR
 * never reaches immunity — it approaches the 0.85 cap asymptotically. And a big
 * hit punches through armour that shrugs off a small one, because the incoming
 * damage sits in the denominator. A .308 to a raider's scrap cuirass gets most
 * of the way in; a 10mm round does not.
 *
 * `damageResistanceOf(entity)` is published on the combat service so VATS,
 * ENTITIES and COMBAT all quote the same numbers to the player.
 */

const K = 2.2;
const MAX_REDUCTION = 0.85;
/** Nothing is ever fully stopped — a fraction always gets through. */
const MIN_THROUGH = 0.12;

export function resistanceCurve(damage, dr) {
  if (dr <= 0 || damage <= 0) return 0;
  return Math.min(MAX_REDUCTION, dr / (dr + K * damage));
}

export function applyResistance(damage, dr) {
  const reduced = damage * (1 - resistanceCurve(damage, dr));
  return Math.max(damage * MIN_THROUGH, reduced);
}

export class ArmorSystem {
  constructor(ctx) {
    this.ctx = ctx;
    /** @type {Record<string, {id:string, condition:number}|null>} */
    this.worn = { head: null, chest: null, arms: null, legs: null };
    this.bodyProfile = BODY_PROFILES.normal;
    this._cache = null;
    this._hudFrame = null;
    this._fusionDrain = 0;

    for (const [slot, id] of Object.entries(DEFAULT_LOADOUT)) this.equip(slot, id, { silent: true });
    this._recompute();
  }

  // ---------------------------------------------------------------- equip

  equip(slot, armorId, { silent = false, condition = null } = {}) {
    if (!ARMOR_SLOTS.includes(slot)) return false;
    if (armorId === null) {
      this.worn[slot] = null;
    } else {
      const def = ARMOR_DEFS[armorId];
      if (!def || def.slot !== slot) return false;
      this.worn[slot] = { id: armorId, condition: condition ?? def.condition ?? 1 };
    }
    this._recompute();
    if (!silent) {
      this.ctx?.bus.emit('combat:armorChanged', {
        slot, armorId, resistances: this.resistances(), body: this.bodyProfile.id,
      });
    }
    return true;
  }

  /** Equip a whole set by family name, e.g. 'power' or 'combat'. */
  equipSet(setName) {
    let any = false;
    for (const def of Object.values(ARMOR_DEFS)) {
      if (def.set === setName) any = this.equip(def.slot, def.id, { silent: true }) || any;
    }
    this._recompute();
    this.ctx?.bus.emit('combat:armorChanged', {
      slot: 'all', armorId: setName, resistances: this.resistances(), body: this.bodyProfile.id,
    });
    return any;
  }

  pieces() {
    const out = {};
    for (const slot of ARMOR_SLOTS) {
      const w = this.worn[slot];
      out[slot] = w ? { ...ARMOR_DEFS[w.id], condition: w.condition } : null;
    }
    return out;
  }

  // ----------------------------------------------------------- resistances

  _recompute() {
    let ballistic = 0, energy = 0, rad = 0, weight = 0;
    const sets = new Map();
    let powerPieces = 0;

    for (const slot of ARMOR_SLOTS) {
      const w = this.worn[slot];
      if (!w) continue;
      const def = ARMOR_DEFS[w.id];
      if (!def) continue;
      // A wrecked plate protects proportionally less, but never nothing.
      const cond = lerp(0.35, 1, clamp(w.condition, 0, 1));
      ballistic += def.ballistic * cond;
      energy += def.energy * cond;
      rad += def.rad * cond;
      weight += def.weight;
      sets.set(def.set, (sets.get(def.set) ?? 0) + 1);
      if (def.powerArmor) powerPieces++;
    }

    let setName = null;
    for (const [name, count] of sets) {
      if (count === ARMOR_SLOTS.length) {
        setName = name;
        const bonus = ARMOR_SETS[name]?.bonus ?? {};
        ballistic += bonus.ballistic ?? 0;
        energy += bonus.energy ?? 0;
        rad += bonus.rad ?? 0;
      }
    }

    const wasPower = this.bodyProfile.id === 'power';
    const isPower = powerPieces >= 3;
    this.bodyProfile = isPower ? BODY_PROFILES.power : BODY_PROFILES.normal;

    this._cache = {
      ballistic: Math.max(0, ballistic),
      energy: Math.max(0, energy),
      rad: Math.max(0, rad),
      weight, set: setName, powerPieces,
    };

    if (wasPower !== isPower) this._onBodyChanged(isPower);
    return this._cache;
  }

  resistances() {
    return this._cache ?? this._recompute();
  }

  /**
   * Public, shared with ENTITIES and VATS.
   * @param {object|null} entity omit or pass null for the player
   */
  damageResistanceOf(entity) {
    if (!entity || entity === 'player') {
      const r = this.resistances();
      return { ballistic: r.ballistic, energy: r.energy, rad: r.rad };
    }
    // Prefer whatever ENTITIES publishes; degrade gracefully to a health-scaled
    // guess so VATS hit previews never show NaN for a freshly-spawned def.
    const explicit = entity.resistances ?? entity.def?.resistances ?? entity.armor;
    if (explicit) {
      return {
        ballistic: explicit.ballistic ?? 0,
        energy: explicit.energy ?? 0,
        rad: explicit.rad ?? 0,
      };
    }
    const hp = entity.maxHealth ?? entity.health ?? 50;
    const scale = clamp((hp - 40) / 260, 0, 1);
    return { ballistic: scale * 42, energy: scale * 34, rad: scale * 60 };
  }

  // -------------------------------------------------------------- incoming

  /**
   * Resolve a hit on the player: resistance curve, limb multiplier, armour
   * wear, then hand it to GameState so HUD/Pip-Boy stay authoritative.
   */
  applyDamageToPlayer(amount, { type = 'ballistic', limb = 'torso', source = 'unknown', pierce = 0 } = {}) {
    const r = this.resistances();
    let dr = type === 'energy' ? r.energy : type === 'rad' ? r.rad : r.ballistic;
    dr *= clamp(1 - pierce, 0, 1);

    if (type === 'rad') {
      const applied = this.ctx.state.addRads(amount * (1 - resistanceCurve(amount, dr)));
      return applied;
    }

    const final = applyResistance(amount, dr);
    // Wear the plate covering the limb that got hit.
    const slot = limb === 'head' ? 'head'
      : limb === 'leftArm' || limb === 'rightArm' ? 'arms'
      : limb === 'leftLeg' || limb === 'rightLeg' ? 'legs' : 'chest';
    this.damageArmor(slot, final * 0.0016);

    this.ctx.state.damage(final, { limb, source });
    return final;
  }

  damageArmor(slot, amount) {
    const w = this.worn[slot];
    if (!w) return;
    w.condition = clamp(w.condition - amount, 0, 1);
    this._recompute();
  }

  repairArmor(slot, amount, repairSkill = 25) {
    const w = this.worn[slot];
    if (!w) return 0;
    const cap = clamp(0.55 + repairSkill * 0.0045, 0.55, 1);
    const before = w.condition;
    w.condition = clamp(Math.min(w.condition + amount, cap), 0, 1);
    this._recompute();
    return w.condition - before;
  }

  // ---------------------------------------------------------- power armour

  _onBodyChanged(isPower) {
    const profile = this.bodyProfile;
    this.ctx?.bus.emit('combat:bodyChanged', {
      body: profile.id,
      footstepWeight: profile.footstepWeight,
      viewArms: profile.viewArms,
      meleeBonus: profile.meleeBonus,
      carryBonus: profile.carryBonus,
    });
    // Power armour genuinely changes what the player can haul.
    const st = this.ctx?.state;
    if (st) {
      st.player.maxCarryWeight = st.derived().maxCarryWeight + (isPower ? profile.carryBonus : 0);
    }
    this.setHudFrame(isPower);
  }

  /**
   * The helmet's own frame, drawn over everything. Deliberately ours rather
   * than HUD's: it is a property of the armour, appears the instant the frame
   * seals, and HUD should not have to know power armour exists.
   */
  setHudFrame(on) {
    if (on && !this._hudFrame) {
      const el = document.createElement('div');
      el.id = 'combat-pa-frame';
      el.style.cssText = [
        'position:fixed', 'inset:0', 'pointer-events:none', 'z-index:40',
        'opacity:0', 'transition:opacity 420ms ease',
      ].join(';');
      el.innerHTML = `
<svg viewBox="0 0 1000 600" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%">
  <defs>
    <radialGradient id="paVig" cx="50%" cy="50%" r="62%">
      <stop offset="60%" stop-color="rgba(0,0,0,0)"/>
      <stop offset="100%" stop-color="rgba(6,10,6,0.82)"/>
    </radialGradient>
    <linearGradient id="paGlass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="rgba(150,255,180,0.09)"/>
      <stop offset="55%" stop-color="rgba(120,220,150,0.015)"/>
      <stop offset="100%" stop-color="rgba(80,180,110,0.06)"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="600" fill="url(#paGlass)"/>
  <rect width="1000" height="600" fill="url(#paVig)"/>
  <path d="M0,0 H1000 V64 L890,110 H110 L0,64 Z" fill="rgba(10,14,10,0.92)"/>
  <path d="M0,600 H1000 V536 L890,486 H110 L0,536 Z" fill="rgba(10,14,10,0.92)"/>
  <path d="M0,64 L110,110 V486 L0,536 Z" fill="rgba(10,14,10,0.9)"/>
  <path d="M1000,64 L890,110 V486 L1000,536 Z" fill="rgba(10,14,10,0.9)"/>
  <path d="M110,110 H890 V486 H110 Z" fill="none" stroke="rgba(126,255,154,0.30)" stroke-width="2"/>
  <path d="M118,118 H882 V478 H118 Z" fill="none" stroke="rgba(126,255,154,0.12)" stroke-width="1"/>
  <g stroke="rgba(126,255,154,0.42)" stroke-width="3" fill="none">
    <path d="M150,110 V140 M850,110 V140 M150,486 V456 M850,486 V456"/>
    <path d="M110,150 H140 M890,150 H860 M110,446 H140 M890,446 H860"/>
  </g>
  <g fill="rgba(126,255,154,0.55)" font-family="monospace" font-size="15" letter-spacing="3">
    <text x="128" y="470">T-49 FRAME NOMINAL</text>
    <text x="872" y="470" text-anchor="end">SEAL: GREEN</text>
  </g>
  <g stroke="rgba(0,0,0,0.35)" stroke-width="1">
    ${Array.from({ length: 60 }, (_, i) => `<line x1="110" y1="${112 + i * 6.2}" x2="890" y2="${112 + i * 6.2}"/>`).join('')}
  </g>
</svg>`;
      document.body.appendChild(el);
      this._hudFrame = el;
      requestAnimationFrame(() => { el.style.opacity = '1'; });
    } else if (!on && this._hudFrame) {
      const el = this._hudFrame;
      this._hudFrame = null;
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 460);
    }
  }

  /** Power armour burns a fusion core over time. Returns true while powered. */
  tickPower(dt) {
    if (this.bodyProfile.id !== 'power') return true;
    this._fusionDrain += dt;
    if (this._fusionDrain >= 1200) {           // ~20 minutes per core
      this._fusionDrain = 0;
      const st = this.ctx?.state;
      if (st && st.countItem('ammo_fusion') > 0) {
        st.removeItem('ammo_fusion', 1);
        this.ctx.bus.emit('ui:notify', { text: 'FUSION CORE DEPLETED — SWAPPING', kind: 'warn' });
      } else {
        this.ctx?.bus.emit('ui:notify', { text: 'FRAME POWER LOST — SERVOS LOCKED', kind: 'bad' });
        return false;
      }
    }
    return true;
  }

  serialize() {
    return { worn: JSON.parse(JSON.stringify(this.worn)) };
  }

  dispose() {
    this.setHudFrame(false);
  }
}

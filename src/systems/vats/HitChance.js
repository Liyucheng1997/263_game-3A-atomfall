/**
 * V.A.T.S. hit probability — the honest maths.
 *
 * The number on screen is the number that gets rolled. There is no hidden fudge
 * factor, no "first shot always hits", no difficulty ramp. Everything below is
 * documented in `README.md` with the same variable names.
 *
 * The model is a 2D Gaussian aim error against a circular target:
 *
 *   r     = angular radius of the limb as seen from the muzzle
 *   sigma = angular standard deviation of the aim error
 *   P     = 1 - exp(-r² / 2sigma²)          (Rayleigh CDF)
 *
 * `sigma` starts at the weapon's mechanical spread, is multiplied down by the
 * V.A.T.S. targeting computer's assist, and then multiplied by a chain of
 * penalty factors — skill, perception, range, target motion, weapon condition,
 * crippled arms, stance, light. Everything that makes you worse at shooting
 * makes `sigma` bigger, which is the only place it can act.
 *
 * The result is scaled by `visibility` — the fraction of raycast sample points
 * on the limb that actually have line of sight — and clamped to 5-95%.
 */

export const LIMBS = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];

export const LIMB_LABEL = {
  head: 'HEAD',
  torso: 'TORSO',
  leftArm: 'LEFT ARM',
  rightArm: 'RIGHT ARM',
  leftLeg: 'LEFT LEG',
  rightLeg: 'RIGHT LEG',
};

export const LIMB_SHORT = {
  head: 'HEAD', torso: 'TORSO', leftArm: 'L.ARM',
  rightArm: 'R.ARM', leftLeg: 'L.LEG', rightLeg: 'R.LEG',
};

/** Damage multipliers used when an entity's hitbox does not declare one. */
export const DEFAULT_LIMB_MULT = {
  head: 2.6, torso: 1.0, leftArm: 0.65, rightArm: 0.65, leftLeg: 0.7, rightLeg: 0.7,
};

/** Limbs that read as "blown off" rather than "broken" when destroyed. */
export const DISMEMBERABLE = { head: true, leftArm: true, rightArm: true, leftLeg: true, rightLeg: true, torso: false };

/**
 * Used when COMBAT has not landed yet, so the module is still demonstrable and
 * the maths still has real inputs. Mirrors the shape of a WeaponDef.
 */
export const FALLBACK_WEAPON = Object.freeze({
  id: 'sim_pistol10mm',
  name: 'N99 10MM · SIM',
  class: 'pistol',
  skill: 'smallGuns',
  damage: 24,
  apCost: 17,
  spread: (2.6 * Math.PI) / 180,
  range: 55,
  critMult: 1.6,
  pellets: 1,
  ammoType: 'ammo_10mm',
});

/**
 * How much tighter the targeting computer holds the weapon than free aim.
 *
 * This is the single calibration constant and it is declared, not hidden. At
 * 0.20 a mid-skill character with a 3.4° assault rifle reads roughly
 * torso 95 / legs 55 / head 45 / arms 33 at 11m, and torso 45 / head 12 at 30m
 * — which is where Fallout's own numbers sit.
 */
export const VATS_ASSIST = 0.20;

export const MIN_CHANCE = 0.05;
export const MAX_CHANCE = 0.95;

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

/**
 * @param {object} i
 * @param {number} i.distance           metres, muzzle to limb centre
 * @param {number} i.limbRadius         metres, effective silhouette radius
 * @param {number} i.visibility         0..1, fraction of LOS sample points clear
 * @param {number} i.spread             radians, weapon base cone half-angle
 * @param {number} i.range              metres, weapon effective range
 * @param {number} i.skill              0..100, relevant weapon skill
 * @param {number} i.perception         1..10 SPECIAL
 * @param {number} i.weaponCondition    0..1
 * @param {number} i.armCondition       0..1, worst of the player's two arms
 * @param {number} i.targetSpeed        m/s
 * @param {boolean} i.crouching
 * @param {boolean} i.playerMoving
 * @param {number} i.light              0..1 (1 = full daylight); 1 when unknown
 * @param {number} i.pellets            projectiles per trigger pull
 */
export function computeHitChance(i) {
  const distance = Math.max(0.35, i.distance || 0.35);
  const limbRadius = Math.max(0.02, i.limbRadius || 0.02);
  const visibility = clamp(i.visibility ?? 1, 0, 1);

  // ---- angular size of the target -----------------------------------------
  const ang = Math.atan(limbRadius / distance);

  // ---- penalty chain on sigma ---------------------------------------------
  const skill = clamp(i.skill ?? 15, 0, 100);
  const fSkill = 1.55 - 0.9 * (skill / 100);                       // 1.55 .. 0.65

  const perception = clamp(i.perception ?? 5, 1, 10);
  const fPerception = 1.18 - 0.036 * perception;                   // 1.14 .. 0.82

  const range = Math.max(4, i.range ?? 45);
  const rr = distance / range;
  const fRange = rr <= 1
    ? 0.82 + 0.18 * smoothstep(0.15, 1.0, rr)                      // point blank helps
    : 1 + 1.9 * Math.pow(rr - 1, 1.35);                            // past effective range it falls off hard

  const fMove = 1 + clamp(i.targetSpeed ?? 0, 0, 7) * 0.085;       // 1.0 .. 1.60

  const fCondition = 1 + (1 - clamp(i.weaponCondition ?? 1, 0, 1)) * 0.55;

  const fArms = 1 + (1 - clamp(i.armCondition ?? 1, 0, 1)) * 0.85;

  const fStance = i.crouching
    ? (i.playerMoving ? 0.90 : 0.80)
    : (i.playerMoving ? 1.12 : 1.0);

  const fLight = 1 + (1 - clamp(i.light ?? 1, 0, 1)) * 0.22;

  const mult = fSkill * fPerception * fRange * fMove * fCondition * fArms * fStance * fLight;
  const sigma = Math.max(1e-5, (i.spread ?? FALLBACK_WEAPON.spread) * VATS_ASSIST * mult);

  // ---- geometry -----------------------------------------------------------
  let p = 1 - Math.exp(-(ang * ang) / (2 * sigma * sigma));

  // Buckshot: probability that at least one pellet lands on the limb. The extra
  // pellets are spread wider than the bore line, so they get their own sigma.
  const pellets = Math.max(1, Math.round(i.pellets ?? 1));
  if (pellets > 1) {
    const pelletSigma = sigma * 1.45;
    const pp = 1 - Math.exp(-(ang * ang) / (2 * pelletSigma * pelletSigma));
    p = 1 - (1 - p) * Math.pow(1 - pp, pellets - 1);
  }

  // Partial cover scales the result, but never all the way to zero unless the
  // limb is fully occluded — a sliver of shoulder is still a shot.
  p *= Math.pow(visibility, 0.75);

  const chance = visibility <= 0 ? 0 : clamp(p, MIN_CHANCE, MAX_CHANCE);

  return {
    chance,
    raw: p,
    ang,
    sigma,
    visibility,
    factors: { fSkill, fPerception, fRange, fMove, fCondition, fArms, fStance, fLight, mult },
  };
}

/**
 * V.A.T.S. crit chance. Luck drives it; the targeting computer roughly doubles
 * the free-aim rate, and the head is the classic soft spot.
 */
export function critChanceFor(baseCritChance, limb, luck = 5) {
  const head = limb === 'head' ? 0.06 : 0;
  return clamp(baseCritChance * 2.2 + head + luck * 0.004, 0.02, 0.85);
}

/** Charge added to the crit meter per landed V.A.T.S. hit. */
export function critMeterGain(luck = 5, crit = false) {
  return (crit ? 0.34 : 0.16) + luck * 0.012;
}

export const vatsClamp = clamp;

import { buildPistol10mm, buildCombatShotgun, buildHuntingRifle, buildAssaultRifle, buildMinigun } from './Ballistic.js';
import { buildLaserRifle, buildPlasmaRifle } from './Energy.js';
import { buildBaseballBat, buildCombatKnife, buildSledgehammer, buildFragGrenade, buildMolotov } from './Melee.js';

/** builderId (from WeaponDef.builder) -> factory(materialLibrary) */
export const WEAPON_BUILDERS = {
  pistol10mm: buildPistol10mm,
  combatShotgun: buildCombatShotgun,
  huntingRifle: buildHuntingRifle,
  assaultRifle: buildAssaultRifle,
  laserRifle: buildLaserRifle,
  plasmaRifle: buildPlasmaRifle,
  minigun: buildMinigun,
  baseballBat: buildBaseballBat,
  combatKnife: buildCombatKnife,
  sledgehammer: buildSledgehammer,
  fragGrenade: buildFragGrenade,
  molotov: buildMolotov,
};

/**
 * How each hand sits on each weapon.
 *
 * `rot` is the local rotation applied to the hand group at its anchor: for a
 * pistol grip it is the grip's rake, so the fist wraps the actual grip axis
 * rather than floating at an angle to it. `pose` picks the wrap shape,
 * `hide` drops the support hand entirely for one-handed weapons.
 */
export const GRIP_POSES = {
  pistol10mm: {
    right: { pose: 'pistol', rot: [-0.28, 0, 0], p: [0, 0, 0] },
    left: { pose: 'pistol', rot: [-0.28, 0.30, -0.55], p: [-0.030, -0.018, 0.006] },
  },
  combatShotgun: {
    right: { pose: 'pistol', rot: [-0.30, 0, 0] },
    left: { pose: 'support', rot: [0, 0, 0.10] },
  },
  huntingRifle: {
    right: { pose: 'pistol', rot: [-0.36, 0, 0] },
    left: { pose: 'support', rot: [0, 0, 0.06] },
  },
  assaultRifle: {
    right: { pose: 'pistol', rot: [-0.32, 0, 0] },
    left: { pose: 'support', rot: [0, 0, 0.08] },
  },
  laserRifle: {
    right: { pose: 'pistol', rot: [-0.32, 0, 0] },
    left: { pose: 'support', rot: [0, 0, 0.08] },
  },
  plasmaRifle: {
    right: { pose: 'pistol', rot: [-0.34, 0, 0] },
    left: { pose: 'pistol', rot: [0.22, 0, 0.05] },
  },
  minigun: {
    right: { pose: 'pistol', rot: [-0.50, 0, -0.32] },
    left: { pose: 'pistol', rot: [-0.50, 0, 0.32] },
  },
  baseballBat: {
    right: { pose: 'support', rot: [0, 0, 1.57] },
    left: { pose: 'support', rot: [0, 0, 1.57] },
  },
  combatKnife: {
    right: { pose: 'support', rot: [0, 0, 1.57] },
    left: null,
  },
  sledgehammer: {
    right: { pose: 'support', rot: [0, 0, 1.57] },
    left: { pose: 'support', rot: [0, 0, 1.57] },
  },
  fragGrenade: {
    right: { pose: 'pistol', rot: [-0.35, 0, 0], p: [0.004, 0, 0] },
    left: null,
  },
  molotov: {
    right: { pose: 'pistol', rot: [-0.30, 0, 0], p: [0.004, 0, 0] },
    left: null,
  },
};

export function buildWeaponMesh(builderId, mats) {
  const fn = WEAPON_BUILDERS[builderId];
  if (!fn) return null;
  return fn(mats);
}

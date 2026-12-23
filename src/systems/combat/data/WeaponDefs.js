/**
 * The ATOMFALL arsenal.
 *
 * Model space convention for every weapon: **+X right, +Y up, −Z muzzle**, with
 * the origin at the trigger/grip pivot. Putting the origin in the shooting hand
 * means recoil rotation reads as the gun levering in the fist rather than
 * spinning about some arbitrary centroid, and it makes the hip pose in `view`
 * legible: it is literally where the trigger hand sits relative to the eye.
 *
 * Contract fields (`id, name, class, damage, apCost, fireRate, magazine,
 * spread, recoil, range, critMult, ammoType, weight, value`) are all present as
 * specified; everything else is COMBAT-internal and safe for others to ignore.
 */

const R = Math.PI / 180;

/**
 * Shared recoil archetypes — tuned as a family so weapons feel related.
 *
 * `climb` is per-shot accumulated muzzle rise and must out-run the 0.15/s
 * bleed-off in Viewmodel._updateRecoil at the weapon's own fire rate, or
 * sustained fire never walks upward and the player is never taught trigger
 * discipline. `climbMax` is where the walk stops.
 */
const RECOIL = {
  lightPistol: { pitch: 0.034, yaw: 0.011, kick: 0.022, roll: 0.05, climb: 0.030, climbMax: 0.10, trauma: 0.055, recover: 7.5 },
  heavyPistol: { pitch: 0.052, yaw: 0.016, kick: 0.031, roll: 0.08, climb: 0.042, climbMax: 0.14, trauma: 0.085, recover: 6.5 },
  shotgun:     { pitch: 0.086, yaw: 0.020, kick: 0.055, roll: 0.10, climb: 0.060, climbMax: 0.16, trauma: 0.170, recover: 5.2 },
  boltRifle:   { pitch: 0.072, yaw: 0.014, kick: 0.048, roll: 0.06, climb: 0.042, climbMax: 0.10, trauma: 0.130, recover: 5.6 },
  autoRifle:   { pitch: 0.026, yaw: 0.013, kick: 0.017, roll: 0.04, climb: 0.028, climbMax: 0.22, trauma: 0.042, recover: 9.0 },
  energy:      { pitch: 0.019, yaw: 0.007, kick: 0.012, roll: 0.02, climb: 0.014, climbMax: 0.07, trauma: 0.030, recover: 10.5 },
  plasma:      { pitch: 0.041, yaw: 0.012, kick: 0.030, roll: 0.05, climb: 0.026, climbMax: 0.09, trauma: 0.075, recover: 7.0 },
  minigun:     { pitch: 0.013, yaw: 0.010, kick: 0.008, roll: 0.02, climb: 0.014, climbMax: 0.30, trauma: 0.030, recover: 12.0 },
  melee:       { pitch: 0.020, yaw: 0.010, kick: 0.000, roll: 0.03, climb: 0.000, climbMax: 0.00, trauma: 0.090, recover: 8.0 },
  thrown:      { pitch: 0.010, yaw: 0.004, kick: 0.000, roll: 0.01, climb: 0.000, climbMax: 0.00, trauma: 0.020, recover: 9.0 },
};

export const WEAPON_DEFS = {

  // ------------------------------------------------------------- sidearms

  pistol10mm: {
    id: 'pistol10mm', name: 'Halloran D-40 10mm Pistol', class: 'pistol', skill: 'smallGuns',
    builder: 'pistol10mm',
    damage: 24, apCost: 17, fireRate: 5.4, magazine: 12, spread: 1.0 * R,
    recoil: RECOIL.lightPistol, range: 55, critMult: 1.6,
    ammoType: 'ammo_10mm', weight: 3.2, value: 260,
    fireMode: 'semi', reloadTime: 1.85, reloadKind: 'magazine',
    equipTime: 0.42, holsterTime: 0.32,
    condition: { degradePerShot: 0.00085, jamBelow: 0.35, jamChance: 0.055 },
    ads: { type: 'iron', time: 0.16, spreadMul: 0.30 },
    view: { pos: [0.176, -0.110, -0.420], rot: [0.5 * R, -3.4 * R, 0.8 * R] },
    bobScale: 0.85, swayScale: 1.0, gripCurl: 0.85,
    mods: { barrel: ['bbl_std', 'bbl_long', 'bbl_ported', 'bbl_suppressor'],
            sight: ['sgt_iron', 'sgt_reflex'],
            magazine: ['mag_std', 'mag_ext', 'mag_quick'],
            grip: ['grp_bakelite', 'grp_rubber', 'grp_target'] },
    muzzle: { scale: 0.85, color: 0xffd79a, light: 3.2, smokePerShot: 0.28 },
    audio: { fire: 'gun_pistol_fire', dry: 'gun_dry', reload: 'gun_pistol_reload', equip: 'gun_equip' },
    desc: 'Halloran Arms D-40. Slab-sided, over-engineered, and it still runs after twenty years in a footlocker.',
  },

  // ------------------------------------------------------------- shotguns

  combatShotgun: {
    id: 'combatShotgun', name: 'Ranger Combat Shotgun', class: 'shotgun', skill: 'smallGuns',
    builder: 'combatShotgun',
    damage: 13, pellets: 8, apCost: 30, fireRate: 2.1, magazine: 12, spread: 1.2 * R,
    pelletSpread: 3.1 * R,
    recoil: RECOIL.shotgun, range: 26, critMult: 1.4,
    ammoType: 'ammo_shell', weight: 12.0, value: 640,
    fireMode: 'semi', reloadTime: 3.1, reloadKind: 'drum',
    equipTime: 0.6, holsterTime: 0.45,
    condition: { degradePerShot: 0.0021, jamBelow: 0.42, jamChance: 0.085 },
    ads: { type: 'iron', time: 0.20, spreadMul: 0.62 },
    view: { pos: [0.202, -0.139, -0.480], rot: [0.8 * R, -3.0 * R, 0.6 * R] },
    bobScale: 1.15, swayScale: 1.25, gripCurl: 0.8,
    mods: { barrel: ['bbl_std', 'bbl_choke', 'bbl_ported'],
            sight: ['sgt_iron', 'sgt_reflex'],
            magazine: ['mag_std', 'mag_drum'],
            grip: ['grp_wood', 'grp_rubber', 'grp_stock'] },
    muzzle: { scale: 1.5, color: 0xffc06a, light: 5.0, smokePerShot: 0.9 },
    audio: { fire: 'gun_shotgun_fire', dry: 'gun_dry', reload: 'gun_drum_reload', equip: 'gun_equip' },
    desc: 'Ventilated rib, twelve-round drum, and a recoil impulse that will rearrange your shoulder.',
  },

  // -------------------------------------------------------------- rifles

  huntingRifle: {
    id: 'huntingRifle', name: 'Widowmaker Hunting Rifle', class: 'rifle', skill: 'smallGuns',
    builder: 'huntingRifle',
    damage: 62, apCost: 34, fireRate: 0.9, magazine: 5, spread: 0.9 * R,
    recoil: RECOIL.boltRifle, range: 240, critMult: 2.4,
    ammoType: 'ammo_308', weight: 8.5, value: 720,
    fireMode: 'bolt', cycleTime: 1.05, reloadTime: 3.4, reloadKind: 'bolt',
    equipTime: 0.62, holsterTime: 0.46,
    condition: { degradePerShot: 0.0014, jamBelow: 0.30, jamChance: 0.06 },
    ads: { type: 'scope', time: 0.28, spreadMul: 0.06, scopeMag: 3.6 },
    view: { pos: [0.198, -0.127, -0.500], rot: [0.6 * R, -2.6 * R, 0.4 * R] },
    bobScale: 1.05, swayScale: 1.35, gripCurl: 0.78,
    mods: { barrel: ['bbl_std', 'bbl_long', 'bbl_suppressor'],
            sight: ['sgt_scope', 'sgt_nightscope', 'sgt_iron'],
            magazine: ['mag_std', 'mag_ext'],
            grip: ['grp_wood', 'grp_stock', 'grp_bipod'] },
    muzzle: { scale: 1.15, color: 0xffd08a, light: 4.2, smokePerShot: 0.6 },
    audio: { fire: 'gun_rifle_fire', dry: 'gun_dry', reload: 'gun_bolt_reload', equip: 'gun_equip', cycle: 'gun_bolt_cycle' },
    desc: 'Pre-war sporting rifle, walnut stock, glass that somebody kept clean when it mattered.',
  },

  assaultRifle: {
    id: 'assaultRifle', name: 'Halloran H-14 Assault Rifle', class: 'automatic', skill: 'smallGuns',
    builder: 'assaultRifle',
    damage: 20, apCost: 25, fireRate: 9.2, magazine: 40, spread: 1.35 * R,
    recoil: RECOIL.autoRifle, range: 130, critMult: 1.35,
    ammoType: 'ammo_556', weight: 10.5, value: 810,
    fireMode: 'auto', altFireModes: ['auto', 'burst', 'semi'], burst: 3, burstDelay: 0.075,
    reloadTime: 2.6, reloadKind: 'drum',
    equipTime: 0.58, holsterTime: 0.44,
    condition: { degradePerShot: 0.00048, jamBelow: 0.38, jamChance: 0.07 },
    ads: { type: 'iron', time: 0.19, spreadMul: 0.26 },
    view: { pos: [0.196, -0.136, -0.470], rot: [0.7 * R, -2.8 * R, 0.5 * R] },
    bobScale: 1.1, swayScale: 1.2, gripCurl: 0.82,
    mods: { barrel: ['bbl_std', 'bbl_long', 'bbl_ported', 'bbl_suppressor'],
            sight: ['sgt_iron', 'sgt_reflex', 'sgt_scope'],
            magazine: ['mag_std', 'mag_ext', 'mag_drum'],
            grip: ['grp_wood', 'grp_rubber', 'grp_bipod'] },
    muzzle: { scale: 1.05, color: 0xffcf88, light: 4.0, smokePerShot: 0.22 },
    audio: { fire: 'gun_rifle_auto', dry: 'gun_dry', reload: 'gun_drum_reload', equip: 'gun_equip' },
    desc: 'Water-cooled jacket, drum feed, stamped steel. Built in 2069 by men who had built machine guns in 1943.',
  },

  // ------------------------------------------------------- energy weapons

  laserRifle: {
    id: 'laserRifle', name: 'Meridian ML-4 Laser Rifle', class: 'energy', skill: 'energyWeapons',
    builder: 'laserRifle',
    damage: 34, apCost: 23, fireRate: 4.0, magazine: 24, spread: 0.55 * R,
    recoil: RECOIL.energy, range: 180, critMult: 2.0,
    ammoType: 'ammo_cell', weight: 8.0, value: 1250,
    fireMode: 'semi', reloadTime: 2.4, reloadKind: 'cell',
    equipTime: 0.55, holsterTime: 0.42,
    condition: { degradePerShot: 0.00062, jamBelow: 0.32, jamChance: 0.05 },
    ads: { type: 'reflex', time: 0.18, spreadMul: 0.18 },
    projectile: true, heatPerShot: 0.11, heatCool: 0.34,
    view: { pos: [0.192, -0.133, -0.470], rot: [0.6 * R, -2.9 * R, 0.5 * R] },
    bobScale: 1.0, swayScale: 1.1, gripCurl: 0.82,
    mods: { barrel: ['bbl_std', 'bbl_focus', 'bbl_ported'],
            sight: ['sgt_reflex', 'sgt_iron', 'sgt_scope'],
            magazine: ['mag_std', 'mag_ext'],
            grip: ['grp_bakelite', 'grp_rubber', 'grp_stock'] },
    muzzle: { scale: 0.5, color: 0xff5a3c, light: 3.4, smokePerShot: 0.0 },
    audio: { fire: 'gun_laser_fire', dry: 'gun_dry_energy', reload: 'gun_cell_reload', equip: 'gun_equip' },
    desc: 'Copper induction coils, a hand-blown focusing chamber and a capacitor that hums a fifth above middle C.',
  },

  plasmaRifle: {
    id: 'plasmaRifle', name: 'Glow-Caster Plasma Rifle', class: 'energy', skill: 'energyWeapons',
    builder: 'plasmaRifle',
    damage: 58, apCost: 32, fireRate: 1.6, magazine: 16, spread: 0.9 * R,
    recoil: RECOIL.plasma, range: 90, critMult: 1.8,
    ammoType: 'ammo_plasma', weight: 11.0, value: 1900,
    fireMode: 'charge', chargeTime: 0.85, chargeDamageMul: 2.35, chargeSpreadMul: 0.35,
    overchargeAt: 1.45, reloadTime: 2.9, reloadKind: 'cell',
    equipTime: 0.66, holsterTime: 0.5,
    condition: { degradePerShot: 0.0018, jamBelow: 0.45, jamChance: 0.11 },
    ads: { type: 'iron', time: 0.22, spreadMul: 0.28 },
    projectile: true, splash: { radius: 2.1, damage: 0.45 }, heatPerShot: 0.3, heatCool: 0.22,
    view: { pos: [0.194, -0.132, -0.480], rot: [0.9 * R, -3.1 * R, 0.6 * R] },
    bobScale: 1.2, swayScale: 1.35, gripCurl: 0.8,
    mods: { barrel: ['bbl_std', 'bbl_focus', 'bbl_choke'],
            sight: ['sgt_iron', 'sgt_reflex'],
            magazine: ['mag_std', 'mag_ext'],
            grip: ['grp_bakelite', 'grp_rubber', 'grp_stock'] },
    muzzle: { scale: 0.8, color: 0x7bff6a, light: 4.2, smokePerShot: 0.0 },
    audio: { fire: 'gun_plasma_fire', charge: 'gun_plasma_charge', dry: 'gun_dry_energy', reload: 'gun_cell_reload', equip: 'gun_equip' },
    desc: 'A bulb of superheated green death behind quarter-inch leaded glass. The warranty expired in 2077.',
  },

  // --------------------------------------------------------------- heavy

  minigun: {
    id: 'minigun', name: 'Thresher Minigun', class: 'heavy', skill: 'smallGuns',
    builder: 'minigun',
    damage: 12, apCost: 55, fireRate: 15.5, magazine: 240, spread: 2.4 * R,
    recoil: RECOIL.minigun, range: 90, critMult: 1.1,
    ammoType: 'ammo_556', weight: 27.0, value: 2400,
    fireMode: 'auto', spinUp: 0.72, spinDown: 1.1,
    reloadTime: 4.6, reloadKind: 'belt',
    equipTime: 1.05, holsterTime: 0.8,
    condition: { degradePerShot: 0.00022, jamBelow: 0.40, jamChance: 0.06 },
    ads: { type: 'none', time: 0.3, spreadMul: 0.78 },
    view: { pos: [0.111, -0.160, -0.620], rot: [1.2 * R, -2.2 * R, 0.4 * R] },
    bobScale: 1.6, swayScale: 1.9, gripCurl: 0.75, twoHandedHeavy: true,
    mods: { barrel: ['bbl_std', 'bbl_long', 'bbl_shredder'],
            sight: ['sgt_iron'],
            magazine: ['mag_std', 'mag_drum', 'mag_fusion'],
            grip: ['grp_rubber', 'grp_stock'] },
    muzzle: { scale: 1.35, color: 0xffc878, light: 5.5, smokePerShot: 0.16 },
    audio: { fire: 'gun_minigun_fire', spinUp: 'gun_minigun_spinup', spinDown: 'gun_minigun_spindown', dry: 'gun_dry', reload: 'gun_belt_reload', equip: 'gun_equip_heavy' },
    desc: 'Five barrels, an electric drive motor and a backpack of belted 5.56. Bring a friend to carry the spare.',
  },

  // ---------------------------------------------------------------- melee

  baseballBat: {
    id: 'baseballBat', name: 'Barbwire Ash Bat', class: 'melee', skill: 'melee',
    builder: 'baseballBat',
    damage: 42, apCost: 26, fireRate: 1.15, magazine: 0, spread: 0,
    recoil: RECOIL.melee, range: 2.15, critMult: 2.0,
    ammoType: null, weight: 4.0, value: 90,
    fireMode: 'melee', meleeArc: 1.35, meleeRadius: 0.55, bleed: 0.35,
    equipTime: 0.45, holsterTime: 0.34,
    condition: { degradePerShot: 0.0022, jamBelow: 0, jamChance: 0 },
    ads: { type: 'none', time: 0.2, spreadMul: 1 },
    view: { pos: [0.220, -0.183, -0.460], rot: [-14 * R, -14 * R, 12 * R] },
    bobScale: 1.25, swayScale: 1.5, gripCurl: 0.95,
    mods: { grip: ['grp_rubber', 'grp_leather'] },
    audio: { fire: 'melee_swing_heavy', hit: 'melee_hit_blunt', equip: 'melee_equip' },
    desc: 'Ash bat, four wraps of barbed wire, and a name scratched into the knob that is not yours.',
  },

  combatKnife: {
    id: 'combatKnife', name: 'Trench Knife', class: 'melee', skill: 'melee',
    builder: 'combatKnife',
    damage: 22, apCost: 16, fireRate: 2.6, magazine: 0, spread: 0,
    recoil: RECOIL.melee, range: 1.5, critMult: 3.2,
    ammoType: null, weight: 1.0, value: 55,
    fireMode: 'melee', meleeArc: 0.9, meleeRadius: 0.35, bleed: 0.55, sneakMult: 4.0,
    equipTime: 0.3, holsterTime: 0.22,
    condition: { degradePerShot: 0.0012, jamBelow: 0, jamChance: 0 },
    ads: { type: 'none', time: 0.15, spreadMul: 1 },
    view: { pos: [0.169, -0.111, -0.400], rot: [-8 * R, -20 * R, 16 * R] },
    bobScale: 0.8, swayScale: 0.85, gripCurl: 1.0,
    mods: { grip: ['grp_leather', 'grp_bakelite'] },
    audio: { fire: 'melee_swing_light', hit: 'melee_hit_blade', equip: 'melee_equip' },
    desc: 'Brass knuckle-bow, blued blade, 1918 pattern. Somebody kept making them right through the resource wars.',
  },

  sledgehammer: {
    id: 'sledgehammer', name: 'Yard Sledge', class: 'melee', skill: 'melee',
    builder: 'sledgehammer',
    damage: 68, apCost: 34, fireRate: 0.75, magazine: 0, spread: 0,
    recoil: RECOIL.melee, range: 2.4, critMult: 1.8,
    ammoType: null, weight: 10.0, value: 110,
    fireMode: 'melee', meleeArc: 1.6, meleeRadius: 0.7, stagger: 1.0, cripple: 1.6,
    equipTime: 0.72, holsterTime: 0.55,
    condition: { degradePerShot: 0.0018, jamBelow: 0, jamChance: 0 },
    ads: { type: 'none', time: 0.25, spreadMul: 1 },
    view: { pos: [0.258, -0.215, -0.520], rot: [-18 * R, -12 * R, 14 * R] },
    bobScale: 1.5, swayScale: 1.8, gripCurl: 0.95,
    mods: { grip: ['grp_rubber', 'grp_leather'] },
    audio: { fire: 'melee_swing_heavy', hit: 'melee_hit_crush', equip: 'melee_equip_heavy' },
    desc: 'Ten pounds of drop-forged head on a hickory haft. Opens doors, safes and arguments.',
  },

  // -------------------------------------------------------------- thrown

  fragGrenade: {
    id: 'fragGrenade', name: 'Mk-II Frag Grenade', class: 'thrown', skill: 'explosives',
    builder: 'fragGrenade',
    damage: 145, apCost: 25, fireRate: 1.0, magazine: 1, spread: 0.4 * R,
    recoil: RECOIL.thrown, range: 22, critMult: 1.0,
    ammoType: 'ammo_frag', weight: 0.5, value: 25,
    fireMode: 'thrown', fuse: 3.0, cookable: true, throwSpeed: 15.5,
    explosion: { radius: 6.0, falloff: 1.8, shrapnel: 14 },
    reloadTime: 0.9, reloadKind: 'none',
    equipTime: 0.4, holsterTime: 0.3,
    condition: { degradePerShot: 0, jamBelow: 0, jamChance: 0 },
    ads: { type: 'none', time: 0.18, spreadMul: 0.5 },
    view: { pos: [0.146, -0.117, -0.400], rot: [-6 * R, -12 * R, 6 * R] },
    bobScale: 0.85, swayScale: 0.9, gripCurl: 1.0,
    mods: {},
    audio: { fire: 'grenade_throw', pin: 'grenade_pin', explode: 'explosion_frag', equip: 'gun_equip' },
    desc: 'Cast-iron pineapple body, spoon, pin and a three-second grudge.',
  },

  molotov: {
    id: 'molotov', name: 'Molotov Cocktail', class: 'thrown', skill: 'explosives',
    builder: 'molotov',
    damage: 40, apCost: 22, fireRate: 1.0, magazine: 1, spread: 0.6 * R,
    recoil: RECOIL.thrown, range: 18, critMult: 1.0,
    ammoType: 'ammo_molotov', weight: 0.6, value: 18,
    fireMode: 'thrown', fuse: 0, cookable: false, throwSpeed: 13.0, fragile: true,
    explosion: { radius: 3.4, falloff: 1.1, fire: { duration: 9, dps: 14 } },
    reloadTime: 1.1, reloadKind: 'none',
    equipTime: 0.44, holsterTime: 0.32,
    condition: { degradePerShot: 0, jamBelow: 0, jamChance: 0 },
    ads: { type: 'none', time: 0.18, spreadMul: 0.5 },
    view: { pos: [0.147, -0.108, -0.410], rot: [-4 * R, -10 * R, 5 * R] },
    bobScale: 0.9, swayScale: 0.95, gripCurl: 1.0,
    mods: {},
    audio: { fire: 'molotov_throw', explode: 'explosion_fire', equip: 'gun_equip' },
    desc: 'ATOM-COLA bottle, siphoned gasoline, a strip of somebody\'s curtains. Light before throwing.',
  },
};

export const WEAPON_ORDER = Object.keys(WEAPON_DEFS);

/** Default 1-9 quick slots. Index 0 is unarmed/holstered. */
export const DEFAULT_QUICKSLOTS = [
  'pistol10mm',
  'combatShotgun',
  'huntingRifle',
  'assaultRifle',
  'laserRifle',
  'plasmaRifle',
  'minigun',
  'baseballBat',
  'fragGrenade',
];

export { RECOIL as RECOIL_ARCHETYPES };

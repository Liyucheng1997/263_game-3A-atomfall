/**
 * Ammunition. `id` doubles as the inventory item id, so
 * `ctx.state.countItem('ammo_10mm')` is the single source of truth for rounds
 * on hand — no parallel bookkeeping to desync.
 *
 * `brass` describes the ejected case (null = caseless / no ejection).
 * `impact` biases the impact VFX AUDIO and ART key off.
 */
export const AMMO_DEFS = {
  ammo_10mm: {
    id: 'ammo_10mm', name: '10mm Round', short: '10MM',
    kind: 'ballistic', weight: 0.012, value: 1,
    caliber: 0.55, tracerChance: 0.0,
    brass: { length: 0.021, radius: 0.0051, material: 'brass' },
    impact: 'ballistic_small', penetration: 0.12,
  },
  ammo_shell: {
    id: 'ammo_shell', name: '12ga Shotgun Shell', short: 'SHELL',
    kind: 'ballistic', weight: 0.04, value: 3,
    caliber: 1.0, tracerChance: 0.0,
    brass: { length: 0.033, radius: 0.0092, material: 'paintRed' },
    impact: 'ballistic_heavy', penetration: 0.06,
  },
  ammo_308: {
    id: 'ammo_308', name: '.308 Cartridge', short: '.308',
    kind: 'ballistic', weight: 0.024, value: 5,
    caliber: 0.75, tracerChance: 0.0,
    brass: { length: 0.032, radius: 0.0055, material: 'brass' },
    impact: 'ballistic_rifle', penetration: 0.42,
  },
  ammo_556: {
    id: 'ammo_556', name: '5.56mm Round', short: '5.56',
    kind: 'ballistic', weight: 0.014, value: 2,
    caliber: 0.6, tracerChance: 0.22,
    brass: { length: 0.026, radius: 0.0045, material: 'brass' },
    impact: 'ballistic_rifle', penetration: 0.3,
  },
  ammo_cell: {
    id: 'ammo_cell', name: 'Microfusion Cell', short: 'CELL',
    kind: 'energy', weight: 0.02, value: 6,
    caliber: 0.5, tracerChance: 0,
    brass: null,
    projectile: { speed: 190, color: 0xff4a3c, glow: 0xff7a4a, radius: 0.026, length: 0.55, light: 2.4 },
    impact: 'energy_laser', penetration: 0.2,
  },
  ammo_plasma: {
    id: 'ammo_plasma', name: 'Plasma Cartridge', short: 'PLSM',
    kind: 'energy', weight: 0.03, value: 9,
    caliber: 0.9, tracerChance: 0,
    brass: null,
    projectile: { speed: 74, color: 0x7bff6a, glow: 0x9dff8a, radius: 0.055, length: 0.3, light: 3.6, arc: 1.4 },
    impact: 'energy_plasma', penetration: 0.35,
  },
  ammo_fusion: {
    id: 'ammo_fusion', name: 'Fusion Core', short: 'CORE',
    kind: 'energy', weight: 2.0, value: 180,
    caliber: 1.0, tracerChance: 0,
    brass: null,
    projectile: { speed: 240, color: 0xff8a3c, glow: 0xffc06a, radius: 0.03, length: 0.7, light: 3.0 },
    impact: 'energy_laser', penetration: 0.5,
    note: 'Also the power source for a power-armour frame; a frame drains one per ~20 minutes of use.',
  },
  ammo_frag: {
    id: 'ammo_frag', name: 'Fragmentation Grenade', short: 'FRAG',
    kind: 'thrown', weight: 0.5, value: 25, brass: null,
    impact: 'explosive', penetration: 0.25,
  },
  ammo_molotov: {
    id: 'ammo_molotov', name: 'Molotov Cocktail', short: 'FIRE',
    kind: 'thrown', weight: 0.6, value: 18, brass: null,
    impact: 'incendiary', penetration: 0.0,
  },
};

export const AMMO_ORDER = Object.keys(AMMO_DEFS);

/** Reasonable starting loadout, only granted if the pouch is empty. */
export const STARTING_AMMO = {
  ammo_10mm: 96,
  ammo_shell: 28,
  ammo_308: 24,
  ammo_556: 120,
  ammo_cell: 60,
  ammo_plasma: 30,
  ammo_fusion: 3,
  ammo_frag: 4,
  ammo_molotov: 3,
};

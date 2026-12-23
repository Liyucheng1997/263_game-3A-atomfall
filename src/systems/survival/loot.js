/**
 * What the dead leave behind.
 *
 * Rolls are `[item, chance, min, max]`. Weapons are how the arsenal is earned:
 * the player starts with a pistol and a bat, and everything louder is taken off
 * somebody who was using it.
 */
export const LOOT = {
  raider: [['ammo_10mm', 0.95, 6, 16], ['caps', 0.9, 4, 18], ['stimpak', 0.34, 1, 1], ['ammo_shell', 0.30, 3, 8], ['ammo_556', 0.28, 10, 24], ['bobbypin', 0.22, 1, 3], ['ammo_frag', 0.14, 1, 1], ['atom_cola', 0.18, 1, 1]],
  raider_brawler: [['caps', 0.95, 8, 26], ['stimpak', 0.45, 1, 1], ['ammo_shell', 0.55, 4, 10], ['ammo_frag', 0.25, 1, 2], ['atom_cola', 0.25, 1, 1]],
  ghoul: [['caps', 0.35, 1, 6], ['radaway', 0.14, 1, 1], ['ammo_10mm', 0.22, 3, 8], ['ammo_308', 0.16, 2, 5]],
  brute: [['caps', 1, 30, 70], ['stimpak', 0.9, 1, 2], ['ammo_308', 0.8, 6, 14], ['ammo_556', 0.7, 20, 50], ['ammo_frag', 0.6, 1, 3]],
  mongrel: [['mongrel_meat', 0.7, 1, 2]],
  radroach: [['roach_meat', 0.5, 1, 1]],
  eyebot: [['ammo_cell', 1, 6, 16], ['circuit_board', 0.6, 1, 1]],
  turret: [['ammo_556', 1, 20, 45], ['gear_assembly', 0.7, 1, 2]],
  settler: [['caps', 0.5, 1, 8]],
  trader: [['caps', 1, 20, 60]],
};

/** Weapon drops: `[weapon, chance]`, only until the player owns one. */
export const WEAPON_DROPS = {
  raider: [['combatShotgun', 0.24], ['assaultRifle', 0.16], ['huntingRifle', 0.12]],
  raider_brawler: [['sledgehammer', 0.45], ['combatShotgun', 0.35]],
  ghoul: [['huntingRifle', 0.05]],
  brute: [['minigun', 0.8]],
  eyebot: [['laserRifle', 0.42]],
  turret: [['assaultRifle', 0.2]],
};

/** Paid when a whole camp is put down. */
export const BOUNTIES = {
  camp0: { name: 'COLD SPRING', xp: 160, caps: 120, items: [['stimpak', 2], ['ammo_10mm', 30]] },
  camp1: { name: 'RAIDER CAMP', xp: 160, caps: 120, items: [['stimpak', 2], ['ammo_shell', 16]], weapon: 'assaultRifle' },
  camp2: { name: 'RAIDER CAMP', xp: 160, caps: 120, items: [['stimpak', 2], ['ammo_556', 60]], weapon: 'laserRifle' },
  dogs: { name: 'MONGREL PACK', xp: 70, caps: 40, items: [['ammo_10mm', 18]], weapon: 'combatShotgun' },
  robots: { name: 'STRAY OBSERVERS', xp: 90, caps: 60, items: [['ammo_cell', 30]], weapon: 'laserRifle' },
  crater: { name: 'GROUND ZERO', xp: 420, caps: 300, items: [['ammo_plasma', 40], ['radaway', 3]], weapon: 'plasmaRifle' },
};

export const ITEM_NAMES = {
  ammo_10mm: '10MM ROUNDS', ammo_shell: '12GA SHELLS', ammo_308: '.308 CARTRIDGES', ammo_556: '5.56 ROUNDS', ammo_cell: 'MICROFUSION CELLS',
  ammo_plasma: 'PLASMA CARTRIDGES', ammo_frag: 'FRAG GRENADES', ammo_molotov: 'MOLOTOVS', stimpak: 'STIMPAK', radaway: 'RAD-FLUSH IV', bobbypin: 'BOBBY PINS',
  atom_cola: 'ATOM-COLA', caps: 'CAPS', circuit_board: 'CIRCUIT BOARD', gear_assembly: 'GEAR ASSEMBLY', mongrel_meat: 'MONGREL MEAT', roach_meat: 'ROACH MEAT',
};

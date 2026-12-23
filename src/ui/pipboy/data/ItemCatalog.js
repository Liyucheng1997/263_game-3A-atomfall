/**
 * Item definitions for the inventory tab.
 *
 * The Armlink is a *display*; it does not want to own the item database. So
 * this is a fallback catalogue that other modules override or extend:
 *
 *   - COMBAT's `weaponDefs` are merged in automatically at init (its WeaponDef
 *     shape maps straight onto ours), so real weapons win over these stand-ins.
 *   - Anyone can push more via `ctx.get('pipboy').registerItems({...})`.
 *
 * Names are invented in-universe equivalents, per the no-trademarks rule.
 */

/** @typedef {'weapons'|'apparel'|'aid'|'misc'|'ammo'|'junk'} ItemCategory */

const D = (id, name, cat, weight, value, extra = {}) => ({
  id, name, cat, weight, value, mesh: extra.mesh ?? cat, ...extra,
});

export const DEFAULT_ITEMS = {
  // ---------------------------------------------------------------- weapons
  pistol_10mm: D('pistol_10mm', '10MM AUTOLOADER', 'weapons', 3.4, 110, {
    damage: 18, apCost: 24, ammoType: 'ammo_10mm', mesh: 'pistol',
    desc: 'Service sidearm, VALCORP pattern. Reliable, unremarkable, and everywhere.',
  }),
  rifle_hunting: D('rifle_hunting', 'BRUSHLINE HUNTING RIFLE', 'weapons', 8.6, 260, {
    damage: 42, apCost: 38, ammoType: 'ammo_308', mesh: 'rifle',
    desc: 'Bolt-action, walnut stock, bore worn to a whisper. Still drops a brahmin at 200 yards.',
  }),
  smg_grease: D('smg_grease', 'GREASEGUN SUBMACHINE', 'weapons', 6.2, 190, {
    damage: 12, apCost: 20, ammoType: 'ammo_10mm', mesh: 'smg',
    desc: 'Stamped, crude, and utterly unbothered by sand.',
  }),
  pipe_wrench: D('pipe_wrench', 'STILLSON WRENCH', 'weapons', 4.0, 25, {
    damage: 22, apCost: 26, ammoType: null, mesh: 'wrench',
    desc: 'Two feet of drop-forged persuasion.',
  }),
  laser_pistol: D('laser_pistol', 'AE-9 EMITTER PISTOL', 'weapons', 3.1, 340, {
    damage: 26, apCost: 22, ammoType: 'ammo_cell', mesh: 'laser',
    desc: 'Pre-war energy sidearm. The capacitor whine gives you away in the dark.',
  }),

  // ---------------------------------------------------------------- apparel
  vault_suit: D('vault_suit', 'VAULT 42 JUMPSUIT', 'apparel', 3.0, 60, {
    dr: 4, slot: 'armor', mesh: 'suit',
    desc: 'Issued, worn, mended twice. Smells permanently of the shelter.',
  }),
  leather_armor: D('leather_armor', 'SALVAGED LEATHERS', 'apparel', 12.0, 145, {
    dr: 16, slot: 'armor', mesh: 'armor',
    desc: 'Boiled hide over a road-sign backplate. Heavier than it looks.',
  }),
  combat_helm: D('combat_helm', 'SENTRY HELMET', 'apparel', 5.5, 120, {
    dr: 9, slot: 'headgear', mesh: 'helmet',
    desc: 'Steel pot with a cracked visor. The chinstrap is somebody else\'s belt.',
  }),
  goggles: D('goggles', 'DUST GOGGLES', 'apparel', 0.6, 35, {
    dr: 1, slot: 'headgear', mesh: 'goggles',
    desc: 'Amber lenses, perished rubber. Cuts the glare off the ash flats.',
  }),

  // -------------------------------------------------------------------- aid
  stimpak: D('stimpak', 'STIMPAK', 'aid', 0.3, 55, {
    effect: '+45 HP over 3s', mesh: 'stimpak',
    desc: 'Auto-injector of healing agent. Sting first, gratitude after.',
  }),
  radaway: D('radaway', 'RAD-FLUSH IV', 'aid', 0.6, 90, {
    effect: '-180 RADS', mesh: 'radaway',
    desc: 'Chelating drip. Twenty minutes of shivering, then you can piss straight.',
  }),
  radx: D('radx', 'RAD-X TABLETS', 'aid', 0.1, 40, {
    effect: '+35% RAD RESIST, 4m', mesh: 'pills',
    desc: 'Chalky, bitter, and the only reason anyone goes into the hot zones.',
  }),
  atom_cola: D('atom_cola', 'ATOM-COLA', 'aid', 0.6, 20, {
    effect: '+15 HP, +2 RADS', mesh: 'bottle',
    desc: 'Still fizzy. That should worry you more than the rads.',
  }),
  mongrel_meat: D('mongrel_meat', 'MONGREL MEAT', 'aid', 0.8, 8, { effect: '+10 HP', mesh: 'fruit', desc: 'Stringy. Cook it twice.' }),
  roach_meat: D('roach_meat', 'ROACH MEAT', 'aid', 0.4, 4, { effect: '+10 HP', mesh: 'fruit', desc: 'Tastes the way the vault smelled.' }),
  mutfruit: D('mutfruit', 'MUTFRUIT', 'aid', 0.2, 6, {
    effect: '+8 HP, +4 RADS', mesh: 'fruit',
    desc: 'Purple, dense, and faintly warm to the touch.',
  }),

  // ------------------------------------------------------------------- ammo
  ammo_10mm: D('ammo_10mm', '10MM ROUND', 'ammo', 0.01, 1, { mesh: 'ammo', desc: 'Case-hardened. Common as dust.' }),
  ammo_308: D('ammo_308', '.308 CARTRIDGE', 'ammo', 0.02, 3, { mesh: 'ammo', desc: 'Rifle round. Worth trading for.' }),
  ammo_shell: D('ammo_shell', '12GA SHELL', 'ammo', 0.03, 2, { mesh: 'shell', desc: 'Paper hull, brass base. Half of them are reloads.' }),
  ammo_556: D('ammo_556', '5.56 ROUND', 'ammo', 0.01, 2, { mesh: 'ammo', desc: 'Belt-fed appetite. Buy in bulk.' }),
  ammo_plasma: D('ammo_plasma', 'PLASMA CARTRIDGE', 'ammo', 0.06, 12, { mesh: 'cell', desc: 'Green, warm, and ticking.' }),
  ammo_fusion: D('ammo_fusion', 'FUSION CORE', 'ammo', 1.5, 120, { mesh: 'cell', desc: 'Runs a town for a winter, or a minigun for a minute.' }),
  ammo_frag: D('ammo_frag', 'FRAG GRENADE', 'ammo', 0.5, 25, { mesh: 'can', desc: 'Pin, spoon, distance. In that order.' }),
  ammo_molotov: D('ammo_molotov', 'MOLOTOV', 'ammo', 0.6, 18, { mesh: 'bottle', desc: 'Two parts lamp oil, one part grudge.' }),
  ammo_cell: D('ammo_cell', 'MICROFUSION CELL', 'ammo', 0.05, 8, { mesh: 'cell', desc: 'Sealed fusion cell. Do not puncture.' }),

  // ------------------------------------------------------------------- misc
  bobbypin: D('bobbypin', 'BOBBY PIN', 'misc', 0.01, 1, { mesh: 'pin', desc: 'The wasteland\'s master key.' }),
  holotape_blank: D('holotape_blank', 'BLANK HOLOTAPE', 'misc', 0.1, 12, { mesh: 'holotape', desc: 'Reel-to-reel cartridge. Erasable, mostly.' }),
  stealth_boy: D('stealth_boy', 'PHANTOM FIELD UNIT', 'misc', 2.0, 380, { mesh: 'stealthboy', desc: 'Wrist-mounted refraction field. Gives you a headache and thirty seconds.' }),
  key_maintenance: D('key_maintenance', 'MAINTENANCE KEY', 'misc', 0.0, 0, { mesh: 'key', desc: 'Brass, stamped SUB-LVL 2.' }),

  // ------------------------------------------------------------------- junk
  tin_can: D('tin_can', 'TIN CAN', 'junk', 0.1, 1, { mesh: 'can', desc: 'Contains: rust. Components: steel.' }),
  desk_fan: D('desk_fan', 'DESK FAN', 'junk', 4.0, 8, { mesh: 'fan', desc: 'Components: steel, screws, rubber.' }),
  duct_tape: D('duct_tape', 'DUCT TAPE', 'junk', 0.2, 6, { mesh: 'tape', desc: 'Components: adhesive, cloth. The load-bearing material of civilisation.' }),
  gear_assembly: D('gear_assembly', 'GEAR ASSEMBLY', 'junk', 1.2, 12, { mesh: 'gear', desc: 'Components: steel, gears.' }),
  circuit_board: D('circuit_board', 'CIRCUIT BOARD', 'junk', 0.4, 22, { mesh: 'circuit', desc: 'Components: copper, crystal, plastic.' }),
};

/** Reasonable starting kit, used only if nothing else has stocked the player. */
export const STARTER_KIT = [
  ['vault_suit', 1], ['leather_armor', 1], ['goggles', 1], ['stimpak', 3], ['radaway', 1], ['atom_cola', 2], ['bobbypin', 6],
];

export const CATEGORY_TABS = [
  { id: 'weapons', label: 'WEAPONS' },
  { id: 'apparel', label: 'APPAREL' },
  { id: 'aid', label: 'AID' },
  { id: 'misc', label: 'MISC' },
  { id: 'ammo', label: 'AMMO' },
  { id: 'junk', label: 'JUNK' },
];

/**
 * Folds COMBAT's weapon definitions into the catalogue when that module is up.
 * Its `WeaponDef` already carries name/damage/weight/value, so the mapping is
 * mechanical; anything it does not specify falls back to our own entry.
 */
export function mergeWeaponDefs(catalog, weaponDefs) {
  if (!weaponDefs) return catalog;
  for (const [id, def] of Object.entries(weaponDefs)) {
    if (!def) continue;
    const existing = catalog[id] ?? {};
    catalog[id] = {
      ...existing,
      id,
      name: (def.name ?? existing.name ?? id).toUpperCase(),
      cat: 'weapons',
      weight: def.weight ?? existing.weight ?? 4,
      value: def.value ?? existing.value ?? 50,
      damage: def.damage ?? existing.damage ?? 10,
      apCost: def.apCost ?? existing.apCost ?? 25,
      ammoType: def.ammoType ?? existing.ammoType ?? null,
      critMult: def.critMult,
      weaponClass: def.class,
      mesh: existing.mesh ?? meshForClass(def.class),
      desc: existing.desc ?? `${def.class ?? 'Weapon'}. Chambered for ${def.ammoType ?? 'nothing you have'}.`,
    };
  }
  return catalog;
}

function meshForClass(cls) {
  switch (cls) {
    case 'rifle': case 'sniper': return 'rifle';
    case 'smg': case 'automatic': return 'smg';
    case 'melee': case 'unarmed': return 'wrench';
    case 'energy': return 'laser';
    default: return 'pistol';
  }
}

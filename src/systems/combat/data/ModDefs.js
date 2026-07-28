/**
 * Weapon mods. Four slots — barrel, sight, magazine, grip.
 *
 * Every mod is *visible*. Each weapon builder registers optional nodes named
 * `mod_<modId>`; installing a mod shows that node and hides every other node
 * belonging to the same slot, so swapping a drum for a stick magazine changes
 * the silhouette in the viewmodel, not just a number in the Pip-Boy.
 *
 * `stats` entries are applied in this order and are all optional:
 *   `+field`  additive        (e.g. '+damage': 4)
 *   `*field`  multiplicative  (e.g. '*spread': 0.7)
 */
export const MOD_SLOTS = ['barrel', 'sight', 'magazine', 'grip'];

export const MOD_DEFS = {
  // ------------------------------------------------------------- barrels
  bbl_std: {
    id: 'bbl_std', name: 'Standard Barrel', slot: 'barrel', tier: 0,
    stats: {}, weight: 0, value: 0,
    desc: 'Factory length. Nothing to apologise for.',
  },
  bbl_long: {
    id: 'bbl_long', name: 'Long Barrel', slot: 'barrel', tier: 2,
    stats: { '*spread': 0.72, '*range': 1.45, '+damage': 3, '*adsTime': 1.22, '*swayScale': 1.18 },
    weight: 1.6, value: 180,
    desc: 'More dwell time, more velocity, more gun hanging off the front.',
  },
  bbl_ported: {
    id: 'bbl_ported', name: 'Ported Muzzle Brake', slot: 'barrel', tier: 2,
    stats: { '*recoilPitch': 0.62, '*recoilClimb': 0.55, '*spread': 1.06, '+loudness': 0.35 },
    weight: 0.5, value: 150,
    desc: 'Vents gas sideways. Your shoulder thanks you; everyone beside you does not.',
  },
  bbl_suppressor: {
    id: 'bbl_suppressor', name: 'Suppressor', slot: 'barrel', tier: 3,
    stats: { '*damage': 0.92, '*spread': 0.88, '+loudness': -0.75, '*sneakDamage': 1.35, '*muzzleScale': 0.35 },
    weight: 1.2, value: 320,
    desc: 'Baffle stack in a welded can. Drops the report to a cough and the flash to a spark.',
  },
  bbl_choke: {
    id: 'bbl_choke', name: 'Full Choke', slot: 'barrel', tier: 2,
    stats: { '*pelletSpread': 0.55, '*range': 1.35, '*fireRate': 0.94 },
    weight: 0.4, value: 140,
    desc: 'Squeezes the pattern down so the far end of the corridor is still your business.',
  },
  bbl_focus: {
    id: 'bbl_focus', name: 'Focusing Crystal Array', slot: 'barrel', tier: 3,
    stats: { '+damage': 9, '*spread': 0.6, '*heatPerShot': 1.4, '*range': 1.3 },
    weight: 0.9, value: 420,
    desc: 'Three extra lenses of leaded glass. Runs hot enough to blister the shroud.',
  },
  bbl_shredder: {
    id: 'bbl_shredder', name: 'Shredder Barrel Cluster', slot: 'barrel', tier: 3,
    stats: { '*fireRate': 1.18, '*spread': 1.15, '+damage': 2, '*spinUp': 0.8 },
    weight: 3.5, value: 500,
    desc: 'Eight barrels instead of five and a drive motor rewound past its rating.',
  },

  // -------------------------------------------------------------- sights
  sgt_iron: {
    id: 'sgt_iron', name: 'Iron Sights', slot: 'sight', tier: 0,
    stats: {}, weight: 0, value: 0, sightType: 'iron',
    desc: 'A notch and a post. Never runs out of batteries.',
  },
  sgt_reflex: {
    id: 'sgt_reflex', name: 'Reflex Sight', slot: 'sight', tier: 2,
    stats: { '*adsTime': 0.82, '*adsSpread': 0.82 }, weight: 0.4, value: 260, sightType: 'reflex',
    desc: 'Collimated chevron on a coated window. Both eyes open.',
  },
  sgt_scope: {
    id: 'sgt_scope', name: 'Long Scope', slot: 'sight', tier: 3,
    stats: { '*adsTime': 1.5, '*adsSpread': 0.3, '*swayScale': 1.3 }, weight: 1.1, value: 480,
    sightType: 'scope', scopeMag: 3.6,
    desc: 'Pre-war sporting glass, duplex reticle, nitrogen-purged and still clear.',
  },
  sgt_nightscope: {
    id: 'sgt_nightscope', name: 'Night Scope', slot: 'sight', tier: 4,
    stats: { '*adsTime': 1.65, '*adsSpread': 0.28, '*swayScale': 1.35 }, weight: 1.6, value: 900,
    sightType: 'scope', scopeMag: 3.2, nightVision: true,
    desc: 'Image intensifier tube in a brass housing. Phosphor green, and it whines.',
  },

  // ----------------------------------------------------------- magazines
  mag_std: {
    id: 'mag_std', name: 'Standard Magazine', slot: 'magazine', tier: 0,
    stats: {}, weight: 0, value: 0,
    desc: 'What it left the factory with.',
  },
  mag_ext: {
    id: 'mag_ext', name: 'Extended Magazine', slot: 'magazine', tier: 2,
    stats: { '*magazine': 1.6, '*reloadTime': 1.12 }, weight: 0.7, value: 200,
    desc: 'Longer body, extra spring, sticks out below the well.',
  },
  mag_drum: {
    id: 'mag_drum', name: 'Drum Magazine', slot: 'magazine', tier: 3,
    stats: { '*magazine': 2.4, '*reloadTime': 1.45, '*swayScale': 1.2, '+weight': 2 }, weight: 2.0, value: 380,
    desc: 'Pan-fed drum. Heavy, awkward, and it holds most of a firefight.',
  },
  mag_quick: {
    id: 'mag_quick', name: 'Quick-Release Well', slot: 'magazine', tier: 2,
    stats: { '*reloadTime': 0.66 }, weight: 0.2, value: 190,
    desc: 'Bevelled well and a paddle release. Empty magazine hits the floor on its own.',
  },
  mag_fusion: {
    id: 'mag_fusion', name: 'Fusion Drive Feed', slot: 'magazine', tier: 4,
    stats: { '*magazine': 0.55, '+damage': 5, '*fireRate': 1.1, '=ammoType': 'ammo_fusion' },
    weight: 3.0, value: 1100,
    desc: 'Runs the drive motor and the ammunition off one core. Fewer rounds, much angrier ones.',
  },

  // --------------------------------------------------------------- grips
  grp_bakelite: {
    id: 'grp_bakelite', name: 'Bakelite Grips', slot: 'grip', tier: 0,
    stats: {}, weight: 0, value: 0,
    desc: 'Marbled phenolic, moulded checkering, the colour of dried blood.',
  },
  grp_wood: {
    id: 'grp_wood', name: 'Walnut Furniture', slot: 'grip', tier: 0,
    stats: {}, weight: 0.2, value: 40,
    desc: 'Oiled walnut. Warms to the hand in a way steel never will.',
  },
  grp_rubber: {
    id: 'grp_rubber', name: 'Rubber Grip Wrap', slot: 'grip', tier: 1,
    stats: { '*recoilPitch': 0.86, '*swayScale': 0.9 }, weight: 0.2, value: 90,
    desc: 'Ribbed rubber over the frame. Holds on when your hands do not.',
  },
  grp_target: {
    id: 'grp_target', name: 'Target Grips', slot: 'grip', tier: 2,
    stats: { '*spread': 0.82, '*adsTime': 0.92, '*swayScale': 0.82 }, weight: 0.3, value: 160,
    desc: 'Palm swell and a thumb rest, cut for a hand that is not yours but close enough.',
  },
  grp_stock: {
    id: 'grp_stock', name: 'Recoil-Compensating Stock', slot: 'grip', tier: 2,
    stats: { '*recoilPitch': 0.7, '*recoilKick': 0.72, '*swayScale': 0.85, '*adsTime': 1.08 },
    weight: 1.0, value: 210,
    desc: 'Spring-loaded butt pad off a pre-war trap gun.',
  },
  grp_bipod: {
    id: 'grp_bipod', name: 'Folding Bipod', slot: 'grip', tier: 2,
    stats: { '*crouchSpread': 0.45, '*swayScale': 0.7, '+weight': 1.4 }, weight: 1.4, value: 230,
    desc: 'Folds under the handguard. Crouch and the cone all but closes.',
  },
  grp_leather: {
    id: 'grp_leather', name: 'Leather Wrap', slot: 'grip', tier: 1,
    stats: { '*recoilPitch': 0.92, '*fireRate': 1.05 }, weight: 0.1, value: 60,
    desc: 'Boot-lace wrap, sweat-darkened.',
  },
};

/** Which stat key each mod token writes into on the resolved weapon stats. */
export const STAT_KEYS = [
  'damage', 'spread', 'pelletSpread', 'range', 'fireRate', 'magazine', 'reloadTime',
  'adsTime', 'adsSpread', 'recoilPitch', 'recoilClimb', 'recoilKick', 'swayScale',
  'crouchSpread', 'heatPerShot', 'loudness', 'sneakDamage', 'muzzleScale', 'weight',
  'spinUp', 'ammoType',
];

/**
 * Apply a mod list onto a plain stat object.
 * @param {object} stats mutable resolved stats
 * @param {string[]} modIds
 */
export function applyMods(stats, modIds) {
  for (const id of modIds) {
    const mod = MOD_DEFS[id];
    if (!mod) continue;
    for (const [token, v] of Object.entries(mod.stats)) {
      const op = token[0];
      const key = token.slice(1);
      if (op === '+') stats[key] = (stats[key] ?? 0) + v;
      else if (op === '*') stats[key] = (stats[key] ?? 1) * v;
      else if (op === '=') stats[key] = v;
    }
    stats.weight = (stats.weight ?? 0) + (mod.weight ?? 0);
    stats.value = (stats.value ?? 0) + (mod.value ?? 0);
    if (mod.sightType) stats.sightType = mod.sightType;
    if (mod.scopeMag) stats.scopeMag = mod.scopeMag;
    if (mod.nightVision) stats.nightVision = true;
  }
  return stats;
}

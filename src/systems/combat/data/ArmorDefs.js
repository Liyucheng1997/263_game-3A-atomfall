/**
 * Layered armour: `head`, `chest`, `arms`, `legs`.
 *
 * Resistances are *not* subtracted from damage — see ArmorSystem for the
 * diminishing-returns curve. The numbers below are on the same scale as raw
 * weapon damage, so a chest piece with `ballistic: 30` roughly halves a 30-point
 * hit and does progressively less against a .308.
 *
 * `set` grants a bonus when all four slots come from the same family.
 */
export const ARMOR_SLOTS = ['head', 'chest', 'arms', 'legs'];

export const ARMOR_DEFS = {
  // ------------------------------------------------------------ vault issue
  vaultSuitHood: {
    id: 'vaultSuitHood', name: 'Vault 89 Hood', slot: 'head', set: 'vault',
    ballistic: 2, energy: 2, rad: 6, weight: 0.4, value: 20, condition: 1,
    desc: 'Padded hood, embroidered number, no protection worth the name.',
  },
  vaultSuit: {
    id: 'vaultSuit', name: 'Vault 89 Jumpsuit', slot: 'chest', set: 'vault',
    ballistic: 4, energy: 4, rad: 14, weight: 2, value: 60, condition: 1,
    desc: 'Blue and yellow, lead-threaded, and everyone out here knows exactly where you came from.',
  },
  vaultSuitArms: {
    id: 'vaultSuitArms', name: 'Vault 89 Sleeves', slot: 'arms', set: 'vault',
    ballistic: 2, energy: 2, rad: 6, weight: 0.5, value: 15, condition: 1,
    desc: 'Ribbed cuffs, a squared cutout on the left for a wrist terminal.',
  },
  vaultSuitLegs: {
    id: 'vaultSuitLegs', name: 'Vault 89 Trousers', slot: 'legs', set: 'vault',
    ballistic: 2, energy: 2, rad: 6, weight: 0.6, value: 15, condition: 1,
    desc: 'Reinforced knees. Somebody knelt a lot down there.',
  },

  // ---------------------------------------------------------------- leather
  leatherCap: {
    id: 'leatherCap', name: 'Boiled Leather Cap', slot: 'head', set: 'leather',
    ballistic: 6, energy: 4, rad: 2, weight: 1.2, value: 45, condition: 0.85,
    desc: 'Cured hard over a wooden form. Smells of tannin and campfire.',
  },
  leatherChest: {
    id: 'leatherChest', name: 'Leather Chest Piece', slot: 'chest', set: 'leather',
    ballistic: 14, energy: 10, rad: 4, weight: 6, value: 160, condition: 0.8,
    desc: 'Overlapping brahmin hide plates on a canvas backing.',
  },
  leatherArms: {
    id: 'leatherArms', name: 'Leather Arm Guards', slot: 'arms', set: 'leather',
    ballistic: 7, energy: 5, rad: 2, weight: 2, value: 70, condition: 0.8,
    desc: 'Bracer and pauldron, strapped rather than buckled.',
  },
  leatherLegs: {
    id: 'leatherLegs', name: 'Leather Leg Guards', slot: 'legs', set: 'leather',
    ballistic: 7, energy: 5, rad: 2, weight: 2.5, value: 70, condition: 0.8,
    desc: 'Thigh plates that slap when you run.',
  },

  // ----------------------------------------------------------------- raider
  raiderHelmet: {
    id: 'raiderHelmet', name: 'Raider Welding Helm', slot: 'head', set: 'raider',
    ballistic: 9, energy: 5, rad: 3, weight: 2.5, value: 60, condition: 0.55,
    desc: 'A welder\'s hood with the glass smoked and a jaw grille riveted on.',
  },
  raiderChest: {
    id: 'raiderChest', name: 'Raider Scrap Cuirass', slot: 'chest', set: 'raider',
    ballistic: 20, energy: 8, rad: 4, weight: 11, value: 190, condition: 0.5,
    desc: 'A road sign, a hubcap and half a filing cabinet, wired to a harness.',
  },
  raiderArms: {
    id: 'raiderArms', name: 'Raider Arm Scrap', slot: 'arms', set: 'raider',
    ballistic: 10, energy: 4, rad: 2, weight: 3.5, value: 80, condition: 0.5,
    desc: 'Sheet steel over a leather sleeve. The spikes are decorative. Mostly.',
  },
  raiderLegs: {
    id: 'raiderLegs', name: 'Raider Leg Scrap', slot: 'legs', set: 'raider',
    ballistic: 10, energy: 4, rad: 2, weight: 4, value: 80, condition: 0.5,
    desc: 'Tyre rubber and rebar. It works, which is the whole philosophy.',
  },

  // ------------------------------------------------------------ combat mk4
  combatHelmet: {
    id: 'combatHelmet', name: 'Combat Helmet Mk IV', slot: 'head', set: 'combat',
    ballistic: 16, energy: 14, rad: 4, weight: 3, value: 240, condition: 0.9,
    desc: 'Ballistic composite shell, olive drab, a smoked visor that flips down.',
  },
  combatChest: {
    id: 'combatChest', name: 'Combat Armour Torso', slot: 'chest', set: 'combat',
    ballistic: 34, energy: 28, rad: 8, weight: 14, value: 620, condition: 0.9,
    desc: 'Pressed ceramic plates in an olive carrier. Regulation, and it shows.',
  },
  combatArms: {
    id: 'combatArms', name: 'Combat Arm Plates', slot: 'arms', set: 'combat',
    ballistic: 17, energy: 14, rad: 4, weight: 4.5, value: 260, condition: 0.9,
    desc: 'Segmented forearm and shoulder plates over a padded liner.',
  },
  combatLegs: {
    id: 'combatLegs', name: 'Combat Leg Plates', slot: 'legs', set: 'combat',
    ballistic: 17, energy: 14, rad: 4, weight: 5, value: 260, condition: 0.9,
    desc: 'Shin and thigh plates. Nothing covers the back of the knee, as always.',
  },

  // ------------------------------------------------------------- power armour
  paHelm: {
    id: 'paHelm', name: 'T-49 Power Helm', slot: 'head', set: 'power', powerArmor: true,
    ballistic: 46, energy: 44, rad: 30, weight: 16, value: 3200, condition: 0.75,
    desc: 'Twin lamps, a rebreather grille and a heads-up frame etched into the faceplate.',
  },
  paTorso: {
    id: 'paTorso', name: 'T-49 Power Torso', slot: 'chest', set: 'power', powerArmor: true,
    ballistic: 92, energy: 86, rad: 60, weight: 55, value: 9800, condition: 0.7,
    desc: 'Fusion-driven frame, chest lamp, and a hiss every time you turn.',
  },
  paArms: {
    id: 'paArms', name: 'T-49 Power Arms', slot: 'arms', set: 'power', powerArmor: true,
    ballistic: 48, energy: 44, rad: 30, weight: 22, value: 4200, condition: 0.7,
    desc: 'Hydraulic actuators from shoulder to gauntlet. You will see them holding your rifle.',
  },
  paLegs: {
    id: 'paLegs', name: 'T-49 Power Legs', slot: 'legs', set: 'power', powerArmor: true,
    ballistic: 48, energy: 44, rad: 30, weight: 26, value: 4200, condition: 0.7,
    desc: 'Servo knees. Falling is now a thing that happens to the floor.',
  },
};

/** Complete-set bonuses, applied on top of the summed piece resistances. */
export const ARMOR_SETS = {
  vault:   { name: 'Vault Issue',    bonus: { rad: 10 },                          note: 'Lead weave in the seams.' },
  leather: { name: 'Boiled Leather', bonus: { ballistic: 4 },                     note: 'Overlapping plates cover the gaps.' },
  raider:  { name: 'Raider Scrap',   bonus: { ballistic: 6, energy: -2 },         note: 'Bulk over coverage.' },
  combat:  { name: 'Combat Mk IV',   bonus: { ballistic: 8, energy: 8 },          note: 'The carrier was designed as one system.' },
  power:   { name: 'T-49 Power Armour', bonus: { ballistic: 30, energy: 30, rad: 40 },
             note: 'Sealed frame. Radiation stops at the seals and so does most of everything else.' },
};

/** What the player is wearing when the module boots, unless STATE says otherwise. */
export const DEFAULT_LOADOUT = {
  head: 'vaultSuitHood',
  chest: 'vaultSuit',
  arms: 'vaultSuitArms',
  legs: 'vaultSuitLegs',
};

/**
 * Power armour changes how the world hears you. `footstepWeight` is published
 * on `combat:bodyChanged` so AUDIO can swap the footstep bank and WORLD can
 * shake dust off shelves.
 */
export const BODY_PROFILES = {
  normal: { id: 'normal', footstepWeight: 1.0, viewArms: 'glove', hudFrame: false, meleeBonus: 0, carryBonus: 0 },
  power:  { id: 'power',  footstepWeight: 3.4, viewArms: 'power', hudFrame: true,  meleeBonus: 25, carryBonus: 80 },
};

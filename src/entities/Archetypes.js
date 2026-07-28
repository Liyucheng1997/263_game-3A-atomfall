import { PAL } from './rigs/Materials.js';

/**
 * The archetype table. Everything that distinguishes one inhabitant of the
 * wasteland from another lives here: proportions, wardrobe, stats, resistances,
 * how it moves, how it thinks and how much it is worth to kill.
 *
 * `variants` are wardrobe sets, not stat blocks — each one is baked into its
 * own cached geometry at boot, so "raider" is five distinct silhouettes sharing
 * one skeleton, one material and one behaviour tree.
 */

const RES = (b, e, r) => ({ ballistic: b, energy: e, rad: r });

export const DEFS = {
  // ------------------------------------------------------------- raiders
  raider: {
    id: 'raider',
    name: 'Raider',
    faction: 'raiders',
    hostile: true,
    xp: 25,
    health: 68,
    resist: RES(4, 2, 0),
    gibColor: PAL.gore,
    stride: 1.62,
    rig: {
      kind: 'humanoid',
      params: { height: 1.79, broad: 1.02, bulk: 1 },
      posture: { hunch: 0.10, headForward: 0.06, shoulderDrop: 0.05 },
    },
    body: { radius: 0.42, height: 1.8 },
    speed: { walk: 1.5, run: 3.9, sprint: 5.4, turn: 5.0 },
    ai: {
      profile: 'ranged', fov: 2.0, sightRange: 58, hearRange: 30,
      alertRadius: 30, fleeAt: 0.14, patrol: true, usesCover: true,
      forgetTime: 10, searchTime: 18,
    },
    combat: {
      kind: 'ranged', damage: 9, range: 44, spread: 0.055, magazine: 8, burst: 1,
      fireDelay: 1.15, burstDelay: 0.1, reloadTime: 2.4, minRange: 5.5,
      muzzle: 'handR', caliber: '10mm',
    },
    variants: [
      {
        skin: PAL.skinTan, shirt: PAL.clothOliveDark, pants: PAL.clothOlive,
        boots: PAL.leatherDark, sleeves: false, hair: PAL.clothRust, bulk: 1,
        layers: ['scrapPlate', 'mohawk', 'bandolier', 'bracers'],
      },
      {
        skin: PAL.skin, shirt: PAL.clothRust, pants: PAL.leatherDark,
        boots: PAL.rubber, gloves: PAL.leatherDark, bulk: 1.03,
        layers: ['gasMask', 'hood', 'webbing', 'kneepads'],
        hoodColor: PAL.clothOliveDark,
      },
      {
        skin: PAL.skinPale, shirt: PAL.clothOchre, pants: PAL.clothDenim,
        boots: PAL.leather, sleeves: 'short', hair: PAL.hair, bulk: 0.97,
        pauldronSide: 'L', spikes: 4,
        layers: ['weldingGoggles', 'pauldron', 'hair', 'webbing', 'backpack'],
      },
    ],
    looks: {
      /**
       * Chart Mullen — raider lieutenant. Reads as a raider at a glance and as
       * *the* raider at conversation range: one five-spiked pauldron, goggles
       * pushed up on the forehead, no plate over the chest.
       */
      mullen: {
        rigParams: { height: 1.73, broad: 0.98, bulk: 0.97 },
        skin: PAL.skin, shirt: PAL.clothMaroon, pants: PAL.clothDenim,
        boots: PAL.rubber, sleeves: 'short', hair: PAL.clothRust,
        pauldronSide: 'L', spikes: 5,
        layers: ['hair', 'weldingGoggles', 'pauldron', 'bandolier', 'bracers', 'kneepads'],
      },
    },
  },

  raider_brawler: {
    id: 'raider_brawler',
    name: 'Raider Brawler',
    faction: 'raiders',
    hostile: true,
    xp: 30,
    health: 92,
    resist: RES(7, 2, 0),
    gibColor: PAL.gore,
    stride: 1.68,
    rig: {
      kind: 'humanoid',
      params: { height: 1.86, broad: 1.12, bulk: 1.14 },
      posture: { hunch: 0.16, headForward: 0.05, shoulderDrop: 0.09 },
    },
    body: { radius: 0.46, height: 1.88 },
    speed: { walk: 1.7, run: 4.4, sprint: 6.2, turn: 5.4 },
    ai: {
      profile: 'melee', fov: 2.2, sightRange: 50, hearRange: 32,
      alertRadius: 30, fleeAt: 0.08, patrol: true, forgetTime: 12, searchTime: 20,
    },
    combat: { kind: 'melee', damage: 17, reach: 2.15, swingDelay: 1.25, windup: 0.34 },
    variants: [
      {
        skin: PAL.skinTan, shirt: PAL.clothMaroon, pants: PAL.clothOliveDark,
        boots: PAL.leatherDark, sleeves: false, bulk: 1.14, pauldronSide: 'R', spikes: 3,
        layers: ['pauldron', 'scrapPlate', 'mohawk', 'kneepads', 'bracers'],
      },
      {
        skin: PAL.skin, shirt: PAL.leather, pants: PAL.clothGrey,
        boots: PAL.rubber, gloves: PAL.leatherDark, bulk: 1.18,
        layers: ['potHelmet', 'scrapPlate', 'webbing', 'backpack', 'bracers'],
      },
    ],
  },

  // --------------------------------------------------------------- ghouls
  ghoul: {
    id: 'ghoul',
    name: 'Feral Ghoul',
    faction: 'ghouls',
    hostile: true,
    xp: 22,
    health: 54,
    resist: RES(1, 0, 100),
    gibColor: 0x5c2018,
    stride: 1.44,
    rig: {
      kind: 'humanoid',
      params: { height: 1.71, broad: 0.94, bulk: 0.86, armLen: 1.09, armSpread: 0.44 },
      posture: { hunch: 0.62, headForward: 0.34, pelvisTilt: 0.14, shoulderDrop: 0.2 },
    },
    body: { radius: 0.38, height: 1.5 },
    speed: { walk: 1.4, run: 4.6, sprint: 6.9, turn: 6.6 },
    ai: {
      profile: 'melee', fov: 2.6, sightRange: 42, hearRange: 34, closeSense: 8,
      alertRadius: 24, dormant: true, wakeRange: 11, detectGain: 1.5,
      forgetTime: 14, searchTime: 22, fleeAt: 0,
    },
    combat: { kind: 'melee', damage: 11, reach: 1.8, swingDelay: 0.92, windup: 0.24 },
    variants: [
      {
        skin: PAL.skinGhoul, shirt: PAL.clothOliveDark, pants: PAL.clothOliveDark,
        boots: PAL.rubber, bulk: 0.86, ragColor: PAL.clothOliveDark,
        layers: ['ghoulLesions', 'rags'],
      },
      {
        skin: 0x7a6248, shirt: PAL.clothMaroon, pants: PAL.leatherDark,
        boots: PAL.leatherDark, bulk: 0.82, ragColor: PAL.clothMaroon,
        layers: ['ghoulLesions', 'rags'],
      },
      {
        skin: 0x62513e, shirt: PAL.clothLab, pants: PAL.clothGrey,
        boots: PAL.rubber, bulk: 0.9, ragColor: PAL.clothLab,
        layers: ['ghoulLesions', 'rags', 'labCoat'],
      },
    ],
    looks: {
      /**
       * Corwin Ashe — ghoulified in place, not feral. `posture` overrides the
       * archetype hunch so he stands up: a lucid ghoul that walks like a feral
       * one is the fastest way to make the player shoot a quest giver.
       */
      ashe: {
        rigParams: { height: 1.76, broad: 1.0, bulk: 0.96, armLen: 1.0, armSpread: 0.32 },
        posture: { hunch: 0.10, headForward: 0.06, shoulderDrop: 0.05 },
        skin: PAL.skinGhoul, shirt: PAL.clothTurq, pants: PAL.clothOliveDark,
        boots: PAL.leatherDark, gloves: PAL.leatherDark,
        layers: ['ghoulLesions', 'toolHarness', 'headphones'],
      },
      /** Ambrose Mullen — long, gaunt, still hunched. Whatever is left. */
      ambrose: {
        rigParams: { height: 1.90, broad: 0.88, bulk: 0.72, armLen: 1.16, armSpread: 0.50 },
        skin: 0x574733, shirt: PAL.clothOliveDark, pants: PAL.leatherDark,
        boots: PAL.rubber, ragColor: 0x6a5c44,
        layers: ['ghoulLesions', 'rags'],
      },
    },
  },

  // ------------------------------------------------------------- civilians
  settler: {
    id: 'settler',
    name: 'Settler',
    faction: 'settlers',
    hostile: false,
    xp: 0,
    health: 52,
    resist: RES(2, 0, 0),
    gibColor: PAL.gore,
    stride: 1.6,
    rig: {
      kind: 'humanoid',
      params: { height: 1.75, broad: 0.99, bulk: 0.98 },
      posture: { hunch: 0.05, headForward: 0.02 },
    },
    body: { radius: 0.4, height: 1.76 },
    speed: { walk: 1.3, run: 3.4, sprint: 4.9, turn: 4.4 },
    ai: {
      profile: 'civilian', fov: 1.9, sightRange: 44, hearRange: 26,
      alertRadius: 20, fleeAt: 0.9, patrol: true,
    },
    combat: null,
    variants: [
      {
        skin: PAL.skinPale, shirt: PAL.clothDenim, pants: PAL.clothGrey,
        boots: PAL.leather, sleeves: 'short', hair: PAL.hair,
        layers: ['hair', 'settlerKit', 'apron'],
        apronColor: PAL.canvasBag,
      },
      {
        skin: PAL.skinTan, shirt: PAL.clothTurq, pants: PAL.clothOchre,
        boots: PAL.leatherDark, hair: 0x5a4636,
        layers: ['hair', 'settlerKit', 'backpack'],
      },
    ],
    looks: {
      /** Doctor Ilsa Voight — the only clean hem in the valley. */
      voight: {
        rigParams: { height: 1.68, broad: 0.95, bulk: 0.94 },
        skin: PAL.skinPale, shirt: PAL.clothLab, pants: PAL.clothGrey,
        boots: PAL.leatherDark, sleeves: 'short', hair: 0x4a3a2c,
        layers: ['hair', 'labCoat', 'medicalSatchel'],
      },
      /** Mayor Ordell Kessick — town coat, town hat, nothing on his back. */
      kessick: {
        rigParams: { height: 1.81, broad: 1.07, bulk: 1.10 },
        skin: PAL.skinTan, shirt: PAL.clothTurq, pants: PAL.clothOliveDark,
        boots: PAL.leather, hair: 0x6a6258,
        coatColor: PAL.clothOliveDark, coatLength: 0.62, hatColor: 0x4a4438,
        layers: ['hair', 'longCoat', 'homburg'],
      },
      /** Brother Simeon Lark — tall, thin, floor-length, carrying a staff. */
      lark: {
        rigParams: { height: 1.88, broad: 0.93, bulk: 0.88, armSpread: 0.30 },
        skin: PAL.skinPale, shirt: PAL.clothBone, pants: PAL.clothBone,
        boots: PAL.leather, hair: 0xb8b0a0,
        coatColor: PAL.clothBone, coatLength: 1.02, stoleColor: PAL.clothRust,
        staffColor: PAL.leather,
        layers: ['hair', 'longCoat', 'stole', 'staff'],
      },
    },
  },

  trader: {
    id: 'trader',
    name: 'Wasteland Trader',
    faction: 'settlers',
    hostile: false,
    xp: 0,
    health: 66,
    resist: RES(4, 1, 0),
    gibColor: PAL.gore,
    stride: 1.63,
    rig: {
      kind: 'humanoid',
      params: { height: 1.78, broad: 1.04, bulk: 1.04 },
      posture: { hunch: 0.12, headForward: 0.03, shoulderDrop: 0.06 },
    },
    body: { radius: 0.42, height: 1.79 },
    speed: { walk: 1.25, run: 3.3, sprint: 4.6, turn: 4.2 },
    ai: {
      profile: 'civilian', fov: 2.0, sightRange: 48, hearRange: 28,
      alertRadius: 22, fleeAt: 0.8, patrol: true,
    },
    combat: null,
    variants: [
      {
        skin: PAL.skinTan, shirt: PAL.clothOchre, pants: PAL.leather,
        boots: PAL.leatherDark, gloves: PAL.leather,
        layers: ['brimHat', 'traderPack', 'bandolier', 'settlerKit'],
      },
    ],
    looks: {
      /** Hosper Dray — road duster under the pack, hat brim wider than his shoulders. */
      dray: {
        rigParams: { height: 1.74, broad: 1.09, bulk: 1.14 },
        skin: PAL.skinTan, shirt: PAL.clothOchre, pants: PAL.leather,
        boots: PAL.leatherDark, gloves: PAL.leather,
        coatColor: 0x7a6a4a, coatLength: 0.66,
        layers: ['longCoat', 'brimHat', 'traderPack', 'bandolier'],
      },
    },
  },

  // ---------------------------------------------------------------- brute
  brute: {
    id: 'brute',
    name: 'Brute Mutant',
    faction: 'mutants',
    hostile: true,
    xp: 95,
    health: 290,
    resist: RES(14, 8, 90),
    gibColor: 0x6a2a20,
    stride: 2.35,
    rig: {
      kind: 'humanoid',
      params: {
        height: 2.52, broad: 1.34, bulk: 1.62, armLen: 1.12, legLen: 0.92,
        torsoLen: 1.06, headScale: 0.86, neck: 0.7, armSpread: 0.52,
      },
      posture: { hunch: 0.3, headForward: 0.22, shoulderDrop: 0.16, pelvisTilt: 0.05 },
    },
    body: { radius: 0.66, height: 2.5 },
    speed: { walk: 1.5, run: 3.5, sprint: 4.7, turn: 2.6 },
    ai: {
      profile: 'melee', fov: 2.1, sightRange: 54, hearRange: 36,
      alertRadius: 34, fleeAt: 0, forgetTime: 16, searchTime: 24,
    },
    combat: { kind: 'melee', damage: 36, reach: 3.0, swingDelay: 1.85, windup: 0.5 },
    variants: [
      {
        skin: PAL.skinBrute, shirt: PAL.leatherDark, pants: PAL.leatherDark,
        boots: PAL.rubber, sleeves: false, bulk: 1.62,
        layers: ['bruteHarness', 'kneepads'],
      },
      {
        skin: PAL.skinBrutePale, shirt: PAL.clothOliveDark, pants: PAL.clothOliveDark,
        boots: PAL.rubber, sleeves: false, bulk: 1.7,
        layers: ['bruteHarness', 'potHelmet', 'kneepads'],
      },
    ],
  },

  // ------------------------------------------------------------- creatures
  radroach: {
    id: 'radroach',
    name: 'Radroach',
    faction: 'creatures',
    hostile: true,
    xp: 6,
    health: 15,
    resist: RES(0, 0, 100),
    gibColor: 0x4a3418,
    stride: 0.55,
    rig: { kind: 'roach', params: { scale: 1.15 } },
    body: { radius: 0.22, height: 0.35 },
    speed: { walk: 1.6, run: 4.2, sprint: 5.6, turn: 8.5 },
    ai: {
      profile: 'pack', fov: 3.0, sightRange: 22, hearRange: 16, closeSense: 6,
      alertRadius: 14, fleeAt: 0, detectGain: 1.4, forgetTime: 7, searchTime: 9,
    },
    combat: { kind: 'melee', damage: 4, reach: 1.0, swingDelay: 0.85, windup: 0.18 },
    variants: [
      { shell: 0x5a3a24 },
      { shell: 0x46301e },
    ],
  },

  mongrel: {
    id: 'mongrel',
    name: 'Mongrel Dog',
    faction: 'creatures',
    hostile: true,
    xp: 18,
    health: 46,
    resist: RES(1, 0, 30),
    gibColor: 0x6a2018,
    stride: 1.35,
    rig: { kind: 'dog', params: { height: 0.8, long: 1.02 } },
    body: { radius: 0.32, height: 0.86 },
    speed: { walk: 1.7, run: 5.2, sprint: 7.4, turn: 7.2 },
    ai: {
      profile: 'pack', fov: 2.5, sightRange: 46, hearRange: 40,
      alertRadius: 28, fleeAt: 0.12, detectGain: 1.3, patrol: true,
      forgetTime: 10, searchTime: 14,
    },
    combat: { kind: 'melee', damage: 10, reach: 1.55, swingDelay: 1.0, windup: 0.22 },
    variants: [
      { fur: 0x5a4a38 },
      { fur: 0x3e352c },
      { fur: 0x6d5c42 },
    ],
  },

  // ---------------------------------------------------------------- robots
  eyebot: {
    id: 'eyebot',
    name: 'RC-7 Observer',
    faction: 'robots',
    hostile: true,
    xp: 28,
    health: 64,
    resist: RES(10, 2, 1000),
    gibColor: 0x8a8d8f,
    organic: false,
    stride: 1,
    rig: { kind: 'eyebot', params: { scale: 1 } },
    body: { radius: 0.36, height: 0.6, flying: true, hoverHeight: 1.45 },
    speed: { walk: 1.8, run: 3.6, sprint: 4.6, turn: 3.4 },
    ai: {
      profile: 'ranged', fov: 2.6, sightRange: 52, hearRange: 30,
      alertRadius: 34, fleeAt: 0, usesCover: false, forgetTime: 12, searchTime: 20,
    },
    combat: {
      kind: 'ranged', damage: 7, range: 36, spread: 0.03, magazine: 12, burst: 3,
      fireDelay: 1.5, burstDelay: 0.12, reloadTime: 2.6, minRange: 7,
      muzzle: 'head', energy: true, caliber: 'laser',
    },
    variants: [
      { shell: PAL.chrome, trim: PAL.clothTurq, eye: PAL.glowAmber },
      { shell: 0x9aa0a4, trim: PAL.clothRust, eye: PAL.glowRed },
    ],
  },

  /**
   * General Atomic domestic unit. Same hovering sphere-and-three-arms rig as
   * the observer drone, in house livery and with the guns taken out — a
   * non-combatant by construction, so `combat` is null and nothing in the
   * brain can talk it into a fight.
   */
  butler: {
    id: 'butler',
    name: 'Domestic Unit',
    faction: 'robots',
    hostile: false,
    xp: 0,
    health: 88,
    resist: RES(12, 3, 1000),
    gibColor: 0x8a8d8f,
    organic: false,
    stride: 1,
    // Deliberately bigger and higher than the observer drone: at eye level with
    // a tray held out it reads as staff, not as something to shoot.
    rig: { kind: 'eyebot', params: { scale: 1.5 } },
    body: { radius: 0.45, height: 0.9, flying: true, hoverHeight: 1.42 },
    speed: { walk: 1.2, run: 2.2, sprint: 2.8, turn: 2.6 },
    ai: {
      profile: 'civilian', fov: 2.6, sightRange: 40, hearRange: 24,
      alertRadius: 18, fleeAt: 0, usesCover: false,
    },
    combat: null,
    variants: [
      { shell: PAL.clothTurq, trim: PAL.chrome, eye: PAL.glowBlue, layers: ['butlerLivery'] },
    ],
    looks: {
      /** Mr. Pennywhistle — enamel the colour of a 1957 refrigerator. */
      pennywhistle: {
        shell: 0x7fa8a4, trim: PAL.chrome, eye: PAL.glowBlue,
        liveryColor: PAL.clothMaroon,
        layers: ['butlerLivery'],
      },
    },
  },

  turret: {
    id: 'turret',
    name: 'Sentry Turret',
    faction: 'robots',
    hostile: true,
    xp: 34,
    health: 110,
    resist: RES(16, 4, 1000),
    gibColor: 0x8a8d8f,
    organic: false,
    stride: 1,
    rig: { kind: 'turret', params: { scale: 1.3 } },
    body: { radius: 0.45, height: 1.35, static: true },
    speed: { walk: 0, run: 0, sprint: 0, turn: 0 },
    ai: {
      profile: 'turret', fov: 2.4, sightRange: 50, hearRange: 24,
      alertRadius: 30, fleeAt: 0, forgetTime: 8, searchTime: 6,
    },
    combat: {
      kind: 'ranged', damage: 8, range: 48, spread: 0.045, magazine: 999, burst: 4,
      fireDelay: 1.7, burstDelay: 0.1, traverse: 2.1, muzzle: 'barrelR', caliber: '5mm',
    },
    variants: [
      { shell: PAL.steelDark },
    ],
  },
};

export const DEF_IDS = Object.keys(DEFS);

/** Per-limb health as a fraction of max health — crossing zero cripples it. */
export const LIMB_FRACTION = {
  head: 0.34,
  torso: 1.0,
  leftArm: 0.30,
  rightArm: 0.30,
  leftLeg: 0.34,
  rightLeg: 0.34,
};

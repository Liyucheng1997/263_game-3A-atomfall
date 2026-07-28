/**
 * Authored world layout — the composition spine of the map.
 *
 * Everything downstream (heightfield stamping, prop placement, landmark
 * registration, compass markers) reads these constants, so moving a landmark
 * here moves the terrain that supports it, the road that leads to it and the
 * marker that points at it, all together.
 *
 * The map is a 1600m square centred on the origin. Composition rules that this
 * table encodes:
 *   - The crater sits south-east and is the lowest, brightest thing on the map.
 *   - The highway runs NW -> SE and *terminates in the crater*, so the strongest
 *     leading line in the world points at the story.
 *   - The town sits in the middle-distance from spawn, off the highway spur.
 *   - Tall thin silhouettes (mast, water tower) sit on high ground on opposite
 *     sides so at least one is on the horizon from anywhere.
 *   - The border rises into a mountain rim so the horizon is never just fog.
 */

export const MAP_SIZE = 1600;          // metres, square
export const HALF_EXTENT = 780;        // playable clamp (rim mountains beyond)

/** Named places. `r` is the "you have arrived" radius used by the compass. */
export const LANDMARKS = {
  crater: {
    id: 'crater', label: 'GROUND ZERO', x: 415, z: -255, r: 210,
    biome: 'blastzone', discoverRadius: 260,
  },
  town: {
    id: 'coldspring', label: 'COLD SPRING', x: -150, z: -215, r: 145,
    biome: 'ruins', discoverRadius: 170,
  },
  vault: {
    id: 'vault', label: 'VAULT-COR 12', x: -455, z: 268, r: 70,
    biome: 'vault', discoverRadius: 110,
  },
  overpass: {
    id: 'overpass', label: 'COLLAPSED OVERPASS', x: 95, z: 55, r: 75,
    biome: 'highway', discoverRadius: 110,
  },
  waterTower: {
    id: 'watertower', label: 'SADDLEBACK TANK', x: 268, z: 335, r: 30,
    biome: 'scrub', discoverRadius: 70,
  },
  mast: {
    id: 'relay', label: 'RELAY STATION AX-9', x: -545, z: -505, r: 45,
    biome: 'mesa', discoverRadius: 90,
  },
  driveIn: {
    id: 'drivein', label: 'STARLITE DRIVE-IN', x: 462, z: 292, r: 60,
    biome: 'scrub', discoverRadius: 95,
  },
  gasStation: {
    id: 'redcomet', label: 'RED COMET FUEL', x: 22, z: -108, r: 34,
    biome: 'ruins', discoverRadius: 55,
  },
};

/** Where the player wakes up. Chosen for the opening shot, not convenience. */
export const SPAWN = {
  x: -528, z: 470,
  /**
   * The camera is aimed so the Saddleback water tower sits on the horizon
   * slightly right of centre and the elevated highway enters from the left and
   * runs *toward* it. A vista with nothing to resolve on is a failed vista, and
   * the previous aim pointed at an empty stretch of plain.
   */
  lookAt: { x: 300, z: 236 },
  /** Plateau radius carved into the heightfield so the vista reads. */
  padRadius: 26,
};

/**
 * The elevated interstate. Runs off the NW corner, crosses the valley on
 * pylons, and dives into the blast crater where it simply stops existing.
 */
export const HIGHWAY = [
  { x: -840, z: 690 },
  { x: -600, z: 545 },
  { x: -395, z: 405 },
  { x: -190, z: 236 },
  { x: 20, z: 112 },
  { x: 172, z: 8 },
  { x: 320, z: -96 },
  { x: 452, z: -206 },
  { x: 560, z: -300 },
];

/** Span index range (in HIGHWAY segment units) that has fallen into the valley. */
export const HIGHWAY_BREAK = { from: 4.15, to: 4.95 };

/** Surface roads — flattened into the terrain, asphalt splat, lead the eye. */
export const ROADS = [
  {
    id: 'townspur', width: 9,
    points: [
      { x: -190, z: 236 }, { x: -166, z: 130 }, { x: -128, z: 30 },
      { x: -92, z: -70 }, { x: -78, z: -150 }, { x: -104, z: -218 },
      { x: -190, z: -262 }, { x: -300, z: -300 },
    ],
  },
  {
    id: 'mainstreet', width: 11,
    points: [
      { x: -300, z: -168 }, { x: -215, z: -190 }, { x: -120, z: -212 },
      { x: -20, z: -226 }, { x: 96, z: -238 }, { x: 210, z: -250 },
    ],
  },
  {
    // The portal faces south, so the spur has to swing around the shoulder of
    // the hill and come at it head-on. A road that arrives behind a landmark
    // is worse than no road: it leads the eye to the back of the set.
    id: 'vaultroad', width: 8,
    points: [
      { x: -395, z: 405 }, { x: -430, z: 366 }, { x: -486, z: 330 },
      { x: -516, z: 276 }, { x: -505, z: 220 }, { x: -472, z: 190 },
      { x: -455, z: 200 }, { x: -455, z: 232 },
    ],
  },
  {
    id: 'towerlane', width: 7,
    points: [
      { x: 20, z: 112 }, { x: 118, z: 168 }, { x: 214, z: 262 },
      { x: 268, z: 335 }, { x: 372, z: 320 }, { x: 462, z: 292 },
    ],
  },
];

/** The dry riverbed. Cracked mud in the bed, cottonwood skeletons on the banks. */
export const RIVER = [
  { x: -690, z: -690 },
  { x: -470, z: -540 },
  { x: -300, z: -430 },
  { x: -150, z: -352 },
  { x: 20, z: -300 },
  { x: 205, z: -190 },
  { x: 372, z: -60 },
  { x: 545, z: 40 },
  { x: 720, z: 150 },
];

/** Mesa/hill stamps that guarantee readable silhouettes where we need them. */
export const TERRAIN_STAMPS = [
  // Vault hillside — a fat shoulder of rock the door is cut into.
  { kind: 'hill', x: -470, z: 320, r: 132, h: 62, sharp: 1.5 },
  // Relay mesa — the highest point on the west side.
  { kind: 'mesa', x: -545, z: -505, r: 155, h: 96, flat: 0.55 },
  // Saddleback — modest rise that lifts the water tower onto the skyline.
  { kind: 'hill', x: 268, z: 335, r: 118, h: 62, sharp: 1.25 },
  // Spawn bluff.
  { kind: 'mesa', x: -528, z: 470, r: 104, h: 72, flat: 0.42 },
  // Mid-valley buttes that break up the middle distance.
  { kind: 'mesa', x: -60, z: 430, r: 96, h: 58, flat: 0.5 },
  { kind: 'mesa', x: 620, z: 520, r: 130, h: 74, flat: 0.45 },
  { kind: 'hill', x: 330, z: -560, r: 140, h: 52, sharp: 1.1 },
  { kind: 'hill', x: -700, z: 120, r: 120, h: 55, sharp: 1.3 },
];

/** Flat building pads, carved before props are placed. */
export const PADS = [
  { x: -150, z: -215, rx: 175, rz: 105, blend: 90 },   // town
  { x: 22, z: -108, rx: 46, rz: 40, blend: 30 },       // gas station
  { x: 462, z: 292, rx: 78, rz: 62, blend: 44 },       // drive-in
  { x: -455, z: 238, rx: 44, rz: 68, blend: 40 },      // vault forecourt + approach cutting
];

/** Layer ids in splat order. Index matters — the shader reads them positionally. */
export const SURFACE_LAYERS = [
  'dirt',        // 0  dry compacted dirt, the default ground
  'cracked',     // 1  cracked earth / dry mud (riverbed, playa)
  'sand',        // 2  wind-drifted sand
  'gravel',      // 3  gravel + talus at the angle of repose
  'ash',         // 4  grey fallout ash
  'asphalt',     // 5  road tar
  'grass',       // 6  dead scrub grass
  'glass',       // 7  vitrified, irradiated crater glass
];

/** Contract surface ids (`world.surfaceAt`) per splat layer. */
export const SURFACE_CONTRACT_ID = [
  'dirt', 'dirt', 'sand', 'rubble', 'ash', 'asphalt', 'grass', 'irradiated',
];

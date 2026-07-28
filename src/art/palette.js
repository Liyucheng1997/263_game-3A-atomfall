import * as THREE from 'three';

/**
 * ATOMFALL palette — 1950s American atompunk, twenty years after the bombs.
 *
 * Rules this table encodes:
 *  - Everything is desaturated. Nothing here has chroma above ~0.45 except the
 *    signage neons and the single phosphor accent.
 *  - Warm earth (bone, ochre, rust) against cool shadow (slate, diesel blue).
 *  - Pastel appliance colours are the only "optimism" left; they read as faded
 *    memory, never as candy.
 *  - `phosphorGreen` is the ONE acid green in the project. It belongs to
 *    Pip-Boy and terminal glass. Nothing else may use it.
 *
 * `PALETTE_HEX` holds CSS strings for canvas work; `palette` holds
 * `THREE.Color` instances already in the renderer's working colour space.
 */

export const PALETTE_HEX = {
  // --- bone / bleached ---------------------------------------------------
  boneBleached:      '#d9d2be',
  boneShadow:        '#b1a68c',
  boneDeep:          '#8b8069',

  // --- rust / oxide ------------------------------------------------------
  rustBloom:         '#b0663a',
  rustOrange:        '#8c4a24',
  rustDeep:          '#5a2c15',
  rustBleed:         '#6f3a1e',
  primerOxide:       '#7a3a28',

  // --- military / industrial --------------------------------------------
  oliveDrab:         '#55583a',
  oliveDeep:         '#383b26',
  oliveLight:        '#767a53',
  dieselBlue:        '#465565',
  dieselDeep:        '#2c3742',
  gunmetal:          '#4a4d50',
  steelBase:         '#63666a',
  steelBright:       '#9ba0a5',
  chromeBase:        '#a9adb2',
  chromeHot:         '#e4e8ec',

  // --- dust / earth ------------------------------------------------------
  dustOchre:         '#a8895c',
  dustPale:          '#c8b189',
  dustDark:          '#6e5a3c',
  dirtBrown:         '#6b5744',
  clayRed:           '#8a5a41',
  sandPale:          '#cbb894',
  sandShadow:        '#9c8663',

  // --- ash / soot / concrete --------------------------------------------
  ashPale:           '#9a958c',
  ashGrey:           '#6e6a63',
  soot:              '#241f1c',
  charcoal:          '#2a2724',
  concreteGrey:      '#8b877c',
  concreteDark:      '#55524b',
  concreteLight:     '#a6a297',
  asphaltBlack:      '#33322f',
  asphaltPale:       '#565550',

  // --- masonry / wood ----------------------------------------------------
  brickRed:          '#7a4437',
  brickPale:         '#96685a',
  mortarGrey:        '#9d978a',
  woodGrey:          '#7c7266',
  woodBrown:         '#6b543c',
  woodDeep:          '#42331f',

  // --- fabric / organic --------------------------------------------------
  canvasOlive:       '#6a6a4c',
  canvasFaded:       '#8e8c6d',
  leatherTan:        '#7a5c3e',
  leatherDark:       '#4a3728',
  rubberBlack:       '#26262a',
  rubberBloom:       '#5b5a55',
  boneWhite:         '#e2dcc9',
  bloodDried:        '#4e211c',
  bloodFresh:        '#7d1f19',
  mossGreen:         '#5c6640',

  // --- pastel appliance / diner -----------------------------------------
  fadedTurquoise:    '#6fa8a0',
  turquoisePastel:   '#9ac7c0',
  applianceCream:    '#e2d6b8',
  applianceButter:   '#dcc47e',
  appliancePink:     '#d4a096',
  applianceMint:     '#a9c4a4',
  vinylRed:          '#8e3b34',
  vinylRedDeep:      '#5d221e',
  dinerYellow:       '#c9a33f',
  bakeliteCream:     '#d8c9a0',
  bakeliteBrown:     '#4a3a2c',

  // --- oxide specials ----------------------------------------------------
  copperBase:        '#8c5a3a',
  copperBright:      '#b07a4a',
  verdigris:         '#5e8f7b',
  verdigrisPale:     '#87ad99',
  brassDull:         '#8a7440',

  // --- glass -------------------------------------------------------------
  glassTeal:         '#7f9a95',
  glassGrime:        '#6d6a5c',

  // --- emissive: signage only -------------------------------------------
  neonRuby:          '#ff4a44',
  neonAmber:         '#ff9a3c',
  neonIce:           '#a8dcff',
  nixieOrange:       '#ff7a26',

  // --- the one accent ----------------------------------------------------
  phosphorGreen:     '#3bff78',
  phosphorDim:       '#0f4d26',   // luminance variant of phosphorGreen
  phosphorGlow:      '#b6ffd0',   // luminance variant of phosphorGreen

  // --- atmosphere --------------------------------------------------------
  hazeDay:           '#b9bfbe',
  hazeDusk:          '#c2a189',
  hazeNight:         '#3a4356',
  skyDay:            '#93a9bd',
  skyDusk:           '#7b6a72',
  skyNight:          '#131a26',
  radSickly:         '#9aa84b',
};

/** Every palette entry as a `THREE.Color` in the renderer's working space. */
export const palette = {};
for (const [k, v] of Object.entries(PALETTE_HEX)) {
  palette[k] = new THREE.Color(v);
}
Object.freeze(palette);

/** Convenience: fetch a hex string, tolerating a Color or a raw string. */
export function hexOf(c) {
  if (typeof c === 'string') return c[0] === '#' ? c : (PALETTE_HEX[c] ?? '#ff00ff');
  if (c && c.isColor) return `#${c.getHexString()}`;
  return '#ff00ff';
}

/** Convenience: fetch a `THREE.Color`, tolerating a name, hex string or Color. */
export function colorOf(c) {
  if (c && c.isColor) return c;
  if (typeof c === 'string') {
    if (palette[c]) return palette[c];
    return new THREE.Color(c);
  }
  if (typeof c === 'number') return new THREE.Color(c);
  return new THREE.Color(0xff00ff);
}

/**
 * Linear sRGB triplet (0..1) for a palette entry — what the texture forge
 * composites in. Canvas pixels are sRGB-encoded, so the forge works in
 * *sRGB* 0..1 and hands the bytes straight to the canvas.
 */
export function srgb01(c) {
  const hex = hexOf(c);
  return [
    parseInt(hex.slice(1, 3), 16) / 255,
    parseInt(hex.slice(3, 5), 16) / 255,
    parseInt(hex.slice(5, 7), 16) / 255,
  ];
}

/**
 * Time-of-day grading table.
 *
 * RENDER drives post from this; WORLD drives the sun, fog and sky from it.
 * Both reading the same numbers is what stops the world and the grade from
 * disagreeing about what hour it is.
 *
 * Fields:
 *   hour             canonical clock hour for this key
 *   sun              directional light colour              (Color)
 *   sunIntensity     directional light intensity
 *   sunElevation     degrees above horizon — keep it low, always
 *   sunAzimuth       degrees, 0 = +Z
 *   ambient          hemisphere sky colour                 (Color)
 *   ground           hemisphere ground bounce colour       (Color)
 *   ambientIntensity hemisphere intensity
 *   sky              zenith colour                         (Color)
 *   horizon          horizon band colour                   (Color)
 *   fog              THREE.FogExp2 colour                  (Color)
 *   fogDensity       FogExp2 density
 *   haze             aerial-perspective tint for distance  (Color)
 *   hazeStrength     0..1, how fast distance goes pale
 *   exposure         renderer.toneMappingExposure
 *   bloom            { strength, threshold, radius }
 *   grade            { lift, gamma, gain, saturation, contrast, vignette }
 */
function grade(o) {
  return {
    ...o,
    sun: colorOf(o.sun),
    ambient: colorOf(o.ambient),
    ground: colorOf(o.ground),
    sky: colorOf(o.sky),
    horizon: colorOf(o.horizon),
    fog: colorOf(o.fog),
    haze: colorOf(o.haze),
  };
}

export const timeOfDayGrades = {
  dawn: grade({
    hour: 6,
    sun: '#ff9f62', sunIntensity: 1.75, sunElevation: 6, sunAzimuth: 95,
    ambient: '#6b7d96', ground: '#6a5a45', ambientIntensity: 0.55,
    sky: '#5f728c', horizon: '#e3a878',
    fog: '#b3a291', fogDensity: 0.0062,
    haze: '#c8b4a0', hazeStrength: 0.72,
    exposure: 1.02,
    bloom: { strength: 0.42, threshold: 0.72, radius: 0.55 },
    grade: { lift: 0.012, gamma: 1.0, gain: 1.02, saturation: 0.86, contrast: 1.04, vignette: 0.28 },
  }),
  noon: grade({
    hour: 12,
    sun: '#ffeeca', sunIntensity: 3.05, sunElevation: 58, sunAzimuth: 150,
    ambient: '#93a9bd', ground: '#8a7a5e', ambientIntensity: 0.72,
    sky: '#93a9bd', horizon: '#cfc7b4',
    fog: '#c3c0b3', fogDensity: 0.0030,
    haze: '#b9bfbe', hazeStrength: 0.58,
    exposure: 0.94,
    bloom: { strength: 0.26, threshold: 0.86, radius: 0.4 },
    grade: { lift: 0.0, gamma: 1.02, gain: 1.0, saturation: 0.8, contrast: 1.08, vignette: 0.22 },
  }),
  afternoon: grade({
    hour: 16,
    sun: '#ffd79a', sunIntensity: 2.5, sunElevation: 28, sunAzimuth: 210,
    ambient: '#8ba0b6', ground: '#8b7551', ambientIntensity: 0.62,
    sky: '#8ba3ba', horizon: '#d8b48c',
    fog: '#c0b3a0', fogDensity: 0.0038,
    haze: '#c3b6a4', hazeStrength: 0.64,
    exposure: 0.98,
    bloom: { strength: 0.32, threshold: 0.8, radius: 0.45 },
    grade: { lift: 0.004, gamma: 1.0, gain: 1.01, saturation: 0.83, contrast: 1.06, vignette: 0.24 },
  }),
  dusk: grade({
    hour: 19,
    sun: '#ff7434', sunIntensity: 1.5, sunElevation: 4, sunAzimuth: 265,
    ambient: '#5d6a86', ground: '#6b5340', ambientIntensity: 0.5,
    sky: '#4c5570', horizon: '#e2763c',
    fog: '#a1836e', fogDensity: 0.0070,
    haze: '#c2a189', hazeStrength: 0.8,
    exposure: 1.08,
    bloom: { strength: 0.55, threshold: 0.62, radius: 0.62 },
    grade: { lift: 0.02, gamma: 0.98, gain: 1.04, saturation: 0.9, contrast: 1.05, vignette: 0.34 },
  }),
  night: grade({
    hour: 0,
    sun: '#8296c8', sunIntensity: 0.24, sunElevation: 34, sunAzimuth: 30,
    ambient: '#2a3348', ground: '#221f22', ambientIntensity: 0.3,
    sky: '#131a26', horizon: '#2b3446',
    fog: '#1d2431', fogDensity: 0.0090,
    haze: '#3a4356', hazeStrength: 0.86,
    exposure: 1.22,
    bloom: { strength: 0.7, threshold: 0.4, radius: 0.7 },
    grade: { lift: 0.03, gamma: 1.06, gain: 0.94, saturation: 0.62, contrast: 1.12, vignette: 0.44 },
  }),
  radstorm: grade({
    hour: 15,
    sun: '#c2c46a', sunIntensity: 0.85, sunElevation: 22, sunAzimuth: 190,
    ambient: '#6c7448', ground: '#4e4a2e', ambientIntensity: 0.45,
    sky: '#5a6140', horizon: '#8e9153',
    fog: '#77804f', fogDensity: 0.0135,
    haze: '#8b9159', hazeStrength: 0.94,
    exposure: 1.05,
    bloom: { strength: 0.6, threshold: 0.55, radius: 0.66 },
    grade: { lift: 0.026, gamma: 1.0, gain: 0.98, saturation: 0.7, contrast: 1.1, vignette: 0.4 },
  }),
};

/** Keyframe order used when interpolating by clock hour. */
const TOD_CYCLE = [
  { at: 0, key: 'night' },
  { at: 5.5, key: 'night' },
  { at: 7, key: 'dawn' },
  { at: 12, key: 'noon' },
  { at: 16, key: 'afternoon' },
  { at: 19.5, key: 'dusk' },
  { at: 21.5, key: 'night' },
  { at: 24, key: 'night' },
];

const _lerpNum = (a, b, t) => a + (b - a) * t;

/**
 * Blend the grading table at an arbitrary clock hour (0..24).
 * `radstorm` is deliberately excluded — it is a weather override, not a time.
 * Returns a fresh object each call; do not call it per frame in a hot loop.
 */
export function gradeAtHour(hours) {
  const h = ((hours % 24) + 24) % 24;
  let i = 0;
  while (i < TOD_CYCLE.length - 1 && TOD_CYCLE[i + 1].at <= h) i++;
  const a = TOD_CYCLE[i];
  const b = TOD_CYCLE[Math.min(i + 1, TOD_CYCLE.length - 1)];
  const span = Math.max(1e-4, b.at - a.at);
  const t = Math.min(1, Math.max(0, (h - a.at) / span));
  const A = timeOfDayGrades[a.key];
  const B = timeOfDayGrades[b.key];

  const out = {
    hour: h,
    sun: A.sun.clone().lerp(B.sun, t),
    sunIntensity: _lerpNum(A.sunIntensity, B.sunIntensity, t),
    sunElevation: _lerpNum(A.sunElevation, B.sunElevation, t),
    sunAzimuth: _lerpNum(A.sunAzimuth, B.sunAzimuth, t),
    ambient: A.ambient.clone().lerp(B.ambient, t),
    ground: A.ground.clone().lerp(B.ground, t),
    ambientIntensity: _lerpNum(A.ambientIntensity, B.ambientIntensity, t),
    sky: A.sky.clone().lerp(B.sky, t),
    horizon: A.horizon.clone().lerp(B.horizon, t),
    fog: A.fog.clone().lerp(B.fog, t),
    fogDensity: _lerpNum(A.fogDensity, B.fogDensity, t),
    haze: A.haze.clone().lerp(B.haze, t),
    hazeStrength: _lerpNum(A.hazeStrength, B.hazeStrength, t),
    exposure: _lerpNum(A.exposure, B.exposure, t),
    bloom: {
      strength: _lerpNum(A.bloom.strength, B.bloom.strength, t),
      threshold: _lerpNum(A.bloom.threshold, B.bloom.threshold, t),
      radius: _lerpNum(A.bloom.radius, B.bloom.radius, t),
    },
    grade: {
      lift: _lerpNum(A.grade.lift, B.grade.lift, t),
      gamma: _lerpNum(A.grade.gamma, B.grade.gamma, t),
      gain: _lerpNum(A.grade.gain, B.grade.gain, t),
      saturation: _lerpNum(A.grade.saturation, B.grade.saturation, t),
      contrast: _lerpNum(A.grade.contrast, B.grade.contrast, t),
      vignette: _lerpNum(A.grade.vignette, B.grade.vignette, t),
    },
  };
  return out;
}

/** In-world brand kit. STORY and WORLD may use these names freely. */
export const BRANDS = {
  ATOM_COLA: {
    id: 'ATOM_COLA', name: 'ATOM-COLA', tagline: 'THE TASTE OF TOMORROW',
    primary: PALETTE_HEX.vinylRed, secondary: PALETTE_HEX.applianceCream,
    accent: PALETTE_HEX.fadedTurquoise, mark: 'atom',
  },
  RED_COMET: {
    id: 'RED_COMET', name: 'RED COMET FUEL', tagline: 'PUT A STAR IN YOUR TANK',
    primary: PALETTE_HEX.vinylRed, secondary: PALETTE_HEX.applianceButter,
    accent: PALETTE_HEX.chromeBase, mark: 'comet',
  },
  VAULT_COR: {
    id: 'VAULT_COR', name: 'VAULT-COR', tagline: 'A SAFER TOMORROW, TODAY',
    primary: PALETTE_HEX.dieselBlue, secondary: PALETTE_HEX.applianceButter,
    accent: PALETTE_HEX.steelBright, mark: 'cog',
  },
  SUNBEAM: {
    id: 'SUNBEAM', name: 'SUNBEAM APPLIANCES', tagline: 'BRIGHTENS EVERY HOME',
    primary: PALETTE_HEX.applianceButter, secondary: PALETTE_HEX.fadedTurquoise,
    accent: PALETTE_HEX.applianceCream, mark: 'sunburst',
  },
  GENERAL_ATOMIC: {
    id: 'GENERAL_ATOMIC', name: 'GENERAL ATOMIC', tagline: 'POWER FOR THE PEOPLE',
    primary: PALETTE_HEX.oliveDrab, secondary: PALETTE_HEX.applianceCream,
    accent: PALETTE_HEX.dinerYellow, mark: 'atom',
  },
  NUKALITE: {
    id: 'NUKALITE', name: 'NUKALITE', tagline: 'LIGHT THAT NEVER QUITS',
    primary: PALETTE_HEX.dinerYellow, secondary: PALETTE_HEX.dieselDeep,
    accent: PALETTE_HEX.neonAmber, mark: 'sunburst',
  },
  HAPPY_HOMES: {
    id: 'HAPPY_HOMES', name: 'HAPPY HOMES', tagline: 'YOUR CORNER OF THE FUTURE',
    primary: PALETTE_HEX.turquoisePastel, secondary: PALETTE_HEX.appliancePink,
    accent: PALETTE_HEX.applianceCream, mark: 'roof',
  },
  PROSPECT_DINER: {
    id: 'PROSPECT_DINER', name: 'PROSPECT DINER', tagline: 'OPEN ALL NITE',
    primary: PALETTE_HEX.vinylRed, secondary: PALETTE_HEX.turquoisePastel,
    accent: PALETTE_HEX.chromeHot, mark: 'starburst',
  },
};

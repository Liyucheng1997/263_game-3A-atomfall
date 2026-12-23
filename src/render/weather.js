/**
 * Weather presets.
 *
 * Every preset carries the *same* keys so the whole struct can be blended
 * generically — `setWeather('dust', 0.4)` is literally `clear` lerped 40% of
 * the way to `dust`, and switching weather is a timed lerp between two of those
 * results. Nothing snaps.
 *
 * Colours are plain `[r,g,b]` arrays in linear light, not THREE.Color, so the
 * lerp does not have to care what a field is.
 */

export const WEATHER_BASE = {
  // --- sky scattering ----------------------------------------------------
  turbidity: 2.3,
  mie: 1.0,
  rayleigh: 1.0,
  hazeStrength: 0.50,
  hazeFalloff: 3.4,
  // Pale blue-grey, per CONTRACTS §5 — "distance goes pale and blue-grey".
  // This was warm ochre, which collapsed the frame to two values (ochre near,
  // ivory far) and read as an overexposed sensor rather than as depth. The
  // warm/cool *split* between near ground and far haze is the whole point.
  hazeColor: [0.62, 0.68, 0.78],
  skyTint: [1.0, 1.0, 1.0],
  skyDesat: 0.0,
  skyExposureMul: 1.0,

  // --- cloud decks -------------------------------------------------------
  // `*Cover` is a *threshold* into `Sky.deck()`, whose output is a weighted
  // mean of three noise channels and therefore clusters tightly around 0.5.
  // Anything at or above ~0.6 evaluates to zero over the whole dome — which is
  // how this shipped for five rounds with a permanently cloudless sky.
  cirrusCover: 0.40,
  cirrusOpacity: 0.45,
  stratusCover: 0.36,
  stratusOpacity: 0.55,
  stratusDark: 0.44,
  cloudLit: [1.0, 0.96, 0.89],
  cloudShadow: [0.34, 0.32, 0.31],

  // --- wind --------------------------------------------------------------
  windSpeed: 1.1,
  windDir: 25,

  // --- aerial perspective ------------------------------------------------
  fogDensity: 0.00062,
  fogHeight: 240,
  fogMax: 0.80,
  fogTint: [0.92, 0.97, 1.06],
  desatPerMeter: 0.00022,
  desatMax: 0.30,

  // --- volumetrics -------------------------------------------------------
  godray: 1.25,
  godrayDensity: 0.88,

  // --- lighting ----------------------------------------------------------
  sunMul: 1.0,
  ambientMul: 1.0,
  ambientTint: [1.0, 1.0, 1.0],

  // --- particulate -------------------------------------------------------
  nearDust: 0.55,
  farDebris: 0.50,
  dustColor: [0.60, 0.55, 0.44],
  dustFall: 0.0,
  dustSize: 1.0,

  // --- screen ------------------------------------------------------------
  grain: 0.050,
  screenDust: 0.30,
  warp: 0.0,
  vignette: 0.60,
  bloomMul: 1.0,

  // --- events ------------------------------------------------------------
  aurora: 0.0,
  lightning: 0,          // strikes per minute
};

const preset = (o) => Object.assign({}, WEATHER_BASE, o);

export const WEATHER = {
  /** Baseline dusty-blue wasteland day. */
  clear: preset({}),

  /** Flat grey lid. Sun mostly killed, ambient lifted, shafts almost gone. */
  overcast: preset({
    turbidity: 4.2, mie: 2.4, hazeStrength: 0.72, hazeFalloff: 2.6, skyDesat: 0.30,
    hazeColor: [0.70, 0.70, 0.68], skyExposureMul: 0.85,
    cirrusCover: 0.25, cirrusOpacity: 0.35,
    stratusCover: 0.30, stratusOpacity: 0.92, stratusDark: 0.62,
    cloudLit: [0.72, 0.72, 0.70], cloudShadow: [0.24, 0.24, 0.25],
    windSpeed: 1.8, windDir: 40,
    fogDensity: 0.0027, fogHeight: 200, fogMax: 0.84,
    desatPerMeter: 0.00060, desatMax: 0.66,
    godray: 0.25, godrayDensity: 0.80,
    sunMul: 0.46, ambientMul: 1.70, ambientTint: [0.92, 0.95, 1.0],
    nearDust: 0.40, farDebris: 0.35, dustColor: [0.55, 0.55, 0.50], dustFall: 0.05,
    grain: 0.055, screenDust: 0.25, vignette: 0.66, bloomMul: 0.70,
  }),

  /** Ochre dust storm. Visibility collapses, shafts get *stronger*. */
  dust: preset({
    turbidity: 8.5, mie: 5.0, hazeStrength: 0.95, hazeFalloff: 1.5, skyDesat: 0.08,
    hazeColor: [0.92, 0.60, 0.26], skyTint: [1.14, 0.90, 0.60],
    cirrusCover: 0.56, cirrusOpacity: 0.25,
    stratusCover: 0.46, stratusOpacity: 0.55, stratusDark: 0.50,
    cloudLit: [0.95, 0.80, 0.58], cloudShadow: [0.40, 0.31, 0.22],
    windSpeed: 5.5, windDir: 15,
    fogDensity: 0.0105, fogHeight: 120, fogMax: 0.92, fogTint: [1.12, 0.95, 0.70],
    desatPerMeter: 0.0011, desatMax: 0.72,
    godray: 1.60, godrayDensity: 0.92,
    sunMul: 0.60, ambientMul: 1.10, ambientTint: [1.10, 0.94, 0.72],
    nearDust: 2.60, farDebris: 2.40, dustColor: [0.72, 0.58, 0.38],
    dustFall: 0.25, dustSize: 1.35,
    grain: 0.085, screenDust: 0.90, warp: 0.12, vignette: 0.72, bloomMul: 0.85,
  }),

  /** Rad storm. Sickly green-yellow, lightning, heavy grain, screen warp. */
  radstorm: preset({
    turbidity: 6.5, mie: 3.4, rayleigh: 1.3, hazeStrength: 0.80, hazeFalloff: 2.2,
    hazeColor: [0.62, 0.74, 0.32], skyTint: [0.80, 1.15, 0.55], skyDesat: 0.10,
    cirrusCover: 0.46, cirrusOpacity: 0.50,
    stratusCover: 0.22, stratusOpacity: 0.95, stratusDark: 0.72,
    cloudLit: [0.62, 0.78, 0.42], cloudShadow: [0.15, 0.20, 0.12],
    windSpeed: 6.5, windDir: 300,
    fogDensity: 0.0062, fogHeight: 150, fogMax: 0.90, fogTint: [0.80, 1.10, 0.62],
    desatPerMeter: 0.0009, desatMax: 0.62,
    godray: 0.70, godrayDensity: 0.85,
    // Fill, not key. The sun stays killed at 0.40 — what makes a rad storm
    // oppressive is that nothing casts — but with ambient at 1.20 the ground
    // measured 6/10/24 against a 150-bright sky and had no readable form at
    // all. Lifting the fill gives the terrain shape back without softening the
    // contrast between the lid and the land.
    sunMul: 0.40, ambientMul: 1.55, ambientTint: [0.78, 1.05, 0.60],
    nearDust: 2.20, farDebris: 2.00, dustColor: [0.48, 0.62, 0.30],
    dustFall: 0.35, dustSize: 1.20,
    grain: 0.16, screenDust: 0.70, warp: 0.85, vignette: 0.78, bloomMul: 1.15,
    aurora: 0.90, lightning: 14,
  }),

  /** Ash fall. Colour drains out; big slow flakes. */
  ashfall: preset({
    turbidity: 4.8, mie: 2.8, hazeStrength: 0.78, hazeFalloff: 2.4, skyDesat: 0.55,
    hazeColor: [0.60, 0.58, 0.56], skyTint: [0.92, 0.92, 0.94], skyExposureMul: 0.9,
    cirrusCover: 0.35, cirrusOpacity: 0.40,
    stratusCover: 0.32, stratusOpacity: 0.88, stratusDark: 0.60,
    cloudLit: [0.62, 0.61, 0.60], cloudShadow: [0.20, 0.20, 0.21],
    windSpeed: 1.4, windDir: 200,
    fogDensity: 0.0042, fogHeight: 175, fogMax: 0.88, fogTint: [0.95, 0.95, 0.96],
    desatPerMeter: 0.0008, desatMax: 0.70,
    godray: 0.45,
    sunMul: 0.44, ambientMul: 1.60, ambientTint: [0.95, 0.95, 0.98],
    nearDust: 2.00, farDebris: 1.60, dustColor: [0.62, 0.61, 0.60],
    dustFall: 0.55, dustSize: 1.60,
    grain: 0.075, screenDust: 0.45, vignette: 0.70, bloomMul: 0.80,
  }),

  /** Ground fog. Short visibility, but the fog colour is still the sky. */
  fog: preset({
    turbidity: 3.4, mie: 2.0, hazeStrength: 0.88, hazeFalloff: 1.8, skyDesat: 0.42,
    hazeColor: [0.74, 0.74, 0.72],
    cirrusCover: 0.44, cirrusOpacity: 0.30,
    stratusCover: 0.45, stratusOpacity: 0.70, stratusDark: 0.45,
    windSpeed: 0.5, windDir: 90,
    fogDensity: 0.0195, fogHeight: 60, fogMax: 0.95,
    desatPerMeter: 0.0016, desatMax: 0.80,
    godray: 1.20, godrayDensity: 0.95,
    sunMul: 0.62, ambientMul: 1.75,
    nearDust: 1.10, farDebris: 0.60, dustColor: [0.66, 0.66, 0.64],
    dustFall: 0.02, dustSize: 1.10,
    grain: 0.050, screenDust: 0.30, vignette: 0.68, bloomMul: 0.90,
  }),
};

export const WEATHER_IDS = Object.keys(WEATHER);

const KEYS = Object.keys(WEATHER_BASE);

/** Fresh mutable copy of the base struct. */
export function newWeatherState() {
  const out = {};
  for (const k of KEYS) {
    const v = WEATHER_BASE[k];
    out[k] = Array.isArray(v) ? [...v] : v;
  }
  return out;
}

/** `out = a + (b - a) * t`, in place, for every key. No allocation. */
export function lerpWeather(out, a, b, t) {
  for (const k of KEYS) {
    const av = a[k];
    const bv = b[k];
    if (Array.isArray(av)) {
      const o = out[k];
      o[0] = av[0] + (bv[0] - av[0]) * t;
      o[1] = av[1] + (bv[1] - av[1]) * t;
      o[2] = av[2] + (bv[2] - av[2]) * t;
    } else {
      out[k] = av + (bv - av) * t;
    }
  }
  return out;
}

/** Copies `src` into `out` without allocating. */
export function copyWeather(out, src) {
  for (const k of KEYS) {
    const v = src[k];
    if (Array.isArray(v)) {
      const o = out[k];
      o[0] = v[0]; o[1] = v[1]; o[2] = v[2];
    } else {
      out[k] = v;
    }
  }
  return out;
}

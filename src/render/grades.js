/**
 * Named colour-grade presets.
 *
 * Everything is authored in linear light and applied before tone mapping, so
 * these read as a film print emulation rather than an Instagram filter. Rules
 * of the house style:
 *
 *   · shadows go cool and slightly blue-green, highlights go warm — never the
 *     other way round, and never both warm (that is the "everything is orange"
 *     failure mode).
 *   · saturation stays under 1.0 almost everywhere. The wasteland is bleached.
 *   · `lift` is tiny. Milky blacks look like a mistake; crushed blacks lose the
 *     grime in the crevices. Aim for a black point just off zero.
 */

/** @typedef {ReturnType<typeof baseGrade>} Grade */

export function baseGrade() {
  return {
    exposure: 1.0,
    /** ASC-CDL: out = (in * gain + lift) ^ gamma */
    lift: [0.0, 0.0, 0.0],
    gamma: [1.0, 1.0, 1.0],
    gain: [1.0, 1.0, 1.0],
    /** Contrast about 18% grey, applied in log2 space. */
    contrast: 1.0,
    /** Per-channel three-band curve multipliers (shadow / mid / highlight). */
    curveShadow: [0.0, 0.0, 0.0],
    curveMid: [0.0, 0.0, 0.0],
    curveHigh: [0.0, 0.0, 0.0],
    saturation: 1.0,
    shadowTint: [0.0, 0.0, 0.0],
    shadowStrength: 0.0,
    highlightTint: [0.0, 0.0, 0.0],
    highlightStrength: 0.0,
    bleach: 0.0,
    /** VATS-style luminance edge outline. */
    edgeGlow: 0.0,
    edgeColor: [0.6, 1.0, 0.55],
  };
}

function grade(overrides) {
  return Object.assign(baseGrade(), overrides);
}

export const GRADES = {
  /** Neutral wasteland look. Used when nothing else asks for anything. */
  default: grade({
    exposure: 1.0,
    lift: [0.010, 0.013, 0.020],
    gamma: [1.0, 0.995, 0.985],
    gain: [1.02, 1.0, 0.965],
    contrast: 1.09,
    curveShadow: [-0.05, -0.04, -0.01],
    curveHigh: [0.03, 0.02, -0.01],
    saturation: 0.88,
    shadowTint: [-0.05, 0.01, 0.10],
    shadowStrength: 0.55,
    highlightTint: [0.09, 0.035, -0.05],
    highlightStrength: 0.45,
    bleach: 0.10,
  }),

  /** Cold blue hour tipping into the first warm rake across the ground. */
  dawn: grade({
    exposure: 0.94,
    lift: [0.004, 0.008, 0.016],
    gamma: [1.02, 1.0, 0.96],
    gain: [1.03, 0.99, 0.97],
    contrast: 1.05,
    curveShadow: [-0.10, -0.05, 0.05],
    curveHigh: [0.07, 0.04, -0.02],
    saturation: 0.80,
    shadowTint: [-0.10, 0.0, 0.20],
    shadowStrength: 0.80,
    highlightTint: [0.14, 0.06, -0.06],
    highlightStrength: 0.60,
    bleach: 0.06,
  }),

  /** Hard flat overhead sun. Bleached, low saturation, sharp black point. */
  noon: grade({
    exposure: 1.0,
    lift: [0.008, 0.010, 0.016],
    gamma: [1.0, 1.0, 1.0],
    gain: [1.02, 1.0, 0.955],
    contrast: 1.11,
    curveShadow: [-0.06, -0.06, -0.03],
    curveHigh: [0.02, 0.02, 0.0],
    saturation: 0.82,
    shadowTint: [-0.04, 0.0, 0.10],
    shadowStrength: 0.45,
    highlightTint: [0.06, 0.03, -0.04],
    highlightStrength: 0.35,
    bleach: 0.16,
  }),

  /** The money shot. Long orange rake, deep cool shadows, warm print. */
  dusk: grade({
    exposure: 1.02,
    lift: [0.012, 0.013, 0.022],
    gamma: [0.99, 1.0, 1.02],
    gain: [1.05, 1.0, 0.93],
    contrast: 1.12,
    curveShadow: [-0.08, -0.05, 0.06],
    curveMid: [0.03, 0.0, -0.03],
    curveHigh: [0.08, 0.03, -0.05],
    saturation: 0.94,
    shadowTint: [-0.10, -0.01, 0.24],
    shadowStrength: 0.85,
    highlightTint: [0.15, 0.06, -0.09],
    highlightStrength: 0.58,
    bleach: 0.05,
  }),

  /** Moonlight. Desaturated, blue, lifted just enough to read silhouettes. */
  night: grade({
    exposure: 1.25,
    lift: [0.006, 0.010, 0.020],
    gamma: [1.05, 1.02, 0.94],
    gain: [0.86, 0.94, 1.10],
    contrast: 1.05,
    curveShadow: [-0.02, 0.0, 0.08],
    curveHigh: [-0.03, 0.0, 0.05],
    saturation: 0.55,
    shadowTint: [-0.12, -0.02, 0.26],
    shadowStrength: 0.90,
    highlightTint: [0.0, 0.04, 0.12],
    highlightStrength: 0.40,
    bleach: 0.0,
  }),

  /** Rad storm. Sickly green-yellow, high contrast, chemical. */
  radstorm: grade({
    exposure: 0.92,
    lift: [0.008, 0.014, 0.006],
    gamma: [1.06, 0.94, 1.10],
    gain: [0.94, 1.06, 0.82],
    contrast: 1.20,
    curveShadow: [-0.06, 0.02, -0.06],
    curveMid: [-0.02, 0.06, -0.06],
    curveHigh: [0.02, 0.10, -0.08],
    saturation: 0.72,
    shadowTint: [-0.06, 0.14, -0.04],
    shadowStrength: 0.80,
    highlightTint: [0.10, 0.16, -0.14],
    highlightStrength: 0.75,
    bleach: 0.18,
  }),

  /** Interior. Warm tungsten practicals, deep shadows, dusty air. */
  interior: grade({
    exposure: 1.10,
    lift: [0.016, 0.014, 0.015],
    gamma: [0.98, 1.0, 1.04],
    gain: [1.06, 0.99, 0.88],
    contrast: 1.16,
    curveShadow: [-0.06, -0.06, -0.02],
    curveHigh: [0.10, 0.04, -0.04],
    saturation: 0.86,
    shadowTint: [-0.08, -0.02, 0.16],
    shadowStrength: 0.70,
    highlightTint: [0.16, 0.07, -0.10],
    highlightStrength: 0.65,
    bleach: 0.08,
  }),

  /**
   * V.A.T.S. Unmistakable and deliberately ugly-beautiful: the world drops to
   * a near-monochrome amber-green plate with hard contrast and a phosphor edge
   * outline, so the player knows instantly that time has stopped.
   */
  vats: grade({
    exposure: 0.86,
    lift: [0.010, 0.016, 0.004],
    gamma: [1.10, 0.92, 1.22],
    gain: [0.90, 1.10, 0.58],
    contrast: 1.42,
    curveShadow: [-0.10, 0.0, -0.14],
    curveMid: [-0.04, 0.10, -0.16],
    curveHigh: [0.04, 0.16, -0.18],
    saturation: 0.16,
    shadowTint: [-0.06, 0.10, -0.10],
    shadowStrength: 1.0,
    highlightTint: [0.24, 0.30, -0.24],
    highlightStrength: 1.0,
    bleach: 0.30,
    edgeGlow: 1.0,
    edgeColor: [0.62, 1.0, 0.48],
  }),

  /** Near death. Blood-washed, desaturated everywhere but the reds. */
  lowHealth: grade({
    exposure: 0.90,
    lift: [0.014, 0.004, 0.004],
    gamma: [0.94, 1.08, 1.10],
    gain: [1.10, 0.82, 0.80],
    contrast: 1.16,
    curveShadow: [0.06, -0.06, -0.06],
    curveHigh: [0.10, -0.04, -0.06],
    saturation: 0.52,
    shadowTint: [0.14, -0.04, -0.02],
    shadowStrength: 0.80,
    highlightTint: [0.20, -0.06, -0.08],
    highlightStrength: 0.70,
    bleach: 0.22,
  }),

  /** Death. Colour drains out and the frame sinks. */
  deathScreen: grade({
    exposure: 0.62,
    lift: [0.010, 0.008, 0.008],
    gamma: [1.14, 1.14, 1.14],
    gain: [0.80, 0.76, 0.74],
    contrast: 1.30,
    saturation: 0.06,
    shadowTint: [0.06, -0.02, -0.02],
    shadowStrength: 0.60,
    highlightTint: [0.10, 0.02, -0.04],
    highlightStrength: 0.40,
    bleach: 0.55,
  }),
};

export const GRADE_IDS = Object.keys(GRADES);

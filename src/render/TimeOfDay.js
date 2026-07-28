import * as THREE from 'three';

/**
 * Solar model and the light keyframes it drives.
 *
 * Deliberately not an ephemeris: a fixed 62° culmination, sunrise at 06:00 and
 * sunset at 18:00, east through south to west. What matters is that elevation
 * moves slowly through the horizon so dawn and dusk *last*, and that the key
 * light is never neutral white at any hour.
 */

const MAX_ELEVATION = THREE.MathUtils.degToRad(62);

/**
 * Keyframes indexed by the sun's elevation (sunDir.y, -1..1). Interpolated
 * linearly; the table is dense where the interesting things happen, which is
 * within ±0.15 of the horizon.
 */
const KEYS = [
  // e,      sun colour,             sunI, hemi sky,               hemi ground,          hemiI, skyExp
  [-0.60, [0.34, 0.44, 0.70], 0.38, [0.085, 0.110, 0.185], [0.040, 0.040, 0.048], 0.44, 2.10],
  [-0.22, [0.36, 0.46, 0.72], 0.42, [0.100, 0.130, 0.210], [0.046, 0.046, 0.055], 0.52, 2.20],
  [-0.07, [0.52, 0.44, 0.55], 0.55, [0.185, 0.195, 0.280], [0.082, 0.074, 0.076], 0.66, 2.45],
  [-0.02, [0.95, 0.48, 0.28], 1.05, [0.300, 0.265, 0.290], [0.130, 0.105, 0.092], 0.74, 2.60],
  [0.020, [1.00, 0.44, 0.17], 2.05, [0.400, 0.340, 0.330], [0.175, 0.135, 0.110], 0.86, 2.55],
  [0.060, [1.00, 0.55, 0.25], 2.65, [0.450, 0.400, 0.395], [0.200, 0.160, 0.128], 0.92, 2.48],
  [0.120, [1.00, 0.66, 0.36], 3.05, [0.480, 0.462, 0.480], [0.215, 0.180, 0.145], 0.96, 2.42],
  [0.240, [1.00, 0.80, 0.58], 3.35, [0.510, 0.545, 0.640], [0.230, 0.198, 0.160], 1.02, 2.38],
  [0.420, [1.00, 0.89, 0.73], 3.55, [0.535, 0.600, 0.740], [0.240, 0.208, 0.168], 1.08, 2.35],
  [0.700, [1.00, 0.95, 0.86], 3.70, [0.555, 0.640, 0.800], [0.248, 0.215, 0.174], 1.14, 2.33],
  [0.950, [1.00, 0.97, 0.91], 3.78, [0.565, 0.655, 0.820], [0.252, 0.218, 0.176], 1.18, 2.32],
];

/** Which grade preset a given hour wants, before anything overrides it. */
export function gradeForHour(hours) {
  const h = ((hours % 24) + 24) % 24;
  if (h < 4.6 || h >= 19.6) return 'night';
  if (h < 7.7) return 'dawn';
  if (h < 15.8) return 'noon';
  return 'dusk';
}

/** Writes the sun's world-space direction (scene → sun) into `out`. */
export function sunDirectionAt(hours, out) {
  const h = ((hours % 24) + 24) % 24;
  const dayAngle = ((h - 12) / 24) * Math.PI * 2;
  const elevation = Math.asin(Math.sin(MAX_ELEVATION) * Math.cos(dayAngle));
  // East (90°) at sunrise, south (180°) at noon, west (270°) at sunset.
  const azimuth = THREE.MathUtils.degToRad(90 + ((h - 6) / 12) * 180);
  const ce = Math.cos(elevation);
  return out.set(ce * Math.sin(azimuth), Math.sin(elevation), -ce * Math.cos(azimuth)).normalize();
}

const _a = [0, 0, 0];
const _b = [0, 0, 0];

/**
 * Samples the keyframe table at elevation `e`, writing into the supplied
 * THREE.Color / holder objects. No allocation.
 */
export function sampleTimeOfDay(e, out) {
  let i = 0;
  while (i < KEYS.length - 2 && e > KEYS[i + 1][0]) i++;
  const k0 = KEYS[i];
  const k1 = KEYS[i + 1];
  const span = k1[0] - k0[0];
  const t = THREE.MathUtils.clamp(span > 1e-6 ? (e - k0[0]) / span : 0, 0, 1);

  const mix = (a, b, dst) => {
    dst[0] = a[0] + (b[0] - a[0]) * t;
    dst[1] = a[1] + (b[1] - a[1]) * t;
    dst[2] = a[2] + (b[2] - a[2]) * t;
    return dst;
  };

  mix(k0[1], k1[1], _a);
  out.sunColor.setRGB(_a[0], _a[1], _a[2]);
  out.sunIntensity = k0[2] + (k1[2] - k0[2]) * t;

  mix(k0[3], k1[3], _a);
  out.hemiSky.setRGB(_a[0], _a[1], _a[2]);
  mix(k0[4], k1[4], _b);
  out.hemiGround.setRGB(_b[0], _b[1], _b[2]);
  out.hemiIntensity = k0[5] + (k1[5] - k0[5]) * t;
  out.skyExposure = k0[6] + (k1[6] - k0[6]) * t;
  return out;
}

export function makeTimeOfDayState() {
  return {
    sunColor: new THREE.Color(1, 0.9, 0.75),
    sunIntensity: 3.2,
    hemiSky: new THREE.Color(0.5, 0.58, 0.7),
    hemiGround: new THREE.Color(0.22, 0.19, 0.15),
    hemiIntensity: 1.0,
    skyExposure: 2.35,
  };
}

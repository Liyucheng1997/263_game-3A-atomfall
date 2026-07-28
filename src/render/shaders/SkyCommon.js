import * as THREE from 'three';

/**
 * The atmosphere model, shared verbatim between the sky dome (`Sky.js`) and the
 * aerial-perspective term in `AtmospherePass`. Because both evaluate the *same*
 * function, distant geometry lifts toward exactly the colour of the sky behind
 * it instead of toward a flat fog constant — which is the whole reason a
 * wasteland vista reads as deep rather than as a wall.
 *
 * Single-scattering Rayleigh + Mie with a Kasten–Young air-mass term. Not a
 * reference implementation of anything; tuned so the horizon goes pale, dusty
 * and desaturated, and so that turbidity is a usable weather knob.
 */

/**
 * One shared uniform block. Every consumer gets the *same* `{ value }` objects,
 * so there is exactly one place that owns sky state.
 */
export function makeSkyUniforms() {
  return {
    uSunDirection: { value: new THREE.Vector3(0.0, 0.34, -0.94) },
    uSunTint: { value: new THREE.Color(1.0, 0.94, 0.86) },
    uSunIntensity: { value: 21.0 },
    uSkyExposure: { value: 2.35 },
    uRayleigh: { value: 1.0 },
    uMie: { value: 1.0 },
    uMieG: { value: 0.80 },
    uTurbidity: { value: 2.4 },
    // Pale blue-grey per CONTRACTS §5. Overwritten by weather every frame.
    uHazeColor: { value: new THREE.Color(0.62, 0.68, 0.78) },
    uHazeStrength: { value: 0.52 },
    uHazeFalloff: { value: 3.4 },
    uHorizonRolloff: { value: 0.62 },
    uSkyRolloff: { value: 0.22 },
    uGroundColor: { value: new THREE.Color(0.115, 0.098, 0.078) },
    uNightColor: { value: new THREE.Color(0.0105, 0.0155, 0.0330) },
    uSkyTint: { value: new THREE.Color(1, 1, 1) },
    uSkyDesat: { value: 0.0 },
  };
}

export const GLSL_SKY_UNIFORMS = /* glsl */ `
uniform vec3  uSunDirection;
uniform vec3  uSunTint;
uniform float uSunIntensity;
uniform float uSkyExposure;
uniform float uRayleigh;
uniform float uMie;
uniform float uMieG;
uniform float uTurbidity;
uniform vec3  uHazeColor;
uniform float uHazeStrength;
uniform float uHazeFalloff;
uniform float uHorizonRolloff;
uniform float uSkyRolloff;
uniform vec3  uGroundColor;
uniform vec3  uNightColor;
uniform vec3  uSkyTint;
uniform float uSkyDesat;
`;

export const GLSL_SKY = /* glsl */ `
#ifndef PI
#define PI 3.141592653589793
#endif

// Sea-level scattering coefficients (1/m) and scale heights (m).
const vec3  BETA_R = vec3(5.80e-6, 13.55e-6, 33.10e-6);
const vec3  BETA_M = vec3(21.0e-6);
const float H_R = 8000.0;
const float H_M = 1250.0;

/** Kasten–Young relative air mass. 1 at zenith, ~38 at the horizon. */
float airMass(float cosZen) {
  float c = clamp(cosZen, 0.0, 1.0);
  float zdeg = degrees(acos(c));
  return 1.0 / (c + 0.50572 * pow(max(1e-3, 96.07995 - zdeg), -1.6364));
}

float rayleighPhase(float mu) {
  return (3.0 / (16.0 * PI)) * (1.0 + mu * mu);
}

/**
 * Transmittance of the whole air column along a ray at the given cos(zenith).
 * Feed it the sun's elevation and you get the sun's own reddening for free —
 * which is what makes a low sun orange without anyone hand-authoring a colour.
 */
vec3 skyTransmittance(float cosZen) {
  vec3 bR = BETA_R * uRayleigh;
  vec3 bM = BETA_M * uMie * uTurbidity;
  return exp(-(bR * H_R + bM * H_M) * airMass(cosZen));
}

float miePhase(float mu, float g) {
  float g2 = g * g;
  float d = max(1e-4, 1.0 + g2 - 2.0 * g * mu);
  return (1.0 / (4.0 * PI)) * ((1.0 - g2) / (d * sqrt(d)));
}

/** Day/night blend from the sun's elevation. Shared so nothing can desync. */
float skyDayFactor() {
  return smoothstep(-0.16, 0.06, uSunDirection.y);
}

/**
 * Radiance arriving from direction dir (must be normalised), excluding the
 * sun disc, clouds and stars — those live in Sky.js on top of this.
 */
vec3 skyRadiance(vec3 dir) {
  vec3 sd = uSunDirection;
  float mu = clamp(dot(dir, sd), -1.0, 1.0);

  vec3 bR = BETA_R * uRayleigh;
  vec3 bM = BETA_M * uMie * uTurbidity;

  float amView = airMass(dir.y);
  float amSun  = airMass(sd.y);

  vec3 extR = bR * H_R;
  vec3 extM = bM * H_M;
  vec3 extTotal = max(extR + extM, vec3(1e-9));

  vec3 Fex  = exp(-extTotal * amView);       // view-ray transmittance
  vec3 sunT = exp(-extTotal * amSun);        // sunlight reaching the air column

  vec3 scatter = (extR * rayleighPhase(mu) + extM * miePhase(mu, uMieG)) / extTotal;
  vec3 sky = uSunIntensity * uSunTint * sunT * scatter * (1.0 - Fex);

  // The Mie forward peak is physically ~30x the Rayleigh phase, which after
  // tone mapping turns the entire solar half of the sky into one white ball.
  // A global reciprocal rolloff keeps the aureole *shaped* while pulling its
  // magnitude back into a range ACES can hold. Zenith values are untouched.
  sky /= (1.0 + sky * uSkyRolloff);

  // Horizon haze: keep the luminance ramp, push hue toward dust and desaturate.
  // This is what sells distance — a clean blue horizon looks like a render.
  float hz = pow(clamp(1.0 - max(dir.y, 0.0), 0.0, 1.0), uHazeFalloff);
  float l  = dot(sky, vec3(0.2126, 0.7152, 0.0722));
  sky = mix(sky, uHazeColor * l * 0.82, clamp(hz * uHazeStrength, 0.0, 0.94));

  // Horizon compression. Single-scattering wants the horizon several times
  // brighter than the zenith, which after tone mapping is a blown white bar
  // across the frame — the exact thing that makes a render look like a render.
  // Rolling it off here also fixes the aerial-perspective term, since distant
  // geometry lifts toward this same value.
  sky /= (1.0 + sky * hz * uHorizonRolloff);

  // Below the horizon the dome is dust-bounced ground light, not sky.
  float gd = smoothstep(0.005, -0.10, dir.y);
  sky = mix(sky, uGroundColor * (0.30 + l * 0.55), gd);

  // Night. The sun term collapses to nothing below the horizon, so cross-fade
  // to a moonlit blue rather than to black — a black sky reads as a bug.
  float day = skyDayFactor();
  float horizonLift = pow(clamp(1.0 - abs(dir.y), 0.0, 1.0), 3.0);
  vec3 night = uNightColor * (1.0 + horizonLift * 1.6);
  sky = mix(night, sky, day);

  sky *= uSkyExposure * uSkyTint;

  float sl = dot(sky, vec3(0.2126, 0.7152, 0.0722));
  sky = mix(sky, vec3(sl), uSkyDesat);

  return max(sky, vec3(0.0));
}
`;

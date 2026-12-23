import * as THREE from 'three';

/**
 * Ashen grass and dead tufts, instanced, with a cheap vertex-shader sway.
 *
 * The sway is worth its cost: a wasteland where absolutely nothing moves reads
 * as a still image, and a still image reads as unfinished. Two sine bands at
 * different frequencies, phase-offset per instance from its world position,
 * are enough to make the ground feel like it is in weather.
 *
 * Blades are thin tapered boxes rather than alpha-tested quads — no cutout
 * texture, no alpha sorting, no overdraw penalty on integrated graphics, and
 * they hold up at ankle height where the player actually looks at them.
 */

export const WIND_TUNING = {
  strength: 0.16,      // metres of tip displacement
  speed: 1.35,
  gustScale: 0.021,    // spatial frequency of the gust field
};

/** MeshStandardMaterial + a wind bend driven off instance world position. */
export function createWindMaterial(base = {}) {
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, ...base,
  });
  mat.name = 'world:vegetation';
  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: WIND_TUNING.strength },
    uWindSpeed: { value: WIND_TUNING.speed },
    uGust: { value: WIND_TUNING.gustScale },
    uBladeHeight: { value: 0.55 },
  };
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', /* glsl */`
        #include <common>
        uniform float uTime;
        uniform float uWind;
        uniform float uWindSpeed;
        uniform float uGust;
        uniform float uBladeHeight;
      `)
      .replace('#include <begin_vertex>', /* glsl */`
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 instOrigin = instanceMatrix[ 3 ].xyz;
        #else
          vec3 instOrigin = vec3( 0.0 );
        #endif
        float phase = instOrigin.x * 0.37 + instOrigin.z * 0.29;
        // Travelling gust front, so the wind crosses the field instead of
        // every tuft waving in unison.
        float gust = sin( ( instOrigin.x + instOrigin.z ) * uGust - uTime * 0.55 ) * 0.5 + 0.75;
        float bend = pow( clamp( transformed.y / uBladeHeight, 0.0, 1.0 ), 1.7 );
        float sway = sin( uTime * uWindSpeed + phase ) * 0.6
                   + sin( uTime * uWindSpeed * 2.7 + phase * 1.9 ) * 0.25;
        transformed.x += sway * bend * uWind * gust;
        transformed.z += sway * bend * uWind * gust * 0.45;
      `);
  };
  mat.customProgramCacheKey = () => 'atomfall-wind-v1';
  return mat;
}

import * as THREE from 'three';
import { MeshBuilder, box, place } from './GeoKit.js';
import { smoothstep, clamp } from '../../core/Noise.js';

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

const GRASS_TINTS = [0x7f7a4e, 0x6e6a44, 0x8d8558, 0x5f5c3c, 0x958c60];

/**
 * A single blade: a four-triangle sliver (two faces, no caps) that tapers to a
 * point. Twelve triangles per tuft rather than a hundred is the difference
 * between grass being affordable at eight thousand instances and not.
 */
function blade(h, w, lean, a) {
  const tipX = Math.sin(lean) * h * 0.55;
  const c = Math.cos(a), s = Math.sin(a);
  const P = (lx, ly, lz) => [c * lx - s * lz, ly, s * lx + c * lz];
  const b0 = P(-w, 0, 0), b1 = P(w, 0, 0);
  const m0 = P(-w * 0.6 + tipX * 0.45, h * 0.55, 0), m1 = P(w * 0.6 + tipX * 0.45, h * 0.55, 0);
  const t = P(tipX, h, 0);
  const verts = [
    ...b0, ...b1, ...m1, ...b0, ...m1, ...m0,   // lower quad
    ...m0, ...m1, ...t,                          // tip
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
  g.computeVertexNormals();
  return g;
}

/** A tuft of dry blades. `spread` controls how open the clump is. */
function tuft(rnd, blades = 5, height = 0.5, spread = 0.6, mat = 'grass') {
  const B = new MeshBuilder('tuft', rnd);
  for (let i = 0; i < blades; i++) {
    const a = rnd() * 6.28;
    const lean = spread * (0.3 + rnd() * 0.9);
    const h = height * (0.55 + rnd() * 0.8);
    const g = blade(h, 0.013 + rnd() * 0.008, lean, a);
    g.translate(Math.cos(a) * 0.025, 0, Math.sin(a) * 0.025);
    B.add(mat, g, GRASS_TINTS[(rnd() * GRASS_TINTS.length) | 0],
      { rnd, grime: 0.28, span: h, jitter: 0.24, bleach: 0.34 });
  }
  return B.mergeToGeometries();
}

export function defineVegetationPrototypes(instancer, rnd) {
  instancer.define('grass_tall', tuft(rnd, 6, 0.62, 0.55));
  instancer.define('grass_low', tuft(rnd, 5, 0.34, 0.75));
  instancer.define('grass_dead', tuft(rnd, 4, 0.46, 1.05));
}

/**
 * Grass follows the dead-grass splat logic: low slope, off the hot zone, and
 * markedly denser along the old water line where the last of the moisture was.
 */
export function scatterVegetation({
  instancer, hf, rnd, half = 780, budget = 1, blocked, corridor = null,
}) {
  const count = Math.round(22000 * budget);
  for (let i = 0; i < count; i++) {
    // Two thirds along the old water line where the last moisture was, one
    // third scattered over the flats. Uniform sampling alone leaves the
    // riverbanks as bare as the playa, which is exactly backwards.
    const pt = (corridor && i < count * 0.62)
      ? corridor()
      : { x: (rnd() * 2 - 1) * half, z: (rnd() * 2 - 1) * half };
    const x = pt.x, z = pt.z;
    if (Math.abs(x) > half || Math.abs(z) > half) continue;
    const s = hf.slopeAt(x, z);
    const rad = hf.radiationAt(x, z);
    const river = hf.riverAt(x, z);
    const flow = hf.flowAt(x, z);
    const road = hf.roadAt(x, z);
    const p = (0.30 + river * 0.85 + flow * 0.4)
      * (1 - smoothstep(0.20, 0.48, s))
      * clamp(1 - rad * 2.8, 0, 1)
      * (1 - road * 0.85);
    if (rnd() > p) continue;
    if (blocked && blocked(x, z)) continue;
    const y = hf.heightAt(x, z);
    const roll = rnd();
    const kind = roll < 0.45 ? 'grass_tall' : roll < 0.8 ? 'grass_low' : 'grass_dead';
    instancer.place(kind, x, y - 0.04, z, rnd() * 6.28, 0.7 + rnd() * 0.85, {
      pitch: (rnd() - 0.5) * 0.12,
      roll: (rnd() - 0.5) * 0.12,
      color: GRASS_TINTS[(rnd() * GRASS_TINTS.length) | 0],
    });
  }
}

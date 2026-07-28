/**
 * Shared GLSL fragments for the ATOMFALL post chain.
 *
 * These are plain strings rather than `#include` chunks so that no global
 * THREE.ShaderChunk state is mutated — another agent's shader can never be
 * broken by something this module registers.
 */

/** Standard fullscreen-quad vertex shader. */
export const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

/** Hashes, value noise and interleaved-gradient noise. */
export const GLSL_HASH = /* glsl */ `
float hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}
/** Interleaved gradient noise — the cheapest good per-pixel rotation source. */
float ign(vec2 p) {
  return fract(52.9829189 * fract(0.06711056 * p.x + 0.00583715 * p.y));
}
float vnoise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
`;

/** Colour helpers. Everything here works in linear light. */
export const GLSL_COLOR = /* glsl */ `
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
float luma(vec3 c) { return dot(c, LUMA); }
/** Luminance-preserving saturation: the grey axis never shifts. */
vec3 saturateColor(vec3 c, float s) {
  float l = luma(c);
  return max(vec3(0.0), vec3(l) + (c - vec3(l)) * s);
}
/** Reinhard-style 0..1 normaliser used only for weighting, never for output. */
vec3 tonemapWeight(vec3 c) { return c / (c + vec3(1.0)); }
`;

/**
 * Depth reconstruction. Requires `uProjectionInverse`, `uCameraMatrixWorld`,
 * `uCameraPosition`, `uCameraNear`, `uCameraFar` uniforms.
 */
export const GLSL_DEPTH = /* glsl */ `
uniform mat4  uProjectionInverse;
uniform mat4  uCameraMatrixWorld;
uniform vec3  uCameraPosition;
uniform float uCameraNear;
uniform float uCameraFar;

/** Non-linear depth [0,1] -> view-space Z (negative, in front of camera). */
float viewZFromDepth(float depth) {
  float z = depth * 2.0 - 1.0;
  return (2.0 * uCameraNear * uCameraFar) /
         (uCameraFar + uCameraNear - z * (uCameraFar - uCameraNear)) * -1.0;
}
vec3 viewPosFromDepth(vec2 uv, float depth) {
  vec4 clip = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 v = uProjectionInverse * clip;
  return v.xyz / v.w;
}
vec3 worldPosFromView(vec3 viewPos) {
  return (uCameraMatrixWorld * vec4(viewPos, 1.0)).xyz;
}
`;

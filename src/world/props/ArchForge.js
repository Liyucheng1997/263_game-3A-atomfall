import * as THREE from 'three';
import { forgeSurfaces } from '../terrain/GroundForge.js';
import { GLSL_GROUND_COMMON } from '../terrain/TerrainMaterial.js';

/**
 * Architectural surfaces, forged on the GPU the same way as the ground.
 *
 * Albedos are deliberately pale and near-neutral: prop geometry carries its own
 * hue in vertex colour, so one brick serves a dozen faded shopfronts. The
 * weathering — paint lifting off steel, plaster off lath, rust weeping from a
 * seam — lives in the height function, so it catches light and occludes.
 */
const S = {
  concrete: /* glsl */`
  Surf concrete(vec2 uv) {
    float big = fbm(uv, 2.0, 3.0, 6, 0.55), f = fbm(uv, 36.0, 9.0, 5, 0.62);
    float row = uv.y * 6.0, board = floor(row), e = abs(fract(row) - 0.5) * 2.0;
    float seam = smoothstep(0.985, 0.95, e);
    float bt = h12(vec2(mod(board, 6.0), 3.0));
    float col = smoothstep(0.992, 0.975, abs(fract(uv.x * 2.0 + step(0.5, fract(board * 0.5)) * 0.5) - 0.5) * 2.0);
    vec4 v = vor(uv + vec2(big, f) * 0.05, 3.0, 5.0, 1.0);
    float on = smoothstep(0.05, 0.22, fbm(uv, 3.0, 77.0, 3, 0.5));
    float cr = mix(1.0, smoothstep(0.0015, 0.008, v.y), on);
    vec2 pit = stones(uv, 60.0, 21.0, 0.28, 2.0);
    float sp = smoothstep(0.26, 0.34, fbm(uv, 4.0, 40.0, 6, 0.6));          // spalled patches
    vec2 ag = stones(uv, 48.0, 31.0, 0.95, 2.0);
    vec2 bp = abs(fract(vec2(uv.x * 4.0 + 0.5, uv.y * 3.0 + 0.25)) - 0.5) / vec2(4.0, 3.0);
    float hole = smoothstep(0.0075, 0.0095, length(bp));
    float h = 0.62 + big * 0.07 + f * 0.05 + (bt - 0.5) * 0.03;
    h *= mix(0.90, 1.0, seam) * mix(0.95, 1.0, col) * mix(0.55, 1.0, cr) * mix(0.55, 1.0, hole);
    h -= pit.x * 0.07; h = mix(h, 0.40 + ag.x * 0.17 + f * 0.04, sp);
    vec3 c = mix(vec3(0.60, 0.585, 0.555), vec3(0.80, 0.785, 0.75), clamp(0.5 + big * 0.9 + f * 0.8 + (bt - 0.5) * 0.4, 0.0, 1.0));
    float drip = smoothstep(0.05, 0.42, gn(vec2(uv.x * 22.0, uv.y * 1.0), 22.0, 8.0) + fbm(uv, 5.0, 60.0, 4, 0.5) * 0.6);
    c *= mix(vec3(1.0), vec3(0.62, 0.575, 0.50), drip * 0.62);
    c = mix(c, vec3(0.58, 0.42, 0.29), smoothstep(0.25, 0.5, fbm(uv, 3.0, 90.0, 5, 0.6)) * 0.35);
    c = mix(c, mix(vec3(0.46, 0.43, 0.39), vec3(0.72, 0.68, 0.61), ag.y), sp * 0.9);
    c *= mix(0.45, 1.0, cr) * mix(0.72, 1.0, seam) * mix(0.35, 1.0, hole) * (1.0 - pit.x * 0.3);
    return Surf(h, c, 0.90 + f * 0.05);
  }`,
  brick: /* glsl */`
  Surf brick(vec2 uv) {
    vec2 q = uv + vec2(fbm(uv, 12.0, 1.0, 3, 0.5), fbm(uv, 12.0, 8.0, 3, 0.5)) * 0.0035;
    float R = 28.0, C = 9.0;
    float r = floor(q.y * R); float x = q.x * C + mod(r, 2.0) * 0.5; float c0 = floor(x);
    vec2 id = vec2(mod(c0, C), mod(r, R));
    vec2 f = vec2(fract(x), fract(q.y * R));
    vec2 d = min(f, 1.0 - f) * vec2(1.0 / C, 1.0 / R) * 100.0;     // in cm-ish
    float n = fbm(uv, 60.0, 4.0, 4, 0.6), n2 = fbm(uv, 9.0, 14.0, 5, 0.55);
    float e = min(d.x, d.y) + n * 0.30 + min(n2, 0.0) * 0.9;
    float b = smoothstep(0.24, 0.52, e);
    float t = h12(id + 2.0), t2 = h12(id + 9.0), t3 = h12(id + 31.0);
    float gone = step(0.965, t3);
    float spl = smoothstep(0.1, 0.3, n2 + (t2 - 0.72));
    float h = 0.34 + n * 0.05 + b * (0.34 + (t - 0.5) * 0.08) * (1.0 - gone) - spl * b * 0.16 + n * 0.06 * b;
    vec3 mor = mix(vec3(0.60, 0.57, 0.52), vec3(0.76, 0.73, 0.67), n + 0.5);
    vec3 br = mix(vec3(0.70, 0.52, 0.44), vec3(0.96, 0.80, 0.70), t);
    br = mix(br, vec3(0.50, 0.38, 0.34), step(0.80, t2) * 0.8); br = mix(br, vec3(0.98, 0.90, 0.78), step(0.90, t) * 0.5);
    br *= 0.86 + n * 0.55; br = mix(br, vec3(0.90, 0.66, 0.52), spl * 0.6);
    vec3 c = mix(mor * 0.80, br, b * (1.0 - gone));
    float soot = smoothstep(0.0, 0.5, fbm(uv * vec2(1.0, 1.0), 3.0, 50.0, 6, 0.58) + 0.12);
    c *= mix(vec3(1.0), vec3(0.50, 0.46, 0.43), soot * 0.55);
    float eff = smoothstep(0.22, 0.45, fbm(uv, 4.0, 70.0, 5, 0.6)); c = mix(c, vec3(0.88, 0.85, 0.80), eff * 0.30);
    return Surf(h, c, 0.93);
  }`,
  metal: /* glsl */`
  Surf metal(vec2 uv) {
    float big = fbm(uv, 3.0, 1.0, 7, 0.60), f = fbm(uv, 40.0, 5.0, 5, 0.65), p = fbm(uv, 9.0, 23.0, 6, 0.62);
    float m = big * 0.9 + p * 0.55;
    float bare = smoothstep(0.02, 0.055, m);           // paint gone
    float halo = smoothstep(-0.13, 0.03, m);
    float bl = smoothstep(0.05, 0.4, stones(uv, 26.0, 7.0, 0.35, 1.5).x) * (1.0 - bare);
    float pit = stones(uv, 70.0, 17.0, 0.7, 1.8).x;
    float run = smoothstep(0.12, 0.5, gn(vec2(uv.x * 30.0, uv.y * 2.0), 30.0, 4.0) + big * 0.6);
    float dent = fbm(uv, 2.0, 88.0, 3, 0.5);
    float h = 0.60 + dent * 0.12 + bl * 0.05 + f * 0.012;
    h = mix(h, 0.50 + dent * 0.12 + f * 0.12 - pit * 0.10, bare);
    vec3 paint = vec3(0.86, 0.85, 0.82) * (0.92 + f * 0.25 + big * 0.12);
    paint = mix(paint, vec3(0.80, 0.55, 0.36), halo * 0.55); paint = mix(paint, vec3(0.62, 0.40, 0.25), run * 0.42);
    vec3 rust = mix(vec3(0.30, 0.165, 0.10), vec3(0.66, 0.36, 0.18), clamp(0.5 + f * 1.3 + p * 0.5, 0.0, 1.0));
    rust = mix(rust, vec3(0.72, 0.47, 0.27), smoothstep(0.2, 0.6, f + p * 0.5) * 0.6);
    return Surf(h, mix(paint, rust, bare), mix(0.52 + halo * 0.22 + f * 0.1, 0.92, bare));
  }`,
  wood: /* glsl */`
  Surf wood(vec2 uv) {
    float P = 10.0, x = uv.x * P, id = floor(x), fx = fract(x);
    float t = h12(vec2(mod(id, P), 4.0)), t2 = h12(vec2(mod(id, P), 17.0));
    float yy = uv.y + t * 3.0;
    float w = fbm(vec2(uv.x + t * 0.37, yy), 5.0, 3.0, 4, 0.5);
    float g = gn(vec2((uv.x + w * 0.012) * 160.0, yy * 4.0), 160.0, 7.0) * 0.6 + gn(vec2((uv.x + w * 0.02) * 60.0, yy * 3.0), 60.0, 31.0) * 0.6;
    vec4 k = vor(vec2(uv.x, yy), 7.0, 19.0, 0.9); float kn = smoothstep(0.17, 0.05, k.x) * step(0.72, k.z);
    float chk = smoothstep(0.42, 0.62, gn(vec2(uv.x * 90.0, yy * 3.0), 90.0, 55.0));
    float gap = smoothstep(0.0, 0.055, min(fx, 1.0 - fx));
    float but = smoothstep(0.0, 0.004, abs(fract(yy * 1.0) - 0.5));
    float nail = smoothstep(0.0040, 0.0055, length(vec2((abs(fx - 0.5) - 0.32) / P, fract(yy * 2.0 + 0.04) * 0.5 - 0.02)));
    float cup = 1.0 - pow(abs(fx - 0.5) * 2.0, 2.0);
    float h = (0.58 + g * 0.085 + cup * 0.05 + (t - 0.5) * 0.10 - chk * 0.14 - kn * 0.05) * mix(0.35, 1.0, gap) * mix(0.6, 1.0, but) * mix(0.7, 1.0, nail);
    vec3 c = mix(vec3(0.56, 0.52, 0.46), vec3(0.88, 0.83, 0.75), clamp(0.45 + g * 0.8 + (t2 - 0.5) * 0.6, 0.0, 1.0));
    c = mix(c, vec3(0.70, 0.55, 0.40), smoothstep(0.55, 1.0, t) * 0.5);
    c = mix(c, vec3(0.34, 0.25, 0.18), kn * 0.8); c *= mix(0.42, 1.0, 1.0 - chk) * mix(0.26, 1.0, gap) * mix(0.4, 1.0, but) * mix(0.35, 1.0, nail);
    c *= 0.88 + fbm(uv, 4.0, 66.0, 5, 0.55) * 0.5;
    return Surf(h, c, 0.92);
  }`,
  plaster: /* glsl */`
  Surf plaster(vec2 uv) {
    float big = fbm(uv, 2.0, 2.0, 7, 0.58), f = fbm(uv, 30.0, 6.0, 5, 0.6);
    float m = big + fbm(uv, 11.0, 30.0, 4, 0.5) * 0.25;
    float off = smoothstep(0.16, 0.19, m), edge = smoothstep(0.10, 0.17, m) * (1.0 - off);
    float la = fract(uv.y * 34.0), lath = smoothstep(0.02, 0.16, min(la, 1.0 - la));
    vec4 v = vor(uv + vec2(f, big) * 0.03, 4.0, 9.0, 1.0); float cr = smoothstep(0.001, 0.007, v.y + max(-big, 0.0) * 0.03);
    float h = 0.68 + big * 0.05 + f * 0.035 + edge * 0.05; h *= mix(0.70, 1.0, cr);
    h = mix(h, 0.30 + lath * 0.16 + gn(vec2(uv.x * 9.0, uv.y * 170.0), 170.0, 3.0) * 0.03, off);
    vec3 c = mix(vec3(0.74, 0.71, 0.64), vec3(0.93, 0.91, 0.85), clamp(0.55 + f * 0.7 + big * 0.5, 0.0, 1.0));
    float stain = smoothstep(0.0, 0.4, fbm(uv, 3.0, 44.0, 6, 0.55)); float ring = smoothstep(0.0, 0.04, stain) * smoothstep(0.16, 0.04, stain);
    c = mix(c, vec3(0.66, 0.56, 0.40), stain * 0.45 + ring * 0.25); c *= mix(0.55, 1.0, cr);
    vec3 lw = mix(vec3(0.38, 0.30, 0.22), vec3(0.62, 0.50, 0.37), h12(vec2(floor(uv.y * 34.0), 2.0))) * mix(0.30, 1.0, lath);
    return Surf(h, mix(c, lw, off), 0.94);
  }`,
  fabric: /* glsl */`
  Surf fabric(vec2 uv) {
    vec2 w = sin(uv * TAU * 90.0); float wv = w.x * w.y * 0.5 + 0.5;
    float fold = fbm(uv, 3.0, 5.0, 5, 0.5), g = fbm(uv, 7.0, 25.0, 6, 0.6);
    vec3 c = mix(vec3(0.62, 0.59, 0.53), vec3(0.93, 0.91, 0.86), clamp(0.6 + g * 0.9, 0.0, 1.0)) * (0.86 + wv * 0.16);
    c = mix(c, vec3(0.42, 0.33, 0.24), smoothstep(0.15, 0.5, fbm(uv, 4.0, 60.0, 5, 0.6)) * 0.6);
    return Surf(0.5 + fold * 0.55 + wv * 0.03, c, 0.97);
  }`,
  hide: /* glsl */`
  Surf hide(vec2 uv) {
    vec2 w = vec2(fbm(uv, 5.0, 2.0, 4, 0.5), fbm(uv, 5.0, 12.0, 4, 0.5));
    vec4 a = vor(uv + w * 0.04, 34.0, 3.0, 1.0), b = vor(uv + w * 0.05, 11.0, 9.0, 1.0);
    float cr = smoothstep(0.0, 0.16, a.y), cr2 = smoothstep(0.0, 0.07, b.y), big = fbm(uv, 3.0, 40.0, 6, 0.55), pore = stones(uv, 90.0, 21.0, 0.35, 1.6).x;
    float h = 0.55 + (cr - 1.0) * 0.10 + (cr2 - 1.0) * 0.08 + big * 0.12 - pore * 0.05;
    vec3 c = vec3(0.86) * (0.90 + big * 0.35) * mix(0.80, 1.0, cr) * mix(0.82, 1.0, cr2);
    c = mix(c, vec3(0.62, 0.55, 0.50), smoothstep(0.12, 0.45, fbm(uv, 6.0, 70.0, 5, 0.6)) * 0.45);
    return Surf(h, c, 0.80 + big * 0.2);
  }`,
  bark: /* glsl */`
  Surf bark(vec2 uv) {
    vec2 q = vec2(uv.x + fbm(uv, 4.0, 3.0, 4, 0.5) * 0.05, uv.y);
    vec4 v = vor(vec2(q.x, q.y * 0.25), 12.0, 7.0, 0.9);
    float rg = ridged(vec2(q.x, q.y * 0.25 + 0.1), 8.0, 11.0, 5);
    float pl = smoothstep(0.0, 0.10, v.y);
    float g = gn(vec2(uv.x * 110.0, uv.y * 14.0), 110.0, 4.0);
    float h = pl * (0.45 + v.z * 0.14) + rg * 0.20 + g * 0.05;
    float bare = smoothstep(0.10, 0.22, fbm(uv, 2.0, 81.0, 5, 0.55)); h = mix(h, 0.36 + g * 0.05, bare);
    vec3 c = mix(vec3(0.33, 0.27, 0.22), vec3(0.74, 0.66, 0.56), clamp(h * 1.1 + g * 0.25, 0.0, 1.0));
    c = mix(c, vec3(0.86, 0.81, 0.73) * (0.85 + g * 0.35), bare);
    return Surf(h, c, 0.93);
  }`,
};
const ORDER = ['concrete', 'brick', 'metal', 'wood', 'plaster', 'fabric', 'bark', 'hide'];
/** Tiles per metre. */
const TILE = { concrete: 0.30, brick: 0.46, metal: 0.55, wood: 0.62, plaster: 0.34, fabric: 0.8, bark: 0.8, hide: 1.0 };
const METAL = { metal: 0.35 };

export const forgeArch = (renderer, opts) => forgeSurfaces(renderer, S, ORDER, {
  ...opts, label: 'world:arch',
  relief: { concrete: 26, brick: 20, metal: 14, wood: 17, plaster: 17, fabric: 24, bark: 26, hide: 16 },
});

/** UV-mapped architectural material reading one layer of the arrays. */
export function archMaterial(arch, id, { params = {}, tile = TILE[id] } = {}) {
  const layer = ORDER.indexOf(id);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: METAL[id] ?? 0, ...params });
  m.name = `world:arch:${id}`;
  m.defines = { ...(m.defines ?? {}), USE_UV: '' };
  const u = { uAA: { value: arch.albedo }, uAS: { value: arch.surface }, uATile: { value: tile }, uALayer: { value: layer } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray uAA, uAS; uniform float uATile, uALayer;
        vec3 aLin( vec3 c ) { return c * ( c * ( c * 0.305306011 + 0.682171111 ) + 0.012522878 ); }`)
      .replace('#include <map_fragment>', `
        vec2 aUv = vUv * uATile;
        vec4 aA = texture( uAA, vec3( aUv, uALayer ) ), aS = texture( uAS, vec3( aUv, uALayer ) );
        // A slow second read breaks the repeat on long walls.
        float aBig = texture( uAA, vec3( aUv * 0.137 + 0.31, uALayer ) ).a;
        diffuseColor.rgb *= aLin( aA.rgb ) * ( 0.72 + 0.50 * aBig );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * clamp( aS.b, 0.05, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * smoothstep( 0.9, 0.5, aS.b );')
      .replace('#include <normal_fragment_maps>', `{
        vec2 n2 = aS.rg * 2.0 - 1.0;
        vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
        vec2 st0 = dFdx( vUv ), st1 = dFdy( vUv );
        vec3 q1p = cross( q1, normal ), q0p = cross( normal, q0 );
        vec3 T = q1p * st0.x + q0p * st1.x, B = q1p * st0.y + q0p * st1.y;
        float det = max( dot( T, T ), dot( B, B ) ), sc = det == 0.0 ? 0.0 : inversesqrt( det );
        normal = normalize( normal + ( T * n2.x + B * n2.y ) * sc * float( gl_FrontFacing ? 1 : - 1 ) );
      }`)
      .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse *= aS.a; reflectedLight.indirectSpecular *= aS.a;
        reflectedLight.directDiffuse *= mix( 1.0, aS.a, 0.3 );`);
  };
  m.customProgramCacheKey = () => 'atomfall-arch-v1';
  return m;
}

/** Triplanar cliff rock for boulders — same stone and strata as the mountains. */
export function rockMaterial(ground, macro) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.name = 'world:rock';
  const u = { uGA: { value: ground.albedo }, uGS: { value: ground.surface }, uMacro: { value: macro } };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n varying vec3 vRP; varying vec3 vRN; varying vec3 vRW;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          mat4 rM = modelMatrix * instanceMatrix;
        #else
          mat4 rM = modelMatrix;
        #endif
        vRW = ( rM * vec4( transformed, 1.0 ) ).xyz;
        // Texture space follows the stone, not the world, so tilted boulders
        // keep their grain; the scale stays metric.
        float rS = length( rM[ 1 ].xyz );
        vRP = transformed * rS + rM[ 3 ].xyz * 0.37;
        vRN = objectNormal;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n varying vec3 vRP; varying vec3 vRN; varying vec3 vRW; ${GLSL_GROUND_COMMON}`)
      .replace('#include <map_fragment>', `
        vec3 rN = normalize( vRN ), rb = pow( abs( rN ), vec3( 5.0 ) ); rb /= rb.x + rb.y + rb.z;
        vec3 rq = vRP * 0.34;
        vec4 rA = texture( uGA, vec3( rq.zy, 8.0 ) ) * rb.x + texture( uGA, vec3( rq.xz, 8.0 ) ) * rb.y + texture( uGA, vec3( rq.xy, 8.0 ) ) * rb.z;
        vec4 sx = texture( uGS, vec3( rq.zy, 8.0 ) ), sy = texture( uGS, vec3( rq.xz, 8.0 ) ), sz = texture( uGS, vec3( rq.xy, 8.0 ) );
        vec4 rS4 = sx * rb.x + sy * rb.y + sz * rb.z;
        vec2 nx = sx.rg * 2.0 - 1.0, ny = sy.rg * 2.0 - 1.0, nz = sz.rg * 2.0 - 1.0;
        vec3 rNo = vec3( 0.0, nx.y, nx.x ) * rb.x + vec3( ny.x, 0.0, ny.y ) * rb.y + vec3( nz.x, nz.y, 0.0 ) * rb.z;
        vec4 rMac = texture2D( uMacro, vRW.xz * 0.0131 );
        vec3 rSt = gLin( strata( vRW, rMac ) );
        vec3 rC = mix( rSt, vec3( 0.34, 0.30, 0.255 ), 0.38 ) * ( 0.35 + 2.0 * dot( gLin( rA.rgb ), vec3( 0.4 ) ) );
        diffuseColor.rgb *= rC * 0.74;`)
      .replace('#include <color_fragment>', `
        diffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb * 1.8, 0.45 );
        // Dust caps the upward faces and the ground line.
        vec3 rWn = inverseTransformDirection( normalize( vNormal ), viewMatrix );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.27, 0.175, 0.105 ), smoothstep( 0.55, 0.98, rWn.y + ( rA.a - 0.5 ) * 0.6 ) * 0.42 );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( rS4.b, 0.1, 1.0 );')
      .replace('#include <normal_fragment_maps>', `{
        vec3 dd = rNo * 0.95;
        // Object-space perturbation carried to view space by the screen basis.
        vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ), p0 = dFdx( vRP ), p1 = dFdy( vRP );
        vec3 on = normalize( rN + dd ); vec3 t = on - rN * dot( on, rN );
        vec3 c0 = cross( q1, normal ), c1 = cross( normal, q0 );
        float dt = dot( q0, c0 );
        vec3 g = ( c0 * dot( t, p0 ) + c1 * dot( t, p1 ) ) / ( abs( dt ) < 1e-9 ? 1e-9 : dt );
        float gl = dot( g, g ); if ( gl > 4.0 ) g *= 2.0 / sqrt( gl );
        normal = normalize( normal + g );
      }`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= rS4.a; reflectedLight.indirectSpecular *= rS4.a;');
  };
  m.customProgramCacheKey = () => 'atomfall-rock-v1';
  return m;
}

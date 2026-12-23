import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Ground material forge.
 *
 * Nine tileable PBR surfaces evaluated on the GPU into two texture arrays:
 *
 *   albedo array   rgb = sRGB-encoded albedo,  a = height
 *   surface array  rg = tangent normal xy,  b = roughness,  a = cavity (AO)
 *
 * Every surface is written as a *height function first*. Normals come from
 * finite differences of that same function at full precision — not from an
 * 8-bit height texture and not from screen-space derivatives, which is what
 * made the old ground break up into 2x2 pixel blocks.
 *
 * One tile covers about three metres at 1024 texels, so a pebble is a dozen
 * texels across rather than a dot.
 */

export const GROUND_LAYERS = 9;       // 8 splat layers + cliff rock
export const ROCK_LAYER = 8;

export const FORGE_NOISE = /* glsl */`
  precision highp float;
  in vec2 vUv;
  out vec4 oA;
  #define TAU 6.2831853

  vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 wr(vec2 i, float per) { return mod(i, per); }

  float gn(vec2 p, float per, float s) {
    vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    #define G(o) dot(normalize(h22(wr(i + o, per) + s) * 2.0 - 1.0 + 1e-4), f - o)
    return mix(mix(G(vec2(0,0)), G(vec2(1,0)), u.x), mix(G(vec2(0,1)), G(vec2(1,1)), u.x), u.y) * 1.4;
  }
  float fbm(vec2 uv, float per, float s, int oct, float g) {
    float a = 0.5, r = 0.0;
    for (int i = 0; i < 9; i++) { if (i >= oct) break; r += a * gn(uv * per, per, s + float(i) * 17.0); per *= 2.0; a *= g; }
    return r;
  }
  float ridged(vec2 uv, float per, float s, int oct) {
    float a = 0.5, r = 0.0, w = 1.0;
    for (int i = 0; i < 8; i++) { if (i >= oct) break; float n = 1.0 - abs(gn(uv * per, per, s + float(i) * 11.0)); n *= n; r += a * n * w; w = clamp(n * 1.6, 0.0, 1.0); per *= 2.0; a *= 0.5; }
    return r;
  }
  // x = F1, y = F2 - F1 (edge distance), zw = cell id
  vec4 vor(vec2 uv, float per, float s, float jit) {
    vec2 p = uv * per, n = floor(p), f = fract(p);
    vec2 mg = vec2(0.0), mr = vec2(0.0); float md = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j)), o = mix(vec2(0.5), h22(wr(n + g, per) + s), jit), r = g + o - f;
      float d = dot(r, r); if (d < md) { md = d; mr = r; mg = g; }
    }
    float e = 8.0;
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      vec2 g = mg + vec2(float(i), float(j)), o = mix(vec2(0.5), h22(wr(n + g, per) + s), jit), r = g + o - f;
      vec2 df = r - mr; if (dot(df, df) > 1e-5) e = min(e, dot(0.5 * (mr + r), normalize(df)));
    }
    return vec4(sqrt(md), e, h22(wr(n + mg, per) + s + 5.3));
  }
  // Scattered stones: rounded, faceted, partly buried. xy = height, id
  vec2 stones(vec2 uv, float per, float s, float density, float sharp) {
    vec2 q = uv + vec2(gn(uv * per * 2.0, per * 2.0, s), gn(uv * per * 2.0, per * 2.0, s + 9.0)) * 0.10 / per;
    vec4 v = vor(q, per, s, 0.92);
    float on = step(1.0 - density, v.z);
    float r = mix(0.22, 0.52, v.w);
    float k = clamp(min(v.y * 2.3, 1.0 - v.x / r), 0.0, 1.0);
    float dome = 1.0 - pow(1.0 - k, sharp);
    return vec2(dome * on * mix(0.45, 1.0, v.w), v.z + v.w * 0.37);
  }
  vec2 strands(vec2 uv, float per, float s, float len, float wid) {
    float best = 0.0, id = 0.0;
    vec2 p = uv * per, n = floor(p), f = fract(p);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) for (int k = 0; k < 2; k++) {
      vec2 g = vec2(float(i), float(j));
      vec2 c = wr(n + g, per) + s + float(k) * 31.7;
      vec2 o = g + h22(c) - f;
      float a = h12(c + 3.1) * TAU;
      vec2 d = vec2(cos(a), sin(a));
      float x = dot(-o, d), y = dot(-o, vec2(-d.y, d.x));
      y += x * x * (h12(c + 8.8) - 0.5) * 0.9;           // bend
      float l = len * mix(0.5, 1.2, h12(c + 5.0));
      float m = smoothstep(wid, wid * 0.25, abs(y)) * smoothstep(l, l * 0.7, abs(x));
      float z = m * mix(0.4, 1.0, h12(c + 1.7));
      if (z > best) { best = z; id = h12(c + 2.2); }
    }
    return vec2(best, id);
  }

`;

const SURFACES = {
  dirt: /* glsl */`
  Surf dirt(vec2 uv) {
    float big = fbm(uv, 3.0, 1.0, 6, 0.55), fine = fbm(uv, 28.0, 7.0, 5, 0.6);
    vec2 a = stones(uv, 13.0, 3.0, 0.34, 2.2), b = stones(uv, 31.0, 21.0, 0.42, 2.0), g = stones(uv, 74.0, 40.0, 0.5, 1.7);
    float base = 0.42 + big * 0.36 + fine * 0.13;
    float h = base; h = max(h, base * 0.86 + a.x * 0.42); h = max(h, base * 0.94 + b.x * 0.21); h += g.x * 0.055;
    vec3 c = mix(vec3(0.335, 0.232, 0.148), vec3(0.545, 0.410, 0.275), clamp(0.5 + big * 1.0 + fine * 0.7, 0.0, 1.0));
    c = mix(c, vec3(0.40, 0.255, 0.165), smoothstep(0.1, 0.5, fbm(uv, 5.0, 60.0, 4, 0.5)) * 0.55);
    vec3 st = mix(vec3(0.37, 0.33, 0.29), vec3(0.62, 0.55, 0.46), fract(a.y * 7.3)); st = mix(st, vec3(0.44, 0.27, 0.19), step(0.72, fract(a.y * 3.7)));
    c = mix(c, st, smoothstep(0.03, 0.16, a.x));
    vec3 sb = mix(vec3(0.34, 0.29, 0.24), vec3(0.60, 0.51, 0.40), fract(b.y * 5.1));
    c = mix(c, sb, smoothstep(0.05, 0.2, b.x) * 0.85);
    c *= 0.90 + 0.22 * g.x;
    return Surf(h, c, 0.93 - 0.12 * a.x);
  }`,
  cracked: /* glsl */`
  Surf cracked(vec2 uv) {
    vec2 w = vec2(fbm(uv, 6.0, 2.0, 4, 0.5), fbm(uv, 6.0, 12.0, 4, 0.5));
    vec4 v = vor(uv + w * 0.045, 6.0, 4.0, 0.95), v2 = vor(uv + w * 0.03, 17.0, 14.0, 0.95);
    float wob = fbm(uv, 24.0, 5.0, 4, 0.55);
    float e = v.y + wob * 0.03, e2 = v2.y + wob * 0.05;
    float cr = smoothstep(0.012, 0.075, e), cr2 = smoothstep(0.0, 0.055, e2);
    float curl = smoothstep(0.30, 0.05, e) * 0.20;
    float h = (0.50 + curl + 0.16 * (v.z - 0.5)) * cr;
    h = mix(h, h * mix(1.0, cr2, 0.42), step(0.35, v.w));
    h += fbm(uv, 40.0, 8.0, 4, 0.6) * 0.05;
    vec3 c = mix(vec3(0.60, 0.53, 0.43), vec3(0.77, 0.71, 0.60), v.w * 0.6 + 0.3 + wob * 0.6);
    c = mix(vec3(0.27, 0.205, 0.145), c, cr * 0.9 + 0.1 * cr2);
    c = mix(c, c * vec3(1.10, 1.06, 1.0), curl * 3.0);
    return Surf(h, c, 0.90);
  }`,
  sand: /* glsl */`
  Surf sand(vec2 uv) {
    float w = fbm(uv, 3.0, 2.0, 4, 0.5);
    float ph = uv.y * 17.0 + uv.x * 3.0 + w * 2.6;
    float rp = 0.5 + 0.5 * sin(TAU * ph); rp = pow(rp, 0.72);
    float amp = smoothstep(-0.35, 0.35, fbm(uv, 2.0, 30.0, 3, 0.5) + 0.12);
    float gr = fbm(uv, 120.0, 4.0, 3, 0.7);
    vec2 p = stones(uv, 40.0, 11.0, 0.10, 2.0);
    float h = 0.35 + rp * 0.20 * amp + w * 0.18 + gr * 0.045 + p.x * 0.12;
    vec3 c = mix(vec3(0.66, 0.545, 0.385), vec3(0.83, 0.735, 0.565), clamp(rp * amp * 0.55 + 0.32 + w + gr * 0.5, 0.0, 1.0));
    c = mix(c, vec3(0.46, 0.38, 0.30), smoothstep(0.1, 0.4, p.x));
    return Surf(h, c, 0.95);
  }`,
  gravel: /* glsl */`
  Surf gravel(vec2 uv) {
    vec2 a = stones(uv, 9.0, 1.0, 0.72, 2.6), b = stones(uv, 19.0, 9.0, 0.9, 2.3), g = stones(uv, 43.0, 25.0, 0.95, 2.0);
    float n = fbm(uv, 18.0, 3.0, 5, 0.55);
    float h = 0.12 + g.x * 0.24; float id = g.y; 
    float hb = 0.16 + b.x * 0.42; if (hb > h && b.x > 0.02) { h = hb; id = b.y; }
    float ha = 0.14 + a.x * 0.74; if (ha > h && a.x > 0.02) { h = ha; id = a.y; }
    h += n * 0.07;
    vec3 c = mix(vec3(0.31, 0.285, 0.26), vec3(0.62, 0.575, 0.51), fract(id * 6.7));
    c = mix(c, vec3(0.47, 0.32, 0.24), step(0.70, fract(id * 3.3)) * 0.8);
    c *= mix(0.42, 1.12, smoothstep(0.10, 0.55, h)); c *= 1.0 + n * 0.45;
    return Surf(h, c, 0.86);
  }`,
  ash: /* glsl */`
  Surf ash(vec2 uv) {
    float a = fbm(uv, 4.0, 1.0, 6, 0.55), f = fbm(uv, 60.0, 4.0, 4, 0.6);
    vec2 cl = stones(uv, 22.0, 3.0, 0.22, 1.6); vec2 co = stones(uv, 38.0, 13.0, 0.14, 2.4);
    float h = 0.42 + a * 0.34 + f * 0.07 + cl.x * 0.10 + co.x * 0.12;
    vec3 c = mix(vec3(0.335, 0.325, 0.315), vec3(0.565, 0.55, 0.53), clamp(0.5 + a * 1.1 + f * 0.6, 0.0, 1.0));
    c = mix(c, vec3(0.085, 0.078, 0.074), smoothstep(0.08, 0.3, co.x));
    return Surf(h, c, 0.97);
  }`,
  asphalt: /* glsl */`
  Surf asphalt(vec2 uv) {
    float ag = stones(uv, 96.0, 2.0, 0.95, 1.6).x, ag2 = stones(uv, 58.0, 12.0, 0.6, 1.8).x;
    vec2 w = vec2(fbm(uv, 5.0, 2.0, 5, 0.6), fbm(uv, 5.0, 22.0, 5, 0.6));
    vec4 v = vor(uv + w * 0.10, 3.0, 5.0, 1.0), al = vor(uv + w * 0.05, 11.0, 8.0, 1.0);
    float cr = smoothstep(0.004, 0.020, v.y);
    float am = smoothstep(0.02, 0.30, fbm(uv, 2.0, 44.0, 3, 0.5));
    float cr2 = mix(1.0, smoothstep(0.004, 0.035, al.y), am);
    float wear = fbm(uv, 3.0, 70.0, 5, 0.55);
    float h = 0.55 + ag * 0.085 + ag2 * 0.075 + wear * 0.08; h *= mix(0.30, 1.0, cr) * mix(0.55, 1.0, cr2);
    vec3 c = mix(vec3(0.205, 0.198, 0.190), vec3(0.345, 0.328, 0.305), clamp(ag2 * 0.8 + ag * 0.35 + wear * 0.9 + 0.12, 0.0, 1.0));
    c = mix(c, vec3(0.42, 0.335, 0.24), (1.0 - cr) * 0.75 + smoothstep(0.18, 0.5, wear) * 0.22);
    return Surf(h, c, 0.84 - ag2 * 0.10);
  }`,
  litter: /* glsl */`
  Surf litter(vec2 uv) {
    Surf d = dirt(uv.yx + 0.37); 
    vec2 q1 = strands(uv, 30.0, 3.0, 0.70, 0.030), q2 = strands(uv, 44.0, 60.0, 0.75, 0.040), q3 = strands(uv, 19.0, 90.0, 0.62, 0.017);
    float s1 = q1.x, s2 = q2.x, s3 = q3.x, i1 = q1.y, i2 = q2.y;
    float m = smoothstep(-0.35, 0.25, fbm(uv, 4.0, 15.0, 4, 0.5));
    float h = d.h * 0.62 + max(max(s1 * 0.30, s2 * 0.22), s3 * 0.38) * mix(0.45, 1.0, m);
    vec3 c = mix(d.c * vec3(0.72, 0.72, 0.64), vec3(0.26, 0.235, 0.135), 0.35);
    vec3 straw = vec3(0.565, 0.475, 0.300), oliv = vec3(0.385, 0.345, 0.205);
    c = mix(c, mix(oliv, straw, i2) * 0.86, smoothstep(0.12, 0.45, s2) * m);
    c = mix(c, mix(oliv, straw, i1), smoothstep(0.12, 0.45, s1) * mix(0.55, 1.0, m));
    c = mix(c, straw * 1.05, smoothstep(0.15, 0.45, s3) * 0.7);
    return Surf(h, c, 0.96);
  }`,
  glass: /* glsl */`
  Surf glass(vec2 uv) {
    float a = fbm(uv, 3.0, 1.0, 5, 0.5); vec4 v = vor(uv + a * 0.06, 6.0, 3.0, 1.0);
    vec2 b = stones(uv, 21.0, 7.0, 0.35, 3.0);
    float cr = smoothstep(0.0, 0.03, v.y);
    float h = (0.45 + a * 0.40 + (v.z - 0.5) * 0.10) * mix(0.6, 1.0, cr) - b.x * 0.10;
    vec3 c = mix(vec3(0.075, 0.095, 0.075), vec3(0.23, 0.29, 0.20), clamp(0.5 + a * 1.4, 0.0, 1.0));
    c = mix(vec3(0.05, 0.05, 0.045), c, cr);
    return Surf(h, c, mix(0.7, 0.20, cr * smoothstep(0.5, 0.0, b.x)));
  }`,
  rock: /* glsl */`
  Surf rock(vec2 uv) {
    vec2 w = vec2(fbm(uv, 4.0, 2.0, 5, 0.5), fbm(uv, 4.0, 32.0, 5, 0.5));
    // Tilted planes per cell: fractured faces, not lumps.
    float h = 0.0;
    #define FACET(v, per, amp, soft) h += amp * (0.55 * v.z + 0.45 * (1.0 - v.x) + 0.22 * dot(v.zw * 2.0 - 1.0, vec2(v.x, -v.y))) * smoothstep(0.0, soft, v.y + 0.02);
    vec2 rq = uv + w * 0.09;
    vec4 v0 = vor(rq, 4.0, 3.0, 0.95), v1 = vor(rq, 9.0, 16.0, 0.95), v2 = vor(rq, 19.0, 29.0, 0.95), v3 = vor(rq, 41.0, 42.0, 0.95);
    FACET(v0, 4.0, 0.52, 0.05) FACET(v1, 9.0, 0.24, 0.10) FACET(v2, 19.0, 0.11, 0.15) FACET(v3, 41.0, 0.051, 0.20)
    float st = sin(TAU * (uv.y * 9.0 + w.x * 1.3)) * 0.5 + 0.5;
    h = h * 0.72 + st * 0.10 + fbm(uv, 22.0, 5.0, 5, 0.6) * 0.13;
    float t = fbm(uv, 6.0, 80.0, 5, 0.55);
    vec3 c = mix(vec3(0.40, 0.345, 0.295), vec3(0.67, 0.60, 0.515), clamp(h * 0.95 + t * 0.7, 0.0, 1.0));
    c *= mix(0.55, 1.08, smoothstep(0.12, 0.55, h));
    c = mix(c, vec3(0.24, 0.22, 0.20), smoothstep(0.22, 0.55, fbm(uv, 9.0, 51.0, 5, 0.6)) * 0.4);
    return Surf(h, c, 0.88);
  }`,
};
/** Splat order, then cliff rock. `litter` lays straw over `dirt`. */
const ORDER = ['dirt', 'cracked', 'sand', 'gravel', 'ash', 'asphalt', 'litter', 'glass', 'rock'];
const NEEDS = { litter: ['dirt'] };

/**
 * Noise primitives are baked into fields by five shared programs, and each
 * surface shader is rewritten to read those fields instead of evaluating them.
 *
 * Evaluating them inline is what one would write first, and it costs the D3D
 * compiler half a second to two seconds *per surface* because every 5x5 Voronoi
 * search is unrolled at every call site. Rewritten, a surface is a dozen
 * texture reads.
 */
const PRIMS = {
  gn: { call: 'vec4(gn(vUv * uP.x, uP.x, uP.y), 0.0, 0.0, 1.0)', out: '.r' },
  fbm: { call: 'vec4(fbm(vUv, uP.x, uP.y, int(uP.z), uP.w), 0.0, 0.0, 1.0)', out: '.r' },
  ridged: { call: 'vec4(ridged(vUv, uP.x, uP.y, int(uP.z)), 0.0, 0.0, 1.0)', out: '.r' },
  vor: { call: 'vor(vUv, uP.x, uP.y, uP.z)', out: '' },
  stones: { call: 'vec4(stones(vUv, uP.x, uP.y, uP.z, uP.w), 0.0, 1.0)', out: '.rg' },
  strands: { call: 'vec4(strands(vUv, uP.x, uP.y, uP.z, uP.w), 0.0, 1.0)', out: '.rg' },
};
const PRIM_RE = /\b(gn|fbm|ridged|vor|stones|strands)\(/;

/** Replace every primitive call with a field read; collect what to bake. */
function extractFields(src) {
  const fields = [], keys = new Map();
  const walk = (s) => {
    let out = '';
    for (;;) {
      const m = PRIM_RE.exec(s);
      if (!m) return out + s;
      out += s.slice(0, m.index);
      let i = m.index + m[0].length, depth = 1, start = i;
      const args = [];
      for (; depth > 0; i++) {
        const c = s[i];
        if (c === '(') depth++;
        else if (c === ')') { if (--depth === 0) args.push(s.slice(start, i)); }
        else if (c === ',' && depth === 1) { args.push(s.slice(start, i)); start = i + 1; }
      }
      const [uv, ...rest] = args;
      const nums = rest.map(Number);
      if (nums.some(Number.isNaN)) throw new Error(`forge: ${m[1]} needs constant parameters, got ${rest}`);
      const key = `${m[1]}:${nums.join(',')}`;
      if (!keys.has(key)) { keys.set(key, fields.length); fields.push({ prim: m[1], p: nums }); }
      // gn takes lattice coordinates; everything else takes tile UV.
      const at = m[1] === 'gn' ? `(${walk(uv)}) / ${nums[0].toFixed(1)}` : walk(uv);
      out += `textureLod(tF${keys.get(key)}, ${at}, 0.0)${PRIMS[m[1]].out}`;
      s = s.slice(i);
    }
  };
  return { src: walk(src), fields };
}

const COMPOSE_HEAD = /* glsl */`
  precision highp float;
  in vec2 vUv;
  out vec4 oA;
  #define TAU 6.2831853
  vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
  float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  struct Surf { float h; vec3 c; float r; };
`;

/** Height -> normal + cavity, from the full-float height of the bake above. */
const RESOLVE = /* glsl */`
  precision highp float;
  in vec2 vUv;
  out vec4 oA;
  uniform sampler2D tA;
  uniform float uMode, uTexel, uRelief;
  // Alpha packs two values: floor() is roughness in thousandths, fract() height.
  float H(vec2 o) { return fract(textureLod(tA, vUv + o * uTexel, 0.0).a) * 1.6; }
  void main() {
    if (uMode < 0.5) { oA = clamp(vec4(textureLod(tA, vUv, 0.0).rgb, H(vec2(0.0))), 0.0, 1.0); return; }
    float h = H(vec2(0.0));
    float dx = (H(vec2(1, 0)) - H(vec2(-1, 0))) * 2.0 + H(vec2(1, 1)) - H(vec2(-1, 1)) + H(vec2(1, -1)) - H(vec2(-1, -1));
    float dy = (H(vec2(0, 1)) - H(vec2(0, -1))) * 2.0 + H(vec2(1, 1)) - H(vec2(1, -1)) + H(vec2(-1, 1)) - H(vec2(-1, -1));
    // ~9 cm of relief over a 3 m tile.
    vec3 n = normalize(vec3(-vec2(dx, dy) / 8.0 * uRelief, 1.0));
    float cav = 0.0;
    for (int i = 0; i < 16; i++) {
      float a = float(i) * 2.39996, r = 3.0 + float(i) * 1.4;
      cav += max(H(vec2(cos(a), sin(a)) * r) - h, 0.0);
    }
    oA = vec4(n.xy * 0.5 + 0.5, floor(textureLod(tA, vUv, 0.0).a) / 1000.0, clamp(1.0 - cav * 0.38, 0.0, 1.0));
  }
`;

const VERT = 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/**
 * Bake any list of surfaces into an albedo array and a surface array.
 * @param {Record<string,string>} surfaces GLSL `Surf name(vec2 uv)` bodies
 * @param {string[]} order layer order
 * @param {{needs?:Record<string,string[]>, relief?:Record<string,number>}} opts
 */
export function forgeSurfaces(renderer, surfaces, order, {
  size = 1024, anisotropy = 8, needs = {}, relief = {}, label = 'forge',
} = {}) {
  const mk = (name) => {
    const rt = new THREE.WebGLArrayRenderTarget(size, size, order.length, {
      type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace,
      minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
      generateMipmaps: true, depthBuffer: false, anisotropy,
    });
    rt.texture.name = name;
    return rt;
  };
  const albedo = mk(`${label}:albedo`), surface = mk(`${label}:surface`);
  const work = new THREE.WebGLRenderTarget(size, size, {
    type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false,
  });
  const opts = { glslVersion: THREE.GLSL3, vertexShader: VERT, depthTest: false, depthWrite: false };

  const primMats = Object.fromEntries(Object.entries(PRIMS).map(([k, d]) => [k, new THREE.ShaderMaterial({
    ...opts, uniforms: { uP: { value: new THREE.Vector4() } },
    fragmentShader: `${FORGE_NOISE} uniform vec4 uP; void main() { oA = ${d.call}; }`,
  })]));
  const jobs = order.map((id) => {
    const { src, fields } = extractFields([...(needs[id] ?? []), id].map((n) => surfaces[n]).join('\n'));
    if (fields.length > 16) throw new Error(`forge: "${id}" needs ${fields.length} fields, 16 is the sampler limit`);
    const mat = new THREE.ShaderMaterial({
      ...opts,
      uniforms: Object.fromEntries(fields.map((_, i) => [`tF${i}`, { value: null }])),
      fragmentShader: `${COMPOSE_HEAD}${fields.map((_, i) => `uniform sampler2D tF${i};`).join('')}
        ${src}
        void main() { Surf s = ${id}(vUv); oA = vec4(s.c, floor(clamp(s.r, 0.0, 1.0) * 1000.0) + clamp(s.h / 1.6, 0.0, 0.9999)); }`,
    });
    return { id, mat, fields };
  });
  const mats = [...jobs.map((j) => j.mat), ...Object.values(primMats)];
  const pool = Array.from({ length: Math.max(...jobs.map((j) => j.fields.length)) }, () => new THREE.WebGLRenderTarget(size, size, {
    type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false,
  }));
  const resolve = new THREE.ShaderMaterial({
    ...opts, fragmentShader: RESOLVE,
    uniforms: {
      tA: { value: work.texture },
      uMode: { value: 0 }, uTexel: { value: 1 / size }, uRelief: { value: 30 },
    },
  });
  const scene = new THREE.Scene();
  const geo = new THREE.PlaneGeometry(2, 2);
  for (const m of [...mats, resolve]) scene.add(new THREE.Mesh(geo, m));
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // Kick every program off now and return at once. The driver compiles them in
  // parallel while the CPU gets on with building the world; `ready` resolves
  // when the arrays are painted. The texture objects are valid immediately.
  const compiled = renderer.compileAsync(scene, cam);

  const ready = compiled.then(async () => {
  const quad = new FullScreenQuad();
  const draw = (mat, target, layer) => {
    quad.material = mat;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(target, layer);
    quad.render(renderer);
    renderer.setRenderTarget(prev);
  };
  for (let l = 0; l < order.length; l++) {
    resolve.uniforms.uRelief.value = (relief[order[l]] ?? 30) * (size / 1024);
    const { mat, fields } = jobs[l];
    fields.forEach((fd, i) => {
      const pm = primMats[fd.prim];
      pm.uniforms.uP.value.set(...fd.p, ...Array(4 - fd.p.length).fill(0));
      draw(pm, pool[i], 0);
      mat.uniforms[`tF${i}`].value = pool[i].texture;
    });
    draw(mat, work, 0);
    resolve.uniforms.uMode.value = 0; draw(resolve, albedo, l);
    resolve.uniforms.uMode.value = 1; draw(resolve, surface, l);
    await new Promise((r) => setTimeout(r, 0));
  }
  mats.forEach((m) => m.dispose()); resolve.dispose(); work.dispose(); pool.forEach((t) => t.dispose()); geo.dispose(); quad.dispose();
  });
  return {
    ready,
    albedo: albedo.texture, surface: surface.texture,
    dispose() { albedo.dispose(); surface.dispose(); },
  };
}

export const forgeGround = (renderer, opts) => forgeSurfaces(renderer, SURFACES, ORDER, {
  ...opts, needs: NEEDS, label: 'world:ground',
});

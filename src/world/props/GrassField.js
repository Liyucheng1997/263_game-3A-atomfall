import * as THREE from 'three';
import { HM_HALF, HM_N } from '../terrain/HeightField.js';

/**
 * Camera-centred grass.
 *
 * Two rings of instanced clumps that wrap around the player in the vertex
 * shader: position, height, density, colour and lean are all functions of world
 * position, so walking never pops or repeats and the CPU does nothing at all.
 * Density comes from the same splat map the ground uses — grass grows exactly
 * where the ground says it does.
 */
function clump(blades, segs, h, w, spread, rnd) {
  const pos = [], nor = [], tip = [], idx = [];
  for (let b = 0; b < blades; b++) {
    const a = rnd() * 6.283, ox = Math.cos(a) * spread * Math.sqrt(rnd()), oz = Math.sin(a) * spread * Math.sqrt(rnd());
    const f = rnd() * 6.283, fx = Math.cos(f), fz = Math.sin(f), H = h * (0.55 + rnd() * 0.75), lean = 0.15 + rnd() * 0.65, W = w * (0.7 + rnd() * 0.6);
    const base = pos.length / 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, ww = W * (1 - t ** 1.6), y = H * (t - lean * 0.28 * t * t), k = H * lean * t * t;
      const cx = ox + fx * k, cz = oz + fz * k;
      const n = [fx * 0.35 + ox * 0.6, 0.9, fz * 0.35 + oz * 0.6];
      if (s === segs) { pos.push(cx, y, cz); nor.push(...n); tip.push(t, rnd()); } else {
        pos.push(cx - fz * ww, y, cz + fx * ww, cx + fz * ww, y, cz - fx * ww); nor.push(...n, ...n); const q = rnd(); tip.push(t, q, t, q);
      }
    }
    for (let s = 0; s < segs - 1; s++) { const i = base + s * 2; idx.push(i, i + 1, i + 3, i, i + 3, i + 2); }
    const e = base + (segs - 1) * 2; idx.push(e, e + 1, e + 2);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 2));
  g.setIndex(idx);
  return g;
}

export class GrassField {
  constructor({ hf, splat, macro, rnd }) {
    const data = new Float32Array(hf.height);
    this.heightTex = new THREE.DataTexture(data, HM_N, HM_N, THREE.RedFormat, THREE.FloatType);
    this.heightTex.needsUpdate = true;
    this.group = new THREE.Group();
    this.group.name = 'world:grass';
    this.uniforms = {
      uH: { value: this.heightTex }, uS1: { value: splat.splat1 }, uS0: { value: splat.splat0 }, uMac: { value: macro },
      uEye: { value: new THREE.Vector3() }, uTime: { value: 0 }, uWind: { value: new THREE.Vector2(0.8, 0.35) }, uPush: { value: new THREE.Vector3() },
    };
    this.rings = [
      this._ring(rnd, { cells: 190, step: 0.19, h: 0.36, w: 0.0050, blades: 7, segs: 3, spread: 0.13, inner: 0, fade: 5 }),
      this._ring(rnd, { cells: 170, step: 0.66, h: 0.44, w: 0.0135, blades: 7, segs: 2, spread: 0.42, inner: 14, fade: 14 }),
    ];
    for (const r of this.rings) this.group.add(r);
  }

  _ring(rnd, o) {
    const g = clump(o.blades, o.segs, o.h, o.w, o.spread, rnd);
    const n = o.cells * o.cells, cell = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { cell[i * 2] = i % o.cells; cell[i * 2 + 1] = (i / o.cells) | 0; }
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
    g.instanceCount = n;
    const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
    m.name = 'world:grass';
    const U = { ...this.uniforms, uRing: { value: new THREE.Vector4(o.cells, o.step, o.inner, o.fade) } };
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', /* glsl */`#include <common>
          attribute vec2 aCell; attribute vec2 aTip;
          uniform sampler2D uH, uS1, uS0, uMac; uniform vec3 uEye, uPush; uniform float uTime; uniform vec2 uWind; uniform vec4 uRing;
          varying vec3 vGCol; varying float vGT;
          float hAt( vec2 p ) {
            vec2 g = ( p + ${HM_HALF.toFixed(1)} ) / ${((HM_HALF * 2) / HM_N).toFixed(6)}; vec2 i = floor( g ), f = g - i; ivec2 c = ivec2( i );
            float a = texelFetch( uH, c, 0 ).r, b = texelFetch( uH, c + ivec2( 1, 0 ), 0 ).r, d = texelFetch( uH, c + ivec2( 0, 1 ), 0 ).r, e = texelFetch( uH, c + ivec2( 1, 1 ), 0 ).r;
            return mix( mix( a, b, f.x ), mix( d, e, f.x ), f.y );
          }
          vec2 gh( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }`)
        .replace('#include <beginnormal_vertex>', /* glsl */`
          float span = uRing.x * uRing.y;
          vec2 gc = aCell * uRing.y; vec2 org = uEye.xz - span * 0.5;
          vec2 gw = org + mod( gc - org, span );
          vec2 id = floor( gw / uRing.y + 0.5 );
          vec2 rr = gh( id ), r2 = gh( id + 71.3 );
          gw += ( rr - 0.5 ) * uRing.y * 1.5;
          vec2 su = ( gw + ${HM_HALF.toFixed(1)} ) / ${(HM_HALF * 2).toFixed(1)};
          vec4 s1 = texture2D( uS1, su ), s0 = texture2D( uS0, su ), mc = texture2D( uMac, gw * 0.0131 ), mf = texture2D( uMac, gw * 0.075 );
          float sum = s1.r + s1.g + s1.b + s1.a + s0.r + s0.g + s0.b + s0.a;
          float den = ( s1.b * 1.9 + s0.r * 0.16 ) / max( sum, 0.01 );
          den *= 1.0 - smoothstep( 0.05, 0.25, s1.g / max( sum, 0.01 ) );
          den = den * ( 0.25 + 1.6 * smoothstep( 0.34, 0.66, mf.r * 0.6 + mc.g * 0.5 ) );
          float dist = distance( gw, uEye.xz );
          float edge = 1.0 - smoothstep( span * 0.5 - uRing.w, span * 0.5 - 0.5, dist );
          float inn = uRing.z > 0.0 ? smoothstep( uRing.z - 3.0, uRing.z + 3.0, dist ) : 1.0;
          float on = step( rr.x, den ) * edge * inn;
          float ca = cos( r2.x * 6.283 ), sa = sin( r2.x * 6.283 ); mat2 R = mat2( ca, - sa, sa, ca );
          vec3 objectNormal = vec3( normal ); objectNormal.xz = R * objectNormal.xz; objectNormal = normalize( objectNormal );`)
        .replace('#include <begin_vertex>', /* glsl */`
          vec3 transformed = position * ( 0.6 + r2.y * 0.9 ) * mix( 0.5, 1.0, smoothstep( 0.0, 0.5, den ) ) * on;
          transformed.xz = R * transformed.xz;
          float gust = texture2D( uMac, gw * 0.011 - uWind * uTime * 0.017 ).r * 1.5 - 0.35;
          float flut = sin( uTime * 5.2 + dot( gw, vec2( 1.7, 2.3 ) ) + aTip.y * 6.0 ) * 0.10;
          float bend = aTip.x * aTip.x * ( gust + flut ) * 0.26;
          transformed.xz += uWind * bend * on; transformed.y -= abs( bend ) * 0.18 * on;
          // Boots and bodies part the grass.
          vec2 pv = gw - uPush.xz; float pl = length( pv ); float ps = smoothstep( 0.75, 0.1, pl ) * aTip.x * on;
          transformed.xz += pv / max( pl, 0.05 ) * ps * 0.28; transformed.y *= 1.0 - ps * 0.55;
          transformed += vec3( gw.x, hAt( gw ) - 0.02, gw.y );
          if ( on < 0.01 ) transformed = vec3( 0.0, - 9999.0, 0.0 );
          vGT = aTip.x;
          vec3 dry = mix( vec3( 0.52, 0.40, 0.215 ), vec3( 0.70, 0.60, 0.385 ), aTip.y ), olive = vec3( 0.285, 0.270, 0.125 );
          vGCol = mix( dry, olive, clamp( mc.b * 1.7 - 0.45 + ( rr.y - 0.5 ) * 0.6, 0.0, 0.85 ) );`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n varying vec3 vGCol; varying float vGT;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vGCol * vGCol * mix( 0.34, 1.18, vGT );')
        // Both faces shade as one: a blade is a millimetre thick.
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize( vNormal ); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          { // light through the blade when the sun is behind it
            float bt = pow( clamp( dot( - geometryViewDir, directionalLights[ 0 ].direction ), 0.0, 1.0 ), 3.0 );
            reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * bt * 0.42 * vGT;
          }
          #endif`);
    };
    m.customProgramCacheKey = () => 'atomfall-grass-v1';
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false;
    return mesh;
  }

  setQuality(level) { this.rings[0].visible = level !== 'low'; this.rings[1].geometry.instanceCount = 170 * 170; }

  update(eye, elapsed, feet) {
    this.uniforms.uEye.value.copy(eye);
    this.uniforms.uTime.value = elapsed;
    if (feet) this.uniforms.uPush.value.copy(feet);
  }
  dispose() { this.heightTex.dispose(); for (const r of this.rings) { r.geometry.dispose(); r.material.dispose(); } }
}

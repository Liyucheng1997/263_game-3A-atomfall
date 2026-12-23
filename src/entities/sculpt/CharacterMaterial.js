import * as THREE from 'three';

/**
 * One material for everything that breathes (and most things that don't).
 *
 * `aSur.x` is the surface class written by the sculptor, `aSur.y` its baked
 * occlusion. Micro-detail is triplanar in **bind space**, so it is locked to
 * the body and cannot swim when the skeleton moves.
 */
export function characterMaterial(arch) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.name = 'entity:character';
  const u = { uAA: { value: arch?.albedo ?? null }, uAS: { value: arch?.surface ?? null }, uHit: { value: 0 } };
  if (arch) m.defines = { ...m.defines, CH_DETAIL: '' };
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n attribute vec2 aSur; varying vec2 vSur; varying vec3 vBP; varying vec3 vBN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vSur = aSur; vBP = position; vBN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
        varying vec2 vSur; varying vec3 vBP; varying vec3 vBN;
        #ifdef CH_DETAIL
          precision highp sampler2DArray; uniform sampler2DArray uAA, uAS;
          vec4 chT( sampler2DArray t, vec3 p, vec3 b, float l ) { return texture( t, vec3( p.zy, l ) ) * b.x + texture( t, vec3( p.xz, l ) ) * b.y + texture( t, vec3( p.xy, l ) ) * b.z; }
        #endif`)
      .replace('#include <color_fragment>', /* glsl */`
        float chM = floor( vSur.x + 0.5 );
        vec3 chC = vColor.rgb;
        float chR = 0.9, chMe = 0.0, chN = 0.0, chL = 5.0, chS = 2.4; vec4 chA = vec4( 1.0 ), chSf = vec4( 0.5, 0.5, 0.9, 1.0 );
        if ( chM < 0.5 ) { chR = 0.56; chN = 0.50; chL = 7.0; chS = 5.0; }
        else if ( chM < 1.5 ) { chR = 0.95; chN = 1.0; chL = 5.0; chS = 2.6; }
        else if ( chM < 2.5 ) { chR = 0.60; chN = 1.0; chL = 7.0; chS = 3.0; }
        else if ( chM < 3.5 ) { chR = 0.46; chMe = 0.55; chN = 0.8; chL = 2.0; chS = 1.7; }
        else if ( chM < 4.5 ) { chR = 0.78; chN = 0.7; chL = 7.0; chS = 4.0; }
        else if ( chM < 5.5 ) { chR = 0.09; }
        else if ( chM < 6.5 ) { chR = 0.35; }
        else { chR = 0.27; chN = 0.35; chL = 7.0; chS = 6.0; }
        #ifdef CH_FP
          chS *= 3.2; chN *= 0.8;
        #endif
        #ifdef CH_DETAIL
          vec3 chB = pow( abs( normalize( vBN ) ), vec3( 4.0 ) ); chB /= chB.x + chB.y + chB.z;
          chA = chT( uAA, vBP * chS, chB, chL ); chSf = chT( uAS, vBP * chS, chB, chL );
          float chLum = dot( chA.rgb, vec3( 0.333 ) );
          if ( chM < 0.5 ) { chC *= 0.86 + 0.24 * chLum; chC = mix( chC, chC * vec3( 1.10, 0.90, 0.84 ), smoothstep( 0.5, 0.75, chA.a ) * 0.5 ); }
          else if ( chM < 1.5 ) chC *= 0.50 + 0.70 * chLum;
          else if ( chM < 2.5 ) { chC *= 0.55 + 0.65 * chLum; chR *= 0.75 + 0.5 * chSf.b; }
          else if ( chM < 3.5 ) { // paint and rust from the forged sheet, tinted by the part
            float ru = smoothstep( 0.72, 0.90, chSf.b ); chC = mix( chC * ( 0.55 + 0.6 * chLum ), vec3( 0.20, 0.085, 0.035 ) * ( 0.5 + chLum ), ru * 0.75 ); chR = mix( 0.42, 0.9, ru ); chMe *= 1.0 - ru * 0.85; }
          else if ( chM < 4.5 ) chC *= 0.45 + 0.85 * chLum;
        #endif
        #ifndef CH_FP // Grime climbs from the boots and settles in the folds.
        chC *= mix( vec3( 0.62, 0.55, 0.46 ), vec3( 1.0 ), smoothstep( 0.02, 0.55, vBP.y ) );
        #endif
        chC *= mix( 0.42, 1.0, vSur.y );
        diffuseColor.rgb = chC;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( chR, 0.05, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = chMe;')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        #ifdef CH_DETAIL
        if ( chN > 0.0 ) {
          vec2 nx = texture( uAS, vec3( vBP.zy * chS, chL ) ).rg * 2.0 - 1.0, ny = texture( uAS, vec3( vBP.xz * chS, chL ) ).rg * 2.0 - 1.0, nz = texture( uAS, vec3( vBP.xy * chS, chL ) ).rg * 2.0 - 1.0;
          vec3 t = ( vec3( 0.0, nx.y, nx.x ) * chB.x + vec3( ny.x, 0.0, ny.y ) * chB.y + vec3( nz.x, nz.y, 0.0 ) * chB.z ) * chN;
          vec3 bn = normalize( vBN ); t -= bn * dot( t, bn );
          vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition ), c0 = cross( q1, normal ), c1 = cross( normal, q0 );
          float dt = dot( q0, c0 );
          vec3 g = ( c0 * dot( t, dFdx( vBP ) ) + c1 * dot( t, dFdy( vBP ) ) ) / ( abs( dt ) < 1e-10 ? 1e-10 : dt );
          float l = dot( g, g ); if ( l > 1.5 ) g *= 1.2247 / sqrt( l );
          normal = normalize( normal + g );
        }
        #endif`)
      .replace('#include <emissivemap_fragment>', 'if ( chM > 5.5 && chM < 6.5 ) totalEmissiveRadiance += vColor.rgb * vColor.rgb * 3.2;')
      .replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        if ( chM < 0.5 || chM > 6.5 ) { // light bleeding under the skin across the terminator
          float w = dot( geometryNormal, directionalLights[ 0 ].direction );
          reflectedLight.directDiffuse += diffuseColor.rgb * directLight.color * vec3( 0.20, 0.052, 0.022 ) * smoothstep( -0.45, 0.15, w ) * ( 1.0 - smoothstep( 0.1, 0.5, w ) ) * 0.55;
        }
        #endif`)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= vSur.y; reflectedLight.indirectSpecular *= vSur.y * mix( 1.0, chSf.a, 0.6 );');
  };
  m.customProgramCacheKey = () => `atomfall-character-v4${arch ? 'd' : ''}${m.defines?.CH_FP !== undefined ? 'f' : ''}`;
  return m;
}

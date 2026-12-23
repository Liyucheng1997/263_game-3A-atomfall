import * as THREE from 'three';
import { HM_HALF } from './HeightField.js';
import { ROCK_LAYER } from './GroundForge.js';

/**
 * The ground shader.
 *
 * Extends `MeshStandardMaterial`, so lighting, cascades and IBL are three's
 * own; only albedo, roughness, occlusion and the normal are replaced.
 *
 *  - Splat weights pick the three strongest of eight surfaces per pixel. Each
 *    is sampled twice at decorrelated offsets chosen by low-frequency noise, so
 *    no repeat is ever visible, and once more at 1/5 scale so there is still
 *    structure at 60 m.
 *  - Surfaces interlock by height: gravel fills the cracks between mud plates.
 *  - Slope (from the geometry *and* the relief) turns any surface into cliff
 *    rock, triplanar-projected and stained by warped sedimentary bands in world
 *    height — which is what makes a mountain read as geology.
 *  - One-step parallax lifts pebbles and plates off the plane near the feet.
 */
export const MATERIAL_TUNING = {
  tile: 1 / 3.0,
  farTile: 1 / 16.0,
  rockTile: 1 / 6.5,
  blendDepth: 0.20,
  normal: 1.0,
};

export const GLSL_GROUND_COMMON = /* glsl */`
  precision highp sampler2DArray;
  uniform sampler2DArray uGA;
  uniform sampler2DArray uGS;
  uniform sampler2D uMacro;
  vec3 gLin( vec3 c ) { return c * ( c * ( c * 0.305306011 + 0.682171111 ) + 0.012522878 ); }

  vec3 strata( vec3 p, vec4 mac ) {
    float y = p.y + ( mac.r - 0.5 ) * 46.0 + ( mac.g - 0.5 ) * 15.0;
    float b1 = texture2D( uMacro, vec2( y * 0.0109, 0.13 ) ).g;
    float b2 = texture2D( uMacro, vec2( y * 0.0410, 0.57 ) ).r;
    float b3 = texture2D( uMacro, vec2( y * 0.1330, 0.83 ) ).g;
    float t = b1 * 0.55 + b2 * 0.33 + b3 * 0.20;
    vec3 c = mix( vec3( 0.52, 0.275, 0.165 ), vec3( 0.69, 0.485, 0.325 ), smoothstep( 0.34, 0.54, t ) );
    c = mix( c, vec3( 0.80, 0.69, 0.545 ), smoothstep( 0.56, 0.70, t ) );
    c = mix( c, vec3( 0.36, 0.215, 0.175 ), smoothstep( 0.60, 0.74, b3 ) * 0.6 );
    return c;
  }
`;

export function createTerrainMaterial({ splat0, splat1, ground, macro }) {
  const T = MATERIAL_TUNING;
  const uniforms = {
    uSplat0: { value: splat0 },
    uSplat1: { value: splat1 },
    uGA: { value: ground.albedo },
    uGS: { value: ground.surface },
    uMacro: { value: macro },
    uMapHalf: { value: HM_HALF },
    uTile: { value: T.tile },
    uFarTile: { value: T.farTile },
    uRockTile: { value: T.rockTile },
    uBlendDepth: { value: T.blendDepth },
    uNormalGain: { value: T.normal },
    uWet: { value: 0 },
  };

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, vertexColors: true });
  mat.name = 'world:terrain';
  mat.userData.uniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n varying vec3 vWPos;\n varying vec3 vWNrm;')
      .replace('#include <begin_vertex>', /* glsl */`
        #include <begin_vertex>
        vWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        vWNrm = normalize( mat3( modelMatrix ) * objectNormal );`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */`
        #include <common>
        varying vec3 vWPos;
        varying vec3 vWNrm;
        uniform sampler2D uSplat0;
        uniform sampler2D uSplat1;
        uniform float uMapHalf, uTile, uFarTile, uRockTile, uBlendDepth, uNormalGain, uWet;
        ${GLSL_GROUND_COMMON}

        struct GS { vec3 c; float h; vec2 n; float r; float ao; };

        vec2 gOff( float i ) { return fract( sin( vec2( i * 127.1, i * 311.7 ) ) * 43758.5453 ); }

        GS gSample( float layer, vec2 uv, vec2 dx, vec2 dy, float variant ) {
          float l = variant * 7.0, i = floor( l ), f = smoothstep( 0.28, 0.72, l - i );
          vec2 ua = uv + gOff( i ), ub = uv + gOff( i + 1.0 );
          vec4 a = textureGrad( uGA, vec3( ua, layer ), dx, dy ), b = textureGrad( uGA, vec3( ub, layer ), dx, dy );
          vec4 p = textureGrad( uGS, vec3( ua, layer ), dx, dy ), q = textureGrad( uGS, vec3( ub, layer ), dx, dy );
          f = clamp( smoothstep( 0.0, 1.0, f + ( b.a - a.a ) * 0.8 * f * ( 1.0 - f ) * 4.0 ), 0.0, 1.0 );
          a = mix( a, b, f ); p = mix( p, q, f );
          return GS( gLin( a.rgb ), a.a, p.rg * 2.0 - 1.0, p.b, p.a );
        }
      `)
      .replace('#include <map_fragment>', /* glsl */`
        vec3 gP = vWPos;
        vec3 gN = normalize( vWNrm );
        float gDist = length( gP - cameraPosition );
        vec4 gMac = texture2D( uMacro, gP.xz * 0.000625 + 0.5 );
        vec4 gMid = texture2D( uMacro, gP.xz * 0.0131 );
        vec4 gLow = texture2D( uMacro, gP.zx * 0.061 );

        // Break the 1.5 m splat grid before it is ever seen.
        vec2 gSuv = ( gP.xz + ( gLow.rg - 0.5 ) * 5.5 + ( gMid.rg - 0.5 ) * 9.0 + uMapHalf ) / ( uMapHalf * 2.0 );
        vec4 gS0 = texture2D( uSplat0, gSuv ), gS1 = texture2D( uSplat1, gSuv );
        // Roads keep their own crisp edge.
        gS1.g = texture2D( uSplat1, ( gP.xz + ( gLow.rg - 0.5 ) * 1.2 + uMapHalf ) / ( uMapHalf * 2.0 ) ).g;
        // Three strongest layers. Written out flat on purpose: the obvious loop
        // over a weight array sends one common D3D driver's optimiser into a
        // minutes-long compile.
        float gi0 = 0.0, gi1 = 0.0, gi2 = 0.0, gw0 = - 1.0, gw1 = - 1.0, gw2 = - 1.0;
        #define G_PICK( w, i ) if ( w > gw0 ) { gw2 = gw1; gi2 = gi1; gw1 = gw0; gi1 = gi0; gw0 = w; gi0 = i; } else if ( w > gw1 ) { gw2 = gw1; gi2 = gi1; gw1 = w; gi1 = i; } else if ( w > gw2 ) { gw2 = w; gi2 = i; }
        G_PICK( gS0.r, 0.0 ) G_PICK( gS0.g, 1.0 ) G_PICK( gS0.b, 2.0 ) G_PICK( gS0.a, 3.0 )
        G_PICK( gS1.r, 4.0 ) G_PICK( gS1.g, 5.0 ) G_PICK( gS1.b, 6.0 ) G_PICK( gS1.a, 7.0 )

        vec2 gUv = gP.xz * uTile;
        vec2 gDx = dFdx( gUv ), gDy = dFdy( gUv );
        float gVar = gLow.b * 0.7 + gMid.r * 0.6;

        // One-step parallax along the view ray, near the eye only.
        // (Straight-line code: sampling inside a loop inside a branch here is
        // what one D3D optimiser cannot digest.)
        float gNear = 1.0 - smoothstep( 5.0, 15.0, gDist );
        vec3 gVd = normalize( cameraPosition - gP );
        float gPl = gVar * 7.0, gPi = floor( gPl );
        float gPh = mix( textureGrad( uGA, vec3( gUv + gOff( gPi ), gi0 ), gDx, gDy ).a,
                         textureGrad( uGA, vec3( gUv + gOff( gPi + 1.0 ), gi0 ), gDx, gDy ).a, smoothstep( 0.28, 0.72, gPl - gPi ) );
        gUv += gVd.xz / ( gVd.y + 0.35 ) * ( gPh - 0.55 ) * 0.034 * gNear;

        GS g0 = gSample( gi0, gUv, gDx, gDy, gVar );
        GS g1 = gSample( gi1, gUv, gDx, gDy, gVar );
        GS g2 = gSample( gi2, gUv, gDx, gDy, gVar );
        float h0 = gw0 + g0.h * 0.42, h1 = gw1 + g1.h * 0.42, h2 = gw2 + g2.h * 0.42;
        h1 = gw1 < 0.03 ? - 1.0 : h1; h2 = gw2 < 0.03 ? - 1.0 : h2;
        float gm = max( h0, max( h1, h2 ) ) - uBlendDepth;
        vec3 gb = max( vec3( h0, h1, h2 ) - gm, 0.0 ); gb /= ( gb.x + gb.y + gb.z );
        vec3 gC = g0.c * gb.x + g1.c * gb.y + g2.c * gb.z;
        vec2 gNt = g0.n * gb.x + g1.n * gb.y + g2.n * gb.z;
        float gR = g0.r * gb.x + g1.r * gb.y + g2.r * gb.z;
        float gAO = g0.ao * gb.x + g1.ao * gb.y + g2.ao * gb.z;
        float gH = g0.h * gb.x + g1.h * gb.y + g2.h * gb.z;

        // Large-scale echo of the same surface: structure that survives distance.
        vec2 gFuv = gP.xz * uFarTile;
        vec4 gFa = texture( uGA, vec3( gFuv, gi0 ) ), gFs = texture( uGS, vec3( gFuv, gi0 ) );
        float gFar = smoothstep( 4.0, 45.0, gDist );
        gC *= mix( 1.0, 0.62 + 0.76 * gFa.a, 0.30 + 0.45 * gFar );
        gNt = mix( gNt, gNt * 0.55 + ( gFs.rg * 2.0 - 1.0 ) * 0.75, gFar );

        // ------------------------------------------------------------- cliff
        float gSlope = 1.0 - gN.y;
        float gRockW = smoothstep( 0.115, 0.30, gSlope + ( gMid.g - 0.5 ) * 0.16 + ( gLow.r - 0.5 ) * 0.09 - gb.x * step( abs( gi0 - 5.0 ), 0.1 ) );
        gRockW = clamp( gRockW + ( gRockW * ( 1.0 - gRockW ) ) * 2.4 * ( 0.52 - gH ), 0.0, 1.0 );
        vec3 gRn = vec3( 0.0 );
        if ( gRockW > 0.002 ) {
          vec3 bw = pow( abs( gN ), vec3( 6.0 ) ); bw /= bw.x + bw.y + bw.z;
          vec3 q = gP * uRockTile, qf = gP * 0.0235;
          vec4 ax = texture( uGA, vec3( q.zy, 8.0 ) ), ay = texture( uGA, vec3( q.xz, 8.0 ) ), az = texture( uGA, vec3( q.xy, 8.0 ) );
          vec4 sx = texture( uGS, vec3( q.zy, 8.0 ) ), sy = texture( uGS, vec3( q.xz, 8.0 ) ), sz = texture( uGS, vec3( q.xy, 8.0 ) );
          vec4 fx = texture( uGA, vec3( qf.zy, 8.0 ) ), fy = texture( uGA, vec3( qf.xz, 8.0 ) ), fz = texture( uGA, vec3( qf.xy, 8.0 ) );
          vec4 ux = texture( uGS, vec3( qf.zy, 8.0 ) ), uy = texture( uGS, vec3( qf.xz, 8.0 ) ), uz = texture( uGS, vec3( qf.xy, 8.0 ) );
          vec4 ra = ax * bw.x + ay * bw.y + az * bw.z, rf = fx * bw.x + fy * bw.y + fz * bw.z;
          vec4 rs = sx * bw.x + sy * bw.y + sz * bw.z, uf = ux * bw.x + uy * bw.y + uz * bw.z;
          vec2 nx = ( sx.rg - 0.5 ) * 2.0 + ( ux.rg - 0.5 ) * 2.6, ny = ( sy.rg - 0.5 ) * 2.0 + ( uy.rg - 0.5 ) * 2.6, nz = ( sz.rg - 0.5 ) * 2.0 + ( uz.rg - 0.5 ) * 2.6;
          gRn = vec3( 0.0, nx.y, nx.x ) * bw.x + vec3( ny.x, 0.0, ny.y ) * bw.y + vec3( nz.x, nz.y, 0.0 ) * bw.z;
          vec3 st = strata( gP, gMid );
          vec3 rc = gLin( st ) * ( 0.40 + 0.95 * dot( gLin( ra.rgb ), vec3( 0.4 ) ) * 2.2 ) * ( 0.45 + 0.80 * rf.a );
          // Dust settles on every ledge.
          float ledge = smoothstep( 0.25, 0.85, gN.y + gRn.y * 0.35 + rf.a * 0.2 );
          rc = mix( rc, gC * 0.92, ledge * 0.38 );
          gC = mix( gC, rc, gRockW );
          gR = mix( gR, rs.b, gRockW );
          gAO = mix( gAO, rs.a * mix( 1.0, uf.a, 0.6 ), gRockW );
        }

        // Regional tint, three incommensurate scales.
        gC *= 0.80 + 0.40 * mix( gMac.r, gMid.r, 0.45 );
        gC *= mix( vec3( 1.0 ), vec3( 1.12, 0.985, 0.86 ), clamp( ( gMac.b - 0.35 ) * 1.3, 0.0, 1.0 ) );
        diffuseColor = vec4( gC, 1.0 );
      `)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= mix( vec3( 1.0 ), vColor.rgb, 0.35 );')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( gR, 0.05, 1.0 );')
      .replace('#include <normal_fragment_maps>', /* glsl */`
        {
          vec3 flatN = normalize( gN + vec3( gNt.x, 0.0, gNt.y ) * uNormalGain );
          vec3 rockN = normalize( gN + gRn * 0.95 );
          vec3 wn = normalize( mix( flatN, rockN, gRockW ) );
          normal = normalize( ( viewMatrix * vec4( wn, 0.0 ) ).xyz );
        }
      `)
      .replace('#include <aomap_fragment>', /* glsl */`
        reflectedLight.indirectDiffuse *= gAO;
        reflectedLight.indirectSpecular *= gAO;
        reflectedLight.directDiffuse *= mix( 1.0, gAO, 0.35 );
      `);
  };
  mat.customProgramCacheKey = () => 'atomfall-terrain-v4';
  return mat;
}

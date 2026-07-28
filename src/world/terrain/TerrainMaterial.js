import * as THREE from 'three';
import { defaultLayerPalette } from './SplatMaps.js';
import { HM_HALF } from './HeightField.js';

/**
 * The ground shader.
 *
 * Built by extending `MeshStandardMaterial` through `onBeforeCompile`, so the
 * terrain keeps three's real PBR lighting, shadow reception, IBL and fog — we
 * only replace how albedo, roughness and the normal are produced.
 *
 * What it does that a plain splat shader does not:
 *
 *  - **Triplanar projection.** Cliff faces get correctly-oriented detail
 *    instead of vertically-smeared top-down UVs.
 *  - **Height-map blending.** Layers are blended by `max(weight + layerHeight)`
 *    with a narrow depth window, so gravel interlocks into the gaps between
 *    mud slabs instead of cross-dissolving with it. This is the single biggest
 *    contributor to ground that looks like ground.
 *  - **Three detail scales + a map-sized macro field.** Fine (0.6/m), mid
 *    (0.12/m) and coarse (0.02/m) plus a non-repeating macro texture stretched
 *    over the whole 1600 m map. No scale is dominant, so the eye finds no tile.
 *  - **Derivative bump.** The blended layer height drives a screen-space
 *    gradient normal perturbation — cracks and pebbles catch the low sun.
 *  - **Distance fade.** Fine detail and bump fade out past ~90 m, which kills
 *    specular shimmer on distant slopes and buys back fill rate.
 */

export const MATERIAL_TUNING = {
  // Repeats per metre. The fine octave deliberately covers 2.5 m per tile, not
  // 1.6 m: pushed any finer, its texels fall below a pixel at walking distance
  // and mip filtering cannot save it from stippling.
  fineScale: 0.40,
  midScale: 0.105,
  coarseScale: 0.0205,
  blendSharp: 0.26,       // how strongly layer height biases the blend
  blendDepth: 0.34,       // width of the transition band; must exceed the
                          // per-pixel swing of the blend height or the ground
                          // dithers instead of interlocking
  bumpScale: 0.45,
  fadeNear: 14,
  fadeFar: 58,
  macroScale: 1 / (HM_HALF * 2),
  // How hard the 200 m macro field pushes on layer *weights*. Brightness
  // modulation alone never changes which surface you are looking at, so the
  // ground had no patch structure at all; this is what gives it one.
  macroBias: 0.30,
};

export function createTerrainMaterial({ splat0, splat1, detail, detailB, macro, anisotropy = 4 }) {
  const palette = defaultLayerPalette();

  detail.anisotropy = anisotropy;
  if (detailB) detailB.anisotropy = anisotropy;

  const uniforms = {
    uSplat0: { value: splat0 },
    uSplat1: { value: splat1 },
    uDetail: { value: detail },
    uDetailB: { value: detailB ?? detail },
    uMacro: { value: macro },
    uLayerA: { value: palette.map((p) => new THREE.Vector3(p.a.r, p.a.g, p.a.b)) },
    uLayerB: { value: palette.map((p) => new THREE.Vector3(p.b.r, p.b.g, p.b.b)) },
    uLayerP: { value: palette.map((p) => new THREE.Vector4(p.rough, p.scale, p.macro, 0)) },
    uLayerMix: { value: palette.map((p) => new THREE.Vector4(...p.mix)) },
    uMapHalf: { value: HM_HALF },
    uFineScale: { value: MATERIAL_TUNING.fineScale },
    uMidScale: { value: MATERIAL_TUNING.midScale },
    uCoarseScale: { value: MATERIAL_TUNING.coarseScale },
    uBlendSharp: { value: MATERIAL_TUNING.blendSharp },
    uBlendDepth: { value: MATERIAL_TUNING.blendDepth },
    uBumpScale: { value: MATERIAL_TUNING.bumpScale },
    uFade: { value: new THREE.Vector2(MATERIAL_TUNING.fadeNear, MATERIAL_TUNING.fadeFar) },
    uMacroScale: { value: MATERIAL_TUNING.macroScale },
    uMacroBias: { value: MATERIAL_TUNING.macroBias },
  };

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1.0,
    metalness: 0.0,
    vertexColors: true,
    dithering: true,
  });
  mat.name = 'world:terrain';
  mat.userData.uniforms = uniforms;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    // ------------------------------------------------------------- vertex
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */`
        #include <common>
        varying vec3 vWPos;
        varying vec3 vWNrm;
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */`
        #include <begin_vertex>
        vWPos = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
        vWNrm = normalize( mat3( modelMatrix ) * objectNormal );
        `
      );

    // ----------------------------------------------------------- fragment
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */`
        #include <common>
        varying vec3 vWPos;
        varying vec3 vWNrm;

        uniform sampler2D uSplat0;
        uniform sampler2D uSplat1;
        uniform sampler2D uDetail;
        uniform sampler2D uDetailB;
        uniform sampler2D uMacro;
        uniform vec3  uLayerA[8];
        uniform vec3  uLayerB[8];
        uniform vec4  uLayerP[8];
        uniform vec4  uLayerMix[8];
        uniform float uMapHalf;
        uniform float uFineScale;
        uniform float uMidScale;
        uniform float uCoarseScale;
        uniform float uBlendSharp;
        uniform float uBlendDepth;
        uniform float uBumpScale;
        uniform vec2  uFade;
        uniform float uMacroScale;
        uniform float uMacroBias;

        vec4 wTriplanar( sampler2D t, vec3 p, float s, vec3 b ) {
          return texture2D( t, p.zy * s ) * b.x
               + texture2D( t, p.xz * s ) * b.y
               + texture2D( t, p.xy * s ) * b.z;
        }
        `
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */`
        vec3 gWP = vWPos;
        vec2 gSuv = ( gWP.xz + uMapHalf ) / ( uMapHalf * 2.0 );

        vec4 gS0 = texture2D( uSplat0, gSuv );
        vec4 gS1 = texture2D( uSplat1, gSuv );
        float gW[8];
        gW[0] = gS0.r; gW[1] = gS0.g; gW[2] = gS0.b; gW[3] = gS0.a;
        gW[4] = gS1.r; gW[5] = gS1.g; gW[6] = gS1.b; gW[7] = gS1.a;

        // Triplanar blend weights, biased hard toward the dominant axis so flat
        // ground pays almost nothing for the other two projections.
        vec3 gBl = abs( vWNrm );
        gBl = pow( gBl, vec3( 5.0 ) );
        gBl /= max( 1e-4, gBl.x + gBl.y + gBl.z );

        float gDist = length( gWP - cameraPosition );
        float gDetFade = 1.0 - smoothstep( uFade.x, uFade.y, gDist );

        // The mid octave comes from a *second* tile with incommensurate Worley
        // cells. Three zooms of one texture are perfectly correlated: they add
        // contrast, never shape, and the ground reads as wallpaper.
        vec4 gDF = wTriplanar( uDetail, gWP, uFineScale, gBl );
        vec4 gDM = wTriplanar( uDetailB, gWP, uMidScale, gBl );
        vec4 gDC = texture2D( uDetailB, gWP.xz * uCoarseScale );
        vec4 gMacro = texture2D( uMacro, gWP.xz * uMacroScale + 0.5 );

        // Fine octave dissolves into the mid octave with distance.
        gDF = mix( gDM, gDF, gDetFade );

        // Screen-space derivatives are taken here, in straight-line code
        // before any loop. Taking them after the blend loop is formally
        // undefined on D3D (warning X3595) and is a candidate for the
        // vertical smearing seen in review.
        vec3 gDpx = dFdx( gWP );
        vec3 gDpy = dFdy( gWP );
        float gRelief = dot( gDF, vec4( 0.34, 0.34, 0.28, 0.04 ) );
        float gRdx = dFdx( gRelief );
        float gRdy = dFdy( gRelief );

        // Two heights per layer, and they do different jobs.
        //
        //   gBH  the *blend* height, taken from the mid and coarse octaves
        //        only. Blending on the fine octave would flip the winning
        //        layer from pixel to pixel and dither the ground into static;
        //        the transition has to wander at the decimetre scale, not the
        //        texel scale.
        //   gH   the *shading* height, which carries the fine octave and is
        //        what drives within-layer colour, roughness and the bump.
        // Three heights per layer, each with a different job. Getting these
        // mixed up is what turns ground into television static:
        //
        //   gBH  BLEND height — mid and coarse octaves only. Deciding which
        //        layer wins on a per-texel signal makes the winner flip from
        //        pixel to pixel, which is exactly the salt-and-pepper failure.
        //        The boundary has to wander at the decimetre scale.
        //   gCH  COLOUR height — same coarse signal, so within-layer colour
        //        variation is patchy rather than speckled.
        //   gH   SHADING height — carries the fine octave, at low amplitude
        //        and faded out with distance. Only roughness and the
        //        derivative bump read it, and both are attenuated too.
        float gH[8];
        float gV[8];
        float gC[8];
        float gMax = -1e9;
        for ( int i = 0; i < 8; i ++ ) {
          vec4 mw = uLayerMix[ i ];
          float mnorm = max( 0.001, mw.x + mw.y + mw.z + mw.w );
          float hMid = dot( gDM, mw ) / mnorm;
          float hFine = dot( gDF, mw ) / mnorm;
          // Coarse mottle drifts the boundary at the ten-metre scale so blend
          // seams never follow the splat texel grid.
          float gBH = mix( hMid, hMid * ( 0.62 + 0.8 * gDC.a ), 0.5 );
          gC[ i ] = gBH;
          gH[ i ] = mix( hMid, hFine, 0.45 * gDetFade );
          // Macro noise biases the *weight*, not just the brightness, so a
          // 200 m patch flips which surface wins instead of merely dimming it.
          float macroSel = ( i < 4 ? gMacro.r : gMacro.g ) - 0.5;
          float v = gW[ i ] + gBH * uBlendSharp
            + macroSel * uMacroBias * uLayerP[ i ].z * step( 0.004, gW[ i ] );
          gV[ i ] = v;
          gMax = max( gMax, v );
        }

        float gThr = gMax - uBlendDepth;
        float gTot = 0.0;
        vec3 gAlbedo = vec3( 0.0 );
        float gRough = 0.0;
        float gBumpStrength = 0.0;
        for ( int i = 0; i < 8; i ++ ) {
          float b = max( gV[ i ] - gThr, 0.0 );
          gTot += b;
          vec3 col = mix( uLayerA[ i ], uLayerB[ i ], smoothstep( 0.24, 0.80, gC[ i ] ) );
          gAlbedo += col * b;
          gRough += uLayerP[ i ].x * b;
          gBumpStrength += uLayerP[ i ].z * b;
        }
        float gInv = 1.0 / max( 1e-5, gTot );
        gAlbedo *= gInv;
        gRough *= gInv;
        gBumpStrength *= gInv;

        // Macro variation: three scales of tint drift so no hillside repeats.
        // All of it is low frequency; the fine octave contributes a few per
        // cent at arm's length and nothing at all past the fade distance.
        float gMv = gMacro.r * 0.6 + gMacro.g * 0.4;
        float gFineNeutral = mix( 0.5, gDF.r, gDetFade );
        gAlbedo *= 0.86 + 0.28 * gMv;
        gAlbedo *= 0.94 + 0.12 * gDC.a;
        gAlbedo *= 0.97 + 0.06 * gFineNeutral;
        gAlbedo *= mix( vec3( 1.0 ), vec3( 1.07, 1.00, 0.90 ), ( gMacro.b - 0.35 ) * 0.9 );

        diffuseColor = vec4( gAlbedo, opacity );
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */`
        // Multiply by the shading relief so crack floors read glossier than the
        // slab tops that shed the dust — a flat roughness is a flat surface.
        float roughnessFactor = clamp( gRough * ( 0.74 + 0.44 * gFineNeutral ), 0.06, 1.0 );
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */`
        {
          // Derivatives were taken in straight-line code above; only the
          // strength is layer-dependent, and that is a plain multiply.
          vec3 r1 = cross( gDpy, normal );
          vec3 r2 = cross( normal, gDpx );
          float det = dot( gDpx, r1 );
          vec3 grad = sign( det ) * ( gRdx * r1 + gRdy * r2 );
          float k = uBumpScale * gDetFade * ( 0.5 + gBumpStrength );
          normal = normalize( abs( det ) * normal - k * grad );
        }
        `
      );

    mat.userData.shader = shader;
  };

  // Distinct cache key so three does not share a program with other standard
  // materials that happen to have the same defines.
  mat.customProgramCacheKey = () => 'atomfall-terrain-v1';

  return mat;
}

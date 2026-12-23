import * as THREE from 'three';

/**
 * Three-cascade sun shadows with contact-hardening penumbrae.
 *
 * Three.js has no notion of a cascade: N shadow-casting directional lights are
 * N suns. This module patches the two shader chunks involved so that *exactly
 * three* shadowed directional lights in a scene are read as one sun with three
 * nested shadow maps. It keys on `NUM_DIR_LIGHT_SHADOWS == 3`, so every stock
 * and `onBeforeCompile` material picks it up with no per-material setup, and a
 * scene with any other light arrangement (the viewmodel scene, the ARMLINK
 * preview) still compiles the original loop.
 *
 * Cascade choice is by containment, not by depth split: a fragment uses the
 * finest map it falls inside. The per-pixel kernel rotation advances every
 * frame through `shadowRadius` of cascade 0 — an existing uniform nothing else
 * reads — and TAA resolves the rotating noise into a smooth penumbra.
 */

let _patched = false;

export function installCascadeShaderPatch() {
  if (_patched) return;
  _patched = true;

  const helpers = /* glsl */`
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 3
    float csmIgn( vec2 p ) { return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }

    // worldTexel: metres per texel; range: metres of depth in the map.
    float csmSample( sampler2D map, vec3 c, float texel, float extent, float range, float phase ) {
      const float GA = 2.39996323;
      // Blocker search: how far in front of us is whatever is in the way?
      float blockers = 0.0, sumD = 0.0;
      float searchUv = max( 0.22 / extent, texel * 1.5 );
      for ( int i = 0; i < CSM_BLOCKERS; i ++ ) {
        float fi = float( i ) + 0.5;
        float r = sqrt( fi / float( CSM_BLOCKERS ) );
        float a = fi * GA + phase;
        float d = unpackRGBAToDepth( textureLod( map, c.xy + vec2( cos( a ), sin( a ) ) * r * searchUv, 0.0 ) );
        if ( d < c.z ) { blockers += 1.0; sumD += d; }
      }
      if ( blockers < 0.5 ) return 1.0;
      float gap = ( c.z - sumD / blockers ) * range;
      // The sun subtends half a degree; pushed to ~1.6 deg because dusty air
      // scatters the edge and a hard line reads as a rendering artefact.
      float pen = clamp( gap * 0.028, 0.0, 0.55 ) / extent;
      pen = clamp( pen, texel * 1.1, searchUv * 2.4 );
      float lit = 0.0;
      for ( int i = 0; i < CSM_TAPS; i ++ ) {
        float fi = float( i ) + 0.5;
        float r = sqrt( fi / float( CSM_TAPS ) );
        float a = fi * GA + phase * 1.7;
        lit += step( c.z, unpackRGBAToDepth( textureLod( map, c.xy + vec2( cos( a ), sin( a ) ) * r * pen, 0.0 ) ) );
      }
      return lit / float( CSM_TAPS );
    }

    bool csmInside( vec3 c, float m ) {
      return all( greaterThan( c.xy, vec2( m ) ) ) && all( lessThan( c.xy, vec2( 1.0 - m ) ) ) && c.z < 1.0 && c.z > 0.0;
    }

    float csmShadow() {
      float phase = csmIgn( gl_FragCoord.xy + 5.588238 * directionalLightShadows[ 0 ].shadowRadius ) * 6.2831853;
      float dith = csmIgn( gl_FragCoord.yx + 3.17 * directionalLightShadows[ 0 ].shadowRadius ) * 0.05;
      vec3 c0 = vDirectionalShadowCoord[ 0 ].xyz;
      vec3 c1 = vDirectionalShadowCoord[ 1 ].xyz;
      vec3 c2 = vDirectionalShadowCoord[ 2 ].xyz;
      c0.z += directionalLightShadows[ 0 ].shadowBias;
      c1.z += directionalLightShadows[ 1 ].shadowBias;
      c2.z += directionalLightShadows[ 2 ].shadowBias;
      if ( csmInside( c0, 0.015 + dith ) )
        return csmSample( directionalShadowMap[ 0 ], c0, 1.0 / directionalLightShadows[ 0 ].shadowMapSize.x, CSM_E0, CSM_RANGE, phase );
      if ( csmInside( c1, 0.015 + dith ) )
        return csmSample( directionalShadowMap[ 1 ], c1, 1.0 / directionalLightShadows[ 1 ].shadowMapSize.x, CSM_E1, CSM_RANGE, phase );
      if ( csmInside( c2, 0.01 ) ) {
        float s = csmSample( directionalShadowMap[ 2 ], c2, 1.0 / directionalLightShadows[ 2 ].shadowMapSize.x, CSM_E2, CSM_RANGE, phase );
        vec2 e = abs( c2.xy - 0.5 ) * 2.0;
        return mix( s, 1.0, smoothstep( 0.86, 0.99, max( e.x, e.y ) ) );
      }
      return 1.0;
    }
  #endif
  `;

  const E = CASCADES.map((c) => (c.extent * 2).toFixed(1));
  const defs = `
  #define CSM_E0 ${E[0]}
  #define CSM_E1 ${E[1]}
  #define CSM_E2 ${E[2]}
  #define CSM_RANGE ${DEPTH_RANGE.toFixed(1)}
  #ifndef CSM_BLOCKERS
    #define CSM_BLOCKERS 6
    #define CSM_TAPS 9
  #endif
  `;
  THREE.ShaderChunk.shadowmap_pars_fragment += defs + helpers;

  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const start = chunk.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const endMark = '#pragma unroll_loop_end';
  const end = chunk.indexOf('#endif', chunk.indexOf(endMark, start)) + '#endif'.length;
  if (start < 0 || end < start) {
    console.warn('[render] three.js light chunk changed shape; cascades disabled');
    return;
  }
  const original = chunk.slice(start, end);
  const patched = /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS == 3
  {
    DirectionalLight directionalLight = directionalLights[ 0 ];
    getDirectionalLightInfo( directionalLight, directLight );
    float csmLit = receiveShadow ? csmShadow() : 1.0;
    directLight.color *= csmLit;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
  }
#else
${original}
#endif`;
  THREE.ShaderChunk.lights_fragment_begin = chunk.slice(0, start) + patched + chunk.slice(end);
}

/** Half-width in metres, how far ahead of the eye to push it, refresh period. */
const CASCADES = [
  { extent: 13, push: 0.70, every: 1, normalBias: 0.012 },
  { extent: 58, push: 0.72, every: 2, normalBias: 0.045 },
  { extent: 290, push: 0.62, every: 7, normalBias: 0.22 },
];
const LIGHT_STANDOFF = 420;
const DEPTH_RANGE = 900;

export class ShadowCascades {
  constructor(scene) {
    installCascadeShaderPatch();
    this.scene = scene;
    this.lights = [];
    this.frame = 0;
    this._fwd = new THREE.Vector3();
    this._c = new THREE.Vector3();
    this._r = new THREE.Vector3();
    this._u = new THREE.Vector3();
    this._lastDir = new THREE.Vector3();
    for (let i = 0; i < 3; i++) {
      const C = CASCADES[i];
      const l = new THREE.DirectionalLight(0xffffff, 1);
      l.name = `atomfall.sun.cascade${i}`;
      l.castShadow = true;
      const s = l.shadow;
      s.mapSize.set(2048, 2048);
      s.camera.near = 0;
      s.camera.far = DEPTH_RANGE;
      s.camera.left = s.camera.bottom = -C.extent;
      s.camera.right = s.camera.top = C.extent;
      s.camera.updateProjectionMatrix();
      s.bias = [-0.00006, -0.00016, -0.0007][i];
      s.normalBias = C.normalBias;
      s.autoUpdate = false;
      s.needsUpdate = true;
      scene.add(l, l.target);
      this.lights.push(l);
    }
  }

  setQuality(level) {
    const size = level === 'low' ? 1024 : 2048;
    for (const l of this.lights) {
      if (l.shadow.mapSize.x === size) continue;
      l.shadow.mapSize.set(size, size);
      l.shadow.map?.dispose();
      l.shadow.map = null;
      l.shadow.needsUpdate = true;
    }
    this._stride = level === 'low' ? 2 : 1;
  }

  /** Fit each cascade ahead of the eye, snapped to its own texel grid. */
  update(camera, dir, color, intensity, groundY) {
    this.frame++;
    const turned = this._lastDir.dot(dir) < 0.99995;
    if (turned) this._lastDir.copy(dir);
    camera.getWorldDirection(this._fwd);
    this._fwd.y = 0;
    if (this._fwd.lengthSq() < 1e-4) this._fwd.set(0, 0, -1);
    this._fwd.normalize();

    // Basis of the light plane, for snapping.
    this._r.set(0, 1, 0).cross(dir).normalize();
    this._u.copy(dir).cross(this._r).normalize();

    for (let i = 0; i < 3; i++) {
      const l = this.lights[i];
      const C = CASCADES[i];
      l.color.copy(color);
      l.intensity = intensity;

      const due = turned || l.shadow.needsUpdate
        || this.frame % (C.every * (this._stride ?? 1)) === i % C.every
        || this._c.copy(camera.position).distanceToSquared(l.userData.at ?? ZERO) > (C.extent * 0.4) ** 2;
      if (due) {
        const c = this._c.copy(camera.position).addScaledVector(this._fwd, C.extent * C.push);
        if (i === 2 && Number.isFinite(groundY)) c.y = groundY;
        const texel = (C.extent * 2) / l.shadow.mapSize.x;
        const a = c.dot(this._r), b = c.dot(this._u);
        c.addScaledVector(this._r, Math.round(a / texel) * texel - a);
        c.addScaledVector(this._u, Math.round(b / texel) * texel - b);
        l.target.position.copy(c);
        l.position.copy(c).addScaledVector(dir, LIGHT_STANDOFF);
        l.target.updateMatrixWorld();
        l.updateMatrixWorld();
        l.shadow.needsUpdate = true;
        (l.userData.at ??= new THREE.Vector3()).copy(camera.position);
      }
      // Direction must agree across cascades even on frames a map is stale.
      if (!due) {
        l.position.copy(l.target.position).addScaledVector(dir, LIGHT_STANDOFF);
        l.updateMatrixWorld();
      }
    }
    // Smuggled frame index — see the header comment.
    this.lights[0].shadow.radius = this.frame % 64;
  }

  dispose() {
    for (const l of this.lights) {
      l.shadow.dispose?.();
      l.removeFromParent();
      l.target.removeFromParent();
    }
  }
}
const ZERO = new THREE.Vector3(1e9, 0, 0);

import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FS_VERT, GLSL_HASH } from '../shaders/Common.js';

/**
 * Screen-space volumetric light shafts.
 *
 * Radial march outward from the sun's projected screen position, accumulating
 * only where the depth buffer says nothing is in the way. Because the mask is
 * the real depth buffer, shafts break correctly around a ruin's silhouette
 * instead of glowing through it — which is the difference between "god rays"
 * and "a radial blur filter".
 *
 * The march runs at quarter resolution (shafts are low-frequency, nobody can
 * tell) and composites additively at full res with a small tent upsample.
 */
export class GodRayPass extends Pass {
  constructor(depthTexture) {
    super();
    this.needsSwap = true;

    this._w = 1;
    this._h = 1;
    this._scale = 0.25;

    this.params = {
      density: 0.86,     // how far along the ray the march reaches
      decay: 0.962,      // per-sample attenuation
      weight: 0.72,      // per-sample gain
      exposure: 0.46,    // final multiplier
      falloff: 2.1,      // radial falloff away from the sun
      radius: 1.45,      // screen radius over which shafts are allowed at all
      dust: 1.0,         // weather multiplier
    };

    this._rayRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });
    this._rayRT.texture.name = 'atomfall.godrays';

    this._rayMat = new THREE.ShaderMaterial({
      name: 'AtomfallGodRayMarch',
      defines: { RAY_SAMPLES: 40 },
      uniforms: {
        tDepth: { value: depthTexture },
        uSunScreen: { value: new THREE.Vector2(0.5, 0.5) },
        uVisible: { value: 0.0 },
        uDensity: { value: 0.86 },
        uDecay: { value: 0.962 },
        uWeight: { value: 0.72 },
        uFalloff: { value: 2.1 },
        uRadius: { value: 1.45 },
        uAspect: { value: 1.0 },
        uTime: { value: 0 },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tDepth;
        uniform vec2  uSunScreen;
        uniform float uVisible;
        uniform float uDensity;
        uniform float uDecay;
        uniform float uWeight;
        uniform float uFalloff;
        uniform float uRadius;
        uniform float uAspect;
        uniform float uTime;
        ${GLSL_HASH}

        void main() {
          if (uVisible <= 0.001) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

          vec2 toSun = vUv - uSunScreen;
          // Aspect-correct radius so shafts stay circular on a wide screen.
          float r0 = length(toSun * vec2(uAspect, 1.0));
          if (r0 > uRadius) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }

          vec2 delta = toSun * (uDensity / float(RAY_SAMPLES));
          // Jitter the start so the march doesn't band into visible rings.
          float j = ign(gl_FragCoord.xy + fract(uTime) * 37.0);
          vec2 p = vUv - delta * j;

          float illum = 1.0;
          float acc = 0.0;

          for (int i = 0; i < RAY_SAMPLES; i++) {
            p -= delta;
            vec2 sp = clamp(p, vec2(0.0), vec2(1.0));
            float d = texture2D(tDepth, sp).x;
            float sky = step(0.99999, d);
            float rr = length((sp - uSunScreen) * vec2(uAspect, 1.0));
            acc += sky * exp(-rr * uFalloff) * illum * uWeight;
            illum *= uDecay;
          }

          acc /= float(RAY_SAMPLES);
          acc *= smoothstep(uRadius, uRadius * 0.25, r0);
          gl_FragColor = vec4(acc * uVisible, 0.0, 0.0, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this._compMat = new THREE.ShaderMaterial({
      name: 'AtomfallGodRayComposite',
      uniforms: {
        tDiffuse: { value: null },
        tRays: { value: this._rayRT.texture },
        uTexel: { value: new THREE.Vector2() },
        uColor: { value: new THREE.Color(1.0, 0.82, 0.58) },
        uExposure: { value: 0.46 },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform sampler2D tRays;
        uniform vec2  uTexel;
        uniform vec3  uColor;
        uniform float uExposure;

        void main() {
          vec3 base = texture2D(tDiffuse, vUv).rgb;
          // 5-tap tent upsample — quarter-res shafts alias badly without it.
          float r = texture2D(tRays, vUv).r * 0.36;
          r += texture2D(tRays, vUv + vec2( uTexel.x,  uTexel.y)).r * 0.16;
          r += texture2D(tRays, vUv + vec2(-uTexel.x,  uTexel.y)).r * 0.16;
          r += texture2D(tRays, vUv + vec2( uTexel.x, -uTexel.y)).r * 0.16;
          r += texture2D(tRays, vUv + vec2(-uTexel.x, -uTexel.y)).r * 0.16;
          gl_FragColor = vec4(base + uColor * r * uExposure, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this._fsQuad = new FullScreenQuad(this._rayMat);
    this._sunView = new THREE.Vector3();
    this._camDir = new THREE.Vector3();

    /** Shaft tint — drive this from the sun's colour. */
    this.rayColor = this._compMat.uniforms.uColor.value;
  }

  setDepthTexture(t) { this._rayMat.uniforms.tDepth.value = t; }

  /** 24 taps on medium, 40 on high. */
  setSamples(n) {
    if (this._rayMat.defines.RAY_SAMPLES === n) return;
    this._rayMat.defines.RAY_SAMPLES = n;
    this._rayMat.needsUpdate = true;
  }

  /**
   * Projects the sun and decides how much of the effect is allowed this frame.
   * `sunDirection` is world space, pointing from the scene toward the sun.
   */
  updateSun(camera, sunDirection, strength) {
    const u = this._rayMat.uniforms;
    camera.getWorldDirection(this._camDir);
    const facing = this._camDir.dot(sunDirection);

    this._sunView.copy(sunDirection).multiplyScalar(1000).add(camera.position);
    this._sunView.project(camera);

    const behind = facing <= 0.02;
    const sx = this._sunView.x * 0.5 + 0.5;
    const sy = this._sunView.y * 0.5 + 0.5;
    u.uSunScreen.value.set(sx, sy);

    if (behind || strength <= 0) {
      u.uVisible.value = 0;
      return;
    }
    // Fade out as the sun leaves the frame — a shaft anchored to an off-screen
    // point that snaps off at the edge is the classic screen-space tell.
    const edge = Math.max(Math.abs(sx - 0.5), Math.abs(sy - 0.5));
    const onScreen = 1 - Math.min(1, Math.max(0, (edge - 0.5) / 0.55));
    u.uVisible.value = strength * onScreen * onScreen;
  }

  get active() { return this._rayMat.uniforms.uVisible.value > 0.001; }

  syncParams() {
    const p = this.params;
    const u = this._rayMat.uniforms;
    u.uDensity.value = p.density;
    u.uDecay.value = p.decay;
    u.uWeight.value = p.weight;
    u.uFalloff.value = p.falloff;
    u.uRadius.value = p.radius;
    this._compMat.uniforms.uExposure.value = p.exposure * p.dust;
  }

  setSize(width, height) {
    this._w = Math.max(1, Math.floor(width));
    this._h = Math.max(1, Math.floor(height));
    const rw = Math.max(1, Math.floor(this._w * this._scale));
    const rh = Math.max(1, Math.floor(this._h * this._scale));
    this._rayRT.setSize(rw, rh);
    this._compMat.uniforms.uTexel.value.set(1 / rw, 1 / rh);
    this._rayMat.uniforms.uAspect.value = this._w / this._h;
  }

  render(renderer, writeBuffer, readBuffer, deltaTime) {
    this.syncParams();
    this._rayMat.uniforms.uTime.value += deltaTime;

    renderer.setRenderTarget(this._rayRT);
    this._fsQuad.material = this._rayMat;
    this._fsQuad.render(renderer);

    this._compMat.uniforms.tDiffuse.value = readBuffer.texture;
    this._fsQuad.material = this._compMat;
    if (this.renderToScreen) renderer.setRenderTarget(null);
    else renderer.setRenderTarget(writeBuffer);
    this._fsQuad.render(renderer);
  }

  dispose() {
    this._rayRT.dispose();
    this._rayMat.dispose();
    this._compMat.dispose();
  }
}

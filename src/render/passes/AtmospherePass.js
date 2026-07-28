import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FS_VERT, GLSL_HASH, GLSL_COLOR, GLSL_DEPTH } from '../shaders/Common.js';
import { GLSL_SKY, GLSL_SKY_UNIFORMS } from '../shaders/SkyCommon.js';

/**
 * Pass 1 of the chain. Owns three jobs that all want the same depth buffer, so
 * they share one:
 *
 *   1. Renders the world into a private HDR target with a real depth texture
 *      attached. (This replaces `RenderPass` — attaching a depth texture to the
 *      composer's ping-pong buffers is unsafe, since later fullscreen quads
 *      happily write depth 0 all over it.)
 *   2. Normal-oriented screen-space AO at half resolution with a depth-aware
 *      blur. Applied weighted by pixel brightness so it darkens crevices
 *      instead of smearing grey over lit surfaces.
 *   3. Aerial perspective: analytic height fog whose in-scattered colour is
 *      `skyRadiance(viewRay)` — the *same* function the sky dome uses. Distance
 *      therefore lifts toward the sky behind it and desaturates, rather than
 *      fading to a flat fog colour and building a wall.
 *
 * Exposes `.depthTexture` and `.sceneTexture` for the god-ray pass downstream.
 */
export class AtmospherePass extends Pass {
  constructor(scene, camera, skyUniforms) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.needsSwap = true;

    this.aoEnabled = true;
    this._w = 1;
    this._h = 1;

    /**
     * Optional hook run immediately after the world is rendered into the
     * private colour+depth target and *before* AO and aerial perspective are
     * resolved. RENDER points this at `Engine.drawViewmodel()`, which clears
     * depth and draws `viewScene`/`viewCamera` into whatever target is
     * currently bound — so the first-person weapon lands in the same buffer as
     * the world and receives AO, aerial perspective, bloom, grade and every
     * screen effect instead of being pasted on afterwards.
     *
     * The depth clear inside `drawViewmodel` is what preserves the
     * barrel-never-clips-a-wall guarantee.
     * @type {?() => void}
     */
    this.onSceneRendered = null;

    // ---- shared camera uniforms (same objects in every material) -----------
    this.cam = {
      uProjectionInverse: { value: new THREE.Matrix4() },
      uCameraMatrixWorld: { value: new THREE.Matrix4() },
      uCameraPosition: { value: new THREE.Vector3() },
      uCameraNear: { value: 0.1 },
      uCameraFar: { value: 1000 },
    };

    /** Tuning knobs, surfaced on the render service. */
    this.params = {
      aoRadius: 1.35,
      aoBias: 0.045,
      aoIntensity: 1.0,
      aoPower: 1.5,
      aoStrength: 0.62,
      fogDensity: 0.0135,
      fogHeight: 165.0,
      fogBase: 0.0,
      fogMax: 0.92,
      fogStart: 14.0,
      aerialGain: 1.0,
      desatPerMeter: 0.00042,
      desatMax: 0.58,
    };

    // ---- render targets ---------------------------------------------------
    this._depth = new THREE.DepthTexture(1, 1);
    this._depth.type = THREE.UnsignedIntType;
    this._depth.minFilter = THREE.NearestFilter;
    this._depth.magFilter = THREE.NearestFilter;
    this._depth.name = 'atomfall.sceneDepth';

    this._sceneRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      depthTexture: this._depth,
    });
    this._sceneRT.texture.name = 'atomfall.scene';

    const aoOpts = {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this._aoRT = new THREE.WebGLRenderTarget(1, 1, aoOpts);
    this._aoBlurRT = new THREE.WebGLRenderTarget(1, 1, aoOpts);

    // ---- materials --------------------------------------------------------
    this._aoMat = new THREE.ShaderMaterial({
      name: 'AtomfallAO',
      defines: { AO_SAMPLES: 12 },
      uniforms: {
        ...this.cam,
        tDepth: { value: this._depth },
        uTexel: { value: new THREE.Vector2() },
        uFullTexel: { value: new THREE.Vector2() },
        uProjScale: { value: new THREE.Vector2(1, 1) },
        uRadius: { value: 1.35 },
        uBias: { value: 0.045 },
        uIntensity: { value: 1.0 },
        uPower: { value: 1.5 },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tDepth;
        uniform vec2  uTexel;
        uniform vec2  uFullTexel;
        uniform vec2  uProjScale;
        uniform float uRadius;
        uniform float uBias;
        uniform float uIntensity;
        uniform float uPower;
        ${GLSL_DEPTH}
        ${GLSL_HASH}

        float rawDepth(vec2 uv) { return texture2D(tDepth, uv).x; }

        void main() {
          float d = rawDepth(vUv);
          if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }

          vec3 P = viewPosFromDepth(vUv, d);

          // Normal from the *closest* neighbour on each axis, so silhouettes
          // don't grow a halo of fake occlusion.
          vec2 ex = vec2(uFullTexel.x, 0.0);
          vec2 ey = vec2(0.0, uFullTexel.y);
          vec3 Pr = viewPosFromDepth(vUv + ex, rawDepth(vUv + ex));
          vec3 Pl = viewPosFromDepth(vUv - ex, rawDepth(vUv - ex));
          vec3 Pu = viewPosFromDepth(vUv + ey, rawDepth(vUv + ey));
          vec3 Pd = viewPosFromDepth(vUv - ey, rawDepth(vUv - ey));
          vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? (Pr - P) : (P - Pl);
          vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? (Pu - P) : (P - Pd);
          vec3 N = normalize(cross(dx, dy));

          float viewDist = max(-P.z, 0.05);

          // AO past ~60 m is invisible, and depth precision there is bad enough
          // that the kernel starts inventing horizontal bands across flat
          // ground. Fade it out before that happens.
          float distFade = 1.0 - smoothstep(8.0, 46.0, viewDist);
          if (distFade <= 0.001) { gl_FragColor = vec4(1.0); return; }

          vec2 rUV = uRadius * uProjScale / viewDist;
          // Never let the kernel blow up to half the screen on a near surface.
          rUV = min(rUV, vec2(0.13));

          // Bias has to grow with distance or grazing ground self-occludes.
          float bias = uBias + viewDist * 0.010;

          float rot = ign(gl_FragCoord.xy) * 6.2831853;
          float occ = 0.0;

          for (int i = 0; i < AO_SAMPLES; i++) {
            float fi = (float(i) + 0.5) / float(AO_SAMPLES);
            float ang = rot + fi * 6.2831853 * 3.0;
            vec2 off = vec2(cos(ang), sin(ang)) * rUV * sqrt(fi);
            vec2 suv = vUv + off;
            float sd = rawDepth(suv);
            if (sd >= 0.99999) continue;
            vec3 S = viewPosFromDepth(suv, sd);
            vec3 V = S - P;
            float len = length(V);
            if (len < 1e-4) continue;
            float ndv = dot(N, V / len);
            float range = smoothstep(0.0, 1.0, uRadius / max(len, 1e-4));
            // Soft ramp, not a hard bias: depth quantisation makes ndv wobble
            // around zero on flat ground, and a hard threshold turns that
            // wobble into horizontal bands marching off toward the horizon.
            occ += smoothstep(bias, bias + 0.30, ndv) * range;
          }

          float ao = 1.0 - (occ / float(AO_SAMPLES)) * uIntensity * 1.8 * distFade;
          ao = pow(clamp(ao, 0.0, 1.0), uPower);
          gl_FragColor = vec4(ao, ao, ao, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this._blurMat = new THREE.ShaderMaterial({
      name: 'AtomfallAOBlur',
      uniforms: {
        ...this.cam,
        tAO: { value: this._aoRT.texture },
        tDepth: { value: this._depth },
        uTexel: { value: new THREE.Vector2() },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tAO;
        uniform sampler2D tDepth;
        uniform vec2 uTexel;
        ${GLSL_DEPTH}

        void main() {
          float dc = texture2D(tDepth, vUv).x;
          float zc = viewZFromDepth(dc);
          float sum = 0.0;
          float wsum = 0.0;
          for (int y = -2; y <= 2; y++) {
            for (int x = -2; x <= 2; x++) {
              vec2 o = vec2(float(x), float(y)) * uTexel;
              float z = viewZFromDepth(texture2D(tDepth, vUv + o).x);
              float w = exp(-abs(z - zc) * 0.55) * exp(-float(x * x + y * y) * 0.13);
              sum += texture2D(tAO, vUv + o).r * w;
              wsum += w;
            }
          }
          float ao = wsum > 0.0 ? sum / wsum : 1.0;
          gl_FragColor = vec4(ao, ao, ao, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this._compMat = new THREE.ShaderMaterial({
      name: 'AtomfallAerial',
      uniforms: {
        ...this.cam,
        ...skyUniforms,
        tDiffuse: { value: this._sceneRT.texture },
        tAO: { value: this._aoBlurRT.texture },
        tDepth: { value: this._depth },
        uAoStrength: { value: 0.62 },
        uFogDensity: { value: 0.0135 },
        uFogHeight: { value: 165.0 },
        uFogBase: { value: 0.0 },
        uFogMax: { value: 0.92 },
        uFogStart: { value: 14.0 },
        uFogTint: { value: new THREE.Color(1, 1, 1) },
        uAerialGain: { value: 1.0 },
        uDesatPerMeter: { value: 0.00042 },
        uDesatMax: { value: 0.58 },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform sampler2D tAO;
        uniform sampler2D tDepth;
        uniform float uAoStrength;
        uniform float uFogDensity;
        uniform float uFogHeight;
        uniform float uFogBase;
        uniform float uFogMax;
        uniform float uFogStart;
        uniform vec3  uFogTint;
        uniform float uAerialGain;
        uniform float uDesatPerMeter;
        uniform float uDesatMax;
        ${GLSL_SKY_UNIFORMS}
        ${GLSL_DEPTH}
        ${GLSL_COLOR}
        ${GLSL_HASH}
        ${GLSL_SKY}

        /** Analytic integral of an exponential-with-height density field. */
        float heightFog(float dist, float dirY) {
          float base = uFogDensity * exp(-(uCameraPosition.y - uFogBase) / uFogHeight);
          float dy = dirY * dist;
          float t;
          if (abs(dy) < 0.02) t = base * dist;
          else t = base * uFogHeight * (1.0 - exp(-dy / uFogHeight)) * (dist / dy);
          return 1.0 - exp(-max(t, 0.0));
        }

        void main() {
          vec3 color = texture2D(tDiffuse, vUv).rgb;
          float d = texture2D(tDepth, vUv).x;

          if (d < 0.99999) {
            float ao = texture2D(tAO, vUv).r;
            // Bright surfaces are direct-lit; AO belongs to the ambient term,
            // so back it off as the pixel gets brighter.
            float w = uAoStrength / (1.0 + luma(color) * 1.7);
            color *= mix(1.0, ao, clamp(w, 0.0, 1.0));

            vec3 vp = viewPosFromDepth(vUv, d);
            vec3 wp = worldPosFromView(vp);
            vec3 ray = wp - uCameraPosition;
            float dist = length(ray);
            vec3 rdir = ray / max(dist, 1e-4);

            float fade = smoothstep(0.0, uFogStart, dist);
            float fog = min(heightFog(dist, rdir.y) * fade, uFogMax);

            vec3 inSc = skyRadiance(rdir) * uAerialGain * uFogTint;
            color = mix(color, inSc, fog);

            float ds = min(dist * uDesatPerMeter, uDesatMax);
            color = saturateColor(color, 1.0 - ds);
          }

          gl_FragColor = vec4(color, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this._fsQuad = new FullScreenQuad(this._compMat);

    /** Weather tint applied to the in-scattered aerial colour. */
    this.fogTint = this._compMat.uniforms.uFogTint.value;
  }

  get depthTexture() { return this._depth; }
  get sceneTexture() { return this._sceneRT.texture; }

  /** Recompiles the AO kernel. 6 / 12 / 16 for low / medium / high. */
  setAoSamples(n) {
    if (this._aoMat.defines.AO_SAMPLES === n) return;
    this._aoMat.defines.AO_SAMPLES = n;
    this._aoMat.needsUpdate = true;
  }

  /** Push tuning values into uniforms. Called once per frame — no allocation. */
  syncParams() {
    const p = this.params;
    const a = this._aoMat.uniforms;
    a.uRadius.value = p.aoRadius;
    a.uBias.value = p.aoBias;
    a.uIntensity.value = p.aoIntensity;
    a.uPower.value = p.aoPower;
    const c = this._compMat.uniforms;
    c.uAoStrength.value = this.aoEnabled ? p.aoStrength : 0.0;
    c.uFogDensity.value = p.fogDensity;
    c.uFogHeight.value = p.fogHeight;
    c.uFogBase.value = p.fogBase;
    c.uFogMax.value = p.fogMax;
    c.uFogStart.value = p.fogStart;
    c.uAerialGain.value = p.aerialGain;
    c.uDesatPerMeter.value = p.desatPerMeter;
    c.uDesatMax.value = p.desatMax;
  }

  _syncCamera() {
    const cam = this.camera;
    cam.updateMatrixWorld();
    this.cam.uProjectionInverse.value.copy(cam.projectionMatrixInverse);
    this.cam.uCameraMatrixWorld.value.copy(cam.matrixWorld);
    this.cam.uCameraPosition.value.setFromMatrixPosition(cam.matrixWorld);
    this.cam.uCameraNear.value = cam.near;
    this.cam.uCameraFar.value = cam.far;
    const p = cam.projectionMatrix.elements;
    this._aoMat.uniforms.uProjScale.value.set(0.5 * p[0], 0.5 * p[5]);
  }

  setSize(width, height) {
    this._w = Math.max(1, Math.floor(width));
    this._h = Math.max(1, Math.floor(height));
    this._sceneRT.setSize(this._w, this._h);
    this._depth.image.width = this._w;
    this._depth.image.height = this._h;
    this._depth.needsUpdate = true;

    const hw = Math.max(1, Math.floor(this._w / 2));
    const hh = Math.max(1, Math.floor(this._h / 2));
    this._aoRT.setSize(hw, hh);
    this._aoBlurRT.setSize(hw, hh);

    this._aoMat.uniforms.uTexel.value.set(1 / hw, 1 / hh);
    this._aoMat.uniforms.uFullTexel.value.set(1 / this._w, 1 / this._h);
    this._blurMat.uniforms.uTexel.value.set(1 / hw, 1 / hh);
  }

  render(renderer, writeBuffer, readBuffer /*, deltaTime, maskActive */) {
    this._syncCamera();
    this.syncParams();

    const prevTarget = renderer.getRenderTarget();

    // 1 — the world, into our own HDR target with depth attached.
    renderer.setRenderTarget(this._sceneRT);
    renderer.clear();
    renderer.render(this.scene, this.camera);

    // 1b — the first-person viewmodel, into the same target on a cleared
    // depth buffer. Everything downstream therefore treats the weapon as part
    // of the frame. `drawViewmodel(undefined)` deliberately leaves the render
    // target alone, which is what a pass wants.
    if (this.onSceneRendered) this.onSceneRendered();

    // 2 — ambient occlusion at half res, then a depth-aware blur.
    if (this.aoEnabled) {
      renderer.setRenderTarget(this._aoRT);
      this._fsQuad.material = this._aoMat;
      this._fsQuad.render(renderer);

      renderer.setRenderTarget(this._aoBlurRT);
      this._fsQuad.material = this._blurMat;
      this._fsQuad.render(renderer);
    }

    // 3 — composite AO + aerial perspective.
    this._fsQuad.material = this._compMat;
    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
    }
    this._fsQuad.render(renderer);

    renderer.setRenderTarget(prevTarget);
  }

  dispose() {
    this._sceneRT.dispose();
    this._depth.dispose();
    this._aoRT.dispose();
    this._aoBlurRT.dispose();
    this._aoMat.dispose();
    this._blurMat.dispose();
    this._compMat.dispose();
  }
}

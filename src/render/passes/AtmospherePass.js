import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FS_VERT, GLSL_HASH, GLSL_COLOR, GLSL_DEPTH } from '../shaders/Common.js';
import { GLSL_SKY, GLSL_SKY_UNIFORMS } from '../shaders/SkyCommon.js';
import { jitterFor } from './TemporalPass.js';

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
  constructor(scene, camera, skyUniforms, viewCamera = null) {
    super();
    this.viewCamera = viewCamera;
    /** Sub-pixel camera jitter, consumed by `TemporalPass`. */
    this.jitter = true;
    this._frame = 0;
    this.invViewProj = new THREE.Matrix4();
    this.viewProjClean = new THREE.Matrix4();
    this._projClean = new THREE.Matrix4();
    this.volumetrics = true;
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
      uFrame: { value: 0 },
      uViewProjInv: { value: new THREE.Matrix4() },
    };

    /** Tuning knobs, surfaced on the render service. */
    this.params = {
      aoRadius: 0.95,
      aoBias: 0.045,
      aoIntensity: 1.0,
      aoPower: 1.35,
      aoStrength: 0.92,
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

    this._volRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false, stencilBuffer: false,
    });
    /** Sun shafts marched through the real shadow cascades. */
    this._volMat = new THREE.ShaderMaterial({
      name: 'AtomfallVolumetrics',
      uniforms: {
        ...this.cam,
        ...skyUniforms,
        tDepth: { value: this._depth },
        tSh1: { value: null }, tSh2: { value: null },
        uM1: { value: new THREE.Matrix4() }, uM2: { value: new THREE.Matrix4() },
        uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
        uKeyColor: { value: new THREE.Color() },
        uDust: { value: 0.0 },
        uFogBase: { value: 0 },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */`
        #include <packing>
        varying vec2 vUv;
        uniform sampler2D tDepth, tSh1, tSh2;
        uniform mat4 uM1, uM2;
        uniform vec3 uKeyDir, uKeyColor;
        uniform float uDust, uFogBase, uFrame;
        ${GLSL_DEPTH}
        ${GLSL_HASH}
        float lit(vec3 p) {
          vec3 c = (uM1 * vec4(p, 1.0)).xyz;
          if (all(greaterThan(c, vec3(0.005))) && all(lessThan(c, vec3(0.995)))) return step(c.z - 0.0006, unpackRGBAToDepth(textureLod(tSh1, c.xy, 0.0)));
          c = (uM2 * vec4(p, 1.0)).xyz;
          if (all(greaterThan(c, vec3(0.005))) && all(lessThan(c, vec3(0.995)))) return step(c.z - 0.0012, unpackRGBAToDepth(textureLod(tSh2, c.xy, 0.0)));
          return 1.0;
        }
        float hg(float mu, float g) { float g2 = g * g; return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * mu, 1e-3), 1.5); }
        void main() {
          float d = texture2D(tDepth, vUv).x;
          vec3 wp = worldPosFromView(viewPosFromDepth(vUv, clamp(d, 0.01, 0.99999)));
          vec3 ray = wp - uCameraPosition;
          float len = length(ray);
          vec3 rd = ray / len;
          float far = min(len, 230.0);
          const int N = 22;
          float j = ign(gl_FragCoord.xy + 5.588238 * uFrame);
          float mu = dot(rd, uKeyDir);
          float ph = mix(hg(mu, 0.72), hg(mu, 0.12), 0.45) * 0.0795;
          vec3 acc = vec3(0.0); float T = 1.0, prev = 0.0;
          for (int i = 0; i < N; i++) {
            float f = (float(i) + j) / float(N);
            float t = far * f * f;           // denser near the eye
            float dt = max(t - prev, 0.0); prev = t;
            vec3 p = uCameraPosition + rd * t;
            float dens = uDust * exp(-max(p.y - uFogBase, 0.0) * 0.022);
            float ext = dens * dt;
            acc += T * uKeyColor * ph * lit(p) * ext;
            T *= exp(-ext * 0.42);
          }
          gl_FragColor = vec4(acc, T);
        }`,
      depthTest: false, depthWrite: false,
    });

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

        uniform mat4 uViewProjInv;
        uniform float uFrame;
        float rawDepth(vec2 uv) { return textureLod(tDepth, uv, 0.0).x; }

        // The weapon lives in the first 1% of the depth range under its own
        // projection; unpack it so it self-occludes in its own space.
        vec3 vmPos(vec2 uv, float d) {
          vec4 v = uViewProjInv * vec4(uv * 2.0 - 1.0, d * 200.0 - 1.0, 1.0);
          return v.xyz / v.w;
        }
        vec3 posAt(vec2 uv, float d, bool vm) { return vm ? vmPos(uv, d) : viewPosFromDepth(uv, d); }

        void main() {
          float d = rawDepth(vUv);
          if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }

          bool vm = d < 0.00995;
          vec3 P = posAt(vUv, d, vm);

          // Normal from the *closest* neighbour on each axis, so silhouettes
          // don't grow a halo of fake occlusion.
          vec2 ex = vec2(uFullTexel.x, 0.0);
          vec2 ey = vec2(0.0, uFullTexel.y);
          vec3 Pr = posAt(vUv + ex, rawDepth(vUv + ex), vm);
          vec3 Pl = posAt(vUv - ex, rawDepth(vUv - ex), vm);
          vec3 Pu = posAt(vUv + ey, rawDepth(vUv + ey), vm);
          vec3 Pd = posAt(vUv - ey, rawDepth(vUv - ey), vm);
          vec3 dx = abs(Pr.z - P.z) < abs(P.z - Pl.z) ? (Pr - P) : (P - Pl);
          vec3 dy = abs(Pu.z - P.z) < abs(P.z - Pd.z) ? (Pu - P) : (P - Pd);
          vec3 N = normalize(cross(dx, dy));
          vec3 V = normalize(-P);

          float viewDist = max(-P.z, 0.02);
          float distFade = vm ? 1.0 : 1.0 - smoothstep(55.0, 130.0, viewDist);
          if (distFade <= 0.001) { gl_FragColor = vec4(1.0); return; }

          // Ground-truth AO: per slice, find the two horizon angles and
          // integrate the visible cosine lobe analytically.
          float R = vm ? 0.045 : uRadius * (1.0 + viewDist * 0.028);
          vec2 rUV = min(R * uProjScale / viewDist, vec2(0.16, 0.22));
          float n1 = ign(gl_FragCoord.xy + 5.588238 * uFrame);
          float n2 = fract(n1 * 7.13 + 0.61803 * uFrame);
          float vis = 0.0;
          const int SLICES = 3;
          const int STEPS = AO_SAMPLES / 3;
          for (int s = 0; s < SLICES; s++) {
            float phi = (float(s) + n1) * 3.14159265 / float(SLICES);
            vec2 om = vec2(cos(phi), sin(phi));
            vec3 dirV = vec3(om, 0.0);
            vec3 ortho = dirV - dot(dirV, V) * V;
            vec3 axis = normalize(cross(ortho, V));
            vec3 pn = N - axis * dot(N, axis);
            float pl = max(length(pn), 1e-4);
            float sgn = sign(dot(ortho, pn));
            float gamma = sgn * acos(clamp(dot(pn, V) / pl, -1.0, 1.0));
            float h1 = -1.0, h2 = -1.0;
            for (int i = 0; i < STEPS; i++) {
              float f = (float(i) + n2) / float(STEPS);
              vec2 o = om * rUV * (f * f + 0.012);
              vec2 ua = vUv + o, ub = vUv - o;
              float da = rawDepth(ua), db = rawDepth(ub);
              if (da < 0.99999 && (da < 0.00995) == vm) {
                vec3 S = posAt(ua, da, vm) - P; float l = length(S);
                float w = clamp(1.4 - l / R, 0.0, 1.0);
                h1 = max(h1, mix(-1.0, dot(S / max(l, 1e-4), V), w));
              }
              if (db < 0.99999 && (db < 0.00995) == vm) {
                vec3 S = posAt(ub, db, vm) - P; float l = length(S);
                float w = clamp(1.4 - l / R, 0.0, 1.0);
                h2 = max(h2, mix(-1.0, dot(S / max(l, 1e-4), V), w));
              }
            }
            float a1 = gamma + min( acos(clamp(h1, -1.0, 1.0)) - gamma,  1.5707963);
            float a2 = gamma + max(-acos(clamp(h2, -1.0, 1.0)) - gamma, -1.5707963);
            float cg = cos(gamma), sg = sin(gamma);
            vis += pl * 0.25 * ((-cos(2.0 * a1 - gamma) + cg + 2.0 * a1 * sg) + (-cos(2.0 * a2 - gamma) + cg + 2.0 * a2 * sg));
          }
          float ao = clamp(vis / float(SLICES), 0.0, 1.0);
          ao = mix(1.0, pow(ao, uPower), distFade * uIntensity);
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
              float rz = texture2D(tDepth, vUv + o).x;
              float z = viewZFromDepth(rz);
              float w = ((rz < 0.00995) == (dc < 0.00995) ? 1.0 : 0.0) * exp(-abs(z - zc) * 1.4 / (0.6 + abs(zc) * 0.12)) * exp(-float(x * x + y * y) * 0.13);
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
        tVol: { value: this._volRT.texture },
        uVolOn: { value: 1 },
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
        uniform sampler2D tVol;
        uniform float uVolOn;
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
            float w = uAoStrength / (1.0 + luma(color) * 0.55);
            // Multi-bounce tint: occlusion in a coloured crevice is coloured.
            vec3 alb = clamp(color / (luma(color) + 0.35), 0.0, 1.0);
            vec3 mb = max(vec3(ao), ((ao * (2.0404 * alb - 0.3324)) + (-4.7951 * alb + 0.6417)) * ao * ao + (2.7552 * alb + 0.6903) * ao);
            color *= mix(vec3(1.0), mix(vec3(ao), mb, 0.6), clamp(w, 0.0, 1.0));
          }
          if (d < 0.99999 && d >= 0.00995) {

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
          if (uVolOn > 0.5) {
            vec4 vol = texture2D(tVol, vUv);
            if (d >= 0.00995) color = color * vol.a + vol.rgb;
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

  /** Hand over the sun cascades the volumetric march samples. */
  setShadows(cascades, dir, color, intensity, dust) {
    const u = this._volMat.uniforms;
    const a = cascades?.lights[1].shadow, b = cascades?.lights[2].shadow;
    this._volReady = !!(a?.map && b?.map);
    if (!this._volReady) return;
    u.tSh1.value = a.map.texture; u.tSh2.value = b.map.texture;
    u.uM1.value.copy(a.matrix); u.uM2.value.copy(b.matrix);
    u.uKeyDir.value.copy(dir);
    u.uKeyColor.value.copy(color).multiplyScalar(intensity);
    u.uDust.value = dust;
    u.uFogBase.value = this.params.fogBase;
  }

  _applyJitter() {
    this._frame++;
    this.cam.uFrame.value = this._frame % 64;
    const cam = this.camera;
    cam.updateMatrixWorld();
    this._projClean.copy(cam.projectionMatrix);
    this.viewProjClean.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    if (!this.jitter) return;
    const [jx, jy] = jitterFor(this._frame);
    cam.projectionMatrix.elements[8] += (jx * 2) / this._w;
    cam.projectionMatrix.elements[9] += (jy * 2) / this._h;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const v = this.viewCamera;
    if (v) {
      v.projectionMatrix.elements[8] += (jx * 2) / this._w;
      v.projectionMatrix.elements[9] += (jy * 2) / this._h;
      v.projectionMatrixInverse.copy(v.projectionMatrix).invert();
    }
  }

  _clearJitter() {
    this.camera.updateProjectionMatrix();
    this.viewCamera?.updateProjectionMatrix();
  }

  _syncCamera() {
    const cam = this.camera;
    cam.updateMatrixWorld();
    this.invViewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
    if (this.viewCamera) this.cam.uViewProjInv.value.copy(this.viewCamera.projectionMatrixInverse);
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
    this._volRT.setSize(hw, hh);
    this._aoBlurRT.setSize(hw, hh);

    this._aoMat.uniforms.uTexel.value.set(1 / hw, 1 / hh);
    this._aoMat.uniforms.uFullTexel.value.set(1 / this._w, 1 / this._h);
    this._blurMat.uniforms.uTexel.value.set(1 / hw, 1 / hh);
  }

  render(renderer, writeBuffer, readBuffer /*, deltaTime, maskActive */) {
    this._applyJitter();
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

    // 2b — sun shafts through the shadow cascades.
    const vol = this.volumetrics && this._volReady;
    this._compMat.uniforms.uVolOn.value = vol ? 1 : 0;
    if (vol) {
      renderer.setRenderTarget(this._volRT);
      this._fsQuad.material = this._volMat;
      this._fsQuad.render(renderer);
    }
    this._clearJitter();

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
    this._volRT.dispose();
    this._volMat.dispose();
    this._aoMat.dispose();
    this._blurMat.dispose();
    this._compMat.dispose();
  }
}

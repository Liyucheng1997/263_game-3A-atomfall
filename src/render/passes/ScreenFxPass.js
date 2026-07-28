import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FS_VERT, GLSL_HASH, GLSL_COLOR } from '../shaders/Common.js';

/**
 * Everything that happens to the frame *after* it has been graded: the lens,
 * the sensor, and the player's own physiology.
 *
 * Merged into one pass on purpose. Each of these is two instructions of real
 * work wrapped in a full-screen bandwidth cost, so running six separate passes
 * would burn more time moving pixels than shading them.
 *
 * Order inside the shader is the physical order light meets glass and film:
 *   heat/rad warp → barrel distortion → chromatic aberration → screen state
 *   (damage / rads / heartbeat / flash) → vignette → grain + dust → dither.
 */
export class ScreenFxPass extends Pass {
  constructor() {
    super();
    this.needsSwap = true;

    this.material = new THREE.ShaderMaterial({
      name: 'AtomfallScreenFx',
      uniforms: {
        tDiffuse: { value: null },
        uTime: { value: 0 },
        uResolution: { value: new THREE.Vector2(1920, 1080) },
        uAspect: { value: 1.777 },

        // lens
        uDistortion: { value: -0.055 },   // negative = barrel
        uAberration: { value: 0.0009 },
        uLensPull: { value: 0.0 },        // VATS/explosion zoom nudge

        // sensor
        uGrain: { value: 0.055 },
        uDust: { value: 0.35 },
        uVignette: { value: 0.62 },
        uVignetteSoft: { value: 0.55 },
        uDither: { value: 1.0 },

        // player state
        uDamage: { value: 0.0 },
        uRads: { value: 0.0 },
        uLowHp: { value: 0.0 },
        uHeartbeat: { value: 0.0 },
        uStatic: { value: 0.0 },
        uWarp: { value: 0.0 },
        uDesat: { value: 0.0 },
        uFlashColor: { value: new THREE.Color(1, 1, 1) },
        uFlash: { value: 0.0 },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform float uTime;
        uniform vec2  uResolution;
        uniform float uAspect;
        uniform float uDistortion;
        uniform float uAberration;
        uniform float uLensPull;
        uniform float uGrain;
        uniform float uDust;
        uniform float uVignette;
        uniform float uVignetteSoft;
        uniform float uDither;
        uniform float uDamage;
        uniform float uRads;
        uniform float uLowHp;
        uniform float uHeartbeat;
        uniform float uStatic;
        uniform float uWarp;
        uniform float uDesat;
        uniform vec3  uFlashColor;
        uniform float uFlash;
        ${GLSL_HASH}
        ${GLSL_COLOR}

        void main() {
          vec2 uv = vUv;
          vec2 c = uv - 0.5;
          vec2 ca = c * vec2(uAspect, 1.0);
          float r2 = dot(ca, ca);
          float r = sqrt(r2);

          // --- rad-storm / heat warp -------------------------------------
          if (uWarp > 0.001) {
            float w1 = vnoise2(uv * vec2(7.0, 4.0) + vec2(uTime * 0.30, uTime * 0.17));
            float w2 = vnoise2(uv * vec2(13.0, 9.0) - vec2(uTime * 0.22, uTime * 0.41));
            uv += (vec2(w1, w2) - 0.5) * 0.010 * uWarp;
            c = uv - 0.5;
          }

          // --- lens distortion + pull ------------------------------------
          float k = uDistortion;
          vec2 d = c * (1.0 + k * r2 + k * 0.45 * r2 * r2) * (1.0 - uLensPull);
          vec2 base = d + 0.5;

          // --- chromatic aberration --------------------------------------
          // Scales with r^2 so the centre of frame stays optically clean.
          float ab = uAberration * (0.20 + r2 * 2.2);
          vec3 col;
          col.r = texture2D(tDiffuse, base + d * ab).r;
          col.g = texture2D(tDiffuse, base).g;
          col.b = texture2D(tDiffuse, base - d * ab).b;

          // --- radiation static ------------------------------------------
          if (uStatic > 0.001) {
            vec2 sp = floor(uv * uResolution / 2.0);
            float s = hash12(sp + floor(uTime * 24.0) * 71.3);
            float band = step(0.986, hash12(vec2(floor(uv.y * 220.0), floor(uTime * 11.0))));
            col += (vec3(0.55, 1.0, 0.60) * (s - 0.45) * 0.55 + vec3(0.3, 0.9, 0.4) * band * 0.10)
                 * uStatic;
          }

          // --- momentary desaturation (impact) ---------------------------
          if (uDesat > 0.001) col = saturateColor(col, 1.0 - uDesat);

          // --- damage: radial red pulse ----------------------------------
          if (uDamage > 0.001) {
            float ring = smoothstep(0.10, 0.72, r) * uDamage;
            col = mix(col, col * vec3(1.5, 0.20, 0.16) + vec3(0.09, 0.0, 0.0), clamp(ring, 0.0, 0.92));
          }

          // --- low HP: heartbeat-timed edge vignette ---------------------
          if (uLowHp > 0.001) {
            float pulse = 0.35 + 0.65 * uHeartbeat;
            float edge = pow(clamp(r * 1.30, 0.0, 1.0), 2.6) * uLowHp * pulse;
            col = mix(col, vec3(0.34, 0.020, 0.018), clamp(edge, 0.0, 0.88));
          }

          // --- rads: green vignette --------------------------------------
          if (uRads > 0.001) {
            float g = pow(clamp(r * 1.22, 0.0, 1.0), 2.2) * uRads;
            col = mix(col, vec3(0.10, 0.30, 0.09), clamp(g * 0.85, 0.0, 0.85));
            col = saturateColor(col, 1.0 - 0.35 * uRads);
          }

          // --- flash (explosions, lightning, VATS entry) ------------------
          col += uFlashColor * uFlash;

          // --- vignette ---------------------------------------------------
          float vig = 1.0 - uVignette * pow(smoothstep(uVignetteSoft * 0.55, 1.25, r), 1.6);
          col *= clamp(vig, 0.0, 1.0);

          // --- film grain + airborne dust --------------------------------
          // Real emulsion grain peaks in the midtones and vanishes in the
          // blacks. Additive grain does the opposite and turns a night sky
          // into television snow, so this is mostly multiplicative.
          float g1 = hash12(gl_FragCoord.xy + fract(uTime) * 511.0);
          float g2 = hash12(gl_FragCoord.xy * 1.7 - fract(uTime * 0.7) * 311.0);
          float gn = (g1 + g2) * 0.5 - 0.5;
          float lm = luma(col);
          float ln = lm / (lm + 1.0);
          float gw = 4.0 * ln * (1.0 - ln);                 // peaks at mid grey
          col *= 1.0 + gn * uGrain * (0.55 + 1.35 * gw);
          col += gn * uGrain * 0.010 * gw;

          if (uDust > 0.001) {
            // A few specks on the gate and the occasional hair. Rare enough to
            // read as dirt on glass, not as dead pixels.
            vec2 dp = uv * vec2(uAspect, 1.0) * 96.0;
            vec2 cell = floor(dp + floor(uTime * 14.0) * 3.7);
            float sp = hash12(cell);
            float speck = step(0.99975, sp)
                        * smoothstep(0.42, 0.12, length(fract(dp) - 0.5))
                        * (0.4 + 0.6 * hash12(cell + 7.1));
            float scratch = step(0.99985, hash12(vec2(floor(uv.x * 620.0), floor(uTime * 8.0))))
                          * smoothstep(0.0, 0.30, uv.y) * smoothstep(1.0, 0.70, uv.y);
            col += vec3(0.9, 0.88, 0.82) * (speck * 0.22 + scratch * 0.04) * uDust;
          }

          // --- output dither ----------------------------------------------
          float dth = hash12(gl_FragCoord.xy * 0.913 + fract(uTime) * 17.0) - 0.5;
          col *= 1.0 + dth * 0.0045 * uDither;

          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this._fsQuad = new FullScreenQuad(this.material);
  }

  setSize(width, height) {
    const u = this.material.uniforms;
    u.uResolution.value.set(width, height);
    u.uAspect.value = width / Math.max(1, height);
  }

  render(renderer, writeBuffer, readBuffer, deltaTime) {
    const u = this.material.uniforms;
    u.tDiffuse.value = readBuffer.texture;
    u.uTime.value += deltaTime;
    if (this.renderToScreen) renderer.setRenderTarget(null);
    else renderer.setRenderTarget(writeBuffer);
    this._fsQuad.render(renderer);
  }

  dispose() {
    this.material.dispose();
  }
}

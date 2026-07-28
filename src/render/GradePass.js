import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FS_VERT, GLSL_COLOR } from './shaders/Common.js';
import { GRADES, GRADE_IDS, baseGrade } from './grades.js';

const NUMERIC = [
  'exposure', 'contrast', 'saturation', 'shadowStrength',
  'highlightStrength', 'bleach', 'edgeGlow',
];
const VECTOR = [
  'lift', 'gamma', 'gain', 'curveShadow', 'curveMid', 'curveHigh',
  'shadowTint', 'highlightTint', 'edgeColor',
];

const lerp = (a, b, t) => a + (b - a) * t;

/** Deep copy — the preset tables are shared constants and must never mutate. */
function cloneGrade(g) {
  const out = { ...g };
  for (const k of VECTOR) out[k] = [...g[k]];
  return out;
}

/**
 * The film grade. Runs on linear HDR, before tone mapping — the renderer owns
 * ACES and this pass must never re-apply it.
 *
 * Chain: exposure → ASC-CDL lift/gamma/gain → log-space contrast about 18%
 * grey → per-channel three-band curves → luminance-preserving saturation →
 * split toning → bleach bypass → (V.A.T.S. only) luminance edge outline.
 *
 * Presets cross-fade by interpolating every parameter, so `setGrade('dusk', 4)`
 * is a real four-second dissolve rather than a cut.
 */
export class GradePass extends Pass {
  constructor() {
    super();
    this.needsSwap = true;

    this._from = baseGrade();
    this._to = GRADES.default;
    this._cur = cloneGrade(GRADES.default);
    this._t = 1;
    this._dur = 0;
    this.preset = 'default';

    /** Live offsets other systems poke, applied on top of the preset. */
    this.offset = { exposure: 1.0, saturation: 1.0, contrast: 1.0 };

    this.material = new THREE.ShaderMaterial({
      name: 'AtomfallGrade',
      uniforms: {
        tDiffuse: { value: null },
        uTexel: { value: new THREE.Vector2(1 / 1920, 1 / 1080) },
        uExposure: { value: 1 },
        uLift: { value: new THREE.Vector3() },
        uGamma: { value: new THREE.Vector3(1, 1, 1) },
        uGain: { value: new THREE.Vector3(1, 1, 1) },
        uContrast: { value: 1 },
        uCurveShadow: { value: new THREE.Vector3() },
        uCurveMid: { value: new THREE.Vector3() },
        uCurveHigh: { value: new THREE.Vector3() },
        uSaturation: { value: 1 },
        uShadowTint: { value: new THREE.Vector3() },
        uShadowStrength: { value: 0 },
        uHighlightTint: { value: new THREE.Vector3() },
        uHighlightStrength: { value: 0 },
        uBleach: { value: 0 },
        uEdgeGlow: { value: 0 },
        uEdgeColor: { value: new THREE.Vector3(0.6, 1, 0.55) },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tDiffuse;
        uniform vec2  uTexel;
        uniform float uExposure;
        uniform vec3  uLift;
        uniform vec3  uGamma;
        uniform vec3  uGain;
        uniform float uContrast;
        uniform vec3  uCurveShadow;
        uniform vec3  uCurveMid;
        uniform vec3  uCurveHigh;
        uniform float uSaturation;
        uniform vec3  uShadowTint;
        uniform float uShadowStrength;
        uniform vec3  uHighlightTint;
        uniform float uHighlightStrength;
        uniform float uBleach;
        uniform float uEdgeGlow;
        uniform vec3  uEdgeColor;
        ${GLSL_COLOR}

        /** Three-band per-channel curve. Bands are weighted in a 0..1 domain. */
        vec3 bandCurve(vec3 c) {
          vec3 n = tonemapWeight(c);
          vec3 wS = 1.0 - smoothstep(vec3(0.0), vec3(0.42), n);
          vec3 wH = smoothstep(vec3(0.48), vec3(0.95), n);
          vec3 wM = max(vec3(0.0), 1.0 - wS - wH);
          return c * (1.0 + uCurveShadow * wS + uCurveMid * wM + uCurveHigh * wH);
        }

        void main() {
          vec3 c = texture2D(tDiffuse, vUv).rgb;

          c *= uExposure;

          // ASC-CDL
          c = pow(max(c * uGain + uLift, vec3(0.0)), uGamma);

          // Contrast about 18% grey, in log space — keeps highlight rolloff sane.
          vec3 lg = log2(max(c, vec3(1e-5)) / 0.18);
          c = exp2(lg * uContrast) * 0.18;

          c = bandCurve(c);
          c = saturateColor(c, uSaturation);

          // Split toning: cool the shadows, warm the highlights.
          float l = luma(c);
          float ln = clamp(l / (l + 0.55), 0.0, 1.0);
          c *= 1.0 + uShadowTint * uShadowStrength * (1.0 - ln)
                   + uHighlightTint * uHighlightStrength * ln;

          // Bleach bypass — overlay the luminance plate over the colour plate.
          if (uBleach > 0.001) {
            vec3 cn = tonemapWeight(max(c, vec3(0.0)));
            float lm = clamp(luma(cn), 0.0, 1.0);
            vec3 ov = mix(2.0 * cn * lm, 1.0 - 2.0 * (1.0 - cn) * (1.0 - lm), step(0.5, lm));
            vec3 bleached = ov / max(1.0 - ov, vec3(0.05));
            c = mix(c, bleached, uBleach);
          }

          // V.A.T.S. edge outline: a Sobel on luminance, added as phosphor.
          if (uEdgeGlow > 0.001) {
            vec2 t = uTexel;
            float l00 = luma(texture2D(tDiffuse, vUv + vec2(-t.x, -t.y)).rgb);
            float l10 = luma(texture2D(tDiffuse, vUv + vec2( 0.0, -t.y)).rgb);
            float l20 = luma(texture2D(tDiffuse, vUv + vec2( t.x, -t.y)).rgb);
            float l01 = luma(texture2D(tDiffuse, vUv + vec2(-t.x,  0.0)).rgb);
            float l21 = luma(texture2D(tDiffuse, vUv + vec2( t.x,  0.0)).rgb);
            float l02 = luma(texture2D(tDiffuse, vUv + vec2(-t.x,  t.y)).rgb);
            float l12 = luma(texture2D(tDiffuse, vUv + vec2( 0.0,  t.y)).rgb);
            float l22 = luma(texture2D(tDiffuse, vUv + vec2( t.x,  t.y)).rgb);
            float gx = (l20 + 2.0 * l21 + l22) - (l00 + 2.0 * l01 + l02);
            float gy = (l02 + 2.0 * l12 + l22) - (l00 + 2.0 * l10 + l20);
            float e = sqrt(gx * gx + gy * gy);
            e = smoothstep(0.10, 0.85, e / (1.0 + e));
            c += uEdgeColor * e * uEdgeGlow * 0.9;
          }

          gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    this._fsQuad = new FullScreenQuad(this.material);
  }

  /** Available preset ids, for tooling and the debug hook. */
  get presets() { return GRADE_IDS; }

  /**
   * Cross-fade to a named preset (or a literal grade object).
   * @param {string|object} preset
   * @param {number} blendSeconds
   */
  set(preset, blendSeconds = 1.2) {
    const target = typeof preset === 'string' ? GRADES[preset] : preset;
    if (!target) {
      console.warn(`[render] unknown grade preset "${preset}"`);
      return;
    }
    if (typeof preset === 'string') {
      if (this.preset === preset && this._t >= 1) return;
      this.preset = preset;
    }
    this._from = cloneGrade(this._cur);
    this._to = target;
    this._dur = Math.max(0, blendSeconds);
    this._t = this._dur > 0 ? 0 : 1;
    if (this._t === 1) this._applyImmediate();
  }

  _applyImmediate() {
    for (const k of NUMERIC) this._cur[k] = this._to[k];
    for (const k of VECTOR) this._cur[k] = [...this._to[k]];
  }

  update(dt) {
    if (this._t < 1) {
      this._t = Math.min(1, this._t + dt / Math.max(this._dur, 1e-4));
      const s = this._t * this._t * (3 - 2 * this._t);
      for (const k of NUMERIC) this._cur[k] = lerp(this._from[k], this._to[k], s);
      for (const k of VECTOR) {
        const a = this._from[k];
        const b = this._to[k];
        const o = this._cur[k];
        o[0] = lerp(a[0], b[0], s);
        o[1] = lerp(a[1], b[1], s);
        o[2] = lerp(a[2], b[2], s);
      }
    }

    const u = this.material.uniforms;
    const c = this._cur;
    u.uExposure.value = c.exposure * this.offset.exposure;
    u.uContrast.value = c.contrast * this.offset.contrast;
    u.uSaturation.value = c.saturation * this.offset.saturation;
    u.uShadowStrength.value = c.shadowStrength;
    u.uHighlightStrength.value = c.highlightStrength;
    u.uBleach.value = c.bleach;
    u.uEdgeGlow.value = c.edgeGlow;
    u.uLift.value.fromArray(c.lift);
    u.uGamma.value.fromArray(c.gamma);
    u.uGain.value.fromArray(c.gain);
    u.uCurveShadow.value.fromArray(c.curveShadow);
    u.uCurveMid.value.fromArray(c.curveMid);
    u.uCurveHigh.value.fromArray(c.curveHigh);
    u.uShadowTint.value.fromArray(c.shadowTint);
    u.uHighlightTint.value.fromArray(c.highlightTint);
    u.uEdgeColor.value.fromArray(c.edgeColor);
  }

  setSize(width, height) {
    this.material.uniforms.uTexel.value.set(1 / Math.max(1, width), 1 / Math.max(1, height));
  }

  render(renderer, writeBuffer, readBuffer) {
    this.material.uniforms.tDiffuse.value = readBuffer.texture;
    if (this.renderToScreen) renderer.setRenderTarget(null);
    else renderer.setRenderTarget(writeBuffer);
    this._fsQuad.render(renderer);
  }

  dispose() {
    this.material.dispose();
  }
}

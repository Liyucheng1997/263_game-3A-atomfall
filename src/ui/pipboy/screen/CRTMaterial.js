import * as THREE from 'three';

/**
 * The tube.
 *
 * A green tint over a canvas is not a CRT. What actually reads as one, in
 * rough order of how much each contributes:
 *
 *   1. Barrel distortion that matches the *physical* curvature of the glass in
 *      front of it, so straight UI rules bow outward at the edges.
 *   2. A shadow-mask/aperture-grille triad, which is why CRT green is never a
 *      flat hue — it is three phosphor stripes you are not quite resolving.
 *   3. Phosphor persistence. Bright strokes leave a trail as content scrolls.
 *      Fed from a ping-pong buffer (see PersistencePass below) because it is
 *      inherently a temporal effect and cannot be faked per-pixel.
 *   4. Halation — the glow is *inside* the glass, bleeding sideways from lit
 *      strokes, not a CSS drop-shadow around a box.
 *   5. Convergence error growing toward the corners, so a white stroke fringes
 *      red on one side and blue on the other even in a monochrome image.
 *   6. Interlace shimmer, an occasional roll/tear, and static on impact.
 *
 * The canvas texture arriving here is grayscale intensity; colour is applied
 * at the very end from `uPhosphor`, which is why amber mode is one uniform.
 */

const COMMON = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D uCanvas;
  uniform sampler2D uPreview;
  uniform vec4  uPreviewRect;
  uniform float uPreviewMix;
  uniform vec2  uRes;
  uniform float uTime;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  // Sharp source: 3-tap horizontal beam spot + the item-preview render target
  // composited in place. The preview is sampled unconditionally and masked, so
  // no texture fetch ever sits inside non-uniform control flow.
  float sourceAt(vec2 uv) {
    float d = 0.9 / uRes.x;
    float v = texture2D(uCanvas, uv + vec2(-d, 0.0)).r * 0.24
            + texture2D(uCanvas, uv).r * 0.52
            + texture2D(uCanvas, uv + vec2(d, 0.0)).r * 0.24;

    vec2 pr = (uv - uPreviewRect.xy) / max(uPreviewRect.zw, vec2(1e-4));
    vec2 inside = step(vec2(0.0), pr) * step(pr, vec2(1.0));
    float m = inside.x * inside.y * uPreviewMix;
    vec3 s = texture2D(uPreview, clamp(pr, 0.0, 1.0)).rgb;
    float l = dot(s, vec3(0.32, 0.55, 0.13));
    // Posterise with an ordered-ish dither so the preview reads as something
    // the Armlink's own hardware rasterised, not a pasted-in 3D viewport.
    l = clamp(l * 1.35, 0.0, 1.0);
    l = floor(l * 7.0 + hash12(floor(uv * uRes * 0.5) + floor(uTime * 9.0)) * 0.85) / 7.0;
    return max(v, l * m);
  }
`;

const VERT = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CRT_FRAG = COMMON + /* glsl */`
  uniform sampler2D uPersist;
  uniform vec3  uPhosphor;
  uniform vec3  uGlassTint;
  uniform float uBright;
  uniform float uCurve;
  uniform float uScanline;
  uniform float uMaskAmt;
  uniform float uMaskPitch;
  uniform float uScanCount;
  uniform float uNoise;
  uniform float uRoll;
  uniform float uRollSize;
  uniform float uFlicker;
  uniform float uPower;
  uniform float uWipe;
  uniform float uConverge;
  uniform float uGlow;
  uniform float uPersistAmt;
  uniform vec2  uCursor;
  uniform float uCursorOn;

  void main() {
    // --- physical glass curvature -----------------------------------------
    vec2 c = vUv * 2.0 - 1.0;
    float r2 = dot(c, c);
    vec2 warped = c * (1.0 + uCurve * r2) + c * uCurve * 0.22 * r2 * r2;
    vec2 uv = warped * 0.5 + 0.5;

    // Outside the raster: the tube's black surround, faintly lit by its own
    // halation. Never pure black — a dead-black rectangle looks like a hole.
    vec2 edge = step(vec2(0.0), uv) * step(uv, vec2(1.0));
    float onScreen = edge.x * edge.y;

    // --- vertical hold ------------------------------------------------------
    float rollBand = smoothstep(uRollSize, 0.0, abs(fract(uv.y + uTime * 0.13) - 0.5));
    uv.y = fract(uv.y + uRoll);
    uv.x += uRoll * rollBand * 0.035;                 // tear at the roll seam

    // --- convergence: red and blue guns drift apart toward the corners ------
    vec2 conv = c * uConverge * (0.4 + r2);
    float lr = sourceAt(uv + conv * vec2(1.0, 0.35));
    float lg = sourceAt(uv);
    float lb = sourceAt(uv - conv * vec2(1.0, 0.35));

    // --- phosphor persistence + halation ------------------------------------
    float trail = texture2D(uPersist, uv).r;
    float halo = 0.0;
    halo += texture2D(uPersist, uv + vec2( 0.0090,  0.0000)).r;
    halo += texture2D(uPersist, uv + vec2(-0.0090,  0.0000)).r;
    halo += texture2D(uPersist, uv + vec2( 0.0000,  0.0120)).r;
    halo += texture2D(uPersist, uv + vec2( 0.0000, -0.0120)).r;
    halo += texture2D(uPersist, uv + vec2( 0.0062,  0.0082)).r;
    halo += texture2D(uPersist, uv + vec2(-0.0062,  0.0082)).r;
    halo += texture2D(uPersist, uv + vec2( 0.0062, -0.0082)).r;
    halo += texture2D(uPersist, uv + vec2(-0.0062, -0.0082)).r;
    halo *= 0.125;

    vec3 lum = vec3(lr, lg, lb);
    lum = max(lum, vec3(trail) * uPersistAmt);

    // --- boot wipe ----------------------------------------------------------
    float wipeMask = step(uv.y, uWipe);
    float wipeLine = smoothstep(0.030, 0.0, abs(uv.y - uWipe)) * step(uWipe, 0.999) * step(0.001, uWipe);
    lum = lum * wipeMask + wipeLine * 0.9;
    halo = halo * wipeMask + wipeLine * 0.5;

    // --- colourise ----------------------------------------------------------
    vec3 col = uPhosphor * lum;
    col += uPhosphor * halo * uGlow;                              // halation
    col += uPhosphor * pow(max(lum.g, 0.0), 4.0) * uGlow * 0.55;  // hot bloom

    // --- aperture grille ----------------------------------------------------
    // Pitch is deliberately coarse. A "correct" 300-triad grille lands well
    // under one device pixel at the size this tube actually occupies, and an
    // unresolvable mask is not a mask — it is a uniform grey veil over the
    // whole image, which is exactly what makes a fake CRT look washed out.
    float px = uv.x * uMaskPitch;
    vec3 triad = vec3(
      0.5 + 0.5 * cos((px) * 6.2831853),
      0.5 + 0.5 * cos((px - 0.3333) * 6.2831853),
      0.5 + 0.5 * cos((px - 0.6667) * 6.2831853)
    );
    col *= mix(vec3(1.0), 0.42 + 0.95 * triad, uMaskAmt);

    // --- scanlines + interlace shimmer --------------------------------------
    // Same reasoning as the mask: ~150 lines resolve, 384 do not.
    float line = uv.y * uScanCount;
    float scan = 0.5 + 0.5 * cos(line * 6.2831853);
    col *= mix(1.0, 0.46 + 0.72 * scan, uScanline);
    float field = step(0.5, fract(uTime * 30.0));
    col *= 1.0 + 0.030 * (step(0.5, fract(line)) - 0.5) * 2.0 * field;

    // --- noise --------------------------------------------------------------
    float n = hash12(floor(uv * uRes * 0.7) + floor(uTime * 24.0));
    col += uPhosphor * (n - 0.4) * uNoise;
    float grain = hash12(uv * uRes + uTime) * 0.055 - 0.02;
    col += grain * uPhosphor * 0.5;

    // --- cursor -------------------------------------------------------------
    vec2 cd = (uv - uCursor) * uRes;
    float arm = max(
      step(abs(cd.x), 9.0) * step(abs(cd.y), 1.6),
      step(abs(cd.y), 9.0) * step(abs(cd.x), 1.6)
    );
    float ring = step(abs(length(cd) - 13.0), 1.4) * step(0.35, hash12(floor(vec2(atan(cd.y, cd.x) * 6.0, uTime * 2.0))));
    col += uPhosphor * max(arm, ring) * uCursorOn * 1.15;

    // --- envelope -----------------------------------------------------------
    col *= uBright * uFlicker;
    float vig = 1.0 - 0.55 * pow(r2 * 0.62, 1.7);
    col *= clamp(vig, 0.0, 1.0);
    col *= onScreen;

    // Unlit glass keeps a dusty grey sheen so the recess still reads as glass.
    vec3 dark = uGlassTint * (0.035 + 0.05 * (1.0 - r2 * 0.5));
    col = mix(dark, col + dark * 0.55, uPower);

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

const PERSIST_FRAG = COMMON + /* glsl */`
  uniform sampler2D uPrev;
  uniform float uDecay;

  void main() {
    float cur = sourceAt(vUv);
    // Soften the retained frame slightly each pass so a trail spreads as it
    // fades instead of leaving a crisp ghost.
    vec2 o = 1.15 / uRes;
    float p = texture2D(uPrev, vUv).r * 0.44
            + texture2D(uPrev, vUv + vec2(o.x, 0.0)).r * 0.14
            + texture2D(uPrev, vUv - vec2(o.x, 0.0)).r * 0.14
            + texture2D(uPrev, vUv + vec2(0.0, o.y)).r * 0.14
            + texture2D(uPrev, vUv - vec2(0.0, o.y)).r * 0.14;
    float v = max(cur, p * uDecay);
    gl_FragColor = vec4(v, v, v, 1.0);
  }
`;

// Saturated on purpose: with halation and bloom stacked on top, a phosphor
// with much red or blue in it clips to white on every lit stroke.
export const PHOSPHOR_GREEN = new THREE.Color(0.16, 1.0, 0.34);
export const PHOSPHOR_AMBER = new THREE.Color(1.0, 0.58, 0.08);

/**
 * Owns the CRT material, the persistence ping-pong, and every knob a reviewer
 * might want to turn. One instance per Armlink.
 */
export class CRTScreen {
  constructor(canvasTexture, previewTexture, resolution = new THREE.Vector2(1024, 768)) {
    const persistW = 512;
    const persistH = 384;
    const rtOpts = {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    };
    this.rtA = new THREE.WebGLRenderTarget(persistW, persistH, rtOpts);
    this.rtB = new THREE.WebGLRenderTarget(persistW, persistH, rtOpts);
    this.rtA.texture.colorSpace = THREE.NoColorSpace;
    this.rtB.texture.colorSpace = THREE.NoColorSpace;

    const shared = {
      uCanvas: { value: canvasTexture },
      uPreview: { value: previewTexture },
      uPreviewRect: { value: new THREE.Vector4(0, 0, 0.001, 0.001) },
      uPreviewMix: { value: 0 },
      uRes: { value: resolution.clone() },
      uTime: { value: 0 },
    };
    this.shared = shared;

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uPersist: { value: this.rtA.texture },
        uPhosphor: { value: PHOSPHOR_GREEN.clone() },
        uGlassTint: { value: new THREE.Color(0.34, 0.42, 0.38) },
        uBright: { value: 1.0 },
        uCurve: { value: 0.062 },
        uScanline: { value: 0.66 },
        uScanCount: { value: 150.0 },
        uMaskAmt: { value: 0.50 },
        uMaskPitch: { value: 118.0 },
        uNoise: { value: 0.03 },
        uRoll: { value: 0 },
        uRollSize: { value: 0.12 },
        uFlicker: { value: 1 },
        uPower: { value: 0 },
        uWipe: { value: 1 },
        uConverge: { value: 0.0016 },
        uGlow: { value: 0.30 },
        uPersistAmt: { value: 0.42 },
        uCursor: { value: new THREE.Vector2(-1, -1) },
        uCursorOn: { value: 0 },
      },
      vertexShader: VERT,
      fragmentShader: CRT_FRAG,
      toneMapped: false,
      transparent: false,
      depthWrite: true,
    });

    this.persistMaterial = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uPrev: { value: this.rtB.texture },
        uDecay: { value: 0.80 },
      },
      vertexShader: VERT,
      fragmentShader: PERSIST_FRAG,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
    });

    this._quadScene = new THREE.Scene();
    this._quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._quadGeo = new THREE.PlaneGeometry(2, 2);
    this._quad = new THREE.Mesh(this._quadGeo, this.persistMaterial);
    this._quad.frustumCulled = false;
    this._quadScene.add(this._quad);

    this._cleared = false;
  }

  get uniforms() {
    return this.material.uniforms;
  }

  setPhosphor(mode) {
    this.material.uniforms.uPhosphor.value.copy(mode === 'amber' ? PHOSPHOR_AMBER : PHOSPHOR_GREEN);
  }

  /** Average lit-ness, used to drive the point light spilling onto the arm. */
  get emission() {
    const u = this.material.uniforms;
    return u.uPower.value * u.uBright.value * u.uFlicker.value;
  }

  /**
   * Advances the persistence buffer by one frame. Two 512x384 quads — this is
   * the whole per-frame GPU cost of the screen while the Armlink is up.
   */
  step(renderer, dt) {
    // Clamped at both ends. An unclamped dt of 0 raises the decay base to 1.0,
    // which freezes the trail buffer permanently — a whole page of the previous
    // screen stays burned onto the tube instead of fading over ~200ms.
    const decayPerSecond = 0.00035;
    const step = Math.min(Math.max(dt, 1 / 240), 0.05);
    this.persistMaterial.uniforms.uDecay.value = Math.pow(decayPerSecond, step);
    this.persistMaterial.uniforms.uPrev.value = this.rtB.texture;

    const prevTarget = renderer.getRenderTarget();
    const prevXr = renderer.xr.enabled;
    renderer.xr.enabled = false;
    renderer.setRenderTarget(this.rtA);
    if (!this._cleared) { renderer.clear(true, false, false); this._cleared = true; }
    renderer.render(this._quadScene, this._quadCam);
    renderer.setRenderTarget(prevTarget);
    renderer.xr.enabled = prevXr;

    const t = this.rtA; this.rtA = this.rtB; this.rtB = t;
    this.material.uniforms.uPersist.value = this.rtB.texture;
  }

  /** Wipes the trail buffer — used when the screen powers down. */
  flush(renderer) {
    const prevTarget = renderer.getRenderTarget();
    const prevClear = renderer.getClearColor(new THREE.Color());
    const prevAlpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 1);
    renderer.setRenderTarget(this.rtA); renderer.clear(true, false, false);
    renderer.setRenderTarget(this.rtB); renderer.clear(true, false, false);
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
  }

  dispose() {
    this.rtA.dispose();
    this.rtB.dispose();
    this.material.dispose();
    this.persistMaterial.dispose();
    this._quadGeo.dispose();
  }
}

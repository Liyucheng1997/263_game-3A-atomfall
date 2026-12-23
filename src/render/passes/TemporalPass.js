import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FS_VERT } from '../shaders/Common.js';

/**
 * Temporal antialiasing + eye adaptation.
 *
 * The scene camera is jittered by `AtmospherePass`; this pass reprojects last
 * frame's resolve through the depth buffer, clips it to the current frame's
 * neighbourhood in YCoCg, and blends. That is what turns one shading sample,
 * a rotating shadow kernel, a rotating AO kernel and a jittered volumetric
 * march into something that looks supersampled.
 *
 * The first-person weapon occupies the first 1% of the depth range (see
 * `Engine.drawViewmodel`) and is locked to the camera, so it reprojects by
 * identity rather than through the world.
 */

// Halton(2,3), 8 taps — centred.
const HALTON = [];
for (let i = 1; i <= 8; i++) {
  const h = (b) => { let f = 1, r = 0, k = i; while (k > 0) { f /= b; r += f * (k % b); k = Math.floor(k / b); } return r; };
  HALTON.push([h(2) - 0.5, h(3) - 0.5]);
}
export function jitterFor(frame) { return HALTON[frame % HALTON.length]; }

export class TemporalPass extends Pass {
  constructor(atmosphere) {
    super();
    this.needsSwap = true;
    this.atmosphere = atmosphere;
    this._reset = true;
    this._cur = 0;
    this._prevVP = new THREE.Matrix4();
    this._lastPos = new THREE.Vector3();
    this._pos = new THREE.Vector3();
    this.exposure = 1;
    this.adapt = true;

    const mk = () => new THREE.WebGLRenderTarget(4, 4, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false, stencilBuffer: false,
    });
    this.hist = [mk(), mk()];

    this.mat = new THREE.ShaderMaterial({
      name: 'AtomfallTAA',
      uniforms: {
        tCur: { value: null }, tHist: { value: null }, tDepth: { value: atmosphere.depthTexture },
        uTexel: { value: new THREE.Vector2() },
        uInvVP: { value: new THREE.Matrix4() }, uPrevVP: { value: new THREE.Matrix4() },
        uReset: { value: 1 },
      },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv;
        uniform sampler2D tCur, tHist, tDepth;
        uniform vec2 uTexel;
        uniform mat4 uInvVP, uPrevVP;
        uniform float uReset;
        vec3 toY(vec3 c) { return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
        vec3 toRGB(vec3 y) { float t = y.x - y.z; return vec3(t + y.y, y.x + y.z, t - y.y); }
        vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
        vec3 unsquash(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3); }
        vec3 cubic(sampler2D t, vec2 uv) {
          vec2 sz = 1.0 / uTexel, p = uv * sz, c = floor(p - 0.5) + 0.5, f = p - c;
          vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
          vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
          vec2 w12 = w1 + w2, o12 = w2 / w12;
          vec2 a = (c - 1.0) * uTexel, b = (c + o12) * uTexel, d = (c + 2.0) * uTexel;
          vec4 r = vec4(0.0);
          r += vec4(texture2D(t, vec2(b.x, a.y)).rgb, 1.0) * w12.x * w0.y;
          r += vec4(texture2D(t, vec2(a.x, b.y)).rgb, 1.0) * w0.x * w12.y;
          r += vec4(texture2D(t, b).rgb, 1.0) * w12.x * w12.y;
          r += vec4(texture2D(t, vec2(d.x, b.y)).rgb, 1.0) * w3.x * w12.y;
          r += vec4(texture2D(t, vec2(b.x, d.y)).rgb, 1.0) * w12.x * w3.y;
          return max(r.rgb / r.w, vec3(0.0));
        }
        void main() {
          vec3 cur = texture2D(tCur, vUv).rgb;
          if (uReset > 0.5) { gl_FragColor = vec4(cur, 1.0); return; }

          // Closest depth in a cross: silhouettes move with the near surface.
          float d = texture2D(tDepth, vUv).x; vec2 du = vUv;
          vec3 m1 = vec3(0.0), m2 = vec3(0.0);
          vec3 cs = toY(squash(cur));
          vec3 mn = cs, mx = cs;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 o = vUv + vec2(float(x), float(y)) * uTexel;
            vec3 c = toY(squash(texture2D(tCur, o).rgb));
            m1 += c; m2 += c * c; mn = min(mn, c); mx = max(mx, c);
            float dd = texture2D(tDepth, o).x;
            if (dd < d) { d = dd; du = o; }
          }
          vec2 prev = vUv;
          bool vm = d < 0.00995;
          if (!vm) {
            vec4 w = uInvVP * vec4(du * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
            w /= w.w;
            vec4 q = uPrevVP * w;
            prev = vUv + (q.xy / q.w * 0.5 + 0.5) - du;
          }
          if (any(lessThan(prev, vec2(0.0))) || any(greaterThan(prev, vec2(1.0)))) { gl_FragColor = vec4(cur, 1.0); return; }

          vec3 h = toY(squash(cubic(tHist, prev)));
          m1 /= 9.0; m2 /= 9.0;
          vec3 sd = sqrt(max(m2 - m1 * m1, vec3(0.0)));
          float g = vm ? 0.85 : 1.25;
          vec3 lo = max(mn, m1 - g * sd), hi = min(mx, m1 + g * sd);
          vec3 ctr = 0.5 * (lo + hi), ext = 0.5 * (hi - lo) + 1e-4;
          vec3 v = h - ctr, a = abs(v / ext);
          float mxa = max(a.x, max(a.y, a.z));
          if (mxa > 1.0) h = ctr + v / mxa;

          float speed = length((prev - vUv) / uTexel);
          float k = mix(0.075, 0.16, clamp(speed * 0.05, 0.0, 1.0));
          if (vm) k = 0.22;
          vec3 o = unsquash(toRGB(mix(h, cs, k)));
          gl_FragColor = vec4(max(o, vec3(0.0)), 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });

    this.copy = new THREE.ShaderMaterial({
      name: 'AtomfallTAAResolve',
      uniforms: { t: { value: null }, uTexel: { value: new THREE.Vector2() }, uSharp: { value: 0.28 }, uExposure: { value: 1 } },
      vertexShader: FS_VERT,
      fragmentShader: /* glsl */`
        precision highp float;
        varying vec2 vUv; uniform sampler2D t; uniform vec2 uTexel; uniform float uSharp, uExposure;
        void main() {
          vec3 c = texture2D(t, vUv).rgb;
          vec3 n = texture2D(t, vUv + vec2(0.0, uTexel.y)).rgb, s = texture2D(t, vUv - vec2(0.0, uTexel.y)).rgb;
          vec3 e = texture2D(t, vUv + vec2(uTexel.x, 0.0)).rgb, w = texture2D(t, vUv - vec2(uTexel.x, 0.0)).rgb;
          vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
          vec3 sh = clamp(c + (c - (n + s + e + w) * 0.25) * uSharp * 2.0, mn, mx);
          gl_FragColor = vec4(sh * uExposure, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });

    // --- metering ---------------------------------------------------------
    this._lum = new THREE.WebGLRenderTarget(24, 14, {
      type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false,
    });
    this._lumBuf = new Uint16Array(24 * 14 * 4);
    this._lumMat = new THREE.ShaderMaterial({
      uniforms: { t: { value: null } }, vertexShader: FS_VERT,
      fragmentShader: /* glsl */`
        precision highp float; varying vec2 vUv; uniform sampler2D t;
        void main() {
          float l = 0.0;
          for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
            vec2 o = (vec2(float(x), float(y)) - 1.5) / vec2(96.0, 56.0);
            l += log2(max(dot(texture2D(t, vUv + o).rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-4));
          }
          gl_FragColor = vec4(l / 16.0, 0.0, 0.0, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });
    this._metering = false;
    this._target = 1;
    this._fs = new FullScreenQuad(this.mat);
  }

  reset() { this._reset = true; }

  setSize(w, h) {
    w = Math.max(1, Math.floor(w)); h = Math.max(1, Math.floor(h));
    for (const t of this.hist) t.setSize(w, h);
    this.mat.uniforms.uTexel.value.set(1 / w, 1 / h);
    this.copy.uniforms.uTexel.value.set(1 / w, 1 / h);
    this._reset = true;
  }

  _meter(renderer, src) {
    if (this._metering) return;
    this._metering = true;
    this._lumMat.uniforms.t.value = src;
    this._fs.material = this._lumMat;
    renderer.setRenderTarget(this._lum);
    this._fs.render(renderer);
    renderer.readRenderTargetPixelsAsync(this._lum, 0, 0, 24, 14, this._lumBuf).then(() => {
      let sum = 0, wsum = 0;
      for (let y = 0; y < 14; y++) for (let x = 0; x < 24; x++) {
        const v = THREE.DataUtils.fromHalfFloat(this._lumBuf[(y * 24 + x) * 4]);
        // Centre-weighted, and the lower half counts for more than the sky.
        const w = Math.exp(-(((x - 11.5) / 9) ** 2) - (((y - 6) / 6) ** 2));
        sum += v * w; wsum += w;
      }
      this._target = 2 ** (sum / wsum);
      this._metering = false;
    }).catch(() => { this._metering = false; });
  }

  render(renderer, writeBuffer, readBuffer, dt) {
    const at = this.atmosphere;
    const u = this.mat.uniforms;
    this._pos.copy(at.cam.uCameraPosition.value);
    if (this._pos.distanceToSquared(this._lastPos) > 16) this._reset = true;
    this._lastPos.copy(this._pos);

    const src = this.hist[this._cur], dst = this.hist[1 - this._cur];
    u.tCur.value = readBuffer.texture;
    u.tHist.value = src.texture;
    u.uInvVP.value.copy(at.invViewProj);
    u.uPrevVP.value.copy(this._prevVP);
    u.uReset.value = this._reset ? 1 : 0;
    this._fs.material = this.mat;
    renderer.setRenderTarget(dst);
    this._fs.render(renderer);
    this._cur = 1 - this._cur;
    this._prevVP.copy(at.viewProjClean);

    if (this.adapt) {
      this._meter(renderer, dst.texture);
      // Key of ~0.2 with only partial compensation: night must stay night.
      const want = THREE.MathUtils.clamp((0.24 / Math.max(this._target, 0.004)) ** 0.42, 0.72, 1.95);
      const rate = this._reset ? 1 : 1 - Math.exp(-(dt || 0.016) * (want > this.exposure ? 1.1 : 2.6));
      this.exposure += (want - this.exposure) * rate;
    }
    this._reset = false;

    this.copy.uniforms.t.value = dst.texture;
    this.copy.uniforms.uExposure.value = this.adapt ? this.exposure : 1;
    this._fs.material = this.copy;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this._fs.render(renderer);
  }

  dispose() {
    this.hist.forEach((t) => t.dispose());
    this._lum.dispose(); this.mat.dispose(); this.copy.dispose(); this._lumMat.dispose();
  }
}

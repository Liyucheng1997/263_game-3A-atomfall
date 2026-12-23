import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { FS_VERT, GLSL_HASH } from './shaders/Common.js';
import { GLSL_SKY, GLSL_SKY_UNIFORMS } from './shaders/SkyCommon.js';

/**
 * Raymarched volumetric clouds, baked progressively into a dome map.
 *
 * Clouds are kilometres away and the player is not, so parallax between them is
 * negligible: they can be marched into a hemisphere texture instead of into the
 * frame. A handful of tiles is refreshed each frame and two finished domes are
 * cross-faded, which buys 72 view steps with 6 light steps each for a fraction
 * of a millisecond — the quality of an offline march at the cost of a texture
 * read.
 *
 * Map layout: concentric equal-ish-area disc. `uv = 0.5 + 0.5 * n * sqrt(1-y)`
 * keeps the horizon band, which is what a ground-level camera actually sees,
 * well resolved.
 */

export const GLSL_CLOUD_MAP = /* glsl */`
vec2 cloudUv(vec3 d) {
  float y = clamp(d.y, 0.0, 1.0);
  vec2 h = normalize(d.xz + vec2(1e-6));
  return 0.5 + 0.496 * h * sqrt(1.0 - pow(y, 0.62));
}
`;

const NOISE_FRAG = /* glsl */`
  precision highp float;
  varying vec2 vUv;
  uniform float uSlice;
  vec3 hash33(vec3 p, float period) {
    p = mod(p, period);
    p = fract(p * vec3(0.1031, 0.1030, 0.0973) + 0.17);
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx);
  }
  float gnoise(vec3 p, float period) {
    vec3 i = floor(p), f = fract(p);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float r = 0.0;
    float c[8];
    for (int k = 0; k < 8; k++) {
      vec3 o = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
      vec3 g = hash33(i + o, period) * 2.0 - 1.0;
      c[k] = dot(normalize(g + 1e-4), f - o);
    }
    float x0 = mix(mix(c[0], c[1], u.x), mix(c[2], c[3], u.x), u.y);
    float x1 = mix(mix(c[4], c[5], u.x), mix(c[6], c[7], u.x), u.y);
    return mix(x0, x1, u.z);
  }
  float worley(vec3 p, float period) {
    vec3 i = floor(p), f = fract(p);
    float d = 1.0;
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec3 o = vec3(float(x), float(y), float(z));
      vec3 q = o + hash33(i + o, period) - f;
      d = min(d, dot(q, q));
    }
    return 1.0 - sqrt(d);
  }
  void main() {
    vec3 p = vec3(vUv, uSlice);
    float perlin = 0.0, amp = 0.55, per = 4.0;
    for (int o = 0; o < 5; o++) { perlin += amp * gnoise(p * per, per); per *= 2.0; amp *= 0.52; }
    perlin = perlin * 0.85 + 0.5;
    float w1 = worley(p * 5.0, 5.0) * 0.625 + worley(p * 10.0, 10.0) * 0.25 + worley(p * 20.0, 20.0) * 0.125;
    float w2 = worley(p * 10.0, 10.0) * 0.625 + worley(p * 20.0, 20.0) * 0.25 + worley(p * 40.0, 40.0) * 0.125;
    // Perlin-Worley: billows from the Worley, connectivity from the Perlin.
    float pw = clamp((perlin - (w1 - 1.0) * 0.55 - 0.28) / 1.05, 0.0, 1.0);
    gl_FragColor = vec4(pw, w1, w2, perlin);
  }
`;

const MARCH_FRAG = /* glsl */`
  precision highp float;
  precision highp sampler3D;
  varying vec2 vUv;
  ${GLSL_SKY_UNIFORMS}
  uniform sampler3D tVol;
  uniform vec2  uDrift;
  uniform float uCover;
  uniform float uDensity;
  uniform float uDark;
  uniform vec3  uCloudLit;
  uniform vec3  uCloudShadow;
  uniform vec3  uKeyDir;
  uniform float uSeed;
  ${GLSL_HASH}
  ${GLSL_SKY}

  const float RE = 420000.0;       // shrunk planet: the deck visibly curves away
  const float BASE = 1150.0;
  const float TOP  = 3300.0;

  float remap(float v, float a, float b, float c, float d) { return c + (v - a) / (b - a) * (d - c); }

  float shell(vec3 rd, float h) {
    float b = rd.y * RE;
    return -b + sqrt(b * b + 2.0 * RE * h + h * h);
  }

  float density(vec3 p, bool fine) {
    float alt = length(vec3(p.x, p.y + RE, p.z)) - RE;
    float h = clamp((alt - BASE) / (TOP - BASE), 0.0, 1.0);
    vec2 q = p.xz + uDrift;
    // Weather map: where clouds are, and how tall they are allowed to get.
    vec4 w = texture(tVol, vec3(q * 0.0000285, 0.37));
    vec4 w2 = texture(tVol, vec3(q * 0.0000111 + 0.4, 0.81));
    float cov = clamp((w.r * 0.62 + w2.a * 0.52) - (0.86 - uCover * 0.82), 0.0, 1.0) * 1.9;
    cov = clamp(cov, 0.0, 1.0);
    if (cov <= 0.003) return 0.0;
    float tall = mix(0.30, 1.0, smoothstep(0.15, 0.85, cov));
    float prof = smoothstep(0.0, 0.10, h) * (1.0 - smoothstep(tall * 0.45, tall, h));
    vec3 s = vec3(q.x, alt * 1.15, q.y) * 0.000185;
    vec4 n = texture(tVol, s);
    float shape = clamp(remap(n.r, 1.0 - cov * prof, 1.0, 0.0, 1.0), 0.0, 1.0);
    if (shape <= 0.0) return 0.0;
    if (fine) {
      vec4 d = texture(tVol, s * 5.3 + vec3(0.0, uDrift.x * 0.00002, 0.0));
      float det = mix(d.g, 1.0 - d.b, clamp(h * 5.0, 0.0, 1.0));
      shape = clamp(remap(shape, det * 0.36, 1.0, 0.0, 1.0), 0.0, 1.0);
    }
    return shape * uDensity * (0.55 + 0.9 * h);
  }

  float hg(float mu, float g) { float g2 = g * g; return (1.0 - g2) / (12.566 * pow(max(1.0 + g2 - 2.0 * g * mu, 1e-3), 1.5)); }

  void main() {
    vec2 q = (vUv - 0.5) / 0.496;
    float r = length(q);
    if (r > 1.012) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
    float y = pow(max(1.0 - min(r, 1.0) * min(r, 1.0), 0.0), 1.0 / 0.62);
    vec3 rd = normalize(vec3(q / max(r, 1e-4) * sqrt(max(1.0 - y * y, 0.0)), y).xzy);

    float t0 = shell(rd, BASE), t1 = shell(rd, TOP);
    t1 = min(t1, t0 + 14000.0);
    const int N = 72;
    float dt = (t1 - t0) / float(N);
    float jitter = hash12(gl_FragCoord.xy + uSeed);
    float t = t0 + dt * jitter;

    float mu = dot(rd, uKeyDir);
    vec3 sunT = skyTransmittance(max(uKeyDir.y, 0.02) + 0.05);
    float day = skyDayFactor();
    vec3 sun = mix(vec3(0.055, 0.072, 0.115), uSunTint * sunT * uSunIntensity * 0.56, day) * uCloudLit;
    vec3 zen = skyRadiance(vec3(0.0, 1.0, 0.0));
    vec3 hor = skyRadiance(normalize(vec3(rd.x, 0.12, rd.z)));
    vec3 ambTop = mix(zen, hor, 0.35) * 1.05;
    vec3 ambBot = mix(hor * 0.42, uGroundColor * 1.3 * day, 0.30) * uCloudShadow * 2.2 * (1.25 - uDark);

    float phase = mix(hg(mu, 0.78), hg(mu, -0.22), 0.42) * 2.6 + 0.075;
    vec3 L = vec3(0.0);
    float T = 1.0;
    float tw = 0.0, tsum = 0.0;

    for (int i = 0; i < N; i++) {
      if (T < 0.012) break;
      vec3 p = rd * t;
      float d = density(p, true);
      if (d > 0.001) {
        float od = 0.0, ls = 70.0;
        vec3 lp = p;
        for (int j = 0; j < 6; j++) { lp += uKeyDir * ls; od += density(lp, j < 2) * ls; ls *= 1.62; }
        od *= 0.0105;
        // Three-octave multiple scattering: thick cloud stays luminous instead
        // of going to soot the way single scattering does.
        float beer = exp(-od) + 0.42 * exp(-od * 0.26) + 0.17 * exp(-od * 0.07);
        float powder = 1.0 - 0.72 * exp(-d * 26.0 - od * 1.4);
        float alt = length(vec3(p.x, p.y + RE, p.z)) - RE;
        float h = clamp((alt - BASE) / (TOP - BASE), 0.0, 1.0);
        vec3 amb = mix(ambBot, ambTop, smoothstep(0.0, 0.75, h));
        vec3 S = sun * beer * mix(powder, 1.0, smoothstep(0.2, 0.95, mu)) * phase * (1.0 - 0.55 * uDark) + amb * 0.42;
        float ext = d * 0.0105 * dt;
        float a = 1.0 - exp(-ext);
        L += T * S * a;
        tw += t * T * a; tsum += T * a;
        T *= 1.0 - a;
      }
      t += dt;
    }

    // High thin cirrus above the deck.
    float tc = shell(rd, 7200.0);
    vec2 cp = (rd.xz * tc + uDrift * 1.8);
    float c1 = texture(tVol, vec3(cp * vec2(0.0000200, 0.0000520), 0.13)).a;
    float c2 = texture(tVol, vec3(cp * vec2(0.0000700, 0.0001900) + c1 * 0.3, 0.55)).r;
    float ci = smoothstep(0.50, 0.92, c1 * 0.66 + c2 * 0.52) * 0.34;
    vec3 Lc = (sun * (0.13 + hg(mu, 0.7) * 0.8) + ambTop * 0.4);
    L += T * Lc * ci;
    T *= 1.0 - ci;

    // Distant cloud dissolves into the same haze the terrain does.
    float dist = tsum > 0.0 ? tw / tsum : 40000.0;
    float haze = 1.0 - exp(-dist * 0.0000155);
    vec3 back = skyRadiance(normalize(vec3(rd.x, max(rd.y, 0.004), rd.z)));
    L = mix(L, back * (1.0 - T), haze);
    float hf = smoothstep(0.0, 0.05, rd.y);
    L *= hf; T = mix(1.0, T, hf);
    gl_FragColor = vec4(L, T);
  }
`;

export class CloudDome {
  constructor(renderer, skyUniforms) {
    this.renderer = renderer;
    this.size = 1280;
    this.grid = 8;
    this.tilesPerFrame = 2;
    this._tile = 0;
    this._front = 0;
    this._quad = new FullScreenQuad();
    this._saveVp = new THREE.Vector4();
    this._saveSc = new THREE.Vector4();

    this.volume = this._bakeNoise(renderer);
    this._makeTargets();

    this.material = new THREE.ShaderMaterial({
      name: 'AtomfallCloudMarch',
      uniforms: {
        ...skyUniforms,
        tVol: { value: this.volume.texture },
        uDrift: { value: new THREE.Vector2() },
        uCover: { value: 0.5 },
        uDensity: { value: 1.0 },
        uDark: { value: 0.3 },
        uCloudLit: { value: new THREE.Color(1, 1, 1) },
        uCloudShadow: { value: new THREE.Color(0.4, 0.4, 0.42) },
        uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
        uSeed: { value: 0 },
      },
      vertexShader: FS_VERT,
      fragmentShader: MARCH_FRAG,
      depthTest: false, depthWrite: false,
    });
    /** Bound into the sky shader. */
    this.out = {
      tCloudA: { value: this.targets[0].texture },
      tCloudB: { value: this.targets[1].texture },
      uCloudMix: { value: 0 },
    };
    this._ready = false;
  }

  _makeTargets() {
    this.targets?.forEach((t) => t.dispose());
    const mk = () => new THREE.WebGLRenderTarget(this.size, this.size, {
      type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false, stencilBuffer: false,
    });
    // Two finished domes to fade between plus one being painted.
    this.targets = [mk(), mk(), mk()];
    this._order = [0, 1, 2];
  }

  _bakeNoise(renderer) {
    const N = 96;
    const rt = new THREE.WebGL3DRenderTarget(N, N, N, {
      type: THREE.UnsignedByteType, format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      depthBuffer: false,
    });
    rt.texture.wrapS = rt.texture.wrapT = rt.texture.wrapR = THREE.RepeatWrapping;
    const m = new THREE.ShaderMaterial({
      uniforms: { uSlice: { value: 0 } }, vertexShader: FS_VERT, fragmentShader: NOISE_FRAG,
      depthTest: false, depthWrite: false,
    });
    this._quad.material = m;
    const prev = renderer.getRenderTarget();
    for (let i = 0; i < N; i++) {
      m.uniforms.uSlice.value = (i + 0.5) / N;
      renderer.setRenderTarget(rt, i);
      this._quad.render(renderer);
    }
    renderer.setRenderTarget(prev);
    m.dispose();
    return rt;
  }

  setQuality(level) {
    const size = level === 'low' ? 640 : level === 'medium' ? 1024 : 1280;
    this.tilesPerFrame = level === 'low' ? 1 : 2;
    if (size === this.size) return;
    this.size = size;
    this._makeTargets();
    this.invalidate();
  }

  invalidate() { this._ready = false; }

  /** @param {object} w live weather struct */
  sync(w, keyDir, elapsed) {
    const u = this.material.uniforms;
    // Weather speaks in thresholds (lower = more cloud); convert to coverage.
    u.uCover.value = THREE.MathUtils.clamp(0.98 - w.stratusCover * 0.98 + (w.stratusOpacity - 0.38) * 0.42, 0.05, 1);
    u.uDensity.value = 0.75 + w.stratusOpacity * 0.75;
    u.uDark.value = THREE.MathUtils.clamp((w.stratusDark - 0.40) * 1.7, 0, 0.85);
    u.uCloudLit.value.setRGB(...w.cloudLit);
    u.uCloudShadow.value.setRGB(...w.cloudShadow);
    u.uKeyDir.value.copy(keyDir);
    const a = (w.windDir * Math.PI) / 180;
    u.uDrift.value.set(Math.cos(a), Math.sin(a)).multiplyScalar(elapsed * w.windSpeed * 9);
  }

  _paint(target, x, y, w, h) {
    const r = this.renderer;
    target.scissorTest = true;
    target.scissor.set(x, y, w, h);
    r.setRenderTarget(target);
    this._quad.material = this.material;
    this._quad.render(r);
    target.scissorTest = false;
  }

  /** Call once per frame. Paints a few tiles; swaps when a dome completes. */
  update() {
    const r = this.renderer;
    const prev = r.getRenderTarget();
    const [a, b, w] = this._order;
    if (!this._ready) {
      this.material.uniforms.uSeed.value = 0;
      for (const i of [a, b]) this._paint(this.targets[i], 0, 0, this.size, this.size);
      this.out.tCloudA.value = this.targets[a].texture;
      this.out.tCloudB.value = this.targets[b].texture;
      this.out.uCloudMix.value = 0;
      this._tile = 0;
      this._ready = true;
      r.setRenderTarget(prev);
      return;
    }
    const total = this.grid * this.grid;
    const s = this.size / this.grid;
    for (let k = 0; k < this.tilesPerFrame && this._tile < total; k++, this._tile++) {
      const tx = this._tile % this.grid, ty = (this._tile / this.grid) | 0;
      this._paint(this.targets[w], tx * s, ty * s, s, s);
    }
    this.out.uCloudMix.value = this._tile / total;
    if (this._tile >= total) {
      this._order = [b, w, a];
      this.out.tCloudA.value = this.targets[b].texture;
      this.out.tCloudB.value = this.targets[w].texture;
      this.out.uCloudMix.value = 0;
      this._tile = 0;
    }
    r.setRenderTarget(prev);
  }

  dispose() {
    this.targets.forEach((t) => t.dispose());
    this.volume.dispose();
    this.material.dispose();
    this._quad.dispose();
  }
}

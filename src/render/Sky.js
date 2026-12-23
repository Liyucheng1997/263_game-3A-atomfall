import * as THREE from 'three';
import { GLSL_HASH } from './shaders/Common.js';
import { GLSL_SKY, GLSL_SKY_UNIFORMS } from './shaders/SkyCommon.js';
import { cloudNoiseTexture } from './NoiseTextures.js';
import { GLSL_CLOUD_MAP } from './CloudDome.js';

/**
 * The sky dome.
 *
 * A unit sphere pinned to the camera, drawn first with depth test *and* depth
 * write off so it can never occlude anything and so every unwritten depth texel
 * stays at 1.0 — which is what the god-ray occlusion mask keys off.
 *
 * On top of the shared scattering model (`shaders/SkyCommon.js`) this adds:
 *   · a limb-darkened sun disc reddened by its own air mass, plus an aureole
 *   · two cloud decks — high thin cirrus and a heavy dirty stratus band —
 *     projected onto horizontal planes so they converge properly at the horizon
 *   · stars with a galactic band, a cratered moon, and a green auroral glow
 *     from atmospheric contamination
 *   · an ordered-ish dither, because an 8-bit sky gradient bands horribly
 */
export class Sky {
  /** @param {object} skyUniforms shared block from `makeSkyUniforms()` */
  constructor(skyUniforms, cloudOut) {
    this.noise = cloudNoiseTexture();

    /** Sky-only uniforms. The scattering block is shared by reference. */
    this.uniforms = {
      ...skyUniforms,
      ...cloudOut,
      tNoise: { value: this.noise },
      uTime: { value: 0 },
      uSunDiscSize: { value: 0.999955 },  // cos(angular radius); larger = smaller sun
      uSunDiscGain: { value: 26.0 },
      uAureole: { value: 1.0 },

      uStars: { value: 1.0 },
      uMoonDirection: { value: new THREE.Vector3(0.3, 0.5, 0.8) },
      uMoonGain: { value: 1.0 },
      uAurora: { value: 0.0 },
      uAuroraColor: { value: new THREE.Color(0.16, 0.70, 0.34) },
      uDither: { value: 1.0 },
    };

    this.material = new THREE.ShaderMaterial({
      name: 'AtomfallSky',
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vDir = wp.xyz - cameraPosition;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        varying vec3 vDir;

        ${GLSL_SKY_UNIFORMS}
        uniform sampler2D tNoise;
        uniform float uTime;
        uniform sampler2D tCloudA;
        uniform sampler2D tCloudB;
        uniform float uCloudMix;
        uniform float uSunDiscSize;
        uniform float uSunDiscGain;
        uniform float uAureole;
        uniform float uStars;
        uniform vec3  uMoonDirection;
        uniform float uMoonGain;
        uniform float uAurora;
        uniform vec3  uAuroraColor;
        uniform float uDither;

        ${GLSL_HASH}
        ${GLSL_SKY}

        ${GLSL_CLOUD_MAP}

        void main() {
          vec3 dir = normalize(vDir);
          float day = skyDayFactor();
          float mu = clamp(dot(dir, uSunDirection), -1.0, 1.0);

          vec3 col = skyRadiance(dir);
          vec3 zenith = skyRadiance(vec3(0.0, 1.0, 0.0));
          vec3 sunT = skyTransmittance(uSunDirection.y);
          vec3 sunLight = uSunTint * sunT * uSunIntensity * 0.062 * day;

          // ---------------------------------------------------------- night sky
          if (day < 0.995) {
            float nightAmt = 1.0 - day;
            float above = smoothstep(-0.03, 0.14, dir.y);

            // Stars — cell hash, sparse, twinkling.
            vec3 sc = dir * 190.0;
            vec3 cell = floor(sc);
            float h = hash13(cell);
            vec3 off = vec3(hash13(cell + 1.73), hash13(cell + 3.11), hash13(cell + 5.37)) - 0.5;
            float sd = length(fract(sc) - 0.5 - off * 0.7);
            float mag = smoothstep(0.984, 1.0, h);
            float twinkle = 0.55 + 0.45 * sin(uTime * 2.6 + h * 97.0);
            float star = smoothstep(0.19, 0.0, sd) * mag * twinkle;

            // Galactic band: a soft noisy great circle, tilted off vertical.
            vec3 pole = normalize(vec3(0.42, 0.78, -0.46));
            float bandT = exp(-pow(dot(dir, pole) * 2.7, 2.0));
            float bandN = texture2D(tNoise, vec2(atan(dir.z, dir.x) * 0.16, dir.y * 0.55)).g;
            float band = bandT * (0.25 + 0.75 * bandN);

            col += (vec3(0.85, 0.88, 1.0) * star * 2.1 + vec3(0.30, 0.33, 0.46) * band * 0.055)
                 * nightAmt * above * uStars;

            // Moon: disc with craters plus a wide halo.
            float md = dot(dir, uMoonDirection);
            float disc = smoothstep(0.99900, 0.99945, md);
            vec3 tg = normalize(cross(uMoonDirection, vec3(0.0, 1.0, 0.0)) + vec3(1e-4));
            vec3 bt = cross(uMoonDirection, tg);
            vec2 muv = vec2(dot(dir, tg), dot(dir, bt)) * 26.0;
            float crater = texture2D(tNoise, muv * 0.5 + 0.31).r;
            col += vec3(0.90, 0.91, 0.98) * (0.60 + 0.62 * crater) * 2.6 * disc * nightAmt * uMoonGain;
            col += vec3(0.34, 0.40, 0.56) * pow(max(md, 0.0), 260.0) * 0.55 * nightAmt * uMoonGain;

            // Auroral contamination glow — atmospheric fallout, not solar wind.
            if (uAurora > 0.001) {
              float hband = smoothstep(0.01, 0.40, dir.y) * smoothstep(0.92, 0.28, dir.y);
              vec2 ap = vec2(atan(dir.z, dir.x) * 0.30, dir.y * 1.9);
              float a1 = texture2D(tNoise, ap * vec2(1.0, 0.55) + vec2(uTime * 0.010, 0.0)).r;
              float a2 = texture2D(tNoise, ap * vec2(2.4, 0.85) + vec2(-uTime * 0.017, 0.37)).g;
              float curtain = pow(clamp(a1 * 0.72 + a2 * 0.58 - 0.46, 0.0, 1.0), 1.7);
              col += uAuroraColor * curtain * hband * uAurora * nightAmt * 1.6;
            }
          }

          // ------------------------------------------------------------ the sun
          float discM = smoothstep(uSunDiscSize, uSunDiscSize + 0.00004, mu);
          float limb = clamp((mu - uSunDiscSize) / max(1e-5, 1.0 - uSunDiscSize), 0.0, 1.0);
          col += uSunTint * sunT * uSunDiscGain * (0.68 + 0.46 * sqrt(limb)) * discM * day;
          // Aureole: the tight forward-scattering halo dust always produces.
          col += uSunTint * sunT * pow(max(mu, 0.0), 1400.0) * 5.5 * day * uAureole;
          col += uSunTint * sunT * pow(max(mu, 0.0), 26.0) * 0.07 * day * uAureole * uTurbidity * 0.34;

          // ------------------------------------------------- volumetric clouds
          vec2 cuv = cloudUv(dir);
          vec4 cloud = mix(texture2D(tCloudA, cuv), texture2D(tCloudB, cuv), uCloudMix);
          col = col * cloud.a + cloud.rgb;

          // Dither. Relative, so it survives the tone curve at both ends.
          float dth = (hash12(gl_FragCoord.xy) - 0.5);
          col *= 1.0 + dth * 0.0055 * uDither;
          col += dth * 0.0009 * uDither;

          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
        }
      `,
      side: THREE.BackSide,
      // Depth-tested but never depth-writing: the dome sits beyond everything
      // so it only fills empty pixels, and every sky texel keeps depth 1.0 —
      // which is exactly what the god-ray occlusion mask keys on. Drawing it
      // last also lets the depth test reject every pixel the world covers.
      // A high renderOrder additionally means RENDER's sky wins if another
      // module has left a backdrop dome in the scene.
      depthTest: true,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    });

    this.radius = 3200;
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), this.material);
    this.mesh.scale.setScalar(this.radius);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10000;
    this.mesh.name = 'atomfall.sky';
  }

  /** Pin the dome to the camera and advance cloud drift. Call every frame. */
  update(elapsed, camera) {
    this.uniforms.uTime.value = elapsed;
    this.mesh.position.copy(camera.position);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}

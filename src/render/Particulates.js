import * as THREE from 'three';
import { mulberry32, hashSeed } from '../core/Noise.js';

/**
 * Wind-driven airborne particulate — the stuff that makes a light shaft
 * readable and an empty street feel like weather rather than a diorama.
 *
 * Two `Points` systems, two draw calls, zero per-frame CPU work: every particle
 * drifts, falls and wraps inside a box centred on the camera *in the vertex
 * shader*, so the field is effectively infinite and nothing is ever allocated.
 *
 *   near  — fine motes a few metres out, brightest when back-lit
 *   far   — larger debris and gust-borne litter out to ~110 m
 */
class ParticleField {
  constructor({ count, box, size, color, opacity, fall, swirl, seed, sizeVariance }) {
    const rand = mulberry32(hashSeed(seed));
    const pos = new Float32Array(count * 3);
    const aSeed = new Float32Array(count);
    const aScale = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = rand() * box;
      pos[i * 3 + 1] = rand() * box;
      pos[i * 3 + 2] = rand() * box;
      aSeed[i] = rand();
      aScale[i] = 1 + (rand() - 0.5) * 2 * sizeVariance;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 1));
    geo.setAttribute('aScale', new THREE.BufferAttribute(aScale, 1));
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);

    this.material = new THREE.ShaderMaterial({
      name: 'AtomfallParticulate',
      uniforms: {
        uTime: { value: 0 },
        uCamPos: { value: new THREE.Vector3() },
        uWind: { value: new THREE.Vector3(1, 0, 0.3) },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunColor: { value: new THREE.Color(1, 0.9, 0.75) },
        uColor: { value: new THREE.Color(color) },
        uBox: { value: box },
        uSize: { value: size },
        uFall: { value: fall },
        uSwirl: { value: swirl },
        uOpacity: { value: opacity },
        uPixelRatio: { value: 1 },
        uGlow: { value: 1.0 },
      },
      vertexShader: /* glsl */ `
        attribute float aSeed;
        attribute float aScale;
        uniform float uTime;
        uniform vec3  uCamPos;
        uniform vec3  uWind;
        uniform vec3  uSunDir;
        uniform float uBox;
        uniform float uSize;
        uniform float uFall;
        uniform float uSwirl;
        uniform float uPixelRatio;
        varying float vFade;
        varying float vLit;
        varying float vSeed;

        void main() {
          vec3 p = position;
          float s = aSeed;
          p += uWind * uTime * (0.55 + s * 0.9);
          p.y -= uFall * uTime * (0.4 + s * 1.3);
          p.x += sin(uTime * (0.5 + s * 0.9) + s * 41.0) * uSwirl;
          p.y += sin(uTime * (0.8 + s * 0.6) + s * 17.0) * uSwirl * 0.7;
          p.z += cos(uTime * (0.6 + s * 0.7) + s * 29.0) * uSwirl;

          vec3 origin = uCamPos - vec3(uBox * 0.5);
          vec3 wp = mod(p - origin, vec3(uBox)) + origin;
          vec3 rel = wp - uCamPos;

          // Fade at the wrap boundary so respawns are never visible.
          float m = max(max(abs(rel.x), abs(rel.y)), abs(rel.z)) / (uBox * 0.5);
          vFade = smoothstep(1.0, 0.62, m);

          vec4 mv = modelViewMatrix * vec4(wp, 1.0);
          float dist = max(-mv.z, 0.05);
          vFade *= smoothstep(0.28, 1.1, dist);

          // Forward scattering: a mote between the eye and the sun lights up.
          vLit = pow(max(dot(normalize(rel), uSunDir), 0.0), 3.0);
          vSeed = s;

          gl_PointSize = clamp(uSize * aScale * uPixelRatio / dist, 0.9, 42.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        precision mediump float;
        uniform vec3  uColor;
        uniform vec3  uSunColor;
        uniform float uOpacity;
        uniform float uGlow;
        varying float vFade;
        varying float vLit;
        varying float vSeed;

        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.08, d) * vFade * uOpacity;
          if (a < 0.004) discard;
          vec3 col = uColor + uSunColor * vLit * uGlow * 1.6;
          gl_FragColor = vec4(col, a);
        }
      `,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: THREE.NormalBlending,
      fog: false,
      toneMapped: false,
    });

    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    this.points.name = 'atomfall.particulate';
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

export class Particulates {
  constructor() {
    this.near = new ParticleField({
      count: 1400, box: 26, size: 5.2, color: 0x9a8f78, opacity: 0.30,
      fall: 0.16, swirl: 0.55, seed: 'atomfall-motes', sizeVariance: 0.55,
    });
    this.far = new ParticleField({
      count: 700, box: 150, size: 22.0, color: 0x8a7c62, opacity: 0.13,
      fall: 0.45, swirl: 2.6, seed: 'atomfall-debris', sizeVariance: 0.7,
    });
    this.group = new THREE.Group();
    this.group.name = 'atomfall.particulates';
    this.group.add(this.near.points, this.far.points);

    this._wind = new THREE.Vector3(1, 0, 0.34);
  }

  addTo(scene) { scene.add(this.group); }

  /**
   * @param {number} elapsed seconds
   * @param {THREE.Camera} camera
   * @param {THREE.Vector3} sunDir
   * @param {THREE.Color} sunColor
   * @param {object} w  { nearDust, farDebris, dustColor, dustFall, dustSize, windSpeed, windDir }
   * @param {number} pixelRatio
   */
  update(elapsed, camera, sunDir, sunColor, w, pixelRatio) {
    const rad = (w.windDir * Math.PI) / 180;
    this._wind.set(Math.cos(rad), 0, Math.sin(rad)).multiplyScalar(w.windSpeed);

    for (const f of [this.near, this.far]) {
      const u = f.material.uniforms;
      u.uTime.value = elapsed;
      u.uCamPos.value.copy(camera.position);
      u.uSunDir.value.copy(sunDir);
      u.uSunColor.value.copy(sunColor);
      u.uPixelRatio.value = pixelRatio;
      u.uWind.value.copy(this._wind);
    }

    const n = this.near.material.uniforms;
    n.uOpacity.value = 0.30 * w.nearDust;
    n.uColor.value.setRGB(w.dustColor[0], w.dustColor[1], w.dustColor[2]);
    n.uFall.value = 0.16 + w.dustFall * 0.9;
    n.uSize.value = 5.2 * w.dustSize;
    this.near.points.visible = w.nearDust > 0.01;

    const f = this.far.material.uniforms;
    f.uOpacity.value = 0.13 * w.farDebris;
    f.uColor.value.setRGB(w.dustColor[0] * 0.9, w.dustColor[1] * 0.9, w.dustColor[2] * 0.9);
    f.uFall.value = 0.45 + w.dustFall * 2.2;
    f.uWind.value.multiplyScalar(2.1);
    f.uSize.value = 22.0 * w.dustSize;
    this.far.points.visible = w.farDebris > 0.01;
  }

  dispose() {
    this.near.dispose();
    this.far.dispose();
    this.group.parent?.remove(this.group);
  }
}

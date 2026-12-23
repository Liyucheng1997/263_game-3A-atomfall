import * as THREE from 'three';
import { Simplex, mulberry32, clamp, lerp, smoothstep } from '../../core/Noise.js';

/**
 * MaterialLibrary — everything a 1950s arms factory would have had on the
 * shelf, generated in code.
 *
 * Eight base grunge sheets (steel, cast iron, walnut, bakelite, chipped paint,
 * leather, copper patina, rubber) are baked once into 256² canvases with
 * matched albedo / roughness / normal, then tinted and re-tiled into ~30
 * materials. Tinting rather than re-baking keeps boot under a frame or two and
 * keeps the VRAM bill at ~6 MB for the whole arsenal.
 *
 * ART owns the world's look; where it publishes a generic material that suits a
 * weapon surface (rubber, leather, webbing, glass) we clone theirs so the gun
 * shares the project's palette. The hero surfaces — gunmetal, walnut, bakelite —
 * stay ours because a weapon 30 cm from the lens needs texel density an order of
 * magnitude finer than a building wall.
 */

/**
 * 192² rather than 256². The sheets tile at repeat 0.55-2.2 over parts around
 * 10 cm across, so the extra resolution was invisible while costing ~4 s of
 * boot on a cold JIT (655k simplex samples for the fields plus eight bakes).
 */
const SIZE = 192;

/**
 * Bare metal where hands and holsters have been. `aEdge` is 1 on chamfers (see
 * GeoKit) and breaks up through noise; flats pick up a few long scratches.
 */
function wearEdges(mat, amount) {
  if (amount <= 0) return;
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n attribute float aEdge; varying float vEdge; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vEdge = aEdge; vWP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vEdge; varying vec3 vWP;
        float wh( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
        float wn( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( mix( wh( i ), wh( i + vec3( 1, 0, 0 ) ), f.x ), mix( wh( i + vec3( 0, 1, 0 ) ), wh( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                      mix( mix( wh( i + vec3( 0, 0, 1 ) ), wh( i + vec3( 1, 0, 1 ) ), f.x ), mix( wh( i + vec3( 0, 1, 1 ) ), wh( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        float wN = wn( vWP * 210.0 ) * 0.55 + wn( vWP * 640.0 ) * 0.30 + wn( vWP * 60.0 ) * 0.35;
        float wE = smoothstep( 0.52, 0.68, vEdge * 0.62 + wN * 0.42 - 0.16 );
        float wS = smoothstep( 0.80, 0.86, wn( vec3( vWP.x * 900.0, vWP.y * 900.0, vWP.z * 26.0 ) ) ) * smoothstep( 0.55, 0.75, wn( vWP * 42.0 ) ) * 0.5;
        float wear = clamp( max( wE, wS ) * ${amount.toFixed(2)}, 0.0, 1.0 );
        diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.40, 0.385, 0.36 ), wear );
        diffuseColor.rgb *= 0.80 + 0.30 * wn( vWP * 38.0 );`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix( roughnessFactor + ( wn( vWP * 90.0 ) - 0.5 ) * 0.16, 0.30, wear );')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = mix( metalnessFactor, 1.0, wear );');
  };
  mat.customProgramCacheKey = () => `atomfall-wear-${amount}`;
}

/**
 * Oiled walnut, turned from the solid: growth rings are a distance field in
 * object space, so the figure runs *through* a stock and round its corners
 * instead of being a decal on each face.
 */
function woodGrain(mat, old) {
  mat.map = null; mat.normalMap = null; mat.roughnessMap = null; mat.color.set(0xffffff);
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vWP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWP;
        float wh( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
        float wn( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
          return mix( mix( mix( wh( i ), wh( i + vec3( 1, 0, 0 ) ), f.x ), mix( wh( i + vec3( 0, 1, 0 ) ), wh( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
                      mix( mix( wh( i + vec3( 0, 0, 1 ) ), wh( i + vec3( 1, 0, 1 ) ), f.x ), mix( wh( i + vec3( 0, 1, 1 ) ), wh( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }`)
      .replace('#include <map_fragment>', `
        vec3 gp = vWP * vec3( 1.0, 1.0, 0.16 );
        float gw = wn( gp * 26.0 ) + 0.5 * wn( gp * 61.0 );
        float gr = length( ( vWP.xy + vec2( 0.031, 0.052 ) ) * 1.0 + ( gw - 0.75 ) * 0.011 ) * 330.0 + vWP.z * 5.0;
        float ring = fract( gr ); ring = smoothstep( 0.0, 0.75, ring ) * smoothstep( 1.0, 0.86, ring );
        float pore = smoothstep( 0.62, 0.80, wn( vec3( vWP.xy * 1500.0, vWP.z * 95.0 ) ) );
        float fig = wn( vec3( vWP.xy * 34.0, vWP.z * 11.0 ) );
        vec3 wd = mix( vec3( 0.115, 0.050, 0.020 ), vec3( 0.330, 0.165, 0.070 ), ring * 0.62 + fig * 0.42 );
        wd *= 1.0 - pore * 0.45; ${old ? 'wd = mix( wd, vec3( dot( wd, vec3( 0.4 ) ) ) * vec3( 1.15, 1.05, 0.92 ), 0.55 ) * 1.25;' : ''}
        float scuff = smoothstep( 0.72, 0.84, wn( vec3( vWP.x * 60.0, vWP.y * 700.0, vWP.z * 40.0 ) ) * 0.6 + wn( vWP * 48.0 ) * 0.5 );
        wd = mix( wd, vec3( 0.36, 0.23, 0.13 ), scuff * 0.35 );
        diffuseColor.rgb = wd * vec3(0.26, 0.245, 0.24);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( roughness * ( 0.80 + pore * 0.5 + scuff * 0.3 ), 0.1, 1.0 );');
  };
  mat.customProgramCacheKey = () => `atomfall-walnut-${old ? 1 : 0}`;
}

/** Keys we are willing to source from ART if it offers them. */
const ART_ALIASES = {
  rubber: 'rubber',
  leather: 'leather',
  webbing: 'canvas',
  glassClear: 'glass',
};

export class MaterialLibrary {
  constructor(ctx) {
    this.ctx = ctx;
    this.art = ctx?.get?.('art') ?? null;
    this.artEnabled = true;
    this._mats = new Map();
    this._tex = new Map();
    this._fields = null;
    /** Live multiplier on every material's env contribution — the viewmodel's
     *  ambient term, driven from RENDER each frame. */
    this.envIntensity = 1;
    this.envMap = null;
    this._rand = mulberry32(0xA70FA11);
    this.palette = this._resolvePalette();
  }

  // ------------------------------------------------------------- palette

  _resolvePalette() {
    const p = {
      bone: new THREE.Color('#cfc6b0'),
      rust: new THREE.Color('#8a4a24'),
      olive: new THREE.Color('#4d5238'),
      ochre: new THREE.Color('#a8834a'),
      turquoise: new THREE.Color('#6ea9a4'),
      phosphor: new THREE.Color('#7dff9a'),
      cream: new THREE.Color('#b9ae94'),
      redComet: new THREE.Color('#8c3626'),
    };
    const ap = this.art?.palette;
    if (ap) {
      for (const k of Object.keys(p)) {
        const c = ap[k];
        if (c && c.isColor) p[k] = c.clone();
      }
    }
    return p;
  }

  // --------------------------------------------------------- noise fields

  _buildFields() {
    if (this._fields) return this._fields;
    const n = SIZE * SIZE;
    const coarse = new Float32Array(n);
    const mid = new Float32Array(n);
    const fine = new Float32Array(n);
    const s1 = new Simplex(0x51EE1);
    const s2 = new Simplex(0x9A17E5);

    // Tileable-ish: sample on a torus so the seams don't read at gun scale.
    const TAU = Math.PI * 2;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        const u = (x / SIZE) * TAU;
        const v = (y / SIZE) * TAU;
        const cx = Math.cos(u), sx = Math.sin(u);
        const cy = Math.cos(v), sy = Math.sin(v);

        let a = 0, amp = 1, norm = 0, f = 1.6;
        for (let o = 0; o < 3; o++) {
          a += amp * s1.noise3(cx * f, sx * f, (cy + sy) * f * 0.5);
          norm += amp; amp *= 0.55; f *= 2.1;
        }
        coarse[i] = clamp(a / norm * 0.5 + 0.5, 0, 1);

        a = 0; amp = 1; norm = 0; f = 5.5;
        for (let o = 0; o < 4; o++) {
          a += amp * s2.noise3(cx * f, sx * f, cy * f + sy * f * 0.35);
          norm += amp; amp *= 0.5; f *= 2.05;
        }
        mid[i] = clamp(a / norm * 0.5 + 0.5, 0, 1);

        a = 0; amp = 1; norm = 0; f = 22;
        for (let o = 0; o < 3; o++) {
          a += amp * s1.noise3(cx * f, sx * f, cy * f * 0.8 + 4.1);
          norm += amp; amp *= 0.5; f *= 2.3;
        }
        fine[i] = clamp(a / norm * 0.5 + 0.5, 0, 1);
      }
    }
    this._fields = { coarse, mid, fine };
    return this._fields;
  }

  // ------------------------------------------------------------ baking

  /**
   * @param {string} id
   * @param {(x,y,i,F,rnd)=>[number,number,number,number,number]} shade
   *        returns [r, g, b, roughness, height] all 0..1
   */
  _bake(id, shade, { normalStrength = 1.6, aniso = 8 } = {}) {
    const cached = this._tex.get(id);
    if (cached) return cached;

    const F = this._buildFields();
    const rnd = mulberry32(0xC0FFEE ^ id.length * 2654435761);
    const n = SIZE * SIZE;
    const alb = new Uint8ClampedArray(n * 4);
    const rgh = new Uint8ClampedArray(n * 4);
    const hgt = new Float32Array(n);

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        const out = shade(x, y, i, F, rnd);
        const o4 = i * 4;
        alb[o4] = out[0] * 255; alb[o4 + 1] = out[1] * 255; alb[o4 + 2] = out[2] * 255; alb[o4 + 3] = 255;
        const r = out[3] * 255;
        rgh[o4] = r; rgh[o4 + 1] = r; rgh[o4 + 2] = r; rgh[o4 + 3] = 255;
        hgt[i] = out[4];
      }
    }

    // Sobel the height field into a tangent-space normal map.
    const nrm = new Uint8ClampedArray(n * 4);
    const at = (x, y) => hgt[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1))
                 - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
        const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1))
                 - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
        let nx = -dx * normalStrength, ny = -dy * normalStrength, nz = 1;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        const o4 = (y * SIZE + x) * 4;
        nrm[o4] = (nx * 0.5 + 0.5) * 255;
        nrm[o4 + 1] = (ny * 0.5 + 0.5) * 255;
        nrm[o4 + 2] = (nz * 0.5 + 0.5) * 255;
        nrm[o4 + 3] = 255;
      }
    }

    const mk = (data, srgb) => {
      const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.anisotropy = aniso;
      t.needsUpdate = true;
      return t;
    };

    const set = { map: mk(alb, true), roughnessMap: mk(rgh, false), normalMap: mk(nrm, false) };
    this._tex.set(id, set);
    return set;
  }

  // ------------------------------------------------------- shade recipes

  _sheetSteel() {
    return this._bake('steel', (x, y, i, F, rnd) => {
      const c = F.coarse[i], m = F.mid[i], f = F.fine[i];
      // milling marks: fine parallel arcs along U
      const mill = Math.sin(y * 1.7 + m * 5.5) * 0.5 + 0.5;
      // deep scratches carved by a threshold on the fine field
      const scratch = smoothstep(0.79, 0.86, f * 0.6 + Math.abs(Math.sin(x * 0.31 + y * 0.11)) * 0.4);
      // grime settles in the low field, rust blooms where coarse is high
      const grime = smoothstep(0.34, 0.02, c) * 0.55;
      const rustMask = smoothstep(0.64, 0.88, c * 0.65 + m * 0.35);

      let base = 0.66 + mill * 0.045 + f * 0.05 + m * 0.03;
      // Scratch highlights are kept quiet: at ADS a scope body fills the frame
      // and a bright speckle mask reads as sensor noise, not machined steel.
      base += scratch * 0.11;
      base -= grime * 0.24;

      let r = base * 1.0, g = base * 0.995, b = base * 1.02;
      // rust bleed: warm, and it runs downward
      const bleed = rustMask * (0.55 + 0.45 * smoothstep(0.0, 0.5, (y % 64) / 64));
      r = lerp(r, 0.44 + m * 0.16, bleed);
      g = lerp(g, 0.21 + m * 0.09, bleed);
      b = lerp(b, 0.11 + m * 0.05, bleed);

      const rough = clamp(0.52 - scratch * 0.18 + grime * 0.3 + bleed * 0.36 - mill * 0.04, 0.26, 0.98);
      const h = clamp(0.5 + (f - 0.5) * 0.35 + scratch * 0.16 - bleed * 0.25 + mill * 0.05, 0, 1);
      return [r, g, b, rough, h];
    }, { normalStrength: 0.81 });
  }

  _sheetCast() {
    return this._bake('cast', (x, y, i, F) => {
      const c = F.coarse[i], m = F.mid[i], f = F.fine[i];
      const pit = smoothstep(0.72, 0.92, m * 0.7 + f * 0.3);
      const base = 0.26 + c * 0.09 + f * 0.07 - pit * 0.12;
      const rustMask = smoothstep(0.6, 0.9, c * 0.7 + f * 0.3);
      let r = base, g = base * 0.96, b = base * 0.93;
      r = lerp(r, 0.40, rustMask * 0.8);
      g = lerp(g, 0.19, rustMask * 0.8);
      b = lerp(b, 0.10, rustMask * 0.8);
      return [r, g, b, clamp(0.72 + pit * 0.2 + rustMask * 0.12, 0.2, 1), clamp(0.5 - pit * 0.4 + f * 0.25, 0, 1)];
    }, { normalStrength: 1.86 });
  }

  _sheetWood() {
    return this._bake('wood', (x, y, i, F) => {
      const c = F.coarse[i], m = F.mid[i], f = F.fine[i];
      // Growth rings: warp X by a low-frequency field, then band it.
      const warp = (c - 0.5) * 26 + (m - 0.5) * 9;
      const ring = Math.abs(((x + warp) % 17) / 17 - 0.5) * 2;
      const grain = smoothstep(0.15, 0.9, ring);
      const pore = smoothstep(0.62, 0.86, f);
      let l = 0.20 + grain * 0.16 + m * 0.05 - pore * 0.07;
      // sun-bleach on one side, oil-dark in the checkering
      const bleach = smoothstep(0.55, 0.95, c) * 0.16;
      l += bleach;
      const r = l * 1.0, g = l * 0.66 + 0.008, b = l * 0.40;
      const rough = clamp(0.46 + pore * 0.3 + grain * 0.1 - bleach * 0.1, 0.2, 0.95);
      return [r, g, b, rough, clamp(0.5 + (grain - 0.5) * 0.45 - pore * 0.4, 0, 1)];
    }, { normalStrength: 1.36 });
  }

  _sheetBakelite() {
    return this._bake('bakelite', (x, y, i, F) => {
      const c = F.coarse[i], m = F.mid[i], f = F.fine[i];
      // Marbled phenolic: swirls of two resins, plus moulded diamond checkering
      const swirl = smoothstep(0.35, 0.72, c * 0.6 + m * 0.4);
      const diamond = Math.abs(((x + y) % 12) / 12 - 0.5) + Math.abs(((x - y + 512) % 12) / 12 - 0.5);
      const check = smoothstep(0.62, 0.28, diamond);
      let l = 0.115 + swirl * 0.075 + f * 0.02 + check * 0.045;
      const r = l * 1.35, g = l * 0.72, b = l * 0.58;
      const rough = clamp(0.34 + f * 0.14 - check * 0.06 + swirl * 0.1, 0.14, 0.8);
      return [r, g, b, rough, clamp(0.42 + check * 0.5 + (f - 0.5) * 0.15, 0, 1)];
    }, { normalStrength: 1.61 });
  }

  _sheetPaint() {
    return this._bake('paint', (x, y, i, F) => {
      const c = F.coarse[i], m = F.mid[i], f = F.fine[i];
      // Chipped enamel over steel: chalked on the "up" side, chipped at edges.
      const chip = smoothstep(0.56, 0.72, m * 0.68 + f * 0.32);
      const chalk = smoothstep(0.35, 0.85, c) * 0.28;
      const paintL = 0.30 + chalk + f * 0.04;
      const steelL = 0.34 + f * 0.09;
      const l = lerp(paintL, steelL, chip);
      let r = l, g = l, b = l;
      // pastel appliance tint on the paint, neutral on the exposed steel
      r = lerp(l * 1.0, steelL, chip);
      g = lerp(l * 1.06, steelL * 0.99, chip);
      b = lerp(l * 0.86, steelL * 1.02, chip);
      const rust = smoothstep(0.74, 0.95, m) * (1 - chip);
      r = lerp(r, 0.36, rust * 0.5); g = lerp(g, 0.17, rust * 0.5); b = lerp(b, 0.09, rust * 0.5);
      const rough = clamp(0.62 - chip * 0.18 + chalk * 0.3, 0.18, 0.98);
      return [r, g, b, rough, clamp(0.6 - chip * 0.45 + (f - 0.5) * 0.2, 0, 1)];
    }, { normalStrength: 1.24 });
  }

  _sheetLeather() {
    return this._bake('leather', (x, y, i, F) => {
      const c = F.coarse[i], m = F.mid[i], f = F.fine[i];
      const cell = smoothstep(0.44, 0.62, f) * 0.7 + smoothstep(0.4, 0.7, m) * 0.3;
      const crease = smoothstep(0.2, 0.02, c) * 0.7;
      const l = 0.14 + cell * 0.075 + m * 0.03 - crease * 0.06;
      const r = l * 1.25, g = l * 0.88, b = l * 0.62;
      const rough = clamp(0.68 + cell * 0.16 - crease * 0.1, 0.3, 1);
      return [r, g, b, rough, clamp(0.45 + cell * 0.45 - crease * 0.5, 0, 1)];
    }, { normalStrength: 1.49 });
  }

  _sheetCopper() {
    return this._bake('copper', (x, y, i, F) => {
      const c = F.coarse[i], m = F.mid[i], f = F.fine[i];
      const patina = smoothstep(0.5, 0.86, c * 0.6 + m * 0.4);
      const polish = smoothstep(0.7, 0.95, f);
      let l = 0.42 + f * 0.1 + polish * 0.2;
      let r = l * 1.0, g = l * 0.60, b = l * 0.34;
      // verdigris in the crevices
      r = lerp(r, 0.18, patina * 0.8);
      g = lerp(g, 0.40, patina * 0.8);
      b = lerp(b, 0.34, patina * 0.8);
      const rough = clamp(0.28 + patina * 0.5 - polish * 0.14, 0.08, 0.95);
      return [r, g, b, rough, clamp(0.5 + (f - 0.5) * 0.4 - patina * 0.2, 0, 1)];
    }, { normalStrength: 1.12 });
  }

  _sheetRubber() {
    return this._bake('rubber', (x, y, i, F) => {
      const f = F.fine[i], m = F.mid[i];
      const stipple = smoothstep(0.42, 0.64, f);
      const l = 0.045 + stipple * 0.035 + m * 0.012;
      return [l, l * 1.02, l * 1.05, clamp(0.86 + stipple * 0.1, 0.5, 1), clamp(0.4 + stipple * 0.55, 0, 1)];
    }, { normalStrength: 1.74 });
  }

  _sheet(name) {
    switch (name) {
      case 'steel': return this._sheetSteel();
      case 'cast': return this._sheetCast();
      case 'wood': return this._sheetWood();
      case 'bakelite': return this._sheetBakelite();
      case 'paint': return this._sheetPaint();
      case 'leather': return this._sheetLeather();
      case 'copper': return this._sheetCopper();
      case 'rubber': return this._sheetRubber();
      default: return this._sheetSteel();
    }
  }

  // ------------------------------------------------------------- recipes

  /** key -> { sheet, color, metalness, roughness, repeat, normalScale, ...extra } */
  static RECIPES = {
    // Metalness is at physical values.
    //
    // These were clamped to 0.34-0.52 for several rounds because a metal
    // surface has no diffuse term — everything it shows is reflected — and
    // with no reflection probe an honest metalness rendered every gun as a
    // black cut-out. RENDER now claims `scene.environment` unconditionally and
    // rebakes a sky PMREM as the sun moves, and Viewmodel mirrors that probe
    // onto these materials, so there is something to reflect at every hour and
    // the clamp is gone. If the guns ever go black again, check that
    // `ctx.get('render').environment` is non-null before touching these.
    steel:       { sheet: 'steel', color: '#8e949a', metalness: 0.90, roughness: 0.50, repeat: 1.0 },
    blued:       { sheet: 'steel', color: '#454c55', metalness: 0.94, roughness: 0.56, repeat: 1.15 },
    parkerized:  { sheet: 'steel', color: '#6b695f', metalness: 0.82, roughness: 0.66, repeat: 1.35 },
    wornSteel:   { sheet: 'steel', color: '#b3b8bb', metalness: 0.96, roughness: 0.36, repeat: 0.9 },
    chrome:      { sheet: 'steel', color: '#e4e7ea', metalness: 1.00, roughness: 0.22, repeat: 0.7 },
    castIron:    { sheet: 'cast',  color: '#7d7871', metalness: 0.76, roughness: 0.84, repeat: 1.0 },
    rustedSteel: { sheet: 'cast',  color: '#a87c54', metalness: 0.42, roughness: 0.90, repeat: 1.2 },
    armorSteel:  { sheet: 'paint', color: '#8d9a7b', metalness: 0.62, roughness: 0.50, repeat: 0.55 },
    armorTrim:   { sheet: 'steel', color: '#c6c9b8', metalness: 0.88, roughness: 0.48, repeat: 0.8 },

    wood:        { sheet: 'wood',  color: '#c09a68', metalness: 0.0,  roughness: 0.52, repeat: 0.45, normalScale: 0.07 },
    oldWood:     { sheet: 'wood',  color: '#c4ae8c', metalness: 0.0,  roughness: 0.74, repeat: 0.5, normalScale: 0.09 },

    bakelite:    { sheet: 'bakelite', color: '#a06a54', metalness: 0.06, roughness: 0.40, repeat: 1.0 },
    blackPlastic:{ sheet: 'bakelite', color: '#565150', metalness: 0.05, roughness: 0.48, repeat: 1.1 },

    brass:       { sheet: 'copper', color: '#d2a94e', metalness: 0.95, roughness: 0.40, repeat: 1.0 },
    copper:      { sheet: 'copper', color: '#c98346', metalness: 0.95, roughness: 0.40, repeat: 1.0 },

    rubber:      { sheet: 'rubber', color: '#54545a', metalness: 0.0,  roughness: 0.92, repeat: 1.4 },
    leather:     { sheet: 'leather', color: '#b08a5c', metalness: 0.0, roughness: 0.72, repeat: 1.1 },
    glove:       { sheet: 'leather', color: '#9c7a4c', metalness: 0.0, roughness: 0.78, repeat: 1.6 },
    webbing:     { sheet: 'leather', color: '#96925e', metalness: 0.0, roughness: 0.90, repeat: 2.2 },

    paintOlive:  { sheet: 'paint', color: '#6f7a52', metalness: 0.35, roughness: 0.68, repeat: 0.75 },
    paintRed:    { sheet: 'paint', color: '#a8493a', metalness: 0.35, roughness: 0.66, repeat: 0.75 },
    paintCream:  { sheet: 'paint', color: '#cfc3a4', metalness: 0.3,  roughness: 0.7,  repeat: 0.75 },
    paintTurq:   { sheet: 'paint', color: '#78b0aa', metalness: 0.3,  roughness: 0.66, repeat: 0.75 },

    sleeveVault: { sheet: 'leather', color: '#6d97c8', metalness: 0.0, roughness: 0.82, repeat: 1.4 },
    sleeveTrim:  { sheet: 'leather', color: '#dcbc46', metalness: 0.0, roughness: 0.82, repeat: 1.4 },

    paintOliveDark: { sheet: 'paint', color: '#5a6344', metalness: 0.30, roughness: 0.70, repeat: 0.75 },
  };

  // -------------------------------------------------------- environment

  /**
   * Build a tiny procedural sky and prefilter it into an environment map.
   *
   * This is not decoration — it is the difference between a gun and a
   * silhouette. A `MeshStandardMaterial` at metalness 0.8 has almost no
   * diffuse term, so with only punctual lights every metal surface renders
   * black except where the key light specularly hits it. One 256×128 equirect
   * (a warm sky, a bright horizon band, an ochre ground bounce and a sun blob)
   * run through PMREM gives blued steel somewhere to reflect, and the whole
   * arsenal stops reading as plastic offcuts.
   *
   * Applied per-material rather than via `viewScene.environment` because
   * PIPBOY shares that scene and this is our lighting choice, not theirs.
   */
  buildEnvironment(renderer) {
    if (this.envMap || !renderer) return this.envMap;
    const W = 256, H = 128;
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const g = c.getContext('2d');

    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0.00, '#2b3550');   // zenith, cool
    sky.addColorStop(0.34, '#5f6879');
    sky.addColorStop(0.47, '#9b8c72');   // haze band
    sky.addColorStop(0.50, '#b3a181');   // horizon
    sky.addColorStop(0.56, '#5f5138');   // ground bounce, warm
    sky.addColorStop(1.00, '#2a241b');   // nadir
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);

    // A low, hard sun — the same one WORLD hangs over the wasteland.
    const sx = W * 0.30, sy = H * 0.34;
    const sun = g.createRadialGradient(sx, sy, 0, sx, sy, H * 0.42);
    sun.addColorStop(0.00, '#fffbe8');
    sun.addColorStop(0.06, '#ffe7b0');
    sun.addColorStop(0.30, 'rgba(255,206,140,0.30)');
    sun.addColorStop(1.00, 'rgba(255,190,120,0)');
    g.globalCompositeOperation = 'lighter';
    g.fillStyle = sun;
    g.fillRect(0, 0, W, H);
    // A cool bounce opposite the sun so the shadow side isn't dead.
    const fillG = g.createRadialGradient(W * 0.80, H * 0.42, 0, W * 0.80, H * 0.42, H * 0.5);
    fillG.addColorStop(0, 'rgba(120,150,190,0.22)');
    fillG.addColorStop(1, 'rgba(120,150,190,0)');
    g.fillStyle = fillG;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'source-over';

    const tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;

    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      this._envRT = pmrem.fromEquirectangular(tex);
      this.envMap = this._envRT.texture;
      pmrem.dispose();
    } catch (err) {
      // Prefiltering failed (context loss, unusual driver): the raw equirect
      // still beats no reflection at all.
      console.warn('[combat] PMREM unavailable, using raw equirect', err);
      this.envMap = tex;
    }
    for (const m of this._mats.values()) this._applyEnv(m);
    return this.envMap;
  }

  _applyEnv(m) {
    if (!m || !('envMap' in m)) return;
    if (this.envMap) {
      m.envMap = this.envMap;
      m.needsUpdate = true;
    }
    if (m.envMapIntensity !== undefined && m.userData.baseEnvIntensity !== undefined) {
      m.envMapIntensity = m.userData.baseEnvIntensity * this.envIntensity;
    }
  }

  /**
   * Adopt an externally-owned probe — RENDER's sky PMREM, which it rebakes as
   * the sun moves. Applied per material rather than via `viewScene.environment`
   * because that scene is shared with PIPBOY and belongs to nobody in
   * particular; this way COMBAT tracks time of day without touching contested
   * state.
   */
  setEnvironment(tex) {
    if (!tex || tex === this.envMap) return;
    // Drop the boot-time fallback bake if we ever made one — RENDER's is live.
    if (this._envRT && tex !== this._envRT.texture) {
      this._envRT.dispose();
      this._envRT = null;
    }
    this.envMap = tex;
    for (const m of this._mats.values()) this._applyEnv(m);
  }

  /**
   * Scale every material's environment contribution. This is the viewmodel's
   * ambient term: RENDER publishes the world's ambient level and it lands here,
   * so a weapon does not stay lit by a noon sky at midnight.
   */
  setEnvIntensity(v) {
    if (Math.abs(v - this.envIntensity) < 0.002) return;
    this.envIntensity = v;
    for (const m of this._mats.values()) {
      if (m.envMapIntensity === undefined || m.userData.baseEnvIntensity === undefined) continue;
      m.envMapIntensity = m.userData.baseEnvIntensity * v;
    }
  }

  // ------------------------------------------------------------------ api

  get(key) {
    let m = this._mats.get(key);
    if (m) return m;
    m = this._create(key);
    this._applyEnv(m);
    this._mats.set(key, m);
    return m;
  }

  /** Bring an outside material under this library's probe and ambient. */
  adopt(key, m) {
    this._applyEnv(m);
    this._mats.set(key, m);
    return m;
  }

  _fromArt(key) {
    if (!this.artEnabled || !this.art?.material) return null;
    const id = ART_ALIASES[key];
    if (!id) return null;
    try {
      const src = this.art.material(id);
      if (src && src.isMaterial) {
        const c = src.clone();
        c.name = `combat:art:${key}`;
        return c;
      }
    } catch { /* ART not ready or doesn't know this id — fall through */ }
    return null;
  }

  _create(key) {
    // `base@tag` mints a private clone of `base`. Weapons use it for emissives
    // they animate (charge glow, heat bloom) so tweaking one gun's capacitor
    // never lights up every other weapon sharing the cached material.
    const at = key.indexOf('@');
    if (at > 0) {
      const clone = this.get(key.slice(0, at)).clone();
      clone.name = `combat:${key}`;
      return clone;
    }

    const art = this._fromArt(key);
    if (art) return art;

    switch (key) {
      case 'glassClear': return new THREE.MeshPhysicalMaterial({
        color: 0xd8e6e2, metalness: 0, roughness: 0.06, transparent: true, opacity: 0.24,
        side: THREE.DoubleSide, depthWrite: false, name: 'combat:glassClear',
      });
      case 'lens': return new THREE.MeshStandardMaterial({
        color: 0x0c1614, metalness: 0.55, roughness: 0.08, transparent: true, opacity: 0.86,
        name: 'combat:lens',
      });
      case 'glowGreen': return this._glow(0x86ff7a, 3.2);
      case 'glowPlasma': return this._glow(0x6cff64, 4.5);
      case 'glowRed': return this._glow(0xff5a32, 2.6);
      case 'glowAmber': return this._glow(0xffb04a, 2.2);
      case 'glowCyan': return this._glow(0x7ce8ff, 2.8);
      case 'phosphor': return this._glow(this.palette.phosphor.getHex(), 2.4);
      case 'dial': return this._dialMaterial();
      case 'muzzleFlash': return new THREE.MeshBasicMaterial({
        color: 0xffe0a8, transparent: true, opacity: 1, blending: THREE.AdditiveBlending,
        depthWrite: false, side: THREE.DoubleSide, toneMapped: false, name: 'combat:muzzleFlash',
      });
      default: break;
    }

    const r = MaterialLibrary.RECIPES[key];
    if (!r) {
      return new THREE.MeshStandardMaterial({ color: 0x808080, roughness: 0.7, metalness: 0.5, name: `combat:missing:${key}` });
    }
    const sheet = this._sheet(r.sheet);
    const rep = r.repeat ?? 1;
    const map = sheet.map.clone();
    const rgh = sheet.roughnessMap.clone();
    const nrm = sheet.normalMap.clone();
    for (const t of [map, rgh, nrm]) { t.repeat.set(rep, rep); t.needsUpdate = true; }

    const color = r.color;
    const mat = new THREE.MeshStandardMaterial({
      name: `combat:${key}`,
      color: new THREE.Color(color),
      map, roughnessMap: rgh, normalMap: nrm,
      normalScale: new THREE.Vector2(r.normalScale ?? 0.26, r.normalScale ?? 0.26),
      metalness: r.metalness ?? 0.5,
      roughness: r.roughness ?? 0.6,
      envMapIntensity: (r.envMapIntensity ?? 1.05) * this.envIntensity,
    });
    if (r.sheet === 'steel' || r.sheet === 'paint' || r.sheet === 'cast') wearEdges(mat, r.sheet === 'paint' ? 1 : key === 'chrome' ? 0 : 0.62);
    if (r.sheet === 'wood') woodGrain(mat, key === 'oldWood');
    // Remember the authored level so `setEnvIntensity` can rescale it without
    // compounding on every call.
    mat.userData.baseEnvIntensity = r.envMapIntensity ?? 1.05;
    return mat;
  }

  _glow(hex, intensity) {
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(hex).multiplyScalar(0.32),
      emissive: new THREE.Color(hex),
      // Viewmodel.js drives this per weapon from charge / heat / cell level;
      // the constructor value is only what an un-driven glow sits at.
      emissiveIntensity: intensity * 0.28,
      roughness: 0.35, metalness: 0.1,
      toneMapped: true,
      name: 'combat:glow',
    });
  }

  _dialMaterial() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#d9d0b4'; g.fillRect(0, 0, 128, 128);
    // aged paper wash
    const grd = g.createRadialGradient(64, 64, 8, 64, 64, 68);
    grd.addColorStop(0, 'rgba(255,255,240,0.5)');
    grd.addColorStop(1, 'rgba(90,70,40,0.45)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = '#231d16'; g.lineWidth = 2;
    g.beginPath(); g.arc(64, 64, 56, 0, Math.PI * 2); g.stroke();
    for (let i = 0; i <= 20; i++) {
      const a = Math.PI * 0.75 + (i / 20) * Math.PI * 1.5;
      const major = i % 5 === 0;
      g.lineWidth = major ? 3 : 1.4;
      g.strokeStyle = i > 15 ? '#8c2a18' : '#231d16';
      g.beginPath();
      g.moveTo(64 + Math.cos(a) * (major ? 40 : 45), 64 + Math.sin(a) * (major ? 40 : 45));
      g.lineTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52);
      g.stroke();
    }
    g.fillStyle = '#231d16';
    g.font = 'bold 13px "Arial Narrow", Arial, sans-serif';
    g.textAlign = 'center';
    g.fillText('CHARGE', 64, 44);
    g.font = 'bold 10px Arial, sans-serif';
    g.fillText('MW-h', 64, 92);
    // needle
    g.strokeStyle = '#8c2a18'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(64, 64); g.lineTo(64 - 30, 64 - 22); g.stroke();
    g.fillStyle = '#2a2a2a';
    g.beginPath(); g.arc(64, 64, 5, 0, Math.PI * 2); g.fill();

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return new THREE.MeshStandardMaterial({
      name: 'combat:dial', map: t, roughness: 0.42, metalness: 0.05,
    });
  }

  /** Reticle sheet for scopes — drawn once, sampled by the scope overlay. */
  reticleTexture(style = 'duplex') {
    const id = `reticle:${style}`;
    if (this._tex.has(id)) return this._tex.get(id);
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    g.clearRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(12,14,12,0.95)';
    g.lineCap = 'butt';

    if (style === 'duplex') {
      const thick = 9, thin = 2.4;
      const arms = [[0, -1], [0, 1], [-1, 0], [1, 0]];
      for (const [dx, dy] of arms) {
        g.lineWidth = thick;
        g.beginPath();
        g.moveTo(256 + dx * 246, 256 + dy * 246);
        g.lineTo(256 + dx * 96, 256 + dy * 96);
        g.stroke();
        g.lineWidth = thin;
        g.beginPath();
        g.moveTo(256 + dx * 96, 256 + dy * 96);
        g.lineTo(256 + dx * 10, 256 + dy * 10);
        g.stroke();
      }
      // stadia hash marks for holdover
      g.lineWidth = 2;
      for (let i = 1; i <= 3; i++) {
        const y = 256 + i * 34;
        const w = 26 - i * 5;
        g.beginPath(); g.moveTo(256 - w, y); g.lineTo(256 + w, y); g.stroke();
      }
    } else {
      // 'reflex' — a floating chevron with a ring
      g.strokeStyle = 'rgba(255,90,50,0.95)';
      g.lineWidth = 7;
      g.beginPath(); g.arc(256, 256, 150, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(256 - 46, 256 - 38); g.lineTo(256, 256 + 26); g.lineTo(256 + 46, 256 - 38);
      g.stroke();
    }

    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    this._tex.set(id, t);
    return t;
  }

  /** Soft radial star used by muzzle flashes and impact sparks. */
  flashTexture() {
    const id = 'flash';
    if (this._tex.has(id)) return this._tex.get(id);
    const N = 128;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d');
    g.clearRect(0, 0, N, N);
    const grd = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    grd.addColorStop(0.0, 'rgba(255,255,242,1)');
    grd.addColorStop(0.18, 'rgba(255,226,150,0.92)');
    grd.addColorStop(0.45, 'rgba(255,150,50,0.36)');
    grd.addColorStop(1.0, 'rgba(255,110,30,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, N, N);
    // six-point star spikes so it never reads as a plain sphere
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      g.save();
      g.translate(N / 2, N / 2);
      g.rotate(a);
      const lg = g.createLinearGradient(0, 0, N * 0.5, 0);
      lg.addColorStop(0, 'rgba(255,244,206,0.85)');
      lg.addColorStop(1, 'rgba(255,150,50,0)');
      g.fillStyle = lg;
      g.beginPath();
      g.moveTo(0, -N * 0.035);
      g.lineTo(N * 0.5, 0);
      g.lineTo(0, N * 0.035);
      g.closePath();
      g.fill();
      g.restore();
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this._tex.set(id, t);
    return t;
  }

  /** Round soft particle for smoke / dust / blood mist. */
  puffTexture() {
    const id = 'puff';
    if (this._tex.has(id)) return this._tex.get(id);
    const N = 64;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(N / 2, N / 2, 1, N / 2, N / 2, N / 2);
    grd.addColorStop(0, 'rgba(255,255,255,0.85)');
    grd.addColorStop(0.5, 'rgba(255,255,255,0.30)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, N, N);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this._tex.set(id, t);
    return t;
  }

  dispose() {
    this._envRT?.dispose();
    for (const m of this._mats.values()) m.dispose?.();
    for (const s of this._tex.values()) {
      if (s.map) { s.map.dispose(); s.roughnessMap.dispose(); s.normalMap.dispose(); }
      else s.dispose?.();
    }
    this._mats.clear();
    this._tex.clear();
  }
}

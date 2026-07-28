import * as THREE from 'three';
import {
  palette, PALETTE_HEX, timeOfDayGrades, gradeAtHour, BRANDS, colorOf, hexOf,
} from './palette.js';
import {
  TextureForge, Field, normalFromHeight, aoFromHeight, makeGrunge,
  fbmTile, warpedTile, worleyTile, crackTile, stripeTile, brickTile, plankTile,
  dotTile, streakTile, scratchTile, gradientTile, canvasTexture, makeCanvas,
} from './TextureForge.js';
import {
  MATERIAL_DEFS, MATERIAL_IDS, MATERIAL_ALIASES, resolveMaterialId,
  createMaterial, applyOverrides, resolutionFor, texelDensity,
} from './materials.js';
import {
  signTexture, makeSignCanvas, brandLogoTexture, brandLogoCanvas,
  skyEnvTexture, SIGN_STYLE_IDS, BRAND_IDS,
} from './Signage.js';
import { DECAL_DEFS, DECAL_IDS, decalTexture, decalMaterial } from './decals.js';

/**
 * ART DIRECTION — the surface authority for ATOMFALL.
 *
 * Publishes `art`. Every other module pulls its look from here so the world
 * grades as one piece: WORLD gets terrain and architecture materials, STORY
 * gets signage and decals, RENDER gets the time-of-day grading table, PIPBOY
 * gets the single phosphor green.
 *
 * Boot cost is deliberately tiny. Nothing is baked until it is asked for, and
 * a short prewarm inside a hard time budget covers the surfaces WORLD reaches
 * for first. A full 512² material set — albedo, Sobel normal and packed ORM —
 * costs roughly 20-40 ms and is cached forever after.
 *
 * Debug: `window.__artPreview__('rusted_steel')` drops a lit test sphere,
 * plane and cube in front of the camera. `window.__artPreview__()` lists every
 * id. `window.__artPreview__(null)` clears it.
 */
export class ArtDirection {
  constructor() {
    this.name = 'art';
    this.label = 'LOADING PALETTE ROM';
    this.order = 5;

    this.forge = null;
    this._materials = new Map();     // cacheKey -> THREE.Material
    this._customFactories = new Map();
    this._signs = new Map();
    this._decals = new Map();
    this._logos = new Map();
    this._envs = new Map();
    this._warned = new Set();
    this._preview = null;
    this._disposables = [];
  }

  /** One line per unknown id, ever — `material()` is called per frame. */
  _warnOnce(key, msg) {
    if (this._warned.has(key)) return;
    this._warned.add(key);
    console.warn(msg);
  }

  async init(ctx) {
    this.ctx = ctx;
    const aniso = ctx.renderer?.capabilities?.getMaxAnisotropy?.() ?? 1;
    const q = ctx.quality ?? 'high';
    this.forge = new TextureForge({
      anisotropy: aniso,
      size: q === 'low' ? 256 : 512,
      heroSize: q === 'high' ? 1024 : 512,
    });

    const api = this._buildApi();
    ctx.provide('art', api);

    this._installDebugHook();

    // No real material is baked at boot. Instead a throwaway 128² bake runs
    // every generator once so the JIT has optimised the field pipeline before
    // WORLD asks for its first surface — about 20 ms bought back many times
    // over, and it keeps this module's own init inside its budget.
    await new Promise((r) => setTimeout(r, 0));
    this._warmup();

    // Safety net: a `metalness = 1` surface with no scene environment renders
    // black, which would make every chrome and steel surface in the project
    // look like a hole. If nobody has claimed `scene.environment` by the time
    // boot finishes, install the procedural sky. RENDER or WORLD may overwrite
    // it at any time — assigning `scene.environment` is all it takes.
    ctx.bus?.once?.('engine:booted', () => {
      if (!ctx.scene.environment) {
        ctx.scene.environment = api.environment('noon');
        ctx.scene.environmentIntensity = 0.65;
      }
    });
  }

  _warmup() {
    const t0 = performance.now();
    try {
      const warm = { ...MATERIAL_DEFS.dry_dirt };
      this.forge.bakeSet('__warmup__', (b) => warm.bake(b, this.forge), { size: 128 });
      this.forge.discard('__warmup__');
      this.forge.stats.bakes = 0;
      this.forge.stats.ms = 0;
    } catch (err) {
      console.warn('[art] warm-up bake failed (harmless)', err);
    }
    this.warmupMs = performance.now() - t0;
  }

  // -------------------------------------------------------------- service ---

  _buildApi() {
    const forge = this.forge;
    const self = this;

    /** Bake (or fetch) the texture set behind a material id. */
    const textureSet = (id) => {
      const def = MATERIAL_DEFS[id];
      if (!def) return null;
      return forge.bakeSet(id, (b) => def.bake(b, forge), {
        size: resolutionFor(def, forge.size, forge.heroSize),
      });
    };

    /**
     * Resolve → cache → build. Generic ids ("wood", "metal", "glass") are
     * resolved through the alias table first and cached under the *resolved*
     * id, so `material('wood')` and `material('weathered_plank')` are the same
     * object and neither rebuilds anything on a repeat call.
     */
    const material = (id, overrides) => {
      const custom = this._customFactories.get(id);
      const resolved = custom ? id : resolveMaterialId(id);

      if (!custom && !resolved) {
        this._warnOnce(`mat:${id}`,
          `[art] unknown material "${id}" — using concrete_cracked. `
          + `Known ids and generic aliases: art.ids.materials / art.ids.aliases`);
        return material('concrete_cracked', overrides);
      }

      const rid = resolved || id;
      const key = overrides ? `${rid}|${stableKey(overrides)}` : rid;
      const hit = this._materials.get(key);
      if (hit) return hit;

      let mat;
      if (custom) {
        mat = custom(api, overrides || {});
        if (!mat || !mat.isMaterial) {
          this._warnOnce(`fac:${id}`, `[art] custom factory for "${id}" did not return a material`);
          mat = new THREE.MeshStandardMaterial({ color: palette.concreteGrey, roughness: 0.9 });
        }
        if (overrides) applyOverrides(mat, overrides, null);
      } else {
        mat = createMaterial(MATERIAL_DEFS[rid], textureSet(rid), overrides);
      }
      this._materials.set(key, mat);
      this._disposables.push(mat);
      return mat;
    };

    /**
     * Material with its UV repeat solved for a real-world panel size, so a 4 m
     * wall and a 0.4 m crate carry the same texel density.
     */
    const tileOf = (id) => MATERIAL_DEFS[resolveMaterialId(id) ?? '']?.tile ?? 1;

    const materialForSize = (id, widthM, heightM = widthM, overrides = {}) => {
      const tile = tileOf(id);
      return material(id, {
        ...overrides,
        repeat: [Math.max(0.02, widthM / tile), Math.max(0.02, heightM / tile)],
      });
    };

    const uvRepeatFor = (id, widthM, heightM = widthM) => {
      const tile = tileOf(id);
      return [widthM / tile, heightM / tile];
    };

    /**
     * A single texture.
     *   texture('rusted_steel')                       -> albedo
     *   texture('rusted_steel', { channel:'normal' }) -> normal map
     *   texture('rusted_steel', { channel:'orm' })    -> R=AO G=rough B=metal
     *   texture('bullet_9mm')                         -> decal (transparent)
     */
    const texture = (id, opts = {}) => {
      const rid = resolveMaterialId(id);
      if (rid) {
        const set = textureSet(rid);
        const ch = opts.channel || 'albedo';
        return set[ch] ?? set.albedo;
      }
      if (DECAL_DEFS[id]) return decal(id);
      this._warnOnce(`tex:${id}`, `[art] unknown texture "${id}"`);
      return null;
    };

    const decal = (id) => {
      let t = this._decals.get(id);
      if (t) return t;
      t = decalTexture(id, { anisotropy: forge.anisotropy });
      if (!t) {
        this._warnOnce(`dec:${id}`, `[art] unknown decal "${id}" — see art.ids.decals`);
        return null;
      }
      this._decals.set(id, t);
      this._disposables.push(t);
      return t;
    };

    const decalMat = (id, overrides) => {
      const key = `decalmat:${id}|${overrides ? stableKey(overrides) : ''}`;
      const hit = this._materials.get(key);
      if (hit) return hit;
      const t = decal(id);
      if (!t) return null;
      const m = decalMaterial(id, t, overrides);
      this._materials.set(key, m);
      this._disposables.push(m);
      return m;
    };

    const sign = (text, style = 'diner') => {
      const key = `${typeof style === 'string' ? style : stableKey(style)}|${text}`;
      let t = this._signs.get(key);
      if (t) return t;
      t = signTexture(text, style, { anisotropy: forge.anisotropy });
      this._signs.set(key, t);
      this._disposables.push(t);
      return t;
    };

    /**
     * Equirectangular sky for image-based lighting. Assign it to
     * `scene.environment` or every metal in the project renders black.
     */
    const environment = (tod = 'noon') => {
      const key = typeof tod === 'string' ? tod : `h${Math.round(tod.hour ?? 12)}`;
      let t = this._envs.get(key);
      if (t) return t;
      const g = typeof tod === 'string' ? (timeOfDayGrades[tod] || timeOfDayGrades.noon) : tod;
      t = skyEnvTexture(g);
      this._envs.set(key, t);
      this._disposables.push(t);
      return t;
    };

    const brandLogo = (brandId) => {
      let t = this._logos.get(brandId);
      if (t) return t;
      t = brandLogoTexture(brandId, { anisotropy: forge.anisotropy });
      this._logos.set(brandId, t);
      this._disposables.push(t);
      return t;
    };

    /**
     * Register a material another module owns.
     *  - pass a function `(art, overrides) => THREE.Material` for a hand-built one
     *  - pass `{ tile, hero, bake(b) }` to use the forge's compositor
     */
    const registerMaterial = (id, factory) => {
      if (typeof factory === 'function') {
        this._customFactories.set(id, factory);
      } else if (factory && typeof factory.bake === 'function') {
        MATERIAL_DEFS[id] = { id, tile: 1, ...factory };
        if (!MATERIAL_IDS.includes(id)) MATERIAL_IDS.push(id);
      } else {
        console.warn(`[art] registerMaterial("${id}") needs a function or a { bake } def`);
      }
    };

    const api = {
      // --- constants ---
      palette,
      paletteHex: PALETTE_HEX,
      timeOfDayGrades,
      gradeAtHour,
      brands: BRANDS,
      colorOf,
      hexOf,

      // --- materials ---
      material,
      materialForSize,
      uvRepeatFor,
      registerMaterial,
      resolveMaterialId,
      materialInfo: (id) => {
        const rid = resolveMaterialId(id);
        const d = rid ? MATERIAL_DEFS[rid] : null;
        if (!d) return null;
        return {
          id: rid, requested: id, label: d.label, tile: d.tile, notes: d.notes,
          resolution: resolutionFor(d, forge.size, forge.heroSize),
          texelsPerMetre: texelDensity(d, forge.size, forge.heroSize),
        };
      },

      // --- textures ---
      texture,
      textureSet,
      decal,
      decalMaterial: decalMat,
      sign,
      signCanvas: makeSignCanvas,
      brandLogo,
      brandLogoCanvas,
      environment,

      // --- forge internals, exposed so WORLD can build terrain maps ---
      normalFromHeight,
      aoFromHeight,
      makeGrunge,
      noise: {
        Field, fbmTile, warpedTile, worleyTile, crackTile, stripeTile,
        brickTile, plankTile, dotTile, streakTile, scratchTile, gradientTile,
      },
      canvasTexture,
      makeCanvas,
      forge,

      // --- catalogue ---
      ids: {
        materials: MATERIAL_IDS,
        aliases: MATERIAL_ALIASES,
        decals: DECAL_IDS,
        signStyles: SIGN_STYLE_IDS,
        brands: BRAND_IDS,
        palette: Object.keys(PALETTE_HEX),
      },

      /** Bake a list of materials ahead of time, yielding between each. */
      async prewarm(ids = [], budgetMs = 400) {
        const t0 = performance.now();
        for (const id of ids) {
          if (performance.now() - t0 > budgetMs) break;
          try { material(id); } catch (err) { console.warn(`[art] prewarm "${id}"`, err); }
          await new Promise((r) => setTimeout(r, 0));
        }
      },

      stats: () => ({ ...forge.stats, materials: self._materials.size }),
    };

    this.api = api;
    return api;
  }

  // ---------------------------------------------------------------- debug ---

  _installDebugHook() {
    if (typeof window === 'undefined') return;
    const ctx = this.ctx;
    const api = this.api;

    window.__artPreview__ = (id) => {
      if (id === undefined) {
        return {
          materials: MATERIAL_IDS, decals: DECAL_IDS,
          signStyles: SIGN_STYLE_IDS, brands: BRAND_IDS,
        };
      }
      if (id === null || id === false) {
        if (this._preview) this._preview.group.visible = false;
        return 'preview hidden';
      }
      const p = this._ensurePreview();
      p.group.visible = true;

      let mat = null;
      if (resolveMaterialId(id)) {
        mat = api.material(id);
      } else if (DECAL_DEFS[id]) {
        mat = api.decalMaterial(id);
      } else if (SIGN_STYLE_IDS.includes(id)) {
        mat = new THREE.MeshStandardMaterial({ map: api.sign('ATOM-COLA', id), roughness: 0.8 });
        this._disposables.push(mat);
      } else if (BRANDS[id]) {
        mat = new THREE.MeshStandardMaterial({ map: api.brandLogo(id), roughness: 0.8, transparent: true });
        this._disposables.push(mat);
      } else {
        console.warn(`[art] __artPreview__: unknown id "${id}"`);
        return 'unknown id';
      }
      for (const m of p.meshes) m.material = mat;

      // Park it two metres in front of wherever the camera is looking.
      const dir = new THREE.Vector3();
      ctx.camera.getWorldDirection(dir);
      p.group.position.copy(ctx.camera.position).addScaledVector(dir, 2.2);
      p.group.quaternion.copy(ctx.camera.quaternion);
      const info = api.materialInfo(id);
      return info
        ? `${id} — ${info.label} · ${info.resolution}² over ${info.tile} m = ${info.texelsPerMetre} texels/m`
        : id;
    };
  }

  _ensurePreview() {
    if (this._preview) return this._preview;
    const group = new THREE.Group();
    group.name = 'art:preview';

    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.34, 48, 32));
    sphere.position.set(-0.5, 0, 0);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7, 1, 1));
    plane.position.set(0.45, 0, 0);
    const cube = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.34, 0.34));
    cube.position.set(0.0, -0.5, 0);
    const meshes = [sphere, plane, cube];
    for (const m of meshes) group.add(m);

    // A dedicated key light so the preview is readable at any time of day.
    const key = new THREE.DirectionalLight(0xffe9c8, 2.2);
    key.position.set(1.4, 1.6, 2.0);
    group.add(key);
    group.add(new THREE.HemisphereLight(0x9ab0c4, 0x6a5a45, 0.5));

    this.ctx.scene.add(group);
    this._preview = { group, meshes, geos: meshes.map((m) => m.geometry) };
    return this._preview;
  }

  dispose() {
    if (this._preview) {
      this.ctx?.scene.remove(this._preview.group);
      for (const g of this._preview.geos) g.dispose();
      this._preview = null;
    }
    for (const d of this._disposables) d.dispose?.();
    this._disposables.length = 0;
    this._materials.clear();
    this._signs.clear();
    this._decals.clear();
    this._logos.clear();
    this.forge?.dispose();
    if (typeof window !== 'undefined' && window.__artPreview__) delete window.__artPreview__;
  }
}

/** Deterministic cache key for an overrides object. */
function stableKey(o) {
  if (!o) return '';
  const parts = [];
  for (const k of Object.keys(o).sort()) {
    const v = o[k];
    if (v === undefined) continue;
    if (v && v.isColor) parts.push(`${k}:#${v.getHexString()}`);
    else if (Array.isArray(v)) parts.push(`${k}:[${v.join(',')}]`);
    else parts.push(`${k}:${v}`);
  }
  return parts.join(';');
}

import * as THREE from 'three';
import { StoryKit, bakeGroup, Rng, disposeGeoCache } from './story/StoryKit.js';
import { AmbientLife } from './story/AmbientLife.js';
import { disposeWritingCache } from './story/Writing.js';
import { VIGNETTES, VIGNETTE_BY_ID } from './story/vignettes/index.js';
import {
  resolveAnchor, demoLayout, footprintGround, viewpointOf, hasRealWorld,
} from './story/Anchors.js';

/**
 * ATOMFALL — environmental storytelling.
 *
 * Fallout's best writing has no words in it: two skeletons in a bathtub with a
 * bottle between them, a pram at the bottom of a lake, a chair turned away from
 * a desk to face the window. The technique never changes — stage a set of
 * objects that implies a sequence of events, and then say nothing at all. The
 * player assembles the story, and because they did the work, they remember it.
 *
 * This module owns twenty-two of those scenes. Each one is a declarative
 * definition: a prop layout in local space, an anchor rule for where in the
 * world it belongs, a footprint, an approach angle it is composed for, and
 * optionally a note whose text is deliberately *about something else*.
 *
 * Everything here is procedural — there are no asset files in this project —
 * and everything is merged: a full room of skeletons, furniture and litter
 * costs three or four draw calls, and only the scenes near the player are
 * resident in the render list at all.
 */

const ACTIVATE_MARGIN = 26;      // metres beyond the discover radius
const LIGHT_POOL = 3;            // fixed count — changing it would recompile shaders
const TICK = 0.12;               // seconds between proximity evaluations

class Build {
  constructor(kit, def, seed) {
    this.kit = kit;
    this.def = def;
    this.rng = new Rng(seed);
    this.group = new THREE.Group();
    this.group.name = def.id;
    this.solids = [];
    this.lights = [];
    this.loots = [];
    this.notes = [];
    this.hisses = [];
  }

  add(o) { if (o) this.group.add(o); return o; }

  /** Register a collision box in scene-local space (min/max corners). */
  solid(x0, y0, z0, x1, y1, z1) {
    this.solids.push([x0, y0, z0, x1, y1, z1]);
  }

  /** Request a small unshadowed point light. Served from a fixed pool. */
  light(o) { this.lights.push(o); return o; }

  /** A container the player can take something out of, in character. */
  lootPoint(o) { this.loots.push(o); return o; }

  /** Where the scene's note can be picked up. */
  notePoint(o) { this.notes.push(o); return o; }

  /** A request to AUDIO for a looping radio hiss at this point. */
  hiss(o) { this.hisses.push(o); return o; }
}

export class EnvironmentStory {
  constructor() {
    this.name = 'story';
    this.label = 'RECONSTRUCTING LAST DAYS';
    this.order = 14;

    /** @type {Array} */
    this.scenes = [];
    this.kit = null;
    this.ambient = new AmbientLife();
    this.root = null;

    this._pool = [];
    this._tick = 0;
    this._debugMarkers = false;
    this._markerGroup = null;
    this._prompt = null;

    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._box = new THREE.Box3();
    this._mtx = new THREE.Matrix4();
  }

  // ------------------------------------------------------------------- boot

  async init(ctx) {
    this.ctx = ctx;
    this.kit = new StoryKit(ctx);

    this.root = new THREE.Group();
    this.root.name = 'environment-story';
    ctx.scene.add(this.root);

    const world = ctx.get('world');
    const real = hasRealWorld(world);
    const demo = real ? null : demoLayout(VIGNETTES, world, 30);
    if (!real) {
      console.info('[story] no landmark data from WORLD — laying the set out around spawn');
    }

    // Fixed light pool. "Fixed" has to mean *visible*: three.js counts only
    // visible lights, so toggling `visible` changes NUM_POINT_LIGHTS and
    // recompiles every lit material in the scene. Off is intensity 0.
    for (let i = 0; i < LIGHT_POOL; i++) {
      const l = new THREE.PointLight(0xffc98a, 0, 8, 2);
      l.castShadow = false;
      this.root.add(l);
      this._pool.push({ light: l, owner: null });
    }

    let built = 0;
    for (const def of VIGNETTES) {
      try {
        const scene = this._buildOne(ctx, world, def, demo);
        if (scene) { this.scenes.push(scene); built++; }
      } catch (err) {
        console.error(`[story] vignette "${def.id}" failed to build`, err);
      }
      // let the boot terminal breathe
      if (built % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }

    this._installService(ctx);
    this._installDebug(ctx);

    ctx.bus.on('game:started', () => { this._tick = TICK; });
  }

  _buildOne(ctx, world, def, demo) {
    const placement = demo ? demo.get(def.id) : resolveAnchor(def.anchor, world);
    if (!placement) return null;

    const [fw, fd] = def.footprint ?? [8, 8];
    const ground = footprintGround(ctx, world, placement.x, placement.z, fw, fd, placement.rotY);
    const y = ground.high;

    const p = new Build(this.kit, def, `${def.id}|${Math.round(placement.x)}`);
    def.build(p);

    const baked = bakeGroup(p.group, this.kit, { castShadow: true });
    baked.position.set(placement.x, y, placement.z);
    baked.rotation.y = placement.rotY;
    baked.visible = false;
    baked.updateMatrixWorld(true);
    this.root.add(baked);

    // collision, in world space
    const boxes = [];
    for (const s of p.solids) {
      this._box.min.set(s[0], s[1], s[2]);
      this._box.max.set(s[3], s[4], s[5]);
      this._box.applyMatrix4(baked.matrixWorld);
      boxes.push(ctx.collision.addBox(this._box, { story: def.id }));
    }

    const worldOf = (o) => new THREE.Vector3(o.x ?? 0, (o.y ?? 0), o.z ?? 0).applyMatrix4(baked.matrixWorld);

    const scene = {
      def,
      group: baked,
      placement: { ...placement, y },
      centre: new THREE.Vector3(placement.x, y + 1.2, placement.z),
      viewpoint: viewpointOf({ ...placement, y }, def.approach),
      radius: Math.max(fw, fd) * 0.5,
      activateAt: Math.max(38, (def.discoverRadius ?? 14) + ACTIVATE_MARGIN),
      lights: p.lights.map((l) => ({ ...l, world: worldOf(l) })),
      loots: p.loots.map((l) => ({ ...l, world: worldOf(l), taken: false })),
      notes: p.notes.map((n) => ({ ...n, world: worldOf(n), taken: false })),
      hisses: p.hisses.map((h) => ({ ...h, world: worldOf(h) })),
      boxes,
      anim: this.ambient.collect(baked, `${def.id}-anim`),
      active: false,
      discovered: false,
      credited: false,
      distance: Infinity,
    };
    scene.viewpoint.y = y;
    return scene;
  }

  // --------------------------------------------------------------- service

  _installService(ctx) {
    ctx.provide('story', {
      vignettes: () => this.scenes.map((s) => ({
        id: s.def.id,
        label: s.def.label,
        story: s.def.story,
        tags: s.def.tags,
        position: s.centre.clone(),
        viewpoint: { ...s.viewpoint },
        discovered: s.discovered,
      })),

      nearest: (position, radius = 60) => {
        let best = null;
        let bestD = radius * radius;
        for (const s of this.scenes) {
          const d = s.centre.distanceToSquared(position);
          if (d < bestD) { bestD = d; best = s; }
        }
        return best ? {
          id: best.def.id, label: best.def.label, story: best.def.story,
          position: best.centre.clone(), distance: Math.sqrt(bestD),
        } : null;
      },

      placeVignette: (defId, position, rotationY = 0) => {
        const def = VIGNETTE_BY_ID.get(defId);
        if (!def) return null;
        const world = this.ctx.get('world');
        const demo = new Map([[defId, { x: position.x, z: position.z, rotY: rotationY }]]);
        const scene = this._buildOne(this.ctx, world, def, demo);
        if (scene) this.scenes.push(scene);
        return scene ? scene.def.id : null;
      },

      notes: () => this.scenes
        .filter((s) => s.def.note)
        .map((s) => ({
          ...s.def.note,
          source: s.def.label,
          found: s.notes.some((n) => n.taken),
        })),

      setDebugMarkers: (on) => this._setDebugMarkers(!!on),

      /** Used by the visual review harness. */
      focus: (id) => this._focus(id),
      ids: () => this.scenes.map((s) => s.def.id),
    });
  }

  _installDebug(ctx) {
    const fn = (id) => this._focus(id);
    fn.list = () => this.scenes.map((s) => `${s.def.id.padEnd(22)} ${s.def.label}`).join('\n');
    fn.ids = () => this.scenes.map((s) => s.def.id);
    fn.markers = (on = true) => this._setDebugMarkers(on);
    fn.next = () => {
      this._debugIdx = ((this._debugIdx ?? -1) + 1) % this.scenes.length;
      return this._focus(this.scenes[this._debugIdx].def.id);
    };
    window.__storyDebug__ = fn;
  }

  /** Teleport the player to a vignette's authored viewing position. */
  _focus(id) {
    const scene = id
      ? this.scenes.find((s) => s.def.id === id || s.def.id === `story.${id}`)
      : this.scenes[0];
    if (!scene) {
      console.warn('[story] no such vignette:', id, '\n' + (window.__storyDebug__?.list?.() ?? ''));
      return null;
    }
    const vp = scene.viewpoint;
    const ground = this.ctx.collision.heightAt(vp.x, vp.z);
    const y = Math.max(Number.isFinite(ground) ? ground : 0, scene.placement.y);

    this._setActive(scene, true);

    const player = this.ctx.get('player');
    if (player?.teleport) player.teleport(vp.x, vp.z, y + 0.05);
    else this.ctx.bus.emit('player:teleport', { x: vp.x, z: vp.z, y: y + 0.05 });
    if (player?.__c) {
      player.__c.yaw = vp.yaw;
      player.__c.pitch = (vp.pitch ?? 0) * Math.PI / 180;
    }
    this.ctx.bus.emit('ui:notify', { text: `▶ ${scene.def.label}`, kind: 'info' });
    console.info(`[story] ${scene.def.id} — ${scene.def.story}`);
    return { id: scene.def.id, label: scene.def.label, story: scene.def.story, viewpoint: { ...vp } };
  }

  _setDebugMarkers(on) {
    this._debugMarkers = on;
    if (on && !this._markerGroup) {
      const g = new THREE.Group();
      const geo = new THREE.SphereGeometry(0.3, 8, 6);
      const mat = new THREE.MeshBasicMaterial({ color: 0x3bff78, wireframe: true });
      const mat2 = new THREE.MeshBasicMaterial({ color: 0xff9a3c, wireframe: true });
      for (const s of this.scenes) {
        const a = new THREE.Mesh(geo, mat);
        a.position.copy(s.centre);
        g.add(a);
        const b = new THREE.Mesh(geo, mat2);
        b.position.set(s.viewpoint.x, s.viewpoint.y + 1.7, s.viewpoint.z);
        g.add(b);
      }
      this._markerGroup = g;
      this.root.add(g);
    }
    if (this._markerGroup) this._markerGroup.visible = on;
  }

  // ----------------------------------------------------------------- frame

  update(ctx) {
    const t = ctx.time.elapsed;
    this.ambient.update(ctx.time.dt, t);

    this._tick -= ctx.time.rawDt;
    if (this._tick > 0) return;
    this._tick = TICK;

    const cam = ctx.camera;
    const eye = this._v.copy(cam.position);
    cam.getWorldDirection(this._dir);

    let bestPrompt = null;
    let bestPromptD = 4.2;

    for (const s of this.scenes) {
      const d = Math.sqrt(s.centre.distanceToSquared(eye));
      s.distance = d;
      const shouldBeActive = d < s.activateAt;
      if (shouldBeActive !== s.active) this._setActive(s, shouldBeActive);
      if (!s.active) continue;

      // discovery: close enough, and actually looking into the scene
      if (!s.discovered && d < (s.def.discoverRadius ?? 14)) {
        this._v2.copy(s.centre).sub(eye).normalize();
        if (this._v2.dot(this._dir) > 0.25) {
          s.discovered = true;
          ctx.state.discover(s.def.id, s.def.label);
        }
      }
      // the bonus is for finding the shot, not for wandering past it
      if (s.discovered && !s.credited && d < (s.def.approach?.dist ?? 6) * 1.8) {
        this._v2.copy(s.centre).sub(eye).normalize();
        const facing = this._v2.dot(this._dir);
        const fromAngle = this._angleFromApproach(s, eye);
        if (facing > 0.8 && fromAngle < 0.95) {
          s.credited = true;
          ctx.state.awardXp(s.def.xp ?? 25, `read the scene at ${s.def.label}`);
        }
      }

      for (const l of s.loots) {
        if (l.taken) continue;
        const ld = l.world.distanceTo(eye);
        if (ld < (l.radius ?? 1.8) && ld < bestPromptD) { bestPromptD = ld; bestPrompt = { kind: 'loot', s, l }; }
      }
      for (const n of s.notes) {
        if (n.taken || !s.def.note) continue;
        const nd = n.world.distanceTo(eye);
        if (nd < (n.radius ?? 1.8) && nd < bestPromptD) { bestPromptD = nd; bestPrompt = { kind: 'note', s, n }; }
      }
    }

    this._servePrompt(ctx, bestPrompt);
    this._serveLights(eye);
  }

  /** Angle in radians between the player's actual bearing and the authored one. */
  _angleFromApproach(s, eye) {
    const ax = s.viewpoint.x - s.centre.x;
    const az = s.viewpoint.z - s.centre.z;
    const px = eye.x - s.centre.x;
    const pz = eye.z - s.centre.z;
    const a = Math.atan2(ax, az);
    const b = Math.atan2(px, pz);
    let d = Math.abs(a - b) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d;
  }

  _servePrompt(ctx, target) {
    if (!target) {
      if (this._prompt) { ctx.bus.emit('ui:promptClear', {}); this._prompt = null; }
      return;
    }
    const key = target.kind === 'loot' ? (target.l.label ?? 'CONTAINER') : 'NOTE';
    if (this._prompt !== key) {
      ctx.bus.emit('ui:prompt', { text: `TAKE ${key}`, key: 'E' });
      this._prompt = key;
    }
    if (ctx.input.pressed('use')) {
      if (target.kind === 'loot') this._takeLoot(ctx, target.s, target.l);
      else this._takeNote(ctx, target.s, target.n);
      ctx.bus.emit('ui:promptClear', {});
      this._prompt = null;
    }
  }

  _takeLoot(ctx, s, l) {
    l.taken = true;
    let n = 0;
    for (const item of l.items ?? []) {
      ctx.state.addItem(item.defId, item.count ?? 1);
      n += item.count ?? 1;
    }
    ctx.bus.emit('world:lootOpened', { container: l.label ?? s.def.label });
    ctx.bus.emit('ui:notify', { text: `${n} ITEM${n === 1 ? '' : 'S'} TAKEN`, kind: 'loot' });
  }

  _takeNote(ctx, s, n) {
    n.taken = true;
    const note = { ...s.def.note, source: s.def.label };
    const pip = ctx.get('pipboy');
    if (typeof pip?.addNote === 'function') pip.addNote(note);
    else if (Array.isArray(ctx.state.notes)) ctx.state.notes.push(note);
    ctx.bus.emit('story:note', note);
    ctx.bus.emit('ui:notify', { text: `NOTE ADDED — ${note.title}`, kind: 'info' });
    ctx.state.awardXp(10, 'found a note');
  }

  _setActive(s, on) {
    s.active = on;
    s.group.visible = on;
    if (s.anim) s.anim.active = on;
    if (on) {
      for (const h of s.hisses) {
        this.ctx.bus.emit('story:ambient', { kind: 'radioStatic', position: h.world, on: true, id: s.def.id });
      }
    } else {
      for (const h of s.hisses) {
        this.ctx.bus.emit('story:ambient', { kind: 'radioStatic', position: h.world, on: false, id: s.def.id });
      }
      for (const slot of this._pool) {
        if (slot.owner === s) { slot.owner = null; slot.light.intensity = 0; }
      }
    }
  }

  /**
   * Assign the fixed light pool to whichever active scenes are nearest. The
   * pool size never changes, so no material ever recompiles.
   */
  _serveLights(eye) {
    const wanted = [];
    for (const s of this.scenes) {
      if (!s.active) continue;
      for (const l of s.lights) {
        const d = l.world.distanceTo(eye);
        if (d < (l.distance ?? 8) + 12) wanted.push({ s, l, d });
      }
    }
    wanted.sort((a, b) => a.d - b.d);
    for (let i = 0; i < this._pool.length; i++) {
      const slot = this._pool[i];
      const w = wanted[i];
      if (!w) { slot.light.intensity = 0; slot.owner = null; continue; }
      const L = slot.light;
      L.color.setHex(w.l.color ?? 0xffc98a);
      L.intensity = w.l.intensity ?? 1;
      L.distance = w.l.distance ?? 8;
      L.decay = w.l.decay ?? 2;
      L.position.copy(w.l.world);
      L.userData.flicker = w.l.flicker;
      slot.owner = w.s;
      if (w.l.flicker) {
        const n = Math.sin(this.ctx.time.elapsed * w.l.flicker.speed) *
          Math.sin(this.ctx.time.elapsed * w.l.flicker.speed * 2.7 + i);
        L.intensity *= 1 - w.l.flicker.amp * 0.5 + w.l.flicker.amp * 0.5 * n;
      }
    }
  }

  // --------------------------------------------------------------- teardown

  dispose() {
    for (const s of this.scenes) {
      s.group.traverse((o) => {
        if (o.isMesh && o.userData.ownGeometry) o.geometry?.dispose();
        if (o.isMesh && o.userData.noMerge) { o.geometry = null; o.material?.dispose?.(); }
      });
      this.root?.remove(s.group);
    }
    this.ctx?.collision?.removeBoxesFor?.((e) => !!e.meta?.story);
    this.scenes.length = 0;
    this.ambient.clear();
    this.kit?.dispose();
    disposeWritingCache();
    disposeGeoCache();
    if (this.root?.parent) this.root.parent.remove(this.root);
    if (window.__storyDebug__) delete window.__storyDebug__;
  }
}

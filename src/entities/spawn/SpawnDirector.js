import * as THREE from 'three';
import { mulberry32, hashSeed } from '../../core/Noise.js';

/**
 * Where things live.
 *
 * Spawn points are planned once at boot from whatever the world module offers —
 * landmarks, the safety map, surface types — and degrade gracefully to a seeded
 * ring layout when WORLD has not landed yet, so the build is always playable.
 *
 * Nothing is instantiated until the player is within range. Records outside the
 * activation radius are just numbers, which is how a wasteland with forty
 * inhabitants stays inside a budget of twenty-four live actors.
 */

const _v = new THREE.Vector3();

export class SpawnDirector {
  constructor(mgr) {
    this.mgr = mgr;
    /** @type {Array<{defId:string, pos:THREE.Vector3, opts:object, entity:any, dead:boolean, group:string}>} */
    this.records = [];
    this.activateRadius = 95;
    this.deactivateRadius = 138;
    this.maxLive = 24;
    this._timer = 0;
    this.stats = { planned: 0, live: 0 };
  }

  plan(ctx) {
    const world = ctx.get('world');
    const rng = mulberry32(hashSeed('atomfall:entities:spawn'));
    const half = world?.halfExtent ?? 380;
    const home = world?.spawnPoint ?? new THREE.Vector3(0, 0, 0);
    const landmarks = Array.isArray(world?.landmarks) ? world.landmarks : [];
    const heightAt = (x, z) => ctx.collision.heightAt(x, z);
    const clampWorld = (v) => {
      v.x = Math.max(-half + 20, Math.min(half - 20, v.x));
      v.z = Math.max(-half + 20, Math.min(half - 20, v.z));
      v.y = heightAt(v.x, v.z);
      return v;
    };

    const pick = (re, count) => {
      const hits = landmarks.filter((l) => l && l.position
        && Number.isFinite(l.position.x) && Number.isFinite(l.position.z)
        && re.test(`${l.id ?? ''} ${l.label ?? ''}`));
      return hits.slice(0, count);
    };
    const ring = (originX, originZ, minR, maxR, n, out = []) => {
      for (let i = 0; i < n; i++) {
        const a = rng() * Math.PI * 2;
        const r = minR + rng() * (maxR - minR);
        out.push(clampWorld(new THREE.Vector3(originX + Math.sin(a) * r, 0, originZ + Math.cos(a) * r)));
      }
      return out;
    };

    const add = (defId, pos, opts = {}, group = 'misc') => {
      this.records.push({ defId, pos: clampWorld(pos), opts, entity: null, dead: false, group });
    };
    const routeAround = (cx, cz, r, n) => {
      const route = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rng() * 0.5;
        route.push(clampWorld(new THREE.Vector3(cx + Math.sin(a) * r, 0, cz + Math.cos(a) * r)));
      }
      return route;
    };

    // ------------------------------------------------------------ camps
    let camps = pick(/ruin|factory|station|plant|town|depot|mill|silo|garage|motel|diner|works/i, 3)
      .map((l) => ({ x: l.position.x, z: l.position.z, label: l.label }));
    if (camps.length < 3) {
      const extra = ring(home.x, home.z, 70, Math.min(200, half - 40), 3 - camps.length);
      for (const p of extra) camps.push({ x: p.x, z: p.z, label: 'camp' });
    }
    camps.forEach((c, ci) => {
      const route = routeAround(c.x, c.z, 9 + rng() * 5, 4);
      const n = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        add('raider', new THREE.Vector3(c.x + (rng() - 0.5) * 16, 0, c.z + (rng() - 0.5) * 16),
          { route, group: `camp${ci}` }, `camp${ci}`);
      }
      add('raider_brawler', new THREE.Vector3(c.x + (rng() - 0.5) * 12, 0, c.z + (rng() - 0.5) * 12),
        { route, group: `camp${ci}` }, `camp${ci}`);
      if (ci < 2) {
        add('turret', new THREE.Vector3(c.x + (rng() - 0.5) * 10, 0, c.z + (rng() - 0.5) * 10),
          {}, `camp${ci}`);
      }
      // roaches nesting in the ruins
      const nest = new THREE.Vector3(c.x + (rng() - 0.5) * 22, 0, c.z + (rng() - 0.5) * 22);
      for (let i = 0; i < 3 + Math.floor(rng() * 2); i++) {
        add('radroach', new THREE.Vector3(nest.x + (rng() - 0.5) * 5, 0, nest.z + (rng() - 0.5) * 5),
          { pack: `roach${ci}` }, `camp${ci}`);
      }
    });

    // ----------------------------------------------------------- crater
    let crater = pick(/crater|glow|rad|hot|blast|impact/i, 1)[0];
    let cx, cz;
    if (crater) { cx = crater.position.x; cz = crater.position.z; }
    else {
      // hunt for the most hostile patch the world will admit to
      let best = null;
      for (let i = 0; i < 48; i++) {
        const a = rng() * Math.PI * 2;
        const r = 90 + rng() * Math.min(190, half - 60);
        const px = home.x + Math.sin(a) * r, pz = home.z + Math.cos(a) * r;
        const unsafe = world?.isSafe ? !world.isSafe(px, pz) : false;
        const irradiated = world?.surfaceAt?.(px, pz) === 'irradiated';
        if (unsafe || irradiated) { best = { x: px, z: pz }; break; }
        if (!best) best = { x: px, z: pz };
      }
      cx = best.x; cz = best.z;
    }
    for (let i = 0; i < 6; i++) {
      const a = rng() * Math.PI * 2;
      const r = rng() * 22;
      add('ghoul', new THREE.Vector3(cx + Math.sin(a) * r, 0, cz + Math.cos(a) * r),
        { dormant: true }, 'crater');
    }
    add('brute', new THREE.Vector3(cx + (rng() - 0.5) * 18, 0, cz + (rng() - 0.5) * 18), {}, 'crater');
    if (half > 300) {
      add('brute', new THREE.Vector3(camps[0].x + (rng() - 0.5) * 30, 0, camps[0].z + (rng() - 0.5) * 30), {}, 'roam');
    }

    // ------------------------------------------------------------- road
    const roadPts = [];
    for (let i = 0; i < 40 && roadPts.length < 3; i++) {
      const a = rng() * Math.PI * 2;
      const r = 26 + rng() * 70;
      const px = home.x + Math.sin(a) * r, pz = home.z + Math.cos(a) * r;
      const s = world?.surfaceAt?.(px, pz);
      if (s === 'asphalt' || (!world?.surfaceAt && i > 24)) roadPts.push(new THREE.Vector3(px, 0, pz));
    }
    if (!roadPts.length) roadPts.push(...ring(home.x, home.z, 34, 70, 2));
    const roadRoute = roadPts.map((p) => clampWorld(p.clone()));
    if (roadRoute.length >= 2) {
      add('trader', roadRoute[0].clone(), { route: roadRoute }, 'road');
      add('settler', roadRoute[Math.min(1, roadRoute.length - 1)].clone(), { route: roadRoute }, 'road');
    }
    for (const p of ring(home.x, home.z, 30, 60, 2)) {
      add('settler', p, { route: routeAround(p.x, p.z, 7, 3) }, 'home');
    }

    // ------------------------------------------------------------ packs
    const packCenter = ring(home.x, home.z, 80, Math.min(170, half - 50), 1)[0];
    for (let i = 0; i < 3; i++) {
      add('mongrel', new THREE.Vector3(packCenter.x + (rng() - 0.5) * 10, 0, packCenter.z + (rng() - 0.5) * 10),
        { pack: 'dogs', route: routeAround(packCenter.x, packCenter.z, 16, 4) }, 'dogs');
    }

    // ----------------------------------------------------------- robots
    for (let i = 0; i < 2; i++) {
      const p = ring(home.x, home.z, 55, Math.min(150, half - 50), 1)[0];
      add('eyebot', p, { route: routeAround(p.x, p.z, 22, 4) }, 'robots');
    }

    this.stats.planned = this.records.length;
    return this.records.length;
  }

  update(ctx, dt) {
    this._timer -= dt;
    if (this._timer > 0) return;
    this._timer = 0.45;

    const p = this.mgr.player.position;
    let live = 0;
    for (const r of this.records) if (r.entity) live++;

    for (const r of this.records) {
      const d = Math.hypot(r.pos.x - p.x, r.pos.z - p.z);
      if (r.entity) {
        const e = r.entity;
        const ed = Math.hypot(e.root.position.x - p.x, e.root.position.z - p.z);
        if (e.isAlive && ed > this.deactivateRadius) {
          this.mgr.despawn(e);
          r.entity = null;
          live--;
        }
      } else if (!r.dead && d < this.activateRadius && live < this.maxLive) {
        const e = this.mgr.spawn(r.defId, r.pos, r.opts);
        if (e) { r.entity = e; e.spawnRecord = r; live++; }
      }
    }
    this.stats.live = live;
  }

  /** Called by the manager when something dies so it never respawns. */
  notifyDeath(entity) {
    const r = entity.spawnRecord;
    if (r) { r.dead = true; r.entity = null; }
  }

  notifyDespawn(entity) {
    const r = entity.spawnRecord;
    if (r && r.entity === entity) r.entity = null;
  }
}

export { _v };

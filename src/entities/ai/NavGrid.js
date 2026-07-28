import * as THREE from 'three';
import { clamp } from '../../core/Noise.js';

/**
 * Navigation without a navmesh.
 *
 * Two layers, both lazy:
 *
 *  - **context steering** picks the best of sixteen candidate headings each
 *    time an actor moves, scoring each by progress toward the goal minus the
 *    slope it would have to climb minus how deep it would push into a
 *    collision box. This alone stops characters walking into walls or up
 *    cliffs, and it costs a handful of heightfield samples.
 *
 *  - **A\*** over a coarse cached grid, run at most a few times a second and
 *    capped at a few hundred expansions, for when the direct route is genuinely
 *    blocked and the actor needs to go around a building.
 *
 * Terrain samples are memoised per cell, so a camp full of raiders pays for the
 * heightfield once.
 */

const DIRS = 16;
const DIR_X = new Float32Array(DIRS);
const DIR_Z = new Float32Array(DIRS);
for (let i = 0; i < DIRS; i++) {
  const a = (i / DIRS) * Math.PI * 2;
  DIR_X[i] = Math.sin(a);
  DIR_Z[i] = Math.cos(a);
}

const NEIGH = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, 1, -1, -1, 1, -1, -1];

const _v = new THREE.Vector3();

export class NavGrid {
  constructor(env, collision, opts = {}) {
    this.env = env;
    this.collision = collision;
    this.cell = opts.cell ?? 2.2;
    this.maxSlope = opts.maxSlope ?? 0.62;      // tan of the steepest climb
    this._h = new Map();
    this._open = [];
    this._came = new Map();
    this._g = new Map();
    this._scores = new Float32Array(DIRS);
    this.path = [];
    this.stats = { pathfinds: 0, expansions: 0 };
  }

  key(cx, cz) { return cx * 8192 + cz; }

  heightCell(cx, cz) {
    const k = this.key(cx, cz);
    let h = this._h.get(k);
    if (h === undefined) {
      h = this.env.heightAt((cx + 0.5) * this.cell, (cz + 0.5) * this.cell);
      if (this._h.size > 60000) this._h.clear();
      this._h.set(k, h);
    }
    return h;
  }

  /** Grade between two adjacent cells, as a tangent. */
  gradeBetween(cx, cz, nx, nz) {
    const dh = this.heightCell(nx, nz) - this.heightCell(cx, cz);
    const dist = Math.hypot(nx - cx, nz - cz) * this.cell;
    return Math.abs(dh) / Math.max(0.001, dist);
  }

  cellBlocked(cx, cz, radius = 0.45) {
    const x = (cx + 0.5) * this.cell;
    const z = (cz + 0.5) * this.cell;
    const y = this.heightCell(cx, cz);
    const near = this.collision.nearby(x, z, radius + 0.6);
    for (const e of near) {
      const b = e.box;
      if (b.max.y < y + 0.35) continue;           // low enough to step over
      if (b.min.y > y + 2.1) continue;            // overhead
      if (x > b.min.x - radius && x < b.max.x + radius &&
          z > b.min.z - radius && z < b.max.z + radius) return true;
    }
    return false;
  }

  /**
   * Best heading from (x,z) toward (tx,tz). Writes a normalised direction into
   * `out` and returns a confidence 0..1 — low confidence means "I am stuck,
   * ask for a path".
   */
  steer(x, z, tx, tz, radius, out, avoid = null) {
    const dx = tx - x, dz = tz - z;
    const dist = Math.hypot(dx, dz) || 1;
    const gx = dx / dist, gz = dz / dist;
    const probe = Math.min(2.2, Math.max(0.9, dist));
    const y0 = this.env.heightAt(x, z);
    const near = this.collision.nearby(x, z, probe + radius + 1.2);

    let best = -1e9, bestI = 0;
    for (let i = 0; i < DIRS; i++) {
      const px = x + DIR_X[i] * probe;
      const pz = z + DIR_Z[i] * probe;
      let score = (DIR_X[i] * gx + DIR_Z[i] * gz) * 2.4;

      const dh = this.env.heightAt(px, pz) - y0;
      const grade = dh / probe;
      if (grade > this.maxSlope) score -= 6 + (grade - this.maxSlope) * 8;
      else if (grade < -this.maxSlope * 1.9) score -= 3.5;

      for (const e of near) {
        const b = e.box;
        if (b.max.y < y0 + 0.4 || b.min.y > y0 + 2.2) continue;
        const cx = clamp(px, b.min.x, b.max.x);
        const cz2 = clamp(pz, b.min.z, b.max.z);
        const d2 = (px - cx) * (px - cx) + (pz - cz2) * (pz - cz2);
        const rr = radius + 0.55;
        if (d2 < rr * rr) score -= 5.5 * (1 - Math.sqrt(d2) / rr);
      }

      if (avoid) {
        for (let k = 0; k < avoid.length; k++) {
          const o = avoid[k];
          const ox = px - o.x, oz = pz - o.z;
          const d2 = ox * ox + oz * oz;
          if (d2 < 1.9 * 1.9) score -= 2.0 * (1 - Math.sqrt(d2) / 1.9);
        }
      }

      this._scores[i] = score;
      if (score > best) { best = score; bestI = i; }
    }

    // blend the winner with its neighbours so heading changes are not steppy
    const l = this._scores[(bestI + DIRS - 1) % DIRS];
    const r = this._scores[(bestI + 1) % DIRS];
    const wl = Math.max(0, l - best + 2.2);
    const wr = Math.max(0, r - best + 2.2);
    let ox = DIR_X[bestI] * 2.2 + DIR_X[(bestI + DIRS - 1) % DIRS] * wl + DIR_X[(bestI + 1) % DIRS] * wr;
    let oz = DIR_Z[bestI] * 2.2 + DIR_Z[(bestI + DIRS - 1) % DIRS] * wl + DIR_Z[(bestI + 1) % DIRS] * wr;
    const ol = Math.hypot(ox, oz) || 1;
    out.set(ox / ol, 0, oz / ol);
    return clamp((best + 2) / 4.4, 0, 1);
  }

  /** Coarse A*. Fills `outPath` with {x,z} waypoints; returns true on success. */
  findPath(fromX, fromZ, toX, toZ, outPath, maxNodes = 420) {
    this.stats.pathfinds++;
    outPath.length = 0;
    const cs = this.cell;
    const sx = Math.floor(fromX / cs), sz = Math.floor(fromZ / cs);
    const gx = Math.floor(toX / cs), gz = Math.floor(toZ / cs);
    if (sx === gx && sz === gz) return false;

    const open = this._open;
    open.length = 0;
    this._came.clear();
    this._g.clear();
    const sk = this.key(sx, sz);
    this._g.set(sk, 0);
    open.push({ k: sk, cx: sx, cz: sz, f: 0 });

    let found = false;
    let expansions = 0;
    let goalKey = 0;
    while (open.length && expansions < maxNodes) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
      const cur = open.splice(bi, 1)[0];
      expansions++;
      if (cur.cx === gx && cur.cz === gz) { found = true; goalKey = cur.k; break; }
      const cg = this._g.get(cur.k) ?? 0;
      for (let d = 0; d < 8; d++) {
        const nx = cur.cx + NEIGH[d * 2];
        const nz = cur.cz + NEIGH[d * 2 + 1];
        if (this.gradeBetween(cur.cx, cur.cz, nx, nz) > this.maxSlope) continue;
        if (this.cellBlocked(nx, nz)) continue;
        const nk = this.key(nx, nz);
        const step = (nx !== cur.cx && nz !== cur.cz) ? 1.414 : 1;
        const ng = cg + step;
        if ((this._g.get(nk) ?? Infinity) <= ng) continue;
        this._g.set(nk, ng);
        this._came.set(nk, cur);
        const h = Math.hypot(gx - nx, gz - nz);
        open.push({ k: nk, cx: nx, cz: nz, f: ng + h * 1.08 });
      }
    }
    this.stats.expansions += expansions;
    if (!found) return false;

    let node = { k: goalKey, cx: gx, cz: gz };
    const rev = [];
    let guard = 0;
    while (node && guard++ < 512) {
      rev.push({ x: (node.cx + 0.5) * cs, z: (node.cz + 0.5) * cs });
      node = this._came.get(node.k);
    }
    for (let i = rev.length - 1; i >= 0; i--) outPath.push(rev[i]);
    if (outPath.length) { outPath[outPath.length - 1].x = toX; outPath[outPath.length - 1].z = toZ; }
    return true;
  }

  /** Nearest spot around `x,z` that a body of `radius` can actually stand on. */
  findStandable(x, z, radius, tries = 12, spread = 6, out = _v) {
    for (let i = 0; i < tries; i++) {
      const a = (i / tries) * Math.PI * 2 * 1.618;
      const r = (i / tries) * spread;
      const px = x + Math.sin(a) * r;
      const pz = z + Math.cos(a) * r;
      const cx = Math.floor(px / this.cell), cz = Math.floor(pz / this.cell);
      if (this.cellBlocked(cx, cz, radius)) continue;
      return out.set(px, this.env.heightAt(px, pz), pz);
    }
    return out.set(x, this.env.heightAt(x, z), z);
  }
}

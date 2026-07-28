import { evalWhen } from './Conditions.js';

/**
 * Barks — the one-liners an NPC says without you asking.
 *
 * Three triggers: proximity (you wandered into their orbit), event (gunfire
 * nearby, somebody died, the weather turned), and standing (they've heard what
 * you did to the Laundromat). Each entry is a condition plus a pool of lines;
 * the pool is drawn without replacement until exhausted, which stops the
 * "SEE YOU'RE IN A HURRY" problem where one line loops until it means nothing.
 *
 * Bark schema, hung off a tree as `barks`:
 *   {
 *     approach: [{ when, lines: [...], cooldown: 45 }],
 *     idle:     [{ when, lines: [...], cooldown: 90 }],
 *     combat:   [{ when, lines: [...] }],
 *     farewell: [{ when, lines: [...] }],
 *   }
 */

const GLOBAL_COOLDOWN = 6.5;

export class BarkDirector {
  constructor(module) {
    this.module = module;
    this.ctx = module.ctx;
    this.graph = module.graph;

    this._cooldowns = new Map();   // `${npcId}:${category}:${i}` -> time remaining
    this._pools = new Map();       // same key -> shuffled remaining indices
    this._globalCd = 2.0;
    this._inRange = new Set();
    this._idleTimer = new Map();
    this._active = null;           // { npcId, text, t }
  }

  bind(bus) {
    bus.on('combat:fire', () => this.fire('combat', { radius: 30 }));
    bus.on('combat:kill', () => this.fire('combat', { radius: 34, force: true }));
    bus.on('player:damaged', () => this.fire('combat', { radius: 20 }));
    bus.on('world:weather', () => this.fire('idle', { radius: 16 }));
  }

  /** @returns {{npcId,text,speaker,alpha}|null} */
  current() { return this._active; }

  update(dt) {
    this._globalCd = Math.max(0, this._globalCd - dt);
    for (const [k, v] of this._cooldowns) {
      const n = v - dt;
      if (n <= 0) this._cooldowns.delete(k); else this._cooldowns.set(k, n);
    }
    if (this._active) {
      this._active.t -= dt;
      if (this._active.t <= 0) this._active = null;
    }

    // Proximity: entering an NPC's orbit fires `approach`; loitering fires `idle`.
    const player = this.ctx.camera.position;
    for (const npcId of this.graph.trees.keys()) {
      const anchor = this.module.anchorFor(npcId);
      if (!anchor) continue;
      const mem = this.graph.mem(npcId);
      if (mem.dead) { this._inRange.delete(npcId); continue; }
      const d = anchor.distanceTo(player);
      const near = d < 11;
      if (near && !this._inRange.has(npcId)) {
        this._inRange.add(npcId);
        this._idleTimer.set(npcId, 14 + Math.random() * 10);
        this.speak(npcId, 'approach');
      } else if (!near && this._inRange.has(npcId)) {
        this._inRange.delete(npcId);
        if (d < 18) this.speak(npcId, 'farewell');
      } else if (near) {
        const t = (this._idleTimer.get(npcId) ?? 20) - dt;
        if (t <= 0) { this._idleTimer.set(npcId, 18 + Math.random() * 16); this.speak(npcId, 'idle'); }
        else this._idleTimer.set(npcId, t);
      }
    }
  }

  /** Fire a category on every NPC within `radius` of the player. */
  fire(category, { radius = 25, force = false } = {}) {
    const player = this.ctx.camera.position;
    for (const npcId of this.graph.trees.keys()) {
      const anchor = this.module.anchorFor(npcId);
      if (!anchor) continue;
      if (anchor.distanceTo(player) > radius) continue;
      if (this.speak(npcId, category, force)) return;
    }
  }

  speak(npcId, category, force = false) {
    if (this.module.isOpen()) return false;
    if (!force && this._globalCd > 0) return false;
    const tree = this.graph.trees.get(npcId);
    const entries = tree?.barks?.[category];
    if (!entries?.length) return false;
    const mem = this.graph.mem(npcId);
    if (mem.dead) return false;
    const scope = this.graph.scope(npcId);

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const key = `${npcId}:${category}:${i}`;
      if (this._cooldowns.has(key)) continue;
      if (e.when && !evalWhen(e.when, scope)) continue;

      const line = this._draw(key, e.lines, scope);
      if (!line) continue;
      this._cooldowns.set(key, e.cooldown ?? 40);
      this._globalCd = GLOBAL_COOLDOWN;

      const npc = this.graph.npc(npcId);
      this._active = { npcId, speaker: npc?.name ?? npcId, text: line, t: 4.2 };
      this.ctx.bus.emit('ui:subtitle', { text: line, speaker: npc?.name ?? npcId, ms: 4200 });
      this.ctx.bus.emit('dialogue:bark', { npcId, category, text: line });
      return true;
    }
    return false;
  }

  /** Draw without replacement so a pool of five lines takes five plays to repeat. */
  _draw(key, lines, scope) {
    if (!lines?.length) return null;
    let pool = this._pools.get(key);
    if (!pool || pool.length === 0) {
      pool = lines.map((_, i) => i);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      this._pools.set(key, pool);
    }
    const line = lines[pool.pop()];
    return typeof line === 'function' ? line(this.ctx, scope) : line;
  }
}

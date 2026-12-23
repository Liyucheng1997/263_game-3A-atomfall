import { sculpt } from './Clay.js';

/** Round-robin worker pool for the mesher; meshes inline if workers are refused. */
export class SculptPool {
  constructor(n = Math.max(1, Math.min(6, (navigator.hardwareConcurrency ?? 4) - 2))) {
    this.jobs = new Map(); this.seq = 0; this.workers = [];
    try {
      for (let i = 0; i < n; i++) {
        const w = new Worker(new URL('./sculpt.worker.js', import.meta.url), { type: 'module' });
        w.onmessage = ({ data }) => { this.jobs.get(data.id)?.resolve(data.lods); this.jobs.delete(data.id); };
        w.onerror = () => { this.dead = true; for (const j of this.jobs.values()) j.reject(new Error('sculpt worker failed')); this.jobs.clear(); };
        this.workers.push(w);
      }
    } catch { this.dead = true; }
  }

  async run(layers, scales) {
    if (this.dead || !this.workers.length) return scales.map((s) => sculpt(layers, s));
    const id = ++this.seq;
    try {
      return await new Promise((resolve, reject) => {
        this.jobs.set(id, { resolve, reject });
        this.workers[id % this.workers.length].postMessage({ id, layers, scales });
      });
    } catch { return scales.map((s) => sculpt(layers, s)); }
  }

  close() { for (const w of this.workers) w.terminate(); this.workers.length = 0; this.dead = true; }
}

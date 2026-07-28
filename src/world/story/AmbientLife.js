import * as THREE from 'three';
import { Rng } from './StoryKit.js';

/**
 * Small motion, so a static scene breathes.
 *
 * A door that swings a few degrees, a ventilator that turns, a curtain in a
 * broken window, paper lifting off a desk. None of it is animation in any real
 * sense — it is a handful of sine waves on transforms of already-merged meshes,
 * and it costs one matrix update each. It is also the difference between a
 * diorama and a place.
 *
 * Motion is authored on the prop (`userData.swing`, `.spin`, `.curtain`,
 * `.flutter`, `.flicker`) and harvested here at bake time.
 */
export class AmbientLife {
  constructor() {
    /** @type {Array<{items: Array, active: boolean}>} */
    this._scenes = [];
    this._wind = 0;
    this._windTarget = 0.5;
  }

  /** Harvest every animated island under a baked vignette group. */
  collect(group, seed = 1) {
    const rng = new Rng(seed);
    const items = [];
    group.traverse((o) => {
      const u = o.userData;
      if (!u) return;
      if (u.swing) {
        items.push({ o, k: 1, amp: u.swing.amp, base: u.swing.base ?? o.rotation.y, sp: u.swing.speed, ph: rng.range(0, 6.283) });
      }
      if (u.swingX) {
        items.push({ o, k: 2, amp: u.swingX.amp, base: u.swingX.base ?? o.rotation.x, sp: u.swingX.speed, ph: rng.range(0, 6.283) });
      }
      if (u.spin) {
        items.push({ o, k: 3, axis: u.spin.axis ?? 'y', sp: u.spin.speed, jitter: u.spin.jitter ?? 0.35, ph: rng.range(0, 6.283) });
      }
      if (u.curtain) {
        items.push({ o, k: 4, amp: u.curtain.amp, sp: u.curtain.speed, ph: rng.range(0, 6.283), baseZ: o.rotation.z });
      }
      if (u.flutter) {
        items.push({ o, k: 5, amp: u.flutter.amp, sp: u.flutter.speed, ph: rng.range(0, 6.283), baseY: o.position.y });
      }
      if (u.chime) {
        items.push({ o, k: 6, amp: u.chime.amp ?? 0.14, sp: u.chime.speed ?? 1.1, ph: rng.range(0, 6.283), baseZ: o.rotation.z });
      }
      if (o.isLight && u.flicker) {
        items.push({ o, k: 7, base: o.intensity, amp: u.flicker.amp ?? 0.3, sp: u.flicker.speed ?? 9, ph: rng.range(0, 6.283) });
      }
    });
    const scene = { items, active: false };
    if (items.length) this._scenes.push(scene);
    return scene;
  }

  remove(scene) {
    const i = this._scenes.indexOf(scene);
    if (i >= 0) this._scenes.splice(i, 1);
  }

  clear() { this._scenes.length = 0; }

  /** Wind gusts drive door and curtain amplitude so motion is not metronomic. */
  _updateWind(dt, t) {
    this._windTarget = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * 0.13)) * (0.6 + 0.4 * Math.sin(t * 0.41 + 1.3));
    this._wind += (this._windTarget - this._wind) * Math.min(1, dt * 0.8);
  }

  update(dt, t) {
    this._updateWind(dt, t);
    const w = this._wind;
    for (let s = 0; s < this._scenes.length; s++) {
      const scene = this._scenes[s];
      if (!scene.active) continue;
      const items = scene.items;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        switch (it.k) {
          case 1:
            it.o.rotation.y = it.base + Math.sin(t * it.sp + it.ph) * it.amp * w;
            break;
          case 2:
            it.o.rotation.x = it.base + Math.sin(t * it.sp + it.ph) * it.amp * w;
            break;
          case 3: {
            const v = it.sp * (0.65 + it.jitter * (0.5 + 0.5 * Math.sin(t * 0.7 + it.ph))) * w;
            it.o.rotation[it.axis] += v * dt;
            break;
          }
          case 4: {
            const a = Math.sin(t * it.sp + it.ph) * 0.55 + Math.sin(t * it.sp * 2.3 + it.ph) * 0.45;
            it.o.rotation.z = it.baseZ + a * it.amp * w;
            it.o.rotation.x = a * it.amp * 0.5 * w;
            break;
          }
          case 5: {
            const a = Math.sin(t * it.sp + it.ph);
            it.o.position.y = it.baseY + Math.max(0, a) * it.amp * w;
            it.o.rotation.y += dt * 0.25 * w * (a > 0.7 ? 1 : 0);
            break;
          }
          case 6: {
            it.o.rotation.z = it.baseZ + Math.sin(t * it.sp + it.ph) * it.amp * w;
            it.o.rotation.x = Math.sin(t * it.sp * 1.37 + it.ph) * it.amp * 0.7 * w;
            break;
          }
          case 7: {
            const n = Math.sin(t * it.sp + it.ph) * Math.sin(t * it.sp * 2.7 + it.ph * 1.7);
            it.o.intensity = it.base * (1 - it.amp * 0.5 + it.amp * 0.5 * n);
            break;
          }
        }
      }
    }
  }
}

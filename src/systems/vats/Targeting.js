import * as THREE from 'three';
import {
  LIMBS, DEFAULT_LIMB_MULT, FALLBACK_WEAPON, computeHitChance,
} from './HitChance.js';

/**
 * Target acquisition, limb resolution and occlusion sampling.
 *
 * Everything here is defensive about ENTITIES: the contract promises
 * `hitboxes: [{ limb, mesh, multiplier }]` but a rig may only publish some of
 * them, or none at all. When a limb is missing we synthesise one from the
 * entity's world bounding box using human proportions, so V.A.T.S. always has
 * six selectable targets on a humanoid regardless of who built the rig.
 *
 * Costs are budgeted, not free:
 *   - the target list refreshes at ~12Hz, not per frame
 *   - limb world centres refresh at ~20Hz
 *   - occlusion raycasts are cached per (entity, limb) for 100ms and are drip
 *     fed from a round-robin queue with a hard per-frame ray budget
 */

const MAX_TARGETS = 8;
const OCCLUSION_TTL = 0.1;          // seconds
const RAY_BUDGET_PER_FRAME = 42;

/** Fraction-of-height proportions used when a rig publishes no hitbox. */
const SYNTH = {
  head:     { y: 0.915, x: 0.000, r: 0.062 },
  torso:    { y: 0.680, x: 0.000, r: 0.135 },
  leftArm:  { y: 0.715, x: -0.205, r: 0.055 },
  rightArm: { y: 0.715, x: 0.205, r: 0.055 },
  leftLeg:  { y: 0.260, x: -0.078, r: 0.072 },
  rightLeg: { y: 0.260, x: 0.078, r: 0.072 },
};

/** Offsets (in limb radii) for the occlusion sample rosette. */
const ROSETTE = [
  [0, 0], [-0.62, 0.34], [0.62, 0.34], [-0.52, -0.46], [0.52, -0.46],
];

let _uid = 0;

class LimbSlot {
  constructor(limb) {
    this.limb = limb;
    this.center = new THREE.Vector3();
    this.radius = 0.12;
    this.multiplier = DEFAULT_LIMB_MULT[limb] ?? 1;
    this.condition = 1;
    this.destroyed = false;
    this.visibility = 1;
    this.chance = 0;
    this.detail = null;
    this.sx = 0; this.sy = 0; this.sr = 12;
    this.onScreen = false;
    this._occAt = -1e9;
    this._mesh = null;
  }
}

class TargetSlot {
  constructor() {
    this.key = ++_uid;
    this.entity = null;
    this.distance = 0;
    this.speed = 0;
    this.valid = false;
    this.onScreen = false;
    this.sx = 0; this.sy = 0;
    this.anchor = new THREE.Vector3();
    this.name = 'HOSTILE';
    this.limbs = new Map();
    this._prevPos = new THREE.Vector3();
    this._prevAt = -1;
    for (const l of LIMBS) this.limbs.set(l, new LimbSlot(l));
  }
}

export class Targeting {
  constructor() {
    this.targets = [];                 // active TargetSlot list, sorted by screen distance
    this._pool = [];
    this._byEntity = new Map();

    this._box = new THREE.Box3();
    this._size = new THREE.Vector3();
    this._center = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._proj = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._eye = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._frustum = new THREE.Frustum();
    this._m4 = new THREE.Matrix4();

    this._occQueue = [];
    this._occCursor = 0;

    this._lastAcquire = -1e9;
    this._lastPose = -1e9;
    this._rayCount = 0;
  }

  reset() {
    for (const t of this.targets) this._pool.push(t);
    this.targets.length = 0;
    this._byEntity.clear();
    this._occQueue.length = 0;
    this._occCursor = 0;
    this._lastAcquire = -1e9;
    this._lastPose = -1e9;
  }

  _slotFor(entity) {
    let slot = this._byEntity.get(entity);
    if (slot) return slot;
    slot = this._pool.pop() ?? new TargetSlot();
    slot.entity = entity;
    slot._prevAt = -1;
    for (const l of LIMBS) {
      const s = slot.limbs.get(l);
      s._occAt = -1e9;
      s.visibility = 1;
      s.destroyed = false;
      s.condition = 1;
    }
    this._byEntity.set(entity, slot);
    return slot;
  }

  // ------------------------------------------------------------------ acquire

  /**
   * Rebuild the target list. Sources hostiles from ENTITIES, plus any extra
   * entity-shaped objects handed in (the simulation dummy).
   */
  acquire(ctx, { origin, radius = 45, extra = null, now = 0, force = false }) {
    if (!force && now - this._lastAcquire < 1 / 12) return this.targets;
    this._lastAcquire = now;

    const entities = ctx.get('entities');
    let list = null;
    try {
      list = entities?.hostilesNear?.(origin, radius) ?? null;
    } catch { list = null; }

    const candidates = [];
    if (list) for (const e of list) if (e) candidates.push(e);
    if (extra) for (const e of extra) if (e && !candidates.includes(e)) candidates.push(e);

    ctx.camera.updateMatrixWorld();
    this._m4.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(this._m4);
    this._eye.copy(ctx.camera.position);

    const keep = new Set();
    const scored = [];

    for (const e of candidates) {
      if (!e.root || e.isAlive === false) continue;
      if (e.isHostile === false && list) continue;

      this._anchorOf(e, this._v);
      const d = this._v.distanceTo(origin);
      if (d > radius) continue;
      if (!this._frustum.containsPoint(this._v)) continue;

      // Gate the whole target on line of sight, but probe three heights before
      // giving up: a body behind a car bonnet is still a legitimate target, and
      // a shallow ray to the chest clips terrain far too easily. Per-limb
      // occlusion below is what actually decides the percentages.
      const filter = makeFilter(e);
      let visible = false;
      this._headOf(e, this._v2);
      for (let i = 0; i < 3 && !visible; i++) {
        this._v2.y -= i === 0 ? 0 : 0.42;
        try {
          visible = ctx.collision?.hasLineOfSight?.(this._eye, this._v2, filter) ?? true;
        } catch { visible = true; }
      }
      if (!visible) continue;

      scored.push({ e, d });
    }

    scored.sort((a, b) => a.d - b.d);
    if (scored.length > MAX_TARGETS) scored.length = MAX_TARGETS;

    const next = [];
    for (const { e, d } of scored) {
      const slot = this._slotFor(e);
      slot.distance = d;
      slot.valid = true;
      slot.name = nameOf(e);
      keep.add(e);
      next.push(slot);

      // Prefer the entity's own reported speed; fall back to differencing the
      // root position between acquisitions.
      this._anchorOf(e, this._v);
      if (typeof e.speed === 'number') {
        slot.speed = Math.abs(e.speed);
      } else if (slot._prevAt >= 0 && now > slot._prevAt) {
        const dt = now - slot._prevAt;
        slot.speed = dt > 1e-4 ? this._v.distanceTo(slot._prevPos) / dt : 0;
      }
      slot._prevPos.copy(this._v);
      slot._prevAt = now;
      slot.anchor.copy(this._v);
    }

    for (const [e, slot] of this._byEntity) {
      if (keep.has(e)) continue;
      this._byEntity.delete(e);
      slot.entity = null;
      this._pool.push(slot);
    }

    this.targets = next;
    this._rebuildOcclusionQueue();
    this.refreshPose(ctx, now, true);
    return this.targets;
  }

  _rebuildOcclusionQueue() {
    this._occQueue.length = 0;
    for (const t of this.targets) {
      for (const l of LIMBS) {
        const s = t.limbs.get(l);
        s.owner = t;
        this._occQueue.push(s);
      }
    }
    this._occCursor = 0;
  }

  // --------------------------------------------------------------- limb pose

  /** Refresh limb world centres and radii. Cheap enough for ~20Hz. */
  refreshPose(ctx, now, force = false) {
    if (!force && now - this._lastPose < 1 / 20) return;
    this._lastPose = now;

    for (const t of this.targets) {
      const e = t.entity;
      if (!e?.root) continue;

      e.root.updateWorldMatrix(true, true);
      this._box.setFromObject(e.root);
      if (this._box.isEmpty()) continue;
      this._box.getSize(this._size);
      this._box.getCenter(this._center);
      const height = Math.max(0.6, this._size.y);

      e.root.getWorldQuaternion(this._q);
      this._right.set(1, 0, 0).applyQuaternion(this._q);
      this._right.y = 0;
      if (this._right.lengthSq() < 1e-6) this._right.set(1, 0, 0);
      this._right.normalize();

      const hitboxes = Array.isArray(e.hitboxes) ? e.hitboxes : null;
      // Snapshot as scalars — the shared Box3/Vector3 temporaries get clobbered
      // by the per-hitbox measurements below.
      const footY = this._box.min.y;
      const bodyX = this._center.x;
      const bodyZ = this._center.z;

      const reach = height * 1.4 + 0.6;         // nothing on a body is further out than this

      for (const limb of LIMBS) {
        const slot = t.limbs.get(limb);
        const hb = hitboxes ? hitboxes.find((h) => h && h.limb === limb) : null;
        let resolved = false;

        if (hb?.mesh && hb.mesh.visible !== false) {
          this._box.setFromObject(hb.mesh);
          if (!this._box.isEmpty()) {
            this._box.getCenter(this._v2);
            // Sanity gate: a detached proxy, an LOD-swapped rig or a stale world
            // matrix puts the "limb" near the world origin. Anything that is not
            // plausibly on this body falls through to the synthesised skeleton
            // rather than painting a marker in the wrong postcode.
            if (this._v2.distanceTo(this._center) <= reach) {
              slot.center.copy(this._v2);
              this._box.getSize(this._size);
              // Effective silhouette radius: half the geometric mean of the two
              // largest extents. An arm reads as its length x its thickness.
              const d = [this._size.x, this._size.y, this._size.z].sort((a, b) => b - a);
              slot.radius = Math.max(0.03, 0.5 * Math.sqrt(d[0] * d[1]));
              slot.multiplier = hb.multiplier ?? DEFAULT_LIMB_MULT[limb] ?? 1;
              slot._mesh = hb.mesh;
              resolved = true;
            }
          }
        }

        if (!resolved) {
          const p = SYNTH[limb];
          slot._mesh = null;
          slot.center.set(
            bodyX + this._right.x * p.x * height,
            footY + p.y * height,
            bodyZ + this._right.z * p.x * height,
          );
          slot.radius = Math.max(0.035, p.r * height);
          slot.multiplier = hb?.multiplier ?? DEFAULT_LIMB_MULT[limb] ?? 1;
        }

        slot.condition = limbCondition(e, limb, hb);
        slot.destroyed = limbDestroyed(e, limb, hb);
      }
    }
  }

  // -------------------------------------------------------------- occlusion

  /**
   * Drip-feed occlusion raycasts. `focus` gets the full five-point rosette;
   * everyone else gets two samples, which is enough to tell "behind a wall"
   * from "in the open".
   */
  stepOcclusion(ctx, now, focusEntity) {
    if (!this._occQueue.length) return;
    this._rayCount = 0;
    const total = this._occQueue.length;
    let scanned = 0;

    while (this._rayCount < RAY_BUDGET_PER_FRAME && scanned < total) {
      const slot = this._occQueue[this._occCursor];
      this._occCursor = (this._occCursor + 1) % total;
      scanned++;
      if (!slot) continue;
      if (now - slot._occAt < OCCLUSION_TTL) continue;

      const owner = slot.owner;
      if (!owner?.entity) { slot._occAt = now; continue; }
      const samples = owner.entity === focusEntity ? 5 : 2;
      slot.visibility = this._sample(ctx, owner.entity, slot, samples);
      slot._occAt = now;
      this._rayCount += samples;
    }
  }

  _sample(ctx, entity, slot, samples) {
    const col = ctx.collision;
    if (!col?.hasLineOfSight) return 1;
    const cam = ctx.camera;
    this._eye.copy(cam.position);
    this._right.set(1, 0, 0).applyQuaternion(cam.quaternion);
    this._up.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const filter = makeFilter(entity);

    let clear = 0;
    for (let i = 0; i < samples; i++) {
      const [ox, oy] = ROSETTE[i];
      this._v.copy(slot.center)
        .addScaledVector(this._right, ox * slot.radius)
        .addScaledVector(this._up, oy * slot.radius);
      let ok = true;
      try { ok = col.hasLineOfSight(this._eye, this._v, filter); } catch { ok = true; }
      if (ok) clear++;
    }
    return clear / samples;
  }

  // ------------------------------------------------------------- projection

  /** Project every limb to screen space. Called once per overlay redraw. */
  project(ctx, width, height) {
    const cam = ctx.camera;
    cam.updateMatrixWorld();
    const hw = width * 0.5;
    const hh = height * 0.5;
    this._right.set(1, 0, 0).applyQuaternion(cam.quaternion);

    for (const t of this.targets) {
      let anyOn = false;
      let sx = 0, sy = 0, n = 0;
      for (const limb of LIMBS) {
        const slot = t.limbs.get(limb);
        this._proj.copy(slot.center).project(cam);
        const behind = this._proj.z > 1;
        slot.sx = hw + this._proj.x * hw;
        slot.sy = hh - this._proj.y * hh;
        slot.onScreen = !behind
          && slot.sx > -120 && slot.sx < width + 120
          && slot.sy > -120 && slot.sy < height + 120;

        // Screen radius from a point offset one limb-radius to camera right.
        this._v.copy(slot.center).addScaledVector(this._right, slot.radius);
        this._v.project(cam);
        slot.sr = Math.max(6, Math.abs((hw + this._v.x * hw) - slot.sx));

        if (slot.onScreen) { anyOn = true; sx += slot.sx; sy += slot.sy; n++; }
      }
      t.onScreen = anyOn;
      t.sx = n ? sx / n : 0;
      t.sy = n ? sy / n : 0;
    }
  }

  // ------------------------------------------------------------ hit chances

  /** Recompute every limb's chance from the current inputs. */
  scoreAll(ctx, inputs) {
    for (const t of this.targets) {
      for (const limb of LIMBS) {
        const slot = t.limbs.get(limb);
        const r = this.score(ctx, t, slot, inputs);
        slot.chance = r.chance;
        slot.detail = r;
      }
    }
  }

  score(ctx, target, slot, inputs) {
    const eye = inputs.eye ?? ctx.camera.position;
    const distance = slot.center.distanceTo(eye);
    if (slot.destroyed) {
      return { chance: 0, destroyed: true, visibility: 0, sigma: 0, ang: 0, factors: {} };
    }
    return computeHitChance({
      distance,
      limbRadius: slot.radius,
      visibility: slot.visibility,
      spread: inputs.spread,
      range: inputs.range,
      skill: inputs.skill,
      perception: inputs.perception,
      weaponCondition: inputs.weaponCondition,
      armCondition: inputs.armCondition,
      targetSpeed: target.speed,
      crouching: inputs.crouching,
      playerMoving: inputs.playerMoving,
      light: inputs.light,
      pellets: inputs.pellets,
    });
  }

  // ---------------------------------------------------------------- helpers

  _anchorOf(entity, out) {
    if (entity.headPosition) {
      try {
        entity.headPosition(out);
        out.y -= 0.35;
        return out;
      } catch { /* fall through */ }
    }
    entity.root.getWorldPosition(out);
    out.y += 1.0;
    return out;
  }

  _headOf(entity, out) {
    if (entity.headPosition) {
      try { return entity.headPosition(out); } catch { /* fall through */ }
    }
    entity.root.getWorldPosition(out);
    out.y += 1.6;
    return out;
  }

  find(entity) {
    return this._byEntity.get(entity) ?? null;
  }

  /**
   * One-shot measurement of a single entity, used by the public
   * `vats.hitChance(entity, limb)` so the HUD and a reviewer can query a
   * number without V.A.T.S. being open. Samples occlusion synchronously.
   */
  solo(ctx, entity, now = 0) {
    if (!entity?.root) return null;
    const slot = this._slotFor(entity);
    this.targets = [slot];
    slot.valid = true;
    slot.name = nameOf(entity);
    this._anchorOf(entity, this._v);
    slot.anchor.copy(this._v);
    slot.distance = this._v.distanceTo(ctx.camera.position);
    slot.speed = 0;
    this._rebuildOcclusionQueue();
    this.refreshPose(ctx, now, true);
    for (const limb of LIMBS) {
      const ls = slot.limbs.get(limb);
      ls.visibility = ls.destroyed ? 0 : this._sample(ctx, entity, ls, 3);
      ls._occAt = now;
    }
    return slot;
  }
}

/** Ignore hits on the target's own body when testing line of sight to it. */
function makeFilter(entity) {
  const root = entity.root;
  return (h) => {
    let o = h.object;
    while (o) {
      if (o === root) return false;
      o = o.parent;
    }
    return true;
  };
}

/**
 * Per-limb condition, 0..1. ENTITIES is free to publish this as
 * `limbCondition`, as a `limbHealth`/`limbMax` pair, or not at all — all three
 * shapes resolve here so V.A.T.S. never has to know which rig it is looking at.
 */
function limbCondition(entity, limb, hb) {
  if (hb && typeof hb.condition === 'number') return clamp01(hb.condition);

  const cond = entity.limbCondition ?? entity.limbs;
  if (cond && typeof cond[limb] === 'number') {
    const v = cond[limb];
    return clamp01(v > 1 ? v / 100 : v);
  }

  const cur = entity.limbHealth;
  const max = entity.limbMax;
  if (cur && typeof cur[limb] === 'number') {
    const m = (max && typeof max[limb] === 'number' && max[limb] > 0) ? max[limb] : null;
    return clamp01(m ? cur[limb] / m : (cur[limb] > 1 ? cur[limb] / 100 : cur[limb]));
  }

  if (entity.crippled && (entity.crippled[limb] === true || entity.crippled?.has?.(limb))) return 0;
  return 1;
}

function limbDestroyed(entity, limb, hb) {
  if (hb?.destroyed === true) return true;
  if (hb?.mesh && hb.mesh.visible === false) return true;
  const sev = entity.limbSevered;
  if (sev && (sev[limb] === true || sev?.has?.(limb))) return true;
  if (entity.severedBones?.has?.(limb)) return true;
  if (entity.destroyedLimbs?.has?.(limb)) return true;
  if (entity.dismembered && entity.dismembered[limb] === true) return true;
  return false;
}

function nameOf(entity) {
  const raw = entity.displayName ?? entity.def?.name ?? entity.name
    ?? entity.label ?? entity.defId ?? 'HOSTILE';
  return String(raw).replace(/[_-]+/g, ' ').toUpperCase().slice(0, 22);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export { FALLBACK_WEAPON };

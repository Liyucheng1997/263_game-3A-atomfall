import { DEG, put, rot } from '../StoryKit.js';
import { makeSkeleton } from '../props/Skeleton.js';

/**
 * Authoring helpers shared by every vignette file.
 *
 * The whole point of these three functions is that a vignette definition should
 * read like a stage direction — "skeleton, seated, at the desk, facing the
 * window" — and nothing else.
 */

/**
 * Place an object and add it to the scene. Rotations are in **degrees** and
 * compose with whatever the prop builder already set, so a prop that arrives
 * pre-tilted stays tilted.
 */
export function at(p, obj, x = 0, y = 0, z = 0, ryDeg = 0, extra = null) {
  put(obj, x, y, z);
  obj.rotation.y += ryDeg * DEG;
  if (extra) {
    if (extra.rx) obj.rotation.x += extra.rx * DEG;
    if (extra.rz) obj.rotation.z += extra.rz * DEG;
    if (extra.scale) obj.scale.multiplyScalar(extra.scale);
  }
  p.add(obj);
  return obj;
}

/** Build, pose and place a skeleton. `y` is the height of its **pelvis**. */
export function skel(p, opts, x, y, z, ryDeg = 0, extra = null) {
  const s = makeSkeleton({ seed: p.rng.int(1, 99999), ...opts });
  return at(p, s, x, y, z, ryDeg, extra);
}

/** Lay a skeleton flat on its back. `y` is the height of the ground it lies on. */
export function skelSupine(p, opts, x, y, z, headingDeg = 0) {
  const s = makeSkeleton({ pose: 'supine', seed: p.rng.int(1, 99999), ...opts });
  put(s, x, y + 0.14, z);
  s.rotation.set(-Math.PI / 2, headingDeg * DEG, 0, 'YXZ');
  p.add(s);
  return s;
}

/** Lay a skeleton on its side, curled. */
export function skelCurled(p, opts, x, y, z, headingDeg = 0) {
  const s = makeSkeleton({ pose: 'curled', seed: p.rng.int(1, 99999), ...opts });
  put(s, x, y + 0.2, z);
  s.rotation.set(0, headingDeg * DEG, Math.PI / 2, 'YXZ');
  p.add(s);
  return s;
}

/** Identity pass-through that also fails loudly on a malformed definition. */
export function vignette(def) {
  if (!def.id || typeof def.build !== 'function') {
    throw new Error(`[story] malformed vignette definition: ${def?.id ?? '(no id)'}`);
  }
  return {
    xp: 25,
    discoverRadius: 14,
    footprint: [8, 8],
    approach: { az: 0, dist: 6, eye: 1.7 },
    tags: [],
    ...def,
  };
}

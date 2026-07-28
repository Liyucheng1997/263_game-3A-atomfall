import * as THREE from 'three';

/**
 * Where a vignette belongs in the world.
 *
 * Anchors are authored relative to named landmarks rather than absolute
 * coordinates, so if WORLD moves COLD SPRING two hundred metres east, the
 * bathroom, the schoolroom and the pharmacy all move with it.
 *
 * WORLD owns the landmark table. The copy below is a *fallback only*, used when
 * `world.landmarks` has not landed yet, and it must never be imported from
 * WORLD's own files — cross-module imports are forbidden by the contract.
 */

export const FALLBACK_LANDMARKS = [
  { id: 'crater', label: 'GROUND ZERO', position: new THREE.Vector3(415, 0, -255), radius: 210 },
  { id: 'coldspring', label: 'COLD SPRING', position: new THREE.Vector3(-150, 0, -215), radius: 145 },
  { id: 'vault', label: 'VAULT-COR 12', position: new THREE.Vector3(-455, 0, 268), radius: 70 },
  { id: 'overpass', label: 'COLLAPSED OVERPASS', position: new THREE.Vector3(95, 0, 55), radius: 75 },
  { id: 'watertower', label: 'SADDLEBACK TANK', position: new THREE.Vector3(268, 0, 335), radius: 30 },
  { id: 'relay', label: 'RELAY STATION AX-9', position: new THREE.Vector3(-545, 0, -505), radius: 45 },
  { id: 'drivein', label: 'STARLITE DRIVE-IN', position: new THREE.Vector3(462, 0, 292), radius: 60 },
  { id: 'redcomet', label: 'RED COMET FUEL', position: new THREE.Vector3(22, 0, -108), radius: 34 },
];

/** Best-effort landmark lookup, tolerating every shape WORLD might publish. */
export function findLandmark(world, id) {
  const list = Array.isArray(world?.landmarks)
    ? world.landmarks
    : (typeof world?.landmarks === 'function' ? world.landmarks() : null);
  if (Array.isArray(list) && list.length) {
    const hit = list.find((l) => l && (l.id === id || l.label === id));
    if (hit && hit.position) return hit;
    // WORLD may key its landmarks by name rather than id
    const alt = list.find((l) => l && typeof l.id === 'string' && l.id.includes(id));
    if (alt && alt.position) return alt;
  }
  return FALLBACK_LANDMARKS.find((l) => l.id === id) ?? null;
}

/** True when WORLD has published a real landmark set (not the fallback). */
export function hasRealWorld(world) {
  if (!world || world.isFallback) return false;
  const list = Array.isArray(world.landmarks) ? world.landmarks : null;
  return !!(list && list.length);
}

const _v = new THREE.Vector3();

/** Ground height, preferring WORLD's heightfield, then collision, then zero. */
export function groundAt(ctx, world, x, z) {
  const h = world?.heightAt?.(x, z);
  if (typeof h === 'number' && Number.isFinite(h)) return h;
  const c = ctx?.collision?.heightAt?.(x, z);
  return Number.isFinite(c) ? c : 0;
}

/**
 * Sample the terrain under a footprint and return the height to plant the slab
 * at, plus how uneven the ground is. Vignettes sit on the *high* corner so the
 * slab never sinks into a rise.
 */
export function footprintGround(ctx, world, x, z, w, d, rotY = 0) {
  const cos = Math.cos(rotY), sin = Math.sin(rotY);
  let hi = -Infinity, lo = Infinity, sum = 0, n = 0;
  for (const ox of [-w / 2, 0, w / 2]) {
    for (const oz of [-d / 2, 0, d / 2]) {
      const wx = x + ox * cos + oz * sin;
      const wz = z - ox * sin + oz * cos;
      const h = groundAt(ctx, world, wx, wz);
      hi = Math.max(hi, h); lo = Math.min(lo, h); sum += h; n++;
    }
  }
  return { high: hi, low: lo, mean: sum / n, spread: hi - lo };
}

/**
 * Resolve one authored anchor to a world transform.
 * Anchor forms:
 *   { at: [x, z], rotY }                       absolute
 *   { near: 'coldspring', offset: [dx, dz] }   landmark-relative
 *   { ring: 'crater', radius, angle }          on a circle around a landmark
 */
export function resolveAnchor(anchor, world) {
  if (!anchor) return null;
  let x = 0, z = 0;
  if (anchor.at) {
    x = anchor.at[0]; z = anchor.at[1];
  } else if (anchor.ring) {
    const lm = findLandmark(world, anchor.ring);
    if (!lm) return null;
    const a = (anchor.angle ?? 0) * Math.PI / 180;
    const r = anchor.radius ?? (lm.radius ?? 60) * 1.1;
    x = lm.position.x + Math.sin(a) * r;
    z = lm.position.z + Math.cos(a) * r;
  } else if (anchor.near) {
    const lm = findLandmark(world, anchor.near);
    if (!lm) return null;
    x = lm.position.x + (anchor.offset?.[0] ?? 0);
    z = lm.position.z + (anchor.offset?.[1] ?? 0);
  } else {
    return null;
  }
  return { x, z, rotY: (anchor.rotY ?? 0) * Math.PI / 180 };
}

/**
 * Fallback layout: no WORLD landmarks, so lay every vignette out on a spiral
 * around the spawn point where a reviewer can walk the whole set in a minute.
 */
export function demoLayout(defs, world, spacing = 26) {
  const origin = world?.spawnPoint ?? _v.set(0, 0, 0);
  const out = new Map();
  const perRing = 8;
  for (let i = 0; i < defs.length; i++) {
    const ring = Math.floor(i / perRing) + 1;
    const idx = i % perRing;
    const a = (idx / perRing) * Math.PI * 2 + ring * 0.4;
    const r = spacing * ring;
    out.set(defs[i].id, {
      x: origin.x + Math.sin(a) * r,
      z: origin.z + Math.cos(a) * r,
      // face the scene back toward the spawn point so the read works on approach
      rotY: a + Math.PI,
    });
  }
  return out;
}

/**
 * The ideal viewing position for a vignette: `approach` is authored in the
 * scene's own local space as a bearing (degrees from local +Z) and a distance.
 * The debug teleport and the discovery cone both use this.
 */
export function viewpointOf(placement, approach = {}) {
  const az = (approach.az ?? 0) * Math.PI / 180 + placement.rotY;
  const dist = approach.dist ?? 6;
  const x = placement.x + Math.sin(az) * dist;
  const z = placement.z + Math.cos(az) * dist;
  // yaw such that PlayerController's forward (sin(yaw), 0, cos(yaw)) points at
  // the scene centre
  const yaw = Math.atan2(placement.x - x, placement.z - z);
  return { x, z, yaw, eye: approach.eye ?? 1.7, pitch: approach.pitch ?? 0 };
}

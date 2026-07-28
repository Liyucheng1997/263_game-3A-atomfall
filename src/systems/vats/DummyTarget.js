import * as THREE from 'three';

/**
 * A stand-in hostile, used **only** when the ENTITIES bus is offline.
 *
 * V.A.T.S. is the one system that cannot be demonstrated without something to
 * shoot at, and the review harness captures shot 10 whether or not ENTITIES has
 * landed. So the module carries one salvaged-raider silhouette of its own: a
 * scavenger in a road-worn jacket with a riveted steel pauldron, standing with
 * their weight on one leg. It publishes the exact `Entity` shape from
 * CONTRACTS §3, so every code path in V.A.T.S. is the same one the real
 * entities take.
 *
 * The overlay labels it SIMULATION TARGET so nobody mistakes it for ENTITIES'
 * work.
 */

const OLIVE = 0x4c4a37;
const OLIVE_DK = 0x33321f;
const BONE = 0xa79a80;
const LEATHER = 0x342b22;
const RUST = 0x6d3d24;
const STEEL = 0x6a6558;

let _uid = 0;

function mat(color, rough = 0.9, metal = 0) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: rough,
    metalness: metal,
    flatShading: false,
  });
}

/** Slightly tapered capsule — reads as a limb, not a pipe. */
function limbMesh(rTop, rBot, len, material) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, 10, 1, false);
  const m = new THREE.Mesh(g, material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export class DummyTarget {
  constructor(ctx, position, opts = {}) {
    this.id = `vats_sim_${++_uid}`;
    this.defId = 'sim_scavenger';
    this.faction = 'raiders';
    this.isHostile = true;
    this.isAlive = true;
    this.maxHealth = opts.health ?? 95;
    this.health = this.maxHealth;
    this.simulated = true;
    this.displayName = 'SCAVENGER · SIM';

    this._ctx = ctx;
    this._t = Math.random() * 10;
    this._dead = 0;
    this._materials = [];
    this._geometries = [];

    const root = new THREE.Group();
    root.name = 'vats:simTarget';
    root.position.copy(position);
    this.root = root;

    const mJacket = mat(OLIVE, 0.94);
    const mJacketDk = mat(OLIVE_DK, 0.95);
    const mSkin = mat(BONE, 0.82);
    const mLeather = mat(LEATHER, 0.72);
    const mRust = mat(RUST, 0.88);
    const mSteel = mat(STEEL, 0.52, 0.75);
    this._materials.push(mJacket, mJacketDk, mSkin, mLeather, mRust, mSteel);

    // ---- torso: two stacked tapers so the ribcage reads above the hips ----
    const torso = new THREE.Group();
    torso.position.y = 1.05;
    const chest = limbMesh(0.185, 0.215, 0.42, mJacket);
    chest.position.y = 0.21;
    const belly = limbMesh(0.215, 0.175, 0.30, mJacketDk);
    belly.position.y = -0.15;
    torso.add(chest, belly);

    // Chest webbing + a scavenged plate riveted to the left shoulder.
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.055, 0.02), mLeather);
    strap.position.set(0, 0.24, 0.19);
    strap.rotation.z = 0.42;
    torso.add(strap);

    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mSteel);
    pauldron.position.set(-0.21, 0.38, 0);
    pauldron.rotation.z = 0.34;
    pauldron.castShadow = true;
    torso.add(pauldron);
    for (let i = 0; i < 5; i++) {
      const a = (i / 4 - 0.5) * 1.5;
      const rivet = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), mRust);
      rivet.position.set(-0.21 + Math.sin(a) * 0.13, 0.40, Math.cos(a) * 0.13);
      torso.add(rivet);
    }

    // ---- head: skull + gas-mask style respirator, so the silhouette reads --
    const head = new THREE.Group();
    head.position.y = 1.52;
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.118, 14, 12), mSkin);
    skull.scale.set(0.94, 1.12, 1.0);
    skull.castShadow = true;
    const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.05, 0.09, 10), mLeather);
    jaw.position.set(0, -0.055, 0.075);
    jaw.rotation.x = 0.3;
    const goggle = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.014, 6, 14), mSteel);
    goggle.position.set(-0.045, 0.03, 0.10);
    const goggle2 = goggle.clone();
    goggle2.position.x = 0.045;
    head.add(skull, jaw, goggle, goggle2);

    const neck = limbMesh(0.055, 0.07, 0.11, mSkin);
    neck.position.y = 1.40;

    // ---- arms: the left hangs, the right is up on a weapon ----------------
    const leftArm = new THREE.Group();
    leftArm.position.set(-0.225, 1.36, 0);
    const lUpper = limbMesh(0.058, 0.05, 0.30, mJacket);
    lUpper.position.y = -0.15;
    const lFore = limbMesh(0.05, 0.042, 0.28, mJacket);
    lFore.position.y = -0.44;
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), mSkin);
    lHand.position.y = -0.60;
    leftArm.add(lUpper, lFore, lHand);
    leftArm.rotation.z = 0.14;

    const rightArm = new THREE.Group();
    rightArm.position.set(0.225, 1.36, 0);
    const rUpper = limbMesh(0.058, 0.05, 0.30, mJacket);
    rUpper.position.y = -0.15;
    const rFore = limbMesh(0.05, 0.042, 0.28, mJacket);
    rFore.position.set(0.02, -0.40, 0.10);
    rFore.rotation.x = -0.55;
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), mSkin);
    rHand.position.set(0.02, -0.52, 0.19);
    rightArm.add(rUpper, rFore, rHand);
    rightArm.rotation.z = -0.10;

    // ---- legs: weight on the left, right knee soft ------------------------
    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.095, 0.90, 0);
    const lThigh = limbMesh(0.085, 0.07, 0.44, mJacketDk);
    lThigh.position.y = -0.22;
    const lShin = limbMesh(0.07, 0.055, 0.42, mJacketDk);
    lShin.position.y = -0.65;
    const lBoot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.22), mLeather);
    lBoot.position.set(0, -0.885, 0.035);
    leftLeg.add(lThigh, lShin, lBoot);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.095, 0.90, 0);
    const rThigh = limbMesh(0.085, 0.07, 0.44, mJacketDk);
    rThigh.position.y = -0.22;
    const rShin = limbMesh(0.07, 0.055, 0.42, mJacketDk);
    rShin.position.set(0, -0.64, 0.06);
    rShin.rotation.x = 0.14;
    const rBoot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.22), mLeather);
    rBoot.position.set(0, -0.875, 0.115);
    rightLeg.add(rThigh, rShin, rBoot);
    rightLeg.rotation.x = -0.10;
    rightLeg.rotation.z = 0.05;

    // Contrapposto: hips tilt, shoulders counter-rotate.
    torso.rotation.z = -0.035;
    head.rotation.z = 0.03;
    head.rotation.y = 0.12;

    root.add(torso, neck, head, leftArm, rightArm, leftLeg, rightLeg);
    root.traverse((o) => {
      if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; this._geometries.push(o.geometry); }
    });

    this._parts = { torso, head, leftArm, rightArm, leftLeg, rightLeg };

    /** CONTRACTS §3 hitbox shape. */
    this.hitboxes = [
      { limb: 'head', mesh: skull, multiplier: 2.6 },
      { limb: 'torso', mesh: chest, multiplier: 1.0 },
      { limb: 'leftArm', mesh: lUpper, multiplier: 0.65 },
      { limb: 'rightArm', mesh: rUpper, multiplier: 0.65 },
      { limb: 'leftLeg', mesh: lThigh, multiplier: 0.7 },
      { limb: 'rightLeg', mesh: rThigh, multiplier: 0.7 },
    ];
    this.limbs = { head: 1, torso: 1, leftArm: 1, rightArm: 1, leftLeg: 1, rightLeg: 1 };
    this.destroyedLimbs = new Set();

    this._headObj = head;
    ctx.scene.add(root);
  }

  headPosition(out = new THREE.Vector3()) {
    return this._headObj.getWorldPosition(out);
  }

  damage(amount, limb = 'torso') {
    this.health = Math.max(0, this.health - amount);
    if (this.limbs[limb] !== undefined) {
      this.limbs[limb] = Math.max(0, this.limbs[limb] - amount / 55);
      if (this.limbs[limb] <= 0 && amount > 34 && limb !== 'torso') {
        this.destroyedLimbs.add(limb);
        const part = this._parts[limb];
        if (part) part.visible = false;
        return { dismembered: true };
      }
    }
    if (this.health <= 0) this.kill();
    return { dismembered: false };
  }

  kill() {
    if (!this.isAlive) return;
    this.isAlive = false;
    this._dead = 0.0001;
    this._fallAxis = (Math.random() < 0.5 ? -1 : 1);
  }

  /** A cheap ragdoll: the body buckles at the knees and rotates as it falls. */
  update(dt) {
    this._t += dt;
    if (this.isAlive) {
      const b = Math.sin(this._t * 1.15) * 0.012;
      this._parts.torso.position.y = 1.05 + b;
      this._parts.head.position.y = 1.52 + b * 1.1;
      this._parts.head.rotation.y = 0.12 + Math.sin(this._t * 0.43) * 0.16;
      this._parts.leftArm.rotation.x = Math.sin(this._t * 0.9) * 0.05;
      this._parts.rightArm.rotation.x = -0.08 + Math.sin(this._t * 0.9 + 1.2) * 0.04;
      return;
    }
    this._dead += dt;
    const t = Math.min(1, this._dead / 1.15);
    const e = t * t * (3 - 2 * t);
    this.root.rotation.z = this._fallAxis * e * Math.PI * 0.48;
    this.root.rotation.x = e * 0.22;
    this.root.position.y -= dt * 0.42 * (1 - e);
    this._parts.leftLeg.rotation.x = -e * 0.9;
    this._parts.rightLeg.rotation.x = -0.10 - e * 0.6;
    this._parts.leftArm.rotation.x = e * 1.4;
    this._parts.rightArm.rotation.x = -0.08 + e * 1.1;
  }

  dispose() {
    this.root.parent?.remove(this.root);
    for (const g of this._geometries) g.dispose?.();
    for (const m of this._materials) m.dispose?.();
    this._geometries.length = 0;
    this._materials.length = 0;
  }
}

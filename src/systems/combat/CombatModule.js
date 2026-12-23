import * as THREE from 'three';
import { clamp, lerp, mulberry32 } from '../../core/Noise.js';
import { MaterialLibrary } from './MaterialLibrary.js';
import { CombatEffects, surfaceFx } from './Effects.js';
import { Viewmodel } from './Viewmodel.js';
import { prebakeHands } from './weapons/HandSculpt.js';
import { Ballistics } from './Ballistics.js';
import { ArmorSystem, applyResistance, resistanceCurve } from './ArmorSystem.js';
import { WeaponInstance } from './WeaponInstance.js';
import { WEAPON_DEFS, WEAPON_ORDER, DEFAULT_QUICKSLOTS } from './data/WeaponDefs.js';
import { AMMO_DEFS, STARTING_AMMO } from './data/AmmoDefs.js';
import { ARMOR_DEFS, ARMOR_SETS } from './data/ArmorDefs.js';
import { MOD_DEFS, MOD_SLOTS } from './data/ModDefs.js';

/**
 * COMBAT — weapons, ballistics, armour.
 *
 * Owns the viewmodel (the object on screen 100% of the time), the hit
 * resolution everything else quotes, and the armour maths VATS and ENTITIES
 * share. Everything it does to the outside world goes through `ctx.bus`.
 *
 * Service: see `_publish()` at the bottom — that shape is the contract.
 */

const DIGIT_CODES = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'];

export class CombatModule {
  constructor() {
    this.name = 'combat';
    this.label = 'ARMING ORDNANCE';
    this.order = 34;

    this._hands = prebakeHands();
    this.rng = mulberry32(0xB01715);
    this.state = 'idle';
    this.fireEnabled = true;
    this.inputBlocked = false;

    this.quickslots = ['pistol10mm', 'baseballBat', null, null, null, null, null, null, null];
    /** @type {Map<string, WeaponInstance>} */
    this.owned = new Map();
    this.weapon = null;
    this.holstered = false;

    this._cooldown = 0;
    this._burstLeft = 0;
    this._burstTimer = 0;
    this._charge = 0;
    this._charging = false;
    this._spin = 0;
    this._triggerHeld = false;
    this._wasTriggerDown = false;
    this._digitState = 0;
    this._sinceShot = 99;
    this._pendingCycle = false;
    this._cookTime = 0;
    this._vatsActive = false;

    // scratch
    this._origin = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._jit = new THREE.Vector3();
    this._tmp = new THREE.Vector3();
    this._tmp2 = new THREE.Vector3();
    this._muzzlePos = new THREE.Vector3();
    this._muzzleDir = new THREE.Vector3();
  }

  // ==================================================================== init

  async init(ctx) {
    this.ctx = ctx;

    this.mats = new MaterialLibrary(ctx);
    this.mats.buildEnvironment(ctx.renderer);
    await new Promise((r) => setTimeout(r, 0));

    await this._hands;
    this.effects = new CombatEffects(ctx, this.mats);
    this.ballistics = new Ballistics(ctx);
    this.armor = new ArmorSystem(ctx);
    this.viewmodel = new Viewmodel(ctx, this.mats, this.effects);
    await new Promise((r) => setTimeout(r, 0));

    this._seedInventory();

    // Prebuild the sidearm so the first frame after boot already has a gun in
    // it; the rest build lazily on first equip (~15 ms each).
    for (const id of ['pistol10mm']) this.viewmodel.getRig(WEAPON_DEFS[id]);
    await new Promise((r) => setTimeout(r, 0));

    this._wireEvents(ctx);
    this._publish(ctx);
    this._installDebug();

    this.equip('pistol10mm', { instant: true });

    if (/combat=/.test(location.hash)) {
      try { window.__combatDebug__.applyHash(); }
      catch (err) { console.warn('[combat] debug hash failed', err); }
    }
  }

  _seedInventory() {
    const st = this.ctx.state;
    if (!st.hasFlag('combat:seeded')) {
      for (const [id, n] of Object.entries(STARTING_AMMO)) {
        if (st.countItem(id) === 0) st.addItem(id, n);
      }
      st.setFlag('combat:seeded');
    }
    // One pistol, one bat. The rest of the arsenal is out there on somebody.
    for (const id of ['pistol10mm', 'baseballBat']) {
      if (id && !this.owned.has(id)) {
        this.owned.set(id, new WeaponInstance(id, { condition: 0.68 + this.rng() * 0.3 }));
      }
    }
  }

  _wireEvents(ctx) {
    const block = (v) => { this.inputBlocked = v; };
    // Both hands are busy with the Armlink: the gun drops out of shot.
    ctx.bus.on('pipboy:opened', () => { block(true); this.viewmodel.stowed = true; });
    ctx.bus.on('pipboy:closed', () => { block(false); this.viewmodel.stowed = false; });
    ctx.bus.on('pipboy:equipWeapon', ({ defId }) => { if (WEAPON_DEFS[defId]) this.equip(defId); });
    ctx.bus.on('dialogue:opened', () => block(true));
    ctx.bus.on('dialogue:closed', () => block(false));
    ctx.bus.on('vats:enter', () => { this._vatsActive = true; this.setFireEnabled(false); });
    ctx.bus.on('vats:exit', () => { this._vatsActive = false; this.setFireEnabled(true); });
    ctx.bus.on('player:died', () => { this.setFireEnabled(false); this.holster(true); });
    ctx.bus.on('game:reloaded', () => { this.setFireEnabled(true); this.holster(false); });
    ctx.bus.on('engine:quality', ({ level }) => this.effects.setQuality(level));
  }

  // ================================================================== equip

  /** @param {string|null} weaponId */
  equip(weaponId, { instant = false } = {}) {
    if (weaponId && !WEAPON_DEFS[weaponId]) return false;
    if (this.state === 'equipping' && this.weapon?.id === weaponId) return false;

    if (weaponId && !this.owned.has(weaponId)) {
      this.owned.set(weaponId, new WeaponInstance(weaponId));
    }
    const inst = weaponId ? this.owned.get(weaponId) : null;

    this._cancelActions();
    this.weapon = inst;
    this.holstered = !inst;
    this.viewmodel.show(inst);
    this._updateCarryWeight();

    this.ctx.state.equip('weapon', weaponId ?? null);
    this.ctx.bus.emit('combat:weaponChanged', {
      weapon: this.describe(inst),
      weaponId: weaponId ?? null,
    });

    if (!inst) { this.state = 'holstered'; return true; }
    if (instant) {
      this.state = 'idle';
    } else {
      this.state = 'equipping';
      this._playClip('equip', inst.def.equipTime ?? 0.5);
      this._audio(inst.def.audio?.equip);
    }
    return true;
  }

  holster(v = true) {
    // Changing your mind mid-holster has to work. Closing a conversation inside
    // the holster animation used to return early here and let the clip finish,
    // which put the gun away for good.
    if (!v && this.state === 'holstering') {
      this.viewmodel.stopClip();
      this.state = 'idle';
      this.holstered = false;
      return;
    }
    if (v === this.holstered || (v && this.state === 'holstering')) return;
    if (v) {
      const prev = this.weapon;
      if (!prev) { this.holstered = true; return; }
      this._lastWeaponId = prev.id;
      this.state = 'holstering';
      this._playClip('holster', prev.def.holsterTime ?? 0.4, (e) => {
        if (e.phase === 'end') {
          this.weapon = null;
          this.holstered = true;
          this.state = 'holstered';
          this.viewmodel.show(null);
          this.ctx.bus.emit('combat:weaponChanged', { weapon: null, weaponId: null });
        }
      });
    } else {
      this.equip(this._lastWeaponId ?? this.quickslots[0]);
    }
  }

  cycleWeapon(dir) {
    const list = this.quickslots.filter(Boolean);
    if (!list.length) return;
    const idx = this.weapon ? list.indexOf(this.weapon.id) : -1;
    const next = list[((idx + dir) % list.length + list.length) % list.length];
    if (next && next !== this.weapon?.id) this.equip(next);
  }

  _updateCarryWeight() {
    let w = 0;
    for (const inst of this.owned.values()) w += inst.stats.weight ?? 0;
    for (const [id, def] of Object.entries(AMMO_DEFS)) w += this.ctx.state.countItem(id) * def.weight;
    for (const piece of Object.values(this.armor.pieces())) w += piece?.weight ?? 0;
    this.ctx.state.player.carryWeight = Math.round(w * 10) / 10;
  }

  // ================================================================ update

  update(ctx) {
    const dt = ctx.time.rawDt;
    if (dt <= 0) return;

    this._cooldown = Math.max(0, this._cooldown - dt);
    this._sinceShot += dt;
    this.weapon?.coolDown(dt);
    this.armor.tickPower(ctx.time.dt);

    this._readInput(ctx, dt);
    this._tickFireModes(ctx, dt);
    this.viewmodel.update(ctx);
  }

  lateUpdate(ctx) {
    this.viewmodel.lateUpdate(ctx);
    this.effects.update(Math.min(ctx.time.rawDt, 0.05));
  }

  // ---------------------------------------------------------------- input

  _readInput(ctx, dt) {
    const input = ctx.input;
    const active = input.locked && !this.inputBlocked && !this._vatsActive;

    // Quick slots — read the raw key set so no core rebinding table is needed.
    let digits = 0;
    for (let i = 0; i < DIGIT_CODES.length; i++) if (input.keys.has(DIGIT_CODES[i])) digits |= 1 << i;
    const pressedDigits = digits & ~this._digitState;
    this._digitState = digits;
    if (active && pressedDigits) {
      for (let i = 0; i < DIGIT_CODES.length; i++) {
        if (pressedDigits & (1 << i)) { this.selectSlot(i); break; }
      }
    }

    /*
     * Aim resolution happens *before* the unlocked-pointer bail-out, and is the
     * only place `setAiming` is called.
     *
     * It used to live below, on the pointer-locked path only. That made ADS a
     * silent no-op for the review harness, which drives `_forceAds` with no
     * pointer lock: the viewmodel moved to the sight pose but the camera FOV
     * never followed, so a capture of "aiming down sights" was indistinguishable
     * from hip fire. Real gameplay was fine, which is exactly why it survived
     * five rounds — the bug only existed in the state nobody plays in and
     * everybody screenshots.
     */
    const wantAds = ((active && input.mouse.right) || this._forceAds)
      && !this.holstered && this._canAim();
    this.viewmodel.setAds(wantAds);
    ctx.get('player')?.setAiming?.(wantAds && this.viewmodel.adsT > 0.35);

    if (!active) {
      this._triggerHeld = false;
      this._releaseCharge(true);
      return;
    }

    if (input.mouse.wheel) this.cycleWeapon(input.mouse.wheel > 0 ? 1 : -1);
    if (input.pressed('holster')) this.holster(!this.holstered);
    if (input.pressed('reload')) this.reload();
    if (input.pressed('melee')) this.bash();
    if (input.keys.has('KeyB') && !this._bPrev) this.cycleFireMode();
    this._bPrev = input.keys.has('KeyB');

    // Trigger
    this._triggerHeld = input.mouse.left;
    const justPressed = input.mousePressed('left');
    const def = this.weapon?.def;

    if (def?.fireMode === 'charge') {
      if (this._triggerHeld && this._canFire()) this._charging = true;
      if (!this._triggerHeld && this._charging) this._releaseCharge(false);
    } else if (def?.fireMode === 'thrown') {
      if (this._triggerHeld && this._canFire()) this._cookTime += dt;
      if (!this._triggerHeld && this._cookTime > 0) this.throwGrenade();
    } else if (def?.fireMode === 'auto') {
      if (this._triggerHeld) this.fire();
    } else if (def?.fireMode === 'burst') {
      if (justPressed) this.fire();
    } else if (justPressed) {
      // A click a hair early is a shot, not a mistake: hold it until the
      // action closes instead of swallowing it.
      if (!this.fire()) this._buffered = 0.16;
    }
    if (this._buffered > 0) {
      this._buffered -= dt;
      if (this._canFire() && this.fire()) this._buffered = 0;
    }

    // Idle inspect: if the player stands still with a gun out, they fidget.
    if (this.state === 'idle' && !this._triggerHeld && this.viewmodel.idleTime > 13
        && (ctx.get('player')?.speed ?? 0) < 0.2) {
      this.inspect();
    }
  }

  _tickFireModes(ctx, dt) {
    const w = this.weapon;
    if (!w) return;

    // burst
    if (this._burstLeft > 0) {
      this._burstTimer -= dt;
      if (this._burstTimer <= 0) {
        this._burstLeft--;
        this._shoot();
        this._burstTimer = w.def.burstDelay ?? 0.07;
      }
    }

    // charge-up
    if (this._charging) {
      this._charge = Math.min(this._charge + dt, (w.def.overchargeAt ?? 1.6));
      this.viewmodel.setCharge(this._charge / (w.def.chargeTime || 1));
      if (this._charge >= (w.def.overchargeAt ?? 1.6)) this._overcharge();
    } else {
      this._charge = Math.max(0, this._charge - dt * 2.5);
      this.viewmodel.setCharge(this._charge / (w.def.chargeTime || 1));
    }

    // minigun spin-up / spin-down
    if (w.def.spinUp) {
      const want = this._triggerHeld && this._canFire() ? 1 : 0;
      const rate = want ? dt / w.def.spinUp : -dt / (w.def.spinDown ?? 1);
      const before = this._spin;
      this._spin = clamp(this._spin + rate, 0, 1);
      if (before < 0.02 && this._spin >= 0.02) this._audio(w.def.audio?.spinUp);
      if (before > 0.02 && this._spin < 0.02) this._audio(w.def.audio?.spinDown);
      const barrels = this.viewmodel.current?.rig.nodes.barrels;
      if (barrels) barrels.rotation.z -= this._spin * 26 * dt;
    }

    // deferred bolt cycle after a bolt-action shot
    if (this._pendingCycle && this.state === 'idle' && this._sinceShot > 0.12) {
      this._pendingCycle = false;
      this.state = 'cycling';
      this._playClip('cycle', w.def.cycleTime ?? 1.0, (e) => {
        if (e.phase === 'eject') this._ejectCase();
        if (e.phase === 'boltOpen') this._audio(w.def.audio?.cycle);
        if (e.phase === 'end') this.state = 'idle';
      });
    }

    // barrel smoke lingering after sustained fire
    if (w.def.muzzle?.smokePerShot && this._sinceShot < 2.2 && this._heatSmoke > 0.15) {
      this._smokeAccum = (this._smokeAccum ?? 0) + dt * this._heatSmoke * 2.2;
      if (this._smokeAccum > 0.22) {
        this._smokeAccum = 0;
        this._spawnMuzzleSmoke(this._heatSmoke * 0.7);
      }
    }
    this._heatSmoke = Math.max(0, (this._heatSmoke ?? 0) - dt * 0.5);
  }

  // ================================================================= firing

  _canFire() {
    return this.fireEnabled && this.weapon && !this.holstered
      && (this.state === 'idle') && this._cooldown <= 0;
  }

  _canAim() {
    return this.weapon && (this.state === 'idle' || this.state === 'cycling');
  }

  /**
   * Public fire entry. `opts.direction` overrides the aim ray (VATS),
   * `opts.guaranteed` collapses the spread cone to zero.
   */
  fire(opts = {}) {
    const w = this.weapon;
    if (!w) return false;
    if (!this.fireEnabled && !opts.force) return false;
    if (this.holstered || (this.state !== 'idle' && !opts.force)) return false;
    if (this._cooldown > 0 && !opts.force) return false;

    if (w.isMelee) return this.swing();
    if (w.isThrown) return this.throwGrenade();

    if (w.isEmpty) {
      this._audio(w.def.audio?.dry);
      this.ctx.bus.emit('combat:dryFire', { weapon: this.describe(w) });
      this._cooldown = 0.32;
      if (this.reserveAmmo() > 0) this.reload();
      return false;
    }

    // Charge weapons only fire on release; a tap gives the minimum charge.
    if (w.def.fireMode === 'charge' && !opts.force && !opts.fromCharge) {
      this._charging = true;
      return false;
    }

    // Minigun has to be spun up before it will feed.
    if (w.def.spinUp && this._spin < 0.92 && !opts.force) return false;

    if (w.def.fireMode === 'burst' && !opts.force && this._burstLeft <= 0) {
      this._burstLeft = Math.min(w.def.burst ?? 3, w.ammoInMag);
      this._burstTimer = 0;
      this._cooldown = (w.def.burst ?? 3) * (w.def.burstDelay ?? 0.07) + 0.18;
      return true;
    }

    return this._shoot(opts);
  }

  _shoot(opts = {}) {
    const w = this.weapon;
    if (!w || w.isEmpty) return false;

    // --- jam check ---------------------------------------------------------
    if (!opts.guaranteed && w.rollJam(() => this.rng())) {
      this.state = 'jammed';
      this._burstLeft = 0;
      this._audio('gun_jam');
      this.ctx.bus.emit('ui:notify', { text: `${w.def.name.toUpperCase()} — JAM`, kind: 'bad' });
      this.ctx.bus.emit('combat:jam', { weapon: this.describe(w) });
      this._playClip('jam', 1.5, (e) => {
        if (e.phase === 'end') { w.clearJam(); this.state = 'idle'; }
      });
      return false;
    }

    const st = this.ctx.state;
    const def = w.def;
    const s = w.stats;
    const chargeMul = opts.chargeMul ?? 1;

    w.consume(1);
    w.degrade(1);
    w.addHeat(s.heatPerShot || 0.02);
    st.stats.shotsFired++;
    this._cooldown = 1 / Math.max(0.05, s.fireRate);
    this._sinceShot = 0;
    this._heatSmoke = Math.min(1.4, (this._heatSmoke ?? 0) + (def.muzzle?.smokePerShot ?? 0.2));
    this.viewmodel.resetIdle();

    // --- ray ---------------------------------------------------------------
    this._origin.copy(this.ctx.camera.position);
    if (opts.direction) this._dir.copy(opts.direction).normalize();
    else this.ctx.camera.getWorldDirection(this._dir);

    const spread = opts.guaranteed ? 0 : this.ballistics.currentSpread(w, {
      aiming: this.viewmodel.adsT > 0.6,
      climb: this.viewmodel.climb,
      chargeMul: chargeMul > 1 ? (def.chargeSpreadMul ?? 1) : 1,
    });

    const skill = st.player.skills[def.skill === 'energyWeapons' ? 'energyWeapons' : 'smallGuns'] ?? 25;
    const baseDamage = w.effectiveDamage(skill, chargeMul);
    const pellets = def.pellets ?? 1;
    const pelletSpread = opts.guaranteed ? 0 : (s.pelletSpread || spread);

    for (let i = 0; i < pellets; i++) {
      const coneFor = pellets > 1 ? pelletSpread : spread;
      // First pellet rides the true aim so a slug-like centre hit is possible.
      this.ballistics.jitter(this._dir, i === 0 && pellets > 1 ? spread : coneFor, this._jit, () => this.rng());
      if (def.projectile) this._fireProjectile(w, this._origin, this._jit, baseDamage, chargeMul);
      else this._fireHitscan(w, this._origin, this._jit, baseDamage, s.range);
    }

    this._muzzleFx(w, def, chargeMul);
    this._applyRecoil(w, chargeMul);

    this.ctx.bus.emit('combat:fire', {
      weapon: this.describe(w),
      origin: this._origin,
      direction: this._dir,
      ammo: w.ammoInMag,
      loudness: s.loudness ?? 1,
      charged: chargeMul > 1,
    });
    this._audio(def.audio?.fire);

    if (def.fireMode === 'bolt' && w.ammoInMag > 0) this._pendingCycle = true;
    else if (def.fireMode !== 'bolt') this._ejectCase();

    if (w.isEmpty && this.reserveAmmo() > 0) {
      setTimeout(() => { if (this.state === 'idle') this.reload(); }, 220);
    }
    return true;
  }

  _fireHitscan(w, origin, dir, damage, range) {
    const hit = this.ballistics.computeHit(origin, dir, 0, range * 1.6);
    const ammo = w.ammoDef;

    if (ammo && (ammo.tracerChance ?? 0) > 0 && this.rng() < ammo.tracerChance) {
      this.effects.tracer(origin, dir, hit ? hit.distance : range, 0xffb060, 480);
    }
    if (!hit) return;

    // Damage falls off past the weapon's rated range rather than cliff-edging.
    const falloff = hit.distance <= range ? 1 : clamp(1 - (hit.distance - range) / (range * 1.2), 0.28, 1);
    this._resolveHit(w, hit, damage * falloff, dir);
  }

  _fireProjectile(w, origin, dir, damage, chargeMul) {
    const ammo = w.ammoDef;
    const spec = ammo?.projectile;
    if (!spec) return this._fireHitscan(w, origin, dir, damage, w.stats.range);
    // Bolts leave the muzzle, not the eye, so they read as coming from the gun.
    if (this.viewmodel.muzzleWorld(this._muzzlePos, this._muzzleDir)) {
      this._tmp.copy(this._muzzlePos);
    } else {
      this._tmp.copy(origin);
    }
    const scaled = { ...spec, radius: spec.radius * (0.85 + chargeMul * 0.25), light: spec.light * chargeMul };
    this.effects.fireProjectile(this._tmp, dir, scaled, (rayHit) => {
      this._tmp2.copy(rayHit.point);
      const res = this.ballistics.computeHit(
        this._tmp2.addScaledVector(dir, -0.25), dir, 0, 0.6
      );
      if (res) this._resolveHit(w, res, damage, dir, true);
      else {
        this._tmp2.copy(rayHit.face?.normal ?? UP_V);
        this.effects.impact(rayHit.point, this._tmp2, w.isEnergy ? (w.id === 'plasmaRifle' ? 'plasma' : 'energy') : 'concrete', 1);
      }
      if (w.def.splash) this._explode(rayHit.point, w.def.splash.radius, damage * w.def.splash.damage, { color: 0x7bff6a, source: w.id });
    }, w.stats.range * 1.8);
  }

  /** The one place damage numbers are produced. VATS routes through here too. */
  _resolveHit(w, hit, damage, dir, isEnergyImpact = false) {
    const st = this.ctx.state;
    const d = st.derived();
    const def = w.def;

    const surface = hit.surface;
    const caliber = w.ammoDef?.caliber ?? 0.6;
    this.effects.impact(hit.point, hit.normal, surface, caliber);
    this.ctx.bus.emit('combat:impact', {
      point: hit.point.clone(),
      normal: hit.normal.clone(),
      surface,
      caliber,
      ricochet: !!surfaceFx(surface).ricochet,
      energy: w.isEnergy,
      weapon: def.id,
    });

    if (!hit.entity) return;

    // --- limb multiplier, crit roll, resistance ---------------------------
    const limb = hit.limb ?? 'torso';
    const limbMul = hit.multiplier ?? (limb === 'head' ? 2.6 : 1);
    let dmg = damage * limbMul;

    const critChance = clamp(d.critChance * (def.critMult / 1.5) * (limb === 'head' ? 2 : 1), 0.01, 0.75);
    const crit = this.rng() < critChance;
    if (crit) dmg *= def.critMult * lerp(1, d.critMultiplier / 1.5, 0.6);

    const dr = this.damageResistanceOf(hit.entity);
    const type = w.isEnergy ? 'energy' : 'ballistic';
    const pierce = w.ammoDef?.penetration ?? 0;
    const effectiveDr = (type === 'energy' ? dr.energy : dr.ballistic) * clamp(1 - pierce, 0, 1);
    dmg = applyResistance(dmg, effectiveDr);

    // Sneak attacks and suppressors both reward not being seen.
    if (hit.entity.isAlert === false) dmg *= (def.sneakMult ?? 2.0) * (w.stats.sneakDamage ?? 1);

    dmg = Math.max(1, Math.round(dmg));

    const entities = this.ctx.get('entities');
    const wasAlive = hit.entity.isAlive !== false;
    entities?.applyDamage?.(hit.entity, dmg, { limb, source: 'player', crit });

    st.stats.hits++;
    if (limb === 'head') st.stats.headshots++;

    this.ctx.bus.emit('combat:hit', {
      entity: hit.entity, limb, damage: dmg, crit,
      point: hit.point.clone(), normal: hit.normal.clone(),
      weapon: def.id, resisted: effectiveDr,
    });

    if (wasAlive && hit.entity.isAlive === false) {
      st.stats.kills++;
      st.awardXp(Math.round(18 + (hit.entity.maxHealth ?? 60) * 0.22), `killed ${hit.entity.defId ?? 'hostile'}`);
      this.ctx.bus.emit('combat:kill', { entity: hit.entity, weapon: def.id, limb });
      if (dir) entities?.ragdoll?.(hit.entity, this._tmp.copy(dir).multiplyScalar(dmg * 0.16), limb);
    }
  }

  // ------------------------------------------------------------ muzzle fx

  _muzzleFx(w, def, chargeMul) {
    const anchor = this.viewmodel.muzzleAnchor;
    if (!anchor) return;
    const m = def.muzzle ?? {};
    const scale = (m.scale ?? 1) * (w.stats.muzzleScale ?? 1) * chargeMul;
    if (scale > 0.05) {
      this.effects.muzzleFlash(anchor, {
        scale, color: m.color ?? 0xffd79a, light: (m.light ?? 3) * (w.stats.loudness ?? 1),
      });
    }
    if ((m.smokePerShot ?? 0) > 0.05) this._spawnMuzzleSmoke(m.smokePerShot * scale);
  }

  _spawnMuzzleSmoke(amount) {
    const anchor = this.viewmodel.muzzleAnchor;
    if (!anchor) return;
    anchor.getWorldPosition(this._tmp);
    this.effects.viewFx.worldToLocal(this._tmp);
    this.effects.smokePuff(this._tmp, clamp(amount, 0.1, 1.4));
  }

  _ejectCase() {
    const w = this.weapon;
    const ammo = w?.ammoDef;
    if (!ammo?.brass) return;
    const anchor = this.viewmodel.ejectAnchor;
    if (!anchor) return;
    anchor.getWorldPosition(this._tmp);
    const meta = this.viewmodel.current?.meta ?? {};
    const e = meta.ejectDir ?? [0.9, 0.4, 0.15];
    this._tmp2.set(e[0], e[1], e[2]).normalize();
    // rotate the local ejection direction into world space
    this._tmp2.applyQuaternion(anchor.getWorldQuaternion(EJECT_Q));
    this.effects.ejectBrass(this._tmp, this._tmp2, ammo);
  }

  _applyRecoil(w, chargeMul) {
    const r = w.def.recoil;
    const s = w.stats;
    const scaled = {
      ...r,
      pitch: r.pitch * (s.recoilPitch ?? 1) * chargeMul,
      yaw: r.yaw * (s.recoilPitch ?? 1),
      kick: r.kick * (s.recoilKick ?? 1) * chargeMul,
      climb: r.climb * (s.recoilClimb ?? 1),
    };
    // Aiming, crouching and a braced bipod all steady the gun.
    let scale = 1;
    if (this.viewmodel.adsT > 0.5) scale *= 0.72;
    if (this.ctx.get('player')?.isCrouching) scale *= 0.80;
    scale *= lerp(1.35, 0.85, clamp(this.ctx.state.player.special.strength / 10, 0, 1));

    const applied = this.viewmodel.addRecoil(scaled, scale, () => this.rng());
    // The camera reacts too — a recoil that only moves the gun reads as fake.
    this.ctx.bus.emit('combat:recoil', {
      pitch: applied.pitch * 0.55,
      yaw: applied.yaw * 0.55,
      trauma: (r.trauma ?? 0.05) * scale * chargeMul,
    });
  }

  // ================================================================ reload

  reload() {
    const w = this.weapon;
    if (!w || this.holstered || this.state !== 'idle') return false;
    if (w.isMelee) return false;
    if (w.isThrown) return false;
    if (w.ammoInMag >= w.magazine) return false;
    const reserve = this.reserveAmmo();
    if (reserve <= 0) {
      this.ctx.bus.emit('ui:notify', { text: 'OUT OF AMMUNITION', kind: 'warn' });
      return false;
    }

    this.state = 'reloading';
    this._burstLeft = 0;
    this._charging = false;
    const duration = w.stats.reloadTime;
    this.ctx.bus.emit('combat:reload', { weapon: this.describe(w), phase: 'start' });

    const ok = this._playClip('reload', duration, (e) => {
      if (e.phase && e.phase !== 'end') {
        this.ctx.bus.emit('combat:reload', { weapon: this.describe(w), phase: e.phase });
      }
      if (e.phase === 'magOut' || e.phase === 'boltOpen') this._audio(w.def.audio?.reload);
      if (e.phase === 'magIn') {
        // Ammo actually moves at the moment the magazine seats.
        const avail = this.reserveAmmo();
        const loaded = w.fillFrom(avail);
        if (loaded > 0) this.ctx.state.removeItem(w.ammoType, loaded);
        this._updateCarryWeight();
      }
      if (e.phase === 'end') {
        this.state = 'idle';
        this.ctx.bus.emit('combat:reload', { weapon: this.describe(w), phase: 'done' });
      }
    });
    if (!ok) {
      // No clip authored for this action type — still do the gameplay part.
      const loaded = w.fillFrom(reserve);
      if (loaded > 0) this.ctx.state.removeItem(w.ammoType, loaded);
      this.state = 'idle';
    }
    return true;
  }

  reserveAmmo(weapon = this.weapon) {
    if (!weapon?.ammoType) return 0;
    return this.ctx.state.countItem(weapon.ammoType);
  }

  // ================================================ melee / thrown / charge

  swing() {
    const w = this.weapon;
    if (!w || this.state !== 'idle') return false;
    this.state = 'bashing';
    this._cooldown = 1 / Math.max(0.2, w.stats.fireRate);
    this._audio(w.def.audio?.fire);
    this._playClip('swing', this._cooldown * 0.92, (e) => {
      if (e.phase === 'impact') this._meleeImpact(w);
      if (e.phase === 'end') this.state = 'idle';
    });
    this.ctx.bus.emit('combat:fire', {
      weapon: this.describe(w), origin: this.ctx.camera.position,
      direction: this.ctx.camera.getWorldDirection(this._dir), melee: true,
    });
    return true;
  }

  /** Rifle-butt bash with a firearm; a full swing with a melee weapon. */
  bash() {
    const w = this.weapon;
    if (!w || this.state !== 'idle' || this.holstered) return false;
    if (w.isMelee) return this.swing();
    this.state = 'bashing';
    this._cooldown = 0.85;
    this._playClip('bash', 0.7, (e) => {
      if (e.phase === 'impact') this._meleeImpact(w, 0.45);
      if (e.phase === 'end') this.state = 'idle';
    });
    this._audio('melee_swing_light');
    return true;
  }

  _meleeImpact(w, damageScale = 1) {
    const st = this.ctx.state;
    const cam = this.ctx.camera;
    this._origin.copy(cam.position);
    cam.getWorldDirection(this._dir);
    const range = w.isMelee ? w.def.range : 1.6;
    const hit = this.ballistics.computeHit(this._origin, this._dir, 0, range);

    const skill = st.player.skills.melee ?? 25;
    const strength = st.player.special.strength;
    let dmg = w.effectiveDamage(skill) * damageScale
      * lerp(0.8, 1.5, clamp(strength / 10, 0, 1))
      + this.armor.bodyProfile.meleeBonus * damageScale;

    if (!hit) {
      this._audio('melee_whoosh');
      return;
    }
    this.effects.impact(hit.point, hit.normal, hit.surface, 1.2);
    this.ctx.bus.emit('combat:impact', {
      point: hit.point.clone(), normal: hit.normal.clone(),
      surface: hit.surface, caliber: 1.4, melee: true, weapon: w.def.id,
    });
    if (hit.entity) {
      this._resolveHit(w, hit, dmg, this._dir);
      this._audio(w.def.audio?.hit);
      this.ctx.bus.emit('combat:recoil', { pitch: 0.02, yaw: 0, trauma: 0.14 });
    }
  }

  throwGrenade() {
    const w = this.weapon;
    if (!w || this.state !== 'idle') return false;
    if (this.ctx.state.countItem(w.ammoType) <= 0) {
      this.ctx.bus.emit('ui:notify', { text: 'NONE LEFT', kind: 'warn' });
      this._cookTime = 0;
      return false;
    }
    const cooked = this._cookTime;
    this._cookTime = 0;
    this.state = 'throwing';
    this._cooldown = 1.1;

    this._playClip('throw', 1.05, (e) => {
      if (e.phase === 'pin') this._audio(w.def.audio?.pin);
      if (e.phase === 'release') this._releaseThrown(w, cooked);
      if (e.phase === 'end') {
        this.state = 'idle';
        if (this.ctx.state.countItem(w.ammoType) <= 0) this.cycleWeapon(1);
      }
    });
    return true;
  }

  _releaseThrown(w, cooked) {
    const def = w.def;
    this.ctx.state.removeItem(def.ammoType, 1);
    this._updateCarryWeight();

    const cam = this.ctx.camera;
    cam.getWorldDirection(this._dir);
    this._origin.copy(cam.position).addScaledVector(this._dir, 0.45);
    this._origin.y -= 0.08;

    const player = this.ctx.get('player');
    this._tmp.copy(this._dir).multiplyScalar(def.throwSpeed ?? 14);
    this._tmp.y += 2.4;
    if (player?.velocity) this._tmp.add(player.velocity);

    const model = this.viewmodel.createWorldModel(def);
    if (!model) return;
    model.scale.setScalar(1);
    const fuse = def.fuse > 0 ? Math.max(0.25, def.fuse - cooked) : 6;
    this.effects.throwObject(model, this._origin, this._tmp, {
      fuse, def, fragile: !!def.fragile,
      onDetonate: (pos) => {
        this._tmp2.copy(pos);
        this._explode(this._tmp2, def.explosion.radius, def.damage, {
          color: def.explosion.fire ? 0xff7a30 : 0xffa050,
          fire: !!def.explosion.fire, source: def.id,
        });
        this._audio(def.audio?.explode);
      },
    });
    this._audio(def.audio?.fire);
    this.ctx.bus.emit('combat:fire', {
      weapon: this.describe(w), origin: this._origin, direction: this._dir, thrown: true,
    });
  }

  _explode(position, radius, damage, { color = 0xffa050, fire = false, source = 'explosion' } = {}) {
    this.effects.explosion(position, radius, { color, fire });
    this.ctx.bus.emit('combat:explosion', { position: position.clone(), radius, damage, source, fire });
    this.ctx.bus.emit('combat:recoil', { pitch: 0, yaw: 0, trauma: 0.4 });

    const entities = this.ctx.get('entities');
    if (entities?.hostilesNear) {
      for (const e of entities.hostilesNear(position, radius)) {
        if (!e?.root) continue;
        const dist = e.root.position.distanceTo(position);
        const falloff = clamp(1 - dist / radius, 0, 1);
        const dr = this.damageResistanceOf(e);
        const dmg = applyResistance(damage * falloff * falloff, dr.ballistic * 0.6);
        if (dmg > 1) {
          const wasAlive = e.isAlive !== false;
          entities.applyDamage(e, Math.round(dmg), { limb: 'torso', source, crit: false });
          if (wasAlive && e.isAlive === false) {
            this.ctx.state.stats.kills++;
            this.ctx.bus.emit('combat:kill', { entity: e, weapon: source, limb: 'torso' });
            entities.ragdoll?.(e, this._tmp.copy(e.root.position).sub(position).normalize().multiplyScalar(dmg * 0.3).setY(dmg * 0.2));
          }
        }
      }
    }

    // The player is not exempt from their own ordnance.
    const player = this.ctx.get('player');
    if (player) {
      const dist = player.position.distanceTo(position);
      if (dist < radius) {
        const falloff = clamp(1 - dist / radius, 0, 1);
        this.applyDamageToPlayer(damage * falloff * falloff * 0.7, {
          type: fire ? 'energy' : 'ballistic', limb: 'torso', source,
        });
      }
    }
  }

  _releaseCharge(cancel) {
    const w = this.weapon;
    if (!this._charging || !w) { this._charging = false; return; }
    this._charging = false;
    if (cancel) { this._charge = 0; return; }
    const t = clamp(this._charge / (w.def.chargeTime || 1), 0, 1);
    this._charge = 0;
    const mul = lerp(1, w.def.chargeDamageMul ?? 2, t);
    this._shoot({ chargeMul: mul, fromCharge: true });
  }

  _overcharge() {
    const w = this.weapon;
    this._charging = false;
    this._charge = 0;
    if (!w) return;
    // Held too long: the cell lets go in your hands.
    w.degrade(60);
    this.ctx.bus.emit('ui:notify', { text: 'CELL RUPTURE', kind: 'bad' });
    this._tmp.copy(this.ctx.camera.position);
    this.viewmodel.muzzleWorld(this._tmp, this._tmp2);
    this._explode(this._tmp, 2.6, w.def.damage * 0.8, { color: 0x7bff6a, source: 'overcharge' });
    this.state = 'jammed';
    this._playClip('jam', 1.5, (e) => { if (e.phase === 'end') this.state = 'idle'; });
  }

  inspect() {
    if (this.state !== 'idle' || !this.weapon) return false;
    this.state = 'inspecting';
    this.viewmodel.resetIdle();
    this._playClip('inspect', 2.4, (e) => { if (e.phase === 'end') this.state = 'idle'; });
    return true;
  }

  cycleFireMode() {
    const w = this.weapon;
    if (!w?.def.altFireModes?.length) return null;
    const mode = w.cycleFireMode();
    this.ctx.bus.emit('ui:notify', { text: `FIRE MODE: ${mode.toUpperCase()}`, kind: 'info' });
    this.ctx.bus.emit('combat:fireMode', { weapon: w.id, mode });
    return mode;
  }

  // ================================================================== VATS

  setFireEnabled(v) {
    this.fireEnabled = !!v;
    if (!v) { this._burstLeft = 0; this._charging = false; this._charge = 0; }
  }

  /**
   * A queued VATS shot. Guaranteed direction, full VFX, no spread — VATS has
   * already rolled for the hit, so the visuals must not contradict it.
   */
  fireAtTarget(entity, limb = 'torso', opts = {}) {
    const w = this.weapon;
    if (!w) return false;
    if (w.isMelee) {
      const ok = this.swing();
      if (ok && entity) {
        setTimeout(() => {
          const hit = this.ballistics.computeHit(this.ctx.camera.position,
            this.ctx.camera.getWorldDirection(this._dir), 0, w.def.range);
          if (hit?.entity === entity) this._resolveHit(w, hit, w.effectiveDamage(this.ctx.state.player.skills.melee), this._dir);
        }, 180);
      }
      return ok;
    }
    if (w.isEmpty) {
      this._audio(w.def.audio?.dry);
      return false;
    }
    const aim = this.ballistics.aimPointFor(entity, limb, this._tmp);
    if (!aim) return false;
    this._dir.copy(aim).sub(this.ctx.camera.position).normalize();

    const prevState = this.state;
    this.state = 'idle';
    const fired = this._shoot({
      direction: this._dir,
      guaranteed: opts.miss !== true,
      force: true,
      chargeMul: opts.chargeMul ?? 1,
    });
    if (this.state === 'idle') this.state = prevState === 'jammed' ? this.state : prevState;
    return fired;
  }

  // ================================================================ armour

  damageResistanceOf(entity) {
    return this.armor.damageResistanceOf(entity);
  }

  applyDamageToPlayer(amount, opts = {}) {
    return this.armor.applyDamageToPlayer(amount, opts);
  }

  // ================================================================ helpers

  selectSlot(index) {
    const id = this.quickslots[index];
    if (!id) return false;
    if (this.weapon?.id === id) { if (this.holstered) this.holster(false); return true; }
    return this.equip(id);
  }

  _playClip(name, duration, onEvent) {
    return this.viewmodel.playClip(name, duration, (e) => {
      if (e.phase === 'end' && !onEvent) this.state = 'idle';
      onEvent?.(e);
      if (e.phase === 'end' && name === 'equip') this.state = 'idle';
    });
  }

  _cancelActions() {
    this._burstLeft = 0;
    this._charging = false;
    this._charge = 0;
    this._pendingCycle = false;
    this._cookTime = 0;
    this.viewmodel?.stopClip?.();
  }

  _audio(id) {
    if (!id) return;
    const audio = this.ctx.get('audio');
    if (!audio?.play) return;
    try { audio.play(id); } catch { /* AUDIO not ready for this id yet */ }
  }

  /** Plain, serialisable snapshot for HUD / Pip-Boy / VATS / events. */
  describe(inst = this.weapon) {
    if (!inst) return null;
    const s = inst.stats;
    return {
      id: inst.id, name: inst.def.name, class: inst.def.class, skill: inst.def.skill,
      damage: Math.round(inst.effectiveDamage(this.ctx.state.player.skills[inst.def.skill] ?? 25)),
      baseDamage: s.damage, pellets: inst.def.pellets ?? 1,
      apCost: inst.def.apCost, fireRate: s.fireRate, fireMode: inst.fireMode,
      magazine: s.magazine, ammoInMag: inst.ammoInMag, ammoType: s.ammoType,
      ammoName: AMMO_DEFS[s.ammoType]?.short ?? '—',
      reserve: inst.ammoType ? this.ctx.state.countItem(inst.ammoType) : 0,
      condition: inst.condition, jammed: inst.jammed, heat: inst.heat,
      range: s.range, critMult: inst.def.critMult, weight: s.weight, value: s.value,
      spread: s.spread, sightType: inst.sightType, mods: { ...inst.mods },
      desc: inst.def.desc,
    };
  }

  // ================================================================ service

  _publish(ctx) {
    const api = {
      // --- contract surface ------------------------------------------------
      equippedWeapon: () => (this.weapon ? this.describe(this.weapon) : null),
      equippedInstance: () => this.weapon,
      weaponDefs: WEAPON_DEFS,
      materials: this.mats,
      armorDefs: ARMOR_DEFS,
      ammoDefs: AMMO_DEFS,
      modDefs: MOD_DEFS,
      armorSets: ARMOR_SETS,

      equip: (id) => this.equip(id),
      fire: (opts) => this.fire(opts),
      reload: () => this.reload(),
      holster: (v) => this.holster(v),
      computeHit: (origin, dir, spread) => {
        this._jit.copy(dir).normalize();
        if (spread) this.ballistics.jitter(dir, spread, this._jit, () => this.rng());
        return this.ballistics.computeHit(origin, this._jit, spread ?? 0);
      },
      currentSpread: () => (this.weapon
        ? this.ballistics.currentSpread(this.weapon, {
            aiming: this.viewmodel.adsT > 0.6, climb: this.viewmodel.climb,
          })
        : 0.06),
      damageResistanceOf: (e) => this.damageResistanceOf(e),
      applyDamageToPlayer: (amount, opts) => this.applyDamageToPlayer(amount, opts),
      setFireEnabled: (v) => this.setFireEnabled(v),
      fireAtTarget: (entity, limb, opts) => this.fireAtTarget(entity, limb, opts),

      // --- extras other modules asked for ---------------------------------
      isAiming: () => this.viewmodel.adsT > 0.6,
      adsAmount: () => this.viewmodel.adsT,
      isBusy: () => this.state !== 'idle',
      state: () => this.state,
      quickslots: () => [...this.quickslots],
      setQuickslot: (i, id) => { this.quickslots[i] = id; },
      ownedWeapons: () => [...this.owned.values()].map((w) => this.describe(w)),
      /** Owned weapons and slots as plain data, for the save file. */
      serialize: () => ({ slots: [...this.quickslots], current: this.weapon?.id ?? null, owned: [...this.owned.values()].map((w) => w.serialize()) }),
      restore: (d) => {
        if (!d?.owned) return;
        this.owned.clear();
        for (const w of d.owned) if (WEAPON_DEFS[w.id]) this.owned.set(w.id, WeaponInstance.deserialize(w));
        this.quickslots = d.slots ?? this.quickslots;
        this.equip(d.current && this.owned.has(d.current) ? d.current : 'pistol10mm', { instant: true });
      },
      giveWeapon: (id, opts) => {
        if (WEAPON_DEFS[id] && !this.quickslots.includes(id)) {
          const free = this.quickslots.indexOf(null);
          if (free >= 0) this.quickslots[free] = id;
        }
        if (!WEAPON_DEFS[id]) return false;
        this.owned.set(id, new WeaponInstance(id, opts));
        this._updateCarryWeight();
        return true;
      },
      installMod: (weaponId, modId) => {
        const inst = this.owned.get(weaponId ?? this.weapon?.id);
        if (!inst) return false;
        const ok = inst.install(modId);
        if (ok && inst === this.weapon) this.viewmodel.applyMods(inst);
        if (ok) this.ctx.bus.emit('combat:weaponChanged', { weapon: this.describe(inst), weaponId: inst.id });
        return ok;
      },
      availableMods: (weaponId) => this.owned.get(weaponId ?? this.weapon?.id)?.availableMods() ?? {},
      repairWeapon: (weaponId, amount) => {
        const inst = this.owned.get(weaponId ?? this.weapon?.id);
        if (!inst) return 0;
        return inst.repair(amount, ctx.state.player.skills.repair ?? 25);
      },

      // --- armour ----------------------------------------------------------
      equipArmor: (slot, id) => { const r = this.armor.equip(slot, id); this._updateCarryWeight(); return r; },
      equipArmorSet: (name) => { const r = this.armor.equipSet(name); this._updateCarryWeight(); return r; },
      wornArmor: () => this.armor.pieces(),
      armorResistances: () => this.armor.resistances(),
      repairArmor: (slot, amount) => this.armor.repairArmor(slot, amount, ctx.state.player.skills.repair ?? 25),
      bodyProfile: () => this.armor.bodyProfile,
      resistanceCurve,

      // --- world objects ---------------------------------------------------
      createWorldModel: (defId) => (WEAPON_DEFS[defId] ? this.viewmodel.createWorldModel(WEAPON_DEFS[defId]) : null),
      spawnPickup: (defId, position) => this.spawnPickup(defId, position),
      explode: (position, radius, damage, opts) => this._explode(position, radius, damage, opts),
      surfaceFx,
    };
    ctx.provide('combat', api);
    this.api = api;
  }

  /** Drop a weapon in the world as a lootable object with a collision box. */
  spawnPickup(defId, position) {
    const def = WEAPON_DEFS[defId];
    if (!def) return null;
    const model = this.viewmodel.createWorldModel(def);
    if (!model) return null;
    const holder = new THREE.Group();
    holder.add(model);
    model.rotation.set(-Math.PI / 2 + 0.25, 0.4, 0.1);
    holder.position.copy(position);
    holder.userData.pickup = { kind: 'weapon', defId, label: def.name };
    holder.userData.surface = 'metal';
    this.ctx.scene.add(holder);
    this.ctx.collision.addMesh(holder, { solid: false, raycast: true, meta: { pickup: defId } });
    return holder;
  }

  // ================================================================== debug

  _installDebug() {
    const self = this;
    window.__combatDebug__ = {
      get weapons() { return WEAPON_ORDER.slice(); },
      get armor() { return Object.keys(ARMOR_DEFS); },
      get mods() { return Object.keys(MOD_DEFS); },
      get state() {
        return {
          state: self.state, weapon: self.weapon?.id ?? null,
          ammo: self.weapon?.ammoInMag, condition: self.weapon?.condition,
          ads: self.viewmodel.adsT, climb: self.viewmodel.climb,
          spread: self.weapon ? self.ballistics.currentSpread(self.weapon, { aiming: self.viewmodel.adsT > 0.6 }) : 0,
          body: self.armor.bodyProfile.id,
          infiniteAmmo: !!self._infiniteAmmo,
        };
      },
      /** Equip any weapon instantly: `__combatDebug__.equip('plasmaRifle')` */
      equip(id) { self.equip(id, { instant: true }); return id; },
      next() {
        const i = WEAPON_ORDER.indexOf(self.weapon?.id ?? '');
        const id = WEAPON_ORDER[(i + 1) % WEAPON_ORDER.length];
        self.equip(id, { instant: true });
        return id;
      },
      /** Toggle bottomless magazines and reserves. */
      infiniteAmmo(on = !self._infiniteAmmo) {
        self._infiniteAmmo = on;
        if (on) {
          if (!self._ammoHook) {
            const orig = WeaponInstance.prototype.consume;
            self._ammoHook = orig;
            WeaponInstance.prototype.consume = function (n = 1) {
              if (window.__combatDebug__?.state.infiniteAmmo) return true;
              return orig.call(this, n);
            };
          }
          for (const id of Object.keys(AMMO_DEFS)) {
            const have = self.ctx.state.countItem(id);
            if (have < 900) self.ctx.state.addItem(id, 999 - have);
          }
        }
        return on;
      },
      mod(modId) { return self.api.installMod(self.weapon?.id, modId); },
      armorSet(name) { return self.api.equipArmorSet(name); },
      powerArmor(on = true) {
        return on ? self.api.equipArmorSet('power') : self.api.equipArmorSet('vault');
      },
      /**
       * Hold ADS without a mouse. `_readInput` clears the aim flag every frame
       * the pointer is unlocked, so a scripted check can't just call
       * `viewmodel.setAds` — it needs a latch the input pass respects.
       */
      ads(on = !self._forceAds) { self._forceAds = !!on; return self._forceAds; },
      /** Alias — review tooling reaches for `aim` as often as `ads`. */
      aim(on) { return this.ads(on); },
      condition(v) { if (self.weapon) { self.weapon.condition = clamp(v, 0, 1); } return v; },
      repair() { return self.weapon?.repair(1, 100) ?? 0; },
      /** Fire once regardless of state — handy for screenshotting the flash. */
      shoot() { return self.fire({ force: true }); },
      reload() { return self.reload(); },
      inspect() { self.state = 'idle'; return self.inspect(); },
      jam() { if (self.weapon) { self.weapon.condition = 0.05; } return true; },
      giveAll() {
        for (const id of WEAPON_ORDER) self.api.giveWeapon(id);
        self.quickslots = WEAPON_ORDER.slice(0, 9);
        return WEAPON_ORDER.length;
      },
      /**
       * What the viewmodel actually costs this frame. `built` is every
       * triangle in the rig including hidden mod variants; `drawn` walks the
       * live viewScene and only counts what is visible, which is the number
       * the perf budget is written against.
       */
      stats() {
        const info = self.ctx.renderer.info.render;
        let drawn = 0, meshes = 0;
        self.ctx.viewScene.traverseVisible((o) => {
          if (!o.isMesh || !o.geometry) return;
          const g = o.geometry;
          const n = g.index ? g.index.count : (g.attributes.position?.count ?? 0);
          drawn += n / 3;
          meshes++;
        });
        return {
          calls: info.calls, triangles: info.triangles,
          viewDrawnTris: Math.round(drawn), viewMeshes: meshes,
          viewBuiltTris: Math.round(self.viewmodel.current?.rig.tris ?? 0),
        };
      },
      /**
       * Apply a URL-hash loadout. Also runs automatically on boot, so
       * `#combat=plasmaRifle,ammo,power,noboot` survives a hot reload — which
       * is what makes screenshotting a specific weapon repeatable.
       */
      applyHash(hash = location.hash) {
        const m = /combat=([^&]+)/.exec(hash || '');
        if (!m) return null;
        const parts = decodeURIComponent(m[1]).split(',').map((s) => s.trim()).filter(Boolean);
        const applied = [];
        for (const part of parts) {
          if (WEAPON_DEFS[part]) { self.equip(part, { instant: true }); applied.push(`equip:${part}`); }
          else if (part === 'ammo') { this.giveAll(); this.infiniteAmmo(true); applied.push('infiniteAmmo'); }
          else if (part === 'power') { this.powerArmor(true); applied.push('powerArmor'); }
          else if (ARMOR_SETS[part]) { self.api.equipArmorSet(part); applied.push(`armor:${part}`); }
          else if (MOD_DEFS[part]) { this.mod(part); applied.push(`mod:${part}`); }
          else if (part === 'noboot') {
            const b = document.getElementById('boot');
            if (b) { b.classList.add('hidden'); b.style.display = 'none'; }
            self.ctx.bus.emit('game:started');
            applied.push('bootDismissed');
          } else if (part === 'ads') { this.ads(true); applied.push('ads'); }
          else if (part.startsWith('light')) {
            const v = parseFloat(part.slice(5)) || 3.4;
            this.light(v, v * 0.75); applied.push(`light:${v}`);
          }
        }
        return applied;
      },
      /** Where each hand currently is, in % of screen. Sanity check for IK. */
      arms() {
        const vm = self.viewmodel;
        const cam = self.ctx.viewCamera;
        const v = new THREE.Vector3();
        const proj = (o) => {
          if (!o) return null;
          o.getWorldPosition(v).project(cam);
          return { x: +((v.x * 0.5 + 0.5) * 100).toFixed(1), y: +((1 - (v.y * 0.5 + 0.5)) * 100).toFixed(1) };
        };
        const s = vm.arms.sides;
        return {
          right: { visible: s.right.visible, boundTo: s.right.handParent?.name ?? null, screen: proj(s.right.activeHand?.root) },
          left: { visible: s.left.visible, boundTo: s.left.handParent?.name ?? null, screen: proj(s.left.activeHand?.root) },
          muzzle: proj(vm.muzzleAnchor),
          grip: proj(vm.current?.rig.anchors.gripR),
        };
      },
      /** Nudge the hip pose live while dialling a weapon in. */
      pose(dx = 0, dy = 0, dz = 0) {
        self.viewmodel.hipPos.x += dx;
        self.viewmodel.hipPos.y += dy;
        self.viewmodel.hipPos.z += dz;
        return self.viewmodel.hipPos.toArray().map((n) => +n.toFixed(4));
      },
      /** Freeze time of day lighting on the viewmodel for screenshots. */
      /**
       * Pin the viewmodel's key and ambient, suspending the per-frame sync
       * with RENDER. Call `light(null)` to hand control back — otherwise the
       * gun stays lit for whatever hour it was pinned at.
       */
      light(key, ambient) {
        const vm = self.viewmodel;
        if (key === null) {
          vm._lightOverride = null;
          return { overridden: false };
        }
        vm._lightOverride = true;
        if (key !== undefined) vm.key.intensity = key;
        if (ambient !== undefined) self.mats.setEnvIntensity(ambient);
        return { overridden: true, key: vm.key.intensity, ambient: self.mats.envIntensity };
      },
    };
  }

  dispose() {
    this.viewmodel?.dispose();
    this.effects?.dispose();
    this.armor?.dispose();
    this.mats?.dispose();
    if (this._ammoHook) WeaponInstance.prototype.consume = this._ammoHook;
    delete window.__combatDebug__;
  }
}

const UP_V = new THREE.Vector3(0, 1, 0);
const EJECT_Q = new THREE.Quaternion();

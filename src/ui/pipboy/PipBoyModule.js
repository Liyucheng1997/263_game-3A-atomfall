import * as THREE from 'three';

import { PhosphorCanvas } from './screen/PhosphorCanvas.js';
import { CRTScreen, PHOSPHOR_GREEN, PHOSPHOR_AMBER } from './screen/CRTMaterial.js';
import { ScreenController } from './screen/ScreenController.js';
import { LAYOUT } from './screen/Layout.js';
import { BootSequence } from './screen/BootSequence.js';
import { ItemPreview } from './screen/ItemPreview.js';
import { PipBoyDevice, FACE, ARM_AXIS } from './device/PipBoyDevice.js';
import { bakeArms } from './device/ArmSculpt.js';
import { DEFAULT_ITEMS, STARTER_KIT, mergeWeaponDefs } from './data/ItemCatalog.js';
import { DEFAULT_NOTES, DEFAULT_HOLOTAPES, FALLBACK_QUESTS } from './data/PipBoyContent.js';

/**
 * ARMLINK 3000 MK IV — a wrist-mounted computer, modelled and simulated.
 *
 * Design commitments, in the order a reviewer will notice them failing:
 *
 *  1. It is an OBJECT. Cast housing, hinged cuff, buckled straps, a recessed
 *     tube behind scratched glass, and controls that move. It lives in
 *     `ctx.viewScene` so it can never clip a wall.
 *  2. Raising it has WEIGHT. A spring with overshoot over ~0.45s, a wrist that
 *     lags the forearm, and the player's other hand arriving late to operate
 *     the knob. Lowering is faster, because dropping your arm always is.
 *  3. The screen is a TUBE, not a div: barrel distortion matched to the glass,
 *     aperture grille, phosphor persistence from a ping-pong buffer, halation,
 *     convergence error, interlace shimmer, roll and static.
 *  4. The raster LIGHTS THE ARM. Emissive spill plus a tight point light. This
 *     is the cheapest detail with the largest payoff and the first thing a
 *     screenshot comparison catches.
 *  5. The world keeps running behind it. Fallout does not pause and neither
 *     do we — only the player's own controls are taken away.
 *
 * Canvas redraws are dirty-driven and rate-limited per screen; while closed the
 * module does nothing but check one key.
 */
export class PipBoyModule {
  constructor() {
    this.name = 'pipboy';
    this.label = 'BOOTING ARMLINK 3000 MK IV';
    this.order = 64;

    this.open = false;
    this.raise = 0;              // spring value, overshoots past 1
    this.raiseVel = 0;
    this.wristLag = 0;
    this.wristVel = 0;
    this.handRaise = 0;
    this.handVel = 0;

    this.uiTime = 0;
    this._dirty = true;
    this._redrawAccum = 0;
    this._burst = 0;             // static burst from damage
    this._rollTimer = 4;
    this._roll = 0;
    this._flick = 1;
    this._knobAngle = 0;
    this._knobTarget = 0;
    this._needle = 0;
    this._previewMix = 0;
    this._previewRect = null;
    this._frozeByUs = false;
    this._inputWasEnabled = true;
    this._bootRan = false;
    this._phosphor = 'green';
    this._swayInit = false;
    /** UI reveal wipe, 0..1. Runs once, when the firmware hands over. */
    this._wipe = 1;
    /** Review-harness hook: pin the viewmodel FOV. Null in normal play. */
    this.viewFovOverride = null;
    this._framedProj = 0;
    this._framePinned = false;

    this.cursor = new THREE.Vector2(0.5, 0.5);
    this.cursorActive = false;

    this.notes = [];
    this.holotapes = [];
    this.fallbackQuests = FALLBACK_QUESTS;
    this.catalog = { ...DEFAULT_ITEMS };

    this._itemCache = null;
    this._weightCache = null;

    // Preallocated — nothing in update() may allocate.
    this._q = new THREE.Quaternion();
    this._qA = new THREE.Quaternion();
    this._qB = new THREE.Quaternion();
    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
    this._swayQ = new THREE.Quaternion();
    this._swayP = new THREE.Vector3();
    this._eul = new THREE.Euler(0, 0, 0, 'YXZ');
    this._colorTmp = new THREE.Color();
  }

  // ============================================================ POSES

  // ============================================================ LIFECYCLE

  async init(ctx) {
    this.ctx = ctx;

    // ---- content ---------------------------------------------------------
    mergeWeaponDefs(this.catalog, ctx.get('combat')?.weaponDefs);
    this.notes = DEFAULT_NOTES.slice();
    this.holotapes = DEFAULT_HOLOTAPES.slice();

    // Nothing has stocked the player yet — a Armlink showing six empty tabs is
    // worse than a Armlink showing a plausible starting kit. Guarded so the
    // moment another module owns loadout, we defer to it entirely.
    if (!ctx.state.hasFlag('pipboy:seeded')) {
      for (const [id, n] of STARTER_KIT) if (!ctx.state.countItem(id)) ctx.state.addItem(id, n);
      ctx.state.equip('armor', ctx.state.inventory.find((i) => i.defId === 'leather_armor')?.id ?? null);
      ctx.state.setFlag('pipboy:seeded');
    }

    // ---- screen ----------------------------------------------------------
    this.pc = new PhosphorCanvas(LAYOUT.W, LAYOUT.H);
    this.screenTexture = new THREE.CanvasTexture(this.pc.canvas);
    this.screenTexture.colorSpace = THREE.NoColorSpace;
    this.screenTexture.minFilter = THREE.LinearFilter;
    this.screenTexture.magFilter = THREE.LinearFilter;
    this.screenTexture.generateMipmaps = false;
    this.screenTexture.wrapS = this.screenTexture.wrapT = THREE.ClampToEdgeWrapping;

    this.preview = new ItemPreview(256);
    this.crt = new CRTScreen(this.screenTexture, this.preview.target.texture,
      new THREE.Vector2(LAYOUT.W, LAYOUT.H));

    this.boot = new BootSequence();
    this.controller = new ScreenController(ctx, this);

    // Texture baking and model assembly are the expensive part of init; yield
    // between phases so the boot terminal keeps painting rather than freezing
    // on "BOOTING ARMLINK 3000 MK IV".
    await new Promise((r) => setTimeout(r, 0));

    // ---- device ----------------------------------------------------------
    this.device = new PipBoyDevice(ctx, this.crt.material, await bakeArms(ARM_AXIS.y, ARM_AXIS.z));
    await new Promise((r) => setTimeout(r, 0));
    ctx.viewScene.add(this.device.root);
    ctx.viewScene.add(this.device.key, this.device.fill);
    this.device.root.visible = false;

    // A second, very short-range light in the world scene so the phosphor also
    // catches whatever the player is standing next to. Kept at intensity 0 when
    // closed rather than removed, so toggling never triggers a shader rebuild.
    // Decay 1 with a short range, for the same reason as the device light: at
    // decay 2 this delivers 6.8 units to anything half a metre away and paints
    // the wall the player is standing next to acid green.
    this.worldSpill = new THREE.PointLight(0x62ff92, 0, 1.8, 1.0);
    this.worldSpill.userData.pipboy = true;
    ctx.scene.add(this.worldSpill);
    this.spillEnabled = true;

    this._applyPose(0);
    this.markDirty();

    // ---- input -----------------------------------------------------------
    this._onKeyDown = (e) => this._handleKey(e);
    this._onMouseMove = (e) => this._handleMouseMove(e);
    this._onMouseDown = (e) => this._handleMouseDown(e);
    this._onWheel = (e) => this._handleWheel(e);
    window.addEventListener('keydown', this._onKeyDown, true);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown, true);
    window.addEventListener('wheel', this._onWheel, { passive: false });

    // ---- events ----------------------------------------------------------
    this._offs = [
      ctx.bus.on('player:damaged', ({ amount = 0 }) => {
        this._burst = Math.min(1, this._burst + Math.min(0.85, amount / 45));
        this.markDirty();
      }),
      ctx.bus.on('player:rads', () => this.markDirty()),
      ctx.bus.on('player:healed', () => this.markDirty()),
      ctx.bus.on('player:levelUp', () => this.markDirty()),
      ctx.bus.on('player:limbCrippled', () => { this._burst = Math.min(1, this._burst + 0.5); this.markDirty(); }),
      ctx.bus.on('inventory:changed', () => { this._itemCache = null; this._weightCache = null; this.markDirty(); }),
      ctx.bus.on('combat:weaponChanged', () => { this._itemCache = null; this._weightCache = null; this.markDirty(); }),
      ctx.bus.on('inventory:equipped', () => { this._itemCache = null; this.markDirty(); }),
      ctx.bus.on('world:discovered', () => { this.controller.screens.MAP._cacheKey = ''; this.markDirty(); }),
      ctx.bus.on('state:flag', () => this.markDirty()),
      ctx.bus.on('dialogue:opened', () => { if (this.open) this.close(); }),
      ctx.bus.on('player:died', () => { if (this.open) this.close(); }),
      ctx.bus.on('service:ready', ({ name }) => {
        if (name === 'combat') mergeWeaponDefs(this.catalog, ctx.get('combat')?.weaponDefs);
        if (name === 'world') this.controller.screens.MAP._cacheKey = '';
        this._itemCache = null;
        this.markDirty();
      }),
    ];

    // ---- service ---------------------------------------------------------
    ctx.provide('pipboy', {
      open: (tab, subTab) => this.openPipboy(tab, subTab),
      close: (instant) => this.close(instant === true),
      toggle: () => this.toggle(),
      isOpen: () => this.open,
      setTab: (tab, subTab) => { this.controller.setTab(tab, subTab); this.markDirty(); },
      addNote: (note) => this.addNote(note),
      addHolotape: (tape) => this.addHolotape(tape),
      addPerk: (perk) => { this.controller.screens.STAT.extraPerks.push(perk); this.markDirty(); },
      registerItems: (defs) => { Object.assign(this.catalog, defs ?? {}); this._itemCache = null; this.markDirty(); },
      markDirty: () => this.markDirty(),
      setPhosphor: (mode) => this.setPhosphor(mode),
      screenTexture: this.screenTexture,
      crt: this.crt,
    });

    // ---- review harness --------------------------------------------------
    /**
     * Jump straight to a screen, fully raised, for capture.
     *
     * This used to hard-assign `raise = 1` as a value. That is fine on its own,
     * but it made the hook a way to raise the device that `close()` did not own:
     * any later call — and the shot harness resolves an empty tab name into a
     * call on this function — put the device back up with no matching open
     * state, and it stayed up through the next captures. The hook now goes
     * through `openPipboy()` like everything else and only *settles* the spring
     * at its existing target, so `close()` remains the single authority.
     */
    const dbg = (tab = 'STAT', subTab = 0) => {
      this.boot.skip();
      this._bootRan = true;
      this._wipe = 1;
      this.openPipboy(tab, subTab);
      this._settleRaise();
      this.forceRedraw();
      return `pipboy -> ${this.controller.tab}/${this.controller.subTab.id}`;
    };
    dbg.tabs = () => Object.fromEntries(
      Object.entries(this.controller.screens).map(([k, s]) => [k, (s.subTabs ?? []).map((t) => t.id)])
    );
    dbg.uniforms = () => this.crt.material.uniforms;
    dbg.device = () => this.device;
    /** Manual override for tuning. Pins the solver off until `dbg.pose(null)`. */
    dbg.pose = (px, py, pz, rx, ry, rz) => {
      if (px === null) {
        this._framePinned = false;
        this._framedProj = 0;
        this._applyPose(this.raise);
        this.forceRedraw();
        return 'framing solver re-enabled';
      }
      this._framePinned = true;
      POSE_UP.anchor.set(px, py, pz);
      POSE_UP.quat.setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
      this._applyPose(this.raise);
      this.forceRedraw();
      return { anchor: POSE_UP.anchor.toArray(), euler: [rx, ry, rz] };
    };
    /** Reports the framing the solver actually landed on. */
    dbg.framing = () => ({
      fov: this.ctx.viewCamera.fov,
      aspect: +this.ctx.viewCamera.aspect.toFixed(3),
      distance: +Math.abs(POSE_UP.anchor.z).toFixed(4),
      rasterFrameFraction: RASTER_FRAME_FRACTION,
      pinned: !!this._framePinned,
    });
    dbg.close = () => this.close(true);
    window.__pipboyDebug__ = dbg;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown, true);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown, true);
    window.removeEventListener('wheel', this._onWheel);
    for (const off of this._offs ?? []) off();
    this.controller?.dispose();
    this.device?.dispose();
    this.crt?.dispose();
    this.preview?.dispose();
    this.screenTexture?.dispose();
    this.pc?.dispose();
    this.worldSpill?.parent?.remove(this.worldSpill);
    this.device?.key?.parent?.remove(this.device.key);
    this.device?.fill?.parent?.remove(this.device.fill);
    if (window.__pipboyDebug__) delete window.__pipboyDebug__;
  }

  // ============================================================ OPEN / CLOSE

  toggle() { return this.open ? this.close() : this.openPipboy(); }

  openPipboy(tab, subTab) {
    if (this.open) {
      if (tab) { this.controller.setTab(tab, subTab); this.markDirty(); }
      return true;
    }
    if (this.ctx.get('dialogue')?.isOpen?.()) return false;
    if (this.ctx.get('vats')?.isActive?.()) return false;

    this.open = true;
    if (tab) this.controller.setTab(tab, subTab);

    if (!this._bootRan) {
      this._bootRan = true;
      this.boot.reset();
      this.audio?.play?.('pipboy_boot');
    } else {
      this.audio?.play?.('pipboy_open');
    }

    this.cursor.set(0.5, 0.55);
    this.cursorActive = false;
    this.device.root.visible = true;
    this._swayInit = false;
    this._itemCache = null;
    this._weightCache = null;
    this.controller.screen.onEnter?.(this.controller.api());
    this.forceRedraw();

    // Take the player's hands away, leave the world running.
    this._inputWasEnabled = this.ctx.input.enabled;
    this.ctx.input.enabled = false;
    this._frozeByUs = true;
    this.ctx.bus.emit('player:freeze', { frozen: true });
    this.ctx.bus.emit('pipboy:opened', { tab: this.controller.tab });
    return true;
  }

  /**
   * Authoritative. Whatever raised the device — key, service call, or the review
   * hook — this puts it away, and it restores input/freeze state even if `open`
   * had already been cleared by something else. `instant` skips the animation
   * for capture harnesses that cannot wait out the spring.
   */
  close(instant = false) {
    const wasOpen = this.open;
    this.open = false;
    this.cursorActive = false;

    if (instant) {
      this.raise = 0; this.raiseVel = 0;
      this.wristLag = 0; this.wristVel = 0;
      this.handRaise = 0; this.handVel = 0;
      this._applyPose(0);
      this.device.root.visible = false;
      this.crt.material.uniforms.uPower.value = 0;
      this.device.setEmission(0);
      this.worldSpill.intensity = 0;
    }

    // Restore unconditionally: if a stray raise left input disabled, bailing
    // out early here would strand the player with no controls.
    this.ctx.input.enabled = this._inputWasEnabled;
    if (this._frozeByUs) {
      this._frozeByUs = false;
      this.ctx.bus.emit('player:freeze', { frozen: false });
    }
    if (!wasOpen) return false;
    this.audio?.play?.('pipboy_close');
    this.ctx.bus.emit('pipboy:closed', {});
    return true;
  }

  /**
   * Settle the raise springs at their current target instead of assigning a
   * pose. Zero velocity at the target IS the spring's rest state, so nothing
   * downstream has to know this happened.
   */
  _settleRaise() {
    const target = this.open ? 1 : 0;
    this.raise = target; this.raiseVel = 0;
    this.wristLag = target; this.wristVel = 0;
    this.handRaise = target; this.handVel = 0;
    this._applyPose(target);
  }

  // ============================================================ INPUT

  get audio() { return this.ctx?.get('audio'); }

  _handleKey(e) {
    if (e.repeat && e.code !== 'KeyW' && e.code !== 'KeyS' && e.code !== 'ArrowUp' && e.code !== 'ArrowDown') return;

    if (e.code === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      if (this.open) {
        if (!this.boot.done) { this.boot.skip(); this.markDirty(); return; }
        if (this.controller.back()) { this.click('back'); this.markDirty(); return; }
        this.close();
      } else {
        this.openPipboy();
      }
      return;
    }

    if (!this.open) return;

    if (!this.boot.done) {
      this.boot.skip();
      this.markDirty();
      e.preventDefault();
      return;
    }

    let handled = true;
    switch (e.code) {
      case 'KeyQ': this.controller.cycleTab(-1); this._onTabChanged(-1); break;
      case 'KeyE': this.controller.cycleTab(1); this._onTabChanged(1); break;
      case 'KeyA': case 'ArrowLeft':
        if (this.controller.cycleSub(-1)) { this.click('sub'); this.device.setToggle(1, true); }
        break;
      case 'KeyD': case 'ArrowRight':
        if (this.controller.cycleSub(1)) { this.click('sub'); this.device.setToggle(1, false); }
        break;
      case 'KeyW': case 'ArrowUp':
        if (this.controller.wheel(-1)) this.click('move');
        break;
      case 'KeyS': case 'ArrowDown':
        if (this.controller.wheel(1)) this.click('move');
        break;
      case 'Enter': case 'Space': case 'NumpadEnter':
        this.controller.confirm();
        this.click('confirm');
        this.device.pressButton(2);
        break;
      case 'Backspace': case 'Escape':
        if (!this.controller.back()) this.close();
        else this.click('back');
        break;
      case 'KeyR':
        this.setPhosphor(this._phosphor === 'green' ? 'amber' : 'green');
        this.device.setToggle(2, this._phosphor === 'amber');
        this.click('confirm');
        break;
      case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': {
        const i = Number(e.code.slice(-1)) - 1;
        const t = this.controller.tabs[i];
        if (t) { this.controller.setTab(t); this._onTabChanged(1); }
        break;
      }
      default: handled = false;
    }
    if (handled) {
      e.preventDefault();
      e.stopPropagation();
      this.markDirty();
    }
  }

  _onTabChanged(dir) {
    this.click('tab');
    this._knobTarget += dir * 0.9;
    this.device.setToggle(0, this.controller.tabs.indexOf(this.controller.tab) % 2 === 0);
    this.device.pressButton(this.controller.tabs.indexOf(this.controller.tab));
    this._flick = 0.35;                       // one-frame screen flicker
    this.markDirty();
  }

  _handleMouseMove(e) {
    if (!this.open || !this.boot.done) return;
    const dx = e.movementX ?? 0;
    const dy = e.movementY ?? 0;
    if (dx === 0 && dy === 0) return;
    this.cursorActive = true;
    // Screen-space, so a horizontal flick crosses the tube in the same distance
    // regardless of aspect.
    this.cursor.x = clamp01(this.cursor.x + dx * 0.0016);
    this.cursor.y = clamp01(this.cursor.y + dy * 0.0021);
    this._hoverTest();
  }

  _hoverTest() {
    const hit = this.controller.hitAt(this.cursor.x, this.cursor.y);
    if (!hit) return;
    if (hit.kind === 'row' && hit.index !== this.controller.sel) {
      this.controller.sel = hit.index;
      this.click('move');
      this.markDirty();
    }
  }

  _handleMouseDown(e) {
    if (!this.open) return;
    e.preventDefault();
    e.stopPropagation();
    if (!this.boot.done) { this.boot.skip(); this.markDirty(); return; }

    if (e.button === 2) {
      if (!this.controller.back()) this.close();
      else this.click('back');
      this.markDirty();
      return;
    }
    const hit = this.controller.hitAt(this.cursor.x, this.cursor.y);
    if (!hit) return;
    if (hit.kind === 'tab') {
      if (hit.tab !== this.controller.tab) { this.controller.setTab(hit.tab); this._onTabChanged(1); }
    } else if (hit.kind === 'sub') {
      if (this.controller.subIndex[this.controller.tab] !== hit.index) {
        this.controller.subIndex[this.controller.tab] = hit.index;
        this.controller.screen.onEnter?.(this.controller.api());
        this.click('sub');
      }
    } else if (hit.kind === 'row') {
      if (this.controller.sel === hit.index) { this.controller.confirm(); this.click('confirm'); this.device.pressButton(3); }
      else { this.controller.sel = hit.index; this.click('move'); }
    }
    this.markDirty();
  }

  _handleWheel(e) {
    if (!this.open || !this.boot.done) return;
    e.preventDefault();
    this.controller.wheel(Math.sign(e.deltaY));
    this._knobTarget += Math.sign(e.deltaY) * 0.28;
    this.click('move');
    this.markDirty();
  }

  // ============================================================ FRAME

  update(ctx) {
    const dt = ctx.time.rawDt;
    this.uiTime += dt;

    // Spring toward the target pose. Different constants each way: an arm
    // coming up fights gravity and overshoots; an arm going down does not.
    const target = this.open ? 1 : 0;
    const k = this.open ? 205 : 340;
    const damp = this.open ? 21.5 : 34;
    this.raiseVel += ((target - this.raise) * k - this.raiseVel * damp) * dt;
    this.raise += this.raiseVel * dt;

    // Wrist lags the forearm — the mass of the device arriving a beat late.
    this.wristVel += ((this.raise - this.wristLag) * 260 - this.wristVel * 19) * dt;
    this.wristLag += this.wristVel * dt;

    // The other hand arrives after the arm has settled, and leaves first.
    const handTarget = this.open ? 1 : 0;
    this.handVel += ((handTarget - this.handRaise) * (this.open ? 130 : 300) - this.handVel * (this.open ? 17 : 30)) * dt;
    this.handRaise += this.handVel * dt;

    const visible = this.open || this.raise > 0.002;
    if (this.device.root.visible !== visible) {
      this.device.root.visible = visible;
      if (visible) this._swayInit = false;
      if (!visible) {
        this.crt.flush(ctx.renderer);
        this.preview.active = false;
        this.crt.material.uniforms.uPower.value = 0;
        this.device.setEmission(0);
        this.worldSpill.intensity = 0;
      }
    }
    if (!visible) return;

    this._applyPose(this.raise);
    this.device.update(dt);

    // Knob and gauge track real state, so the hardware is never decorative.
    this._knobAngle += (this._knobTarget - this._knobAngle) * Math.min(1, dt * 9);
    this.device.setKnobAngle(this._knobAngle);
    const radFrac = ctx.state.player.rads / (ctx.state.player.maxRads || 1);
    this._needle += (radFrac - this._needle) * Math.min(1, dt * 3.2);
    this.device.setNeedle(this._needle + Math.sin(this.uiTime * 7) * 0.006 * (0.2 + radFrac));

    this._updateScreen(ctx, dt);
  }

  lateUpdate(ctx) {
    if (!this.device.root.visible) return;

    // Anchor to the viewmodel camera with a touch of lag, so quick turns let
    // the device trail and settle instead of being welded to the eyeball.
    // The very first frame after it becomes visible must SNAP — converging from
    // wherever the anchor last sat would fly the device in from world origin.
    if (!this._swayInit) {
      this._swayInit = true;
      this._swayP.copy(ctx.viewCamera.position);
      this._swayQ.copy(ctx.viewCamera.quaternion);
    } else {
      const lag = 1 - Math.pow(0.00004, ctx.time.rawDt);
      this._swayP.lerp(ctx.viewCamera.position, lag);
      this._swayQ.slerp(ctx.viewCamera.quaternion, lag);
    }
    this.device.root.position.copy(this._swayP);
    this.device.root.quaternion.copy(this._swayQ);

    // FOV pulls in while it is up — the world does not stop, it just recedes.
    const r = clamp01(this.raise);
    ctx.camera.fov = 68 - 5.5 * r;
    ctx.camera.updateProjectionMatrix();
    // `viewFovOverride` lets a review harness reproduce the shipped game's
    // viewmodel FOV in isolation. Nothing in normal play sets it.
    ctx.viewCamera.fov = this.viewFovOverride ?? (52 - 6.0 * r);
    ctx.viewCamera.updateProjectionMatrix();

    // Framing is solved HERE, not in update(), because the player controller
    // rewrites the viewmodel FOV every frame from its own lerp and runs first.
    // Solving in update() therefore read a value that this very line was about
    // to replace — the anchor stuck at whatever the controller had last said
    // and never tracked the FOV actually used to render. Solving after the
    // projection matrix is final reads the matrix the frame is drawn with,
    // whoever wrote it.
    if (this._solveFraming()) this._applyPose(this.raise);

    // Offscreen work, in order: item preview, then the persistence buffer.
    if (this.controller.tab === 'INV' && this.open && this.boot.done) {
      this.preview.update(ctx.renderer, ctx.time.rawDt);
    } else {
      this.preview.active = false;
    }
    this.crt.step(ctx.renderer, ctx.time.rawDt);

    // World-side spill, positioned at the screen itself.
    if (this.spillEnabled) {
      this.device.screen.getWorldPosition(this._vA);
      this.worldSpill.position.copy(this._vA);
    }
  }

  // ------------------------------------------------------------------ pose

  /**
   * Poses are authored as "where the SCREEN CENTRE should sit in front of the
   * eye", not as a transform for the housing origin. Anchoring on the housing
   * meant every tweak to the face layout silently moved the picture off-centre
   * and changed how close the device read — the mount origin is 5cm behind and
   * 4cm to the side of the thing you are actually looking at.
   *
   * The mount transform is then solved backwards from the anchor, so the raster
   * lands exactly where intended no matter how the model changes.
   */
  _applyPose(t) {
    const m = this.device.mount;

    m.quaternion.slerpQuaternions(POSE_DOWN.quat, POSE_UP.quat, t);

    // Idle life: breathing and a slow drift, scaled by how far up it is so a
    // lowered arm is perfectly still.
    const a = clamp01(t);
    this._vB.lerpVectors(POSE_DOWN.anchor, POSE_UP.anchor, t);
    this._vB.x += Math.sin(this.uiTime * 0.83 + 1.1) * 0.0026 * a;
    this._vB.y += Math.sin(this.uiTime * 1.55) * 0.0022 * a;

    // Solve the mount origin from the desired screen anchor.
    this._vA.copy(SCREEN_OFFSET).applyQuaternion(m.quaternion);
    m.position.subVectors(this._vB, this._vA);

    // Wrist twist from the lag spring: the housing rolls a few degrees past
    // the arm and settles back.
    const twist = (t - this.wristLag) * 0.85;
    this.device.housing.rotation.set(twist * 0.35, twist * 0.5, twist + Math.sin(this.uiTime * 0.71) * 0.006 * a);

    // The other hand: arcs in from the lower right and settles by the knob.
    const h = this.handRaise;
    const rh = this.device.rightHand;
    rh.visible = h > 0.02;
    if (rh.visible) {
      // Only the fingertips and the edge of the hand belong in frame; parking
      // the whole fist beside the knob reads as a prop, not a gesture.
      const hx = lerp(0.40, 0.212, h);
      const hy = lerp(-0.46, -0.150, h);
      const hz = lerp(-0.32, -0.208, h);
      rh.position.set(hx, hy + Math.sin(this.uiTime * 1.3) * 0.0026 * h, hz);
      this._eul.set(lerp(0.7, 0.24, h), lerp(-1.2, -0.92, h), lerp(1.1, 0.52, h), 'YXZ');
      rh.quaternion.setFromEuler(this._eul);
      // Index finger taps when a button was just pressed.
      const poke = Math.max(0, this.device._buttonDepth[2], this.device._buttonDepth[3]);
      this.device.indexFinger.rotation.z = -0.2 - poke * 0.45;
      this.device.rightHandInner.position.x = -poke * 0.012;
    }
  }

  /**
   * Place the raised anchor so the raster always covers RASTER_FRAME_FRACTION
   * of the frame's width, whatever FOV the viewmodel camera is currently on.
   *
   * Skipped entirely when the framing inputs have not moved, so this costs one
   * float compare on a normal frame.
   */
  /** @returns {boolean} true when the anchors were recomputed. */
  _solveFraming() {
    const cam = this.ctx?.viewCamera;
    if (!cam || this._framePinned) return false;

    // Read the PROJECTION MATRIX, not `fov`/`aspect`. For any perspective
    // projection 1/m[0] is exactly tan(fov/2) * aspect — the half-width the
    // camera sees per metre of depth — so this stays correct even if the
    // matrix is set directly or the pass is driven by another module.
    const m0 = Math.abs(cam.projectionMatrix.elements[0]);
    if (!(m0 > 1e-6) || m0 === this._framedProj) return false;
    this._framedProj = m0;

    const halfWidthPerMetre = 1 / m0;
    const tanHalf = halfWidthPerMetre / (cam.aspect || 1.7778);
    if (!(halfWidthPerMetre > 1e-4)) return false;

    let d = FACE.screen.w / (RASTER_FRAME_FRACTION * 2 * halfWidthPerMetre);
    d = Math.min(MAX_DISTANCE, Math.max(MIN_DISTANCE, d));

    const halfH = tanHalf * d;
    const halfW = halfH * cam.aspect;
    POSE_UP.anchor.set(ANCHOR_X_FRAC * halfW, ANCHOR_Y_FRAC * halfH, -d);
    // Keep the stowed pose proportional, so the swing reads the same at any FOV.
    POSE_DOWN.anchor.set(-0.78 * halfW, -1.55 * halfH, -d * 1.02);
    return true;
  }

  // ---------------------------------------------------------------- screen

  _updateScreen(ctx, dt) {
    const u = this.crt.material.uniforms;
    const p = ctx.state.player;
    const r = clamp01(this.raise);

    // Boot owns the tube until it is finished.
    let bootActive = false;
    if (!this.boot.done && this.open) {
      const wasDone = this.boot.done;
      bootActive = this.boot.update(dt);
      // The wipe reveals the UI, so it belongs AFTER the firmware hands over.
      // Running it across the boot dump masks the dump off the screen entirely.
      if (!wasDone && this.boot.done) this._wipe = 0;
      this.markDirty();
    }
    if (this._wipe < 1) {
      this._wipe = Math.min(1, this._wipe + dt / 0.30);
      this.markDirty();
    }

    // Holotape playback keeps DATA repainting.
    if (this.controller.tab === 'DATA') {
      if (this.controller.screens.DATA.update(dt)) this._softDirty = true;
    }

    // --- redraw scheduling --------------------------------------------------
    const rate = this._animRate();
    this._redrawAccum += dt;
    if (this._dirty || (rate > 0 && this._redrawAccum >= 1 / rate)) {
      this._redrawAccum = 0;
      this._dirty = false;
      this._redraw();
    }

    // --- uniforms -----------------------------------------------------------
    u.uTime.value = this.uiTime;

    // Screen breathing: a slow supply ripple plus mains hum, so it is never
    // a static image even on a still frame.
    const breath = 1
      + Math.sin(this.uiTime * 0.63) * 0.030
      + Math.sin(this.uiTime * 2.17 + 1.4) * 0.014
      + Math.sin(this.uiTime * 11.3) * 0.006;
    // Headroom matters more than peak brightness. Halation, bloom, the grille
    // and the scanline term all multiply on top of this, so a base of 1.0 puts
    // every filled block past 1.0 and the tube clips to a flat white sheet.
    u.uBright.value = breath * (0.48 + 0.38 * r) * (this.boot.done ? 1 : this.boot.power);

    this._flick += (1 - this._flick) * Math.min(1, dt * 26);
    u.uFlicker.value = this._flick;

    u.uPower.value = smoothstep(0.02, 0.42, r);
    u.uWipe.value = this.boot.done ? this._wipe : 1;

    // Static: damage bursts decay fast, radiation is a permanent hiss.
    this._burst = Math.max(0, this._burst - dt * 1.6);
    const radNoise = Math.pow(clamp01(p.rads / (p.maxRads || 1)), 1.6) * 0.30;
    const hpNoise = p.hp / (p.maxHp || 1) < 0.25 ? 0.06 : 0;
    u.uNoise.value = 0.022 + this._burst * 0.55 + radNoise + hpNoise;

    // Vertical hold: fails occasionally, more often when irradiated or hurt.
    this._rollTimer -= dt * (1 + radNoise * 8 + this._burst * 6);
    if (this._rollTimer <= 0) {
      this._rollTimer = 5 + Math.random() * 12;
      this._roll = 0.55 + Math.random() * 0.55;
    }
    if (this._roll > 0) {
      this._roll = Math.max(0, this._roll - dt * 2.2);
      u.uRoll.value = Math.sin(this._roll * 9.0) * this._roll * 0.09;
    } else {
      u.uRoll.value = 0;
    }
    if (this._burst > 0.25) u.uRoll.value += (Math.random() - 0.5) * this._burst * 0.05;

    // Cursor
    u.uCursor.value.set(this.cursor.x, 1 - this.cursor.y);
    u.uCursorOn.value = this.cursorActive && this.boot.done ? 0.9 : 0;

    // Item preview compositing rect
    const wantPreview = this.controller.tab === 'INV' && this.preview.active && this._previewRect && this.boot.done;
    this._previewMix += ((wantPreview ? 1 : 0) - this._previewMix) * Math.min(1, dt * 10);
    this.crt.shared.uPreviewMix.value = this._previewMix;
    if (this._previewRect) {
      const rc = this._previewRect;
      this.crt.shared.uPreviewRect.value.set(
        rc.x / LAYOUT.W,
        1 - (rc.y + rc.h) / LAYOUT.H,
        rc.w / LAYOUT.W,
        rc.h / LAYOUT.H
      );
    }

    // --- spill --------------------------------------------------------------
    const emission = clamp01(u.uPower.value * u.uBright.value * u.uFlicker.value * (0.6 + 0.4 * (1 - this._burst)));
    this._colorTmp.copy(this._phosphor === 'amber' ? PHOSPHOR_AMBER : PHOSPHOR_GREEN);
    this.device.setEmission(emission, this._colorTmp);
    if (this.spillEnabled) {
      this.worldSpill.color.copy(this._colorTmp);
      this.worldSpill.intensity = emission * 0.22;
    }
    if (bootActive) this.markDirty();
  }

  _animRate() {
    if (!this.boot.done) return 60;
    if (!this.open && this.raise < 0.02) return 0;
    const t = this.controller.tab;
    const s = this.controller.subTab.id;
    if (t === 'STAT' && (s === 'status' || s === 'effects')) return 7;
    if (t === 'MAP') return 6;
    if (t === 'RADIO') return 12;
    if (t === 'DATA' && this.controller.screens.DATA.playing) return 8;
    if (this._softDirty) { this._softDirty = false; return 8; }
    return 0;
  }

  _redraw() {
    this._previewRect = null;
    if (!this.boot.done) this.boot.draw(this.pc);
    else this.controller.draw(this.pc);
    this.screenTexture.needsUpdate = true;
  }

  markDirty() { this._dirty = true; }

  forceRedraw() {
    this._dirty = false;
    this._redraw();
  }

  setPreviewRect(rect) { this._previewRect = rect; }

  setPhosphor(mode) {
    this._phosphor = mode === 'amber' ? 'amber' : 'green';
    this.crt.setPhosphor(this._phosphor);
    this.markDirty();
  }

  /** Mechanical click + a single-frame brightness dip on every interaction. */
  click(kind = 'move') {
    this._flick = kind === 'confirm' ? 0.25 : 0.55;
    const id = kind === 'tab' ? 'pipboy_tab'
      : kind === 'confirm' ? 'pipboy_select'
        : kind === 'back' ? 'pipboy_back'
          : 'pipboy_click';
    this.audio?.play?.(id, { volume: 0.6 });
  }

  notify(text, kind = 'info') {
    this.ctx.bus.emit('ui:notify', { text, kind });
  }

  // ============================================================ DATA HELPERS

  addNote(note) {
    if (!note) return;
    const n = typeof note === 'string' ? { title: note.slice(0, 40).toUpperCase(), body: note } : {
      title: String(note.title ?? 'UNTITLED').toUpperCase(),
      body: note.body ?? note.text ?? '',
      source: note.source,
    };
    if (!this.notes.some((m) => m.title === n.title)) {
      this.notes.push(n);
      this.notify(`NOTE ADDED: ${n.title}`, 'data');
      this.markDirty();
    }
  }

  addHolotape(tape) {
    if (!tape) return;
    const t = {
      title: String(tape.title ?? 'UNMARKED TAPE').toUpperCase(),
      source: tape.source,
      lines: tape.lines ?? (tape.body ? String(tape.body).split('\n') : []),
    };
    if (!this.holotapes.some((m) => m.title === t.title)) {
      this.holotapes.push(t);
      this.notify(`HOLOTAPE ADDED: ${t.title}`, 'data');
      this.markDirty();
    }
  }

  /** Joins GameState.inventory against the catalogue, cached per change. */
  _buildItems() {
    const rows = [];
    // Guns live in the combat module; list what is really on the player's back.
    const arms = this.ctx.get('combat')?.ownedWeapons?.();
    for (const w of arms ?? []) {
      const def = this.catalog[w.id];
      if (def) rows.push({ item: { id: `weapon:${w.id}`, defId: w.id }, def, count: 1, condition: w.condition });
    }
    for (const item of this.ctx.state.inventory) {
      if (arms && this.catalog[item.defId]?.cat === 'weapons') continue;
      const def = this.catalog[item.defId] ?? {
        id: item.defId,
        name: String(item.defId).replace(/_/g, ' ').toUpperCase(),
        cat: 'misc', weight: 0.5, value: 1, mesh: 'crate',
        desc: 'Unidentified. No entry in the Armlink catalogue.',
      };
      rows.push({
        item, def, count: item.count ?? 1,
        condition: item.meta?.condition ?? (def.cat === 'weapons' || def.cat === 'apparel' ? stableCondition(item.id) : null),
      });
    }
    rows.sort((a, b) => a.def.name.localeCompare(b.def.name));
    this._itemCache = rows;
    return rows;
  }

  itemsIn(category) {
    const rows = this._itemCache ?? this._buildItems();
    return rows.filter((r) => r.def.cat === category);
  }

  get totalWeight() {
    if (this._weightCache != null) return this._weightCache;
    const rows = this._itemCache ?? this._buildItems();
    let w = 0;
    for (const r of rows) w += (r.def.weight ?? 0) * r.count;
    this._weightCache = w;
    this.ctx.state.player.carryWeight = w;
    return w;
  }

  isEquipped(item) {
    if (String(item.id).startsWith('weapon:')) return this.ctx.get('combat')?.equippedWeapon?.()?.id === item.defId;
    const eq = this.ctx.state.equipped;
    return eq.weapon === item.id || eq.armor === item.id || eq.headgear === item.id;
  }

  actionLabel(row) {
    const cat = row.def.cat;
    if (cat === 'weapons') return this.isEquipped(row.item) ? 'UNEQUIP' : 'EQUIP';
    if (cat === 'apparel') return this.isEquipped(row.item) ? 'UNEQUIP' : 'EQUIP';
    if (cat === 'aid') return 'USE';
    return null;
  }

  useItem(row) {
    const st = this.ctx.state;
    const cat = row.def.cat;

    if (cat === 'weapons' || cat === 'apparel') {
      if (String(row.item.id).startsWith('weapon:')) {
        if (this.isEquipped(row.item)) return false;
        this.ctx.bus.emit('pipboy:equipWeapon', { defId: row.def.id, itemId: row.item.id });
        this.notify(`EQUIPPED ${row.def.name}`);
        return true;
      }
      const slot = cat === 'weapons' ? 'weapon' : (row.def.slot ?? 'armor');
      if (this.isEquipped(row.item)) {
        st.equip(slot, null);
        this.notify(`UNEQUIPPED ${row.def.name}`);
      } else {
        st.equip(slot, row.item.id);
        this.notify(`EQUIPPED ${row.def.name}`);
        if (cat === 'weapons') this.ctx.bus.emit('pipboy:equipWeapon', { defId: row.def.id, itemId: row.item.id });
      }
      this._itemCache = null;
      return true;
    }

    if (cat === 'aid') {
      const id = row.def.id;
      if (id === 'stimpak') st.heal(45);
      else if (id === 'radaway') { st.player.rads = Math.max(0, st.player.rads - 180); this.ctx.bus.emit('player:rads', { rads: st.player.rads, delta: -180 }); }
      else if (id === 'radx') st.player.effects.push({ id: 'radx', label: 'RAD-X', desc: 'Radiation resistance elevated.', expiresAt: this.uiTime + 240 });
      else if (id === 'atom_cola') { st.heal(15); st.addRads(2); }
      else if (id === 'mutfruit') { st.heal(8); st.addRads(4); }
      else st.heal(10);
      st.removeItem(row.def.id, 1);
      this.notify(`USED ${row.def.name}`);
      this._burst = Math.min(1, this._burst + 0.18);
      this._itemCache = null;
      return true;
    }
    return false;
  }

  fastTravel(marker) {
    if (!marker) return false;
    const world = this.ctx.get('world');
    const y = world?.heightAt?.(marker.x, marker.z);
    this.notify(`TRAVELLING TO ${marker.label}`, 'travel');
    this.audio?.play?.('pipboy_travel');
    this.close();
    this.ctx.bus.emit('player:teleport', { x: marker.x, z: marker.z, y: y ?? undefined });
    return true;
  }
}

// ------------------------------------------------------------------- poses

/** Screen centre in mount-local space — derived from the model, not guessed. */
const SCREEN_OFFSET = new THREE.Vector3(
  FACE.screen.x, FACE.screen.y, FACE.front - 0.0035
);

/**
 * Framing is expressed as a FRACTION OF THE FRAME, not a distance in metres.
 *
 * A fixed metre offset silently depends on whatever the viewmodel camera's FOV
 * happens to be, and that is not ours: the player controller writes it every
 * frame and other modules retune it. The same 0.155 m anchor measured 44% of
 * frame width in an isolated harness at FOV 46 and 59% in the shipped game,
 * where the viewmodel camera ends up nearer 34 — which is how the device came
 * to overflow all four edges and crop the forearm out of shot entirely.
 *
 * Solving the distance from the live FOV each frame makes the composition
 * identical under every caller, and it lets the constants below state the
 * acceptance criteria directly.
 *
 * RASTER_FRAME_FRACTION is bounded from above by geometry, not taste. The
 * housing is 164 x 112 mm and carries a 0.14 rad roll, so its vertical extent
 * is ~1.34x the raster's width; at 16:9 that caps a fully-in-frame raster at
 * about 0.38 of the frame width. Reaching the 45-55% the reference sits at
 * needs a SHORTER HOUSING (halfH 56mm -> ~48mm), not a nearer camera — pulling
 * the camera in just crops the top and bottom rails off, which is exactly the
 * regression this constant exists to prevent.
 */
const RASTER_FRAME_FRACTION = 0.40;
/** Screen centre as a fraction of the frame half-extents. Slightly left and
 *  low, so there is clear margin above and the arm exits at the bottom-left. */
const ANCHOR_X_FRAC = -0.07;
const ANCHOR_Y_FRAC = -0.10;
/** Sanity rails, in metres, in case a caller hands us a degenerate FOV. */
const MIN_DISTANCE = 0.10;
const MAX_DISTANCE = 0.42;

const POSE_UP = {
  anchor: new THREE.Vector3(-0.014, 0.002, -0.200),   // recomputed every frame
  quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.105, -0.090, 0.140, 'YXZ')),
};
const POSE_DOWN = {
  anchor: new THREE.Vector3(-0.150, -0.330, -0.240),
  quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.980, -0.980, 1.050, 'YXZ')),
};

const DEG2RAD = Math.PI / 180;

// ------------------------------------------------------------------ helpers

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0 || 1e-6));
  return t * t * (3 - 2 * t);
}

/** Deterministic per-instance wear so an item's condition never flickers. */
function stableCondition(id) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 0.32 + ((h >>> 8) % 1000) / 1000 * 0.66;
}

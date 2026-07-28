import { el, clamp, clamp01, replay, approach } from './dom.js';

/**
 * Dynamic crosshair, hitmarkers, kill confirmation and floating damage.
 *
 * Spread is taken from COMBAT (`currentSpread()`), projected through the actual
 * camera FOV into screen pixels so the blades sit exactly where a bullet could
 * land — then blended with the HUD's own movement/fire kick so it still
 * animates convincingly when COMBAT is not online yet.
 *
 * The whole thing is four `<u>` blades plus a dot; one CSS transform each per
 * frame, no layout reads.
 */

const KIND_CLASS = { crit: 'crit', head: 'head', kill: 'kill' };

export class Crosshair {
  constructor(parent, ctx) {
    this.ctx = ctx;

    this.root = el('div', 'atf-cross', parent);
    this.blades = {
      up: el('u', 'v', this.root),
      down: el('u', 'v', this.root),
      left: el('u', 'h', this.root),
      right: el('u', 'h', this.root),
    };
    el('div', 'dot', this.root);

    this.hit = el('div', 'atf-hitmk', parent);
    for (let i = 0; i < 4; i++) {
      const u = el('u', null, this.hit);
      const a = 45 + i * 90;
      u.style.transform = `rotate(${a}deg) translateX(${5}px)`;
    }
    this.killTag = el('div', 'atf-killtag', parent, 'TARGET DOWN');

    // Pool of floating damage numbers — allocated once, reused forever.
    this.dmgPool = [];
    for (let i = 0; i < 8; i++) {
      const n = el('div', 'atf-dmgnum', parent);
      n.style.display = 'none';
      this.dmgPool.push({ node: n, until: 0, x: 0, y: 0, vy: 0 });
    }
    this._dmgNext = 0;
    this.showDamageNumbers = true;

    this.u = 8;
    this.blade = 12;
    this._spread = 8;
    this._kick = 0;
    this._state = 'default';
    this._visible = true;
    this._lastPx = -1;
    this._hitTimer = 0;

    this._offs = [
      ctx.bus.on('combat:fire', () => { this._kick += 5.5; }),
      ctx.bus.on('combat:hit', (p) => this.onHit(p)),
      ctx.bus.on('combat:kill', () => this.onKill()),
    ];
  }

  /** Called from Hud.resize() so nothing here ever reads computed style. */
  setMetrics(bladePx, u) {
    this.u = u;
    this.blade = bladePx;
    this._lastPx = -1;
  }

  setState(state) {
    this._state = state ?? 'default';
    this.root.classList.toggle('interact', this._state === 'interact');
  }

  onHit(p) {
    const head = p?.limb === 'head';
    const crit = !!p?.crit;
    const kind = head ? 'head' : crit ? 'crit' : '';
    this.hit.className = `atf-hitmk${kind ? ' ' + kind : ''}`;
    replay(this.hit, 'on');
    if (this.showDamageNumbers && p?.damage > 0) this._spawnDamage(Math.round(p.damage), crit || head);
  }

  onKill() {
    this.hit.className = 'atf-hitmk kill';
    replay(this.hit, 'on');
    replay(this.killTag, 'on');
  }

  _spawnDamage(amount, big) {
    const slot = this.dmgPool[this._dmgNext];
    this._dmgNext = (this._dmgNext + 1) % this.dmgPool.length;
    const u = this.u;
    slot.x = (Math.random() - 0.5) * u * 9 + u * 3;
    slot.y = (Math.random() - 0.5) * u * 5 - u * 2;
    slot.vy = -u * 3.6;
    slot.until = 1.05;
    slot.node.className = `atf-dmgnum${big ? ' crit' : ''}`;
    slot.node.textContent = big ? `${amount}!` : String(amount);
    slot.node.style.display = '';
    slot.node.style.opacity = '1';
    slot.node.style.transform = `translate3d(${slot.x.toFixed(1)}px,${slot.y.toFixed(1)}px,0)`;
  }

  update(ctx, now, dt) {
    // ---- visibility -----------------------------------------------------
    const aiming = !!ctx.get('player')?.isAiming;
    const hidden = !this._visible || aiming || this._state === 'hidden' || this._state === 'ads';
    if (hidden !== this._hidden) {
      this._hidden = hidden;
      this.root.classList.toggle('off', hidden);
    }

    // ---- spread ---------------------------------------------------------
    this._kick = Math.max(0, this._kick - dt * 16);

    let px = 0;
    // COMBAT.currentSpread() is the half-angle of the cone in radians
    // (CONTRACTS.md §4). Project it through the live camera FOV so the blades
    // sit exactly where a round could actually land.
    const rad = ctx.get('combat')?.currentSpread?.();
    if (Number.isFinite(rad) && rad > 0) {
      const h = ctx.renderer.domElement.clientHeight || 720;
      const halfFov = (ctx.camera.fov * Math.PI) / 360;
      px = (h * 0.5 * Math.tan(rad)) / Math.max(1e-4, Math.tan(halfFov));
    } else {
      // No combat module: derive a believable cone from stance and motion.
      const pl = ctx.get('player');
      const speed = pl?.speed ?? 0;
      const base = pl?.isCrouching ? 5 : 9;
      px = base + clamp(speed, 0, 8) * 2.4;
    }
    px += this._kick * 2.2;
    px = clamp(px, 3, 130);

    this._spread = approach(this._spread, px, 18, dt);
    const s = Math.round(this._spread * 2) / 2;
    if (s !== this._lastPx) {
      this._lastPx = s;
      const b = this.blade;
      this.blades.up.style.transform = `translate3d(0,${(-s - b).toFixed(1)}px,0)`;
      this.blades.down.style.transform = `translate3d(0,${s.toFixed(1)}px,0)`;
      this.blades.left.style.transform = `translate3d(${(-s - b).toFixed(1)}px,0,0)`;
      this.blades.right.style.transform = `translate3d(${s.toFixed(1)}px,0,0)`;
    }

    // ---- floating damage ------------------------------------------------
    for (let i = 0; i < this.dmgPool.length; i++) {
      const d = this.dmgPool[i];
      if (d.until <= 0) continue;
      d.until -= dt;
      if (d.until <= 0) { d.node.style.display = 'none'; continue; }
      d.y += d.vy * dt;
      d.vy += 26 * dt;
      d.node.style.transform = `translate3d(${d.x.toFixed(1)}px,${d.y.toFixed(1)}px,0)`;
      d.node.style.opacity = clamp01(d.until * 1.6).toFixed(2);
    }
  }

  setVisible(v) { this._visible = v; }

  dispose() {
    for (const off of this._offs) off?.();
  }
}

import { installStyles } from '../ui/styles.js';
import { applyEffects } from '../engine/Effects.js';
import { sfx } from '../ui/sfx.js';

/**
 * Bobby-pin lockpicking. Same interaction family as the terminal, so it lives
 * beside it.
 *
 * The pin sets an angle, torque turns the cylinder, and the cylinder only turns
 * as far as the pin's angle deserves. Hold torque past that point and the pin
 * shakes, then snaps. `skills.lockpick` widens the sweet spot rather than
 * automating anything — the lock never picks itself, it just stops being a
 * needle in a field of needles.
 *
 * Lock definition:
 *   { id, label, difficulty: 'veryEasy'|'easy'|'average'|'hard'|'veryHard',
 *     onOpen: Effect|Effect[], xp, prompt }
 */

const LEVELS = {
  veryEasy: { label: 'VERY EASY', req: 0,  arc: 30, xp: 15 },
  easy:     { label: 'EASY',      req: 15, arc: 21, xp: 25 },
  average:  { label: 'AVERAGE',   req: 35, arc: 14, xp: 40 },
  hard:     { label: 'HARD',      req: 55, arc: 9,  xp: 60 },
  veryHard: { label: 'VERY HARD', req: 75, arc: 5.5, xp: 90 },
};

const DEG = Math.PI / 180;

export class LockpickMinigame {
  constructor(module) {
    this.module = module;
    this.ctx = module.ctx;
    installStyles();

    this.root = document.createElement('div');
    this.root.className = 'af-dlg-modal';
    this.root.innerHTML = `
      <div class="af-term-bg"></div>
      <div class="af-lock-stage af-scan af-vig"><canvas width="720" height="720"></canvas></div>
      <div class="af-lock-hud"></div>`;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('canvas');
    this.g = this.canvas.getContext('2d');
    this.$hud = this.root.querySelector('.af-lock-hud');

    this.open = false;
    this.def = null;
    this._onKey = (e) => this._key(e);
    this._onUp = (e) => { if (e.key === ' ') this.torque = false; };
    this._onMove = (e) => this._mouse(e);
    this._onDown = () => { this.torque = true; };
    this._onMouseUp = () => { this.torque = false; };
  }

  isOpen() { return this.open; }

  start(def) {
    if (this.open) return false;
    const lvl = LEVELS[def.difficulty ?? 'easy'] ?? LEVELS.easy;
    const skill = this.ctx.state.player.skills.lockpick ?? 0;
    this.def = def;
    this.level = lvl;

    if (skill < lvl.req) {
      this.ctx.bus.emit('ui:notify', { text: `Requires Lockpick ${lvl.req} — you have ${skill}`, kind: 'bad' });
      sfx(this.ctx, 'deny');
      return false;
    }
    if (this.ctx.state.countItem('bobbypin') <= 0) {
      // Nobody enjoys a locked door and no pins. Two on the house, once.
      if (!this.ctx.state.hasFlag('lockpick.charity')) {
        this.ctx.state.setFlag('lockpick.charity');
        this.ctx.state.addItem('bobbypin', 3);
        this.ctx.bus.emit('ui:notify', { text: 'Found 3 bobby pins in a coat pocket', kind: 'loot' });
      } else {
        this.ctx.bus.emit('ui:notify', { text: 'No bobby pins.', kind: 'bad' });
        sfx(this.ctx, 'deny');
        return false;
      }
    }

    this.open = true;
    this.root.classList.add('open');
    // Skill widens the window; the arc is the half-width in degrees.
    this.tol = lvl.arc * (0.55 + (skill / 100) * 1.35);
    this.sweet = (Math.random() * 2 - 1) * 82;
    this.pin = 0;
    this.cylinder = 0;
    this.torque = false;
    this.stress = 0;
    this.shake = 0;
    this.result = null;
    this.resultT = 0;

    window.addEventListener('keydown', this._onKey, true);
    window.addEventListener('keyup', this._onUp, true);
    this.canvas.addEventListener('mousemove', this._onMove);
    this.canvas.addEventListener('mousedown', this._onDown);
    window.addEventListener('mouseup', this._onMouseUp);
    sfx(this.ctx, 'boot');
    this.ctx.bus.emit('lock:opened', { id: def.id });
    return true;
  }

  close() {
    if (!this.open) return;
    this.open = false;
    this.root.classList.remove('open');
    window.removeEventListener('keydown', this._onKey, true);
    window.removeEventListener('keyup', this._onUp, true);
    this.canvas.removeEventListener('mousemove', this._onMove);
    this.canvas.removeEventListener('mousedown', this._onDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    const id = this.def?.id;
    this.def = null;
    this.module.onLockClosed?.(id);
  }

  _mouse(e) {
    const r = this.canvas.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    // Above the cylinder the pin tracks the pointer's bearing; below it just
    // tracks horizontally, so the control never flips behind your hand.
    this.pin = clamp(y < 0 ? Math.atan2(x, -y) / DEG : x * 180, -90, 90);
  }

  _key(e) {
    if (!this.open) return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { this.close(); return; }
    if (e.key === ' ') { this.torque = true; return; }
    const step = e.shiftKey ? 0.6 : 3.2;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') this.pin = clamp(this.pin - step, -90, 90);
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') this.pin = clamp(this.pin + step, -90, 90);
  }

  /** How far the cylinder will turn, in degrees, for the current pin angle. */
  _ceiling() {
    const d = Math.abs(this.pin - this.sweet);
    if (d <= this.tol) return 90;
    const t = 1 - (d - this.tol) / (110 - this.tol);
    return Math.max(0, t * t) * 78;
  }

  update(rawDt) {
    if (!this.open) return;
    const dt = Math.min(rawDt, 0.05);

    if (this.result) {
      this.resultT -= dt;
      if (this.resultT <= 0) {
        if (this.result === 'open') this.close();
        else this.result = null;
      }
    } else {
      const ceil = this._ceiling();
      const target = this.torque ? ceil : 0;
      const rate = this.torque ? 260 : 420;
      this.cylinder += clamp(target - this.cylinder, -rate * dt, rate * dt);

      if (this.torque && this.cylinder >= ceil - 0.6) {
        if (ceil >= 90) {
          this._succeed();
        } else {
          this.stress += dt * (0.55 + (1 - ceil / 90) * 1.5);
          this.shake = Math.min(1, this.stress / 1.15);
          if (this.stress >= 1.15) this._breakPin();
        }
      } else {
        this.stress = Math.max(0, this.stress - dt * 1.6);
        this.shake *= Math.pow(0.02, dt);
      }
    }
    this._draw();
    this._hud();
  }

  _succeed() {
    this.result = 'open';
    this.resultT = 0.85;
    this.cylinder = 90;
    const s = this.ctx.state;
    s.stats.locksPicked += 1;
    s.setFlag(`lock.${this.def.id}.opened`);
    s.awardXp(this.def.xp ?? this.level.xp, `picked ${this.def.label ?? 'a lock'}`);
    sfx(this.ctx, 'unlock');
    this.ctx.bus.emit('lock:picked', { id: this.def.id });
    this.ctx.bus.emit('ui:notify', { text: `${this.def.label ?? 'Lock'} — opened`, kind: 'good' });
    if (this.def.onOpen) {
      applyEffects(this.def.onOpen, {
        state: s, ctx: this.ctx, quests: this.module.questEngine,
        npc: null, memory: null, module: this.module,
      });
    }
  }

  _breakPin() {
    this.ctx.state.removeItem('bobbypin', 1);
    this.stress = 0;
    this.cylinder = 0;
    this.shake = 1;
    this.result = 'broke';
    this.resultT = 0.7;
    this.torque = false;
    sfx(this.ctx, 'deny', { volume: 1.1 });
    if (this.ctx.state.countItem('bobbypin') <= 0) {
      this.ctx.bus.emit('ui:notify', { text: 'Out of bobby pins.', kind: 'bad' });
      setTimeout(() => this.close(), 620);
    }
  }

  // -------------------------------------------------------------------- draw

  _draw() {
    const g = this.g;
    const W = this.canvas.width, H = this.canvas.height;
    const cx = W / 2, cy = H / 2 + 30;
    const jitter = this.shake * 6;
    g.clearRect(0, 0, W, H);

    g.save();
    g.translate(cx + (Math.random() - 0.5) * jitter, cy + (Math.random() - 0.5) * jitter);

    // face plate
    g.beginPath(); g.arc(0, 0, 250, 0, Math.PI * 2);
    const plate = g.createRadialGradient(-70, -90, 20, 0, 0, 260);
    plate.addColorStop(0, '#585349'); plate.addColorStop(0.65, '#3a372f'); plate.addColorStop(1, '#201e1a');
    g.fillStyle = plate; g.fill();
    g.lineWidth = 6; g.strokeStyle = '#6b6455'; g.stroke();

    // escutcheon screws
    g.fillStyle = '#7e7768';
    for (const a of [Math.PI * 0.25, Math.PI * 0.75, Math.PI * 1.25, Math.PI * 1.75]) {
      g.beginPath(); g.arc(Math.cos(a) * 210, Math.sin(a) * 210, 11, 0, Math.PI * 2); g.fill();
    }

    // cylinder
    g.save();
    g.rotate(this.cylinder * DEG);
    g.beginPath(); g.arc(0, 0, 152, 0, Math.PI * 2);
    const cyl = g.createRadialGradient(-50, -60, 10, 0, 0, 160);
    cyl.addColorStop(0, '#b39352'); cyl.addColorStop(0.6, '#8a6f3c'); cyl.addColorStop(1, '#4c3d21');
    g.fillStyle = cyl; g.fill();
    g.lineWidth = 4; g.strokeStyle = '#c9ab6b'; g.stroke();

    // keyway
    g.fillStyle = '#0d0c09';
    g.beginPath();
    g.moveTo(-17, -96); g.lineTo(17, -96); g.lineTo(17, 30);
    g.lineTo(40, 66); g.lineTo(-40, 66); g.lineTo(-17, 30);
    g.closePath(); g.fill();
    // wards
    g.fillStyle = '#2a2620';
    for (let i = 0; i < 4; i++) { g.fillRect(-17, -80 + i * 26, 12, 7); g.fillRect(5, -66 + i * 26, 12, 7); }
    g.restore();

    // Tension wrench: seated in the bottom of the keyway and turning with the
    // cylinder. Offset off centre and stopped short of the plate edge so it
    // reads as a tool in a lock rather than a line bisecting the whole dial.
    g.save();
    g.rotate(this.cylinder * DEG);
    g.strokeStyle = this.torque ? '#e8dcbc' : '#8e8778';
    g.lineWidth = 15; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(-14, 34);
    g.lineTo(-14, 150);
    g.lineTo(-64, 214);
    g.stroke();
    if (this.torque) {
      g.strokeStyle = 'rgba(255,240,200,0.28)';
      g.lineWidth = 26;
      g.beginPath(); g.moveTo(-14, 34); g.lineTo(-14, 150); g.stroke();
    }
    g.restore();

    // Bobby pin: tip inside the keyway, body bowing as the stress rises. It is
    // deliberately the brightest thing on screen — it's the one part you steer.
    g.save();
    g.rotate(this.pin * DEG);
    const tension = this.stress;
    g.shadowColor = 'rgba(0,0,0,0.75)';
    g.shadowBlur = 12;
    g.strokeStyle = tension > 0.6 ? '#fff0c8' : '#e6e0d0';
    g.lineWidth = 8; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(0, -34);
    g.bezierCurveTo(tension * 18, -120, -tension * 12, -180, 0, -258);
    g.stroke();
    g.lineWidth = 4.5; g.strokeStyle = '#a8a08c';
    g.beginPath();
    g.moveTo(9, -46);
    g.bezierCurveTo(9 + tension * 16, -120, 9 - tension * 10, -180, 9, -246);
    g.stroke();
    g.shadowBlur = 0;
    // the crimped loop at the top of a real bobby pin
    g.lineWidth = 5; g.strokeStyle = '#cfc7b4';
    g.beginPath(); g.arc(4.5, -262, 7, Math.PI, Math.PI * 2); g.stroke();
    g.restore();

    g.restore();

    if (this.result === 'open') {
      g.fillStyle = 'rgba(59,255,120,0.9)';
      g.font = 'bold 40px "Courier New", monospace';
      g.textAlign = 'center';
      g.fillText('UNLOCKED', cx, 84);
    } else if (this.result === 'broke') {
      g.fillStyle = 'rgba(255,74,68,0.92)';
      g.font = 'bold 34px "Courier New", monospace';
      g.textAlign = 'center';
      g.fillText('PIN BROKE', cx, 84);
    }
  }

  _hud() {
    const pins = this.ctx.state.countItem('bobbypin');
    const warn = this.stress > 0.6 ? ' <span class="warn">STRAINING</span>' : '';
    this.$hud.innerHTML =
      `${this.def?.label ?? 'LOCK'} — ${this.level.label} &nbsp;·&nbsp; BOBBY PINS: ${pins}${warn}<br>` +
      `MOUSE / A · D — POSITION PIN &nbsp;·&nbsp; HOLD SPACE OR LMB — TORQUE &nbsp;·&nbsp; ESC — BACK OFF`;
  }

  dispose() {
    window.removeEventListener('keydown', this._onKey, true);
    window.removeEventListener('keyup', this._onUp, true);
    window.removeEventListener('mouseup', this._onMouseUp);
    this.root.remove();
  }
}

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

/**
 * Pointer-lock FPS input. Modules read `input.action('fire')` rather than raw
 * key codes so rebinding stays in one table.
 */

const DEFAULT_BINDINGS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  jump: ['Space'],
  sprint: ['ShiftLeft', 'ShiftRight'],
  // Never bind Ctrl: Ctrl+W closes the browser tab, and the page cannot stop it.
  crouch: ['KeyC'],
  use: ['KeyE'],
  reload: ['KeyR'],
  pipboy: ['Tab'],
  vats: ['KeyQ'],
  flashlight: ['KeyF'],
  holster: ['KeyH'],
  melee: ['KeyV'],
  quickHeal: ['KeyZ'],
  journal: ['KeyJ'],
  map: ['KeyM'],

  // Weapon quick-slots. COMBAT was reading `keys.has('Digit1')` directly with
  // its own edge detection because these didn't exist; prefer `pressed('slot1')`.
  slot1: ['Digit1'],
  slot2: ['Digit2'],
  slot3: ['Digit3'],
  slot4: ['Digit4'],
  slot5: ['Digit5'],
  slot6: ['Digit6'],
  slot7: ['Digit7'],
  slot8: ['Digit8'],
  slot9: ['Digit9'],
};

export class Input {
  constructor(domElement, bus) {
    this.dom = domElement;
    this.bus = bus;
    this.bindings = { ...DEFAULT_BINDINGS };

    this.keys = new Set();
    this.mouse = { dx: 0, dy: 0, wheel: 0, left: false, right: false, middle: false };
    this.locked = false;
    this.sensitivity = 0.0020;
    this.invertY = false;
    this.enabled = true;

    /** Actions that fired this frame (edge-triggered). Cleared in endFrame(). */
    this._pressed = new Set();
    this._released = new Set();
    this._mousePressed = new Set();

    this._bind();
  }

  _bind() {
    const codeToActions = () => {
      const map = new Map();
      for (const [action, codes] of Object.entries(this.bindings)) {
        for (const code of codes) {
          if (!map.has(code)) map.set(code, []);
          map.get(code).push(action);
        }
      }
      return map;
    };
    this._codeMap = codeToActions();

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || (this.locked && (e.code === 'Space' || e.altKey))) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      for (const a of this._codeMap.get(e.code) ?? []) {
        this._pressed.add(a);
        this.bus.emit('input:action', { action: a, phase: 'down' });
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      for (const a of this._codeMap.get(e.code) ?? []) {
        this._released.add(a);
        this.bus.emit('input:action', { action: a, phase: 'up' });
      }
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.left = this.mouse.right = this.mouse.middle = false;
    });

    this.dom.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button === 0) { this.mouse.left = true; this._mousePressed.add('left'); }
      if (e.button === 2) { this.mouse.right = true; this._mousePressed.add('right'); }
      if (e.button === 1) { this.mouse.middle = true; this._mousePressed.add('middle'); }
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
      if (e.button === 1) this.mouse.middle = false;
    });
    this.dom.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (!this.locked || !this.enabled) return;
      this.mouse.dx += e.movementX ?? 0;
      this.mouse.dy += e.movementY ?? 0;
    });

    window.addEventListener('wheel', (e) => {
      if (!this.locked) return;
      this.mouse.wheel += Math.sign(e.deltaY);
    }, { passive: true });

    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.dom;
      this.bus.emit('input:pointerLock', { locked: this.locked });
    });
  }

  requestLock() {
    // Chrome refuses a re-lock for about a second after Esc, and headless or
    // embedded documents refuse outright. Both arrive as a rejected promise,
    // which is routine and must never surface as an error. Raw input first:
    // OS pointer acceleration makes a shooter impossible to build aim on.
    const dom = this.dom;
    const swallow = () => {};
    try {
      const p = dom.requestPointerLock?.({ unadjustedMovement: true });
      p?.catch?.((err) => {
        if (err?.name === 'NotSupportedError') dom.requestPointerLock?.()?.catch?.(swallow);
      });
    } catch { /* older signature */ }
  }

  exitLock() {
    document.exitPointerLock?.();
  }

  /** Continuous state — true while held. */
  action(name) {
    if (!this.enabled) return false;
    return (this.bindings[name] ?? []).some((c) => this.keys.has(c));
  }

  /** Edge state — true only on the frame the key went down. */
  pressed(name) {
    return this.enabled && this._pressed.has(name);
  }

  released(name) {
    return this.enabled && this._released.has(name);
  }

  mousePressed(button) {
    return this.enabled && this._mousePressed.has(button);
  }

  /** Axis helper: -1 / 0 / +1 per axis, already normalized for diagonals. */
  moveVector() {
    let x = (this.action('right') ? 1 : 0) - (this.action('left') ? 1 : 0);
    let z = (this.action('forward') ? 1 : 0) - (this.action('back') ? 1 : 0);
    const len = Math.hypot(x, z);
    if (len > 1) { x /= len; z /= len; }
    return { x, z };
  }

  /** Consumed by the player controller once per frame. */
  consumeLook() {
    const dx = this.mouse.dx * this.sensitivity;
    const dy = this.mouse.dy * this.sensitivity * (this.invertY ? -1 : 1);
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    return { dx, dy };
  }

  endFrame() {
    this._pressed.clear();
    this._released.clear();
    this._mousePressed.clear();
    this.mouse.wheel = 0;
  }
}

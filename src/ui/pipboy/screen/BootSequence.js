import { LAYOUT } from './Layout.js';

/**
 * First raise of the session runs the firmware.
 *
 * A terminal that is *instantly ready* reads as a web page. Two seconds of a
 * machine convincing itself it still works — RAM count, a copyright nobody has
 renewed since the bombs, a device inventory that scrolls faster than you can
 * read it — is what establishes that this is a computer strapped to your arm.
 *
 * Skippable on any key, because it is only charming the first time.
 */

const HEAD = [
  { t: 0.00, s: '*** VALCORP DYNAMICS UNIFIED OPERATING SYSTEM ***' },
  { t: 0.05, s: 'COPYRIGHT 2071-2077 VALCORP DYNAMICS' },
  { t: 0.10, s: '-SERVER 1-' },
  { t: 0.16, s: '' },
];

const DUMP = [
  'ARM-OS v7.1.0.8  BUILD 4429  REV C',
  'CPU  ......... RC-8801 @ 4.77 MC/S     [ OK ]',
  'CORE MEMORY .. 65536 WORD MAGNETIC     [ OK ]',
  'TAPE DECK .... HOLO-TRANSPORT MK II    [ OK ]',
  'CRT .......... 9CM MONOCHROME P31      [ OK ]',
  'DOSIMETER .... GEIGER-MULLER SEALED    [ OK ]',
  'RECEIVER ..... 87-109 MC/S SUPERHET    [ OK ]',
  'BIOMETRICS ... 6-POINT DERMAL ARRAY    [ OK ]',
  'CARTOGRAPHY .. INERTIAL + SURVEY ROM   [ OK ]',
  '',
  'LOADING SUBSCRIBER PROFILE...',
  'DECRYPTING VAULT REGISTRY...',
  'MOUNTING /DEV/HOLOTAPE0',
  'MOUNTING /DEV/CARTRIDGE',
  'CHECKING FILE SYSTEM ... 4 FILES, 0 ERRORS',
  'INITIALIZING R.O.B.C.O. TERMLINK ... OK',
  'CALIBRATING LIMB SENSORS ... OK',
  'SYNCHRONIZING CHRONOMETER ... OK',
  '',
  'ALL SUBSYSTEMS NOMINAL.',
];

export class BootSequence {
  constructor() {
    this.time = 0;
    this.duration = 2.15;
    this.done = false;
    this.memCount = 0;
  }

  reset() {
    this.time = 0;
    this.done = false;
    this.memCount = 0;
  }

  skip() {
    this.time = this.duration;
    this.done = true;
  }

  /** @returns {boolean} true while the boot still owns the screen */
  update(dt) {
    if (this.done) return false;
    this.time += dt;
    if (this.time >= this.duration) { this.done = true; return false; }
    return true;
  }

  get power() {
    // Tube strikes hot then settles — the flash a CRT gives when it wakes.
    if (this.time < 0.06) return this.time / 0.06;
    if (this.time < 0.16) return 1.6 - (this.time - 0.06) * 4.5;
    return 1;
  }

  draw(pc) {
    pc.clear();
    // Same curvature-safe inset as the rest of the UI — the tube's barrel term
    // pushes the outer ~8% off the visible raster.
    const x = LAYOUT.padX + 10;
    let y = 58;
    const t = this.time;

    for (const line of HEAD) {
      if (t < line.t) return;
      pc.text(line.s, x, y);
      y += 25;
    }

    // Memory count — the number that made every 1980s boot screen feel alive.
    if (t > 0.20) {
      const p = Math.min(1, (t - 0.20) / 0.55);
      const k = Math.floor(p * 65536 / 4) * 4;
      pc.text(`MEMORY CHECK  ${String(k).padStart(5)} KW`, x, y);
      if (p >= 1) pc.text('  OK', x + pc.measure(`MEMORY CHECK  ${String(k).padStart(5)} KW`), y);
      y += 25;
    }
    if (t > 0.78) {
      pc.text('', x, y); y += 12;
    }

    // Device dump, revealed a line at a time with a typing caret.
    if (t > 0.80) {
      const per = 0.052;
      const n = Math.floor((t - 0.80) / per);
      for (let i = 0; i < Math.min(n, DUMP.length); i++) {
        const full = DUMP[i];
        const partial = i === n - 1 ? full.slice(0, Math.floor(((t - 0.80) % per) / per * full.length) + 1) : full;
        pc.text(partial, x, y, { alpha: i === n - 1 ? 1 : 0.86 });
        if (i === n - 1 && (t * 8) % 1 > 0.4) {
          pc.fill(x + pc.measure(partial), y + 2, pc.charW, pc.charH - 4, 1);
        }
        y += 22;
        if (y > LAYOUT.footRuleY - 10) break;
      }
    }

    if (t > this.duration - 0.42) {
      pc.textCenter('ARMLINK 3000 MK IV', LAYOUT.W / 2, LAYOUT.footRuleY - 20, { scale: 2 });
      pc.textCenter('PERSONAL INFORMATION PROCESSOR', LAYOUT.W / 2, LAYOUT.footRuleY + 30, { alpha: 0.6 });
    }
  }
}

/**
 * ATOM ANDY — the company mascot on the condition screen.
 *
 * Designed away from the obvious reference on purpose. That character reads as
 * quiff + wink + thumbs-up + zipped jumpsuit; every one of those is avoided
 * here. ATOM ANDY is a stocky utilities man: peaked work cap, welding goggles
 * pushed up on the brim, walrus moustache, bib-and-brace coveralls with a
 * chest pocket and a tool loop, and the relentless optimism of a 1950s safety
 * poster drawn by someone who had never seen a rad burn. His two poses are a
 * two-finger salute off the cap brim and a hand-on-hip stance.
 *
 * He is drawn as stroked line-art in the phosphor intensity space rather than
 * blitted from a bitmap, so limbs can be dimmed, hatched and cracked to show
 * per-limb condition without needing a sprite per state.
 */

const W = 100;   // design-space width
const H = 172;   // design-space height

/** Limb hit regions in design space, used for hatching and leader lines. */
export const LIMB_BOXES = {
  head: { x: 28, y: 2, w: 44, h: 50, label: 'HEAD', side: 'left', ly: 20 },
  torso: { x: 30, y: 52, w: 40, h: 54, label: 'TORSO', side: 'right', ly: 98 },
  leftArm: { x: 6, y: 56, w: 26, h: 52, label: 'L ARM', side: 'left', ly: 82 },
  rightArm: { x: 68, y: 52, w: 26, h: 56, label: 'R ARM', side: 'right', ly: 54 },
  leftLeg: { x: 26, y: 106, w: 22, h: 64, label: 'L LEG', side: 'left', ly: 142 },
  rightLeg: { x: 52, y: 106, w: 22, h: 64, label: 'R LEG', side: 'right', ly: 142 },
};

export class Mascot {
  constructor() {
    this.pose = 0;
    this.blink = 0;
  }

  /**
   * @param {import('./PhosphorCanvas.js').PhosphorCanvas} pc
   * @param {number} px,py,pw,ph   destination box in screen px
   * @param {object} opts  { limbs, time, pose, hp }
   */
  draw(pc, px, py, pw, ph, { limbs = {}, time = 0, pose = 0, hurt = false } = {}) {
    const sx = pw / W;
    const sy = ph / H;
    const s = Math.min(sx, sy);
    const ox = px + (pw - W * s) * 0.5;
    const oy = py + (ph - H * s) * 0.5;

    // Idle motion: a slow breath plus a two-frame animation swap. Nothing on a
    // Armlink is ever perfectly still.
    const breath = Math.sin(time * 1.9) * 1.4;
    const swap = pose;
    const blinking = (time % 4.2) > 4.02;

    const P = (x, y) => [ox + x * s, oy + (y + breath) * s];
    const flat = (pts) => {
      const out = [];
      for (let i = 0; i < pts.length; i += 2) {
        const p = P(pts[i], pts[i + 1]);
        out.push(p[0], p[1]);
      }
      return out;
    };
    const lw = Math.max(1.6, 2.6 * s);
    const cond = (k) => (limbs[k] === undefined ? 1 : Math.max(0, Math.min(1, limbs[k])));
    const lvl = (k) => 0.22 + 0.78 * cond(k);

    // --------------------------------------------------------------- head
    // Deliberately NOT the obvious reference face. That character is defined by
    // a blond quiff, a clean grin, a wink and a thumbs-up. ATOM ANDY is defined
    // by a peaked work cap, welding goggles pushed up on the brim and a walrus
    // moustache, and he never gives a thumbs-up.
    const hl = lvl('head');
    const hx = 50, hy = 31;
    pc.circle(...P(hx, hy), 16.5 * s, { level: hl, width: lw });
    // Squared jaw — a stocky tradesman, not a cherub.
    pc.poly(flat([39, 42, 43, 47, 57, 47, 61, 42]), { level: hl, width: lw });
    pc.circle(...P(hx - 16.8, hy + 1), 3.2 * s, { level: hl, width: lw * 0.8 });
    pc.circle(...P(hx + 16.8, hy + 1), 3.2 * s, { level: hl, width: lw * 0.8 });

    // Peaked work cap: flat crown, banded, long brim.
    pc.poly(flat([34, 16, 35, 7, 42, 3, 58, 3, 65, 7, 66, 16]), { level: hl, width: lw, close: true });
    pc.poly(flat([32, 16, 68, 16]), { level: hl, width: lw });
    pc.poly(flat([27, 19, 73, 19, 70, 16, 30, 16]), { level: hl, width: lw, close: true });
    pc.poly(flat([44, 8, 56, 8]), { level: hl * 0.7, width: lw * 0.6 });

    // Welding goggles pushed up onto the brim — his signature.
    pc.circle(...P(41, 12), 5.2 * s, { level: hl, width: lw });
    pc.circle(...P(59, 12), 5.2 * s, { level: hl, width: lw });
    pc.poly(flat([46, 12, 54, 12]), { level: hl, width: lw * 0.9 });
    pc.poly(flat([35.8, 12, 30, 14]), { level: hl * 0.8, width: lw * 0.7 });
    pc.poly(flat([64.2, 12, 70, 14]), { level: hl * 0.8, width: lw * 0.7 });

    // Small creased eyes under heavy brows.
    if (blinking) {
      pc.poly(flat([41, 28, 47, 28]), { level: hl, width: lw });
      pc.poly(flat([53, 28, 59, 28]), { level: hl, width: lw });
    } else {
      pc.circle(...P(44, 28), 2.4 * s, { level: hl, width: lw * 0.8 });
      pc.circle(...P(56, 28), 2.4 * s, { level: hl, width: lw * 0.8 });
      pc.circle(...P(44.6, 28.4), 1.2 * s, { level: hl, fill: true });
      pc.circle(...P(56.6, 28.4), 1.2 * s, { level: hl, fill: true });
    }
    pc.poly(flat([39, 23, 48, 22]), { level: hl, width: lw });
    pc.poly(flat([52, 22, 61, 23]), { level: hl, width: lw });
    pc.circle(...P(50, 34), 3.2 * s, { level: hl, width: lw * 0.85 });

    // Walrus moustache, sweeping wide. Reads at a glance even when hatched.
    const mo = swap === 1 ? 1.6 : 0;
    pc.poly(flat([37, 37 - mo, 42, 36, 47, 38, 50, 37, 53, 38, 58, 36, 63, 37 - mo]), { level: hl, width: lw * 1.5 });
    pc.poly(flat([37, 37 - mo, 39, 41, 44, 40]), { level: hl, width: lw });
    pc.poly(flat([63, 37 - mo, 61, 41, 56, 40]), { level: hl, width: lw });
    // The smile lives under the moustache, so only its corners show.
    pc.poly(flat([44, 42, 50, 44.5, 56, 42]), { level: hl * 0.9, width: lw * 0.8 });

    // --------------------------------------------------------------- torso
    // Bib-and-brace coveralls with shoulder straps — not a zipped jumpsuit.
    const tl = lvl('torso');
    pc.poly(flat([50, 47, 50, 53]), { level: tl, width: lw });
    pc.poly(flat([
      33, 61, 37, 55, 44, 53, 50, 55, 56, 53, 63, 55, 67, 61,
      68, 92, 66, 104, 34, 104, 32, 92,
    ]), { level: tl, width: lw, close: true });
    pc.poly(flat([40, 66, 60, 66, 60, 90, 40, 90]), { level: tl, width: lw * 0.9, close: true });
    pc.poly(flat([40, 66, 42, 56]), { level: tl, width: lw });
    pc.poly(flat([60, 66, 58, 56]), { level: tl, width: lw });
    pc.fill(...P(38.5, 64.5), 4 * s, 4 * s, tl);
    pc.fill(...P(57.5, 64.5), 4 * s, 4 * s, tl);
    // Chest pocket with a folding rule sticking out of it.
    pc.poly(flat([44, 71, 55, 71, 55, 80, 44, 80]), { level: tl * 0.9, width: lw * 0.7, close: true });
    pc.poly(flat([52, 71, 52, 65]), { level: tl * 0.9, width: lw * 0.7 });
    pc.poly(flat([33, 95, 67, 95]), { level: tl, width: lw });
    pc.poly(flat([33, 102, 67, 102]), { level: tl, width: lw });
    pc.fill(...P(46, 95.5), 8 * s, 6.5 * s, tl);
    pc.arc(...P(64, 102), 5 * s, 0, Math.PI, { level: tl * 0.85, width: lw * 0.7 });

    // ----------------------------------------------------------------- arms
    // Viewer-right arm = character's LEFT arm.
    const la = lvl('leftArm');
    if (swap === 1) {
      // Two-finger salute off the cap brim. Not a wave, not a thumbs-up.
      pc.poly(flat([67, 61, 82, 55, 78, 34]), { level: la, width: lw * 1.6 });
      pc.poly(flat([78, 34, 72, 24]), { level: la, width: lw * 1.5 });
      pc.circle(...P(71, 22), 4.6 * s, { level: la, width: lw });
      pc.poly(flat([69, 18.5, 67.5, 14]), { level: la, width: lw });
      pc.poly(flat([73, 18, 72.5, 13.5]), { level: la, width: lw });
    } else {
      // Akimbo: knuckles on the hip, elbow out.
      pc.poly(flat([67, 61, 84, 72, 70, 92]), { level: la, width: lw * 1.6 });
      pc.circle(...P(68, 95), 5.4 * s, { level: la, width: lw });
      pc.poly(flat([64.5, 92.5, 67, 95]), { level: la * 0.7, width: lw * 0.55 });
    }
    pc.poly(flat([64, 57, 70, 57]), { level: la * 0.7, width: lw * 0.6 });

    // Viewer-left arm = character's RIGHT arm.
    const ra = lvl('rightArm');
    if (swap === 1) {
      // Holding a pipe wrench down at his side.
      pc.poly(flat([33, 61, 21, 76, 26, 95]), { level: ra, width: lw * 1.6 });
      pc.circle(...P(27, 99), 5.4 * s, { level: ra, width: lw });
      pc.poly(flat([27, 104, 27, 122]), { level: ra * 0.9, width: lw * 1.2 });
      pc.poly(flat([23, 104, 31, 104, 31, 98, 27, 98]), { level: ra * 0.9, width: lw * 0.8 });
    } else {
      pc.poly(flat([33, 61, 16, 72, 30, 92]), { level: ra, width: lw * 1.6 });
      pc.circle(...P(32, 95), 5.4 * s, { level: ra, width: lw });
    }
    pc.poly(flat([30, 57, 36, 57]), { level: ra * 0.7, width: lw * 0.6 });

    // ----------------------------------------------------------------- legs
    const ll = lvl('leftLeg');
    const rl = lvl('rightLeg');
    const limp = hurt ? 3 : 0;
    pc.poly(flat([38, 104, 36, 130, 34 + limp, 152]), { level: ll, width: lw * 1.9 });
    pc.poly(flat([62, 104, 64, 130, 66, 152]), { level: rl, width: lw * 1.9 });
    // Boots
    pc.poly(flat([29 + limp, 152, 41 + limp, 152, 42 + limp, 162, 27 + limp, 162]), { level: ll, width: lw, close: true });
    pc.poly(flat([59, 152, 71, 152, 73, 162, 58, 162]), { level: rl, width: lw, close: true });
    pc.poly(flat([27 + limp, 158, 42 + limp, 158]), { level: ll * 0.7, width: lw * 0.6 });
    pc.poly(flat([58, 158, 73, 158]), { level: rl * 0.7, width: lw * 0.6 });
    // Knee seams
    pc.poly(flat([32, 128, 40, 128]), { level: ll * 0.6, width: lw * 0.6 });
    pc.poly(flat([60, 128, 68, 128]), { level: rl * 0.6, width: lw * 0.6 });

    // ------------------------------------------------------- damage overlay
    for (const [key, box] of Object.entries(LIMB_BOXES)) {
      const c = cond(key);
      if (c >= 0.999) continue;
      const bx = ox + box.x * s;
      const by = oy + (box.y + breath) * s;
      const bw = box.w * s;
      const bh = box.h * s;
      if (c <= 0.001) {
        // Crippled: hatched block plus a jagged fracture, flashing.
        const on = (time * 2.6) % 1 > 0.35;
        if (on) {
          pc.hatch(bx, by, bw, bh, 0.55, 8);
          const cx = bx + bw * 0.5;
          pc.poly([
            cx - bw * 0.35, by + bh * 0.30, cx - bw * 0.06, by + bh * 0.42,
            cx - bw * 0.20, by + bh * 0.55, cx + bw * 0.18, by + bh * 0.70,
          ], { level: 1, width: lw * 1.2 });
        }
      } else if (c < 0.6) {
        pc.hatch(bx, by, bw, bh, 0.16 + (0.6 - c) * 0.5, 11);
      }
    }

    return { ox, oy, s };
  }
}

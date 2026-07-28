/**
 * Canvas-2D drawing primitives in the ATOMFALL CRT phosphor language.
 *
 * Everything V.A.T.S. draws goes through here so the overlay reads as one
 * cathode-ray tube: a single phosphor colour, chromatic fringe on every glyph
 * (the shadow mask is never perfectly converged), bloom halo on the hot
 * elements, hard bracket chrome instead of rounded boxes, and a scanline
 * pattern laid over the whole plate at the end.
 *
 * The V.A.T.S. phosphor is the cold blue-white the HUD switches to in
 * `.atf-hud.is-vats` — it has to sit *against* the amber-green world grade, not
 * inside it, or the numbers disappear into the plate.
 */

export const PHOS = '158, 232, 255';
export const PHOS_HOT = '#eafaff';
export const AMBER = '255, 176, 58';
export const RUBY = '255, 74, 68';
export const BONE = '217, 210, 190';

export const F_MONO = '"Consolas", "Andale Mono", "Lucida Console", "DejaVu Sans Mono", ui-monospace, monospace';
export const F_COND = '"Bahnschrift", "DIN Alternate", "Roboto Condensed", "Oswald", "Arial Narrow", "Franklin Gothic Medium", sans-serif';

export const phos = (a = 1) => `rgba(${PHOS}, ${a})`;
export const amber = (a = 1) => `rgba(${AMBER}, ${a})`;
export const ruby = (a = 1) => `rgba(${RUBY}, ${a})`;
export const bone = (a = 1) => `rgba(${BONE}, ${a})`;

/**
 * Phosphor text with the CRT's convergence error baked in.
 * `weight` 0 = dim label, 1 = normal, 2 = hot readout.
 */
export function text(g, str, x, y, o = {}) {
  const size = o.size ?? 13;
  const font = o.mono === false ? F_COND : F_MONO;
  const wght = o.bold ? '600 ' : '';
  g.font = `${wght}${size}px ${font}`;
  g.textAlign = o.align ?? 'left';
  g.textBaseline = o.baseline ?? 'alphabetic';
  try { g.letterSpacing = o.spacing ?? '0.10em'; } catch { /* older engines */ }

  const a = o.alpha ?? 1;
  if (o.glow) {
    g.save();
    g.shadowColor = o.glowColor ?? phos(0.85);
    g.shadowBlur = o.glow;
    g.fillStyle = o.color ?? phos(a);
    g.fillText(str, x, y);
    g.restore();
  }

  // Shadow-mask misconvergence: red trailing right, cyan trailing left.
  if (o.fringe !== false) {
    g.fillStyle = `rgba(255, 60, 96, ${0.30 * a})`;
    g.fillText(str, x + 0.7, y);
    g.fillStyle = `rgba(60, 200, 255, ${0.26 * a})`;
    g.fillText(str, x - 0.7, y);
  }
  g.fillStyle = o.color ?? phos(a);
  g.fillText(str, x, y);
  try { g.letterSpacing = '0px'; } catch { /* noop */ }
}

export function measure(g, str, size = 13, mono = true) {
  g.font = `${size}px ${mono ? F_MONO : F_COND}`;
  return g.measureText(str).width;
}

/** Four corner brackets. The single most Fallout piece of chrome there is. */
export function brackets(g, x, y, w, h, len, color, lw = 1.4, glow = 0) {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = lw;
  g.lineCap = 'butt';
  if (glow) { g.shadowColor = color; g.shadowBlur = glow; }
  const l = Math.min(len, w * 0.48, h * 0.48);
  g.beginPath();
  // top-left
  g.moveTo(x, y + l); g.lineTo(x, y); g.lineTo(x + l, y);
  // top-right
  g.moveTo(x + w - l, y); g.lineTo(x + w, y); g.lineTo(x + w, y + l);
  // bottom-right
  g.moveTo(x + w, y + h - l); g.lineTo(x + w, y + h); g.lineTo(x + w - l, y + h);
  // bottom-left
  g.moveTo(x + l, y + h); g.lineTo(x, y + h); g.lineTo(x, y + h - l);
  g.stroke();
  g.restore();
}

/** Dark instrument plate with a hairline phosphor edge. */
export function plate(g, x, y, w, h, o = {}) {
  g.save();
  g.fillStyle = o.fill ?? 'rgba(3, 9, 12, 0.62)';
  g.fillRect(x, y, w, h);
  g.strokeStyle = o.stroke ?? phos(0.24);
  g.lineWidth = 1;
  g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  g.restore();
}

/** Segmented block bar. Fallout bars are cells, never a smooth fill. */
export function segBar(g, x, y, w, h, ratio, count, o = {}) {
  const gap = o.gap ?? 2;
  const cw = (w - gap * (count - 1)) / count;
  const lit = Math.round(Math.max(0, Math.min(1, ratio)) * count);
  const preview = o.preview !== undefined ? Math.round(Math.max(0, Math.min(1, o.preview)) * count) : lit;
  const on = o.color ?? phos(1);
  const off = o.offColor ?? phos(0.10);
  const ghost = o.previewColor ?? amber(0.55);
  for (let i = 0; i < count; i++) {
    const cx = x + i * (cw + gap);
    if (i < preview) g.fillStyle = on;
    else if (i < lit) g.fillStyle = ghost;
    else g.fillStyle = off;
    g.fillRect(cx, y, cw, h);
    if (i < preview) {
      g.fillStyle = o.capColor ?? PHOS_HOT;
      g.fillRect(cx, y, cw, 1);
    }
  }
}

/** A horizontal rule that fades out at both ends. */
export function rule(g, x, y, w, color = phos(0.7)) {
  const grad = g.createLinearGradient(x, y, x + w, y);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.12, color);
  grad.addColorStop(0.88, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(x, y, w, 1);
}

/** Diagonal hatch, used for destroyed limbs. */
export function hatch(g, x, y, w, h, color, step = 4) {
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.strokeStyle = color;
  g.lineWidth = 1;
  g.beginPath();
  for (let i = -h; i < w; i += step) {
    g.moveTo(x + i, y + h);
    g.lineTo(x + i + h, y);
  }
  g.stroke();
  g.restore();
}

/** Dotted leader line from a marker out to a readout. */
export function leader(g, x0, y0, x1, y1, color) {
  g.save();
  g.strokeStyle = color;
  g.lineWidth = 1;
  g.setLineDash([3, 4]);
  g.beginPath();
  g.moveTo(x0, y0);
  g.lineTo(x1, y1);
  g.stroke();
  g.setLineDash([]);
  g.restore();
}

/** A tiny caret used as the "you are here" tick on meters. */
export function caret(g, x, y, size, color, down = true) {
  g.save();
  g.fillStyle = color;
  g.beginPath();
  if (down) {
    g.moveTo(x - size, y - size); g.lineTo(x + size, y - size); g.lineTo(x, y);
  } else {
    g.moveTo(x - size, y + size); g.lineTo(x + size, y + size); g.lineTo(x, y);
  }
  g.closePath();
  g.fill();
  g.restore();
}

let scanCanvas = null;
let scanScale = 0;
let scanPattern = null;

/**
 * Cached scanline tile, drawn over the whole overlay at the end. Both the tile
 * and the CanvasPattern are cached — this runs every repaint and neither should
 * allocate.
 */
export function scanlines(g, w, h, dpr) {
  if (!scanCanvas || scanScale !== dpr) {
    scanScale = dpr;
    scanPattern = null;
    const px = Math.max(2, Math.round(3 * dpr));
    scanCanvas = document.createElement('canvas');
    scanCanvas.width = 1;
    scanCanvas.height = px;
    const s = scanCanvas.getContext('2d');
    s.fillStyle = 'rgba(0,0,0,0.42)';
    s.fillRect(0, Math.floor(px / 2), 1, Math.ceil(px / 2));
  }
  if (!scanPattern) scanPattern = g.createPattern(scanCanvas, 'repeat');
  if (!scanPattern) return;
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 0.16;
  g.fillStyle = scanPattern;
  g.fillRect(0, 0, w * dpr, h * dpr);
  g.restore();
}

let vigGrad = null;
let vigKey = '';

/** CRT vignette — the tube is darker at the corners than in the centre. */
export function vignette(g, w, h, strength = 0.5) {
  const key = `${w}x${h}x${strength.toFixed(2)}`;
  if (key !== vigKey) {
    vigKey = key;
    const r = Math.hypot(w, h) * 0.52;
    vigGrad = g.createRadialGradient(w * 0.5, h * 0.5, r * 0.34, w * 0.5, h * 0.5, r);
    vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
    vigGrad.addColorStop(1, `rgba(2, 6, 8, ${strength})`);
  }
  g.fillStyle = vigGrad;
  g.fillRect(0, 0, w, h);
}

/** Called on resize / teardown so the cached tube assets are rebuilt. */
export function resetPhosphorCache() {
  scanCanvas = null;
  scanPattern = null;
  vigGrad = null;
  vigKey = '';
}

/**
 * The limb silhouette used by the body diagram, in a 100 x 220 local space.
 * Each limb is its own path so it can be filled by condition independently.
 */
export const SILHOUETTE = {
  head: [[50, 6], [59, 12], [61, 24], [57, 34], [50, 38], [43, 34], [39, 24], [41, 12]],
  torso: [[41, 39], [59, 39], [66, 50], [68, 78], [65, 108], [58, 122], [42, 122], [35, 108], [32, 78], [34, 50]],
  leftArm: [[33, 46], [24, 52], [18, 78], [14, 104], [11, 122], [18, 125], [23, 106], [28, 80], [34, 58]],
  rightArm: [[67, 46], [76, 52], [82, 78], [86, 104], [89, 122], [82, 125], [77, 106], [72, 80], [66, 58]],
  leftLeg: [[42, 123], [49, 123], [48, 152], [45, 182], [44, 208], [34, 208], [36, 180], [38, 152]],
  rightLeg: [[51, 123], [58, 123], [62, 152], [64, 180], [66, 208], [56, 208], [55, 182], [52, 152]],
};

export function limbPath(g, pts, ox, oy, scale) {
  g.beginPath();
  g.moveTo(ox + pts[0][0] * scale, oy + pts[0][1] * scale);
  for (let i = 1; i < pts.length; i++) g.lineTo(ox + pts[i][0] * scale, oy + pts[i][1] * scale);
  g.closePath();
}

export function limbBounds(pts, ox, oy, scale) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const p of pts) {
    const x = ox + p[0] * scale;
    const y = oy + p[1] * scale;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

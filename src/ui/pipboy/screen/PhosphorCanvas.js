/**
 * The Armlink screen is a grayscale intensity buffer, not a colour image.
 *
 * Everything here draws in white-on-black luminance; the CRT shader is what
 * turns that into phosphor. That separation is what lets the amber/green
 * alternate modes be a one-uniform swap, and it keeps the canvas cheap.
 *
 * Text is blitted from a **thresholded bitmap atlas** rather than filled with
 * canvas `fillText`. Antialiased vector text is the single loudest tell that a
 * "CRT" is really a webpage — a real aperture-grille tube has no sub-pixel
 * grey ramps on a glyph edge, it has hard 1-bit strokes that the beam spot and
 * the shadow mask soften afterwards. So we bake the font once, punch it to
 * 1-bit, and scale it nearest-neighbour.
 */

const FIRST_CHAR = 32;
const LAST_CHAR = 126;
const COLS = 16;

export class PhosphorFont {
  /**
   * @param {number} cellW  glyph advance in px
   * @param {number} cellH  glyph line height in px
   * @param {string} spec   canvas font shorthand
   * @param {number} cut    alpha threshold, 0..255 — lower = fatter strokes
   */
  constructor(cellW, cellH, spec, cut = 116, baseline = 0.775) {
    this.cellW = cellW;
    this.cellH = cellH;
    const count = LAST_CHAR - FIRST_CHAR + 1;
    const rows = Math.ceil(count / COLS);

    const cv = document.createElement('canvas');
    cv.width = cellW * COLS;
    cv.height = cellH * rows;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.font = spec;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#ffffff';

    for (let i = 0; i < count; i++) {
      const ch = String.fromCharCode(FIRST_CHAR + i);
      const x = (i % COLS) * cellW + cellW * 0.5;
      const y = Math.floor(i / COLS) * cellH + cellH * baseline;
      g.fillText(ch, x, y);
    }

    // 1-bit pass. Everything above the cut becomes a hard white texel, the
    // rest is discarded outright — no grey ramp survives.
    const img = g.getImageData(0, 0, cv.width, cv.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] >= cut) {
        d[i] = d[i + 1] = d[i + 2] = 255;
        d[i + 3] = 255;
      } else {
        d[i + 3] = 0;
      }
    }
    g.putImageData(img, 0, 0);

    this.atlas = cv;
  }

  slot(code) {
    if (code < FIRST_CHAR || code > LAST_CHAR) return null;
    const i = code - FIRST_CHAR;
    return { sx: (i % COLS) * this.cellW, sy: Math.floor(i / COLS) * this.cellH };
  }

  dispose() {
    this.atlas.width = this.atlas.height = 0;
  }
}

export class PhosphorCanvas {
  constructor(width = 1024, height = 768) {
    this.width = width;
    this.height = height;

    const cv = document.createElement('canvas');
    cv.width = width;
    cv.height = height;
    this.canvas = cv;
    this.g = cv.getContext('2d', { alpha: false, desynchronized: true });
    this.g.imageSmoothingEnabled = false;

    // Two baked weights, sized by where they END UP rather than by how much
    // text fits. The tube is ~30% of a 1080p frame, so this 1024px canvas is
    // minified about 3:1 — an 85-column terminal would land at four device
    // pixels per glyph and read as grey mush. 68 columns puts a capital at
    // roughly eight device pixels, which survives the beam blur and the mask.
    this.small = new PhosphorFont(15, 25, 'bold 22px "Courier New", "Consolas", monospace');
    this.tiny = new PhosphorFont(10, 17, 'bold 15px "Courier New", "Consolas", monospace', 108);
    this.font = this.small;

    this.charW = this.small.cellW;
    this.charH = this.small.cellH;
  }

  // ---------------------------------------------------------------- surface

  clear(level = 0) {
    const g = this.g;
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = level > 0 ? shade(level) : '#000000';
    g.fillRect(0, 0, this.width, this.height);
  }

  /** Faint horizontal banding so an empty panel is never a dead flat field. */
  wash(level = 0.045) {
    const g = this.g;
    g.globalAlpha = 1;
    g.fillStyle = shade(level);
    for (let y = 0; y < this.height; y += 4) g.fillRect(0, y, this.width, 1);
  }

  // ------------------------------------------------------------------- text

  /** @returns {number} advance width in px */
  text(str, x, y, { scale = 1, alpha = 1, font = this.small, spacing = 0 } = {}) {
    if (!str) return 0;
    const g = this.g;
    const cw = font.cellW * scale + spacing;
    const ch = font.cellH * scale;
    g.globalAlpha = alpha;
    const s = String(str);
    for (let i = 0; i < s.length; i++) {
      const slot = font.slot(s.charCodeAt(i));
      if (slot) {
        g.drawImage(
          font.atlas, slot.sx, slot.sy, font.cellW, font.cellH,
          Math.round(x + i * cw), Math.round(y), Math.round(font.cellW * scale), Math.round(ch)
        );
      }
    }
    g.globalAlpha = 1;
    return s.length * cw;
  }

  textCenter(str, cx, y, opts = {}) {
    const w = this.measure(str, opts);
    return this.text(str, cx - w * 0.5, y, opts);
  }

  textRight(str, rx, y, opts = {}) {
    const w = this.measure(str, opts);
    return this.text(str, rx - w, y, opts);
  }

  measure(str, { scale = 1, font = this.small, spacing = 0 } = {}) {
    return String(str ?? '').length * (font.cellW * scale + spacing);
  }

  /**
   * Selection is a solid inverted block — the glyphs are *punched out* of a
   * lit rectangle. Fallout never draws a selection border, and a border is the
   * other tell that someone built this in HTML.
   */
  textInverted(str, x, y, { scale = 1, font = this.small, padX = 6, padY = 2, boxW = null, alpha = 1 } = {}) {
    const g = this.g;
    const w = boxW ?? this.measure(str, { scale, font }) + padX * 2;
    const h = font.cellH * scale + padY * 2;
    g.globalAlpha = alpha;
    g.fillStyle = '#ffffff';
    g.fillRect(Math.round(x - padX), Math.round(y - padY), Math.round(w), Math.round(h));
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-out';
    this.text(str, x, y, { scale, font });
    g.globalCompositeOperation = 'source-over';
    return w;
  }

  /** Word-wraps into `cols` columns and returns the lines. */
  wrap(str, cols) {
    const out = [];
    for (const para of String(str ?? '').split('\n')) {
      if (!para.length) { out.push(''); continue; }
      let line = '';
      for (const word of para.split(' ')) {
        if (line.length && line.length + word.length + 1 > cols) { out.push(line); line = word; }
        else line = line.length ? `${line} ${word}` : word;
      }
      out.push(line);
    }
    return out;
  }

  // ------------------------------------------------------------------ shapes

  fill(x, y, w, h, level = 1) {
    const g = this.g;
    g.globalAlpha = 1;
    g.fillStyle = shade(level);
    g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }

  hline(y, x0, x1, level = 0.8, thickness = 2) {
    this.fill(x0, y, x1 - x0, thickness, level);
  }

  vline(x, y0, y1, level = 0.8, thickness = 2) {
    this.fill(x, y0, thickness, y1 - y0, level);
  }

  frame(x, y, w, h, level = 0.7, t = 2) {
    this.fill(x, y, w, t, level);
    this.fill(x, y + h - t, w, t, level);
    this.fill(x, y, t, h, level);
    this.fill(x + w - t, y, t, h, level);
  }

  /** Dotted rule — reads as a printed form line rather than a CSS border. */
  dotted(y, x0, x1, level = 0.35, step = 6) {
    for (let x = x0; x < x1; x += step) this.fill(x, y, 2, 2, level);
  }

  /** Segmented meter. Segments, not a smooth gradient — this is 1950s hardware. */
  bar(x, y, w, h, frac, { segments = 0, level = 1, frameLevel = 0.55, gap = 2 } = {}) {
    this.frame(x, y, w, h, frameLevel, 2);
    const iw = w - 6;
    const ih = h - 6;
    const f = Math.max(0, Math.min(1, frac || 0));
    if (segments > 0) {
      const sw = (iw - gap * (segments - 1)) / segments;
      const lit = f * segments;
      for (let i = 0; i < segments; i++) {
        const amount = Math.max(0, Math.min(1, lit - i));
        if (amount <= 0.001) continue;
        this.fill(x + 3 + i * (sw + gap), y + 3, sw * (amount < 1 ? amount : 1), ih, level);
      }
    } else if (f > 0) {
      this.fill(x + 3, y + 3, iw * f, ih, level);
    }
  }

  /** Hatched block used for damaged/limb regions and hazard zones. */
  hatch(x, y, w, h, level = 0.4, step = 7) {
    const g = this.g;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    g.strokeStyle = shade(level);
    g.lineWidth = 2;
    g.beginPath();
    for (let i = -h; i < w; i += step) {
      g.moveTo(x + i, y + h);
      g.lineTo(x + i + h, y);
    }
    g.stroke();
    g.restore();
  }

  /** Polyline in intensity space. `pts` is a flat [x,y,x,y,...] array. */
  poly(pts, { level = 1, width = 2, close = false, fill = false } = {}) {
    const g = this.g;
    g.globalAlpha = 1;
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    if (close) g.closePath();
    if (fill) { g.fillStyle = shade(level); g.fill(); }
    else { g.strokeStyle = shade(level); g.lineWidth = width; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(); }
  }

  circle(cx, cy, r, { level = 1, width = 2, fill = false } = {}) {
    const g = this.g;
    g.globalAlpha = 1;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    if (fill) { g.fillStyle = shade(level); g.fill(); }
    else { g.strokeStyle = shade(level); g.lineWidth = width; g.stroke(); }
  }

  arc(cx, cy, r, a0, a1, { level = 1, width = 2 } = {}) {
    const g = this.g;
    g.globalAlpha = 1;
    g.beginPath();
    g.arc(cx, cy, r, a0, a1);
    g.strokeStyle = shade(level);
    g.lineWidth = width;
    g.stroke();
  }

  clipRect(x, y, w, h) {
    const g = this.g;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
  }

  unclip() {
    this.g.restore();
  }

  dispose() {
    this.small.dispose();
    this.tiny.dispose();
    this.canvas.width = this.canvas.height = 0;
  }
}

function shade(level) {
  const v = Math.round(Math.max(0, Math.min(1, level)) * 255);
  return `rgb(${v},${v},${v})`;
}

export { shade };

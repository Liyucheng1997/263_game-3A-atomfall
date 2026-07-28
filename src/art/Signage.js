import * as THREE from 'three';
import { PALETTE_HEX as P, BRANDS } from './palette.js';
import { makeCanvas, canvasTexture } from './TextureForge.js';
import { mulberry32, hashSeed, Simplex, fbm2 } from '../core/Noise.js';

/**
 * Retro signage renderer.
 *
 * Everything here is drawn with canvas paths — no image files, no web fonts.
 * The letterforms lean on the two families the era actually used: a condensed
 * slab serif for authority (civil defense, road signs, gas) and a geometric
 * sans for optimism (diners, appliances, motels). Chrome type is a real bevel
 * built from stacked gradient fills, not a drop shadow.
 *
 * Every sign then goes through the same weathering pass — sun fade biased to
 * the top, dirt washing up from the bottom, rust creeping out of the mounting
 * bolts, and per-glyph ghosting so some letters have simply stopped existing.
 * That last one is what makes a sign read as *abandoned* rather than *new*.
 *
 * Brand names are invented. Nothing here is trademarked by anybody real.
 */

// ---------------------------------------------------------------------------
// type
// ---------------------------------------------------------------------------

const FONTS = {
  slab: '"Rockwell","Bookman Old Style","Roboto Slab",Georgia,"Times New Roman",serif',
  geo: '"Century Gothic",Futura,"Trebuchet MS","Segoe UI",Arial,sans-serif',
  stencil: 'Impact,Haettenschweiler,"Arial Narrow","Arial Black",sans-serif',
  script: '"Brush Script MT","Segoe Script","Comic Sans MS",cursive',
  mono: '"Consolas","Courier New",monospace',
};

function fontStr(family, size, weight = 700, italic = false) {
  return `${italic ? 'italic ' : ''}${weight} ${Math.round(size)}px ${FONTS[family] || FONTS.geo}`;
}

/** Total advance of a string under a given set of type options. */
function measureRun(ctx, text, o) {
  ctx.save();
  ctx.font = fontStr(o.family ?? 'geo', o.size ?? 64, o.weight ?? 700, o.italic);
  const sx = o.scaleX ?? 1, tr = o.tracking ?? 0;
  let total = 0;
  for (const c of [...text]) total += ctx.measureText(c).width * sx + tr;
  ctx.restore();
  return total - tr;
}

/**
 * Shrink type until it fits the panel.
 *
 * Sign-painters sized their letters to the board; a renderer that lets
 * "SUNBEAM APPLIANCES" run off both ends of the fascia looks like a bug,
 * because it is one. Every style passes a `maxWidth`.
 */
function fitRun(ctx, text, o) {
  if (!o.maxWidth) return o;
  const total = measureRun(ctx, text, o);
  if (total <= o.maxWidth || total <= 0) return o;
  const k = o.maxWidth / total;
  return { ...o, size: (o.size ?? 64) * k, tracking: (o.tracking ?? 0) * k };
}

/**
 * Glyph-by-glyph text with condensed scaling, manual tracking and per-letter
 * ghosting. Returns the drawn width.
 */
function drawText(ctx, text, x, y, opts = {}) {
  const {
    family = 'geo', size = 64, weight = 700, italic = false,
    tracking = 0, scaleX = 1, align = 'center', baseline = 'middle',
    fill = '#fff', stroke = null, strokeWidth = 0,
    ghost = 0, ghostSeed = 1, jitter = 0,
  } = fitRun(ctx, text, opts);
  ctx.save();
  ctx.font = fontStr(family, size, weight, italic);
  ctx.textBaseline = baseline;
  ctx.textAlign = 'left';

  const chars = [...text];
  const widths = chars.map((c) => ctx.measureText(c).width * scaleX + tracking);
  const total = widths.reduce((a, w) => a + w, 0) - tracking;
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;

  const rng = mulberry32(hashSeed(text) ^ (ghostSeed >>> 0));
  for (let i = 0; i < chars.length; i++) {
    const c = chars[i];
    if (c !== ' ') {
      const r = rng();
      // A ghosted letter fades almost away, but "almost" is the point: a sign
      // nobody can read is a texture, not a landmark.
      const a = ghost > 0 ? (r < ghost ? 0.14 + r * 0.55 : 1 - r * ghost * 0.4) : 1;
      const jy = jitter ? (rng() - 0.5) * jitter * size : 0;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, a));
      ctx.translate(cx, y + jy);
      ctx.scale(scaleX, 1);
      if (stroke && strokeWidth > 0) {
        ctx.lineWidth = strokeWidth;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = stroke;
        ctx.strokeText(c, 0, 0);
      }
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fillText(c, 0, 0);
      }
      ctx.restore();
    }
    cx += widths[i];
  }
  ctx.restore();
  return total;
}

/** Chrome bevel type: dark plate, gradient face, hot top edge, cast shadow. */
function drawChromeText(ctx, text, x, y, rawOpts = {}) {
  // Fit once, up front, so the bevel gradient is built at the size the glyphs
  // are actually drawn at.
  const opts = { ...fitRun(ctx, text, rawOpts), maxWidth: 0 };
  const size = opts.size ?? 72;
  // Defined in glyph-local space: drawText translates before filling, and a
  // gradient is resolved under the transform that is live when it paints.
  const g = ctx.createLinearGradient(0, -size * 0.55, 0, size * 0.55);
  g.addColorStop(0.00, '#f4f7fa');
  g.addColorStop(0.32, '#9aa2aa');
  g.addColorStop(0.50, '#3d444b');
  g.addColorStop(0.52, '#6d757d');
  g.addColorStop(0.78, '#cfd6dc');
  g.addColorStop(1.00, '#7d848b');
  drawText(ctx, text, x + size * 0.035, y + size * 0.045, { ...opts, fill: 'rgba(0,0,0,0.45)', stroke: null });
  drawText(ctx, text, x, y, { ...opts, fill: g, stroke: '#20262b', strokeWidth: size * 0.09 });
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.5;
  drawText(ctx, text, x, y - size * 0.06, { ...opts, size: size * 0.98, fill: 'rgba(255,255,255,0.25)', stroke: null });
  ctx.restore();
}

// ---------------------------------------------------------------------------
// motifs
// ---------------------------------------------------------------------------

function starburst(ctx, x, y, r, points, color, innerRatio = 0.42, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * innerRatio;
    const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function sunRays(ctx, x, y, r, count, color, alpha = 0.5, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const w = (Math.PI / count) * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, a - w, a + w);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function chevronBand(ctx, x, y, w, h, count, colorA, colorB) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = colorA;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = colorB;
  const step = w / count;
  for (let i = -1; i <= count; i++) {
    ctx.beginPath();
    ctx.moveTo(x + i * step, y);
    ctx.lineTo(x + i * step + step * 0.5, y);
    ctx.lineTo(x + i * step + step * 0.5 - h * 0.6, y + h);
    ctx.lineTo(x + i * step - h * 0.6, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function bulbRow(ctx, x0, y0, x1, y1, count, color) {
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const x = x0 + (x1 - x0) * t;
    const y = y0 + (y1 - y0) * t;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 9);
    g.addColorStop(0, color);
    g.addColorStop(0.45, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,26,22,0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(x, y, 4.4, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Mounting bolt. Returns its position so rust can bleed from it later. */
function drawBolt(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 0, x, y, r);
  g.addColorStop(0, '#8f9499');
  g.addColorStop(0.7, '#4c5054');
  g.addColorStop(1, '#22262a');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(20,16,14,0.6)';
  ctx.lineWidth = Math.max(1, r * 0.18);
  ctx.beginPath();
  ctx.arc(x, y, r * 0.98, 0, Math.PI * 2);
  ctx.stroke();
  return [x, y];
}

/** Enamel panel with a chipped, rusting edge. */
function enamelPanel(ctx, w, h, {
  color = P.applianceCream, border = null, inset = 8, radius = 18, seed = 1,
} = {}) {
  const rng = mulberry32(seed >>> 0);
  ctx.save();
  roundRect(ctx, inset, inset, w - inset * 2, h - inset * 2, radius);
  ctx.fillStyle = color;
  ctx.fill();
  if (border) {
    ctx.lineWidth = Math.max(3, h * 0.018);
    ctx.strokeStyle = border;
    ctx.stroke();
  }
  ctx.restore();

  // Chips: bite little notches out of the enamel and rust the wound.
  ctx.save();
  const edge = [
    [inset, inset, w - inset, inset],
    [w - inset, inset, w - inset, h - inset],
    [w - inset, h - inset, inset, h - inset],
    [inset, h - inset, inset, inset],
  ];
  for (let i = 0; i < 26; i++) {
    const e = edge[Math.floor(rng() * 4)];
    const t = rng();
    const x = e[0] + (e[2] - e[0]) * t;
    const y = e[1] + (e[3] - e[1]) * t;
    const r = 3 + rng() * 9;
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = i % 3 === 0 ? P.rustOrange : P.rustDeep;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

// ---------------------------------------------------------------------------
// weathering
// ---------------------------------------------------------------------------

/**
 * Low-frequency blotch map rendered small and scaled up — 1 200 noise
 * evaluations instead of half a million, and the bilinear stretch gives
 * exactly the soft sun-fade shape we want.
 */
function blotchCanvas(seed, cw = 48, ch = 24, contrast = 1) {
  const c = makeCanvas(cw, ch);
  const cx = c.getContext('2d');
  const img = cx.createImageData(cw, ch);
  const sx = new Simplex(seed >>> 0);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const v = fbm2(sx, x * 0.16, y * 0.16, 4) * 0.5 + 0.5;
      const k = Math.max(0, Math.min(1, 0.5 + (v - 0.5) * contrast));
      const i = (y * cw + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = k * 255;
      img.data[i + 3] = 255;
    }
  }
  cx.putImageData(img, 0, 0);
  return c;
}

let _grainPattern = null;
function grainCanvas() {
  if (_grainPattern) return _grainPattern;
  const n = 128;
  const c = makeCanvas(n, n);
  const cx = c.getContext('2d');
  const img = cx.createImageData(n, n);
  const rng = mulberry32(0x5eed);
  for (let i = 0; i < n * n; i++) {
    const v = 118 + rng() * 68;
    const k = i * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = v;
    img.data[k + 3] = 255;
  }
  cx.putImageData(img, 0, 0);
  _grainPattern = c;
  return c;
}

/** Rust running downward out of a bolt hole. */
function rustStreak(ctx, x, y, len, width, seed) {
  const rng = mulberry32(seed >>> 0);
  ctx.save();
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < 5; i++) {
    const w = width * (0.35 + rng() * 0.9);
    const l = len * (0.4 + rng());
    const off = (rng() - 0.5) * width * 1.6;
    const g = ctx.createLinearGradient(x, y, x + off * 0.4, y + l);
    g.addColorStop(0, 'rgba(120,58,26,0.85)');
    g.addColorStop(0.35, 'rgba(150,80,38,0.55)');
    g.addColorStop(1, 'rgba(110,60,30,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x + off - w * 0.4, y + l * 0.6, x + off - w * 0.2, y + l);
    ctx.lineTo(x + off + w * 0.2, y + l);
    ctx.quadraticCurveTo(x + off + w * 0.4, y + l * 0.6, x + w, y);
    ctx.closePath();
    ctx.fill();
  }
  // A halo of oxide right at the fastener.
  const h = ctx.createRadialGradient(x, y, 0, x, y, width * 2.4);
  h.addColorStop(0, 'rgba(126,62,28,0.75)');
  h.addColorStop(1, 'rgba(126,62,28,0)');
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = h;
  ctx.beginPath();
  ctx.arc(x, y, width * 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * The pass that decides whether a sign reads as 1955 or as 1975-and-abandoned.
 */
export function weatherSign(ctx, w, h, {
  seed = 1, bolts = [], fade = 0.85, dirt = 0.8, rust = 1, scratches = 0.7, grain = 0.5,
} = {}) {
  const rng = mulberry32((seed + 7717) >>> 0);

  // 1. Sun fade — blotchy, strongest on the upward-facing top third.
  if (fade > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.3 * fade;
    ctx.drawImage(blotchCanvas(seed + 11, 48, 24, 1.5), 0, 0, w, h);
    ctx.globalCompositeOperation = 'multiply';
    ctx.globalAlpha = 0.42 * fade;
    ctx.drawImage(blotchCanvas(seed + 29, 40, 20, 1.2), 0, 0, w, h);
    // chalked upper edge
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(226,214,184,0.30)');
    g.addColorStop(0.45, 'rgba(226,214,184,0.05)');
    g.addColorStop(1, 'rgba(226,214,184,0)');
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = fade;
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // 2. Rust out of every fastener, running with gravity.
  if (rust > 0) {
    for (let i = 0; i < bolts.length; i++) {
      const [bx, by] = bolts[i];
      rustStreak(ctx, bx, by + 4, h * 0.5 * rust, 7, seed + i * 37);
    }
  }

  // 3. Dirt washing up from the bottom edge and into the corners.
  if (dirt > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    const g = ctx.createLinearGradient(0, h, 0, h * 0.35);
    g.addColorStop(0, `rgba(64,56,44,${0.55 * dirt})`);
    g.addColorStop(1, 'rgba(64,56,44,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 0.5 * dirt;
    ctx.drawImage(blotchCanvas(seed + 53, 32, 16, 1.8), 0, 0, w, h);
    ctx.restore();

    // vertical grime runs
    ctx.save();
    ctx.globalAlpha = 0.22 * dirt;
    ctx.fillStyle = '#3b352c';
    for (let i = 0; i < 22; i++) {
      const x = rng() * w;
      const wd = 2 + rng() * 9;
      const y0 = rng() * h * 0.5;
      const g2 = ctx.createLinearGradient(0, y0, 0, h);
      g2.addColorStop(0, 'rgba(59,53,44,0)');
      g2.addColorStop(0.3, 'rgba(59,53,44,0.6)');
      g2.addColorStop(1, 'rgba(59,53,44,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(x, y0, wd, h - y0);
    }
    ctx.restore();
  }

  // 4. Scratches and gouges.
  if (scratches > 0) {
    ctx.save();
    ctx.globalAlpha = 0.3 * scratches;
    ctx.lineCap = 'round';
    for (let i = 0; i < 40; i++) {
      const x = rng() * w, y = rng() * h;
      const a = (rng() - 0.5) * 1.2;
      const l = 8 + rng() * w * 0.12;
      ctx.strokeStyle = rng() > 0.5 ? 'rgba(232,226,208,0.6)' : 'rgba(40,34,28,0.6)';
      ctx.lineWidth = 0.6 + rng() * 1.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 5. Paper-grain tooth so nothing reads as a vector export.
  if (grain > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'overlay';
    ctx.globalAlpha = 0.22 * grain;
    const pat = ctx.createPattern(grainCanvas(), 'repeat');
    if (pat) { ctx.fillStyle = pat; ctx.fillRect(0, 0, w, h); }
    ctx.restore();
  }
}

// ---------------------------------------------------------------------------
// brand marks
// ---------------------------------------------------------------------------

function markAtom(ctx, cx, cy, r, color, accent) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(3, r * 0.09);
  for (let i = 0; i < 3; i++) {
    ctx.save();
    ctx.rotate((i / 3) * Math.PI);
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.36, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * r * 0.86, Math.sin(a) * r * 0.31, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function markComet(ctx, cx, cy, r, color, accent) {
  ctx.save();
  ctx.translate(cx, cy);
  // swept tail
  const g = ctx.createLinearGradient(-r * 2.1, 0, r * 0.4, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.55, accent);
  g.addColorStop(1, color);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-r * 2.1, 0);
  ctx.quadraticCurveTo(-r * 0.8, -r * 0.62, r * 0.2, -r * 0.3);
  ctx.lineTo(r * 0.2, r * 0.3);
  ctx.quadraticCurveTo(-r * 0.8, r * 0.62, -r * 2.1, 0);
  ctx.closePath();
  ctx.fill();
  starburst(ctx, r * 0.15, 0, r * 0.85, 5, color, 0.4, -0.25);
  starburst(ctx, r * 0.15, 0, r * 0.45, 5, accent, 0.4, -0.25);
  ctx.restore();
}

function markCog(ctx, cx, cy, r, color, accent) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  const teeth = 8;
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a0 = (i / teeth) * Math.PI * 2;
    const a1 = a0 + (Math.PI * 2) / teeth;
    const wA = (a1 - a0) * 0.22;
    ctx.arc(0, 0, r * 0.82, a0 + wA, a1 - wA);
    ctx.lineTo(Math.cos(a1 - wA) * r, Math.sin(a1 - wA) * r);
    ctx.arc(0, 0, r, a1 - wA, a1 + wA);
    ctx.lineTo(Math.cos(a1 + wA) * r * 0.82, Math.sin(a1 + wA) * r * 0.82);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
  ctx.fill();
  // hub spokes
  ctx.strokeStyle = accent;
  ctx.lineWidth = Math.max(2, r * 0.06);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.12, Math.sin(a) * r * 0.12);
    ctx.lineTo(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34);
    ctx.stroke();
  }
  ctx.restore();
}

function markSunburst(ctx, cx, cy, r, color, accent) {
  sunRays(ctx, cx, cy, r * 1.1, 16, accent, 0.75, 0.1);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.46, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function markRoof(ctx, cx, cy, r, color, accent) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-r, r * 0.1);
  ctx.lineTo(0, -r * 0.75);
  ctx.lineTo(r, r * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.fillRect(-r * 0.62, r * 0.1, r * 1.24, r * 0.62);
  ctx.fillStyle = color;
  ctx.fillRect(-r * 0.16, r * 0.32, r * 0.32, r * 0.4);
  ctx.fillRect(r * 0.42, -r * 0.5, r * 0.2, r * 0.42);   // chimney
  ctx.restore();
}

const MARKS = { atom: markAtom, comet: markComet, cog: markCog, sunburst: markSunburst, roof: markRoof };

/** A brand's logo mark on transparent ground. */
export function brandLogoCanvas(brandId, size = 512) {
  const brand = BRANDS[brandId] || BRANDS.ATOM_COLA;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const draw = MARKS[brand.mark] || markAtom;
  const cx = size * 0.5, cy = size * 0.42, r = size * 0.28;

  sunRays(ctx, cx, cy, size * 0.46, 20, brand.secondary, 0.16, 0.2);
  draw(ctx, cx, cy, r, brand.primary, brand.accent);

  drawText(ctx, brand.name, cx, size * 0.82, {
    family: 'geo', size: size * 0.095, tracking: size * 0.006, scaleX: 0.92, maxWidth: size * 0.9,
    fill: brand.primary, stroke: 'rgba(24,20,16,0.55)', strokeWidth: size * 0.008,
  });
  drawText(ctx, brand.tagline, cx, size * 0.92, {
    family: 'slab', size: size * 0.045, tracking: size * 0.004, scaleX: 0.95, maxWidth: size * 0.86,
    fill: 'rgba(40,34,28,0.75)',
  });

  weatherSign(ctx, size, size, { seed: hashSeed(brandId), bolts: [], fade: 0.5, dirt: 0.35, rust: 0, scratches: 0.5, grain: 0.6 });
  return c;
}

// ---------------------------------------------------------------------------
// sign styles
// ---------------------------------------------------------------------------

/**
 * Each style returns `{ w, h }` and draws into `ctx`. Bolts are pushed into
 * `bolts` so the weathering pass knows where rust should start.
 */
export const SIGN_STYLES = {

  /** Chrome-and-neon diner marquee with a starburst. */
  diner(ctx, w, h, o) {
    const bolts = o.bolts;
    ctx.fillStyle = P.dieselDeep;
    ctx.fillRect(0, 0, w, h);
    enamelPanel(ctx, w, h, { color: P.vinylRed, border: P.chromeBase, inset: 10, radius: 26, seed: o.seed });
    sunRays(ctx, w * 0.5, h * 0.42, w * 0.55, 24, P.vinylRedDeep, 0.35, 0.13);
    starburst(ctx, w * 0.115, h * 0.32, h * 0.19, 8, P.turquoisePastel, 0.38, 0.2);
    starburst(ctx, w * 0.885, h * 0.32, h * 0.14, 8, P.turquoisePastel, 0.38, -0.3);

    drawChromeText(ctx, o.text, w * 0.5, h * 0.44, {
      family: 'geo', size: h * 0.34, tracking: w * 0.004, scaleX: 0.88, maxWidth: w * 0.82,
      ghost: o.ghost, ghostSeed: o.seed,
    });
    if (o.sub) {
      drawText(ctx, o.sub, w * 0.5, h * 0.74, {
        family: 'script', size: h * 0.17, italic: true, fill: P.turquoisePastel, maxWidth: w * 0.7,
        stroke: 'rgba(20,18,16,0.6)', strokeWidth: h * 0.012, ghost: o.ghost * 0.6, ghostSeed: o.seed + 3,
      });
    }
    bulbRow(ctx, w * 0.06, h * 0.93, w * 0.94, h * 0.93, 16, 'rgba(232,214,168,0.55)');
    for (const x of [0.05, 0.5, 0.95]) bolts.push(drawBolt(ctx, w * x, h * 0.07, 8));
    for (const x of [0.05, 0.95]) bolts.push(drawBolt(ctx, w * x, h * 0.9, 8));
  },

  /** Vertical-feeling motel sign: arrow band, big slab word, VACANCY plate. */
  motel(ctx, w, h, o) {
    const bolts = o.bolts;
    ctx.fillStyle = P.dieselDeep;
    ctx.fillRect(0, 0, w, h);
    enamelPanel(ctx, w, h, { color: P.applianceCream, border: P.vinylRed, inset: 12, radius: 12, seed: o.seed });
    chevronBand(ctx, w * 0.05, h * 0.06, w * 0.9, h * 0.12, 14, P.vinylRed, P.applianceButter);

    drawText(ctx, o.text, w * 0.5, h * 0.42, {
      family: 'slab', size: h * 0.3, tracking: w * 0.003, scaleX: 0.78, maxWidth: w * 0.82,
      fill: P.vinylRed, stroke: 'rgba(48,26,22,0.5)', strokeWidth: h * 0.014,
      ghost: o.ghost, ghostSeed: o.seed,
    });
    drawText(ctx, o.sub || 'MOTOR COURT', w * 0.5, h * 0.62, {
      family: 'geo', size: h * 0.12, tracking: w * 0.008, scaleX: 0.9, fill: P.dieselBlue, maxWidth: w * 0.78,
      ghost: o.ghost * 0.7, ghostSeed: o.seed + 5,
    });

    // VACANCY plate, half burnt out
    ctx.save();
    roundRect(ctx, w * 0.28, h * 0.71, w * 0.44, h * 0.18, 8);
    ctx.fillStyle = P.dieselBlue;
    ctx.fill();
    ctx.restore();
    drawText(ctx, 'NO VACANCY', w * 0.5, h * 0.80, {
      family: 'geo', size: h * 0.1, tracking: w * 0.004, scaleX: 0.85, maxWidth: w * 0.4,
      fill: P.neonRuby, ghost: 0.4, ghostSeed: o.seed + 9,
    });
    for (const x of [0.06, 0.94]) {
      bolts.push(drawBolt(ctx, w * x, h * 0.09, 9));
      bolts.push(drawBolt(ctx, w * x, h * 0.91, 9));
    }
  },

  /** Roadside fuel pylon: brand mark over a price board. */
  gasStation(ctx, w, h, o) {
    const bolts = o.bolts;
    const brand = BRANDS[o.brand] || BRANDS.RED_COMET;
    ctx.fillStyle = P.dieselDeep;
    ctx.fillRect(0, 0, w, h);
    enamelPanel(ctx, w, h, { color: P.applianceCream, border: brand.primary, inset: 10, radius: h * 0.5, seed: o.seed });
    sunRays(ctx, w * 0.5, h * 0.38, w * 0.5, 18, brand.secondary, 0.28, 0.15);
    (MARKS[brand.mark] || markComet)(ctx, w * 0.5, h * 0.34, h * 0.16, brand.primary, brand.accent);

    drawText(ctx, o.text || brand.name, w * 0.5, h * 0.6, {
      family: 'geo', size: h * 0.115, tracking: w * 0.006, scaleX: 0.86, maxWidth: w * 0.8,
      fill: brand.primary, stroke: 'rgba(40,28,22,0.5)', strokeWidth: h * 0.01,
      ghost: o.ghost, ghostSeed: o.seed,
    });
    ctx.save();
    ctx.fillStyle = P.dieselDeep;
    ctx.fillRect(w * 0.18, h * 0.68, w * 0.64, h * 0.2);
    ctx.restore();
    drawText(ctx, o.sub || 'REGULAR  31 9/10', w * 0.5, h * 0.78, {
      family: 'mono', size: h * 0.1, tracking: w * 0.002, fill: P.applianceButter, maxWidth: w * 0.6,
      ghost: 0.3, ghostSeed: o.seed + 4,
    });
    for (const a of [[0.07, 0.5], [0.93, 0.5]]) bolts.push(drawBolt(ctx, w * a[0], h * a[1], 10));
  },

  /** Civil defense: stencilled authority, trefoil, do-not-panic copy. */
  civilDefense(ctx, w, h, o) {
    const bolts = o.bolts;
    ctx.fillStyle = P.dieselBlue;
    ctx.fillRect(0, 0, w, h);
    enamelPanel(ctx, w, h, { color: P.dieselBlue, border: P.applianceButter, inset: 9, radius: 6, seed: o.seed });

    // trefoil
    ctx.save();
    ctx.translate(w * 0.5, h * 0.3);
    ctx.fillStyle = P.applianceButter;
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.05, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, h * 0.2, a - 0.52, a + 0.52);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    drawText(ctx, o.text, w * 0.5, h * 0.62, {
      family: 'stencil', size: h * 0.19, tracking: w * 0.004, scaleX: 0.9, maxWidth: w * 0.86,
      fill: P.applianceButter, ghost: o.ghost, ghostSeed: o.seed,
    });
    drawText(ctx, o.sub || 'CAPACITY 240 — SUPPLIES WITHIN', w * 0.5, h * 0.8, {
      family: 'slab', size: h * 0.065, tracking: w * 0.003, scaleX: 0.95, maxWidth: w * 0.88,
      fill: 'rgba(226,214,184,0.8)', ghost: o.ghost * 0.8, ghostSeed: o.seed + 2,
    });
    for (const a of [[0.06, 0.08], [0.94, 0.08], [0.06, 0.92], [0.94, 0.92]]) {
      bolts.push(drawBolt(ctx, w * a[0], h * a[1], 8));
    }
  },

  /** Full billboard: brand mark, headline, and a torn paper edge. */
  billboard(ctx, w, h, o) {
    const bolts = o.bolts;
    const brand = BRANDS[o.brand] || BRANDS.ATOM_COLA;
    ctx.fillStyle = P.applianceCream;
    ctx.fillRect(0, 0, w, h);
    sunRays(ctx, w * 0.28, h * 0.5, w * 0.7, 22, brand.secondary, 0.3, 0.05);
    (MARKS[brand.mark] || markAtom)(ctx, w * 0.19, h * 0.48, h * 0.28, brand.primary, brand.accent);

    drawText(ctx, o.text || brand.name, w * 0.63, h * 0.36, {
      family: 'geo', size: h * 0.22, tracking: w * 0.002, scaleX: 0.84, maxWidth: w * 0.66,
      fill: brand.primary, stroke: 'rgba(40,28,22,0.45)', strokeWidth: h * 0.012,
      ghost: o.ghost, ghostSeed: o.seed,
    });
    drawText(ctx, o.sub || brand.tagline, w * 0.63, h * 0.58, {
      family: 'slab', size: h * 0.1, tracking: w * 0.003, scaleX: 0.92, maxWidth: w * 0.66,
      fill: P.dieselDeep, ghost: o.ghost * 0.9, ghostSeed: o.seed + 6,
    });
    drawText(ctx, 'A PRODUCT OF GENERAL ATOMIC', w * 0.63, h * 0.76, {
      family: 'slab', size: h * 0.052, tracking: w * 0.004, fill: 'rgba(40,34,28,0.6)', maxWidth: w * 0.66,
      ghost: o.ghost, ghostSeed: o.seed + 8,
    });

    // Torn poster: bite the paper away and show grey board behind it.
    const rng = mulberry32((o.seed + 991) >>> 0);
    ctx.save();
    for (let i = 0; i < 7; i++) {
      const x = rng() * w, y = rng() * h;
      const r = h * (0.06 + rng() * 0.22);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = P.ashGrey;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let k = 0; k <= 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const rr = r * (0.55 + rng() * 0.7);
        ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    for (const a of [[0.03, 0.06], [0.97, 0.06], [0.03, 0.94], [0.97, 0.94]]) {
      bolts.push(drawBolt(ctx, w * a[0], h * a[1], 9));
    }
  },

  /** Highway shield / destination plate. */
  roadSign(ctx, w, h, o) {
    const bolts = o.bolts;
    ctx.fillStyle = P.charcoal;               // the back of the plate shows through chips
    ctx.fillRect(0, 0, w, h);
    enamelPanel(ctx, w, h, { color: P.oliveDeep, border: P.boneBleached, inset: 14, radius: 10, seed: o.seed });
    drawText(ctx, o.text, w * 0.5, h * 0.42, {
      family: 'geo', size: h * 0.2, tracking: w * 0.003, scaleX: 0.86, maxWidth: w * 0.8,
      fill: P.boneBleached, ghost: o.ghost, ghostSeed: o.seed,
    });
    drawText(ctx, o.sub || '12 MILES', w * 0.5, h * 0.66, {
      family: 'geo', size: h * 0.13, tracking: w * 0.004, scaleX: 0.86, maxWidth: w * 0.7,
      fill: P.boneBleached, ghost: o.ghost * 1.2, ghostSeed: o.seed + 1,
    });
    // shotgun pellets — every road sign in the wasteland has been shot
    const rng = mulberry32((o.seed + 313) >>> 0);
    for (let i = 0; i < 26; i++) {
      const x = rng() * w, y = rng() * h, r = 2 + rng() * 5;
      ctx.save();
      ctx.fillStyle = 'rgba(90,44,21,0.9)';
      ctx.beginPath(); ctx.arc(x, y, r * 1.7, 0, Math.PI * 2); ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    bolts.push(drawBolt(ctx, w * 0.5, h * 0.11, 9));
    bolts.push(drawBolt(ctx, w * 0.5, h * 0.89, 9));
  },

  /** Shopfront fascia: long, low, hand-painted. */
  storefront(ctx, w, h, o) {
    const bolts = o.bolts;
    ctx.fillStyle = P.woodDeep;
    ctx.fillRect(0, 0, w, h);
    enamelPanel(ctx, w, h, { color: P.fadedTurquoise, border: P.applianceCream, inset: 8, radius: 6, seed: o.seed });
    ctx.save();
    ctx.globalAlpha = 0.25;
    chevronBand(ctx, 0, h * 0.78, w, h * 0.2, 26, 'rgba(0,0,0,0)', P.applianceCream);
    ctx.restore();
    drawText(ctx, o.text, w * 0.5, h * 0.42, {
      family: 'slab', size: h * 0.42, tracking: w * 0.002, scaleX: 0.8, maxWidth: w * 0.9,
      fill: P.applianceCream, stroke: 'rgba(30,40,40,0.55)', strokeWidth: h * 0.03,
      ghost: o.ghost, ghostSeed: o.seed,
    });
    if (o.sub) {
      drawText(ctx, o.sub, w * 0.5, h * 0.72, {
        family: 'geo', size: h * 0.16, tracking: w * 0.005, scaleX: 0.9, maxWidth: w * 0.8,
        fill: P.dinerYellow, ghost: o.ghost, ghostSeed: o.seed + 2,
      });
    }
    for (let i = 0; i < 6; i++) bolts.push(drawBolt(ctx, w * (0.06 + i * 0.176), h * 0.1, 7));
  },

  /** Vault door plate: number, cog, hazard trim. */
  vaultDoor(ctx, w, h, o) {
    const bolts = o.bolts;
    ctx.fillStyle = P.gunmetal;
    ctx.fillRect(0, 0, w, h);
    chevronBand(ctx, 0, 0, w, h * 0.1, 12, P.dieselDeep, P.applianceButter);
    chevronBand(ctx, 0, h * 0.9, w, h * 0.1, 12, P.dieselDeep, P.applianceButter);
    markCog(ctx, w * 0.5, h * 0.44, h * 0.3, P.dieselBlue, P.steelBright);
    drawText(ctx, o.text || '17', w * 0.5, h * 0.45, {
      family: 'geo', size: h * 0.26, tracking: 0, scaleX: 0.9, maxWidth: w * 0.34,
      fill: P.applianceButter, stroke: 'rgba(20,24,30,0.7)', strokeWidth: h * 0.016,
    });
    drawText(ctx, o.sub || 'VAULT-COR', w * 0.5, h * 0.79, {
      family: 'geo', size: h * 0.085, tracking: w * 0.012, scaleX: 0.9, maxWidth: w * 0.8,
      fill: P.steelBright, ghost: o.ghost * 0.5, ghostSeed: o.seed,
    });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      bolts.push(drawBolt(ctx, w * 0.5 + Math.cos(a) * w * 0.44, h * 0.5 + Math.sin(a) * h * 0.44, 8));
    }
  },

  /** Hazard placard: diagonal stripes, stencil type, no charm whatsoever. */
  warning(ctx, w, h, o) {
    const bolts = o.bolts;
    ctx.fillStyle = P.applianceButter;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.fillStyle = P.charcoal;
    const s = h * 0.34;
    for (let x = -h; x < w + h; x += s * 2) {
      ctx.beginPath();
      ctx.moveTo(x, 0); ctx.lineTo(x + s, 0); ctx.lineTo(x + s - h, h); ctx.lineTo(x - h, h);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = P.applianceButter;
    ctx.fillRect(w * 0.04, h * 0.24, w * 0.92, h * 0.52);
    drawText(ctx, o.text, w * 0.5, h * 0.5, {
      family: 'stencil', size: h * 0.34, tracking: w * 0.004, scaleX: 0.92, maxWidth: w * 0.84,
      fill: P.charcoal, ghost: o.ghost, ghostSeed: o.seed,
    });
    for (const a of [[0.04, 0.12], [0.96, 0.12], [0.04, 0.88], [0.96, 0.88]]) {
      bolts.push(drawBolt(ctx, w * a[0], h * a[1], 7));
    }
  },
};

const STYLE_SIZES = {
  diner: [1024, 512], motel: [768, 1024], gasStation: [512, 640],
  civilDefense: [512, 512], billboard: [1024, 512], roadSign: [512, 512],
  storefront: [1024, 256], vaultDoor: [512, 512], warning: [512, 256],
};

/**
 * Render a sign to a canvas.
 * @param {string} text
 * @param {string|object} style  style id, or `{ style, sub, brand, seed, ghost, w, h }`
 */
export function makeSignCanvas(text, style = 'diner') {
  const o = typeof style === 'string' ? { style } : { ...style };
  const styleId = o.style || 'diner';
  const draw = SIGN_STYLES[styleId] || SIGN_STYLES.diner;
  const [dw, dh] = STYLE_SIZES[styleId] || [1024, 512];
  const w = o.w || dw;
  const h = o.h || dh;

  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const opts = {
    text: (text ?? '').toString(),
    sub: o.sub ?? null,
    brand: o.brand ?? null,
    seed: (o.seed ?? hashSeed(`${styleId}|${text}`)) >>> 0,
    ghost: o.ghost ?? 0.14,
    bolts: [],
  };
  draw(ctx, w, h, opts);
  weatherSign(ctx, w, h, {
    seed: opts.seed,
    bolts: opts.bolts,
    fade: o.fade ?? 0.9,
    dirt: o.dirt ?? 0.62,
    rust: o.rust ?? 1,
    scratches: o.scratches ?? 0.7,
    grain: o.grain ?? 0.55,
  });
  return c;
}

export function signTexture(text, style = 'diner', { anisotropy = 1 } = {}) {
  const c = makeSignCanvas(text, style);
  return canvasTexture(c, {
    srgb: true, anisotropy, wrap: THREE.ClampToEdgeWrapping,
    name: `sign:${typeof style === 'string' ? style : style.style}:${text}`,
  });
}

export function brandLogoTexture(brandId, { anisotropy = 1, size = 512 } = {}) {
  const c = brandLogoCanvas(brandId, size);
  return canvasTexture(c, {
    srgb: true, anisotropy, wrap: THREE.ClampToEdgeWrapping, name: `brand:${brandId}`,
  });
}

export const SIGN_STYLE_IDS = Object.keys(SIGN_STYLES);
export const BRAND_IDS = Object.keys(BRANDS);

/**
 * A tiny equirectangular sky for image-based lighting.
 *
 * Without a `scene.environment`, a `metalness = 1` surface in three.js
 * receives nothing but direct specular and renders as a black hole — which is
 * exactly what chrome, vault plate and galvanised sheet are. This is 256×128,
 * costs about a millisecond, and turns them back into metal. It is deliberately
 * hazy and low-contrast: it is there to give reflections something to be, not
 * to be looked at.
 */
export function skyEnvCanvas(grade, { w = 256, h = 128 } = {}) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const zen = `#${grade.sky.getHexString()}`;
  const hor = `#${grade.horizon.getHexString()}`;
  const grd = `#${grade.ground.getHexString()}`;

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.00, zen);
  g.addColorStop(0.42, hor);
  g.addColorStop(0.50, hor);
  g.addColorStop(0.58, grd);
  g.addColorStop(1.00, grd);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Sun disc and its bloom, placed from the grade's own azimuth/elevation so
  // the specular highlight agrees with wherever WORLD points the key light.
  const sx = ((grade.sunAzimuth % 360) / 360) * w;
  const sy = h * (0.5 - (grade.sunElevation / 180));
  const r = h * 0.42;
  const sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
  const sun = `${grade.sun.getHexString()}`;
  sg.addColorStop(0, '#ffffff');
  sg.addColorStop(0.06, `#${sun}`);
  sg.addColorStop(0.35, `#${sun}40`);
  sg.addColorStop(1, `#${sun}00`);
  ctx.fillStyle = sg;
  ctx.fillRect(0, 0, w, h);
  if (sx < r) { ctx.save(); ctx.translate(w, 0); ctx.fillStyle = sg; ctx.fillRect(-w, 0, w, h); ctx.restore(); }

  // Haze band on the horizon — aerial perspective, in the reflections too.
  const hz = ctx.createLinearGradient(0, h * 0.36, 0, h * 0.64);
  hz.addColorStop(0, `#${grade.haze.getHexString()}00`);
  hz.addColorStop(0.5, `#${grade.haze.getHexString()}b0`);
  hz.addColorStop(1, `#${grade.haze.getHexString()}00`);
  ctx.fillStyle = hz;
  ctx.fillRect(0, 0, w, h);
  return c;
}

export function skyEnvTexture(grade) {
  const t = canvasTexture(skyEnvCanvas(grade), {
    srgb: true, anisotropy: 1, wrap: THREE.RepeatWrapping, name: 'art:env',
  });
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

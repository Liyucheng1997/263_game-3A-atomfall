import * as THREE from 'three';
import { PALETTE_HEX as P } from './palette.js';
import { makeCanvas, canvasTexture } from './TextureForge.js';
import { mulberry32, hashSeed, Simplex, fbm2 } from '../core/Noise.js';

/**
 * Decal atlas.
 *
 * Every decal is an RGBA canvas with a genuinely irregular alpha edge — a
 * clean circle reads as a decal, a torn one reads as damage. Nothing here
 * uses a full-canvas composite fill, because that would flatten the alpha
 * channel and turn a bullet hole into a grey square.
 *
 * Consume with `art.decal(id)` for the texture, or `art.decalMaterial(id)`
 * for a ready-to-use transparent, depth-biased material.
 */

// ---------------------------------------------------------------------------
// primitives
// ---------------------------------------------------------------------------

/** Irregular blob: a polygon whose radius is modulated by noise. */
function blob(ctx, x, y, r, { jag = 0.35, points = 20, seed = 1, rot = 0, squash = 1 } = {}) {
  const sx = new Simplex(seed >>> 0);
  ctx.beginPath();
  for (let i = 0; i <= points; i++) {
    const a = (i / points) * Math.PI * 2 + rot;
    const n = fbm2(sx, Math.cos(a) * 1.6, Math.sin(a) * 1.6, 3);
    const rr = r * (1 + n * jag);
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr * squash;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** Soft radial falloff, optionally with an irregular outline clipped over it. */
function radial(ctx, x, y, r, stops) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  for (const [t, c] of stops) g.addColorStop(t, c);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Chew irregular bites out of whatever has been drawn, so no edge is clean. */
function erode(ctx, size, rng, { count = 40, radius = 0.06, bias = null } = {}) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < count; i++) {
    const a = rng() * Math.PI * 2;
    const d = bias ? bias * size * (0.6 + rng() * 0.6) : rng() * size * 0.5;
    const x = size / 2 + Math.cos(a) * d;
    const y = size / 2 + Math.sin(a) * d;
    blob(ctx, x, y, size * radius * (0.4 + rng()), { jag: 0.5, points: 10, seed: rng() * 1e6 });
    ctx.fillStyle = '#000';
    ctx.fill();
  }
  ctx.restore();
}

/** Speckle the alpha so the decal dissolves rather than stops. */
function dissolveEdge(ctx, size, rng, amount = 0.5) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 260 * amount; i++) {
    const a = rng() * Math.PI * 2;
    const d = size * (0.3 + rng() * 0.22);
    ctx.globalAlpha = 0.25 + rng() * 0.75;
    ctx.beginPath();
    ctx.arc(size / 2 + Math.cos(a) * d, size / 2 + Math.sin(a) * d, size * (0.006 + rng() * 0.022), 0, Math.PI * 2);
    ctx.fillStyle = '#000';
    ctx.fill();
  }
  ctx.restore();
}

function droplets(ctx, x, y, count, spread, color, rng, { dirX = 0, dirY = 0, sizeK = 1 } = {}) {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const t = rng();
    const a = rng() * Math.PI * 2;
    const d = spread * Math.pow(t, 0.6);
    const px = x + Math.cos(a) * d + dirX * d * 1.4;
    const py = y + Math.sin(a) * d + dirY * d * 1.4;
    const r = sizeK * spread * 0.05 * (0.2 + rng() * 1.1) * (1 - t * 0.6);
    blob(ctx, px, py, r, { jag: 0.5, points: 8, seed: rng() * 1e6, squash: 1 + rng() * 0.6 });
    ctx.fill();
    if (rng() > 0.75) {   // the little tail every drop leaves
      ctx.beginPath();
      ctx.ellipse(px + dirX * r * 3, py + dirY * r * 3, r * 0.4, r * 1.8, Math.atan2(dirY || 1, dirX || 0), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Hand-painted lettering: uneven baseline, uneven weight, drips. */
function handPainted(ctx, text, size, rng, {
  color = '#8e3b34', font = 'Impact,"Arial Black",sans-serif', scale = 0.14, drips = true, rot = -0.04,
} = {}) {
  ctx.save();
  ctx.translate(size / 2, size / 2);
  ctx.rotate(rot);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const words = text.split('\n');
  const fs = size * scale;
  ctx.font = `700 ${fs}px ${font}`;
  const lineH = fs * 1.16;
  const y0 = -((words.length - 1) * lineH) / 2;

  for (let li = 0; li < words.length; li++) {
    const chars = [...words[li]];
    const widths = chars.map((c) => ctx.measureText(c).width);
    const total = widths.reduce((a, b) => a + b, 0);
    let x = -total / 2;
    for (let i = 0; i < chars.length; i++) {
      const jy = (rng() - 0.5) * fs * 0.14;
      const jr = (rng() - 0.5) * 0.13;
      ctx.save();
      ctx.translate(x, y0 + li * lineH + jy);
      ctx.rotate(jr);
      ctx.globalAlpha = 0.62 + rng() * 0.38;
      ctx.fillStyle = color;
      ctx.fillText(chars[i], 0, 0);
      ctx.restore();
      if (drips && rng() > 0.72 && chars[i] !== ' ') {
        ctx.save();
        ctx.globalAlpha = 0.5 + rng() * 0.4;
        ctx.fillStyle = color;
        const dw = fs * (0.04 + rng() * 0.06);
        const dh = fs * (0.3 + rng() * 1.3);
        ctx.fillRect(x + widths[i] * 0.4, y0 + li * lineH + fs * 0.3, dw, dh);
        ctx.beginPath();
        ctx.arc(x + widths[i] * 0.4 + dw / 2, y0 + li * lineH + fs * 0.3 + dh, dw * 0.85, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      x += widths[i];
    }
  }
  ctx.restore();
}

/** Stencil lettering with the bridges a real stencil plate would leave. */
function stencilText(ctx, text, size, rng, { color = P.applianceButter, scale = 0.2, y = 0.5 } = {}) {
  const fs = size * scale;
  ctx.save();
  ctx.font = `700 ${fs}px Impact,Haettenschweiler,"Arial Narrow",sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  const lines = text.split('\n');
  const lineH = fs * 1.1;
  const y0 = size * y - ((lines.length - 1) * lineH) / 2;
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i], size / 2, y0 + i * lineH);

  // stencil bridges
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < lines.length; i++) {
    const yy = y0 + i * lineH;
    ctx.fillRect(0, yy - fs * 0.14, size, fs * 0.028);
    ctx.fillRect(0, yy + fs * 0.21, size, fs * 0.026);
  }
  // spray overspray / missed patches
  for (let i = 0; i < 60; i++) {
    ctx.globalAlpha = 0.3 + rng() * 0.7;
    ctx.beginPath();
    ctx.arc(rng() * size, y0 - fs * 0.5 + rng() * lineH * lines.length * 1.3, size * (0.004 + rng() * 0.018), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function trefoil(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.185, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, a - 0.524, a + 0.524);
    ctx.closePath();
    ctx.fill();
  }
  // punch the inner gap between the blades and the hub
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.30, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.185, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// the atlas
// ---------------------------------------------------------------------------

function impactHole(ctx, S, rng, { r, cracks, spallR, petals = 0 }) {
  const c = S / 2;
  // dust ring the round threw out
  radial(ctx, c, c, spallR, [
    [0, 'rgba(150,142,126,0.0)'],
    [0.45, 'rgba(150,142,126,0.30)'],
    [0.75, 'rgba(120,112,98,0.18)'],
    [1, 'rgba(120,112,98,0)'],
  ]);
  // radial cracking
  ctx.save();
  ctx.strokeStyle = 'rgba(30,26,22,0.65)';
  for (let i = 0; i < cracks; i++) {
    const a = rng() * Math.PI * 2;
    const len = spallR * (0.4 + rng() * 0.85);
    ctx.lineWidth = 1 + rng() * 2.4;
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a) * r * 0.8, c + Math.sin(a) * r * 0.8);
    let px = c, py = c, aa = a;
    for (let s = 0; s < 5; s++) {
      aa += (rng() - 0.5) * 0.6;
      px = c + Math.cos(aa) * (r + (len / 5) * (s + 1));
      py = c + Math.sin(aa) * (r + (len / 5) * (s + 1));
      ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
  // torn metal petals for the big calibres
  if (petals > 0) {
    ctx.fillStyle = 'rgba(160,158,150,0.5)';
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2 + rng() * 0.3;
      ctx.save();
      ctx.translate(c, c);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(r * 0.7, -r * 0.4);
      ctx.lineTo(r * 1.9, 0);
      ctx.lineTo(r * 0.7, r * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
  // the hole itself
  blob(ctx, c, c, r, { jag: 0.28, points: 14, seed: rng() * 1e6 });
  ctx.fillStyle = 'rgba(18,15,13,0.95)';
  ctx.fill();
  radial(ctx, c, c, r * 0.7, [[0, 'rgba(0,0,0,0.95)'], [1, 'rgba(0,0,0,0)']]);
}

export const DECAL_DEFS = {

  // ------------------------------------------------------------- ballistic --
  bullet_9mm: { size: 128, draw: (ctx, S, rng) => impactHole(ctx, S, rng, { r: S * 0.055, cracks: 7, spallR: S * 0.34 }) },
  bullet_rifle: { size: 128, draw: (ctx, S, rng) => impactHole(ctx, S, rng, { r: S * 0.075, cracks: 11, spallR: S * 0.46 }) },
  bullet_50cal: { size: 256, draw: (ctx, S, rng) => impactHole(ctx, S, rng, { r: S * 0.12, cracks: 14, spallR: S * 0.48, petals: 7 }) },
  bullet_shotgun: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      radial(ctx, c, c, S * 0.46, [[0, 'rgba(140,132,118,0.22)'], [1, 'rgba(140,132,118,0)']]);
      for (let i = 0; i < 11; i++) {
        const a = rng() * Math.PI * 2;
        const d = S * 0.34 * Math.pow(rng(), 0.55);
        const x = c + Math.cos(a) * d, y = c + Math.sin(a) * d;
        blob(ctx, x, y, S * (0.012 + rng() * 0.016), { jag: 0.4, points: 9, seed: rng() * 1e6 });
        ctx.fillStyle = 'rgba(20,17,14,0.92)';
        ctx.fill();
        radial(ctx, x, y, S * 0.05, [[0, 'rgba(120,112,98,0.3)'], [1, 'rgba(120,112,98,0)']]);
      }
    },
  },

  // ------------------------------------------------------------------ blood --
  blood_fresh: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      blob(ctx, c, c, S * 0.24, { jag: 0.42, points: 26, seed: rng() * 1e6, squash: 0.82 });
      ctx.fillStyle = 'rgba(96,20,16,0.94)';
      ctx.fill();
      blob(ctx, c, c, S * 0.15, { jag: 0.5, points: 20, seed: rng() * 1e6 });
      ctx.fillStyle = 'rgba(58,10,8,0.95)';
      ctx.fill();
      droplets(ctx, c, c, 60, S * 0.4, 'rgba(96,20,16,0.85)', rng);
      erode(ctx, S, rng, { count: 18, radius: 0.05, bias: 0.26 });
    },
  },
  blood_dried: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      blob(ctx, c, c, S * 0.26, { jag: 0.45, points: 28, seed: rng() * 1e6, squash: 0.9 });
      ctx.fillStyle = 'rgba(62,26,20,0.88)';
      ctx.fill();
      blob(ctx, c, c, S * 0.17, { jag: 0.5, points: 22, seed: rng() * 1e6 });
      ctx.fillStyle = 'rgba(40,17,14,0.9)';
      ctx.fill();
      // dried blood cracks and lifts at the rim
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = '#000';
      ctx.lineCap = 'round';
      for (let i = 0; i < 30; i++) {
        // Start each check at its own radius and let it wander, or they all
        // converge on the centre and the stain reads as a bow tie.
        const a = rng() * Math.PI * 2;
        const r0 = S * (0.09 + rng() * 0.13);
        let x = c + Math.cos(a) * r0, y = c + Math.sin(a) * r0;
        let aa = a + (rng() - 0.5) * 2.4;
        ctx.lineWidth = 0.6 + rng() * 1.3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 3; k++) {
          aa += (rng() - 0.5) * 1.1;
          x += Math.cos(aa) * S * 0.028;
          y += Math.sin(aa) * S * 0.028;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
      droplets(ctx, c, c, 34, S * 0.38, 'rgba(62,26,20,0.7)', rng);
      dissolveEdge(ctx, S, rng, 0.7);
    },
  },
  blood_spray: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      droplets(ctx, c * 0.6, c, 130, S * 0.42, 'rgba(88,18,15,0.85)', rng, { dirX: 0.5, dirY: 0.1, sizeK: 0.8 });
      droplets(ctx, c * 0.6, c, 40, S * 0.22, 'rgba(58,10,8,0.9)', rng, { dirX: 0.4, dirY: 0.05, sizeK: 1.4 });
    },
  },
  blood_pool: {
    size: 512,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      blob(ctx, c, c, S * 0.36, { jag: 0.3, points: 34, seed: rng() * 1e6, squash: 0.7 });
      ctx.fillStyle = 'rgba(52,14,11,0.95)';
      ctx.fill();
      blob(ctx, c, c, S * 0.3, { jag: 0.32, points: 30, seed: rng() * 1e6, squash: 0.7 });
      ctx.fillStyle = 'rgba(30,8,7,0.97)';
      ctx.fill();
      // the pale dried tide line every pool leaves behind
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.strokeStyle = 'rgba(120,70,52,0.5)';
      ctx.lineWidth = S * 0.012;
      blob(ctx, c, c, S * 0.335, { jag: 0.3, points: 34, seed: rng() * 1e6, squash: 0.7 });
      ctx.stroke();
      ctx.restore();
      droplets(ctx, c, c, 50, S * 0.46, 'rgba(52,14,11,0.75)', rng);
    },
  },

  // ------------------------------------------------------------------- fire --
  scorch_small: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      radial(ctx, c, c, S * 0.44, [
        [0, 'rgba(16,13,11,0.9)'], [0.35, 'rgba(28,23,19,0.7)'],
        [0.7, 'rgba(52,44,36,0.32)'], [1, 'rgba(52,44,36,0)'],
      ]);
      erode(ctx, S, rng, { count: 34, radius: 0.07, bias: 0.34 });
      dissolveEdge(ctx, S, rng, 0.9);
    },
  },
  scorch_large: {
    size: 512,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      radial(ctx, c, c, S * 0.48, [
        [0, 'rgba(10,8,7,0.94)'], [0.28, 'rgba(24,19,16,0.78)'],
        [0.62, 'rgba(46,38,31,0.4)'], [1, 'rgba(46,38,31,0)'],
      ]);
      // licks of soot reaching outward
      ctx.save();
      for (let i = 0; i < 22; i++) {
        const a = rng() * Math.PI * 2;
        const l = S * (0.2 + rng() * 0.24);
        ctx.globalAlpha = 0.2 + rng() * 0.3;
        ctx.fillStyle = '#1b1614';
        ctx.beginPath();
        ctx.moveTo(c, c);
        ctx.quadraticCurveTo(c + Math.cos(a + 0.2) * l * 0.7, c + Math.sin(a + 0.2) * l * 0.7,
          c + Math.cos(a) * l, c + Math.sin(a) * l);
        ctx.quadraticCurveTo(c + Math.cos(a - 0.2) * l * 0.7, c + Math.sin(a - 0.2) * l * 0.7, c, c);
        ctx.fill();
      }
      ctx.restore();
      erode(ctx, S, rng, { count: 44, radius: 0.06, bias: 0.36 });
      dissolveEdge(ctx, S, rng, 1);
    },
  },
  burn_streak: {
    size: 256,
    draw: (ctx, S, rng) => {
      const g = ctx.createLinearGradient(0, S, 0, 0);
      g.addColorStop(0, 'rgba(14,11,9,0.85)');
      g.addColorStop(0.45, 'rgba(26,21,18,0.5)');
      g.addColorStop(1, 'rgba(40,33,27,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(S * 0.3, S);
      ctx.quadraticCurveTo(S * 0.18, S * 0.4, S * 0.4, 0);
      ctx.lineTo(S * 0.62, 0);
      ctx.quadraticCurveTo(S * 0.84, S * 0.42, S * 0.7, S);
      ctx.closePath();
      ctx.fill();
      erode(ctx, S, rng, { count: 50, radius: 0.05 });
    },
  },
  oil_stain: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      blob(ctx, c, c, S * 0.3, { jag: 0.36, points: 30, seed: rng() * 1e6, squash: 0.85 });
      ctx.fillStyle = 'rgba(14,12,11,0.82)';
      ctx.fill();
      blob(ctx, c, c, S * 0.19, { jag: 0.4, points: 24, seed: rng() * 1e6 });
      ctx.fillStyle = 'rgba(8,7,7,0.92)';
      ctx.fill();
      // the thin brown fringe where oil has soaked outward
      ctx.save();
      ctx.globalCompositeOperation = 'destination-over';
      radial(ctx, c, c, S * 0.42, [[0, 'rgba(46,34,22,0.4)'], [1, 'rgba(46,34,22,0)']]);
      ctx.restore();
      droplets(ctx, c, c, 26, S * 0.36, 'rgba(14,12,11,0.7)', rng);
    },
  },
  oil_drip: {
    size: 128,
    draw: (ctx, S, rng) => {
      ctx.fillStyle = 'rgba(12,10,9,0.85)';
      for (let i = 0; i < 4; i++) {
        const x = S * (0.3 + rng() * 0.4);
        const w = S * (0.02 + rng() * 0.03);
        const h = S * (0.3 + rng() * 0.6);
        const y = S * rng() * 0.2;
        ctx.fillRect(x, y, w, h);
        ctx.beginPath();
        ctx.arc(x + w / 2, y + h, w * 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    },
  },

  // -------------------------------------------------------------- graffiti --
  graffiti_still_here: {
    size: 512,
    draw: (ctx, S, rng) => handPainted(ctx, 'WE ARE\nSTILL HERE', S, rng, { color: 'rgba(142,59,52,0.9)', scale: 0.14 }),
  },
  graffiti_dont_drink: {
    size: 512,
    draw: (ctx, S, rng) => handPainted(ctx, "DON'T DRINK\nTHE WATER", S, rng, { color: 'rgba(40,44,36,0.9)', scale: 0.12, rot: 0.03 }),
  },
  graffiti_they_lied: {
    size: 512,
    draw: (ctx, S, rng) => handPainted(ctx, 'THEY LIED', S, rng, { color: 'rgba(142,59,52,0.92)', scale: 0.19, rot: -0.07 }),
  },
  graffiti_go_back: {
    size: 512,
    draw: (ctx, S, rng) => handPainted(ctx, 'GO BACK', S, rng, { color: 'rgba(28,26,24,0.9)', scale: 0.2, rot: 0.05 }),
  },
  graffiti_tally: {
    size: 256,
    draw: (ctx, S, rng) => {
      ctx.strokeStyle = 'rgba(40,34,28,0.85)';
      ctx.lineCap = 'round';
      for (let g = 0; g < 5; g++) {
        const x0 = S * (0.12 + g * 0.18);
        for (let i = 0; i < 4; i++) {
          ctx.lineWidth = 2 + rng() * 3;
          ctx.globalAlpha = 0.55 + rng() * 0.45;
          ctx.beginPath();
          ctx.moveTo(x0 + i * S * 0.028 + (rng() - 0.5) * 3, S * 0.32 + (rng() - 0.5) * 6);
          ctx.lineTo(x0 + i * S * 0.028 + (rng() - 0.5) * 6, S * 0.66 + (rng() - 0.5) * 6);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(x0 - S * 0.02, S * 0.62);
        ctx.lineTo(x0 + S * 0.13, S * 0.34);
        ctx.stroke();
      }
    },
  },

  // ------------------------------------------------------- stencils / signs --
  rad_trefoil: {
    size: 256,
    draw: (ctx, S, rng) => {
      trefoil(ctx, S / 2, S / 2, S * 0.38, P.applianceButter);
      erode(ctx, S, rng, { count: 22, radius: 0.045 });
    },
  },
  rad_trefoil_stencil: {
    size: 256,
    draw: (ctx, S, rng) => {
      trefoil(ctx, S / 2, S * 0.42, S * 0.3, 'rgba(28,26,22,0.88)');
      stencilText(ctx, 'RADIATION', S, rng, { color: 'rgba(28,26,22,0.88)', scale: 0.11, y: 0.84 });
      erode(ctx, S, rng, { count: 26, radius: 0.04 });
    },
  },
  stencil_danger: {
    size: 512,
    draw: (ctx, S, rng) => stencilText(ctx, 'DANGER', S, rng, { color: 'rgba(196,42,36,0.9)', scale: 0.24 }),
  },
  stencil_fallout_shelter: {
    size: 512,
    draw: (ctx, S, rng) => {
      trefoil(ctx, S / 2, S * 0.28, S * 0.16, 'rgba(214,190,110,0.9)');
      stencilText(ctx, 'FALLOUT\nSHELTER', S, rng, { color: 'rgba(214,190,110,0.9)', scale: 0.17, y: 0.66 });
    },
  },
  stencil_keep_out: {
    size: 512,
    draw: (ctx, S, rng) => stencilText(ctx, 'KEEP OUT', S, rng, { color: 'rgba(226,214,184,0.85)', scale: 0.19 }),
  },
  stencil_quarantine: {
    size: 512,
    draw: (ctx, S, rng) => stencilText(ctx, 'QUARANTINE\nZONE', S, rng, { color: 'rgba(196,42,36,0.85)', scale: 0.15 }),
  },
  stencil_no_entry: {
    size: 512,
    draw: (ctx, S, rng) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(196,42,36,0.85)';
      ctx.lineWidth = S * 0.05;
      ctx.beginPath();
      ctx.arc(S / 2, S * 0.4, S * 0.22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(S * 0.34, S * 0.24);
      ctx.lineTo(S * 0.66, S * 0.56);
      ctx.stroke();
      ctx.restore();
      stencilText(ctx, 'NO ENTRY', S, rng, { color: 'rgba(196,42,36,0.85)', scale: 0.14, y: 0.8 });
      erode(ctx, S, rng, { count: 30, radius: 0.035 });
    },
  },

  // ------------------------------------------------------- faction marks ----
  faction_raider: {
    size: 256,
    draw: (ctx, S, rng) => {
      // Crude spiked skull, painted fast and angry.
      ctx.save();
      ctx.strokeStyle = 'rgba(120,30,26,0.9)';
      ctx.lineWidth = S * 0.035;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(S / 2, S * 0.46, S * 0.2, Math.PI * 0.1, Math.PI * 0.9, true);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(S * 0.32, S * 0.5); ctx.lineTo(S * 0.4, S * 0.66);
      ctx.lineTo(S * 0.6, S * 0.66); ctx.lineTo(S * 0.68, S * 0.5);
      ctx.stroke();
      ctx.fillStyle = 'rgba(120,30,26,0.9)';
      ctx.beginPath(); ctx.arc(S * 0.42, S * 0.44, S * 0.045, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(S * 0.58, S * 0.44, S * 0.045, 0, Math.PI * 2); ctx.fill();
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI * 0.8 + i * 0.35;
        ctx.beginPath();
        ctx.moveTo(S / 2 + Math.cos(a) * S * 0.2, S * 0.46 + Math.sin(a) * S * 0.2);
        ctx.lineTo(S / 2 + Math.cos(a) * S * 0.32, S * 0.46 + Math.sin(a) * S * 0.32);
        ctx.stroke();
      }
      ctx.restore();
      erode(ctx, S, rng, { count: 26, radius: 0.04 });
    },
  },
  faction_civil_defense: {
    size: 256,
    draw: (ctx, S, rng) => {
      ctx.save();
      ctx.fillStyle = 'rgba(58,74,100,0.9)';
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, S * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.moveTo(S / 2, S * 0.24);
      ctx.lineTo(S * 0.74, S * 0.66);
      ctx.lineTo(S * 0.26, S * 0.66);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      stencilText(ctx, 'C D', S, rng, { color: 'rgba(226,214,184,0.9)', scale: 0.13, y: 0.55 });
      erode(ctx, S, rng, { count: 24, radius: 0.04 });
    },
  },
  faction_vaultcor: {
    size: 256,
    draw: (ctx, S, rng) => {
      ctx.save();
      ctx.strokeStyle = 'rgba(74,91,107,0.9)';
      ctx.lineWidth = S * 0.05;
      ctx.beginPath();
      ctx.arc(S / 2, S * 0.44, S * 0.22, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(S / 2 + Math.cos(a) * S * 0.22, S * 0.44 + Math.sin(a) * S * 0.22);
        ctx.lineTo(S / 2 + Math.cos(a) * S * 0.3, S * 0.44 + Math.sin(a) * S * 0.3);
        ctx.stroke();
      }
      ctx.restore();
      stencilText(ctx, 'VAULT-COR', S, rng, { color: 'rgba(74,91,107,0.9)', scale: 0.1, y: 0.82 });
      erode(ctx, S, rng, { count: 22, radius: 0.035 });
    },
  },

  // ------------------------------------------------------------ environment --
  water_stain: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      for (let i = 3; i >= 0; i--) {
        blob(ctx, c, c, S * (0.16 + i * 0.06), { jag: 0.3, points: 26, seed: rng() * 1e6, squash: 0.85 });
        ctx.strokeStyle = `rgba(86,74,56,${0.18 + i * 0.06})`;
        ctx.lineWidth = S * 0.012;
        ctx.stroke();
        ctx.fillStyle = `rgba(96,84,64,${0.06 + i * 0.02})`;
        ctx.fill();
      }
      dissolveEdge(ctx, S, rng, 0.6);
    },
  },
  water_streak: {
    size: 256,
    draw: (ctx, S, rng) => {
      for (let i = 0; i < 12; i++) {
        const x = S * rng();
        const w = S * (0.01 + rng() * 0.045);
        const g = ctx.createLinearGradient(0, 0, 0, S);
        g.addColorStop(0, 'rgba(70,62,48,0.0)');
        g.addColorStop(0.15, `rgba(70,62,48,${0.25 + rng() * 0.35})`);
        g.addColorStop(1, 'rgba(70,62,48,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, 0, w, S);
      }
    },
  },
  moss_patch: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      blob(ctx, c, c, S * 0.3, { jag: 0.5, points: 30, seed: rng() * 1e6 });
      ctx.fillStyle = 'rgba(74,86,52,0.6)';
      ctx.fill();
      for (let i = 0; i < 320; i++) {
        const a = rng() * Math.PI * 2;
        const d = S * 0.33 * Math.pow(rng(), 0.6);
        ctx.fillStyle = rng() > 0.5 ? 'rgba(92,102,64,0.7)' : 'rgba(58,68,40,0.7)';
        ctx.beginPath();
        ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, S * (0.004 + rng() * 0.014), 0, Math.PI * 2);
        ctx.fill();
      }
      dissolveEdge(ctx, S, rng, 1);
    },
  },
  mould_patch: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      blob(ctx, c, c, S * 0.32, { jag: 0.55, points: 32, seed: rng() * 1e6 });
      ctx.fillStyle = 'rgba(48,44,36,0.55)';
      ctx.fill();
      for (let i = 0; i < 240; i++) {
        const a = rng() * Math.PI * 2;
        const d = S * 0.34 * Math.pow(rng(), 0.5);
        ctx.fillStyle = 'rgba(28,26,22,0.6)';
        ctx.beginPath();
        ctx.arc(c + Math.cos(a) * d, c + Math.sin(a) * d, S * (0.006 + rng() * 0.02), 0, Math.PI * 2);
        ctx.fill();
      }
      dissolveEdge(ctx, S, rng, 1);
    },
  },
  crack_web: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      ctx.strokeStyle = 'rgba(34,30,26,0.75)';
      ctx.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        let a = rng() * Math.PI * 2;
        let x = c, y = c;
        ctx.lineWidth = 1 + rng() * 2.6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let s = 0; s < 7; s++) {
          a += (rng() - 0.5) * 0.9;
          x += Math.cos(a) * S * 0.06;
          y += Math.sin(a) * S * 0.06;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    },
  },
  tire_skid: {
    size: 512,
    draw: (ctx, S, rng) => {
      const g = ctx.createLinearGradient(0, 0, S, 0);
      g.addColorStop(0, 'rgba(20,18,17,0)');
      g.addColorStop(0.25, 'rgba(20,18,17,0.75)');
      g.addColorStop(0.8, 'rgba(20,18,17,0.5)');
      g.addColorStop(1, 'rgba(20,18,17,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, S * 0.4, S, S * 0.2);
      ctx.save();
      ctx.globalCompositeOperation = 'destination-out';
      for (let x = 0; x < S; x += S * 0.03) {
        ctx.globalAlpha = 0.2 + rng() * 0.5;
        ctx.fillRect(x, S * 0.4, S * 0.012, S * 0.2);
      }
      ctx.restore();
      dissolveEdge(ctx, S, rng, 0.5);
    },
  },
  dust_ring: {
    size: 256,
    draw: (ctx, S, rng) => {
      const c = S / 2;
      radial(ctx, c, c, S * 0.46, [
        [0, 'rgba(200,177,137,0)'], [0.58, 'rgba(200,177,137,0)'],
        [0.72, 'rgba(200,177,137,0.4)'], [1, 'rgba(200,177,137,0)'],
      ]);
      dissolveEdge(ctx, S, rng, 1);
    },
  },
  hand_print: {
    size: 256,
    draw: (ctx, S, rng) => {
      ctx.save();
      ctx.fillStyle = 'rgba(72,26,20,0.75)';
      ctx.translate(S / 2, S * 0.56);
      // palm
      ctx.beginPath();
      ctx.ellipse(0, S * 0.06, S * 0.13, S * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();
      // fingers
      for (let i = 0; i < 4; i++) {
        const a = -Math.PI / 2 + (i - 1.5) * 0.3;
        ctx.save();
        ctx.rotate(a + Math.PI / 2);
        ctx.beginPath();
        ctx.ellipse(0, -S * 0.19, S * 0.032, S * 0.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.save();
      ctx.rotate(-0.9);
      ctx.beginPath();
      ctx.ellipse(-S * 0.02, -S * 0.16, S * 0.036, S * 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.restore();
      erode(ctx, S, rng, { count: 34, radius: 0.03 });
    },
  },
};

for (const [id, d] of Object.entries(DECAL_DEFS)) d.id = id;
export const DECAL_IDS = Object.keys(DECAL_DEFS);

export function makeDecalCanvas(id) {
  const def = DECAL_DEFS[id];
  if (!def) return null;
  const S = def.size;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const rng = mulberry32(hashSeed(id));
  def.draw(ctx, S, rng);
  return c;
}

export function decalTexture(id, { anisotropy = 1 } = {}) {
  const c = makeDecalCanvas(id);
  if (!c) return null;
  return canvasTexture(c, {
    srgb: true, anisotropy, wrap: THREE.ClampToEdgeWrapping, name: `decal:${id}`,
  });
}

/** A material ready for `DecalGeometry` or a poly-offset quad. */
export function decalMaterial(id, tex, overrides = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    roughness: 0.9,
    metalness: 0,
    ...overrides,
  });
  m.name = `decal:${id}`;
  return m;
}

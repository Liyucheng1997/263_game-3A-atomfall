import * as THREE from 'three';
import { C, Rng, planeGeo, put, rot } from './StoryKit.js';

/**
 * Environmental writing.
 *
 * A wasteland's writing is desperate and short. Nothing here explains a scene —
 * the rule is that the words are always *about something else*: a shopping
 * list, a work order, a name repeated until the pencil ran out. When words and
 * props say the same thing, the props lose.
 *
 * Everything is a canvas texture, generated once, cached by key. ART's
 * `sign()` / `decal()` are preferred when that module has landed.
 */

const HEX = (n) => `#${n.toString(16).padStart(6, '0')}`;

const _cache = new Map();
function cached(key, make) {
  let t = _cache.get(key);
  if (!t) {
    t = make();
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    _cache.set(key, t);
  }
  return t;
}

export function disposeWritingCache() {
  for (const t of _cache.values()) t.dispose();
  _cache.clear();
}

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

const SANS = '"Arial Black", "Helvetica Neue", Impact, sans-serif';
const SLAB = 'Rockwell, Georgia, "Times New Roman", serif';
const MONO = '"Courier New", Consolas, monospace';
const HAND = '"Comic Sans MS", "Bradley Hand", cursive, sans-serif';

/** Rough up an alpha canvas so nothing looks laser-printed. */
function weather(g, w, h, seed, amount = 0.5) {
  const rng = new Rng(seed);
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 220 * amount; i++) {
    g.globalAlpha = rng.range(0.1, 0.75);
    g.beginPath();
    g.arc(rng.range(0, w), rng.range(0, h), rng.range(1, 9), 0, Math.PI * 2);
    g.fill();
  }
  for (let i = 0; i < 26 * amount; i++) {
    g.globalAlpha = rng.range(0.2, 0.9);
    g.fillRect(rng.range(0, w), rng.range(0, h), rng.range(2, 40), rng.range(1, 4));
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

/** Spray-can drips below a stroke — the giveaway of a hurried hand. */
function drips(g, x, y, w, color, seed, count = 5) {
  const rng = new Rng(seed);
  g.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const dx = x + rng.range(0, w);
    const len = rng.range(8, 46);
    g.globalAlpha = rng.range(0.35, 0.8);
    g.fillRect(dx, y, rng.range(1.5, 3.5), len);
    g.beginPath();
    g.arc(dx + 1, y + len, rng.range(1.5, 3), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// graffiti and slogans
// ---------------------------------------------------------------------------

/** Sprayed graffiti. Terse by design — long graffiti reads as a author's note. */
export function graffitiTexture(text, {
  color = C.vinylRed, size = 128, w = 512, h = 256, seed = 1, font = SANS, drip = true,
} = {}) {
  return cached(`graf|${text}|${color}|${w}|${h}|${size}`, () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    const col = HEX(color);
    g.clearRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';

    const lines = text.split('\n');
    const lh = size * 1.02;
    const y0 = h / 2 - ((lines.length - 1) * lh) / 2;
    const rng = new Rng(seed);

    for (let i = 0; i < lines.length; i++) {
      const y = y0 + i * lh;
      g.save();
      g.translate(w / 2 + rng.jit(8), y);
      g.rotate(rng.jit(0.035));
      // overspray halo
      g.font = `${size}px ${font}`;
      g.globalAlpha = 0.28;
      g.filter = 'blur(6px)';
      g.fillStyle = col;
      g.fillText(lines[i], 0, 0);
      g.filter = 'none';
      g.globalAlpha = 1;
      g.fillText(lines[i], 0, 0);
      g.restore();
      if (drip) drips(g, w * 0.2, y + size * 0.4, w * 0.6, col, seed + i, 4);
    }
    weather(g, w, h, seed, 0.8);
    return new THREE.CanvasTexture(c);
  });
}

/** Stencilled official lettering — authority, sprayed through a plate. */
export function stencilTexture(text, {
  color = C.applianceButter, size = 74, w = 512, h = 160, seed = 2,
} = {}) {
  return cached(`sten|${text}|${color}|${w}|${h}`, () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = HEX(color);
    const lines = text.split('\n');
    const lh = size * 1.15;
    const y0 = h / 2 - ((lines.length - 1) * lh) / 2;
    for (let i = 0; i < lines.length; i++) {
      g.font = `${size}px ${SANS}`;
      g.fillText(lines[i], w / 2, y0 + i * lh);
    }
    // stencil bridges
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < lines.length; i++) {
      const y = y0 + i * lh;
      g.fillRect(0, y - size * 0.12, w, 5);
      g.fillRect(0, y + size * 0.2, w, 5);
    }
    g.globalCompositeOperation = 'source-over';
    weather(g, w, h, seed, 1.1);
    return new THREE.CanvasTexture(c);
  });
}

/** Scratched tally marks. Days, or people, or trips to the surface. */
export function tallyTexture({
  count = 47, color = C.boneWhite, w = 512, h = 256, seed = 3, breakAt = -1,
} = {}) {
  return cached(`tally|${count}|${w}|${breakAt}`, () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    const rng = new Rng(seed);
    g.strokeStyle = HEX(color);
    g.lineCap = 'round';
    const perRow = 40;
    let i = 0;
    while (i < count) {
      const rowIdx = Math.floor(i / perRow);
      const inRow = i % perRow;
      const group = Math.floor(inRow / 5);
      const inGroup = inRow % 5;
      const x = 22 + group * 46 + inGroup * 7.5;
      const y = 30 + rowIdx * 46;
      g.lineWidth = rng.range(1.6, 3.2);
      g.globalAlpha = rng.range(0.55, 1);
      g.beginPath();
      if (inGroup === 4) {
        g.moveTo(x - 30, y + 2);
        g.lineTo(x + 4, y + 30);
      } else {
        g.moveTo(x + rng.jit(1.2), y);
        g.lineTo(x + rng.jit(2.5), y + 32);
      }
      g.stroke();
      i++;
      if (i === breakAt) break;
    }
    // the last mark that stops halfway
    if (breakAt > 0) {
      const rowIdx = Math.floor(breakAt / perRow);
      const inRow = breakAt % perRow;
      const x = 22 + Math.floor(inRow / 5) * 46 + (inRow % 5) * 7.5;
      const y = 30 + rowIdx * 46;
      g.globalAlpha = 0.9;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 1, y + 11);
      g.stroke();
    }
    g.globalAlpha = 1;
    weather(g, w, h, seed, 0.4);
    return new THREE.CanvasTexture(c);
  });
}

/** One name, written until there was no more wall. */
export function nameWallTexture(name, { color = C.boneShadow, w = 512, h = 512, seed = 4 } = {}) {
  return cached(`namewall|${name}`, () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    const rng = new Rng(seed);
    g.fillStyle = HEX(color);
    for (let i = 0; i < 190; i++) {
      const s = rng.range(12, 34);
      g.save();
      g.translate(rng.range(10, w - 40), rng.range(20, h - 10));
      g.rotate(rng.jit(0.28));
      g.globalAlpha = rng.range(0.25, 0.95);
      g.font = `${s}px ${rng.chance(0.4) ? HAND : MONO}`;
      g.fillText(name, 0, 0);
      g.restore();
    }
    g.globalAlpha = 1;
    weather(g, w, h, seed, 0.7);
    return new THREE.CanvasTexture(c);
  });
}

/** Chalk route marks: arrows and a scrawled distance. Someone mapped a way out. */
export function chalkMarksTexture({ label = '3 MI', color = 0xd8d6cc, w = 256, h = 256, seed = 5 } = {}) {
  return cached(`chalk|${label}`, () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    const col = HEX(color);
    g.strokeStyle = col;
    g.fillStyle = col;
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.globalAlpha = 0.85;
    g.beginPath();
    g.moveTo(40, 190); g.lineTo(150, 90);
    g.moveTo(150, 90); g.lineTo(150, 140);
    g.moveTo(150, 90); g.lineTo(100, 90);
    g.stroke();
    g.font = `44px ${HAND}`;
    g.fillText(label, 44, 236);
    g.globalAlpha = 1;
    weather(g, w, h, seed, 1.3);
    return new THREE.CanvasTexture(c);
  });
}

// ---------------------------------------------------------------------------
// ground decals
// ---------------------------------------------------------------------------

function footShape(g, x, y, len, ang, alpha) {
  g.save();
  g.translate(x, y);
  g.rotate(ang);
  g.globalAlpha = alpha;
  g.beginPath();
  g.ellipse(0, 0, len * 0.3, len * 0.5, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(0, -len * 0.62, len * 0.22, len * 0.2, 0, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

/** A trail of prints in the dust. Sizes tell you who walked away. */
export function footprintsTexture({
  sets = [22, 15, 13, 12], w = 512, h = 512, color = 0x4a4034, seed = 6,
} = {}) {
  return cached(`feet|${sets.join(',')}`, () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    const rng = new Rng(seed);
    g.fillStyle = HEX(color);
    const lanes = sets.length;
    for (let s = 0; s < lanes; s++) {
      const laneX = (w / (lanes + 1)) * (s + 1) + rng.jit(20);
      const len = sets[s];
      const steps = Math.floor(h / (len * 2.4));
      for (let i = 0; i < steps; i++) {
        const y = h - 20 - i * (len * 2.4) - rng.jit(6);
        const side = i % 2 ? 1 : -1;
        footShape(g, laneX + side * len * 0.5 + rng.jit(3), y, len,
          rng.jit(0.14), Math.max(0.12, 0.85 - i * 0.05) * rng.range(0.7, 1));
      }
    }
    weather(g, w, h, seed, 1.6);
    return new THREE.CanvasTexture(c);
  });
}

/**
 * The flash shadows: a bleached wall keeps the outline of whatever stood in
 * front of it. Nobody has to explain what happened here.
 */
export function flashShadowTexture({ w = 512, h = 384, color = 0x3b3630, seed = 7 } = {}) {
  return cached('flashshadow', () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = HEX(color);

    const figure = (x, scale, bag, stride) => {
      g.save();
      g.translate(x, h);
      g.scale(scale, scale);
      // legs
      g.beginPath();
      g.moveTo(-8, 0); g.lineTo(-14 - stride * 8, -2); g.lineTo(-4, -110); g.lineTo(6, -110);
      g.closePath(); g.fill();
      g.beginPath();
      g.moveTo(8, 0); g.lineTo(18 + stride * 10, -2); g.lineTo(10, -110); g.lineTo(0, -110);
      g.closePath(); g.fill();
      // torso
      g.beginPath();
      g.moveTo(-16, -100); g.lineTo(16, -100); g.lineTo(13, -190); g.lineTo(-13, -190);
      g.closePath(); g.fill();
      // head
      g.beginPath(); g.arc(0, -208, 19, 0, Math.PI * 2); g.fill();
      // arms
      g.save(); g.translate(-14, -180); g.rotate(0.24);
      g.fillRect(-7, 0, 12, 82); g.restore();
      if (bag) {
        g.save(); g.translate(16, -180); g.rotate(-0.12);
        g.fillRect(-5, 0, 12, 76); g.restore();
        g.fillRect(14, -108, 40, 34);      // the suitcase
        g.fillRect(30, -114, 8, 8);
      } else {
        g.save(); g.translate(16, -180); g.rotate(-0.3);
        g.fillRect(-5, 0, 12, 80); g.restore();
      }
      g.restore();
    };

    figure(150, 1.0, true, 0.6);
    figure(268, 0.72, false, 1.0);
    // the dog, three paces ahead
    g.save();
    g.translate(360, h - 6);
    g.beginPath();
    g.ellipse(0, -34, 40, 18, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.arc(38, -48, 15, 0, Math.PI * 2); g.fill();
    g.fillRect(46, -54, 18, 9);
    for (const px of [-28, -14, 16, 30]) g.fillRect(px, -36, 8, 36);
    g.beginPath(); g.moveTo(-38, -40); g.lineTo(-62, -62); g.lineTo(-56, -66); g.lineTo(-34, -46);
    g.closePath(); g.fill();
    g.restore();

    weather(g, w, h, seed, 0.9);
    return new THREE.CanvasTexture(c);
  });
}

// ---------------------------------------------------------------------------
// printed matter
// ---------------------------------------------------------------------------

/** Civil-defence drill poster. Cheerful instructions for the end of the world. */
export function drillPosterTexture({ w = 384, h = 512, seed = 8, variant = 0 } = {}) {
  return cached(`drill|${variant}`, () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = HEX(C.applianceCream);
    g.fillRect(0, 0, w, h);
    g.fillStyle = HEX(C.dieselBlue);
    g.fillRect(0, 0, w, 92);
    g.fillStyle = HEX(C.applianceButter);
    g.textAlign = 'center';
    g.font = `54px ${SANS}`;
    g.fillText(variant ? 'BE READY' : 'DUCK', w / 2, 62);

    // trefoil
    g.fillStyle = HEX(C.dieselBlue);
    g.save();
    g.translate(w / 2, 190);
    g.beginPath(); g.arc(0, 0, 16, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 62, a - 0.52, a + 0.52); g.closePath(); g.fill();
    }
    g.restore();

    // the little figure under the little desk
    g.fillStyle = HEX(C.charcoal);
    g.fillRect(96, 372, 190, 10);
    g.fillRect(102, 382, 12, 62);
    g.fillRect(268, 382, 12, 62);
    g.beginPath(); g.arc(168, 396, 22, 0, Math.PI * 2); g.fill();
    g.fillRect(150, 412, 44, 34);
    g.fillRect(136, 402, 20, 12);
    g.fillRect(188, 402, 20, 12);

    g.fillStyle = HEX(C.vinylRed);
    g.font = `40px ${SLAB}`;
    g.fillText(variant ? 'AND COVER' : 'AND COVER', w / 2, 340);
    g.fillStyle = HEX(C.charcoal);
    g.font = `21px ${SLAB}`;
    g.fillText('OFFICE OF CIVIL PREPAREDNESS', w / 2, 486);

    const rng = new Rng(seed);
    g.globalAlpha = 0.09;
    for (let i = 0; i < 160; i++) {
      g.fillStyle = rng.chance(0.5) ? '#000' : '#fff';
      g.fillRect(rng.range(0, w), rng.range(0, h), rng.range(1, 22), rng.range(1, 5));
    }
    g.globalAlpha = 1;
    return new THREE.CanvasTexture(c);
  });
}

/** Bus timetable. Six departures a day, and one of them was at 7:40. */
export function timetableTexture({ w = 256, h = 384, seed = 9 } = {}) {
  return cached('timetable', () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = HEX(C.applianceCream);
    g.fillRect(0, 0, w, h);
    g.fillStyle = HEX(C.oliveDeep);
    g.fillRect(0, 0, w, 54);
    g.fillStyle = HEX(C.applianceButter);
    g.textAlign = 'center';
    g.font = `27px ${SANS}`;
    g.fillText('COLD SPRING', w / 2, 26);
    g.font = `17px ${SANS}`;
    g.fillText('MOTOR COACH · WEEKDAYS', w / 2, 46);

    g.textAlign = 'left';
    g.fillStyle = HEX(C.charcoal);
    const rows = [
      ['6 : 05', 'MILL RD'], ['7 : 40', 'CITY  EXPRESS'], ['9 : 15', 'MILL RD'],
      ['12 : 30', 'CITY'], ['16 : 10', 'MILL RD'], ['18 : 45', 'CITY  LAST'],
    ];
    g.font = `23px ${MONO}`;
    for (let i = 0; i < rows.length; i++) {
      const y = 96 + i * 44;
      g.fillText(rows[i][0], 18, y);
      g.font = `15px ${MONO}`;
      g.fillText(rows[i][1], 128, y);
      g.font = `23px ${MONO}`;
      g.globalAlpha = 0.25;
      g.fillRect(14, y + 12, w - 28, 1);
      g.globalAlpha = 1;
    }
    const rng = new Rng(seed);
    g.globalAlpha = 0.12;
    for (let i = 0; i < 200; i++) {
      g.fillStyle = rng.chance(0.5) ? '#000' : '#c8b189';
      g.fillRect(rng.range(0, w), rng.range(0, h), rng.range(1, 30), rng.range(1, 4));
    }
    g.globalAlpha = 1;
    return new THREE.CanvasTexture(c);
  });
}

/** Hand-lettered on a board with a brush that was too big. */
export function handLetteredTexture(text, {
  w = 384, h = 128, color = C.charcoal, plank = C.woodGrey, seed = 10,
} = {}) {
  return cached(`hand|${text}|${plank}|${color}`, () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    const rng = new Rng(seed);
    if (plank != null) {
      // painted on a board
      g.fillStyle = HEX(plank);
      g.fillRect(0, 0, w, h);
      g.globalAlpha = 0.35;
      g.fillStyle = HEX(C.woodDeep);
      for (let i = 0; i < 40; i++) g.fillRect(0, rng.range(0, h), w, rng.range(0.5, 2));
      g.globalAlpha = 1;
    }

    g.fillStyle = HEX(color);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const lines = text.split('\n');
    const size = Math.min(52, (h * 0.72) / lines.length);
    for (let i = 0; i < lines.length; i++) {
      g.save();
      g.translate(w / 2 + rng.jit(6), h / 2 - ((lines.length - 1) * size * 1.1) / 2 + i * size * 1.1);
      g.rotate(rng.jit(0.02));
      g.font = `${size}px ${HAND}`;
      g.fillText(lines[i], 0, 0);
      g.restore();
    }
    if (plank != null) {
      g.globalAlpha = 0.2;
      g.fillStyle = '#000';
      for (let i = 0; i < 80; i++) g.fillRect(rng.range(0, w), rng.range(0, h), rng.range(1, 12), rng.range(1, 3));
      g.globalAlpha = 1;
    } else {
      weather(g, w, h, seed, 0.5);
    }
    return new THREE.CanvasTexture(c);
  });
}

/**
 * The landscape somebody painted on a cinema screen. Crude, hopeful, and the
 * only green thing for a hundred miles.
 */
export function paintedLandscapeTexture({ w = 512, h = 288, seed = 11 } = {}) {
  return cached('screen-landscape', () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    const rng = new Rng(seed);
    g.fillStyle = HEX(C.boneShadow);
    g.fillRect(0, 0, w, h);

    const stroke = (x, y, ww, hh, col, a = 1) => {
      g.globalAlpha = a;
      g.fillStyle = col;
      g.save();
      g.translate(x, y);
      g.rotate(rng.jit(0.05));
      g.fillRect(-ww / 2, -hh / 2, ww, hh);
      g.restore();
    };

    for (let i = 0; i < 150; i++) {
      stroke(rng.range(0, w), rng.range(0, h * 0.55), rng.range(30, 90), rng.range(6, 16),
        rng.chance(0.25) ? '#a9c8dd' : '#7fa9c6', rng.range(0.55, 0.95));
    }
    // hills
    for (let i = 0; i < 60; i++) {
      stroke(rng.range(0, w), h * 0.55 + rng.jit(18), rng.range(50, 120), rng.range(10, 22),
        rng.chance(0.4) ? '#6a7f52' : '#55683f', rng.range(0.6, 1));
    }
    // field
    for (let i = 0; i < 220; i++) {
      stroke(rng.range(0, w), rng.range(h * 0.62, h), rng.range(24, 70), rng.range(7, 18),
        rng.chance(0.35) ? '#8a9a52' : '#6f8543', rng.range(0.5, 1));
    }
    // sun
    g.globalAlpha = 0.9;
    g.fillStyle = '#e8d489';
    g.beginPath(); g.arc(w * 0.78, h * 0.2, 30, 0, Math.PI * 2); g.fill();
    // one tree, because someone remembered one
    g.globalAlpha = 1;
    g.fillStyle = '#4a3a26';
    g.fillRect(w * 0.24, h * 0.56, 9, h * 0.28);
    g.fillStyle = '#59703f';
    for (let i = 0; i < 22; i++) {
      g.globalAlpha = rng.range(0.6, 1);
      g.beginPath();
      g.arc(w * 0.245 + rng.jit(34), h * 0.55 + rng.jit(26), rng.range(10, 22), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // the screen is torn and stained regardless
    g.globalAlpha = 0.2;
    g.fillStyle = '#2b2620';
    for (let i = 0; i < 90; i++) g.fillRect(rng.range(0, w), rng.range(0, h), rng.range(2, 40), rng.range(1, 7));
    g.globalAlpha = 1;
    return new THREE.CanvasTexture(c);
  });
}

/** Pharmacy shelf label strip — the product nobody wanted, in tiny type. */
export function labelStripTexture(text, { w = 512, h = 64, color = C.dieselBlue, seed = 12 } = {}) {
  return cached(`label|${text}`, () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = HEX(C.applianceCream);
    g.fillRect(0, 0, w, h);
    g.fillStyle = HEX(color);
    g.fillRect(0, h - 8, w, 8);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `31px ${SLAB}`;
    g.fillText(text, w / 2, h / 2 - 2);
    const rng = new Rng(seed);
    g.globalAlpha = 0.15;
    g.fillStyle = '#000';
    for (let i = 0; i < 70; i++) g.fillRect(rng.range(0, w), rng.range(0, h), rng.range(1, 18), rng.range(1, 3));
    g.globalAlpha = 1;
    return new THREE.CanvasTexture(c);
  });
}

/** ON AIR panel — glass, painted letters, lit from behind by a car battery. */
export function onAirTexture({ w = 256, h = 96 } = {}) {
  return cached('onair', () => {
    const c = canvas(w, h);
    const g = c.getContext('2d');
    g.fillStyle = '#1a0806';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff5a3a';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `52px ${SANS}`;
    g.fillText('ON AIR', w / 2, h / 2);
    return new THREE.CanvasTexture(c);
  });
}

// ---------------------------------------------------------------------------
// placement helpers
// ---------------------------------------------------------------------------

/**
 * A textured plane that survives the merge (its material is its own).
 * Use for anything with lettering; never for solid colour.
 */
export function decal(kit, texture, w, h, {
  x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, opacity = 1, lit = true, doubleSided = true,
} = {}) {
  const mat = kit.decalMaterial(texture, { opacity });
  if (!lit) mat.emissive = new THREE.Color(0xffffff), mat.emissiveMap = texture, mat.emissiveIntensity = 0.9;
  if (!doubleSided) mat.side = THREE.FrontSide;
  const m = new THREE.Mesh(planeGeo(1, 1), mat);
  m.scale.set(w, h, 1);
  m.userData.noMerge = true;
  m.castShadow = false;
  m.receiveShadow = false;
  put(m, x, y, z);
  rot(m, rx, ry, rz);
  return m;
}

/** Opaque printed panel (posters, painted screens) — still unmerged. */
export function panel(kit, texture, w, h, {
  x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, roughness = 0.95, emissive = 0,
} = {}) {
  const mat = new THREE.MeshStandardMaterial({
    map: texture, roughness, metalness: 0, side: THREE.DoubleSide,
  });
  if (emissive > 0) {
    mat.emissive = new THREE.Color(0xffffff);
    mat.emissiveMap = texture;
    mat.emissiveIntensity = emissive;
  }
  kit.registerMaterialForDispose?.(mat);
  const m = new THREE.Mesh(planeGeo(1, 1), mat);
  m.scale.set(w, h, 1);
  m.userData.noMerge = true;
  m.receiveShadow = true;
  put(m, x, y, z);
  rot(m, rx, ry, rz);
  return m;
}

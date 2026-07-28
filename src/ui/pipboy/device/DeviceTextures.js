import * as THREE from 'three';
import { mulberry32 } from '../../../core/Noise.js';

/**
 * Every surface on the Armlink is painted, then twenty years of forearm.
 *
 * The rule from the art bible: nothing is clean, paint chalks on the exposed
 * faces, rust bleeds *downward* from every fastener, and grime collects in
 * crevices. Colour alone will not sell that — the roughness map has to carry
 * the story too, which is why each albedo here ships with a matching rough.
 */

function canvas(size, h = size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = h;
  return c;
}

function toTexture(cv, { repeat = 1, srgb = true, aniso = 4 } = {}) {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

/** Soft blotchy value noise — the base of every weathered surface here. */
function mottle(g, w, h, rnd, { count = 220, radius = 60, alpha = 0.06, colors }) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const r = radius * (0.35 + rnd() * 1.3);
    const col = colors[(rnd() * colors.length) | 0];
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, `rgba(${col},${alpha})`);
    grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function scratches(g, w, h, rnd, { count = 90, color = 'rgba(200,206,196,0.5)', len = 90, width = 1.2 }) {
  g.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const a = rnd() * Math.PI * 2;
    const l = len * (0.15 + rnd() * rnd() * 1.6);
    g.strokeStyle = color;
    g.globalAlpha = 0.25 + rnd() * 0.75;
    g.lineWidth = width * (0.5 + rnd());
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(
      x + Math.cos(a) * l * 0.5 + (rnd() - 0.5) * 8,
      y + Math.sin(a) * l * 0.5 + (rnd() - 0.5) * 8,
      x + Math.cos(a) * l, y + Math.sin(a) * l
    );
    g.stroke();
  }
  g.globalAlpha = 1;
}

/** A chip: irregular polygon of bare metal with a dark oxidised lip. */
function chip(g, x, y, r, rnd, lip = 'rgba(38,40,32,0.85)', metal = '#b4b8ad') {
  const pts = [];
  const n = 6 + ((rnd() * 4) | 0);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rr = r * (0.45 + rnd() * 0.8);
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
  }
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (const p of pts) g.lineTo(p[0], p[1]);
  g.closePath();
  g.strokeStyle = lip;
  g.lineWidth = 2.2;
  g.stroke();
  g.fillStyle = metal;
  g.fill();
}

// ---------------------------------------------------------------- housing

/**
 * Olive drab enamel over cast aluminium, chipped through at every edge the
 * wearer has knocked against a doorframe for two decades.
 */
export function paintedHousing(seed = 7411, tint = '#525e33') {
  const S = 512;
  const cv = canvas(S);
  const g = cv.getContext('2d');
  const rnd = mulberry32(seed);

  g.fillStyle = tint;
  g.fillRect(0, 0, S, S);

  // Chroma now lives in the ALBEDO, which is where it belongs. While a 57x
  // point light was staining the prop the paint had to be near-neutral to
  // survive it; with the flood gone that same paint reads grey-taupe. These
  // are pushed back toward a true olive drab, still inside the project's 0.45
  // chroma ceiling.
  mottle(g, S, S, rnd, {
    count: 150, radius: 62, alpha: 0.11,
    colors: ['104,112,68', '58,64,36', '126,130,92', '38,42,24'],
  });

  // Chalking: sun-facing paint goes powdery and pale.
  const sun = g.createLinearGradient(0, 0, S * 0.4, S);
  sun.addColorStop(0, 'rgba(182,182,144,0.19)');
  sun.addColorStop(1, 'rgba(178,180,152,0)');
  g.fillStyle = sun;
  g.fillRect(0, 0, S, S);

  // Paint chipping, clustered along the tile seams so it lands on the model's
  // corners once the box UVs put a seam there.
  for (let i = 0; i < 70; i++) {
    const edge = rnd();
    let x, y;
    if (edge < 0.28) { x = rnd() * S; y = rnd() * 22; }
    else if (edge < 0.56) { x = rnd() * S; y = S - rnd() * 22; }
    else if (edge < 0.72) { x = rnd() * 22; y = rnd() * S; }
    else if (edge < 0.86) { x = S - rnd() * 22; y = rnd() * S; }
    else { x = rnd() * S; y = rnd() * S; }
    chip(g, x, y, 3 + rnd() * rnd() * 16, rnd);
  }

  scratches(g, S, S, rnd, { count: 80, color: 'rgba(196,200,186,0.45)', len: 110 });

  // Grime settling in and bleeding down.
  for (let i = 0; i < 28; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const h = 20 + rnd() * 120;
    const grd = g.createLinearGradient(x, y, x, y + h);
    grd.addColorStop(0, 'rgba(58,44,26,0.34)');
    grd.addColorStop(1, 'rgba(58,44,26,0)');
    g.fillStyle = grd;
    g.fillRect(x - 3 - rnd() * 5, y, 6 + rnd() * 10, h);
  }

  // Rust weeping from fastener points.
  for (let i = 0; i < 22; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const grd = g.createLinearGradient(x, y, x, y + 60);
    grd.addColorStop(0, 'rgba(126,64,26,0.5)');
    grd.addColorStop(0.4, 'rgba(112,56,22,0.25)');
    grd.addColorStop(1, 'rgba(112,56,22,0)');
    g.fillStyle = grd;
    g.fillRect(x - 4, y, 8, 62);
    g.fillStyle = 'rgba(96,48,18,0.55)';
    g.beginPath();
    g.arc(x, y, 3 + rnd() * 3, 0, Math.PI * 2);
    g.fill();
  }

  const albedo = toTexture(cv, { repeat: 1 });

  // Roughness: chipped metal is smoother than chalked paint, grime is matte.
  const rc = canvas(S);
  const rg = rc.getContext('2d');
  rg.fillStyle = '#b4b4b4';
  rg.fillRect(0, 0, S, S);
  const rnd2 = mulberry32(seed + 1);
  mottle(rg, S, S, rnd2, { count: 100, radius: 70, alpha: 0.24, colors: ['255,255,255', '120,120,120'] });
  scratches(rg, S, S, rnd2, { count: 80, color: 'rgba(70,70,70,0.7)', len: 110 });
  const rough = toTexture(rc, { srgb: false });

  return { albedo, rough };
}

/** Bare cast aluminium for the underside and the cuff hinge. */
export function bareMetal(seed = 991) {
  const S = 256;
  const cv = canvas(S);
  const g = cv.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#8f948c';
  g.fillRect(0, 0, S, S);
  mottle(g, S, S, rnd, { count: 90, radius: 46, alpha: 0.13, colors: ['180,184,176', '96,98,90', '70,60,44'] });
  scratches(g, S, S, rnd, { count: 110, color: 'rgba(214,218,210,0.5)', len: 80, width: 0.9 });
  for (let i = 0; i < 40; i++) {
    const x = rnd() * S; const y = rnd() * S;
    const grd = g.createRadialGradient(x, y, 0, x, y, 6 + rnd() * 18);
    grd.addColorStop(0, 'rgba(84,48,20,0.4)');
    grd.addColorStop(1, 'rgba(84,48,20,0)');
    g.fillStyle = grd;
    g.fillRect(x - 24, y - 24, 48, 48);
  }
  return toTexture(cv);
}

/** Cracked, sweat-darkened leather for the arm cuff. */
export function leather(seed = 3301) {
  const S = 256;
  const cv = canvas(S);
  const g = cv.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#4a3524';
  g.fillRect(0, 0, S, S);
  mottle(g, S, S, rnd, { count: 130, radius: 32, alpha: 0.16, colors: ['96,68,44', '38,26,16', '120,90,58'] });
  // Grain: short crazed strokes in two crossing directions.
  for (let pass = 0; pass < 2; pass++) {
    const base = pass * 1.1;
    for (let i = 0; i < 420; i++) {
      const x = rnd() * S; const y = rnd() * S;
      const a = base + (rnd() - 0.5) * 1.5;
      const l = 3 + rnd() * 9;
      g.strokeStyle = rnd() > 0.5 ? 'rgba(28,18,10,0.4)' : 'rgba(126,96,64,0.28)';
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
  }
  // Polished wear where the buckle rides.
  for (let i = 0; i < 10; i++) {
    const x = rnd() * S; const y = rnd() * S;
    const grd = g.createRadialGradient(x, y, 0, x, y, 30 + rnd() * 40);
    grd.addColorStop(0, 'rgba(150,116,74,0.3)');
    grd.addColorStop(1, 'rgba(150,116,74,0)');
    g.fillStyle = grd;
    g.fillRect(x - 70, y - 70, 140, 140);
  }
  return toTexture(cv);
}

/** Heavy canvas webbing for the strap. */
export function canvasWebbing(seed = 5150) {
  const S = 128;
  const cv = canvas(S);
  const g = cv.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#5e5a42';
  g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 4) {
    g.fillStyle = y % 8 === 0 ? 'rgba(30,28,20,0.35)' : 'rgba(140,134,104,0.25)';
    g.fillRect(0, y, S, 2);
  }
  for (let x = 0; x < S; x += 4) {
    g.fillStyle = x % 8 === 0 ? 'rgba(30,28,20,0.22)' : 'rgba(140,134,104,0.16)';
    g.fillRect(x, 0, 2, S);
  }
  mottle(g, S, S, rnd, { count: 90, radius: 22, alpha: 0.2, colors: ['34,28,18', '110,104,80'] });
  return toTexture(cv, { repeat: 1 });
}

/** Vault jumpsuit sleeve — faded turquoise twill with a stencilled band. */
export function jumpsuit(seed = 7788) {
  const S = 256;
  const cv = canvas(S);
  const g = cv.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#2f4a52';
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1200; i++) {
    const x = rnd() * S; const y = rnd() * S;
    g.fillStyle = rnd() > 0.5 ? 'rgba(70,102,110,0.35)' : 'rgba(20,32,38,0.35)';
    g.fillRect(x, y, 2, 1);
  }
  mottle(g, S, S, rnd, { count: 120, radius: 40, alpha: 0.16, colors: ['92,124,130', '18,28,32', '84,66,40'] });
  // Yellow utility band around the cuff of the sleeve.
  g.fillStyle = '#b8902f';
  g.fillRect(0, S * 0.62, S, S * 0.09);
  g.fillStyle = 'rgba(30,24,12,0.35)';
  for (let i = 0; i < 240; i++) g.fillRect(rnd() * S, S * 0.62 + rnd() * S * 0.09, 2, 2);
  // Grime at the wrist.
  const grd = g.createLinearGradient(0, S * 0.8, 0, S);
  grd.addColorStop(0, 'rgba(40,32,18,0)');
  grd.addColorStop(1, 'rgba(40,32,18,0.55)');
  g.fillStyle = grd;
  g.fillRect(0, S * 0.8, S, S * 0.2);
  return toTexture(cv);
}

// ------------------------------------------------------------------ decals

/**
 * Analogue rad gauge face. Dial gauges instead of screens wherever the art
 * bible allows it — this one actually tracks the player's rad count.
 */
export function gaugeFace() {
  const S = 256;
  const cv = canvas(S);
  const g = cv.getContext('2d');
  // Aged, not fresh: a bright cream dial under a key light and the screen's
  // own point light clips to white and becomes a hole in the housing.
  g.fillStyle = '#9d9370';
  g.fillRect(0, 0, S, S);

  const rnd = mulberry32(404);
  mottle(g, S, S, rnd, { count: 60, radius: 40, alpha: 0.14, colors: ['150,132,92', '86,72,42'] });

  const cx = S / 2;
  const cy = S * 0.62;
  const r = S * 0.40;
  const a0 = Math.PI * 1.12;
  const a1 = Math.PI * 1.88;

  // Red danger arc on the last third.
  g.strokeStyle = '#a3301f';
  g.lineWidth = 12;
  g.beginPath();
  g.arc(cx, cy, r, a0 + (a1 - a0) * 0.66, a1);
  g.stroke();

  g.strokeStyle = '#20211c';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(cx, cy, r, a0, a1);
  g.stroke();

  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const a = a0 + (a1 - a0) * t;
    const major = i % 5 === 0;
    const len = major ? 20 : 10;
    g.lineWidth = major ? 4 : 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * (r - len), cy + Math.sin(a) * (r - len));
    g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    g.stroke();
  }

  g.fillStyle = '#20211c';
  g.font = 'bold 26px "Courier New", monospace';
  g.textAlign = 'center';
  g.fillText('RADS', cx, cy - r * 0.32);
  g.font = 'bold 15px "Courier New", monospace';
  g.fillText('MILLIROENTGEN/HR', cx, cy - r * 0.06);
  g.font = 'bold 14px "Courier New", monospace';
  g.fillText('0', cx + Math.cos(a0) * (r - 34), cy + Math.sin(a0) * (r - 34) + 6);
  g.fillText('1K', cx + Math.cos(a1) * (r - 34), cy + Math.sin(a1) * (r - 34) + 6);

  // Age the glass over the dial.
  const grd = g.createLinearGradient(0, 0, S, S);
  grd.addColorStop(0, 'rgba(255,255,255,0.22)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0)');
  grd.addColorStop(1, 'rgba(60,50,30,0.25)');
  g.fillStyle = grd;
  g.fillRect(0, 0, S, S);

  const t = toTexture(cv);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/**
 * Radiation warning sticker. Trefoil is public-domain iconography — but the
 * company name is invented, per the no-trademarks rule.
 */
export function radSticker() {
  const S = 256;
  const cv = canvas(S);
  const g = cv.getContext('2d');
  g.fillStyle = '#c8a723';
  g.fillRect(0, 0, S, S);
  g.strokeStyle = '#191a15';
  g.lineWidth = 8;
  g.strokeRect(4, 4, S - 8, S - 8);

  const cx = S / 2;
  const cy = S * 0.44;
  g.fillStyle = '#191a15';
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 - Math.PI / 2;
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, S * 0.30, a - 0.52, a + 0.52);
    g.closePath();
    g.fill();
  }
  g.beginPath();
  g.arc(cx, cy, S * 0.075, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#c8a723';
  g.beginPath();
  g.arc(cx, cy, S * 0.115, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#191a15';
  g.beginPath();
  g.arc(cx, cy, S * 0.062, 0, Math.PI * 2);
  g.fill();

  g.font = 'bold 25px "Arial Narrow", "Courier New", sans-serif';
  g.textAlign = 'center';
  g.fillText('CAUTION', cx, S * 0.86);
  g.font = 'bold 16px "Arial Narrow", "Courier New", sans-serif';
  g.fillText('RADIOACTIVE', cx, S * 0.95);

  // Peeling corner + scuffs so it reads as applied, not printed.
  const rnd = mulberry32(88);
  scratches(g, S, S, rnd, { count: 40, color: 'rgba(240,232,196,0.55)', len: 60 });
  g.fillStyle = 'rgba(30,28,20,0.45)';
  g.beginPath();
  g.moveTo(S, S * 0.12);
  g.lineTo(S, 0);
  g.lineTo(S * 0.74, 0);
  g.closePath();
  g.fill();

  const t = toTexture(cv);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Stamped ID plate, half-polished by a sleeve. */
export function serialPlate() {
  const cv = canvas(256, 128);
  const g = cv.getContext('2d');
  const rnd = mulberry32(6120);
  g.fillStyle = '#9aa096';
  g.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 2) {
    g.fillStyle = rnd() > 0.5 ? 'rgba(220,224,216,0.25)' : 'rgba(90,94,88,0.25)';
    g.fillRect(0, y, 256, 1);
  }
  g.fillStyle = '#26281f';
  g.textAlign = 'center';
  g.font = 'bold 20px "Courier New", monospace';
  g.fillText('VALCORP DYNAMICS', 128, 30);
  g.font = 'bold 15px "Courier New", monospace';
  g.fillText('ARMLINK 3000  MK IV', 128, 56);
  g.fillText('SER. 74192-B', 128, 78);
  g.font = 'bold 11px "Courier New", monospace';
  g.fillText('PROPERTY OF VAULT 42', 128, 100);
  // Engraving highlight.
  g.globalAlpha = 0.5;
  g.fillStyle = '#e4e8de';
  g.font = 'bold 20px "Courier New", monospace';
  g.fillText('VALCORP DYNAMICS', 127, 29);
  g.globalAlpha = 1;
  scratches(g, 256, 128, rnd, { count: 60, color: 'rgba(235,238,230,0.5)', len: 50 });
  const t = toTexture(cv);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Transparent stencil lettering, applied as a decal quad. */
export function stencilDecal(text = 'ARMLINK 3000 MK IV', width = 512) {
  const cv = canvas(width, 96);
  const g = cv.getContext('2d');
  g.clearRect(0, 0, width, 96);
  g.fillStyle = '#cdd2c0';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold 52px "Arial Narrow", Impact, "Courier New", sans-serif';
  g.fillText(text, width / 2, 50);
  // Stencil bridges: knock out thin vertical bars, like a real spray stencil.
  g.globalCompositeOperation = 'destination-out';
  const rnd = mulberry32(2031);
  for (let x = 0; x < width; x += 26) g.fillRect(x + rnd() * 6, 0, 3, 96);
  // Wear: eat away random flecks of the paint.
  for (let i = 0; i < 500; i++) {
    g.globalAlpha = 0.25 + rnd() * 0.6;
    g.fillRect(rnd() * width, rnd() * 96, 2 + rnd() * 7, 2 + rnd() * 5);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  const t = toTexture(cv);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Perforated speaker grille — alpha holes over a dark backing. */
export function speakerGrille() {
  const S = 128;
  const cv = canvas(S);
  const g = cv.getContext('2d');
  g.fillStyle = '#2b2d26';
  g.fillRect(0, 0, S, S);
  g.fillStyle = '#08090a';
  const step = 11;
  for (let y = step * 0.5; y < S; y += step) {
    for (let x = (Math.round(y / step) % 2) * step * 0.5 + step * 0.4; x < S; x += step) {
      g.beginPath();
      g.arc(x, y, 3.1, 0, Math.PI * 2);
      g.fill();
    }
  }
  const rnd = mulberry32(717);
  mottle(g, S, S, rnd, { count: 40, radius: 22, alpha: 0.3, colors: ['96,72,40', '20,20,16'] });
  const t = toTexture(cv);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/**
 * Roughness map for the screen glass: fine circular polishing swirls plus a
 * few deep gouges. This is what catches the sun and tells you there is a sheet
 * of scratched perspex between you and the phosphor.
 */
export function glassWear() {
  const S = 256;
  const cv = canvas(S);
  const g = cv.getContext('2d');
  const rnd = mulberry32(9021);
  g.fillStyle = '#0e0e0e';                    // near-mirror base
  g.fillRect(0, 0, S, S);

  // Swirl marks from being wiped on a sleeve.
  g.strokeStyle = 'rgba(150,150,150,0.10)';
  for (let i = 0; i < 50; i++) {
    const cx = rnd() * S; const cy = rnd() * S;
    const r = 20 + rnd() * 120;
    g.lineWidth = 0.8 + rnd();
    g.beginPath();
    g.arc(cx, cy, r, rnd() * 6.28, rnd() * 6.28 + 1.4 + rnd() * 2);
    g.stroke();
  }
  scratches(g, S, S, rnd, { count: 34, color: 'rgba(210,210,210,0.55)', len: 120, width: 1.1 });

  // Dust and finger grease in the corners.
  for (let i = 0; i < 26; i++) {
    const x = rnd() * S; const y = rnd() * S;
    const grd = g.createRadialGradient(x, y, 0, x, y, 30 + rnd() * 60);
    grd.addColorStop(0, 'rgba(130,130,130,0.28)');
    grd.addColorStop(1, 'rgba(130,130,130,0)');
    g.fillStyle = grd;
    g.fillRect(x - 90, y - 90, 180, 180);
  }
  return toTexture(cv, { srgb: false });
}

/** Human skin for the hands — dirty, sunburnt, nothing clean. */
export function skin(seed = 4242) {
  const S = 128;
  const cv = canvas(S);
  const g = cv.getContext('2d');
  const rnd = mulberry32(seed);
  g.fillStyle = '#a9805e';
  g.fillRect(0, 0, S, S);
  mottle(g, S, S, rnd, { count: 90, radius: 26, alpha: 0.16, colors: ['196,150,112', '110,72,46', '70,52,34'] });
  for (let i = 0; i < 300; i++) {
    g.fillStyle = rnd() > 0.6 ? 'rgba(58,42,28,0.35)' : 'rgba(214,176,140,0.25)';
    g.fillRect(rnd() * S, rnd() * S, 2, 2);
  }
  return toTexture(cv);
}

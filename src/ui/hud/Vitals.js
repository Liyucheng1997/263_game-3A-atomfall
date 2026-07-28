import { el, svg, Text, Flag, SegBar, clamp, clamp01, wrap360 } from './dom.js';

/**
 * Bottom-left cluster: limb condition diagram, health, radiation gauge, carry
 * weight. This is the "am I about to die" corner, so everything in it is
 * legible in peripheral vision: big tabular numerals, blocky segments, and
 * red only when red means something.
 *
 *   [ limb doll ]   RAD (needle gauge)   WG 137/200 ▮▮▮▮▯▯
 *                   HP  ████████████░░░░  145/145
 */

const LIMB_ORDER = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];

/**
 * A blocky suited figure, facing the player — so screen-left is the
 * character's right side, the way a medical diagram reads.
 * viewBox 0 0 46 78.
 */
const LIMB_SHAPES = {
  head: 'M17.5 2 h11 a2 2 0 0 1 2 2 v9 a2 2 0 0 1 -2 2 h-11 a2 2 0 0 1 -2 -2 v-9 a2 2 0 0 1 2 -2 z',
  torso: 'M14.5 17 h17 l1.6 5 -1.2 18 -2.4 3 h-13 l-2.4 -3 -1.2 -18 z',
  rightArm: 'M12.6 18.5 l-6.6 1.6 -1.6 4 1.4 17.5 3.6 0.6 2.4 -17.4 z',
  leftArm: 'M33.4 18.5 l6.6 1.6 1.6 4 -1.4 17.5 -3.6 0.6 -2.4 -17.4 z',
  rightLeg: 'M15.6 45 h7.2 l0.4 15.5 -0.9 14 -5.4 0 -1.9 -14 z',
  leftLeg: 'M23.2 45 h7.2 l0.9 15.5 -1.4 14 -5.4 0 -1.3 -14 z',
};

export class Vitals {
  constructor(root, ctx) {
    this.ctx = ctx;
    this.root = el('div', 'atf-corner atf-bl atf-crt', root);

    // ---- limb condition diagram ----------------------------------------
    const doll = el('div', 'atf-limbs', this.root);
    const s = svg('svg', { viewBox: '0 0 46 78', 'aria-hidden': 'true' }, doll);
    this.limbNodes = {};
    this._limbBucket = {};
    for (const k of LIMB_ORDER) {
      this.limbNodes[k] = svg('path', { class: 'lm', d: LIMB_SHAPES[k] }, s);
      this._limbBucket[k] = -1;
    }

    // ---- readout column -------------------------------------------------
    // Two hairline instrument rows: secondary gauges on top, health below.
    const col = el('div', 'atf-vit', this.root);

    const row1 = el('div', 'atf-inst-row', col);
    this._buildRadGauge(el('div', 'atf-inst', row1));
    this._buildWeight(el('div', 'atf-inst', row1));

    const row2 = el('div', 'atf-inst hp', col);
    el('div', 'atf-cap', row2, 'HP');
    this.hpBar = new SegBar(row2, 24, 'tall');
    const num = el('div', 'atf-hp-num', row2);
    this.hpNum = new Text(num);
    this.hpCrit = new Flag(num, 'crit');
    this.hpMax = new Text(el('div', 'atf-hp-max', row2));

    // cached values
    this._hp = -1;
    this._maxHp = -1;
    this._radAngle = 0;
    this._radVel = 0;
    this._radKick = 0;
    this._radBucket = -1;
    this._wt = -1;
    this._noise = wrap360(Math.random() * 360);

    this._offs = [
      this.ctx.bus.on('player:rads', ({ delta }) => {
        this._radKick += clamp((delta ?? 0) * 0.9, 0, 26);
      }),
    ];
  }

  dispose() {
    for (const off of this._offs) off?.();
  }

  _buildRadGauge(parent) {
    this.radRoot = el('div', 'atf-rad', parent);
    el('div', 'atf-cap', this.radRoot, 'RAD');
    const s = svg('svg', { viewBox: '0 0 84 46', 'aria-hidden': 'true' }, this.radRoot);

    // dial face: 160-degree sweep, needle pivot at (42,41)
    const R = 32;
    const A0 = -170, A1 = -10;                       // degrees, SVG convention
    const pt = (deg, r) => {
      const a = (deg * Math.PI) / 180;
      return [42 + Math.cos(a) * r, 41 + Math.sin(a) * r];
    };
    const arc = (from, to, r) => {
      const [x0, y0] = pt(from, r);
      const [x1, y1] = pt(to, r);
      return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
    };
    svg('path', { class: 'gauge-face', d: arc(A0, A1, R) }, s);
    // the red zone — top 32% of the dial
    svg('path', { class: 'gauge-hot', d: arc(A0 + (A1 - A0) * 0.68, A1, R) }, s);
    for (let i = 0; i <= 8; i++) {
      const deg = A0 + ((A1 - A0) * i) / 8;
      const maj = i % 2 === 0;
      const [x0, y0] = pt(deg, R - (maj ? 7 : 4));
      const [x1, y1] = pt(deg, R);
      svg('line', {
        class: `gauge-tick${maj ? ' maj' : ''}`,
        x1: x0.toFixed(2), y1: y0.toFixed(2), x2: x1.toFixed(2), y2: y1.toFixed(2),
      }, s);
    }
    this.needle = svg('line', { class: 'needle', x1: 42, y1: 41, x2: 42, y2: 12 }, s);
    svg('circle', { class: 'hub', cx: 42, cy: 41, r: 2.4 }, s);

    this.radVal = new Text(el('div', 'atf-rad-val', this.radRoot, '0'));
    this.radHot = new Flag(this.radRoot, 'hot');
  }

  _buildWeight(parent) {
    this.wtRoot = el('div', 'atf-wt', parent);
    el('div', 'atf-cap', this.wtRoot, 'WG');
    this.wtBar = new SegBar(this.wtRoot, 10, 'thin');
    this.wtVal = new Text(el('div', 'atf-cap', this.wtRoot, '0/0'));
    this.wtOver = new Flag(this.wtRoot, 'over');
  }

  update(ctx, now, dt) {
    const p = ctx.state.player;

    // ---- health ---------------------------------------------------------
    const hp = Math.max(0, Math.round(p.hp));
    const maxHp = Math.max(1, Math.round(p.maxHp));
    if (hp !== this._hp || maxHp !== this._maxHp) {
      this._hp = hp;
      this._maxHp = maxHp;
      this.hpNum.set(String(hp));
      this.hpMax.set(`/${maxHp}`);
      const r = hp / maxHp;
      this.hpBar.set(r, now);
      this.hpBar.mode('crit', r <= 0.25);
      this.hpBar.mode('warn', r > 0.25 && r <= 0.5);
      this.hpCrit.set(r <= 0.25);
    }
    this.hpBar.tick(now);

    // ---- limbs ----------------------------------------------------------
    for (let i = 0; i < LIMB_ORDER.length; i++) {
      const k = LIMB_ORDER[i];
      const v = clamp01(p.limbs?.[k] ?? 1);
      const bucket = Math.round(v * 12);
      if (bucket === this._limbBucket[k]) continue;
      this._limbBucket[k] = bucket;
      const node = this.limbNodes[k];
      const crippled = v <= 0.001;
      node.classList.toggle('crip', crippled);
      if (!crippled) {
        // Condition reads as how much phosphor is left in the segment.
        node.style.fillOpacity = (0.12 + v * 0.72).toFixed(3);
        node.style.strokeOpacity = (0.35 + v * 0.6).toFixed(3);
      } else {
        node.style.fillOpacity = '';
        node.style.strokeOpacity = '';
      }
    }

    // ---- radiation needle ----------------------------------------------
    const radRatio = clamp01(p.rads / Math.max(1, p.maxRads));
    const target = -80 + radRatio * 160;
    // Spring toward the target, plus geiger jitter that grows with the dose.
    const jitter = Math.sin(now * 41.3 + this._noise) * radRatio * 3.4
                 + Math.sin(now * 13.7) * radRatio * 1.6;
    this._radVel += (target + jitter + this._radKick - this._radAngle) * 62 * dt;
    this._radVel *= Math.exp(-9.5 * dt);
    this._radAngle += this._radVel * dt;
    this._radKick *= Math.exp(-6 * dt);
    const a = clamp(this._radAngle, -96, 96);
    if (Math.abs(a - this._lastNeedle) > 0.08 || this._lastNeedle === undefined) {
      this._lastNeedle = a;
      this.needle.style.transform = `rotate(${a.toFixed(2)}deg)`;
    }
    const radBucket = Math.round(p.rads);
    if (radBucket !== this._radBucket) {
      this._radBucket = radBucket;
      this.radVal.set(String(radBucket));
      this.radHot.set(radRatio > 0.6);
    }

    // ---- carry weight ---------------------------------------------------
    const cw = Math.round(p.carryWeight ?? 0);
    const mw = Math.max(1, Math.round(p.maxCarryWeight ?? 1));
    if (cw !== this._wt || mw !== this._maxWt) {
      this._wt = cw;
      this._maxWt = mw;
      this.wtVal.set(`${cw}/${mw}`);
      const r = cw / mw;
      this.wtBar.set(clamp01(r), now);
      const over = cw > mw;
      this.wtOver.set(over);
      this.wtBar.mode('crit', over);
      this.wtBar.mode('warn', !over && r > 0.85);
    }
  }
}

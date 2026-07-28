import { LAYOUT } from '../Layout.js';
import { Mascot, LIMB_BOXES } from '../Mascot.js';
import { SPECIAL_KEYS, SKILL_KEYS, LIMBS } from '../../../../core/GameState.js';

/** Width of a limb callout block on the STATUS screen. */
const CALLOUT_W = 232;

const SPECIAL_LABEL = {
  strength: 'STRENGTH', perception: 'PERCEPTION', endurance: 'ENDURANCE',
  charisma: 'CHARISMA', intelligence: 'INTELLIGENCE', agility: 'AGILITY', luck: 'LUCK',
};

const SPECIAL_DESC = {
  strength: 'Raw physical power. Governs how much you can haul out of a ruin before your knees give out, and how hard a wrench lands.',
  perception: 'Environmental awareness and fine sight. Tightens your cone of fire and marks trouble on the compass before it marks you.',
  endurance: 'Stamina and constitution. Sets your hit points, your resistance to radiation, and how long a limb holds together under fire.',
  charisma: 'Bearing and persuasion. Opens conversations that would otherwise end in gunfire, and moves caps in your direction.',
  intelligence: 'Analytical ability. Determines skill points awarded per level and what a terminal will let you talk it into.',
  agility: 'Coordination and reflexes. Sets Action Point total, movement speed, and how steady your hands are.',
  luck: 'General good fortune. Nudges critical hits, loot rolls and the occasional impossible skill check.',
};

const SKILL_LABEL = {
  smallGuns: 'SMALL GUNS', energyWeapons: 'ENERGY WEAPONS', explosives: 'EXPLOSIVES',
  melee: 'MELEE WEAPONS', unarmed: 'UNARMED', sneak: 'SNEAK', lockpick: 'LOCKPICK',
  science: 'SCIENCE', repair: 'REPAIR', medicine: 'MEDICINE', speech: 'SPEECH',
  barter: 'BARTER', survival: 'SURVIVAL',
};

const SKILL_GOVERN = {
  smallGuns: 'agility', energyWeapons: 'perception', explosives: 'perception',
  melee: 'strength', unarmed: 'endurance', sneak: 'agility', lockpick: 'perception',
  science: 'intelligence', repair: 'intelligence', medicine: 'intelligence',
  speech: 'charisma', barter: 'charisma', survival: 'endurance',
};

const SKILL_DESC = {
  smallGuns: 'Accuracy and damage with conventional ballistic arms — pistols, rifles, anything that spits brass.',
  energyWeapons: 'Handling of laser and plasma emitters. Also covers not cooking your own hands off with a leaking cell.',
  explosives: 'Placing, disarming and throwing ordnance. Higher skill means the fuse burns for you rather than at you.',
  melee: 'Effectiveness with bladed and blunt weapons at arm\'s length, where most wasteland arguments are settled.',
  unarmed: 'Striking without a weapon. Cheap, quiet, and always loaded.',
  sneak: 'Moving without being noticed. Governs detection radius and the damage bonus on an unaware target.',
  lockpick: 'Working a tension wrench and a pin without snapping either. Higher skill, fewer bobby pins.',
  science: 'Terminal intrusion and technical comprehension. Opens doors that have no keyhole.',
  repair: 'Restoring condition to weapons and armour from salvage. Keeps a rifle firing past its service life.',
  medicine: 'Effectiveness of stimpaks, rad treatment and limb setting. The difference between a scar and a stump.',
  speech: 'Persuasion under pressure. Turns a standoff into a trade.',
  barter: 'Reading a merchant and the true worth of scrap. Better prices, both directions.',
  survival: 'Wasteland craft: water, forage, weather, and knowing which two-headed animal is edible.',
};

/** Fallback perk list — PERKS have no owning module yet, so we derive plausible
 *  ones from level and SPECIAL, and merge anything pushed in via the service. */
function derivePerks(state, extra) {
  const p = state.player;
  const out = [...extra];
  out.push({
    name: 'WASTELAND ACCLIMATION', rank: 1,
    desc: 'You have stopped flinching at the wind. +5 rad resistance and no penalty for sleeping rough.',
  });
  if (p.special.intelligence >= 6) out.push({
    name: 'SWIFT LEARNER', rank: Math.min(3, Math.floor(p.special.intelligence / 3)),
    desc: `+${Math.min(3, Math.floor(p.special.intelligence / 3)) * 5}% experience from all sources.`,
  });
  if (p.special.agility >= 6) out.push({
    name: 'LIGHT STEP', rank: 1,
    desc: 'Pressure plates and floor triggers no longer register your weight.',
  });
  if (p.special.strength >= 6) out.push({
    name: 'PACK MULE', rank: 1,
    desc: '+25 carry weight. Your spine files a formal objection.',
  });
  if (p.level >= 4) out.push({
    name: 'GUNSLINGER', rank: 1,
    desc: '+12% damage with one-handed ballistic weapons.',
  });
  if (p.level >= 8) out.push({
    name: 'ADAMANTIUM SKELETON', rank: 1,
    desc: 'Limb damage reduced by 30%. Something in you refuses to break.',
  });
  if (p.special.luck >= 7) out.push({
    name: 'FORTUNE FINDER', rank: 1,
    desc: 'Significantly more caps appear in containers. Nobody knows why.',
  });
  return out;
}

export class StatScreen {
  constructor(ctx, host) {
    this.ctx = ctx;
    this.host = host;
    this.mascot = new Mascot();
    this.extraPerks = [];
    this.subTabs = [
      { id: 'status', label: 'STATUS' },
      { id: 'special', label: 'S.P.E.C.I.A.L.' },
      { id: 'skills', label: 'SKILLS' },
      { id: 'perks', label: 'PERKS' },
      { id: 'effects', label: 'EFFECTS' },
    ];
    this.visibleRows = 12;
  }

  count(api) {
    switch (api.subTab) {
      case 'special': return SPECIAL_KEYS.length;
      case 'skills': return SKILL_KEYS.length;
      case 'perks': return derivePerks(api.state, this.extraPerks).length;
      case 'effects': return Math.max(1, this._effects(api.state).length);
      default: return LIMBS.length;
    }
  }

  draw(pc, api) {
    switch (api.subTab) {
      case 'special': return this._drawSpecial(pc, api);
      case 'skills': return this._drawSkills(pc, api);
      case 'perks': return this._drawPerks(pc, api);
      case 'effects': return this._drawEffects(pc, api);
      default: return this._drawStatus(pc, api);
    }
  }

  // ------------------------------------------------------------------ STATUS

  _drawStatus(pc, api) {
    const p = api.state.player;
    const t = api.time;

    // The figure lives dead centre; the limb readouts hang off him on leader
    // lines, which is the whole reason this screen is memorable.
    const figX = 330, figY = LAYOUT.bodyY - 8, figW = 340, figH = 396;
    const hurt = Math.min(p.limbs.leftLeg, p.limbs.rightLeg) < 0.35;
    const pose = (t % 7.5) > 5.6 ? 1 : 0;
    const { ox, oy, s } = this.mascot.draw(pc, figX, figY, figW, figH, {
      limbs: p.limbs, time: t, pose, hurt,
    });

    LIMBS.forEach((limb, i) => {
      const box = LIMB_BOXES[limb];
      if (!box) return;
      const cond = Math.max(0, Math.min(1, p.limbs[limb] ?? 1));
      const left = box.side === 'left';
      const anchorX = ox + (left ? box.x : box.x + box.w) * s;
      const anchorY = oy + box.ly * s;
      const labelX = left ? LAYOUT.padX : LAYOUT.W - LAYOUT.padX - CALLOUT_W;
      const labelY = anchorY - 12;

      // Leader line with an elbow, like a technical illustration callout.
      const midX = left ? labelX + CALLOUT_W + 22 : labelX - 22;
      pc.poly([anchorX, anchorY, midX, anchorY, midX, labelY + 12], { level: 0.5, width: 2 });
      pc.circle(anchorX, anchorY, 3, { level: 0.8, fill: true });

      const selected = api.sel === i;
      const pct = `${Math.round(cond * 100)}%`;
      if (selected) {
        pc.textInverted(box.label, labelX, labelY, { padX: 5, padY: 2, boxW: CALLOUT_W });
        pc.g.globalCompositeOperation = 'destination-out';
        pc.textRight(pct, labelX + CALLOUT_W - 6, labelY);
        pc.g.globalCompositeOperation = 'source-over';
      } else {
        pc.text(box.label, labelX, labelY, { alpha: cond <= 0 ? 1 : 0.9 });
        pc.textRight(pct, labelX + CALLOUT_W - 6, labelY, { alpha: 0.75 });
      }
      pc.bar(labelX, labelY + 24, CALLOUT_W, 11, cond, { segments: 12, level: cond <= 0.001 ? 0.5 : 1 });
      if (cond <= 0.001) {
        const blink = (t * 2.6) % 1 > 0.5;
        if (blink) pc.text('** CRIPPLED **', labelX, labelY + 40, { font: pc.tiny });
      }
      api.hit(labelX, labelY - 4, CALLOUT_W, 44, { kind: 'row', index: i });
    });

    // Vitals strip beneath the figure.
    const vy = LAYOUT.bodyY + 392;
    const cols = [
      { label: 'HIT POINTS', v: `${Math.ceil(p.hp)}/${p.maxHp}`, f: p.hp / (p.maxHp || 1) },
      { label: 'ACTION PTS', v: `${Math.ceil(p.ap)}/${p.maxAp}`, f: p.ap / (p.maxAp || 1) },
      { label: 'RADIATION', v: `${Math.round(p.rads)} RAD`, f: p.rads / (p.maxRads || 1) },
    ];
    const colSpan = (LAYOUT.W - LAYOUT.padX * 2) / cols.length;
    cols.forEach((c, i) => {
      const x = LAYOUT.padX + i * colSpan;
      const w = colSpan - 32;
      pc.text(c.label, x, vy, { alpha: 0.6 });
      pc.textRight(c.v, x + w, vy);
      pc.bar(x, vy + 26, w, 16, c.f, { segments: 20 });
    });

    // Condition summary + carry.
    const sy = vy + 64;
    pc.dotted(sy - 8, LAYOUT.padX, LAYOUT.W - LAYOUT.padX, 0.3);
    pc.text(`CAPS ${p.caps}`, LAYOUT.padX, sy, { alpha: 0.8 });
    pc.textCenter(`${p.name}  ·  LVL ${p.level}`, LAYOUT.W / 2, sy, { alpha: 0.8 });
    const carry = api.host.totalWeight;
    pc.textRight(`WG ${carry.toFixed(1)}/${p.maxCarryWeight}`, LAYOUT.W - LAYOUT.padX, sy, {
      alpha: carry > p.maxCarryWeight ? 1 : 0.8,
    });
  }

  // ----------------------------------------------------------------- SPECIAL

  _drawSpecial(pc, api) {
    const p = api.state.player;
    const listX = LAYOUT.padX + 20;
    const listW = 400;
    let y = LAYOUT.bodyY + 20;

    SPECIAL_KEYS.forEach((k, i) => {
      const label = SPECIAL_LABEL[k];
      const val = p.special[k];
      const rowY = y + i * 44;
      if (i === api.sel) {
        pc.textInverted(label, listX, rowY, { padX: 8, padY: 4, boxW: listW });
        pc.g.globalCompositeOperation = 'destination-out';
        pc.textRight(String(val), listX + listW - 16, rowY);
        pc.g.globalCompositeOperation = 'source-over';
      } else {
        pc.text(label, listX, rowY, { alpha: 0.85 });
        pc.textRight(String(val), listX + listW - 16, rowY, { alpha: 0.85 });
      }
      // Pip row — ten notches, filled to the attribute value.
      for (let n = 0; n < 10; n++) {
        const px = listX + 4 + n * 14;
        pc.fill(px, rowY + 26, 10, 6, n < val ? 0.95 : 0.18);
      }
      api.hit(listX, rowY - 4, listW, 40, { kind: 'row', index: i });
    });

    const key = SPECIAL_KEYS[Math.min(api.sel, SPECIAL_KEYS.length - 1)];
    this._detailPanel(pc, api, SPECIAL_LABEL[key], SPECIAL_DESC[key], [
      ['CURRENT', String(p.special[key])],
      ['MODIFIED', '+0'],
    ]);

    const d = api.state.derived();
    const dy = LAYOUT.bodyY + 300;
    pc.dotted(dy - 14, listX, listX + listW, 0.3);
    pc.text('DERIVED', listX, dy, { alpha: 0.55 });
    const rows = [
      ['MAX HEALTH', Math.round(d.maxHp)],
      ['ACTION POINTS', Math.round(d.maxAp)],
      ['CARRY WEIGHT', Math.round(d.maxCarryWeight)],
      ['CRIT CHANCE', `${(d.critChance * 100).toFixed(1)}%`],
      ['CRIT DAMAGE', `x${d.critMultiplier.toFixed(2)}`],
      ['RAD RESIST', `${Math.round(d.radResist * 100)}%`],
      ['SKILL PTS', p.skillPoints],
    ];
    rows.forEach(([l, v], i) => {
      const ry = dy + 28 + i * 22;
      pc.text(l, listX, ry, { alpha: 0.6, font: pc.tiny });
      pc.textRight(String(v), listX + listW - 16, ry, { alpha: 0.9, font: pc.tiny });
    });
  }

  // ------------------------------------------------------------------ SKILLS

  _drawSkills(pc, api) {
    const p = api.state.player;
    const listX = LAYOUT.padX + 20;
    const listW = 430;
    const y0 = LAYOUT.bodyY + 16;

    SKILL_KEYS.forEach((k, i) => {
      const rowY = y0 + i * 35;
      const val = Math.round(p.skills[k] ?? 0);
      const label = SKILL_LABEL[k] ?? k.toUpperCase();
      if (i === api.sel) {
        pc.textInverted(label, listX, rowY, { padX: 8, padY: 3, boxW: listW });
        pc.g.globalCompositeOperation = 'destination-out';
        pc.textRight(String(val), listX + listW - 16, rowY);
        pc.g.globalCompositeOperation = 'source-over';
      } else {
        pc.text(label, listX, rowY, { alpha: 0.82 });
        pc.textRight(String(val), listX + listW - 16, rowY, { alpha: 0.82 });
      }
      pc.bar(listX, rowY + 23, listW - 16, 9, val / 100, { segments: 25, frameLevel: 0.3 });
      api.hit(listX, rowY - 3, listW, 36, { kind: 'row', index: i });
    });

    const k = SKILL_KEYS[Math.min(api.sel, SKILL_KEYS.length - 1)];
    const gov = SKILL_GOVERN[k];
    this._detailPanel(pc, api, SKILL_LABEL[k] ?? k, SKILL_DESC[k] ?? '', [
      ['RATING', `${Math.round(p.skills[k] ?? 0)} / 100`],
      ['GOVERNED BY', SPECIAL_LABEL[gov] ?? '—'],
      ['BASE', String(p.special[gov] ?? 0)],
      ['POINTS FREE', String(p.skillPoints)],
    ]);
  }

  // ------------------------------------------------------------------- PERKS

  _drawPerks(pc, api) {
    const perks = derivePerks(api.state, this.extraPerks);
    const listX = LAYOUT.padX + 20;
    const listW = 430;
    const y0 = LAYOUT.bodyY + 16;
    const sel = Math.min(api.sel, perks.length - 1);

    perks.forEach((perk, i) => {
      const rowY = y0 + i * 40;
      const label = perk.rank > 1 ? `${perk.name}  ${roman(perk.rank)}` : perk.name;
      if (i === sel) pc.textInverted(label, listX, rowY, { padX: 8, padY: 3, boxW: listW });
      else pc.text(label, listX, rowY, { alpha: 0.82 });
      api.hit(listX, rowY - 3, listW, 36, { kind: 'row', index: i });
    });

    const perk = perks[sel];
    if (perk) {
      this._detailPanel(pc, api, perk.name, perk.desc, [
        ['RANK', roman(perk.rank ?? 1)],
        ['SOURCE', perk.source ?? 'LEVEL UP'],
      ]);
    }
  }

  // ----------------------------------------------------------------- EFFECTS

  _effects(state) {
    const p = state.player;
    const out = [];
    for (const e of p.effects ?? []) {
      out.push({ name: (e.label ?? e.id ?? 'UNKNOWN').toUpperCase(), desc: e.desc ?? 'Active effect.', mods: e.mods });
    }
    if (p.rads > 800) out.push({ name: 'CRITICAL IRRADIATION', desc: 'Cellular breakdown. -6 END, -4 AGI, -50 max HP. Seek treatment immediately.' });
    else if (p.rads > 500) out.push({ name: 'SEVERE RADIATION SICKNESS', desc: 'Persistent nausea and hair loss. -4 END, -2 AGI, -25 max HP.' });
    else if (p.rads > 250) out.push({ name: 'RADIATION SICKNESS', desc: 'Low-grade fever, poor appetite. -2 END, -10 max HP.' });
    else if (p.rads > 80) out.push({ name: 'MINOR IRRADIATION', desc: 'Dosimeter is unhappy. -1 END.' });
    for (const limb of LIMBS) {
      if ((p.limbs[limb] ?? 1) <= 0.001) {
        out.push({ name: `CRIPPLED ${limb.replace(/([A-Z])/g, ' $1').toUpperCase()}`, desc: crippleText(limb) });
      }
    }
    if (this.host.totalWeight > p.maxCarryWeight) {
      out.push({ name: 'OVERENCUMBERED', desc: 'Movement speed halved and you cannot run. Drop something or accept your fate.' });
    }
    if (p.hp / (p.maxHp || 1) < 0.25) {
      out.push({ name: 'CRITICAL CONDITION', desc: 'Blood loss. Vision narrowing, hearing muffled. Heal now.' });
    }
    return out;
  }

  _drawEffects(pc, api) {
    const list = this._effects(api.state);
    const listX = LAYOUT.padX + 20;
    const listW = 430;
    const y0 = LAYOUT.bodyY + 16;

    if (!list.length) {
      pc.text('NO ACTIVE EFFECTS', listX, y0 + 8, { alpha: 0.55 });
      pc.text('SUBJECT IS WITHIN NOMINAL PARAMETERS.', listX, y0 + 44, { alpha: 0.35, font: pc.tiny });
      this._detailPanel(pc, api, 'CONDITION', 'Valcorp Automated Diagnostic reports no chemical, radiological or structural anomalies. Continue as you were.', []);
      return;
    }

    const sel = Math.min(api.sel, list.length - 1);
    list.forEach((e, i) => {
      const rowY = y0 + i * 40;
      if (i === sel) pc.textInverted(e.name, listX, rowY, { padX: 8, padY: 3, boxW: listW });
      else pc.text(e.name, listX, rowY, { alpha: 0.82 });
      api.hit(listX, rowY - 3, listW, 36, { kind: 'row', index: i });
    });
    this._detailPanel(pc, api, list[sel].name, list[sel].desc, []);
  }

  // ------------------------------------------------------------------ shared

  /** Right-hand panel shared by SPECIAL / SKILLS / PERKS / EFFECTS. */
  _detailPanel(pc, api, title, body, rows) {
    const x = 520;
    const w = LAYOUT.W - x - LAYOUT.padX - 8;
    const y = LAYOUT.bodyY + 10;
    const h = LAYOUT.bodyH - 30;

    pc.frame(x, y, w, h, 0.45, 2);
    pc.fill(x + 2, y + 2, w - 4, 34, 0.9);
    pc.g.globalCompositeOperation = 'destination-out';
    pc.text(title, x + 14, y + 9);
    pc.g.globalCompositeOperation = 'source-over';

    let ty = y + 56;
    for (const line of pc.wrap(body, Math.floor((w - 28) / pc.charW))) {
      pc.text(line, x + 14, ty, { alpha: 0.88 });
      ty += 26;
    }

    if (rows.length) {
      ty += 14;
      pc.dotted(ty - 8, x + 14, x + w - 14, 0.3);
      for (const [l, v] of rows) {
        pc.text(l, x + 14, ty, { alpha: 0.55 });
        pc.textRight(v, x + w - 14, ty, { alpha: 0.95 });
        ty += 28;
      }
    }
  }

  confirm() { return false; }
}

function roman(n) {
  return ['', 'I', 'II', 'III', 'IV', 'V', 'VI'][Math.max(0, Math.min(6, n | 0))] || String(n);
}

function crippleText(limb) {
  switch (limb) {
    case 'head': return 'Concussion. Vision blurs and the compass is unreliable.';
    case 'torso': return 'Internal bleeding. Increased damage taken from every source.';
    case 'leftArm': case 'rightArm': return 'Fractured. Weapon sway is severe and reload times suffer.';
    default: return 'Fractured. You cannot run, and every step costs you.';
  }
}

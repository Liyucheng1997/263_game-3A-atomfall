/**
 * Condition evaluation and skill-check resolution for the dialogue graph.
 *
 * Two ways to gate a choice, and content uses both:
 *
 *   when:  a declarative object (serializable, inspectable, and — crucially —
 *          renderable, so the UI can explain *why* a line is missing).
 *   condition: a raw predicate `(ctx) => boolean` receiving the engine ctx,
 *          for the handful of cases the declarative form would only obscure.
 *
 * Skill checks are a separate axis from visibility. A check is ALWAYS shown.
 * That is the whole appeal of the format: you get to see the doors your build
 * closed. `[Speech 45]` sits there greyed out, taunting you.
 *
 * Two check modes:
 *   gate — you meet the number or you do not. No dice. SPECIAL checks are
 *          always gates; so are a few "you either know how a reactor works or
 *          you don't" skill checks.
 *   roll — attemptable from half the number upward, resolved through
 *          `GameState.skillCheck(skill, difficulty)`. The core roll is
 *          `random(0..100) <= skill + luck*1.5 - difficulty`, so we map a
 *          displayed DC onto it with `difficulty = dc - 50`. Read that as:
 *          "a DC of 50 is exactly as hard as your raw skill number".
 */

export const SKILL_LABELS = {
  smallGuns: 'Guns', energyWeapons: 'Energy Weapons', explosives: 'Explosives',
  melee: 'Melee', unarmed: 'Unarmed', sneak: 'Sneak', lockpick: 'Lockpick',
  science: 'Science', repair: 'Repair', medicine: 'Medicine', speech: 'Speech',
  barter: 'Barter', survival: 'Survival',
};

export const SPECIAL_LABELS = {
  strength: 'Strength', perception: 'Perception', endurance: 'Endurance',
  charisma: 'Charisma', intelligence: 'Intelligence', agility: 'Agility',
  luck: 'Luck',
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/**
 * @typedef {object} Scope
 * @property {import('../../../core/GameState.js').GameState} state
 * @property {object} ctx      engine
 * @property {object} npc      npc definition currently speaking (may be null)
 * @property {object} memory   this NPC's memory record
 * @property {object} quests   quest engine facade
 */

/** Compare helper: number, or `{ gte, lte, gt, lt, eq }`. */
function cmp(value, spec) {
  if (spec == null) return true;
  if (typeof spec === 'number') return value >= spec;
  if (typeof spec !== 'object') return false;
  if (spec.gte != null && !(value >= spec.gte)) return false;
  if (spec.lte != null && !(value <= spec.lte)) return false;
  if (spec.gt != null && !(value > spec.gt)) return false;
  if (spec.lt != null && !(value < spec.lt)) return false;
  if (spec.eq != null && !(value === spec.eq)) return false;
  return true;
}

/**
 * Evaluate a declarative condition object. Every key present must pass.
 * An absent / null condition passes.
 */
export function evalWhen(when, scope) {
  if (!when) return true;
  if (typeof when === 'function') return !!when(scope.ctx, scope);
  const { state } = scope;

  for (const f of asArray(when.flag)) if (!state.hasFlag(f)) return false;
  for (const f of asArray(when.notFlag)) if (state.hasFlag(f)) return false;

  if (when.anyFlag && !asArray(when.anyFlag).some((f) => state.hasFlag(f))) return false;

  if (when.faction) {
    for (const [k, v] of Object.entries(when.faction)) {
      if (!cmp(state.factions.get(k) ?? 0, v)) return false;
    }
  }
  if (when.special) {
    for (const [k, v] of Object.entries(when.special)) {
      if (!cmp(state.player.special[k] ?? 0, v)) return false;
    }
  }
  if (when.skill) {
    for (const [k, v] of Object.entries(when.skill)) {
      if (!cmp(state.player.skills[k] ?? 0, v)) return false;
    }
  }
  if (when.item) {
    for (const it of asArray(when.item)) {
      const id = typeof it === 'string' ? it : it.id;
      const n = typeof it === 'string' ? 1 : (it.count ?? 1);
      if (state.countItem(id) < n) return false;
    }
  }
  if (when.noItem) {
    for (const it of asArray(when.noItem)) if (state.countItem(it) > 0) return false;
  }
  if (when.caps != null && !cmp(state.player.caps, when.caps)) return false;
  if (when.level != null && !cmp(state.player.level, when.level)) return false;
  if (when.rads != null && !cmp(state.player.rads, when.rads)) return false;
  if (when.hpBelow != null && !(state.player.hp / state.player.maxHp < when.hpBelow)) return false;

  if (when.quest) {
    const q = scope.quests?.get(when.quest.id);
    if (!q) return false;
    if (when.quest.status && q.status !== when.quest.status) return false;
    if (when.quest.stage && q.stage !== when.quest.stage) return false;
    if (when.quest.stageAtLeast != null && !(q.stageIndex >= when.quest.stageAtLeast)) return false;
    if (when.quest.outcome && q.outcome !== when.quest.outcome) return false;
  }
  if (when.noQuest && scope.quests?.get(when.noQuest)) return false;

  if (when.time) {
    const h = scope.state.world.time;
    const { from = 0, to = 24 } = when.time;
    const inRange = from <= to ? (h >= from && h < to) : (h >= from || h < to);
    if (!inRange) return false;
  }

  if (when.wearing) {
    const worn = `${state.equipped.armor ?? ''} ${state.equipped.headgear ?? ''}`.toLowerCase();
    if (!asArray(when.wearing).some((w) => worn.includes(String(w).toLowerCase()))) return false;
  }

  if (when.memory) {
    for (const [k, v] of Object.entries(when.memory)) {
      if (!cmp(scope.memory?.[k] ?? 0, v)) return false;
    }
  }

  if (when.discovered) {
    for (const d of asArray(when.discovered)) if (!state.discovered.has(d)) return false;
  }

  if (when.not && evalWhen(when.not, scope)) return false;
  if (when.any && !when.any.some((c) => evalWhen(c, scope))) return false;
  if (when.all && !when.all.every((c) => evalWhen(c, scope))) return false;
  if (when.fn && !when.fn(scope.ctx, scope)) return false;

  return true;
}

/**
 * Describe a check for display and selectability.
 * @returns {{kind:'skill'|'special', label:string, dc:number, value:number,
 *            chance:number, mode:'gate'|'roll', attainable:boolean}}
 */
export function describeCheck(check, state) {
  if (!check) return null;
  if (check.special) {
    const value = state.player.special[check.special] ?? 0;
    return {
      kind: 'special', mode: 'gate', stat: check.special,
      label: SPECIAL_LABELS[check.special] ?? check.special,
      dc: check.dc, value, chance: value >= check.dc ? 1 : 0,
      attainable: value >= check.dc,
    };
  }
  const skill = check.skill;
  const value = state.player.skills[skill] ?? 0;
  const mode = check.mode ?? 'roll';
  if (mode === 'gate') {
    return {
      kind: 'skill', mode: 'gate', stat: skill,
      label: SKILL_LABELS[skill] ?? skill,
      dc: check.dc, value, chance: value >= check.dc ? 1 : 0,
      attainable: value >= check.dc,
    };
  }
  const luck = state.player.special.luck ?? 5;
  const chance = clamp((value + luck * 1.5 - (check.dc - 50)) / 100, 0, 0.97);
  return {
    kind: 'skill', mode: 'roll', stat: skill,
    label: SKILL_LABELS[skill] ?? skill,
    dc: check.dc, value, chance,
    attainable: value >= check.dc * 0.5,
  };
}

/** Roll a check. Gates are deterministic; rolls go through GameState. */
export function rollCheck(check, state) {
  const d = describeCheck(check, state);
  if (!d) return { pass: true, desc: null };
  if (d.mode === 'gate') return { pass: d.attainable, desc: d };
  const pass = state.skillCheck(d.stat, check.dc - 50);
  return { pass, desc: d };
}

/** `[Speech 45]` / `[Intelligence 6]` — the classic inline format. */
export function checkTag(desc) {
  if (!desc) return '';
  return `[${desc.label} ${desc.dc}]`;
}

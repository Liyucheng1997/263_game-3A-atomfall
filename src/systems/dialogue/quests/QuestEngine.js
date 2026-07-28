import { applyEffects } from '../engine/Effects.js';
import { evalWhen } from '../engine/Conditions.js';

/**
 * Quest engine.
 *
 * Quests are stage machines. A stage owns a set of objectives; when every
 * non-optional objective is satisfied the stage advances, runs its exit
 * effects, and the next stage's entry effects fire. Nothing in the content
 * files calls "advance" by hand unless the writing needs it to — objectives
 * are driven off the same bus events every other module already emits, so a
 * kill counts whether it happened in V.A.T.S., in a firefight, or because
 * somebody walked into their own grenade.
 *
 * ── Quest schema ────────────────────────────────────────────────────────────
 * {
 *   id: 'mq_clean_draw',
 *   name: 'A CLEAN DRAW',
 *   type: 'main' | 'side',
 *   location: 'Kettle Spring',
 *   giver: 'voight',
 *   brief: 'one line for the journal header',
 *   stages: [{
 *     id: 'bad_water',
 *     log: 'Journal entry written in the player\'s voice.',
 *     objectives: [{ id, text, kind, key, count, optional, when }],
 *     onEnter: Effect|Effect[],
 *     onComplete: Effect|Effect[],
 *     next: 'stageId',            // default: the following stage in the array
 *     terminal: true,             // reaching this stage does not auto-advance
 *   }],
 *   outcomes: { capped: { label, log, effects } },
 *   rewards: { xp: 250, caps: 300, items: [...] },
 * }
 *
 * ── Objective kinds ─────────────────────────────────────────────────────────
 *   flag     key = flag name
 *   talk     key = npcId          (satisfied by `npc.<id>.met`, or `flag`)
 *   kill     key = defId | 'any'  count  (listens to combat:kill)
 *   collect  key = item defId     count  (listens to inventory:changed)
 *   reach    key = locationId            (listens to world:discovered)
 *   hack     key = terminalId            (flag `terminal.<id>.hacked`)
 *   protect  key = flag                  (setting the flag FAILS the objective)
 *   custom   check: (state) => boolean
 */
export class QuestEngine {
  constructor(module) {
    this.module = module;
    this.ctx = module.ctx;
    /** @type {Map<string, object>} */
    this.defs = new Map();
    this._kills = new Map();
    this._dirty = true;
    this._accum = 0;
  }

  define(def) {
    def.stages.forEach((s, i) => { s.index = i; });
    this.defs.set(def.id, def);
    return def;
  }

  defineAll(list) { for (const d of list) this.define(d); return this; }

  bind(bus) {
    bus.on('state:flag', () => { this._dirty = true; });
    bus.on('inventory:changed', () => { this._dirty = true; });
    bus.on('world:discovered', () => { this._dirty = true; });
    bus.on('combat:kill', ({ entity }) => {
      const id = entity?.defId ?? entity?.id ?? 'unknown';
      this._kills.set(id, (this._kills.get(id) ?? 0) + 1);
      this._kills.set('any', (this._kills.get('any') ?? 0) + 1);
      this._dirty = true;
    });
    bus.on('state:faction', () => { this._dirty = true; });
  }

  update(dt) {
    this._accum += dt;
    if (this._dirty || this._accum > 0.75) {
      this._accum = 0;
      this._dirty = false;
      this.evaluate();
    }
  }

  // ------------------------------------------------------------------ queries

  get(id) { return this.ctx.state.quests.get(id) ?? null; }
  def(id) { return this.defs.get(id) ?? null; }

  all() { return [...this.ctx.state.quests.values()].map((q) => this.journalEntry(q.id)).filter(Boolean); }
  active() { return this.all().filter((q) => q.status === 'active'); }
  completed() { return this.all().filter((q) => q.status !== 'active'); }

  /**
   * The record we keep in `state.quests` is also the record PIPBOY's DATA tab
   * reads straight out of `GameState`, so it carries the display fields that
   * screen normalises against (`title`, `desc`, `location`, `completed`, and an
   * objectives *array*). Progress lives in `_obj`; `objectives` is the
   * rendered projection of it, rebuilt whenever anything moves.
   */
  _syncObjectives(def, q) {
    const stage = def.stages[q.stageIndex];
    const scope = this._scope(def);
    q.objectives = (stage?.objectives ?? [])
      .filter((o) => !o.when || evalWhen(o.when, scope))
      .map((o) => ({
        id: o.id,
        text: o.optional ? `${o.text} (optional)` : o.text,
        optional: !!o.optional,
        done: !!q._obj[o.id]?.done,
        count: q._obj[o.id]?.count ?? 0,
        need: o.count ?? 1,
      }));
    q.desc = q.logs[q.logs.length - 1] ?? def.brief ?? '';
    q.completed = q.status !== 'active';
    return q.objectives;
  }

  /** Display-ready record for the Pip-Boy DATA tab and for `dialogue.quest(id)`. */
  journalEntry(id) {
    const q = this.get(id);
    const def = this.defs.get(id);
    if (!q || !def) return null;
    this._syncObjectives(def, q);
    return {
      id, name: def.name, title: def.name, type: def.type ?? 'side',
      location: def.location ?? '', giver: def.giver ?? '',
      brief: def.brief ?? '',
      desc: q.desc,
      status: q.status,
      completed: q.status !== 'active',
      outcome: q.outcome ?? null,
      outcomeLabel: q.outcome ? (def.outcomes?.[q.outcome]?.label ?? q.outcome) : null,
      stageIndex: q.stageIndex,
      stageCount: def.stages.length,
      log: q.logs.slice(),
      objectives: q.objectives.map((o) => ({ ...o })),
    };
  }

  // ----------------------------------------------------------------- mutation

  start(id, stageId = null) {
    const def = this.defs.get(id);
    if (!def) { console.warn(`[quests] unknown quest "${id}"`); return null; }
    if (this.ctx.state.quests.has(id)) return this.get(id);

    const q = {
      id, title: def.name, name: def.name, type: def.type ?? 'side',
      location: def.location ?? '', desc: def.brief ?? '',
      status: 'active', completed: false,
      stageIndex: 0, stage: def.stages[0].id,
      objectives: [], _obj: {}, logs: [], outcome: null,
      startedAt: this.ctx.state.world.day,
    };
    this.ctx.state.quests.set(id, q);
    if (stageId) {
      const idx = def.stages.findIndex((s) => s.id === stageId);
      if (idx >= 0) { q.stageIndex = idx; q.stage = stageId; }
    }
    this._enterStage(def, q, def.stages[q.stageIndex]);

    this.ctx.bus.emit('quest:started', { id, name: def.name });
    this.ctx.bus.emit('ui:notify', {
      text: `${def.type === 'main' ? 'MAIN QUEST' : 'NEW QUEST'}: ${def.name}`, kind: 'quest',
    });
    this.ctx.get('audio')?.play?.('ui.quest', { volume: 0.9 });
    this._dirty = true;
    return q;
  }

  /** Advance to `stageId`, or to the current stage's declared successor. */
  advance(id, stageId = null) {
    const def = this.defs.get(id);
    const q = this.get(id) ?? this.start(id);
    if (!def || !q || q.status !== 'active') return q;

    const cur = def.stages[q.stageIndex];
    let nextIdx;
    if (stageId) nextIdx = def.stages.findIndex((s) => s.id === stageId);
    else if (cur.next) nextIdx = def.stages.findIndex((s) => s.id === cur.next);
    else nextIdx = q.stageIndex + 1;

    if (nextIdx < 0) { console.warn(`[quests] "${id}" has no stage "${stageId}"`); return q; }
    // Content advances from several places; never let a late call rewind.
    if (nextIdx < q.stageIndex) return q;
    if (nextIdx >= def.stages.length) return this.complete(id);
    if (nextIdx === q.stageIndex) return q;

    if (cur.onComplete) applyEffects(cur.onComplete, this._scope(def));

    q.stageIndex = nextIdx;
    q.stage = def.stages[nextIdx].id;
    this._enterStage(def, q, def.stages[nextIdx]);
    this.ctx.bus.emit('quest:stage', { id, stage: q.stage, index: nextIdx });
    this._dirty = true;
    return q;
  }

  complete(id, outcome = null) {
    const def = this.defs.get(id);
    const q = this.get(id) ?? this.start(id);
    if (!def || !q || q.status !== 'active') return q;

    q.status = 'complete';
    q.outcome = outcome;

    const oc = outcome ? def.outcomes?.[outcome] : null;
    if (oc) {
      if (oc.log) q.logs.push(oc.log);
      if (oc.effects) applyEffects(oc.effects, this._scope(def));
    }
    const r = def.rewards ?? {};
    if (r.xp) this.ctx.state.awardXp(r.xp, def.name);
    if (r.caps) {
      this.ctx.state.player.caps += r.caps;
      this.ctx.bus.emit('inventory:changed', { defId: 'caps', count: r.caps });
    }
    for (const it of r.items ?? []) this.ctx.state.addItem(it.id ?? it, it.count ?? 1);

    this.ctx.state.setFlag(`quest.${id}.complete`);
    if (outcome) this.ctx.state.setFlag(`quest.${id}.${outcome}`);
    this.ctx.bus.emit('quest:completed', { id, name: def.name, outcome });
    this.ctx.bus.emit('ui:notify', { text: `QUEST COMPLETE: ${def.name}`, kind: 'quest' });
    this.ctx.get('audio')?.play?.('ui.quest', { volume: 1 });
    this._syncObjectives(def, q);
    this.module.deliverQuestLog?.(this.journalEntry(id));
    return q;
  }

  fail(id, reason = null) {
    const def = this.defs.get(id);
    const q = this.get(id);
    if (!def || !q || q.status !== 'active') return q;
    q.status = 'failed';
    if (reason) q.logs.push(reason);
    this._syncObjectives(def, q);
    this.ctx.state.setFlag(`quest.${id}.failed`);
    this.ctx.bus.emit('quest:failed', { id, name: def.name, reason });
    this.ctx.bus.emit('ui:notify', { text: `QUEST FAILED: ${def.name}`, kind: 'bad' });
    return q;
  }

  completeObjective(questId, objId) {
    const q = this.get(questId);
    if (!q) return;
    const def = this.defs.get(questId);
    const stage = def?.stages[q.stageIndex];
    const obj = stage?.objectives?.find((o) => o.id === objId);
    if (!obj) return;
    this._markDone(def, q, obj);
    this._dirty = true;
  }

  // ------------------------------------------------------------------ interns

  _scope(def) {
    return {
      state: this.ctx.state, ctx: this.ctx, quests: this,
      npc: null, memory: null, module: this.module,
    };
  }

  _enterStage(def, q, stage) {
    for (const o of stage.objectives ?? []) {
      if (!q._obj[o.id]) q._obj[o.id] = { done: false, count: 0 };
    }
    if (stage.log) q.logs.push(stage.log);
    if (stage.onEnter) applyEffects(stage.onEnter, this._scope(def));
    if (stage.log) this.ctx.bus.emit('quest:log', { id: def.id, log: stage.log });
    this._syncObjectives(def, q);
    this.module.deliverQuestLog?.(this.journalEntry(def.id));
  }

  _markDone(def, q, obj) {
    const rec = q._obj[obj.id];
    if (!rec || rec.done) return false;
    rec.done = true;
    this.ctx.bus.emit('quest:objective', { id: def.id, objective: obj.id, text: obj.text });
    this.ctx.bus.emit('ui:notify', { text: `Objective complete: ${obj.text}`, kind: 'objective' });
    if (obj.xp) this.ctx.state.awardXp(obj.xp, obj.text);
    if (obj.onComplete) applyEffects(obj.onComplete, this._scope(def));
    this._syncObjectives(def, q);
    return true;
  }

  /** Re-derive every active quest's objectives from world state. */
  evaluate() {
    const state = this.ctx.state;
    for (const q of state.quests.values()) {
      if (q.status !== 'active') continue;
      const def = this.defs.get(q.id);
      if (!def) continue;
      const stage = def.stages[q.stageIndex];
      if (!stage) continue;

      let allDone = true;
      let failed = false;
      for (const obj of stage.objectives ?? []) {
        const rec = (q._obj[obj.id] ??= { done: false, count: 0 });
        if (rec.done) continue;
        const { satisfied, count, broke } = this._testObjective(obj, state);
        rec.count = count;
        if (broke) { failed = true; continue; }
        if (satisfied) this._markDone(def, q, obj);
        // A `protect` objective is a standing tripwire, never a gate: it can
        // only ever fail, so it must not hold the stage open forever.
        else if (!obj.optional && obj.kind !== 'protect') allDone = false;
      }

      if (failed && stage.failOnBreak !== false) {
        this.fail(q.id, stage.failLog ?? 'The people I was supposed to keep alive are not alive.');
        continue;
      }
      if (allDone && !stage.terminal) {
        if (stage.index >= def.stages.length - 1 && !stage.next) this.complete(q.id, stage.outcome ?? null);
        else this.advance(q.id);
      }
    }
  }

  _testObjective(obj, state) {
    const need = obj.count ?? 1;
    switch (obj.kind) {
      case 'flag':
        return { satisfied: state.hasFlag(obj.key), count: state.hasFlag(obj.key) ? 1 : 0 };
      case 'talk': {
        const f = obj.flag ?? `npc.${obj.key}.met`;
        return { satisfied: state.hasFlag(f), count: state.hasFlag(f) ? 1 : 0 };
      }
      case 'hack': {
        const f = obj.flag ?? `terminal.${obj.key}.hacked`;
        return { satisfied: state.hasFlag(f), count: state.hasFlag(f) ? 1 : 0 };
      }
      case 'reach': {
        const ok = state.discovered.has(obj.key) || state.hasFlag(`reached.${obj.key}`);
        return { satisfied: ok, count: ok ? 1 : 0 };
      }
      case 'kill': {
        const n = this._kills.get(obj.key) ?? 0;
        return { satisfied: n >= need, count: n };
      }
      case 'collect': {
        const n = state.countItem(obj.key);
        return { satisfied: n >= need, count: n };
      }
      case 'protect':
        return { satisfied: false, count: 0, broke: state.hasFlag(obj.key) };
      case 'custom':
        return { satisfied: !!obj.check?.(state, this.ctx), count: 0 };
      default:
        return { satisfied: false, count: 0 };
    }
  }
}

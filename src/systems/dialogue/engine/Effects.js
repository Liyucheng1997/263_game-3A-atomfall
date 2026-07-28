/**
 * Effect application. Every consequence a line of dialogue, a terminal entry or
 * a quest stage can have on the world goes through this one function, so the
 * list of things content is allowed to do is finite, auditable, and always
 * routed through `GameState` methods (which emit the bus events other modules
 * are listening to).
 *
 * An effect is a plain object; unknown keys are ignored rather than thrown, so
 * a half-written quest never takes the frame loop down with it.
 */

const asArray = (v) => (v == null ? [] : Array.isArray(v) ? v : [v]);

/**
 * @param {object|object[]} effects
 * @param {{state, ctx, quests, npc, memory, module}} scope
 */
export function applyEffects(effects, scope) {
  for (const e of asArray(effects)) applyEffect(e, scope);
}

function applyEffect(e, scope) {
  if (!e) return;
  if (typeof e === 'string') return void scope.state.setFlag(e);
  if (typeof e === 'function') return void e(scope.ctx, scope);

  const { state, ctx } = scope;

  for (const f of asArray(e.flag)) state.setFlag(f);
  for (const f of asArray(e.clearFlag)) { state.flags.delete(f); }

  if (e.faction) {
    for (const [k, v] of Object.entries(e.faction)) state.adjustFaction(k, v);
  }

  if (e.caps) {
    state.player.caps = Math.max(0, state.player.caps + e.caps);
    ctx.bus.emit('inventory:changed', { defId: 'caps', count: e.caps });
    notify(scope, e.caps > 0 ? `+${e.caps} caps` : `${e.caps} caps`, 'loot');
  }

  for (const g of asArray(e.give)) {
    const id = typeof g === 'string' ? g : g.id;
    const n = typeof g === 'string' ? 1 : (g.count ?? 1);
    state.addItem(id, n);
    notify(scope, `Added: ${itemLabel(id)}${n > 1 ? ` (${n})` : ''}`, 'loot');
  }
  for (const t of asArray(e.take)) {
    const id = typeof t === 'string' ? t : t.id;
    const n = typeof t === 'string' ? 1 : (t.count ?? 1);
    state.removeItem(id, n);
  }

  if (e.xp) state.awardXp(e.xp, e.reason ?? 'dialogue');

  if (e.skill) {
    for (const [k, v] of Object.entries(e.skill)) {
      state.player.skills[k] = Math.max(0, Math.min(100, (state.player.skills[k] ?? 0) + v));
      ctx.bus.emit('state:skillChanged', { skill: k, value: state.player.skills[k], delta: v });
      if (v > 0) notify(scope, `${k} increased`, 'good');
    }
  }

  if (e.heal) state.heal(e.heal);
  if (e.damage) state.damage(e.damage, { source: e.damageSource ?? 'dialogue' });
  if (e.rads) state.addRads(e.rads);

  if (e.discover) state.discover(e.discover.id ?? e.discover, e.discover.label ?? e.discover);

  if (e.quest) {
    const q = scope.quests;
    if (e.quest.start) q?.start(e.quest.start);
    if (e.quest.advance) q?.advance(e.quest.advance, e.quest.stage);
    if (e.quest.objective) q?.completeObjective(e.quest.id ?? e.quest.questId, e.quest.objective);
    if (e.quest.complete) q?.complete(e.quest.complete, e.quest.outcome);
    if (e.quest.fail) q?.fail(e.quest.fail, e.quest.reason);
  }

  if (e.memory && scope.memory) Object.assign(scope.memory, e.memory);

  if (e.notify) notify(scope, e.notify, e.notifyKind ?? 'info');
  if (e.subtitle) ctx.bus.emit('ui:subtitle', { text: e.subtitle, ms: e.subtitleMs ?? 3200 });

  if (e.note) scope.module?.deliverNote?.(e.note);
  if (e.holotape) scope.module?.deliverHolotape?.(e.holotape);

  if (e.sound) ctx.get('audio')?.play?.(e.sound);

  if (e.hostile) scope.module?.setNpcHostile?.(e.hostile);
  if (e.killNpc) scope.module?.killNpc?.(e.killNpc);
  if (e.leaves) scope.module?.removeNpc?.(e.leaves);

  if (e.emit) ctx.bus.emit(e.emit.channel, e.emit.payload ?? {});
  if (e.fn) e.fn(ctx, scope);
}

function notify(scope, text, kind) {
  scope.ctx.bus.emit('ui:notify', { text, kind });
}

/** Human labels for the handful of items dialogue hands out. */
export const ITEM_LABELS = {
  caps: 'Caps',
  stimpak: 'Stimpak',
  radaway: 'Rad-Away',
  radx: 'Rad-X',
  bobbypin: 'Bobby Pin',
  clean_water: 'Purified Water',
  well_sample: 'Well Water Sample',
  med_cache: 'VAULT-COR Medical Cache',
  vacuum_tube: '5U4-G Rectifier Tube',
  ambrose_tags: "Ambrose Mullen's Tags",
  cistern_key: 'Cistern Keycard',
  vent_charge: 'Shaped Cap Charge',
  throttle_wheel: 'Coolant Throttle Wheel',
  pennywhistle_core: 'Domestic Behaviour Core',
  ledger_page: "Kessick's Draw Ledger",
  atom_cola: 'ATOM-COLA (warm)',
  brahmin_jerky: 'Brahmin Jerky',
  scrap_electronics: 'Scrap Electronics',
  laundromat_token: 'Laundromat Toll Token',
  church_pamphlet: 'Second Flash Pamphlet',
};

export function itemLabel(id) {
  return ITEM_LABELS[id] ?? id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

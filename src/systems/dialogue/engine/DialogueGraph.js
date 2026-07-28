import { evalWhen, describeCheck, rollCheck } from './Conditions.js';
import { applyEffects } from './Effects.js';
import { sfx } from '../ui/sfx.js';

/**
 * The graph walker.
 *
 * Holds every registered NPC definition and conversation tree, the per-NPC
 * memory record, and the state of the conversation currently in progress. It
 * knows nothing about DOM, cameras or Three.js — `view()` returns a plain
 * object and the UI renders it. That split is what lets `__dialogueDebug__`
 * dump a whole tree to the console without opening anything.
 *
 * ── Node schema ─────────────────────────────────────────────────────────────
 * {
 *   id:      'root',
 *   speaker: 'Doctor Ilsa Voight',        // defaults to the NPC's name
 *   emotion: 'wary',                      // animation cue, emitted on the bus
 *   text:    string | (ctx, scope) => string | string[],   // array = rotates
 *   onEnter: Effect | Effect[],           // applied once, on entry
 *   effects: Effect | Effect[],           // alias for onEnter, reads better on endings
 *   choices: Choice[],
 *   next:    'nodeId' | (ctx, scope) => 'nodeId',   // used when no choices
 *   end:     true,                        // closes the conversation
 * }
 *
 * ── Choice schema ───────────────────────────────────────────────────────────
 * {
 *   id:        'ask_about_well',
 *   text:      string | (ctx, scope) => string,
 *   tag:       'Lie' | 'Barter' | 'Intimidate' | 'Truth' | 'Kind' | 'Threaten',
 *   when:      Condition,                 // visibility (declarative)
 *   condition: (ctx, scope) => boolean,   // visibility (predicate)
 *   check:     { skill:'speech', dc:45, mode:'roll'|'gate' }
 *            | { special:'intelligence', dc:6 },
 *   effects:   Effect | Effect[],         // always applied
 *   successEffects / failureEffects,      // applied on the respective branch
 *   success / failure: 'nodeId',          // check branches
 *   next:      'nodeId' | fn,             // when there is no check
 *   once:      true,                      // hide after it has been taken
 *   exit:      true,                      // close after applying effects
 * }
 */

const END = '#end';

export class DialogueGraph {
  constructor(module) {
    this.module = module;
    this.ctx = module.ctx;

    /** @type {Map<string, object>} npcId -> npc definition */
    this.npcs = new Map();
    /** @type {Map<string, object>} npcId -> { nodes, entry, barks } */
    this.trees = new Map();
    /** @type {Map<string, object>} npcId -> memory record */
    this.memory = new Map();

    this.session = null;
    this.lastFeedback = null;
  }

  // ------------------------------------------------------------- registration

  registerNpc(def) {
    this.npcs.set(def.id, def);
    if (def.tree) this.registerTree(def.id, def.tree);
    return def;
  }

  registerTree(npcId, tree) {
    const nodes = new Map();
    for (const n of tree.nodes ?? []) {
      if (nodes.has(n.id)) console.warn(`[dialogue] duplicate node "${n.id}" in tree "${npcId}"`);
      nodes.set(n.id, n);
    }
    this.trees.set(npcId, { ...tree, nodeMap: nodes });
    return tree;
  }

  npc(id) { return this.npcs.get(id); }

  mem(npcId) {
    let m = this.memory.get(npcId);
    if (!m) {
      m = { met: false, talks: 0, disposition: 0, taken: new Set(), lastNode: null, dead: false, hostile: false };
      this.memory.set(npcId, m);
    }
    return m;
  }

  scope(npcId) {
    return {
      state: this.ctx.state,
      ctx: this.ctx,
      npc: this.npcs.get(npcId) ?? null,
      npcId,
      memory: this.mem(npcId),
      quests: this.module.questEngine,
      module: this.module,
      graph: this,
    };
  }

  // ------------------------------------------------------------------ session

  /** Pick the entry node: first matching greeting, else `tree.entry`, else 'root'. */
  entryNode(npcId) {
    const tree = this.trees.get(npcId);
    if (!tree) return null;
    const scope = this.scope(npcId);
    if (Array.isArray(tree.greetings)) {
      for (const g of tree.greetings) {
        if (evalWhen(g.when, scope) && (!g.condition || g.condition(this.ctx, scope))) return g.node;
      }
    }
    return tree.entry ?? 'root';
  }

  start(npcId, nodeId = null) {
    const tree = this.trees.get(npcId);
    if (!tree) { console.warn(`[dialogue] no tree registered for "${npcId}"`); return null; }
    const mem = this.mem(npcId);
    if (mem.dead) return null;

    this.session = { npcId, nodeId: null, node: null, choices: [], history: [] };
    const start = nodeId ?? this.entryNode(npcId);
    this.lastFeedback = null;
    this._enter(start);

    mem.talks += 1;
    mem.met = true;
    this.ctx.state.setFlag(`npc.${npcId}.met`);
    return this.view();
  }

  end() {
    if (this.session) {
      const mem = this.mem(this.session.npcId);
      mem.lastNode = this.session.nodeId;
    }
    this.session = null;
  }

  isOpen() { return !!this.session; }

  _node(nodeId) {
    const tree = this.trees.get(this.session.npcId);
    return tree?.nodeMap.get(nodeId) ?? null;
  }

  _enter(nodeId) {
    if (!nodeId || nodeId === END) { this.session.node = null; this.session.nodeId = END; return; }
    const node = this._node(nodeId);
    if (!node) {
      console.warn(`[dialogue] missing node "${nodeId}" in "${this.session.npcId}"`);
      this.session.nodeId = END; this.session.node = null; return;
    }
    this.session.nodeId = nodeId;
    this.session.node = node;
    this.session.history.push(nodeId);

    const scope = this.scope(this.session.npcId);
    // `onEnter` and `effects` are the same thing on a node; content uses
    // whichever reads better next to the line it belongs to.
    if (node.onEnter) applyEffects(node.onEnter, scope);
    if (node.effects) applyEffects(node.effects, scope);
    if (node.emotion) {
      this.ctx.bus.emit('dialogue:emotion', { npcId: this.session.npcId, emotion: node.emotion });
    }
    this.session.choices = this._buildChoices(node, scope);
  }

  _buildChoices(node, scope) {
    const out = [];
    const mem = scope.memory;
    for (const c of node.choices ?? []) {
      if (c.once && mem.taken.has(choiceKey(node.id, c))) continue;
      if (c.when && !evalWhen(c.when, scope)) continue;
      if (c.condition && !c.condition(this.ctx, scope)) continue;
      const desc = c.check ? describeCheck(c.check, scope.state) : null;
      out.push({
        id: c.id ?? `c${out.length}`,
        raw: c,
        text: resolveText(c.text, this.ctx, scope),
        tag: c.tag ?? null,
        check: desc,
        locked: !!(desc && !desc.attainable),
      });
    }
    return out;
  }

  /** The plain object the UI renders. */
  view() {
    if (!this.session) return null;
    const { npcId, node } = this.session;
    if (!node) return { npcId, ended: true };
    const scope = this.scope(npcId);
    const npc = this.npcs.get(npcId);
    return {
      npcId,
      nodeId: this.session.nodeId,
      speaker: node.speaker ?? npc?.name ?? npcId,
      subtitle: npc?.title ?? null,
      emotion: node.emotion ?? 'neutral',
      text: resolveText(node.text, this.ctx, scope),
      choices: this.session.choices.map((c, i) => ({
        index: i, id: c.id, text: c.text, tag: c.tag, check: c.check, locked: c.locked,
      })),
      /** No choices and no `next` means "press E / click to continue and close". */
      canContinue: this.session.choices.length === 0,
      feedback: this.lastFeedback,
      ended: false,
    };
  }

  // ----------------------------------------------------------------- stepping

  /** Advance a node that has no choices. */
  continue() {
    if (!this.session?.node) return this.view();
    const node = this.session.node;
    const scope = this.scope(this.session.npcId);
    this.lastFeedback = null;
    if (node.end || !node.next) { this.session.nodeId = END; this.session.node = null; return this.view(); }
    this._enter(typeof node.next === 'function' ? node.next(this.ctx, scope) : node.next);
    return this.view();
  }

  choose(index) {
    if (!this.session) return null;
    const entry = this.session.choices[index];
    if (!entry || entry.locked) return this.view();
    const c = entry.raw;
    const scope = this.scope(this.session.npcId);
    const nodeId = this.session.nodeId;

    this.ctx.bus.emit('dialogue:choice', { nodeId, choiceId: entry.id, npcId: this.session.npcId });
    if (c.once) scope.memory.taken.add(choiceKey(nodeId, c));

    let target = c.next;
    this.lastFeedback = null;

    if (c.check) {
      const { pass, desc } = rollCheck(c.check, scope.state);
      this.lastFeedback = {
        pass, label: desc.label, dc: desc.dc, value: desc.value,
        chance: desc.chance, mode: desc.mode,
      };
      this.ctx.bus.emit('dialogue:check', { npcId: this.session.npcId, ...this.lastFeedback });
      sfx(this.ctx, pass ? 'unlock' : 'deny');
      applyEffects(pass ? c.successEffects : c.failureEffects, scope);
      target = (pass ? c.success : c.failure) ?? c.next;
      if (pass && c.check.skill) scope.memory.disposition += 1;
      if (!pass) scope.memory.disposition -= 1;
    }

    applyEffects(c.effects, scope);

    if (c.exit || target === END) { this.session.nodeId = END; this.session.node = null; return this.view(); }
    this._enter(typeof target === 'function' ? target(this.ctx, scope) : target);
    return this.view();
  }

  // -------------------------------------------------------------------- debug

  /** Walk every node and report unreachable / dangling references. */
  audit(npcId) {
    const tree = this.trees.get(npcId);
    if (!tree) return { npcId, error: 'no tree' };
    const missing = [];
    const reachable = new Set();
    const targets = (n) => {
      const t = [];
      if (typeof n.next === 'string') t.push(n.next);
      for (const c of n.choices ?? []) {
        for (const k of ['next', 'success', 'failure']) if (typeof c[k] === 'string') t.push(c[k]);
      }
      return t;
    };
    const queue = [this.entryNode(npcId), ...(tree.greetings ?? []).map((g) => g.node)];
    while (queue.length) {
      const id = queue.pop();
      if (!id || id === END || reachable.has(id)) continue;
      const n = tree.nodeMap.get(id);
      if (!n) { missing.push(id); continue; }
      reachable.add(id);
      queue.push(...targets(n));
    }
    const orphans = [...tree.nodeMap.keys()].filter((k) => !reachable.has(k));
    return { npcId, nodes: tree.nodeMap.size, reachable: reachable.size, missing, orphans };
  }
}

function choiceKey(nodeId, c) {
  return `${nodeId}/${c.id ?? c.text?.slice?.(0, 24) ?? '?'}`;
}

export function resolveText(text, ctx, scope) {
  if (text == null) return '';
  if (typeof text === 'function') return text(ctx, scope);
  if (Array.isArray(text)) {
    const i = (scope.memory?.talks ?? 0) % text.length;
    const picked = text[i];
    return typeof picked === 'function' ? picked(ctx, scope) : picked;
  }
  return text;
}

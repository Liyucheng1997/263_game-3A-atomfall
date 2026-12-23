import * as THREE from 'three';

import { DialogueGraph } from './engine/DialogueGraph.js';
import { BarkDirector } from './engine/Barks.js';
import { applyEffects, itemLabel } from './engine/Effects.js';
import { evalWhen } from './engine/Conditions.js';
import { DialogueUI } from './ui/DialogueUI.js';
import { CameraDirector } from './ui/CameraDirector.js';
import { installStyles } from './ui/styles.js';
import { sfx } from './ui/sfx.js';
import { QuestEngine } from './quests/QuestEngine.js';
import { TerminalMinigame } from './terminal/TerminalMinigame.js';
import { LockpickMinigame } from './terminal/LockpickMinigame.js';
import {
  NPCS, QUESTS, TERMINALS, HOLOTAPES, NOTES,
  LOCKS, PROPS, TERMINAL_PROPS, BASELINE_SKILLS, STARTING_ITEMS,
} from './content/index.js';
import { buildTerminalBody, buildCabinet, buildWellhead, buildStairHead } from './world/Standins.js';

const TERMINALS_BY_ID = new Map(TERMINALS.map((t) => [t.id, t]));
const HOLOTAPES_BY_ID = new Map(HOLOTAPES.map((t) => [t.id, t]));
const NOTES_BY_ID = new Map(NOTES.map((t) => [t.id, t]));

const INTERACT_RANGE = 3.2;
const INTERACT_CONE = 0.86;   // cos of the half-angle you must be looking within

/**
 * DIALOGUE — conversation graph, quest engine, terminals and locks.
 *
 * Publishes the `dialogue` service. Owns nothing outside
 * `src/systems/dialogue/**` and degrades cleanly when `entities`, `hud`,
 * `pipboy` or `audio` are absent: it puts up its own stand-in speakers, its
 * own interaction prompt, and its own CRT layer, so the whole content slice is
 * playable with this module and the engine alone.
 */
export class DialogueModule {
  constructor() {
    this.name = 'dialogue';
    this.label = 'INDEXING CONVERSATIONS';
    this.order = 42;

    this.ctx = null;
    this.graph = null;
    this.questEngine = null;

    /** @type {Array<{id,object,prompt,onUse,anchor:THREE.Vector3,npcId?:string}>} */
    this.interactables = [];
    this.anchors = new Map();

    this._disposables = [];
    this._pending = { notes: [], tapes: [], quests: [] };
    this._probeAccum = 0;
    this._current = null;
    this._promptId = null;
    this._wasLocked = false;

    this._camDir = new THREE.Vector3();
    this._toObj = new THREE.Vector3();
    this._head = new THREE.Vector3();
  }

  // ═══════════════════════════════════════════════════════════════════ init

  async init(ctx) {
    this.ctx = ctx;
    installStyles();

    this.graph = new DialogueGraph(this);
    this.questEngine = new QuestEngine(this);
    this.ui = new DialogueUI(this);
    this.camera = new CameraDirector(ctx);
    this.terminal = new TerminalMinigame(this);
    this.lockpick = new LockpickMinigame(this);
    this.barks = new BarkDirector(this);

    this._seedCharacter();

    for (const npc of NPCS) this.graph.registerNpc(npc);
    this.questEngine.defineAll(QUESTS);
    await this._yield();

    this._buildWorld();
    await this._yield();

    this.questEngine.bind(ctx.bus);
    this.barks.bind(ctx.bus);
    this._bind(ctx.bus);
    this._provide(ctx);
    this._installDebug();

    if (import.meta.env?.DEV) this._audit();
  }

  _yield() { return new Promise((r) => setTimeout(r, 0)); }

  /**
   * Seed the character sheet this content is written against — but only if
   * nothing else has touched it. `GameState` starts every skill at a flat 15,
   * which is a placeholder, not a build; against a flat 15 every check in the
   * game would be a locked grey line and the whole point of showing the
   * requirements would be lost.
   */
  _seedCharacter() {
    const skills = this.ctx.state.player.skills;
    const untouched = Object.values(skills).every((v) => v === 15);
    if (untouched) {
      Object.assign(skills, BASELINE_SKILLS);
      this.ctx.bus.emit('state:skillsSeeded', { source: 'dialogue', skills: { ...BASELINE_SKILLS } });
    }
    for (const it of STARTING_ITEMS) {
      if (this.ctx.state.countItem(it.id) === 0) this.ctx.state.addItem(it.id, it.count);
    }
  }

  // ════════════════════════════════════════════════════════════ world build

  _origin() {
    const w = this.ctx.get('world');
    return w?.spawnPoint ? w.spawnPoint.clone() : new THREE.Vector3(0, 0, 0);
  }

  _place(offset) {
    const o = this._origin();
    const x = o.x + offset[0];
    const z = o.z + offset[2];
    const y = this.ctx.collision?.heightAt?.(x, z) ?? 0;
    return new THREE.Vector3(x, y + (offset[1] ?? 0), z);
  }

  _buildWorld() {
    this.group = new THREE.Group();
    this.group.name = 'dialogue:props';
    this.ctx.scene.add(this.group);

    this._buildSpeakers();

    const screenMat = new THREE.MeshStandardMaterial({
      color: 0x0b2d18, emissive: new THREE.Color(0x3bff78), emissiveIntensity: 1.55, roughness: 0.4,
    });
    const forged = (id, params) => this.ctx.get('world')?.surfaces?.material?.(id, params) ?? new THREE.MeshStandardMaterial(params);
    const caseMat = forged('metal', { color: 0x7d8263 });
    this._disposables.push(screenMat, caseMat);

    for (const tp of TERMINAL_PROPS) {
      const def = TERMINALS_BY_ID.get(tp.id);
      if (!def) continue;
      const pos = this._place(tp.offset);
      const body = new THREE.Mesh(buildTerminalBody(), caseMat);
      body.position.copy(pos);
      body.rotation.y = Math.atan2(this._origin().x - pos.x, this._origin().z - pos.z);
      body.castShadow = true;
      this.group.add(body);
      this._disposables.push(body.geometry);

      const screenGeo = new THREE.PlaneGeometry(0.62, 0.36);
      const screen = new THREE.Mesh(screenGeo, screenMat);
      screen.position.set(0, 0.97, 0.2);
      screen.rotation.x = -0.24;
      body.add(screen);
      this._disposables.push(screenGeo);

      this.ctx.collision?.addBox?.(new THREE.Box3().setFromObject(body), { tag: 'dialogue:terminal' });
      this.addInteractable({
        id: `terminal:${tp.id}`,
        object: body,
        anchorOffset: 1.05,
        prompt: () => `${TERMINALS_BY_ID.get(tp.id).title.split('—')[0].trim()}`,
        onUse: () => this.openTerminal(tp.id),
      });
    }

    // One material per lock so the three of them are not the same olive slab
    // repeated: chalked VAULT-COR olive, a pastel appliance door, galvanised
    // steel gone to rust.
    const lockMats = new Map();
    for (const lock of LOCKS) {
      const m = forged('metal', { color: new THREE.Color(lock.tint ?? 0x6b543c).multiplyScalar(1.25) });
      lockMats.set(lock.id, m);
      this._disposables.push(m);
    }
    for (const lock of LOCKS) {
      const pos = this._place(lock.offset);
      const mesh = new THREE.Mesh(buildCabinet(), lockMats.get(lock.id));
      mesh.position.copy(pos);
      mesh.rotation.y = lock.facing ?? Math.atan2(this._origin().x - pos.x, this._origin().z - pos.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this._disposables.push(mesh.geometry);
      this.ctx.collision?.addBox?.(new THREE.Box3().setFromObject(mesh), { tag: 'dialogue:lock' });
      this.addInteractable({
        id: `lock:${lock.id}`,
        object: mesh,
        anchorOffset: 0.6,
        prompt: () => (this.ctx.state.hasFlag(`lock.${lock.id}.opened`) ? `${lock.label} (open)` : lock.prompt),
        onUse: () => {
          if (this.ctx.state.hasFlag(`lock.${lock.id}.opened`)) {
            this.ctx.bus.emit('ui:notify', { text: 'Already open.', kind: 'info' });
            return;
          }
          this.openLock(lock);
        },
      });
    }

    const propMat = forged('metal', { color: 0xa08650 });
    this._disposables.push(propMat);
    for (const p of PROPS) {
      const pos = this._place(p.offset);
      const geo = p.kind === 'sample' ? buildWellhead() : buildStairHead();
      const mesh = new THREE.Mesh(geo, propMat);
      mesh.position.copy(pos);
      mesh.castShadow = true;
      this.group.add(mesh);
      this._disposables.push(geo);
      this.addInteractable({
        id: `prop:${p.id}`,
        object: mesh,
        anchorOffset: 1.0,
        prompt: () => p.prompt,
        onUse: () => this._useProp(p),
      });
    }
  }

  /**
   * Bodies for the eight speakers.
   *
   * ENTITIES owns characters, so every speaker is a real rig from its
   * `spawnNpc` path: skeleton, skinned mesh, wardrobe, gait, foot IK, look-at
   * and hitboxes, spawned peaceful, rooted and non-targetable. Each NPC def
   * names the archetype and the wardrobe (`look`) it wants; the id is handed
   * over too, so `entities.byId('voight')` is the shared handle.
   *
   * There is no fallback body any more. The merged stand-in figures this
   * module used to draw were the single worst-looking thing in the build, and
   * a placeholder that only ever renders when a dependency is missing is a
   * placeholder nobody ever looks at. Without ENTITIES the conversations still
   * run off an empty anchor — the writing, quests, terminals and locks are all
   * intact — there is simply nobody standing there.
   */
  _buildSpeakers() {
    const entities = this.ctx.get('entities');

    for (const npc of NPCS) {
      const pos = this._place(npc.offset ?? [0, 0, 4]);
      const yaw = npc.facing ?? 0;

      // already standing there (ENTITIES placed them itself) — defer entirely
      const existing = entities?.byId?.(npc.id);
      if (existing?.root) {
        this.anchors.set(npc.id, existing);
        this._registerNpcInteractable(npc, existing.root);
        continue;
      }

      const body = entities?.spawnNpc?.(npc.archetype ?? 'settler', pos, {
        id: npc.id,
        name: npc.name,
        look: npc.look ?? npc.id,
        faction: npc.faction,
        yaw,
        stationary: true,
        lookAtPlayer: true,
      });

      if (body?.root) {
        body.root.name = `npc:${npc.id}`;
        this.anchors.set(npc.id, body);
        this._registerNpcInteractable(npc, body.root);
        continue;
      }

      // ENTITIES absent: an empty anchor keeps every interaction, quest hook
      // and camera shot working without drawing a stand-in nobody wants to see.
      const anchor = new THREE.Object3D();
      anchor.position.copy(pos);
      anchor.rotation.y = yaw;
      anchor.name = `npc:${npc.id}:anchor`;
      this.group.add(anchor);
      this.anchors.set(npc.id, { root: anchor, bodiless: true });
      this._registerNpcInteractable(npc, anchor);
    }
  }

  _registerNpcInteractable(npc, object) {
    this.addInteractable({
      id: `npc:${npc.id}`,
      object,
      npcId: npc.id,
      anchorOffset: 1.68,
      prompt: () => `Talk to ${npc.name}`,
      visible: () => !this.graph.mem(npc.id).dead,
      onUse: () => this.start(npc.id),
    });
  }

  _useProp(p) {
    const scope = this._scope();
    if (p.when && !evalWhen(p.when, scope)) {
      this.ctx.bus.emit('ui:notify', { text: p.spent ?? 'Nothing more here.', kind: 'info' });
      return;
    }
    applyEffects(p.effects, scope);
    sfx(this.ctx, 'interact');
  }

  _scope(npcId = null) {
    return {
      state: this.ctx.state, ctx: this.ctx, quests: this.questEngine,
      npc: npcId ? this.graph.npc(npcId) : null,
      memory: npcId ? this.graph.mem(npcId) : null,
      module: this,
    };
  }

  // ══════════════════════════════════════════════════════════════════ wiring

  _bind(bus) {
    bus.on('combat:kill', ({ entity }) => {
      const id = entity?.id ?? entity?.defId;
      if (id && this.graph.npcs.has(id)) this.killNpc(id);
    });
    bus.on('service:ready', ({ name }) => {
      if (name === 'pipboy') this._flushPipboy();
    });
    bus.on('player:died', () => this.close());
    bus.on('pipboy:opened', () => { if (this.isOpen()) this.close(); });
    // Reading a terminal can move the world: republish as world events so
    // anyone listening (turrets, doors, markers) gets a chance to react.
    bus.on('terminal:hacked', ({ id }) => bus.emit('world:interact', { target: `terminal:${id}`, state: 'hacked' }));
  }

  _provide(ctx) {
    const quests = {
      all: () => this.questEngine.all(),
      active: () => this.questEngine.active(),
      completed: () => this.questEngine.completed(),
      get: (id) => this.questEngine.journalEntry(id),
      defs: () => [...this.questEngine.defs.values()],
      start: (id) => this.questEngine.start(id),
      advance: (id, stage) => this.questEngine.advance(id, stage),
      complete: (id, outcome) => this.questEngine.complete(id, outcome),
      fail: (id, reason) => this.questEngine.fail(id, reason),
    };

    ctx.provide('dialogue', {
      start: (npcId, nodeId) => this.start(npcId, nodeId),
      isOpen: () => this.isOpen(),
      close: () => this.close(),
      registerTree: (npcId, tree) => this.graph.registerTree(npcId, tree),
      registerNpc: (def) => {
        this.graph.registerNpc(def);
        const a = this.anchors.get(def.id);
        if (!a && def.object) this.anchors.set(def.id, { root: def.object });
        return def;
      },
      /** CONTRACTS §3 shape. */
      quest: (id) => this.questEngine.journalEntry(id),
      quests,
      journal: () => this.questEngine.all(),
      notes: () => NOTES.slice(),
      holotapes: () => HOLOTAPES.slice(),
      openTerminal: (terminalId, opts) => this.openTerminal(terminalId, opts),
      openLock: (lockDef) => this.openLock(lockDef),
      addInteractable: (def) => this.addInteractable(def),
      removeInteractable: (id) => this.removeInteractable(id),
      interactable: (id) => this.interactables.find((e) => e.id === id) ?? null,
      bark: (npcId, category) => this.barks.speak(npcId, category ?? 'idle', true),
      npcs: () => [...this.graph.npcs.values()].map((n) => ({ id: n.id, name: n.name, title: n.title })),
    });
  }

  _installDebug() {
    window.__dialogueDebug__ = (npcId, nodeId) => {
      if (!npcId) {
        const rows = [...this.graph.npcs.values()].map((n) => `${n.id.padEnd(14)} ${n.name}`);
        console.info(`[dialogue] speakers:\n${rows.join('\n')}`);
        return rows;
      }
      const ok = this.start(npcId, nodeId ?? null);
      if (!ok) console.warn(`[dialogue] no such speaker "${npcId}"`);
      return ok;
    };
    /** `__terminalDebug__(id)` to hack it; `__terminalDebug__(id, true)` to
     *  skip straight to the entry list. */
    window.__terminalDebug__ = (id, solved = false) => {
      const tid = id ?? TERMINALS[0].id;
      if (!TERMINALS_BY_ID.has(tid)) {
        console.info(`[dialogue] terminals: ${TERMINALS.map((t) => t.id).join(', ')}`);
        return false;
      }
      return this.openTerminal(tid, { solved: !!solved });
    };
    window.__lockDebug__ = (id) => this.openLock(LOCKS.find((l) => l.id === id) ?? LOCKS[0]);
    window.__questDebug__ = () => {
      const all = this.questEngine.all();
      console.table(all.map((q) => ({ id: q.id, name: q.name, status: q.status, stage: `${q.stageIndex + 1}/${q.stageCount}`, outcome: q.outcomeLabel ?? '' })));
      return all;
    };
    window.__dialogueAudit__ = () => this._audit(true);
  }

  _audit(verbose = false) {
    const problems = [];
    for (const id of this.graph.trees.keys()) {
      const r = this.graph.audit(id);
      if (r.missing.length || r.orphans.length) problems.push(r);
    }
    if (problems.length) console.warn('[dialogue] tree audit', problems);
    else if (verbose) console.info('[dialogue] tree audit clean');
    return problems;
  }

  // ══════════════════════════════════════════════════════════ conversations

  isOpen() {
    return !!this._current || this.terminal.isOpen() || this.lockpick.isOpen();
  }

  isTalking() { return !!this._current; }

  start(npcId, nodeId = null) {
    if (this.isOpen()) return false;
    if (!this.graph.trees.has(npcId)) return false;
    const view = this.graph.start(npcId, nodeId);
    if (!view) return false;

    this._current = npcId;
    this._grabInput();
    this.ctx.bus.emit('player:freeze', { frozen: true });
    this.ctx.bus.emit('dialogue:opened', { npcId });
    this.ctx.get('hud')?.setCrosshair?.('hidden');
    this.ctx.get('combat')?.holster?.(true);

    // Turn them to face you. A speaker delivering their best line to the back
    // of their own head is the single most immersion-breaking thing a
    // conversation camera can show. ENTITIES owns the turn — it goes through
    // the rig's own turn rate and look-at IK rather than snapping a transform.
    const a = this.anchors.get(npcId);
    if (a && !a.bodiless) this.ctx.get('entities')?.faceNpc?.(a, ctxCamera(this.ctx).position);

    // Framing is per-speaker: the default portrait distance puts the camera
    // inside anything wider than a person, and a domestic robot with its arms
    // out is a metre and a half across. NPC defs can carry `frame`.
    const npcDef = this.graph.npc(npcId);
    const frame = npcDef?.frame ?? null;
    const anchor = this.anchorFor(npcId);
    if (anchor) {
      this.camera.focus(anchor, {
        fov: frame?.fov ?? 47,
        distance: frame?.distance ?? 1.95,
        subject: a?.root ?? null,
        // Rig hitboxes live under `collision.raycastGroup`, not under the
        // entity — a parent-chain test can never find them, so the framing ray
        // would clamp on the speaker's own chest. Hand them over explicitly.
        hitboxes: a?.hitboxes ?? null,
      });
    }

    this.ui.setPrompt(null);
    this.ui.show(view);
    if (view.ended) this.close();
    return true;
  }

  choose(index) {
    if (!this._current) return;
    const view = this.graph.choose(index);
    if (!view || view.ended) { this.close(); return; }
    this.ui.render(view);
    const anchor = this.anchorFor(this._current);
    if (anchor) this.camera.retarget(anchor);
  }

  continueLine() {
    if (!this._current) return;
    const view = this.graph.continue();
    if (!view || view.ended) { this.close(); return; }
    this.ui.render(view);
  }

  close() {
    if (!this._current) return;
    const npcId = this._current;
    this._current = null;
    this.graph.end();
    this.ui.hide();
    this.camera.release();
    this._releaseInput();
    this.ctx.bus.emit('player:freeze', { frozen: false });
    this.ctx.bus.emit('dialogue:closed', { npcId });
    this.ctx.get('hud')?.setCrosshair?.('default');
    this.ctx.get('combat')?.holster?.(false);
  }

  // ═════════════════════════════════════════════════════════════ minigames

  openTerminal(terminalId, opts = {}) {
    if (this.isOpen()) return false;
    const def = TERMINALS_BY_ID.get(terminalId);
    if (!def) return false;
    this._grabInput();
    this.ctx.bus.emit('player:freeze', { frozen: true });
    this.ctx.get('hud')?.setCrosshair?.('hidden');
    return this.terminal.start(def, opts);
  }

  onTerminalClosed() {
    this._releaseInput();
    this.ctx.bus.emit('player:freeze', { frozen: false });
    this.ctx.get('hud')?.setCrosshair?.('default');
  }

  openLock(lockDef) {
    if (this.isOpen()) return false;
    if (!lockDef) return false;
    this._grabInput();
    const started = this.lockpick.start(lockDef);
    if (!started) { this._releaseInput(); return false; }
    this.ctx.bus.emit('player:freeze', { frozen: true });
    this.ctx.get('hud')?.setCrosshair?.('hidden');
    return true;
  }

  onLockClosed() {
    this._releaseInput();
    this.ctx.bus.emit('player:freeze', { frozen: false });
    this.ctx.get('hud')?.setCrosshair?.('default');
  }

  _grabInput() {
    this._wasLocked = this.ctx.input.locked;
    this.ctx.input.enabled = false;
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.ui.setPrompt(null);
    this._promptId = null;
    this._focus = null;          // so the prompt re-arms after we hand input back
    this.ctx.bus.emit('ui:promptClear');
  }

  _releaseInput() {
    this.ctx.input.enabled = true;
    if (!this._wasLocked) return;
    // Re-acquiring pointer lock right after Escape released it hits the
    // browser's own cooldown and rejects. That rejection is unhandled inside
    // `Input.requestLock`, so make the request here and swallow it — the
    // player controller re-locks on the next canvas click regardless.
    try {
      const p = this.ctx.renderer.domElement.requestPointerLock?.();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch { /* not lockable right now; the click handler will get it */ }
  }

  // ═══════════════════════════════════════════════════════ effects callbacks

  anchorFor(npcId) {
    const a = this.anchors.get(npcId);
    if (!a?.root) return null;
    if (typeof a.headPosition === 'function') return a.headPosition(this._head);
    return this._head.set(a.root.position.x, a.root.position.y + 1.62, a.root.position.z);
  }

  setNpcHostile(npcId) {
    const mem = this.graph.mem(npcId);
    mem.hostile = true;
    const npc = this.graph.npc(npcId);
    this.ctx.bus.emit('dialogue:hostile', { npcId, faction: npc?.faction });
    // Hand the body back to ENTITIES' combat brain — flipping `isHostile` on a
    // rooted speaker only produces an enemy that stands there.
    const entities = this.ctx.get('entities');
    const e = entities?.byId?.(npcId);
    if (e) {
      if (entities.makeHostile) entities.makeHostile(e);
      else e.isHostile = true;
    }
  }

  killNpc(npcId) {
    const mem = this.graph.mem(npcId);
    if (mem.dead) return;
    mem.dead = true;
    this.ctx.state.setFlag(`npc.${npcId}.dead`);
    const a = this.anchors.get(npcId);
    if (a?.isAlive) {
      // A real rig: let ENTITIES kill it so it ragdolls and stops thinking.
      this.ctx.get('entities')?.applyDamage?.(a, a.health + 999, { limb: 'torso', source: 'dialogue' });
    } else if (a?.bodiless && a.root) {
      a.root.visible = false;
    }
    this.ctx.bus.emit('dialogue:npcDied', { npcId });
  }

  removeNpc(npcId) {
    const mem = this.graph.mem(npcId);
    mem.dead = true;
    const a = this.anchors.get(npcId);
    if (a?.bodiless && a.root) a.root.visible = false;
    else if (a?.root) this.ctx.get('entities')?.despawn?.(a);
    this.ctx.bus.emit('dialogue:npcLeft', { npcId });
  }

  /** PIPBOY's DATA tab takes `{title, body, source}`; ours carry an author. */
  static _asNote(n) { return { id: n.id, title: n.title, body: n.body, source: n.author }; }

  /** …and holotapes as `{title, source, body}`, split into lines on its side. */
  static _asTape(t) {
    return { id: t.id, title: t.title, source: `${t.speaker} · ${t.date}`, body: t.transcript };
  }

  deliverNote(id) {
    const n = NOTES_BY_ID.get(id);
    if (!n) return;
    const payload = DialogueModule._asNote(n);
    const pb = this.ctx.get('pipboy');
    if (pb?.addNote) pb.addNote(payload);
    else this._pending.notes.push(n);
    // Mirrored into GameState so it survives a save and shows up even if
    // PIPBOY never lands — DataScreen merges `state.notes` by title.
    if (!this.ctx.state.notes.some((x) => x.title === n.title)) this.ctx.state.notes.push(payload);
    this.ctx.bus.emit('ui:notify', { text: `Note added: ${n.title}`, kind: 'loot' });
  }

  deliverHolotape(id) {
    const t = HOLOTAPES_BY_ID.get(id);
    if (!t) return;
    const pb = this.ctx.get('pipboy');
    if (pb?.addHolotape) pb.addHolotape(DialogueModule._asTape(t));
    else {
      this._pending.tapes.push(t);
      // No holotape shelf to put it on yet — file it as a note rather than
      // dropping it, but never do both or it shows up twice.
      if (!this.ctx.state.notes.some((x) => x.title === t.title)) {
        this.ctx.state.notes.push({ id: t.id, title: t.title, body: t.transcript, source: t.speaker });
      }
    }
    this.ctx.bus.emit('ui:notify', { text: `Holotape added: ${t.title}`, kind: 'loot' });
  }

  deliverQuestLog(entry) {
    if (!entry) return;
    const pb = this.ctx.get('pipboy');
    if (pb?.addQuest) pb.addQuest(entry);
    else this._pending.quests.push(entry);
  }

  _flushPipboy() {
    const pb = this.ctx.get('pipboy');
    if (!pb) return;
    for (const n of this._pending.notes.splice(0)) pb.addNote?.(DialogueModule._asNote(n));
    for (const t of this._pending.tapes.splice(0)) pb.addHolotape?.(DialogueModule._asTape(t));
    for (const q of this.questEngine.all()) pb.addQuest?.(q);
    this._pending.quests.length = 0;
  }

  // ══════════════════════════════════════════════════════════ interactables

  addInteractable(def) {
    const entry = {
      id: def.id ?? `int${this.interactables.length}`,
      object: def.object,
      npcId: def.npcId ?? null,
      anchorOffset: def.anchorOffset ?? 1.0,
      prompt: def.prompt ?? 'Use',
      key: def.key ?? 'E',
      visible: def.visible ?? null,
      onUse: def.onUse ?? (() => {}),
      range: def.range ?? INTERACT_RANGE,
      _p: new THREE.Vector3(),
    };
    this.interactables.push(entry);
    return entry;
  }

  removeInteractable(id) {
    const i = this.interactables.findIndex((e) => e.id === id);
    if (i >= 0) this.interactables.splice(i, 1);
  }

  _probe() {
    const cam = this.ctx.camera;
    cam.getWorldDirection(this._camDir);
    let best = null;
    let bestScore = INTERACT_CONE;

    for (const e of this.interactables) {
      if (!e.object) continue;
      if (e.visible && !e.visible()) continue;
      e.object.getWorldPosition(e._p);
      e._p.y += e.anchorOffset;
      this._toObj.copy(e._p).sub(cam.position);
      const dist = this._toObj.length();
      if (dist > e.range || dist < 0.01) continue;
      this._toObj.divideScalar(dist);
      const dot = this._toObj.dot(this._camDir);
      if (dot > bestScore) { bestScore = dot; best = e; }
    }

    if (best !== this._focus) {
      this._focus = best;
      if (best) {
        const text = typeof best.prompt === 'function' ? best.prompt() : best.prompt;
        // HUD listens to `ui:prompt`. Only draw our own when it isn't there,
        // otherwise the player gets told to press E twice.
        this.ui.setPrompt(this._hasHud() ? null : text, best.key);
        this.ctx.bus.emit('ui:prompt', { text, key: best.key });
        this._promptId = best.id;
      } else {
        this.ui.setPrompt(null);
        if (this._promptId) { this.ctx.bus.emit('ui:promptClear'); this._promptId = null; }
      }
    }
  }

  _hasHud() { return !!this.ctx.get('hud'); }

  // ═════════════════════════════════════════════════════════════════ frame

  update(ctx) {
    const raw = ctx.time.rawDt;

    this.ui.update(raw);
    this.terminal.update(raw);
    this.lockpick.update(raw);
    this.questEngine.update(raw);

    if (this.isOpen() || ctx.get('pipboy')?.isOpen?.()) {
      this.ui.setBark(null);
      return;
    }

    this.barks.update(raw);
    // HUD renders `ui:subtitle`; our own bark line is the standalone fallback.
    this.ui.setBark(this._hasHud() ? null : this.barks.current());

    this._probeAccum += raw;
    if (this._probeAccum > 0.06) { this._probeAccum = 0; this._probe(); }

    if (this._focus && ctx.input.pressed('use')) this._focus.onUse();
  }

  lateUpdate() {
    const raw = this.ctx.time.rawDt;
    // The speaker keeps tracking us for as long as the conversation is open —
    // ENTITIES runs the turn and the head IK, this only keeps the target live
    // in case the framing camera drifts.
    if (this._current) {
      const a = this.anchors.get(this._current);
      if (a && !a.bodiless) this.ctx.get('entities')?.faceNpc?.(a, ctxCamera(this.ctx).position);
    }
    this.camera.update(raw);
  }

  dispose() {
    this.camera?.dispose();
    this.ui?.dispose();
    this.terminal?.dispose();
    this.lockpick?.dispose();
    const entities = this.ctx.get('entities');
    for (const [, a] of this.anchors) {
      if (a && !a.bodiless && a.root) entities?.despawn?.(a);
    }
    this.anchors.clear();
    if (this.group) this.ctx.scene.remove(this.group);
    for (const d of this._disposables) d?.dispose?.();
    this._disposables.length = 0;
    delete window.__dialogueDebug__;
    delete window.__terminalDebug__;
    delete window.__lockDebug__;
    delete window.__questDebug__;
    delete window.__dialogueAudit__;
  }
}

function ctxCamera(ctx) { return ctx.camera; }

export { itemLabel };

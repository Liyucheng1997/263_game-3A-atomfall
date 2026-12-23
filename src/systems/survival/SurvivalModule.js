import * as THREE from 'three';
import { LOOT, WEAPON_DROPS, BOUNTIES, ITEM_NAMES } from './loot.js';

/**
 * SURVIVAL — the loop between fights.
 *
 * Fight, search the bodies, patch up, follow the marker, get paid, save. All of
 * the keys for this were bound from the start; none of them did anything.
 *
 *   Z  stimpak          F  flashlight        E  search a body
 *
 * Also owns the bounty board (clearing a camp pays out and stays cleared), the
 * objective the HUD points at, and the autosave.
 *
 * Service `survival`: { heal(), objective(), save(), clearSave(), hasSave() }
 */
const SAVE_KEY = 'atomfall.save.v1';
const BODY_RANGE = 2.6;

/** Quest objective id -> the thing in the world it is talking about. */
const TARGETS = {
  'mq_clean_draw:sample': 'prop:wellhead', 'mq_clean_draw:return': 'npc:voight',
  'mq_clean_draw:ashe': 'npc:ashe', 'mq_clean_draw:vent': 'terminal:kilo9_duty', 'mq_clean_draw:survey': 'terminal:pool_office',
  'mq_clean_draw:toll': 'npc:mullen', 'mq_clean_draw:barrels': 'npc:mullen',
  'mq_clean_draw:reach': 'prop:sublevel_marker', 'mq_clean_draw:breach': 'terminal:sublevel_gallery', 'mq_clean_draw:wheel': 'npc:pennywhistle', 'mq_clean_draw:ambrose': 'npc:ambrose',
  'mq_clean_draw:ledger': 'terminal:pumphouse_ledger', 'mq_clean_draw:decide': 'npc:kessick',
  'sq_eleven_doses:directions': 'npc:dray', 'sq_eleven_doses:cache': 'lock:lorry_doors', 'sq_eleven_doses:give': 'npc:voight',
};

export class SurvivalModule {
  constructor() {
    this.name = 'survival';
    this.label = 'PACKING PROVISIONS';
    this.order = 62;
    this._sinceHurt = 99;
    this._heal = 0;
    this._healCd = 0;
    this._saveT = 0;
    this._tick = 0;
    this._bodies = [];
    this._cleared = new Set();
    this._v = new THREE.Vector3();
    this._light = false;
  }

  init(ctx) {
    this.ctx = ctx;

    // Always in the scene at intensity 0; see EnvironmentStory on why a light
    // that appears later stalls the frame.
    this.torch = new THREE.SpotLight(0xfff0d2, 0, 46, 0.46, 0.55, 1.35);
    this.torch.name = 'survival:torch';
    ctx.scene.add(this.torch, this.torch.target);

    const on = (c, f) => ctx.bus.on(c, f);
    on('player:damaged', () => { this._sinceHurt = 0; });
    on('combat:kill', ({ entity }) => this._onKill(entity));
    on('quest:started', () => { this._tick = 0; });
    on('quest:objective', () => { this._tick = 0; });
    on('quest:stage', () => { this._tick = 0; this.save(); });
    on('player:levelUp', () => this.save());
    on('game:started', () => { this._running = true; if (this._restored) this._announceRestore(); else this._opening(); });
    on('game:reloaded', () => { this._sinceHurt = 99; this._heal = 0; });
    window.addEventListener('beforeunload', () => { if (this._running) this.save(); });

    ctx.provide('survival', {
      heal: () => this.useStimpak(),
      objective: () => this._objective,
      save: () => this.save(),
      hasSave: () => SurvivalModule.hasSave(),
      clearSave: () => { this._running = false; localStorage.removeItem(SAVE_KEY); },
      cleared: this._cleared,
    });
    this._restored = !ctx.freshStart && this._load();
  }

  // ------------------------------------------------------------- opening

  _opening() {
    const bus = this.ctx.bus, say = (t, text, kind = 'info') => setTimeout(() => bus.emit('ui:notify', { text, kind }), t);
    say(1800, 'KETTLE SPRING — ELEVEN PEOPLE ARE SICK', 'quest');
    say(3600, 'FOLLOW THE MARKER TO DOCTOR VOIGHT', 'objective');
    say(9000, 'SHIFT SPRINT · C CROUCH, OR SLIDE FROM A SPRINT');
    say(14000, 'JUMP AT A LEDGE TO CLIMB IT');
    say(20000, 'Z STIMPAK · F TORCH · Q V.A.T.S. · TAB ARMLINK');
  }
  _announceRestore() { setTimeout(() => this.ctx.bus.emit('ui:notify', { text: 'SAVE RESTORED', kind: 'info' }), 1200); }

  // -------------------------------------------------------------- frame

  update(ctx) {
    const dt = ctx.time.dt, p = ctx.state.player, input = ctx.input;
    if (dt <= 0) return;
    const busy = ctx.get('pipboy')?.isOpen?.() || ctx.get('dialogue')?.isOpen?.();

    if (!busy && input.pressed('quickHeal')) this.useStimpak();
    if (!busy && input.pressed('flashlight')) {
      this._light = !this._light;
      ctx.get('audio')?.play?.('ui.toggle', { volume: 0.6 });
    }

    // --- healing over time, and a slow second wind once you break contact
    this._healCd = Math.max(0, this._healCd - dt);
    this._sinceHurt += dt;
    if (p.hp > 0) {
      if (this._heal > 0) { const h = Math.min(this._heal, 34 * dt); this._heal -= h; p.hp = Math.min(p.maxHp, p.hp + h); }
      const floor = p.maxHp * 0.5;
      if (this._sinceHurt > 7 && p.hp < floor) p.hp = Math.min(floor, p.hp + 5.5 * dt);
      if (this._sinceHurt > 14) for (const k in p.limbs) if (p.limbs[k] < 0.5) p.limbs[k] = Math.min(0.5, p.limbs[k] + 0.02 * dt);
    }

    // --- torch, dragged a little behind the eye so it has weight
    const cam = ctx.camera;
    this.torch.intensity += ((this._light ? 95 : 0) - this.torch.intensity) * Math.min(1, dt * 18);
    if (this.torch.intensity > 0.05) {
      cam.getWorldDirection(this._v);
      this.torch.position.copy(cam.position).addScaledVector(this._v, 0.1); this.torch.position.y -= 0.16;
      this._aim ??= this._v.clone(); this._aim.lerp(this._v, Math.min(1, dt * 14)).normalize();
      this.torch.target.position.copy(this.torch.position).addScaledVector(this._aim, 10);
      this.torch.target.updateMatrixWorld();
    }

    this._tick -= dt;
    if (this._tick <= 0) { this._tick = 0.4; this._checkBounties(); this._pickObjective(); this._sweepBodies(); }
    if (this._running && (this._saveT += dt) > 30) { this._saveT = 0; this.save(); }
  }

  useStimpak() {
    const st = this.ctx.state, p = st.player, bus = this.ctx.bus;
    if (this._healCd > 0 || p.hp <= 0) return false;
    const hurtLimb = Object.entries(p.limbs).sort((a, b) => a[1] - b[1])[0];
    if (p.hp >= p.maxHp - 1 && hurtLimb[1] > 0.95) { bus.emit('ui:notify', { text: 'NOTHING TO TREAT', kind: 'info' }); return false; }
    if (st.countItem('stimpak') <= 0) { bus.emit('ui:notify', { text: 'NO STIMPAKS', kind: 'warning' }); this.ctx.get('audio')?.play?.('ui.error', { volume: 0.6 }); return false; }
    st.removeItem('stimpak', 1);
    this._heal += 42 + p.skills.medicine * 0.45;
    this._healCd = 0.9;
    p.limbs[hurtLimb[0]] = Math.min(1, hurtLimb[1] + 0.6);
    bus.emit('player:healed', { amount: this._heal, hp: p.hp });
    bus.emit('ui:notify', { text: `STIMPAK — ${st.countItem('stimpak')} LEFT`, kind: 'info' });
    this.ctx.get('audio')?.play?.('reload.shellInsert', { volume: 0.8 });
    this.ctx.get('audio')?.play?.('ui.select', { volume: 0.5 });
    return true;
  }

  // --------------------------------------------------------------- bodies

  _onKill(entity) {
    if (!entity?.def || this._bodies.some((b) => b.entity === entity)) return;
    const id = entity.defId, luck = this.ctx.state.player.special.luck;
    const items = [];
    for (const [item, chance, lo, hi] of LOOT[id] ?? []) if (Math.random() < Math.min(1, chance * (0.85 + luck * 0.03))) items.push([item, lo + ((Math.random() * (hi - lo + 1)) | 0)]);
    let weapon = null;
    const owned = new Set((this.ctx.get('combat')?.ownedWeapons?.() ?? []).map((w) => w.id));
    for (const [w, chance] of WEAPON_DROPS[id] ?? []) if (!owned.has(w) && Math.random() < chance) { weapon = w; break; }

    const anchor = new THREE.Object3D();
    this.ctx.scene.add(anchor);
    const name = entity.def.name ?? 'body', key = `body:${entity.id}`;
    const body = { entity, anchor, key, items, weapon, bone: entity.rig?.boneByName?.get('spine1') ?? entity.rig?.bones?.[0], age: 0 };
    this._bodies.push(body);
    this.ctx.get('dialogue')?.addInteractable?.({
      id: key, object: anchor, anchorOffset: 0.15, range: BODY_RANGE,
      prompt: () => (body.items.length || body.weapon ? `Search ${name}` : `${name} — empty`),
      visible: () => !body.done,
      onUse: () => this._take(body, name),
    });
  }

  _take(body) {
    const st = this.ctx.state, bus = this.ctx.bus;
    if (body.done) return;
    body.done = true;
    if (!body.items.length && !body.weapon) bus.emit('ui:notify', { text: 'NOTHING ON THEM', kind: 'info' });
    for (const [item, n] of body.items) this._give(item, n);
    if (body.weapon) this._giveWeapon(body.weapon);
    this.ctx.get('audio')?.play?.('world.lootOpen', {});
    st.stats.bodiesSearched = (st.stats.bodiesSearched ?? 0) + 1;
    this._drop(body);
  }

  _give(item, n) {
    const st = this.ctx.state;
    if (item === 'caps') { st.player.caps += n; this.ctx.bus.emit('inventory:changed', { defId: 'caps', count: n }); } else st.addItem(item, n);
    this.ctx.bus.emit('ui:notify', { text: `+${n} ${ITEM_NAMES[item] ?? item.replace(/_/g, ' ').toUpperCase()}`, kind: 'loot' });
  }

  _giveWeapon(id) {
    const combat = this.ctx.get('combat');
    if (!combat?.giveWeapon) return;
    combat.giveWeapon(id);
    const def = combat.weaponDefs[id], slot = combat.quickslots().indexOf(id) + 1;
    if (def?.ammoType) this._give(def.ammoType, Math.max(1, Math.round(def.magazine * 1.5)));
    this.ctx.bus.emit('ui:notify', { text: `ACQUIRED ${def.name.toUpperCase()}${slot ? ` — [${slot}]` : ''}`, kind: 'quest' });
  }

  _drop(body) {
    this.ctx.get('dialogue')?.removeInteractable?.(body.key);
    body.anchor.removeFromParent();
    this._bodies.splice(this._bodies.indexOf(body), 1);
  }

  _sweepBodies() {
    for (const b of [...this._bodies]) {
      b.age += 0.4;
      if (!b.entity.root?.parent || b.age > 240) { this._drop(b); continue; }
      if (b.bone) { b.bone.getWorldPosition(b.anchor.position); b.anchor.updateMatrixWorld(); }
    }
  }

  // -------------------------------------------------------------- bounties

  _groups() {
    const out = new Map();
    for (const r of this.ctx.get('entities')?.spawnRecords?.() ?? []) {
      if (!BOUNTIES[r.group]) continue;
      let g = out.get(r.group);
      if (!g) out.set(r.group, (g = { id: r.group, left: 0, total: 0, x: 0, z: 0, near: Infinity, pos: new THREE.Vector3() }));
      g.total++;
      if (r.dead) continue;
      const at = r.entity?.root?.position ?? r.pos;
      g.left++; g.x += at.x; g.z += at.z;
    }
    for (const g of out.values()) if (g.left) { const x = g.x / g.left, z = g.z / g.left; g.pos.set(x, this.ctx.collision.heightAt(x, z) + 1.4, z); }
    return out;
  }

  _checkBounties() {
    this._g = this._groups();
    for (const g of this._g.values()) {
      if (g.left || this._cleared.has(g.id)) continue;
      this._cleared.add(g.id);
      const b = BOUNTIES[g.id];
      this.ctx.bus.emit('ui:notify', { text: `CLEARED: ${b.name}`, kind: 'quest' });
      this.ctx.get('hud')?.showDiscovery?.(`${b.name} CLEARED`);
      this.ctx.get('audio')?.play?.('ui.quest', { volume: 0.9 });
      this.ctx.state.awardXp(b.xp, `cleared ${b.name.toLowerCase()}`);
      this._give('caps', b.caps);
      for (const [i, n] of b.items) this._give(i, n);
      const owned = (this.ctx.get('combat')?.ownedWeapons?.() ?? []).some((w) => w.id === b.weapon);
      if (b.weapon && !owned) this._giveWeapon(b.weapon);
      this.save();
    }
  }

  // ------------------------------------------------------------ objective

  _where(id) {
    if (!id) return null;
    const e = this.ctx.get('dialogue')?.interactable?.(id);
    if (!e?.object) return null;
    e.object.getWorldPosition(this._v);
    return this._v.clone().setY(this._v.y + (e.anchorOffset ?? 1));
  }

  /** One main thing to do, and the nearest camp worth clearing. */
  _pickObjective() {
    const q = this.ctx.get('dialogue')?.quests, eye = this.ctx.camera.position, lines = [];
    let target = null, title = '';
    const active = (q?.active?.() ?? []).sort((a, b) => (a.type === 'main' ? 0 : 1) - (b.type === 'main' ? 0 : 1))[0];
    if (active) {
      title = active.name;
      for (const o of active.objectives) {
        if (o.done) continue;
        const pos = this._where(TARGETS[`${active.id}:${o.id}`]);
        lines.push({ text: o.text, optional: !!o.optional });
        if (!target && !o.optional) target = pos;
        if (lines.length === 3) break;
      }
      if (!target) for (const o of active.objectives) if (!o.done && !target) target = this._where(TARGETS[`${active.id}:${o.id}`]);
    } else if (!this.ctx.state.quests.size) {
      title = 'KETTLE SPRING';
      lines.push({ text: 'Speak to Doctor Voight' });
      target = this._where('npc:voight');
    }
    let camp = null, best = Infinity;
    for (const g of this._g?.values() ?? []) { if (!g.left) continue; const d = g.pos.distanceTo(eye) * (g.id === 'crater' ? 2.2 : 1); if (d < best) { best = d; camp = g; } }
    this._objective = {
      title, lines, target,
      bounty: camp ? { name: BOUNTIES[camp.id].name, left: camp.left, total: camp.total, caps: BOUNTIES[camp.id].caps, position: camp.pos } : null,
    };
    this.ctx.bus.emit('objective:changed', this._objective);
  }

  // ---------------------------------------------------------------- saving

  static hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } }

  save() {
    const { state } = this.ctx, player = this.ctx.get('player'), combat = this.ctx.get('combat');
    if (!player || state.player.hp <= 0) return false;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({
        v: 1, at: Date.now(), state: state.serialize(),
        pos: player.position.toArray(), yaw: player.yaw,
        weapons: combat?.serialize?.(), cleared: [...this._cleared],
        dead: (this.ctx.get('entities')?.spawnRecords?.() ?? []).map((r) => (r.dead ? 1 : 0)).join(''),
      }));
      return true;
    } catch { return false; }        // private mode, quota: play on without saves
  }

  _load() {
    let d;
    try { d = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null'); } catch { return false; }
    if (d?.v !== 1) return false;
    try {
      this.ctx.state.deserialize(d.state);
      this.ctx.get('combat')?.restore?.(d.weapons);
      for (const c of d.cleared ?? []) this._cleared.add(c);
      (this.ctx.get('entities')?.spawnRecords?.() ?? []).forEach((r, i) => { if (d.dead?.[i] === '1') r.dead = true; });
      const c = this.ctx.get('player')?.__c;
      if (c && d.pos) { c.teleport(d.pos[0], d.pos[2], d.pos[1]); c.yaw = d.yaw ?? 0; }
      return true;
    } catch (err) { console.warn('[survival] save could not be restored', err); return false; }
  }
}

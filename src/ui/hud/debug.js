import * as THREE from 'three';

/**
 * `window.__hudDebug__` — every HUD state can be forced from the console or
 * from the screenshot harness, so a reviewer never has to actually get shot in
 * the leg to see what a crippled limb looks like.
 *
 * Everything here mutates game state or pushes through the public hud service;
 * nothing reaches into another module.
 */
export function installDebug(hud, ctx) {
  const state = ctx.state;
  const p = state.player;
  const _dir = new THREE.Vector3();

  const api = {
    /** Health as a 0..1 ratio. */
    health(ratio = 0.14) {
      p.hp = Math.max(1, Math.round(p.maxHp * ratio));
      ctx.bus.emit('player:damaged', { amount: 0, limb: 'torso', source: 'debug', hp: p.hp });
    },
    heal() { p.hp = p.maxHp; for (const k in p.limbs) p.limbs[k] = 1; },

    cripple(limb = 'leftLeg') {
      if (p.limbs[limb] === undefined) return;
      p.limbs[limb] = 0;
      ctx.bus.emit('player:limbCrippled', { limb });
    },

    rads(v = 420) { p.rads = v; ctx.bus.emit('player:rads', { rads: v, delta: 14 }); },
    ap(v = 0.15) { p.ap = p.maxAp * v; ctx.bus.emit('player:ap', { ap: p.ap }); },
    xp(v = 0.62) { p.xp = Math.round(p.xpToNext * v); },
    weight(v = 214) { p.carryWeight = v; },

    /** Mirrors `ai:stealthState { level, meter }` from ENTITIES. */
    stealth(level = 'danger', meter = 0.7) { hud.stealth.set(level, meter); },
    crosshair(s = 'default') { hud.crosshair.setState(s); },

    notify(text = 'GEIGER COUNTER SPIKING — SEEK SHELTER', kind = 'warning') {
      hud.notifications.notify(text, kind);
    },
    /** One toast of every kind, staggered, for a single review capture. */
    notifyAll() {
      const lines = [
        ['SECTOR SURVEY UPDATED', 'info'],
        ['+45 XP — RAIDER ELIMINATED', 'xp'],
        ['OBJECTIVE: REACH THE RELAY MAST', 'quest'],
        ['DISCOVERED: PROSPECT DINER', 'discovery'],
        ['10MM ROUNDS (24)', 'item'],
        ['WEAPON CONDITION CRITICAL', 'warning'],
        ['RADIATION LEVELS LETHAL', 'danger'],
      ];
      lines.forEach(([t, k], i) => setTimeout(() => hud.notifications.notify(t, k), i * 320));
    },
    questDone(text = 'OBJECTIVE: REACH THE RELAY MAST') {
      hud.notifications.notify(text, 'quest', { completed: true });
    },

    prompt(text = 'SEARCH FOOTLOCKER', key = 'E', icon = null) { hud.prompt.set(text, key, icon); },
    clearPrompt() { hud.prompt.clear(); },

    subtitle(text = 'You are listening to Wasteland Radio. Stay tuned, stay breathing.',
             speaker = 'DJ SILVERTONGUE', ms = 6000) {
      hud.notifications.showSubtitle(text, ms, speaker);
    },
    discover(label = 'PROSPECT DINER') { hud.notifications.showDiscovery(label); },

    hit(kind = 'crit') {
      ctx.bus.emit('combat:hit', { limb: kind === 'head' ? 'head' : 'torso', crit: kind === 'crit', damage: 34 });
    },
    kill() { ctx.bus.emit('combat:kill', { entity: { defId: 'raider' } }); },
    damage(deg = -120) { hud.feedback.showArc(deg); },

    levelUp() {
      ctx.bus.emit('player:levelUp', { level: p.level });
    },
    levelPanel() { hud.overlays.openLevelUp(); },
    closeLevelPanel() { hud.overlays.closeLevelUp(false); },

    death(source = 'RAIDER SCAVENGER') { hud.overlays.showDeath(source); },
    hideDeath() { hud.overlays.hideDeath(); },
    /** Exercises the full [R] handshake: game:reload -> core -> game:reloaded. */
    reload() { ctx.bus.emit('game:reload'); },
    reloadDemo(seconds = 2.4) {
      ctx.bus.emit('combat:reload', { phase: 'start', duration: seconds });
    },

    settings(v) { hud.overlays.toggleSettings(v); },
    perf(v = true) { hud.setPerf(v); },
    vats(v = true) { hud._setVats(v); },
    visible(v = true) { hud.setVisible(v); },
    scanlines(v = true) { hud.setScanlines(v); },

    /** Drop a ring of compass markers so the strip is populated for review. */
    markers() {
      const c = ctx.camera.position;
      const specs = [
        ['dbg:relay', 'RELAY MAST', 'landmark', 40, 120],
        ['dbg:diner', 'PROSPECT DINER', 'discovered', -65, 90],
        ['dbg:quest', 'RENDEZVOUS', 'quest', 12, 220],
        ['dbg:vault', 'VAULT 41', 'landmark', 155, 300],
        ['dbg:raider', '', 'enemy', -22, 26],
        ['dbg:raider2', '', 'enemy', 78, 42],
      ];
      ctx.camera.getWorldDirection(_dir);
      const yaw = Math.atan2(_dir.x, _dir.z);
      for (const [id, label, kind, off, dist] of specs) {
        const a = yaw + (off * Math.PI) / 180;
        hud.compass.addMarker({
          id, kind, label,
          position: new THREE.Vector3(c.x + Math.sin(a) * dist, c.y, c.z + Math.cos(a) * dist),
        });
      }
      hud.compass.markers.get('dbg:raider')?.node.classList.add('aware');
    },

    /** A single call that puts the HUD into its most information-dense state. */
    demo() {
      api.health(0.34);
      api.cripple('leftLeg');
      api.rads(430);
      api.weight(214);
      api.ap(0.42);
      api.xp(0.68);
      api.markers();
      api.stealth('danger');
      api.prompt('SEARCH FOOTLOCKER', 'E');
      api.subtitle();
      api.notifyAll();
      setTimeout(() => api.hit('crit'), 900);
    },
  };

  window.__hudDebug__ = api;
  return api;
}

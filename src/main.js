import { Engine } from './core/Engine.js';
import { PlayerController } from './player/PlayerController.js';
import { FallbackWorld } from './core/FallbackWorld.js';

/**
 * ATOMFALL entry point.
 *
 * Feature modules are loaded from a manifest rather than statically imported.
 * Each is owned by a different author and lands independently — a module that
 * is missing or throws during import degrades that one feature instead of
 * blanking the screen. The boot terminal reports exactly what came online.
 */

/** order: lower boots earlier. `provides` documents the service contract. */
const MODULE_MANIFEST = [
  { path: './art/ArtDirection.js',           export: 'ArtDirection',        order: 5,   label: 'LOADING PALETTE ROM',        provides: 'art' },
  { path: './render/RenderPipeline.js',      export: 'RenderPipeline',      order: 8,   label: 'SPINNING UP OPTICS',         provides: 'render' },
  { path: './world/WorldModule.js',          export: 'WorldModule',         order: 10,  label: 'SURVEYING WASTELAND',        provides: 'world' },
  { path: './world/EnvironmentStory.js',     export: 'EnvironmentStory',    order: 14,  label: 'RECONSTRUCTING LAST DAYS',   provides: 'story' },
  { path: './entities/EntityManager.js',     export: 'EntityManager',       order: 30,  label: 'THAWING INHABITANTS',        provides: 'entities' },
  { path: './systems/combat/CombatModule.js',export: 'CombatModule',        order: 34,  label: 'ARMING ORDNANCE',            provides: 'combat' },
  { path: './systems/vats/VatsModule.js',    export: 'VatsModule',          order: 38,  label: 'CALIBRATING V.A.T.S.',       provides: 'vats' },
  { path: './systems/dialogue/DialogueModule.js', export: 'DialogueModule', order: 42,  label: 'INDEXING CONVERSATIONS',     provides: 'dialogue' },
  { path: './audio/AudioModule.js',          export: 'AudioModule',         order: 46,  label: 'TUNING GALAXY NEWS RADIO',   provides: 'audio' },
  { path: './ui/Hud.js',                     export: 'Hud',                 order: 60,  label: 'PROJECTING HUD',             provides: 'hud' },
  { path: './systems/survival/SurvivalModule.js', export: 'SurvivalModule', order: 62, label: 'PACKING PROVISIONS',        provides: 'survival' },
  { path: './ui/pipboy/PipBoyModule.js',     export: 'PipBoyModule',        order: 64,  label: 'BOOTING ARMLINK 3000 MK IV', provides: 'pipboy' },
];

const bootEl = document.getElementById('boot');
const logEl = document.getElementById('boot-log');
const barEl = document.querySelector('#boot-bar > i');
const hintEl = document.getElementById('boot-hint');

// Invented in-world brand. CONTRACTS §5 forbids trademarked names, and that
// applies to core as much as to the feature modules.
const BOOT_PREAMBLE = [
  'VALCORP DYNAMICS (TM) TERMLINK PROTOCOL',
  'INITIALIZING WRIST-OS v7.1.0.8',
  'COPYRIGHT 2075-2077 VALCORP DYNAMICS',
  '-SERVER 1-',
  '',
];

let logLines = [...BOOT_PREAMBLE];
function log(line) {
  logLines.push(line);
  if (logLines.length > 26) logLines = logLines.slice(-26);
  logEl.textContent = logLines.join('\n');
}
function progress(p) {
  barEl.style.width = `${Math.round(p * 100)}%`;
}

logEl.textContent = logLines.join('\n');

/**
 * Resolved at build time by Vite, so production bundles the modules that exist
 * and silently omits the ones that don't. A plain dynamic `import(path)` would
 * work in dev and then ship a bundle with no feature modules in it at all.
 */
const MODULE_LOADERS = import.meta.glob([
  './art/ArtDirection.js',
  './render/RenderPipeline.js',
  './world/WorldModule.js',
  './world/EnvironmentStory.js',
  './entities/EntityManager.js',
  './systems/combat/CombatModule.js',
  './systems/vats/VatsModule.js',
  './systems/dialogue/DialogueModule.js',
  './audio/AudioModule.js',
  './ui/Hud.js',
  './ui/pipboy/PipBoyModule.js',
  './systems/survival/SurvivalModule.js',
]);

async function loadModules() {
  const loaded = [];
  const missing = [];

  await Promise.all(
    MODULE_MANIFEST.map(async (entry) => {
      try {
        const loader = MODULE_LOADERS[entry.path];
        if (!loader) throw new Error('not present in this build');
        const mod = await loader();
        const Ctor = mod[entry.export] ?? mod.default;
        if (typeof Ctor !== 'function') throw new Error(`no export "${entry.export}"`);
        const instance = new Ctor();
        instance.order = instance.order ?? entry.order;
        instance.label = instance.label ?? entry.label;
        instance.name = instance.name ?? entry.provides;
        entry.instance = instance;
        loaded.push(entry);
      } catch (err) {
        missing.push({ entry, err });
      }
    })
  );

  loaded.sort((a, b) => a.order - b.order);
  return { loaded, missing };
}

async function main() {
  const container = document.getElementById('app');
  const engine = new Engine(container);
  window.__ATOMFALL__ = engine; // review harness + console debugging hook
  // N on the boot screen discards the save; it has to be known before SURVIVAL
  // restores one, so it round-trips through the URL.
  engine.freshStart = new URLSearchParams(location.search).has('new');
  // One use only: a refresh later must continue the game, not wipe it again.
  if (engine.freshStart) history.replaceState(null, '', location.pathname + location.hash);

  log('SCANNING MODULE BUS...');
  const { loaded, missing } = await loadModules();

  // Structured, not just logged: the review harness filters expected boot noise
  // out of the console, which would otherwise hide a module failing to load.
  window.__ATOMFALL_MODULES__ = {
    loaded: loaded.map((e) => e.provides),
    missing: missing.map(({ entry, err }) => ({
      provides: entry.provides,
      path: entry.path,
      reason: String(err?.message ?? err ?? 'unknown'),
    })),
  };

  for (const { entry, err } of missing) {
    console.warn(`[boot] module unavailable: ${entry.path}`, err ?? '');
  }
  log(`${loaded.length}/${MODULE_MANIFEST.length} SUBSYSTEMS ONLINE`);
  if (missing.length) log(`${missing.length} SUBSYSTEM(S) OFFLINE — RUNNING DEGRADED`);
  log('');

  // Anything the world module would have provided, the fallback stands in for,
  // so the build is always launchable while features are still landing.
  const hasWorld = loaded.some((e) => e.provides === 'world');
  if (!hasWorld) engine.register(new FallbackWorld());

  for (const entry of loaded) engine.register(entry.instance);
  engine.register(new PlayerController());

  await engine.boot((p, label) => {
    progress(p * 0.97);
    if (label) log(`> ${label}`);
  });

  progress(1);
  log('');
  log('ALL SYSTEMS NOMINAL.');
  const saved = !engine.freshStart && engine.get('survival')?.hasSave();
  hintEl.innerHTML = saved
    ? 'CLICK TO CONTINUE &nbsp;·&nbsp; PRESS N FOR A NEW GAME <span class="blink">_</span>'
    : 'CLICK TO BEGIN &nbsp;·&nbsp; WASD MOVE &nbsp;·&nbsp; SHIFT SPRINT &nbsp;·&nbsp; MOUSE AIM AND FIRE <span class="blink">_</span>';

  // Compile everything the player is about to see while the boot screen is
  // still up. Otherwise the first look around is a slideshow.
  const tc = performance.now();
  await engine.warm();
  console.info(`[boot] shaders warmed in ${Math.round(performance.now() - tc)}ms`);

  engine.start();

  const dismiss = (e) => {
    if (saved && e?.code === 'KeyN') {
      engine.get('survival')?.clearSave();
      location.search = '?new';
      return;
    }
    bootEl.classList.add('hidden');
    // Remove it, don't just hide it. `#boot::after` is a full-viewport
    // multiply-blended scanline layer at z-index 9000; leaving the element in
    // the tree made it a standing suspect for veiling the whole game image,
    // and it has nothing left to do once the game is running.
    setTimeout(() => bootEl.remove(), 950);
    engine.input.requestLock();
    engine.bus.emit('game:started');
    window.removeEventListener('click', dismiss);
    window.removeEventListener('keydown', dismiss);
  };
  window.addEventListener('click', dismiss);
  window.addEventListener('keydown', dismiss);

  // Headless review harness: screenshots are taken without a human clicking.
  window.__ATOMFALL_READY__ = true;
  window.__atomfallDismissBoot__ = dismiss;
}

main().catch((err) => {
  console.error(err);
  log('');
  log(`!! FATAL: ${err.message}`);
});

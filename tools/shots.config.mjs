/**
 * The canonical shot list for visual review.
 *
 * Two hard-won rules are encoded here:
 *
 * 1. **A missing debug hook must fail loudly.** An earlier revision called
 *    `window.__renderDebug__?.setTimeOfDay?.(17.6)`. The render module actually
 *    publishes `timeOfDay(...)`, so the optional chain silently no-opped and
 *    three shots were captured as plain daylight while being reported as golden
 *    hour, rad storm and night. `call()` below throws instead, and the harness
 *    records the throw as a shot failure.
 *
 * 2. **State must be reset between shots.** Shots share one page. Without
 *    RESET, the Pip-Boy stayed open and V.A.T.S. stayed engaged for every shot
 *    after the ones that opened them.
 */

const wait = (ms) => `await new Promise(r => setTimeout(r, ${ms}));`;

/**
 * Invoke the first spelling that exists on a debug hook, or throw naming every
 * candidate tried and what the hook actually exposes.
 */
const HELPERS = `
  const call = (hookName, candidates, ...args) => {
    const hook = window[hookName];
    if (!hook) throw new Error(hookName + ' is not installed');
    for (const name of candidates) {
      const fn = typeof hook === 'function' && name === '' ? hook : hook[name];
      if (typeof fn === 'function') return fn.apply(hook, args);
    }
    const available = typeof hook === 'object'
      ? Object.keys(hook).join(', ')
      : typeof hook;
    throw new Error(
      hookName + ' has none of [' + candidates.join(', ') + ']; it exposes: ' + available
    );
  };
  const optional = (hookName, candidates, ...args) => {
    try { return call(hookName, candidates, ...args); } catch { return undefined; }
  };
  const setTime    = (h)    => call('__renderDebug__', ['setTimeOfDay', 'timeOfDay'], h);
  const setWeather = (w, i) => call('__renderDebug__', ['setWeather', 'weather'], w, i);
`;

/**
 * Return the world to a known state. Runs before every shot's own setup.
 * Everything here is best-effort — a module that isn't loaded must not abort
 * the shot — but the render calls above are strict.
 */
const RESET = `
  ${HELPERS}
  const engine = window.__ATOMFALL__;
  optional('__vatsDebug__', ['exit', 'cancel']);
  engine?.services.get('vats')?.exit?.();
  engine?.services.get('pipboy')?.close?.();
  engine?.services.get('dialogue')?.close?.();
  optional('__entityDebug__', ['killAll']);
  optional('__entityDebug__', ['clear']);
  engine?.services.get('player')?.setAiming?.(false);
  optional('__combatDebug__', ['ads', 'aim'], false);
  // The Pip-Boy debug hook hard-assigns raise=1 outside its spring, so calling
  // it leaves the device up. Close through the service and clear the hook state.
  optional('__pipboyDebug__', ['close']);
  engine?.bus.emit('player:freeze', { frozen: false });
  if (engine) engine.time.scale = 1;
  setWeather('clear', 1);
  setTime(10.5);
  ${wait(500)}
`;

export const SHOTS = [
  {
    id: '01-opening-vista',
    title: 'Opening vista — first frame the player sees',
    critique: 'Composition, landmark readability, aerial perspective, sun angle, terrain silhouette.',
    setup: `${RESET} ${wait(900)}`,
    settle: 1400,
  },
  {
    id: '02-golden-hour',
    title: 'Golden hour over the wasteland',
    critique: 'God rays, long shadows, sky gradient banding, colour grade, horizon haze.',
    setup: `${RESET} setTime(17.6); setWeather('clear', 1); ${wait(1200)}`,
    settle: 1400,
  },
  {
    id: '03-terrain-detail',
    title: 'Ground detail at eye level',
    critique: 'Texel density, tiling artefacts, splat blending, normal map response, roughness variation.',
    setup: `${RESET}
      const p = window.__ATOMFALL__?.services.get('player');
      if (p?.__c) p.__c.pitch = -0.85;
      ${wait(700)}`,
    settle: 900,
  },
  {
    id: '04-ruins',
    title: 'Ruined town structures',
    critique: 'Structural damage believability, material variety, interior readability, prop storytelling.',
    setup: `${RESET}
      optional('__worldDebug__', ['goto', 'teleport'], 'town');
      ${wait(1200)}`,
    settle: 1300,
  },
  {
    id: '05-weapon-viewmodel',
    title: 'Weapon viewmodel, hip fire',
    critique: 'Hands present, model fidelity at close range, material quality, silhouette, sway pose.',
    setup: `${RESET}
      optional('__combatDebug__', ['equip'], 'assaultRifle');
      ${wait(1000)}`,
    settle: 900,
  },
  {
    id: '06-weapon-ads',
    title: 'Aiming down sights',
    critique: 'Sight alignment, FOV transition, depth of field, reticle quality.',
    setup: `${RESET}
      optional('__combatDebug__', ['equip'], 'huntingRifle');
      ${wait(500)}
      optional('__combatDebug__', ['ads', 'aim'], true);
      window.__ATOMFALL__?.services.get('player')?.setAiming?.(true);
      ${wait(1000)}`,
    settle: 900,
  },
  {
    id: '07-pipboy',
    title: 'Pip-Boy raised, STAT tab',
    critique: 'Device physicality, CRT authenticity, glow spill onto arm, typography, layout fidelity.',
    setup: `${RESET}
      window.__ATOMFALL__?.services.get('pipboy')?.open?.('STAT');
      optional('__pipboyDebug__', ['setTab', 'tab'], 'STAT');
      ${wait(2800)}`,
    settle: 1400,
  },
  {
    id: '08-pipboy-map',
    title: 'Pip-Boy MAP tab',
    critique: 'Vector map legibility, landmark icons, phosphor persistence, screen curvature.',
    setup: `${RESET}
      window.__ATOMFALL__?.services.get('pipboy')?.open?.('MAP');
      optional('__pipboyDebug__', ['setTab', 'tab'], 'MAP');
      ${wait(2400)}`,
    settle: 1200,
  },
  {
    id: '09-enemy-encounter',
    title: 'Hostile at mid range',
    critique: 'Character silhouette, armour readability, animation pose, scale against environment.',
    setup: `${RESET}
      optional('__combatDebug__', ['equip'], 'assaultRifle');
      optional('__entityDebug__', ['spawn'], 'raider', 9);
      optional('__entityDebug__', ['spawn'], 'ghoul', 14);
      ${wait(1600)}`,
    settle: 1400,
  },
  {
    id: '10-vats',
    title: 'V.A.T.S. engaged',
    critique: 'Grade shift, limb targeting overlay, percentage readouts, time-dilation readability.',
    setup: `${RESET}
      optional('__combatDebug__', ['equip'], 'assaultRifle');
      optional('__entityDebug__', ['spawn'], 'raider', 11);
      ${wait(1100)}
      const ok = window.__ATOMFALL__?.services.get('vats')?.enter?.();
      if (ok === false) throw new Error('vats.enter() refused — no valid target in range');
      ${wait(1100)}`,
    settle: 1000,
  },
  {
    id: '11-radstorm',
    title: 'Radiation storm',
    critique: 'Sky colour, particulate density, lightning, grade, screen static, oppressiveness.',
    setup: `${RESET} setTime(14.0); setWeather('radstorm', 1); ${wait(2000)}`,
    settle: 1500,
  },
  {
    id: '12-night',
    title: 'Night, ruins under moonlight',
    critique: 'Black levels, moonlight colour, emissive sources, star field, silhouette legibility.',
    setup: `${RESET}
      optional('__worldDebug__', ['goto', 'teleport'], 'town');
      setWeather('clear', 1);
      setTime(23.2);
      ${wait(1800)}`,
    settle: 1500,
  },
];

export const SHOT_IDS = SHOTS.map((s) => s.id);

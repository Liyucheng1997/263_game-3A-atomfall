import { voight } from './npcs/voight.js';
import { mullen } from './npcs/mullen.js';
import { ashe } from './npcs/ashe.js';
import { dray } from './npcs/dray.js';
import { pennywhistle } from './npcs/pennywhistle.js';
import { lark } from './npcs/lark.js';
import { kessick } from './npcs/kessick.js';
import { ambrose } from './npcs/ambrose.js';
import { TERMINALS, HOLOTAPES, NOTES } from './terminals.js';
import { QUESTS } from '../quests/questData.js';

/**
 * The content manifest for the Brackwater Basin slice.
 *
 * `offset` is metres from the world spawn point; the module snaps everything to
 * the terrain height at runtime, so this stays readable as a map rather than a
 * list of magic Y coordinates.
 */

export const NPCS = [voight, kessick, dray, lark, mullen, ashe, pennywhistle, ambrose];

export { TERMINALS, HOLOTAPES, NOTES, QUESTS };

/** Lockpickable things. `onOpen` runs once, the first time the lock gives. */
export const LOCKS = [
  {
    id: 'lorry_doors',
    label: 'VAULT-COR Lorry, Rear Doors',
    difficulty: 'average',
    offset: [-14, 0, 34],
    prompt: 'Force the lorry doors',
    tint: 0x5d6142, roughness: 0.92, metalness: 0.26,
    onOpen: [
      { give: 'med_cache' },
      { flag: 'sq.doses.opened' },
      { notify: 'Twenty-two doses of Rad-Away. Four of Med-X. Sutures, still in the paper.' },
      { xp: 60, reason: 'opened the supply lorry' },
    ],
  },
  {
    id: 'porch_door',
    label: 'Ashcroft Residence, Porch Door',
    difficulty: 'easy',
    offset: [-29, 0, -33],
    prompt: 'Pick the porch door',
    tint: 0x7d9c96, roughness: 0.72, metalness: 0.18,
    onOpen: [
      { flag: 'sublevel.porch.open' },
      { give: 'vacuum_tube' },
      { notify: 'A console radio the size of a coffin, and a spare tube taped inside the back panel.' },
    ],
  },
  {
    id: 'header_cage',
    label: 'Pump House, Header Cage',
    difficulty: 'hard',
    offset: [4, 0, 20],
    prompt: 'Pick the header cage',
    tint: 0x7a6250, roughness: 0.80, metalness: 0.48,
    onOpen: [
      { flag: 'mq.header.open' },
      { notify: 'Three valves. One of them does not go to town.' },
      { xp: 50, reason: 'got into the header cage' },
    ],
  },
];

/** Non-lock, non-NPC things you can press E on. */
export const PROPS = [
  {
    id: 'wellhead',
    label: 'Wellhead Sample Cock',
    offset: [3, 0, 16],
    kind: 'sample',
    prompt: 'Draw a water sample',
    when: { notFlag: 'mq.sample.taken' },
    effects: [
      { flag: 'mq.sample.taken' },
      { give: 'well_sample' },
      { notify: 'Sample drawn from the riser. It is warmer than it should be.' },
      { xp: 25, reason: 'sampled the wellhead' },
    ],
    spent: 'The brass cock is dry. You have what you came for.',
  },
  {
    id: 'sublevel_marker',
    label: 'Quarry Stair Head',
    offset: [-24, 0, -26],
    kind: 'discover',
    prompt: 'Descend the quarry stair',
    effects: [
      { discover: { id: 'sublevel_four', label: 'VAULT-COR Sublevel Four' } },
      { flag: 'reached.sublevel_four' },
      { notify: 'Four hundred and twelve risers. The third landing is not a landing.' },
    ],
  },
];

/** Which terminal prop stands where. */
export const TERMINAL_PROPS = [
  { id: 'kilo9_duty', offset: [22, 0, -24], label: 'Kilo-9 Duty Terminal' },
  { id: 'pool_office', offset: [8, 0, -8], label: 'Parks & Recreation Terminal' },
  { id: 'pumphouse_ledger', offset: [0, 0, 21], label: 'Township Terminal' },
  { id: 'sublevel_gallery', offset: [-28, 0, -34], label: 'Sublevel Four Maintenance' },
];

/**
 * Skills the slice is written against.
 *
 * DIALOGUE does not own character creation and will not fight a module that
 * does: this is applied once, at boot, ONLY if every skill is still sitting on
 * `GameState`'s untouched default. The moment anything else allocates skill
 * points this becomes a no-op. See README, "What I need from core".
 */
export const BASELINE_SKILLS = {
  speech: 42, barter: 38, science: 45, repair: 36, medicine: 30,
  lockpick: 40, survival: 35, sneak: 28, smallGuns: 35, melee: 25,
  unarmed: 20, energyWeapons: 22, explosives: 30,
};

export const STARTING_ITEMS = [
  { id: 'bobbypin', count: 6 },
  { id: 'stimpak', count: 2 },
];

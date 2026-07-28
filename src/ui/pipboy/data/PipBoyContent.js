/**
 * Seed content for DATA.
 *
 * STORY and DIALOGUE own the real writing; these exist so the tab is never an
 * empty rectangle in a screenshot, and so `addNote` / `addHolotape` have a
 * shape to be measured against. Everything here is displaced by real content
 * the moment another module pushes it in — quests defer entirely to
 * `state.quests` as soon as that Map has anything in it.
 */

export const DEFAULT_NOTES = [
  {
    title: 'SHELTER 42 — EXIT AUTHORISATION',
    source: 'PRINTED SLIP, WATER-STAINED',
    body: `OVERSEER'S OFFICE — FORM 11-C

Bearer is authorised to open the outer door and proceed to the surface for the purpose of locating and repairing the primary water reclamation intake.

Bearer is reminded that surface conditions have not been surveyed since Year 4 and that all previous survey parties are classified MISSING, NOT DECEASED.

Bearer is issued: one Armlink 3000 Mk IV, one sidearm, one week of rations.

Return by day fourteen. If you do not return by day fourteen the door will not open again. This is not a punishment. It is arithmetic.

Signed, OVERSEER M. HALLORAN`,
  },
  {
    title: 'HANDWRITTEN — "DON\'T DRINK THE NORTH WELL"',
    source: 'SCRAP OF LEDGER PAPER',
    body: `Don't drink the north well. I know it looks clear. I know the geiger goes quiet on it. It goes quiet because the counter is broken and Wallace knew it was broken and told nobody because he wanted the trade.

Boil from the south cistern. Twice. Yes it tastes like the drum. Taste is not the thing that kills you out here.

If you find this and Wallace is still standing at the pump smiling at you: he is not well. He has not been well since spring. Be kind about it. Be quick about it.`,
  },
  {
    title: 'MAINTENANCE ROTA — SUB-LEVEL 2',
    source: 'CLIPBOARD, RUSTED CLIP',
    body: `WEEK 31

MON  Filter change, both banks .............. HOLM
TUE  Purge line 4, check for the noise ...... HOLM
WED  Purge line 4 AGAIN, it is still there .. HOLM
THU  ---
FRI  ---
SAT  ---
SUN  ---

Note appended in different hand:
Holm did not come up on Thursday. We have sealed sub-level 2. Nobody is to open it, not for the filters, not for Holm. The noise is louder now.`,
  },
];

export const DEFAULT_HOLOTAPES = [
  {
    title: 'SURVEY LOG 1 — J. ABERNATHY',
    source: 'RECOVERED FROM A CRACKED CASE',
    lines: [
      'Survey log, day one. Recording because the Overseer asked for a record.',
      'The door opened. That is the first sentence I did not expect to write.',
      'Sky is the colour of a dirty nickel. Air tastes of iron filings and burnt sugar.',
      'Counter reads two hundred and climbing as I walk east. Turning north instead.',
      'There is a water tower on the ridge with a face painted on it. Somebody kept it painted.',
      'That means somebody is alive out here. End log.',
    ],
  },
  {
    title: 'EMERGENCY BROADCAST — LOOP 7',
    source: 'FEDERAL EMERGENCY NET',
    lines: [
      'This is a recorded message. Do not adjust your receiver.',
      'Relocation centres remain operational at designated municipal sites.',
      'Bring identification. Bring nothing else.',
      'Radiation levels in your area are within acceptable tolerances.',
      'Repeat: within acceptable tolerances.',
      'This message will repeat in fourteen minutes.',
    ],
  },
  {
    title: 'PERSONAL — "FOR WHOEVER FINDS THIS"',
    source: 'TAPE LABELLED IN GREASE PENCIL',
    lines: [
      'If you are hearing this then you got into the shop and I did not get back to it.',
      'The rifle under the bench is sighted for a hundred yards and it pulls left.',
      'The caps in the coffee tin are yours. I have no further use for coffee or caps.',
      'Do not go down the service road after dark. I am not going to explain why.',
      'Tell Marguerite I fixed the pump. It was the impeller. It was always the impeller.',
    ],
  },
];

export const FALLBACK_QUESTS = [
  {
    title: 'THE INTAKE',
    desc: 'The shelter\'s water reclamation intake failed nine days ago. Reserves hold for another three weeks, and then arithmetic takes over. Find the intake, find the fault, and get back before the door stops opening.',
    location: 'surface — north ridge',
    completed: false,
    objectives: [
      { text: 'Leave Shelter 42', done: true },
      { text: 'Reach the surface intake structure', done: false },
      { text: 'Determine the cause of the failure', done: false },
      { text: 'Return to Overseer Halloran', done: false },
    ],
  },
  {
    title: 'SOMEBODY KEEPS IT PAINTED',
    desc: 'A water tower on the eastern ridge carries a hand-painted face, maintained recently and well. Somebody is alive out there and taking the trouble to be cheerful about it.',
    location: 'eastern ridge',
    completed: false,
    objectives: [
      { text: 'Investigate the painted water tower', done: false },
      { text: 'Find who maintains it', done: false },
    ],
  },
  {
    title: 'CALIBRATE THE ARMLINK',
    desc: 'Standard post-issue checkout of the Armlink 3000 Mk IV. Every subsystem should be exercised at least once before you rely on it somewhere it matters.',
    location: '—',
    completed: true,
    objectives: [
      { text: 'Power on the unit', done: true },
      { text: 'Verify limb sensor array', done: true },
      { text: 'Verify cartography module', done: true },
    ],
  },
];

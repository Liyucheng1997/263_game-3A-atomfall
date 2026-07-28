/**
 * Terminal entries, holotapes and loose paper.
 *
 * The rule for all of it: never state the tragedy, state the paperwork around
 * it. A requisition for four hundred interment liners filed under POOL CLOSURE
 * does more work than a paragraph about the day, and it does it without ever
 * raising its voice.
 *
 * Reading these is not decoration. Entries set flags, hand over items, unlock
 * doors, kill turrets and reveal map markers — the world moves when you read.
 */

// ---------------------------------------------------------------- TERMINALS

export const TERMINALS = [
  {
    id: 'kilo9_duty',
    title: 'RELAY STATION KILO-9 — DUTY TERMINAL',
    subtitle: 'VAULT-COR TELEMETRY CONTRACT 41-889',
    lock: 'advanced',
    banner: 'OPERATOR: ASHE, C.   SHIFT: CONTINUOUS',
    entries: [
      {
        id: 'mast_log',
        title: 'MAST MAINTENANCE LOG — 2077',
        note: 'kilo9_maintenance_log',
        xp: 25,
        body: `KILO-9 MAST MAINTENANCE  ·  OPR C. ASHE

03 SEP 77   Guy tension NE leg 2, within spec. Repainted the numbers on
            the base plate, the old ones had gone to nothing. Regional
            want the cards by the 10th. Rain all week. Nothing bad.

17 SEP 77   Rectifier V3 running warm, 41 deg over ambient. Ordered
            spare through Stores. Bench cleared. Mrs Ashcroft brought
            cake up on the Sunday. Did not say anything about the cake.

01 OCT 77   V3 spare not arrived. Chased Stores twice. Card count 412.

14 OCT 77   Vent authorisation logged 14:11. Filed under quarry works.
            Card count 418.

21 OCT 77   V3 failed. Running on three tubes. Reduced power.

24 OCT 77   Card count 0.

26 OCT 77   Nothing on the dial.

29 OCT 77   Swept.

09 NOV 77   Swept.

02 JAN 78   Swept.`,
      },
      {
        id: 'vent_form',
        title: 'FORM 1140-C — COOLANT LOOP DISPOSITION',
        xp: 60,
        effects: [{ flag: 'mq.vent.known' }, { flag: 'mq.form.read' }, { note: 'vent_authorisation' }],
        body: `VAULT-COR INDUSTRIAL  ·  SITE 84 QUARRY WORKS
COOLANT LOOP DISPOSITION AUTHORISATION  (FORM 1140-C)

  LOOP ................ PRIMARY, SERIES FOUR
  VOLUME .............. 41,200 GAL
  RECEIVING STRATUM ... LIMESTONE, BASIN AQUIFER (UNCONFINED)
  METHOD .............. DILUTION BY VOLUME, PER APPENDIX F

  RATIONALE:  ROAD TRANSFER REQUIRES MANIFEST. MANIFEST REQUIRES
              CLASSIFICATION OF LOOP AS PRIMARY. SEE MEMO 77-1102.

  RESIDENT POPULATION WITHIN 5 MI ........ 0   (SEE NOTE)

  NOTE: KETTLE SPRING TOWNSHIP IS RECORDED AS A SEASONAL RECREATION
  FACILITY AND IS NOT SCORED AS RESIDENT.

  AUTHORISED .......... R.M.T. / H.C.B. / O.V.K.
  TIMESTAMP ........... 14 OCT 2077  14:11
  RELAY ............... KILO-9  (OPR C. ASHE)

>> APPENDIX F IS NOT HELD AT THIS STATION.`,
      },
      {
        id: 'survey',
        title: 'QUARRY WORKS — SHAFT SURVEY & GRID',
        xp: 40,
        effects: [
          { flag: 'mq.survey' },
          { discover: { id: 'sublevel_four', label: 'VAULT-COR Sublevel Four' } },
          { notify: 'Map marker added: Sublevel Four' },
        ],
        body: `SITE 84 — VERTICAL SURVEY (ABRIDGED)

  SHAFT A   HEADFRAME, PERSONNEL      0 to -410 ft   CAGE INOP
  SHAFT B   STAIR, 412 RISERS         0 to -412 ft   SOUND TO L4
  SHAFT C   VENTILATION, INTAKE       -60 to -400 ft
  SHAFT D   COOLANT STANDPIPE         -180 to -406 ft

  SUBLEVEL 4 comprises PUMP GALLERY (west), REACTOR ANNEXE (sealed
  1977), and STAFF ACCOMMODATION (east, 3 units + 1 detached).

  NOTE APPENDED BY HAND:
  Stair is fine. It's the third landing that isn't a landing, it's a
  hole with a handrail round it. Tell people. Nobody tells people.
                                                       — C.A.`,
      },
      {
        id: 'call_cards',
        title: 'SIGNAL CARDS — 23 OCT 2077',
        xp: 30,
        note: 'kilo9_call_cards',
        body: `INCOMING TRAFFIC, MANUAL LOG. OPR ASHE.

  0812  SITE 84 PUMP GALLERY ..... routine, pressures nominal
  0840  FERROUS BEND SUBSTATION .. requests load figures
  0902  SITE 84 PUMP GALLERY ..... routine
  1114  REGIONAL, GRAND ISLAND ... test count, 5x5
  1210  SITE 84 STAFF, PRIVATE ... connect to surface, no answer
  1213  SITE 84 STAFF, PRIVATE ... connect to surface, no answer
  1217  SITE 84 STAFF, PRIVATE ... connect to surface, no answer
  1349  KETTLE SPRING PARKS DEPT . asks if we have heard anything
  1402  FERROUS BEND SUBSTATION .. off air mid-sentence
  1402  REGIONAL, GRAND ISLAND ... carrier only
  1447  SITE 84 STAFF, PRIVATE ... connect to surface

  OPR NOTE: eleven. Cards filed. Nothing further to report on this
  shift.`,
      },
      {
        id: 'tape_signoff',
        title: 'HOLOTAPE — STATION SIGN-OFF, 1977',
        holotape: 'kilo9_signoff',
        xp: 20,
        body: `>> HOLOTAPE COPIED TO PIP-BOY.
>> KILO-9 / SIGN-OFF / 26 OCT 2077 / C. ASHE

Playback available from the DATA tab.`,
      },
    ],
  },

  // -------------------------------------------------------------------------
  {
    id: 'pool_office',
    title: 'KETTLE SPRING COMMUNITY POOL & BATHS',
    subtitle: 'MUNICIPAL PARKS & RECREATION — OFFICE TERMINAL',
    lock: 'novice',
    banner: 'GOOD MORNING, MR HALLORAN',
    entries: [
      {
        id: 'closure',
        title: 'NOTICE OF FACILITY CLOSURE',
        xp: 15,
        body: `TO ALL SEASON TICKET HOLDERS

The Community Pool & Baths will be CLOSED to the public from
Monday 25 October 2077 until further notice, on the instruction of
the County Emergency Committee.

Season tickets will be honoured in full on reopening. No refunds
are available at this office.

The Learn-To-Swim programme is SUSPENDED. Certificates already
earned remain valid.

The diving board will remain in place.

                              D. HALLORAN, FACILITY SUPERVISOR`,
      },
      {
        id: 'req22b',
        title: 'REQUISITION 22-B (UNAPPROVED)',
        xp: 35,
        note: 'req_22b',
        effects: [{ flag: 'pool.req22b' }],
        body: `MUNICIPAL PARKS & RECREATION — REQUISITION FORM 22-B

  FACILITY ......... KETTLE SPRING COMMUNITY POOL & BATHS
  DATE ............. 26 OCT 2077
  ITEM ............. INTERMENT LINERS, ADULT, HEAVY GAUGE
  QUANTITY ......... 400
  UNIT ............. EACH

  JUSTIFICATION:  POOL CLOSURE. STORAGE AVAILABLE IN MAIN BASIN
                  FOLLOWING DRAINDOWN. BASIN CAPACITY IS ADEQUATE.

  REQUESTED BY ..... D. HALLORAN, FACILITY SUPERVISOR
  APPROVED BY ...... ______________________

  SUPPLEMENTARY: Please advise on smaller sizes. We have asked
  twice. Two of the county forms do not have a box for it.`,
      },
      {
        id: 'chlorine',
        title: 'PLANT LOG — CHLORINE HEADER',
        xp: 15,
        effects: [{ flag: 'pool.header' }],
        body: `PLANT LOG — DOSING HEADER, THREE-VALVE

  V1  MAINS IN        (capped 2071, county supply discontinued)
  V2  RESERVE IN      (fissure draw, see survey — NOT POTABLE
                       UNTIL TESTED, TEST NEVER RETURNED)
  V3  DISTRIBUTION OUT

Header was installed for chlorine dosing and has not been used for
that purpose since 2071. Do not blend V1/V2 without a reading.

HAND ANNOTATION, RECENT INK:
V2 is potable. Tested it myself eleven times. Forty gallons a day
and not a drop more, and I have stopped writing down what I do
with it.`,
      },
    ],
  },

  // -------------------------------------------------------------------------
  {
    id: 'pumphouse_ledger',
    title: 'KETTLE SPRING PUMP HOUSE — TOWNSHIP TERMINAL',
    subtitle: 'OFFICE OF THE MAYOR',
    lock: 'advanced',
    banner: 'WELCOME, MAYOR',
    entries: [
      {
        id: 'draw_ledger',
        title: 'DRAW LEDGER — PRIVATE',
        xp: 80,
        effects: [
          { flag: 'mq.cistern.known' },
          { give: 'ledger_page' },
          { quest: { advance: 'mq_clean_draw', stage: 'reckoning' } },
          { notify: "Taken: Kessick's Draw Ledger" },
        ],
        body: `DRAW LEDGER  ·  O. KESSICK  ·  NOT FOR THE COMMITTEE

  DATE     TANK    CISTERN   BLEND    COUNT (EST)
  ------------------------------------------------
  03 MAR   1180      40      1:29     over
  10 MAR   1210      40      1:30     over
  17 MAR   1060      40      1:26     at limit
  24 MAR    980      40      1:24     under
  31 MAR    940      40      1:23     under
  07 APR    900      40      1:22     under
  14 APR    880      40      1:22     under

  Ilsa's kit reads to 0.4 rem. Anything under that is a clean
  reading and a clean reading is what she writes down.

  I am aware of what that sentence is.

  WEST ROW ALLOCATION — 9 NAMES. UNCHANGED SINCE 79. I do not edit
  this list. The night I edit it is the night it becomes the thing
  everyone already thinks it is.

  The form from the quarry has three sets of initials on it. The
  third is O.V.K. That was my grandfather. He was a clerk at
  Regional and he signed what he was given.

  I have never told anyone that and I am not going to.`,
      },
      {
        id: 'minutes',
        title: 'COMMITTEE MINUTES — 4 APRIL',
        xp: 20,
        body: `KETTLE SPRING TOWNSHIP COMMITTEE — MINUTES

PRESENT: Kessick (chair), Voight, Halloran, Petrossian (apologies),
Bream, Okonkwo.

1. WATER. Chair reported the draw is holding. Dr Voight reported
   eleven cases and asked that "holding" be defined. Chair
   undertook to circulate a definition. No definition has been
   circulated.

2. RIDGE ROAD. Bream proposed a survey party. Not seconded.

3. DIVING BOARD. Okonkwo moved removal on safety grounds.
   Motion lost, 4-1.

4. ANY OTHER BUSINESS. Dr Voight asked whether the committee
   wished to discuss the possibility that the cause was not
   natural. Chair ruled the item out of order as speculative and
   undertook to bring it back with evidence.

   Dr Voight asked to have her question minuted. It is minuted.

MEETING CLOSED 20:40.`,
      },
      {
        id: 'gate',
        title: 'PLANT ACCESS — YARD GATE CONTROL',
        xp: 25,
        effects: [
          { flag: 'lock.pumphouse_yard.opened' },
          { emit: { channel: 'world:interact', payload: { target: 'pumphouse_yard', state: 'unlocked' } } },
          { notify: 'Pump house yard gate: UNLOCKED' },
        ],
        body: `PLANT ACCESS CONTROL

  YARD GATE ............ [ UNLOCKED ]
  HEADER CAGE .......... LOCAL KEY ONLY
  TANK LADDER .......... LOCAL KEY ONLY

Gate solenoid released. It will stay released until somebody with
a key thinks about it, which historically is nobody.`,
      },
    ],
  },

  // -------------------------------------------------------------------------
  {
    id: 'sublevel_gallery',
    title: 'SITE 84 — SUBLEVEL FOUR MAINTENANCE',
    subtitle: 'PUMP GALLERY / STAFF ACCOMMODATION',
    lock: 'novice',
    banner: 'PUMP GALLERY — LOCAL CONTROL',
    entries: [
      {
        id: 'turrets',
        title: 'GALLERY DEFENCE — MK IV TURRET RING',
        xp: 45,
        effects: [
          { flag: 'sublevel.turrets.off' },
          { emit: { channel: 'world:interact', payload: { target: 'gallery_turrets', state: 'disabled' } } },
          { notify: 'Gallery turret ring: SAFED' },
        ],
        body: `TURRET RING — SUBLEVEL FOUR

  UNIT 1  WEST APPROACH ......... [ SAFED ]
  UNIT 2  GALLERY FLOOR ......... [ SAFED ]
  UNIT 3  STANDPIPE PLATFORM .... [ SAFED ]

Ring is safed and will remain safed. There is no reset at this
console; the reset is on the surface and the surface is a joke.

MAINTENANCE NOTE, 12 FEB:
Unit 3 has engaged four times since the winter. Four. There is
nothing down here to engage. I have logged it four times and
nobody has come, because there is no longer a nobody to come.`,
      },
      {
        id: 'breach',
        title: 'STANDPIPE D — INTEGRITY',
        xp: 60,
        effects: [
          { flag: 'mq.breach.found' },
          { quest: { advance: 'mq_clean_draw', stage: 'reckoning' } },
        ],
        body: `SHAFT D — COOLANT STANDPIPE, INTEGRITY REPORT

  SECTION -180 to -300 .... SOUND
  SECTION -300 to -388 .... SOUND
  SECTION -388 to -406 .... BREACHED (OPEN TO STRATUM)

  BREACH IS BY DESIGN. SEE FORM 1140-C.

  A THROTTLE WHEEL WAS REMOVED FROM THE STANDPIPE STAND ON
  14 OCT 2077 AND LODGED WITH SITE MANAGEMENT PER PROCEDURE, SO
  THAT THE DISPOSITION COULD NOT BE REVERSED BY A SINGLE HAND.

  THE WHEEL HAS NOT BEEN RETURNED TO THE STAND.

  ENGINEERING NOTE: closing the standpipe will seal the stratum
  and will also collapse the artesian head across the basin. The
  head and the breach are the same pressure. There is no version
  of this where the water is clean and the water is there.`,
      },
      {
        id: 'household',
        title: 'HOUSEHOLD REQUISITIONS — ASHCROFT',
        xp: 20,
        note: 'ashcroft_requisitions',
        body: `SITE 84 STAFF ACCOMMODATION — HOUSEHOLD ORDERS
UNIT 4 (DETACHED) — ASHCROFT

  05 OCT 77   Flour 10lb, tinned peaches x12, lamp oil, one tin
              white paint (PORCH RAIL — SECOND COAT)
  12 OCT 77   Flour 10lb, tinned peaches x12, boy's shoes size 7
  19 OCT 77   Flour 10lb, tinned peaches x12
  26 OCT 77   Tinned peaches x12
  02 NOV 77   Tinned peaches x12
  09 NOV 77   Tinned peaches x12
  16 NOV 77   Tinned peaches x12

  [ORDER REPEATS WEEKLY, UNCHANGED, TO CURRENT DATE]
  [LAST FULFILLED 26 OCT 2077]
  [OUTSTANDING: 1,014 ORDERS]

  REQUESTING PARTY: DOMESTIC UNIT GA-7 "PENNYWHISTLE"`,
      },
      {
        id: 'tape_ambrose',
        title: 'HOLOTAPE — FOUND ON THE GALLERY FLOOR',
        holotape: 'ambrose_last',
        xp: 35,
        effects: [{ flag: 'sq.ambrose.tape' }],
        body: `>> HOLOTAPE COPIED TO PIP-BOY.
>> UNLABELLED / RECORDER SERIAL 4471-B / 18 FEB

Playback available from the DATA tab.`,
      },
    ],
  },
];

// ---------------------------------------------------------------- HOLOTAPES

export const HOLOTAPES = [
  {
    id: 'kilo9_signoff',
    title: 'KILO-9 STATION SIGN-OFF',
    speaker: 'Corwin Ashe',
    date: '26 OCT 2077',
    transcript: `[carrier hum, forty seconds]

This is Kilo-9, operator Ashe, closing the log for the day shift.

Card count is zero. That's the third day. I'm going to keep
saying it because it's the measurement and the measurement is
the job.

Ferrous Bend went off mid-sentence on Sunday. Regional is
carrier only. I've swept from five hundred to the top of the
dial twice this morning and there's nothing on it.

I'm going to leave the receiver up. Not for a reason. I just
don't want to be the one who switches it off.

Kilo-9 out.

[carrier hum continues to end of tape]`,
  },
  {
    id: 'ashcroft_porch',
    title: 'UNLABELLED — DOMESTIC RECORDER',
    speaker: 'Hollis Ashcroft',
    date: '~1976',
    transcript: `— no, leave it running, she'll want to hear it.

Ros. Rosalind. Come and say something for your grandmother.

[child, off mic] I'm doing my homework.

Say something for your grandmother and then do your homework.

[child] Hello grandmother. We have a porch now.

[woman, laughing] Is that all you've got?

[child] It's the main thing.

[man] It is the main thing. Eleven months of memoranda and
the phrase "without function", and I want that on a tape.
Without function. I sat out here last night for an hour and
looked at a wall four hundred feet under Nebraska and it was
the best hour I've had since we came down.

[woman] He's going to play this at dinner.

[man] I'm going to play this at dinner.

[recording ends]`,
  },
  {
    id: 'ambrose_last',
    title: 'UNLABELLED — 18 FEB',
    speaker: 'Ambrose Mullen',
    date: '18 FEB',
    transcript: `[breathing, close]

Right. If Chart gets this — I'm fine. I want that at the front
because you'll play it in the wrong order.

The stair's fine, the third landing isn't a landing. Got past
that. I'm on Four. There's a house down here. An actual house,
with a porch, and there's a robot on the porch and it asked me
if I'd be dining and I said yes because I didn't know what else
to say.

The water thing — you were right. It's not the sky. There's a
pipe down here the size of a road and it's open at the bottom
end and it's supposed to be. There's a form.

I'm going to get the form.

[pause]

Chart, the thing on the standpipe platform isn't a turret. I
thought it was a turret. Don't come down here to tell me I'm
stupid, I already know, I'm saying it on the tape so you can't
have it.

I'll be up Thursday. Put the kettle —

[recording ends]`,
  },
];

// -------------------------------------------------------------------- NOTES

export const NOTES = [
  {
    id: 'rosalind_homework',
    title: "MY FAMILY'S PART IN THE NATIONAL EFFORT",
    author: 'Rosalind Ashcroft, Grade 4',
    body: `Correspondence Section 11-B

My father is the site manager at the quarry. That means he is in
charge of the pumps. The pumps move water. Water is important to
the national effort because you cannot make anything at all
without it, not even a bomb.

We live four hundred feet under the ground. My mother says that
this is a privilege and that I am to write it down, so I have
written it down.

We have a porch. My father argued for the porch for eleven months
and he won. Nobody else on Sublevel Four has a porch. When I asked
my mother what a porch is for she said it is for sitting on and
looking out at nothing, which she says is what a porch has always
been for.

My brother Peter says the porch is stupid. Peter is fourteen.

When I am grown up I would like to be in charge of something that
moves, because things that move can be checked.

MARKS: 18/20. Very well expressed, Rosalind. Careful with
'privilege' — two i's. Please ask your mother to sign.`,
  },
  {
    id: 'req_22b',
    title: 'REQUISITION FORM 22-B',
    author: 'Municipal Parks & Recreation',
    body: `FACILITY: KETTLE SPRING COMMUNITY POOL & BATHS
DATE: 26 OCT 2077
ITEM: INTERMENT LINERS, ADULT, HEAVY GAUGE
QUANTITY: 400
JUSTIFICATION: POOL CLOSURE. STORAGE AVAILABLE IN MAIN BASIN
FOLLOWING DRAINDOWN.
APPROVED BY: ______________________

Please advise on smaller sizes. We have asked twice. Two of the
county forms do not have a box for it.`,
  },
  {
    id: 'vent_authorisation',
    title: 'FORM 1140-C (COPY)',
    author: 'VAULT-COR Industrial, Site 84',
    body: `41,200 gallons of primary coolant, dispositioned into the basin
aquifer by dilution, 14 October 2077, 14:11.

Resident population within five miles: 0.

Note: Kettle Spring Township is recorded as a seasonal recreation
facility and is not scored as resident.

Authorised: R.M.T. / H.C.B. / O.V.K.`,
  },
  {
    id: 'kilo9_maintenance_log',
    title: 'KILO-9 MAST MAINTENANCE LOG',
    author: 'C. Ashe',
    body: `The entries run three or four lines each through September. Guy
tension, rectifier temperatures, the card count, the weather, a
cake he did not comment on.

From the 24th of October they are one line.

From the 29th they are one word.`,
  },
  {
    id: 'kilo9_call_cards',
    title: 'SIGNAL CARDS — 23 OCT 2077',
    author: 'C. Ashe',
    body: `Eleven calls logged. Three of them are the same private line from
Site 84 staff accommodation, at 12:10, 12:13 and 12:17,
requesting connection to the surface. No answer is recorded
against any of them.

A fourth connects at 14:47.

The operator's note reads, in full: "eleven. Cards filed. Nothing
further to report on this shift."`,
  },
  {
    id: 'ashcroft_requisitions',
    title: 'HOUSEHOLD ORDERS — UNIT 4',
    author: 'GA-7 Domestic',
    body: `Flour, peaches and lamp oil until the 19th of October. Boy's
shoes, size 7, on the 12th.

From the 26th, tinned peaches only, twelve, weekly, without
variation.

One thousand and fourteen outstanding.`,
  },
];

export const TERMINALS_BY_ID = new Map(TERMINALS.map((t) => [t.id, t]));
export const HOLOTAPES_BY_ID = new Map(HOLOTAPES.map((t) => [t.id, t]));
export const NOTES_BY_ID = new Map(NOTES.map((t) => [t.id, t]));

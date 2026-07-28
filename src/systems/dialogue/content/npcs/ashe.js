/**
 * CORWIN ASHE — Relay Station Kilo-9.
 *
 * Broadcast engineer, VAULT-COR telemetry contract, twenty-nine years on the
 * same mast. Ghoulified in place and never left, which he will tell you was
 * not sentiment but a lease.
 *
 * He is extremely tired of being asked what it was like. Everyone wants the
 * before, and the before was mostly filing. Ask him about the equipment and
 * you get the man; ask him about 2077 and you get the wall.
 */
export const ashe = {
  id: 'ashe',
  name: 'Corwin Ashe',
  title: 'Relay Station Kilo-9',
  faction: 'ghouls',
  archetype: 'ghoul',
  offset: [24, 0, -22],
  facing: 3.5,
  tint: 0x6a6a4c,

  tree: {
    entry: 'root',
    greetings: [
      { when: { flag: 'sq.broadcast.done' }, node: 'greet_broadcast' },
      { when: { item: 'vacuum_tube', flag: 'sq.broadcast.started' }, node: 'greet_tube' },
      { when: { memory: { talks: 1 } }, node: 'greet_return' },
    ],

    nodes: [
      {
        id: 'root',
        emotion: 'weary',
        text: "Before you say anything: no, it doesn't hurt. No, I don't remember dying, because I didn't. And no, I will not tell you what it was like before the war.",
        choices: [
          { id: 'why', tag: 'Query', text: "I hadn't asked.", next: 'hadnt' },
          { id: 'equip', text: "What's the mast still doing?", next: 'mast' },
          { id: 'anyway', text: "What *was* it like before the war?", next: 'before' },
          { id: 'logs', text: "I need the station's telemetry logs.", when: { flag: 'mq.paper_trail' }, next: 'logs' },
        ],
      },
      {
        id: 'hadnt',
        text: "You were going to. Everyone's going to. There's a specific breath people take first — I can hear it now, it's like a fridge starting.\n\nAll right. You get a clean start. Congratulations, you're the first one in about nine years.",
        effects: { memory: { warm: 1 } },
        next: 'root_topics',
      },
      {
        id: 'before',
        emotion: 'flat',
        text: "It was mostly filing.\n\nThat's not a deflection, that's the answer. I filed signal-strength cards. I drove to the substation on Tuesdays. Once a month a man from Regional came and looked at my cards and said they were good cards.\n\nEverybody wants me to say the light was different. The light was the same. The light is the only thing in this valley that didn't change.",
        choices: [
          { id: 'ok', tag: 'Kind', text: "Fair enough. Tell me about the equipment instead.", next: 'mast', effects: { memory: { warm: 1 } } },
          { id: 'push', tag: 'Query', text: "Somebody must have called in that day.", next: 'that_day' },
        ],
      },
      {
        id: 'that_day',
        emotion: 'closed',
        text: "Eleven people called in that day. I logged all eleven, because that was my job and I was on shift.\n\nThe cards are in the drawer. You can read them if you want. I'd rather you read them than have me perform them.",
        effects: { flag: 'ashe.cards.offered' },
        next: 'root_topics',
      },
      {
        id: 'root_topics',
        text: "Ask something. The mast doesn't need me for another hour and it's a bad hour to be alone in.",
        choices: [
          { id: 'mast', text: "The mast.", next: 'mast' },
          { id: 'ghoul', text: "You stayed here. Why?", next: 'lease' },
          { id: 'quarry', text: "The quarry works.", next: 'quarry' },
          { id: 'logs', text: "The telemetry logs.", when: { flag: 'mq.paper_trail' }, next: 'logs' },
          { id: 'go', text: "Nothing for now.", exit: true },
        ],
      },
      {
        id: 'greet_return',
        text: [
          "You again. The mast's still up, before you ask.",
          "Second visit. That puts you ahead of everyone since about '68.",
          "Come in. Mind the feedline, it's live and it's honest about it.",
        ],
        next: 'root_topics',
      },
      {
        id: 'mast',
        emotion: 'animated',
        text: "Two hundred and forty feet of guyed lattice, and the guys are original, which is either engineering or luck and after twenty years the difference stops mattering.\n\nThe transmitter's the problem. Five kilowatt cabinet, four rectifier tubes, and I have one tube that works and three that are decorative. I've been running the receiver off it and listening to nothing since the winter.",
        choices: [
          { id: 'nothing', tag: 'Query', text: "Listening to nothing?", next: 'nothing' },
          { id: 'fix', text: "You want it transmitting again.", next: 'broadcast_open' },
          {
            id: 'rep', check: { skill: 'repair', dc: 35, mode: 'gate' },
            text: "A 5U4-G would drop straight into that socket. They're common in pre-war radios.",
            success: 'rep_yes',
          },
          { id: 'back', text: "Hm.", next: 'root_topics' },
        ],
      },
      {
        id: 'rep_yes',
        text: "They were common. Then twenty years happened to every radio in the basin and now they're a thing people mention.\n\nBut yes. You know the part. That's more than the last four people managed, and one of them was selling me one.",
        effects: { xp: 25, reason: 'knew the tube' },
        next: 'broadcast_open',
      },
      {
        id: 'nothing',
        emotion: 'plain',
        text: "The band's empty. All of it. I sweep from five hundred kilocycles up to the top of the dial twice a day and there is nothing on it but the sky talking to itself.\n\nThat's not grief, before you decide it is. It's a measurement. But I've been taking the same measurement for nine years and I've started to resent it.",
        next: 'broadcast_open',
      },
      {
        id: 'broadcast_open',
        onEnter: [{ quest: { start: 'sq_last_broadcast' } }, { flag: 'sq.broadcast.started' }],
        text: "Here's what I want, and I'd like you to hear the whole thing before you decide it's stupid.\n\nI don't want to say anything. No announcements, no records, no voice. I want to put a carrier up. An unmodulated tone on 1290, running day and night, so that if anybody out there sweeps the dial the way I do, they get *something*.\n\nOne tube. That's the entire cost of the band not being empty.",
        choices: [
          { id: 'yes', text: "I'll find you a tube.", effects: { flag: 'sq.broadcast.accepted' }, next: 'broadcast_yes' },
          { id: 'why', tag: 'Query', text: "A tone. Not a message.", next: 'tone' },
          { id: 'no', text: "There are people dying of the water. A tone is a luxury.", next: 'luxury' },
        ],
      },
      {
        id: 'tone',
        text: "A message is a thing you'd have to be right about. A tone is just occupancy. It says the frequency is held.\n\nWhen I was working, a dead carrier meant a station was up but had nothing to say. Half the country used to fall asleep to dead carriers. It's the most reassuring sound ever engineered and nobody ever noticed it was there.",
        next: 'broadcast_open',
      },
      {
        id: 'luxury',
        emotion: 'level',
        text: "It is. I've done the same arithmetic and got the same answer, and then I went back up the mast anyway, because the arithmetic doesn't come with instructions for what to do on Thursday.\n\nFix the water first. I've been here twenty years. I can be here another month.",
        effects: { memory: { warm: 1 } },
        next: 'root_topics',
      },
      {
        id: 'broadcast_yes',
        text: "Dray runs pre-war valves. He'll price it in a story about a man in Cold Fork. Don't let him get to the end of the story, that's where the number lives.\n\nOr look in the Ashcroft house down in the quarry works. They had a console radio the size of a coffin and people like that never threw out a spare.",
        end: true,
      },
      {
        id: 'greet_tube',
        emotion: 'careful',
        text: "That's the box. Don't shake it, they're glass and they remember being dropped.",
        choices: [
          {
            id: 'give', text: "[Hand him the tube.]",
            effects: [{ take: 'vacuum_tube' }, { flag: 'sq.broadcast.done' }, { quest: { complete: 'sq_last_broadcast', outcome: 'carrier' } }],
            next: 'tube_fitted',
          },
          {
            id: 'pump', tag: 'Truth', text: "Kettle Spring needs it more. Their pump's rectifier is the same part.",
            when: { flag: 'mq.paper_trail' },
            next: 'tube_pump',
          },
          {
            id: 'ledger', text: "I want the mast, but not for a tone. I want it to carry Kessick's ledger.",
            when: { flag: 'mq.cistern.known' },
            next: 'tube_ledger',
          },
          { id: 'hold', text: "Not yet.", exit: true },
        ],
      },
      {
        id: 'tube_fitted',
        emotion: 'quiet',
        text: "…Filament's up. Plate's up. Standing wave's ugly but it's ugly in a way I recognise.\n\nThere. 1290 kilocycles. Nothing on it, forever, for anyone.\n\nYou can't hear it. That's rather the point — I can. Go on, I'd like to sit with it a minute and I'd like to do that badly.",
        effects: [{ faction: { ghouls: 20 } }, { xp: 150, reason: 'put a carrier back on the band' }, { flag: 'world.carrier.up' }, { notify: 'A carrier wave is on 1290. Somewhere.' }],
        end: true,
      },
      {
        id: 'tube_pump',
        emotion: 'still',
        text: "…It is the same part. I've known that since you walked in with the box.\n\nTake it. Take it now, before I make a speech about it, because the speech would be good and it would be entirely in my own favour.\n\nThe band's been empty nine years. It'll keep.",
        effects: [
          { flag: 'sq.broadcast.gaveup' }, { flag: 'mq.pump.rectifier' },
          { faction: { ghouls: 10, settlers: 10 } }, { xp: 130, reason: 'gave the tube to the town' },
          { quest: { complete: 'sq_last_broadcast', outcome: 'pump' } },
        ],
        end: true,
      },
      {
        id: 'tube_ledger',
        emotion: 'sharp',
        text: "You want me to put a man's private accounts on five kilowatts.",
        choices: [
          {
            id: 'yes', check: { skill: 'speech', dc: 45 },
            text: "I want forty-three people to hear the same thing at the same time, once, so it can't be argued about afterwards.",
            success: 'ledger_yes', failure: 'ledger_no',
          },
          { id: 'drop', text: "Forget it. Take the tube, put your tone up.", effects: [{ take: 'vacuum_tube' }, { flag: 'sq.broadcast.done' }, { quest: { complete: 'sq_last_broadcast', outcome: 'carrier' } }], next: 'tube_fitted' },
        ],
      },
      {
        id: 'ledger_yes',
        text: "Once. Not a campaign — once, read flat, no adjectives, and then the tone goes up over the top of it and stays up.\n\nBring me the pages. And understand what you're doing: I've spent nine years wanting the band not to be empty. The first thing on it in twenty years is going to be a man's accounts. I'd have liked music.",
        effects: [
          { take: 'vacuum_tube' }, { flag: 'sq.broadcast.done' }, { flag: 'mq.broadcast.armed' },
          { faction: { ghouls: 12 } }, { xp: 140, reason: 'armed the broadcast' },
          { quest: { complete: 'sq_last_broadcast', outcome: 'ledger' } },
        ],
        end: true,
      },
      {
        id: 'ledger_no',
        text: "No. I've watched what one voice on a transmitter does to people and I was on shift for it.\n\nGive me the tube or don't. But the first thing back on the air isn't going to be an accusation.",
        next: 'greet_tube',
      },
      {
        id: 'greet_broadcast',
        text: (ctx) => (ctx.state.hasFlag('mq.broadcast.armed')
          ? "Cabinet's warm and the pages are on the desk face down. Say the word and I'll read them once, flat.\n\nAfter that it's a tone forever. I've made my peace with the running order."
          : "1290's up. I checked it four times last night, which is three times more than an engineer should need to.\n\nSit if you want. There's a chair that isn't a hazard."),
        choices: [
          { id: 'logs', text: "The telemetry logs.", when: { flag: 'mq.paper_trail' }, next: 'logs' },
          { id: 'quarry', text: "The quarry works.", next: 'quarry' },
          { id: 'go', text: "Just checking in.", exit: true },
        ],
      },

      // ------------------------------------------------------- main quest leg
      {
        id: 'logs',
        emotion: 'attentive',
        text: "Telemetry. From the quarry works.\n\nEverything from Sublevel Four came through this station on a leased pair — pressures, flows, and the vent authorisations, because VAULT-COR liked its authorisations time-stamped by somebody who wasn't VAULT-COR. That would be me.",
        choices: [
          { id: 'ask', text: "Then you know when they vented the coolant loop.", next: 'vent' },
          {
            id: 'sci', check: { skill: 'science', dc: 45, mode: 'gate' },
            text: "A vent authorisation would carry a volume and a receiving stratum. That's a confession with a serial number on it.",
            success: 'vent_expert',
          },
        ],
      },
      {
        id: 'vent',
        emotion: 'grim',
        text: "I know when they vented it. I logged it. I logged it at eleven minutes past two in the afternoon on the fourteenth of October, 2077, and it is the second most memorable thing that happened that fortnight.\n\nIt wasn't an accident and it wasn't the bombs. It was scheduled. It has a form number.",
        choices: [
          { id: 'more', text: "Show me.", next: 'vent_show' },
          { id: 'why', tag: 'Query', text: "Why would anyone schedule that?", next: 'why_vent' },
        ],
      },
      {
        id: 'vent_expert',
        text: "Volume, receiving stratum, and a signature block with three initials in it.\n\nYou've just described the form better than the man who filled it in. It's in the duty terminal. Go and read it — I've had it in a drawer for twenty years and I'd like somebody else to be angry about it for a change.",
        effects: { xp: 45, reason: 'knew what a vent authorisation looks like' },
        next: 'vent_show',
      },
      {
        id: 'why_vent',
        text: "Because the loop was contaminated and the alternative was trucking it, and trucking it meant a manifest, and a manifest meant somebody in Regional reading the word 'primary'.\n\nDilution by volume. That's the phrase. It's in Appendix F and it means: the rock is big, the poison is small, and nobody who signs this will be alive to drink it.",
        effects: { flag: 'mq.vent.why' },
        next: 'vent_show',
      },
      {
        id: 'vent_show',
        onEnter: [{ flag: 'mq.vent.known' }, { quest: { advance: 'mq_clean_draw', stage: 'toll_road' } }],
        text: "Duty terminal's behind you. It's still locked out on my old credential and I'm not going to pretend I remember it — twenty years and the only password I've kept is the one for the tea urn.\n\nGet into it yourself. When you're in, take the survey too. You'll want the shaft numbers before you go down the stair, and everyone who's gone down without them has become a shaft number.",
        effects: { xp: 50, reason: 'traced the vent authorisation' },
        choices: [
          { id: 'stair', tag: 'Query', text: "Everyone who's gone down?", next: 'stair' },
          { id: 'ok', text: "I'll read it.", exit: true },
        ],
      },
      {
        id: 'stair',
        text: "Four that I've counted since the winter. One of them was a young man with a good lamp who stopped here first and asked me the same questions you're asking, in about the same order.\n\nHe was polite about the before-the-war thing too. I've thought about that.",
        effects: { flag: 'ashe.saw.ambrose' },
        choices: [
          { id: 'ambrose', text: "Ambrose Mullen.", when: { anyFlag: ['sq.ambrose.started', 'sq.ambrose.hook'] }, next: 'ambrose' },
          { id: 'ok', text: "I'll be careful.", exit: true },
        ],
      },
      {
        id: 'ambrose',
        emotion: 'careful',
        text: "That was the name. He wrote it in the visitor book, which nobody has done since 2077, and he wrote the date wrong by two days.\n\nHe went down at first light. I watched the lamp go along the top bench and then it went under, and I sat here until dark like an idiot with the receiver on, sweeping.",
        effects: { xp: 20, reason: 'learned about Ambrose' },
        end: true,
      },

      // ----------------------------------------------------------- colour
      {
        id: 'lease',
        text: "Because the lease runs to 2092 and I am not going to be the party in breach.\n\n…That's the joke. I've told it for twenty years and it stopped working around year four, and I keep it because the true answer is that I know where everything in this building is, and out there I wouldn't, and I'm too old to learn a new building.",
        next: 'root_topics',
      },
      {
        id: 'quarry',
        text: "VAULT-COR took the quarry in '69 and stopped taking stone out of it about a week later, which tells you the stone was never the point. They put a pumping station in the bottom of it and ran a Series Four reactor to drive the pumps, and they built a house — an actual house, with a porch — on the fourth sublevel for the site manager.\n\nA porch. Four hundred feet down. I have never got over the porch.",
        choices: [
          { id: 'house', tag: 'Query', text: "Someone lived down there?", next: 'ashcroft' },
          { id: 'back', text: "Hm.", next: 'root_topics' },
        ],
      },
      {
        id: 'ashcroft',
        text: "The Ashcrofts. Site manager, wife, two children, and a General Atomic domestic unit they called Pennywhistle because the youngest couldn't say the model number.\n\nThey used to come up on Sundays. Mrs Ashcroft brought me a fruit cake every Christmas for six years and I never once liked it and I never once said so.",
        effects: { flag: 'ashe.ashcroft.known' },
        end: true,
      },
    ],

    barks: {
      approach: [
        { when: { flag: 'world.carrier.up' }, lines: ["Carrier's holding. Twelve hours now.", "Come to listen to nothing? Best sound there is."] },
        { lines: [
          "Mind the feedline. It's live and it doesn't care who you are.",
          "Don't ask. Whatever it is, don't ask it yet.",
          "You've got a torch. Point it at the floor, my eyes are older than the floor.",
        ] },
      ],
      idle: [
        { lines: [
          "Five hundred kilocycles… six… seven… nothing. Same as yesterday.",
          "Three of the four tubes are decorative. I've named them.",
          "Guy wire on the northeast leg's singing again. That's wind, that's not failure.",
          "Signal-strength cards. Twenty-nine years of good cards.",
        ] },
      ],
      combat: [
        { lines: ["Get away from the mast! It's the tallest thing for nine miles and you're wearing metal!", "I've been shot at in this building before. It didn't help then either."] },
      ],
      farewell: [
        { lines: ["Sweep the dial sometime. You never know.", "Mind the stair if you're going down. Everyone minds it afterwards."] },
      ],
    },
  },
};

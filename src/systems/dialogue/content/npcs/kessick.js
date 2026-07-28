/**
 * MAYOR ORDELL KESSICK — Kettle Spring pump house.
 *
 * The end of the main line. He is warm, civic, and speaks almost entirely in
 * the first person plural. He does not lie; he reframes, which is a skill he
 * has had twenty years to perfect and which has kept forty-three people alive.
 *
 * His defence is meant to be good. If the player walks out of this room
 * certain they were right, the scene has failed.
 */
export const kessick = {
  id: 'kessick',
  name: 'Ordell Kessick',
  title: 'Mayor · Kettle Spring',
  faction: 'settlers',
  archetype: 'settler',
  offset: [2, 0, 18],
  facing: 3.1,
  tint: 0x6fa8a0,

  tree: {
    entry: 'root',
    greetings: [
      { when: { flag: 'mq.resolved' }, node: 'greet_after' },
      { when: { flag: 'mq.cistern.known' }, node: 'confront' },
      { when: { flag: 'mq.vent.known' }, node: 'greet_vent' },
      { when: { memory: { talks: 1 } }, node: 'greet_return' },
    ],

    nodes: [
      {
        id: 'root',
        emotion: 'genial',
        text: "Ah — you're the one Ilsa's had running about. Ordell Kessick. I'd shake your hand but I've got a stillson wrench in it and the gasket's winning.\n\nWe're glad of you. I mean that in the plural, which is the only way I've said anything since 'seventy-one.",
        choices: [
          { id: 'well', tag: 'Query', text: "Tell me about the well.", next: 'the_well' },
          { id: 'sick', text: "People are getting sick.", next: 'sick' },
          { id: 'you', text: "How long have you been mayor?", next: 'tenure' },
          { id: 'go', text: "I'll let you get on.", exit: true },
        ],
      },
      {
        id: 'greet_return',
        text: [
          "Back with us. Good. Mind the coupling, it weeps.",
          "You've the look of someone with a question they've rehearsed. Go on, I'll act surprised.",
          "Every time you come down here I get a little less work done and a little better informed. It's a fair trade and I'm keeping score.",
        ],
        next: 'topics',
      },
      {
        id: 'topics',
        text: "Well?",
        choices: [
          { id: 'well', text: "The well.", next: 'the_well' },
          { id: 'sick', text: "The eleven.", next: 'sick' },
          { id: 'mullen', text: "The Laundromat.", next: 'mullen' },
          { id: 'tank', text: "The storage tank.", next: 'tank' },
          { id: 'go', text: "Nothing.", exit: true },
        ],
      },

      // -------------------------------------------------------------- colour
      {
        id: 'the_well',
        text: "Four hundred and six feet, cased in steel to two hundred, artesian below that — which means it pushes, we don't pull. That's the whole reason this town is here and not somewhere with a view.\n\nThe pool complex was already built. Municipal. There's a tiled changing room down there that Ilsa uses as a surgery and a diving board nobody's had the heart to take down.",
        choices: [
          { id: 'board', tag: 'Query', text: "Nobody's taken the diving board down?", next: 'board' },
          { id: 'back', text: "Go on.", next: 'topics' },
        ],
      },
      {
        id: 'board',
        text: "Twice a year someone proposes it at the meeting and twice a year it doesn't carry. It's the only thing this town has ever been sentimental about in public.\n\nWe're sentimental about a great deal in private. We just don't put it to a vote.",
        next: 'topics',
      },
      {
        id: 'tenure',
        text: "Six years elected and twelve before that being the man who did it without the word. I've buried nineteen people, married nine, and turned four caravans away at the cut because we couldn't feed them and I've never once put that to a vote either.\n\nYou can hold either of those numbers against me. Most people pick the caravans.",
        next: 'topics',
      },
      {
        id: 'sick',
        emotion: 'sober',
        text: "Eleven. I know all eleven — that's not a claim, that's a town this size. Deana Halloran taught me to swim in that pool when it had water in it for swimming.\n\nWe've rationed the draw, we've dug the second latrine trench well clear, and I've sent word down the Bend road twice for a hydrologist. Nobody's come. Nobody's going to come. There isn't a Regional to write to any more, and I keep catching myself drafting the letter.",
        choices: [
          {
            id: 'edge', check: { skill: 'speech', dc: 45 },
            text: "You've listed three things you've done and none of them touch the water.",
            success: 'edge_ok', failure: 'edge_no',
          },
          { id: 'back', text: "Understood.", next: 'topics' },
        ],
      },
      {
        id: 'edge_ok',
        emotion: 'guarded',
        text: "…No. They don't.\n\nThat's a good ear you've got. I'd rather you'd used it on the Halloran boy's cough — I'd have got a better night out of it.\n\nBring me something I can act on and I'll act on it. That's not a brush-off, it's a standing offer, and I'd be obliged if you'd take it up.",
        effects: { xp: 30, reason: 'noticed the gap in the mayor’s list' },
        next: 'topics',
      },
      {
        id: 'edge_no',
        text: "They're what a man with a wrench can reach. If you've got a fourth I'll write it down.",
        next: 'topics',
      },
      {
        id: 'mullen',
        emotion: 'flat',
        text: "Chart Mullen has nine people and a rifle line and a roof tank, and in 'seventy-five I told her the draw wouldn't stretch to both of us.\n\nI've been told that was the beginning of the raiders on this road. It was. I've also been told there'd have been no eleven if we'd shared, and I've run that one every winter, and it comes out the same: there'd have been twenty.",
        next: 'topics',
      },
      {
        id: 'tank',
        emotion: 'brisk',
        text: "Twelve thousand gallons, welded, and the welds are mine and they're not pretty. Everything the town drinks comes through it.\n\nThe rest of the plant is off-limits, and before you take that personally — it's off-limits to everyone including the committee. There are four hundred feet of standpipe in there and a man who trips in the wrong place stops being a man and starts being a repair.",
        choices: [
          {
            id: 'push', check: { skill: 'science', dc: 45, mode: 'gate' },
            text: "A twelve-thousand-gallon welded tank doesn't need a dosing manifold. You've got three valves on that header and only one of them goes to town.",
            success: 'manifold',
          },
          { id: 'back', text: "Fair enough.", next: 'topics' },
        ],
      },
      {
        id: 'manifold',
        emotion: 'very still',
        text: "…The header's original. Municipal put it in for chlorine.\n\nThat's a true sentence and I'd like you to notice that I've chosen it carefully, because you've earned that much and I'm not going to insult you with an easy one.\n\nCome back when you've been up the quarry. I'd rather have this once, properly, than four times badly.",
        effects: [{ flag: 'mq.kessick.tell' }, { xp: 50, reason: 'read the manifold' }],
        end: true,
      },
      {
        id: 'greet_vent',
        emotion: 'wary',
        text: "You've been to Kilo-9. Corwin will have given you the form with the three initials on it and told you it wasn't the bombs.\n\nIt wasn't. October the fourteenth, eleven minutes past two, and the men who signed it were dead by the following spring and never drank a drop of it. Ask me what you came to ask.",
        choices: [
          { id: 'knew', text: "How long have you known?", next: 'how_long' },
          { id: 'why', text: "Why hasn't the town been told?", next: 'why_not_told' },
          { id: 'quarry', text: "I'm going down to Sublevel Four.", next: 'go_down' },
        ],
      },
      {
        id: 'how_long',
        text: "Six years. I found the same form you found, in the same drawer, in my second month in the job.\n\nI have never once considered that a secret. I've considered it a *load*. A secret is something you'd lose by telling. This is something they'd lose by hearing.",
        next: 'greet_vent',
      },
      {
        id: 'why_not_told',
        emotion: 'level',
        text: "Because there is nowhere else.\n\nSay it tonight and by Thursday we're four camps arguing about the Ridge road, and the Ridge road is nine days with eleven sick and four under six. Brother Lark's costed it. He's costed it every night since March and he's never once said the number out loud in the town, and he's a better man than me and he came to the same conclusion.\n\nSo. You've got a form. What would you like me to do with it that isn't that?",
        effects: { flag: 'mq.kessick.defence' },
        choices: [
          { id: 'nothing', text: "I don't know yet.", next: 'go_down' },
          {
            id: 'press', check: { skill: 'speech', dc: 60 },
            text: "You've had six years to find a third option. What have you actually tried?",
            success: 'tried_ok', failure: 'tried_no',
          },
        ],
      },
      {
        id: 'tried_ok',
        emotion: 'raw',
        text: "Two deep bores on the west row — both dry, both cost us a season of labour. A sand filter that took out the taste and not the count. Three letters to a Regional office that hasn't existed since before you were born, and I posted all three, and I know exactly what that makes me.\n\nAnd one thing that worked. I'm not going to tell you what it is standing here. Go up the quarry. Come back. Then we'll both know what we're doing.",
        effects: [{ flag: 'mq.kessick.hint' }, { xp: 60, reason: 'made the mayor account for six years' }],
        next: 'go_down',
      },
      {
        id: 'tried_no',
        text: "Everything a man with a wrench can reach. You've heard the list. It hasn't got longer since the last time I recited it and I recite it most nights.",
        next: 'go_down',
      },
      {
        id: 'go_down',
        onEnter: [{ quest: { advance: 'mq_clean_draw', stage: 'sublevel' } }],
        text: "The stair's behind the old crusher house and it's sound to the fourth landing. Take a lamp, take water — ours, ironically — and don't go into the gallery without knowing where the shaft numbers are.\n\nAnd if you find anything down there with my name on it, bring it to me before you bring it to anyone else. That's not a demand. I've no way to make it one.",
        end: true,
      },

      // ------------------------------------------------------- the confront
      {
        id: 'confront',
        emotion: 'unsurprised',
        text: "You've found the cistern.\n\nI'd say sit, but there's nowhere. Municipal never built this room for a conversation.\n\nGo on. I've had this conversation with myself about four thousand times and I've always played your part badly, so I'm rather looking forward to hearing it done properly.",
        choices: [
          { id: 'accuse', text: "You've been drawing clean water for your own row for six years.", next: 'accuse' },
          { id: 'how', tag: 'Query', text: "Explain the manifold.", next: 'manifold_explain' },
          { id: 'options', text: "What are my options here?", next: 'options' },
          { id: 'kill', tag: 'Threaten', text: "[Draw on him.]", next: 'draw' },
        ],
      },
      {
        id: 'accuse',
        emotion: 'unflinching',
        text: "For the west row. Which is my row, yes, and it is also the row with the two midwives, the well fitter, and both people who can drive the truck.\n\nI drew up that list in one night in 'seventy-nine and I have not changed a name on it since, because the night I start editing it is the night it becomes what you think it already is.",
        choices: [
          { id: 'list', tag: 'Query', text: "You have a list.", next: 'the_list' },
          {
            id: 'gut', check: { skill: 'speech', dc: 60 },
            text: "Ana Petrossian wasn't on your list. She asked a preacher, on her last night, whether the water had done it.",
            success: 'ana_ok', failure: 'ana_no',
          },
          { id: 'options', text: "So what happens now.", next: 'options' },
        ],
      },
      {
        id: 'the_list',
        text: "Nine names. Nine out of forty-three, and the arithmetic is the arithmetic — the cistern refills at forty gallons a day and forty gallons is nine people or it's nothing at all.\n\nYou want me to have agonised. I did, for about a fortnight, and then I stopped, because agonising was taking up capacity I needed for the welds.",
        effects: { flag: 'mq.kessick.list' },
        next: 'accuse',
      },
      {
        id: 'ana_ok',
        emotion: 'struck',
        text: "…\n\nShe did the flowers for the meeting hall. Every month, and she was very particular about it, and I'd stopped noticing because a thing done well every month becomes furniture.\n\nI'm not going to defend that. I've defended everything else in this room and I'll go on defending it, and I'm not going to defend that.",
        effects: [{ flag: 'mq.kessick.cracked' }, { xp: 75, reason: 'found the crack in Kessick' }],
        next: 'options',
      },
      {
        id: 'ana_no',
        text: "People ask that. People have been asking that since March and I've been answering it, and the answer I give is 'we don't know', and it costs me something every time and the price has never once gone up.",
        next: 'options',
      },
      {
        id: 'manifold_explain',
        text: "Three valves. One from the well. One from the cistern — forty gallons a day of clean, out of a fissure the quarry survey never bothered to map. And one to town.\n\nI blend. Enough cistern into the draw to bring the count down under what Ilsa can measure with what Ilsa's got. Not under what it does. Under what she can *see*.\n\nThat's the whole crime. It's a tap, and a ratio, and six years of turning it myself at four in the morning so that no one has to help me.",
        effects: { flag: 'mq.kessick.confessed' },
        next: 'options',
      },

      // ---------------------------------------------------------- the choice
      {
        id: 'options',
        emotion: 'tired',
        text: "So. You've been up the quarry and you've come back carrying something, and I can see from here that it's heavy.\n\nThere are three doors out of this room. I've stood at all three and I've never had the standing to open one alone. You have. That's not flattery — it's the reason I let you keep coming back.",
        choices: [
          {
            id: 'cap', text: "[Throttle Wheel] I close the coolant standpipe. The breach seals. So does the well.",
            when: { item: 'throttle_wheel' }, next: 'door_cap',
          },
          {
            id: 'dilute', text: "Give me the cistern key. We keep the tap turning, and now there are two of us.",
            when: { flag: 'mq.cistern.known' }, next: 'door_dilute',
          },
          {
            id: 'expose', text: "[Ledger] Everyone hears it at once, tonight, and then they decide.",
            when: { item: 'ledger_page' }, next: 'door_expose',
          },
          { id: 'ask', tag: 'Query', text: "Tell me the cost of each one. Honestly.", next: 'costs' },
          { id: 'wait', text: "Not tonight.", exit: true },
        ],
      },
      {
        id: 'costs',
        emotion: 'flat',
        text: "Honestly.\n\nClose the standpipe: the breach seals and so does the artesian pressure, because they're the same pressure. The well dies in a week. Forty-three people walk the Ridge road and Lark says thirty to thirty-eight arrive. The valley comes back in a generation. Nobody alive gets to see that and everybody alive gets the nine days.\n\nKeep the tap: this goes on. Five a year, and it's the same five kinds of person every year, and in nine years we've buried the town and rebuilt it out of children. And Ilsa Voight leaves, because she'll know, and a doctor who knows and pours anyway is a different animal.\n\nTell them: I lose the room in about ninety seconds. Then it's four camps and a keyring, and Chart Mullen has clean water and nine rifles and no reason on this earth to be gentle about it. She'd have the valley by the thaw. She might even be good at it. I don't get to find out, because they'll have hung me off the diving board.",
        effects: { flag: 'mq.costs.heard', xp: 40, reason: 'made him say it plainly' },
        next: 'options',
      },

      // ------------------------------------------------------------ ENDING 1
      {
        id: 'door_cap',
        emotion: 'braced',
        text: "The wheel off the coolant stand. Twenty years that's been sitting on a dead man's hall table.\n\nYou understand it's the same pressure. Everyone hears 'seal the breach' and thinks of a plug in a hole. It's not a hole, it's a *push*, and the push is why anything comes up at all.\n\nSay it plainly and I'll do it with you. I'm not letting you carry this out of the room alone, that's the one dignity I've got left to hand out.",
        choices: [
          { id: 'do', text: "Close it. The valley gets to be a valley again.", next: 'end_cap' },
          { id: 'back', text: "Wait.", next: 'options' },
        ],
      },
      {
        id: 'end_cap',
        emotion: 'final',
        text: "Then we'll ring the bell tonight and start on the carts, and I'll be the one who says it, because it's mine to say and it's the last useful thing I've got.\n\nLark walks at the front. I'll walk at the back, where the stragglers are. That's not penance, it's staffing.\n\n…Thank you. I'd got so used to the tap that I'd stopped being able to imagine the arm that would turn it off.",
        effects: [
          { flag: 'mq.end.capped' }, { flag: 'mq.resolved' }, { take: 'throttle_wheel' },
          { faction: { settlers: -10, ghouls: 10, raiders: 10 } },
          { quest: { complete: 'mq_clean_draw', outcome: 'capped' } },
        ],
        end: true,
      },

      // ------------------------------------------------------------ ENDING 2
      {
        id: 'door_dilute',
        emotion: 'cautious',
        text: "You want the key.\n\nI'll give it to you. But be clear with yourself about what you're taking, because I wasn't, and it took me two years to catch up with what I'd done.\n\nYou're not taking a key. You're taking the four o'clock. Every morning, forever, until somebody takes it off you or you decide who's on the list.",
        choices: [
          {
            id: 'take', text: "Then there are two of us at four in the morning.",
            next: 'end_dilute',
          },
          {
            id: 'expand', check: { skill: 'science', dc: 45, mode: 'gate' },
            text: "Forty gallons a day is a fissure yield, not a limit. Sink a second bore into the same fissure and the list gets longer.",
            success: 'end_dilute_wide', failure: 'end_dilute',
          },
          { id: 'back', text: "Wait.", next: 'options' },
        ],
      },
      {
        id: 'end_dilute',
        emotion: 'relieved and ashamed',
        text: "Here.\n\nIt turns stiff. I've never oiled it, and I've never worked out whether that's negligence or ceremony.\n\nIlsa will know inside a month. She'll not say anything, she'll just start looking at you the way she looks at me, and one morning in the spring she'll be gone and there'll be a note that says something short and kind and unbearable.\n\nWelcome to it. I'm sorrier than I can put in a sentence and I'm also, God help me, glad.",
        effects: [
          { flag: 'mq.end.dilute' }, { flag: 'mq.resolved' }, { give: 'cistern_key' },
          { faction: { settlers: 15 } },
          { quest: { complete: 'mq_clean_draw', outcome: 'dilute' } },
        ],
        end: true,
      },
      {
        id: 'end_dilute_wide',
        emotion: 'startled',
        text: "…A second bore.\n\nI've had that thought. I've had it and put it down, because a second bore is a season of labour and if it comes up dry we've spent the season and buried two more.\n\nBut you're right that forty is a *pipe*, not a fissure. Forty is what the pipe will pass.\n\nAll right. We dig. And the list goes to nineteen, and it's still a list, and I'd like you to keep saying that word to me because I've stopped hearing it.",
        effects: [
          { flag: 'mq.end.dilute' }, { flag: 'mq.dilute.expanded' }, { flag: 'mq.resolved' },
          { give: 'cistern_key' }, { faction: { settlers: 22 } },
          { xp: 80, reason: 'found the fissure yield' },
          { quest: { complete: 'mq_clean_draw', outcome: 'dilute' } },
        ],
        end: true,
      },

      // ------------------------------------------------------------ ENDING 3
      {
        id: 'door_expose',
        emotion: 'grey',
        text: "My own ledger. Off my own terminal, in my own hand, and I wrote every line of it knowing exactly what it would look like if it ever got read aloud.\n\nI'm not going to stop you. I'm going to ask you one thing and then I'm going to stand in the hall and take it.\n\nWho's holding the keyring afterwards? Because there is one, and it is forty gallons a day, and 'everyone' is not an answer — 'everyone' is the ninety seconds before four people decide it's them.",
        choices: [
          {
            id: 'answer', check: { skill: 'speech', dc: 60 },
            text: "Voight. She's the only one whose list would be a triage list.",
            success: 'end_expose_voight', failure: 'end_expose_raw',
          },
          { id: 'idk', text: "I don't know. That's what tomorrow's for.", next: 'end_expose_raw' },
          { id: 'mullen', text: "Chart Mullen. She's the only one who's ever run water down this valley for free.", when: { flag: 'mq.mullen.truce' }, next: 'end_expose_mullen' },
          { id: 'back', text: "Wait.", next: 'options' },
        ],
      },
      {
        id: 'end_expose_raw',
        emotion: 'quiet',
        text: "Then it's ninety seconds and four camps.\n\nRing the bell. I'll stand where they can see me — that's not courage, it's the only version of this where nobody gets trampled looking for me.\n\nI'd ask you to tell them about the two dry bores. Not for me. For whoever's standing here in six years doing the same arithmetic and needing to know that somebody tried the honest thing first and it came up dry.",
        effects: [
          { flag: 'mq.end.expose' }, { flag: 'mq.resolved' }, { take: 'ledger_page' },
          { faction: { settlers: -20, raiders: 15 } },
          { quest: { complete: 'mq_clean_draw', outcome: 'expose' } },
        ],
        end: true,
      },
      {
        id: 'end_expose_voight',
        emotion: 'settling',
        text: "Ilsa.\n\nYes. She'd hate it, and she'd take it, and she'd write it down in that ledger of hers where the aetiology goes, and in nine years there'd be a system instead of a man.\n\nI should have handed it to her in 'seventy-nine. I didn't, and I'm not going to pretend it was strategy — it was that I'd have had to say the sentence out loud to her face, and I couldn't.\n\nRing the bell. Say her name before you say mine. It'll save about a minute and a minute is what the difference is.",
        effects: [
          { flag: 'mq.end.expose' }, { flag: 'mq.expose.voight' }, { flag: 'mq.resolved' },
          { take: 'ledger_page' }, { faction: { settlers: -8 } },
          { xp: 120, reason: 'named a hand for the keyring' },
          { quest: { complete: 'mq_clean_draw', outcome: 'expose' } },
        ],
        end: true,
      },
      {
        id: 'end_expose_mullen',
        emotion: 'bleak amusement',
        text: "The raider.\n\nAnd the terrible thing is that you're right about the ledger of it. She's run six drums a week to the Holloways for a year and taken cheese for it, and I cut her off the tank myself and called it arithmetic.\n\nThey'll not accept her. Not this year. But they'll be drinking her water by the thaw and in five years somebody will write it down as though it had always been the arrangement.\n\nRing the bell. And tell her I said the number was nine, and that I've never once got it out of my head.",
        effects: [
          { flag: 'mq.end.expose' }, { flag: 'mq.expose.mullen' }, { flag: 'mq.resolved' },
          { take: 'ledger_page' }, { faction: { settlers: -25, raiders: 30 } },
          { xp: 120, reason: 'handed the valley to the Wash-O-Rama' },
          { quest: { complete: 'mq_clean_draw', outcome: 'expose' } },
        ],
        end: true,
      },

      // ------------------------------------------------------------ violence
      {
        id: 'draw',
        emotion: 'unmoving',
        text: "You'll want to know where the cistern valve is before you do that, because I'm the only one who does, and I've never written it down.\n\nThat's not a bluff. It's just the arrangement I made with myself the first time I thought about how this ends.",
        choices: [
          {
            id: 'shoot', check: { skill: 'smallGuns', dc: 55, mode: 'gate' },
            text: "[Fire.]",
            success: 'killed',
          },
          { id: 'lower', text: "[Lower it.]", next: 'confront' },
        ],
      },
      {
        id: 'killed',
        emotion: 'none',
        text: "He goes down against the header and the stillson wrench goes with him, and the sound it makes on the tile is the loudest thing that has happened in Kettle Spring in nine years.\n\nThree valves. Nobody left alive knows which is which.",
        effects: [
          { flag: 'mq.end.expose' }, { flag: 'mq.kessick.dead' }, { flag: 'mq.resolved' },
          { killNpc: 'kessick' }, { faction: { settlers: -45 } },
          { xp: 100, reason: 'killed Ordell Kessick' },
          { quest: { complete: 'mq_clean_draw', outcome: 'expose' } },
          { notify: 'Kettle Spring has no mayor and three unlabelled valves.' },
        ],
        end: true,
      },
      {
        id: 'greet_after',
        text: (ctx) => {
          if (ctx.state.hasFlag('mq.end.capped')) return "Carts are loaded. Nine days.\n\nI've been asked four times today whether I'm sure and I've said yes four times, and I have not been sure once. That's the job. It was always the job. I just used to get to do it with a wrench.";
          if (ctx.state.hasFlag('mq.end.dilute')) return "Four in the morning. You'll find it's quieter than you'd expect and that the quiet is the worst part.\n\nThere's a rag on the wheel. Use it — the stem's cold enough to take skin off, and I'd rather you learned that from me.";
          return "They've got me in the storm cellar and Deana Halloran brings me soup and won't look at me while I eat it.\n\nI'm not going to ask you whether it was right. You'd tell me, and then one of us would have to live with the answer, and it's already booked.";
        },
        end: true,
      },
    ],

    barks: {
      approach: [
        { when: { flag: 'mq.end.capped' }, lines: ["Nine days. Load light.", "Ask Lark about the front. I'm at the back."] },
        { lines: [
          "Mind the coupling, it weeps.",
          "We're glad of you. Plural. It's the only way I say anything.",
          "Don't drink from the header, drink from the tap like a person.",
        ] },
      ],
      idle: [
        { lines: [
          "Gasket's winning. Gasket's been winning since March.",
          "Nineteen buried, nine married, four turned away at the cut.",
          "Twice a year somebody moves to take the diving board down.",
          "Three letters to an office that hasn't existed since before you were born.",
        ] },
      ],
      combat: [
        { lines: ["Not near the header! Everything this town drinks goes through that header!", "Get the children into the changing room — the tile holds!"] },
      ],
      farewell: [
        { lines: ["Bring me something I can act on.", "Plural, mind. Always plural."] },
      ],
    },
  },
};

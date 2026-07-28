/**
 * DOCTOR ILSA VOIGHT — Kettle Spring clinic.
 *
 * A veterinary surgeon who became a hospital by being the nearest thing to one.
 * She counts in doses. She does not do reassurance, she does not do small talk,
 * and she says the worst sentence in the room in the same voice she uses for
 * the weather. Everything she likes about you she will express as extra work.
 */
export const voight = {
  id: 'voight',
  name: 'Doctor Ilsa Voight',
  title: 'Kettle Spring Clinic',
  faction: 'settlers',
  archetype: 'settler',
  offset: [6, 0, -11],
  facing: 2.4,
  tint: 0x9ac7c0,

  tree: {
    entry: 'root',
    greetings: [
      { when: { flag: 'mq.end.capped' }, node: 'greet_end_capped' },
      { when: { flag: 'mq.end.dilute' }, node: 'greet_end_dilute' },
      { when: { flag: 'mq.end.expose' }, node: 'greet_end_expose' },
      { when: { flag: 'mq.cistern.known', notFlag: 'mq.told.voight' }, node: 'greet_cistern' },
      { when: { item: 'well_sample', flag: 'mq.sample.taken', notFlag: 'mq.sample.analysed' }, node: 'greet_sample' },
      { when: { wearing: ['laundromat', 'raider'] }, node: 'greet_leathers' },
      { when: { memory: { talks: 1 } }, node: 'greet_return' },
    ],

    nodes: [
      // ------------------------------------------------------------- opening
      {
        id: 'root',
        emotion: 'busy',
        text: "Don't sit on that. It's a table. The difference between that and a chair is what I'm going to have to put on it later.",
        choices: [
          { id: 'who', text: "You're the doctor.", next: 'doctor' },
          { id: 'ill', tag: 'Query', text: "What's going around?", next: 'hook' },
          {
            id: 'kit', check: { skill: 'medicine', dc: 30, mode: 'gate' },
            text: "That's a Sanborn field kit. Army issue. Those went to corpsmen, not to clinics.",
            success: 'kit_yes',
          },
          { id: 'leave', text: "I'll come back.", exit: true },
        ],
      },
      {
        id: 'greet_return',
        text: [
          "You're back, and you're vertical. That's two things going right today.",
          "Whatever it is, tell me before I get my hands wet.",
          "If you're bleeding, sit. If you're talking, stand — I think better when someone's looming.",
        ],
        choices: [
          { id: 'ill', tag: 'Query', text: 'About the sickness.', next: 'hook', when: { notFlag: 'mq.started' } },
          { id: 'q', text: 'About the well.', next: 'task', when: { flag: 'mq.started' } },
          { id: 'cache', text: 'The medical cache.', next: 'cache_check', when: { flag: 'sq.doses.started' } },
          { id: 'heal', text: 'I need patching up.', next: 'heal' },
          { id: 'talk', text: "Talk to me about the people here.", next: 'people' },
          { id: 'leave', text: "Later.", exit: true },
        ],
      },
      {
        id: 'greet_leathers',
        emotion: 'guarded',
        text: "You're wearing Laundromat leathers. I'm going to keep my hands where you can see them, and you're going to do the same, and then we'll both find out what kind of afternoon this is.",
        choices: [
          {
            id: 'calm', tag: 'Truth', check: { skill: 'speech', dc: 25 },
            text: "I took them off someone who stopped needing them. Same as your kit.",
            success: 'leathers_ok', failure: 'leathers_bad',
          },
          { id: 'threat', tag: 'Intimidate', text: "Then it's the kind where you're very polite.", next: 'leathers_bad', effects: { faction: { settlers: -5 } } },
          { id: 'off', text: "Fair. I'll come back dressed like a person.", exit: true },
        ],
      },
      {
        id: 'leathers_ok',
        text: "Hm. That is exactly what I'd say, which is either honest or well-practised. Sit down. I'll assume honest until my hands are busy.",
        next: 'greet_return',
      },
      {
        id: 'leathers_bad',
        emotion: 'cold',
        text: "It's that kind. Then let's be efficient about it — the door's behind you and it doesn't stick.",
        end: true,
      },

      // ---------------------------------------------------------- the hook
      {
        id: 'doctor',
        text: "Ilsa Voight. I was a veterinary surgeon in Dell Rapids, which meant that when the sky opened I was the closest thing this valley had to a hospital. Nobody has ever asked to see my paperwork. I'd have shown them. It's very short.",
        choices: [
          { id: 'ill', text: "What's going around?", next: 'hook' },
          { id: 'vet', tag: 'Kind', text: "Animals to people. That can't have been an easy first week.", next: 'vet' },
        ],
      },
      {
        id: 'vet',
        emotion: 'flat',
        text: "The anatomy was the easy part. The difficult part was that a cow doesn't ask you whether it's going to be all right. Twenty years and I still haven't found a good answer, so I've settled on changing the subject. You were saying.",
        effects: { memory: { warm: 1 } },
        next: 'hook',
      },
      {
        id: 'kit_yes',
        text: "Off a corpse, like everything else in this room. He was a corpsman. He'd stopped needing it, and I was going to be needing it for a very long time.",
        effects: { xp: 15, reason: 'recognised a field kit' },
        choices: [
          { id: 'use', text: "You're short on everything in here.", next: 'rationing' },
          { id: 'ill', text: "What's going around?", next: 'hook' },
        ],
      },
      {
        id: 'hook',
        emotion: 'grim',
        text: "Radiation sickness. Eleven cases in six weeks. Hair, gums, the vomiting that doesn't stop when there's nothing left to bring up. Out there that's Tuesday. In here it's interesting, because we draw from four hundred feet of solid rock.",
        choices: [
          {
            id: 'below', check: { special: 'intelligence', dc: 7 },
            text: "Four hundred feet down, it isn't falling on you. It's already underneath you.",
            success: 'underneath',
          },
          { id: 'count', tag: 'Query', text: 'Eleven out of how many?', next: 'arithmetic' },
          { id: 'food', text: 'Could it be the food? The soil?', next: 'food' },
          { id: 'shrug', text: "Sounds like your problem.", next: 'dismiss' },
        ],
      },
      {
        id: 'arithmetic',
        text: "Forty-three people live in Kettle Spring. I have nine doses of Rad-Away, a jar of iodine tablets that expired before you could walk, and a bottle of something a caravan swore was Rad-X. Do the arithmetic. Then tell me which number in it is the interesting one.",
        choices: [
          { id: 'nine', text: "Nine.", next: 'nine' },
          { id: 'eleven', text: "Eleven. It's still going up.", next: 'underneath' },
        ],
      },
      {
        id: 'nine',
        text: "Everybody says nine. Nine is arithmetic. Eleven is the number that's still climbing, and climbing is not a quantity, it's a direction. I don't need more doses. I need the thing to stop.",
        next: 'underneath',
      },
      {
        id: 'food',
        text: "First thing I checked. The barley reads clean, the goats read clean, and the goats eat things I would not describe out loud. It's the water. It has been the water since March, and nobody wants it to be the water, because we don't have another one.",
        next: 'underneath',
      },
      {
        id: 'dismiss',
        emotion: 'flat',
        text: "It is. That's the general theory of this valley — everything is somebody else's problem, right up until it's in the water. Door's behind you.",
        effects: { faction: { settlers: -3 } },
        end: true,
      },
      {
        id: 'underneath',
        emotion: 'sharp',
        text: "Yes. That's the first useful sentence anybody has said to me about this. Everyone else has offered me a prayer, a poultice, and a theory about the wind.",
        choices: [
          { id: 'help', text: "Tell me what you need.", next: 'task' },
          { id: 'why', tag: 'Query', text: "Why hasn't the mayor done anything?", next: 'kessick_early' },
        ],
      },
      {
        id: 'kessick_early',
        emotion: 'careful',
        text: "Ordell Kessick has done a great deal. He's formed a committee, he's rationed the draw, and he has personally reassured every family in this town. He is very good at the part of his job that involves talking. I have stopped asking him about the part that doesn't.",
        choices: [
          { id: 'suspect', tag: 'Query', text: "That sounded like an accusation with the corners filed off.", next: 'kessick_edge' },
          { id: 'help', text: "Tell me what you need.", next: 'task' },
        ],
      },
      {
        id: 'kessick_edge',
        text: "It's an observation. I've had four patients from the east row and none from his end of the pool. Statistically that's nothing — small town, small numbers. Clinically it keeps me up. Take the sample and let's have a fact instead of a feeling.",
        next: 'task',
      },
      {
        id: 'task',
        onEnter: [
          { flag: 'mq.started' },
          { quest: { start: 'mq_clean_draw' } },
        ],
        text: "The wellhead. Not the storage tank — the tank is downstream of whatever Kessick does to the tank. There's a brass sample cock on the riser inside the pump house. Fill the flask from that and bring it back to me before it's been in the sun a day.",
        choices: [
          { id: 'yes', text: "I'll get it.", effects: { give: 'well_sample_flask', xp: 10, reason: 'agreed to help Voight' }, next: 'task_yes' },
          { id: 'pay', tag: 'Barter', text: "And what does the flask pay?", check: { skill: 'barter', dc: 45 }, success: 'task_pay', failure: 'task_nopay' },
          { id: 'later', text: "Not today.", exit: true },
        ],
      },
      {
        id: 'task_yes',
        text: "Good. If Kessick's man is on the door, tell him I sent you for a water reading and look bored. Bored is the most convincing thing a person can be.",
        end: true,
      },
      {
        id: 'task_pay',
        text: "One hundred and twenty caps and a stimpak, and I'll consider us square in the direction that matters. I'd have gone to two hundred. Don't look pleased, it's unbecoming.",
        effects: { caps: 120, give: 'stimpak', xp: 20, reason: 'out-bartered a doctor' },
        next: 'task_yes',
      },
      {
        id: 'task_nopay',
        text: "It pays in the town still being here in a year. I appreciate that's an abstract currency. I don't have a better one.",
        next: 'task_yes',
      },

      // ------------------------------------------------------- sample return
      {
        id: 'greet_sample',
        emotion: 'focused',
        text: "You've got it. Don't hand it to me, put it on the tray — my hands are filthy in a specific and useful way at the moment.",
        choices: [
          { id: 'give', text: "[Set the flask down.]", effects: { take: 'well_sample', flag: 'mq.sample.analysed' }, next: 'analysis' },
          { id: 'wait', text: "I'll hold onto it a while.", exit: true },
        ],
      },
      {
        id: 'analysis',
        emotion: 'unsettled',
        text: "…That's not fallout. Fallout is strontium and caesium and a great deal of nothing much. This has strontium, yes, and it also has borate and glycol, and glycol does not occur in a limestone aquifer. It occurs in a coolant loop.",
        choices: [
          {
            id: 'reactor', check: { special: 'intelligence', dc: 7 },
            text: "Somebody drained a reactor's coolant into the rock.",
            success: 'reactor',
          },
          { id: 'what', text: "In English.", next: 'reactor' },
          {
            id: 'sci', check: { skill: 'science', dc: 60, mode: 'gate' },
            text: "Borate carrier means a boiling-water design. That's VAULT-COR's Series Four. There's only one of those in the basin.",
            success: 'reactor_expert',
          },
        ],
      },
      {
        id: 'reactor',
        text: "In English: this didn't fall on us. It was poured. Somebody opened a valve, twenty years ago or last spring, and put a reactor's cooling water into the rock we drink out of. That is a decision. Decisions have paperwork.",
        next: 'reactor_next',
      },
      {
        id: 'reactor_expert',
        text: "You're better company than I deserve. Yes. VAULT-COR ran the pumping station under the old quarry — Sublevel Four, if the signage was ever honest. That's a decision, and decisions have paperwork, and paperwork survives people.",
        effects: { xp: 40, reason: 'identified the coolant signature' },
        next: 'reactor_next',
      },
      {
        id: 'reactor_next',
        onEnter: [{ quest: { advance: 'mq_clean_draw', stage: 'paper_trail' } }, { flag: 'mq.paper_trail' }],
        text: "Relay Station Kilo-9 handled the telemetry for the whole quarry works. If anyone logged the vent, they logged it there. There's a ghoul living in it who used to be its engineer, and he is not fond of visitors, which in my experience means he'll talk for an hour if you let him get it out of his system.",
        choices: [
          { id: 'ok', text: "Kilo-9. I'll go.", next: 'reactor_end' },
          { id: 'ghoul', tag: 'Query', text: "A ghoul ran the station?", next: 'ashe_intro' },
        ],
      },
      {
        id: 'ashe_intro',
        text: "Corwin Ashe ran the station and then went on living in it, which is more loyalty than the company ever showed him. Don't ask him what it was like before the war. He's been asked. Ask him about the equipment — he'll tell you everything else on the way.",
        next: 'reactor_end',
      },
      {
        id: 'reactor_end',
        text: "And take the Rad-X. No, I'm not being generous. If you come back sick I lose two days of dosing keeping you alive, and I don't have two days.",
        effects: { give: { id: 'radx', count: 2 } },
        end: true,
      },

      // --------------------------------------------------- side: eleven doses
      {
        id: 'rationing',
        text: "Short is a kind word. I ration by whether a person can still work, because that is the only rule that doesn't make me choose between two children. If you ever hear me say a dose is 'not indicated', that's the phrase I use so I don't have to say the true one.",
        choices: [
          { id: 'cache', tag: 'Query', text: "Where does resupply come from?", next: 'cache_start' },
          { id: 'back', text: "Understood.", next: 'greet_return' },
        ],
      },
      {
        id: 'cache_start',
        onEnter: [{ quest: { start: 'sq_eleven_doses' } }, { flag: 'sq.doses.started' }],
        text: "It comes from luck. Here's some: a VAULT-COR supply lorry went off the quarry road in '58 and it has been sitting in the gully ever since with its rear doors shut. Hosper Dray sells the location to anyone who'll listen and nobody's gone, because everyone assumes somebody already did.",
        choices: [
          { id: 'go', text: "I'll go.", next: 'cache_go' },
          { id: 'why', tag: 'Query', text: "Why haven't you?", next: 'cache_why' },
        ],
      },
      {
        id: 'cache_why',
        text: "Because if I'm in a gully for two days, the two days happen here without me. That is the entire calculation and I have run it eleven times.",
        next: 'cache_go',
      },
      {
        id: 'cache_go',
        text: "The doors will be seized. Bring a pin or bring a crowbar, and bring the whole crate back, not the interesting half. I've been given the interesting half before.",
        end: true,
      },
      {
        id: 'cache_check',
        text: (ctx) => (ctx.state.countItem('med_cache') > 0
          ? "You're carrying it. I can smell the packing grease from here."
          : "Still in the gully, then. It's not going anywhere. Neither, unfortunately, is the sickness."),
        choices: [
          {
            id: 'hand', text: "[Hand over the cache.]", when: { item: 'med_cache' },
            effects: [{ take: 'med_cache' }, { quest: { complete: 'sq_eleven_doses', outcome: 'delivered' } }],
            next: 'cache_delivered',
          },
          {
            id: 'sold', text: "I sold half of it to Dray.", when: { flag: 'sq.doses.sold' },
            tag: 'Truth', next: 'cache_sold_truth',
          },
          {
            id: 'lie', tag: 'Lie', text: "Half of it was already gone when I got there.",
            when: { flag: 'sq.doses.sold' }, check: { skill: 'speech', dc: 60 },
            success: 'cache_lie_ok', failure: 'cache_lie_bad',
          },
          { id: 'later', text: "Working on it.", exit: true },
        ],
      },
      {
        id: 'cache_delivered',
        emotion: 'quiet',
        text: "Twenty-two doses of Rad-Away. Four of Med-X. A box of sutures still in the paper.\n\n…I'm going to need you to leave now. Not because of anything you've done. I'd just rather do this next part with the door shut.",
        effects: { faction: { settlers: 12 }, xp: 120, reason: 'delivered the medical cache' },
        end: true,
      },
      {
        id: 'cache_sold_truth',
        emotion: 'flat',
        text: "You did. And you told me, which is rarer than the drugs.\n\nI'd have done the same at your age and pretended it was strategy. Give me what's left. I'll get eleven days out of it instead of twenty-two, and I'll be careful about which eleven.",
        effects: [{ take: 'med_cache' }, { faction: { settlers: 4 } }, { quest: { complete: 'sq_eleven_doses', outcome: 'split' } }],
        end: true,
      },
      {
        id: 'cache_lie_ok',
        text: "Scavengers. Of course. Everyone's a scavenger except the one standing in front of me.\n\nGive me the rest.",
        effects: [{ take: 'med_cache' }, { quest: { complete: 'sq_eleven_doses', outcome: 'split' } }],
        end: true,
      },
      {
        id: 'cache_lie_bad',
        emotion: 'cold',
        text: "Hosper Dray came through yesterday with Rad-Away in VAULT-COR foil and a very careful expression.\n\nPut it on the table and go. I'll still use it. That's the part you were counting on, and you were right, and I'd like you out of my clinic.",
        effects: [{ take: 'med_cache' }, { faction: { settlers: -15 }, memory: { burned: 1 } }, { quest: { complete: 'sq_eleven_doses', outcome: 'sold' } }],
        end: true,
      },

      // ------------------------------------------------------------ services
      {
        id: 'heal',
        text: (ctx) => {
          const hp = ctx.state.player.hp / ctx.state.player.maxHp;
          if (hp > 0.94) return "You're intact. Come back when you're not — I'll be here, that's the whole tragedy of the job.";
          return "Sit. Forty caps for the wound, and don't tell me it's just a scratch, I can see the colour of it from here.";
        },
        choices: [
          {
            id: 'pay', text: 'Pay 40 caps.', when: { caps: 40 },
            condition: (ctx) => ctx.state.player.hp < ctx.state.player.maxHp * 0.94,
            effects: [{ caps: -40 }, { heal: 999 }, { notify: 'Doctor Voight patches you up.' }],
            next: 'healed',
          },
          {
            id: 'haggle', tag: 'Barter', text: "Twenty. You'd have done it for free and we both know it.",
            check: { skill: 'barter', dc: 50 },
            condition: (ctx) => ctx.state.player.hp < ctx.state.player.maxHp * 0.94,
            successEffects: [{ caps: -20 }, { heal: 999 }],
            success: 'healed', failure: 'haggle_fail',
          },
          { id: 'no', text: "Never mind.", next: 'greet_return' },
        ],
      },
      { id: 'healed', text: "Done. Try to make it last longer than the last one.", next: 'greet_return' },
      { id: 'haggle_fail', text: "I would have. Now I won't, on principle. Forty.", next: 'heal' },

      // -------------------------------------------------------------- people
      {
        id: 'people',
        text: "Ask. I'm not precious about my opinions, I just don't volunteer them in a town this size.",
        choices: [
          { id: 'kessick', text: 'Mayor Kessick.', next: 'kessick_early' },
          { id: 'mullen', text: 'The woman at the Laundromat.', next: 'p_mullen' },
          { id: 'lark', text: 'The preacher.', next: 'p_lark' },
          { id: 'dray', text: 'Hosper Dray.', next: 'p_dray' },
          { id: 'back', text: "That's all.", next: 'greet_return' },
        ],
      },
      {
        id: 'p_mullen',
        text: "Chart Mullen. She charges a toll to use a road she didn't build, which is the second oldest profession and pays better than the first. She's also the only person who's ever returned a scalpel to me. I've stopped trying to make those two facts agree.",
        next: 'people',
      },
      {
        id: 'p_lark',
        text: "Brother Lark is kind, tireless, and entirely wrong about the nature of the universe. He sat with Ana Petrossian for nine hours when I couldn't. I've decided I don't need him to be right.",
        next: 'people',
      },
      {
        id: 'p_dray',
        text: "Hosper won't say a price out loud. He'll tell you a story about a man who once paid a certain amount for a similar thing, and then he'll look at you until you say the number yourself. It works. I've overpaid him twice knowing exactly how it was being done.",
        next: 'people',
      },

      // --------------------------------------------------------- cistern beat
      {
        id: 'greet_cistern',
        emotion: 'still',
        text: "You have the face of somebody carrying a fact. Put it down before it gets heavy.",
        choices: [
          {
            id: 'tell', tag: 'Truth', text: "Kessick has a second cistern. Clean. He's been dosing the tank to hide the difference.",
            effects: [{ flag: 'mq.told.voight' }, { xp: 60, reason: 'told Voight the truth' }],
            next: 'cistern_told',
          },
          {
            id: 'hold', tag: 'Lie', text: "Nothing. Dead end at the quarry.",
            check: { skill: 'speech', dc: 75 },
            success: 'cistern_hidden', failure: 'cistern_caught',
          },
          { id: 'wait', text: "Not yet.", exit: true },
        ],
      },
      {
        id: 'cistern_told',
        emotion: 'very quiet',
        text: "Six years.\n\nI've been writing 'aetiology unknown' on the same page for six years. He came to my clinic in April and asked, with his hand on my shoulder, whether I thought people were being careless with the run-off.\n\nWhat do you want me to do with this? And I'm asking you honestly, because I don't know, and that is not a sentence I say.",
        choices: [
          { id: 'nothing', text: "Nothing yet. If the town splits before the water's fixed, the water never gets fixed.", effects: { flag: 'mq.voight.patient' }, next: 'cistern_wait' },
          { id: 'tell_town', text: "Tell everyone. Tonight.", effects: { flag: 'mq.voight.loud' }, next: 'cistern_loud' },
          {
            id: 'ask', check: { skill: 'medicine', dc: 55, mode: 'gate' },
            text: "How many of the eleven were his neighbours?",
            success: 'cistern_neighbours',
          },
        ],
      },
      {
        id: 'cistern_neighbours',
        text: "None. Not one. Eleven cases and the entire west row is untouched, and I have been calling that a cluster because the alternative was calling it a policy.",
        effects: { xp: 45, reason: 'read the case map correctly' },
        next: 'cistern_told',
      },
      {
        id: 'cistern_wait',
        text: "Cold. Correct, probably. I'll keep my mouth shut and my ledger open, and when you've finished whatever you're going to finish, I'd like the ledger to still mean something. Go.",
        end: true,
      },
      {
        id: 'cistern_loud',
        text: "Then I'll need you standing next to me, because half of them will decide I've gone mad from the fumes and the other half will decide to go and get him.\n\nCome to the pump house at dusk. Bring whatever it is you've been carrying that makes you walk like that.",
        effects: { flag: 'mq.voight.public' },
        end: true,
      },
      {
        id: 'cistern_hidden',
        text: "Then I'll go back to writing 'aetiology unknown'. It's a very tidy phrase. It fits in the margin.",
        end: true,
      },
      {
        id: 'cistern_caught',
        emotion: 'level',
        text: "You have quarry dust on your boots and you've just told me you didn't get past the gate.\n\nDon't. Whatever it is, you can carry it. I've carried worse. But don't stand in my clinic and do that.",
        effects: { faction: { settlers: -6 }, memory: { burned: 1 } },
        end: true,
      },

      // -------------------------------------------------------------- endings
      {
        id: 'greet_end_capped',
        emotion: 'exhausted',
        text: "Forty-one of us on the Ridge road, and thirty-nine at the other end of it. That's a better ratio than I forecast and I will never say so to anyone but you.\n\nThe well's dead. The water's clean. Those are the same sentence, and I'm still deciding whether I can hold them both.",
        end: true,
      },
      {
        id: 'greet_end_dilute',
        emotion: 'flat',
        text: "The tank reads within tolerance. Kessick had a word engraved on the new pump housing. 'STEWARDSHIP'.\n\nI'm leaving in the spring. Not in protest — I'd like you to be clear on that. I'm leaving because I know what's in it now, and a doctor who knows and pours anyway is a different animal, and I've met that animal and didn't care for it.",
        end: true,
      },
      {
        id: 'greet_end_expose',
        emotion: 'braced',
        text: "Three families gone to the Laundromat, two to the farm, and Ordell in the storm cellar with a broken jaw and the keys still in his pocket, because nobody could agree who should hold them.\n\nIt's honest now. Honest is not the same as better. Ask me again in a year and I'll have an answer — that's not a deflection, that's a schedule.",
        end: true,
      },
    ],

    barks: {
      approach: [
        { when: { notFlag: 'npc.voight.met' }, lines: ["Don't touch that."] },
        { lines: [
          "Hands where I can see them, they're the cleanest part of you.",
          "If you're here to be sick, get in line. If you're here to be useful, get in front of it.",
          "You walk like your left knee's lying to you.",
        ] },
      ],
      idle: [
        { when: { flag: 'mq.started', notFlag: 'mq.sample.analysed' }, lines: [
          "The wellhead. Not the tank. The tank's had a hand in it.",
          "Sample doesn't keep in the sun. Neither do I.",
        ] },
        { lines: [
          "Nine doses. Still nine.",
          "Somebody's boy is coughing in the east row and I'm standing here talking.",
          "Boil it. It won't help, but it'll make you feel like you did something.",
        ] },
      ],
      combat: [
        { lines: [
          "Whoever's shooting — aim at the middle, I'm tired of arms.",
          "Get behind the cistern wall! It's the only honest thing in this town!",
        ] },
      ],
      farewell: [
        { lines: ["Drink less of it than you want to.", "Come back with something I can act on."] },
      ],
    },
  },
};

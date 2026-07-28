/**
 * CHART MULLEN — the Bright Basin Wash-O-Rama, on the quarry road.
 *
 * She took a laundromat, because a laundromat has one door, a concrete floor
 * and a tank on the roof, and because it sits where the road pinches between
 * the cut and the gully. Now she charges to use the road. She is better at
 * this than the job requires and knows it, and the boredom of that is most of
 * her personality. Let her talk long enough and you get her brother.
 */
export const mullen = {
  id: 'mullen',
  name: 'Chart Mullen',
  title: 'Wash-O-Rama · Toll Road',
  faction: 'raiders',
  archetype: 'raider',
  offset: [-19, 0, 15],
  facing: 0.6,
  tint: 0xb0663a,

  tree: {
    entry: 'root',
    greetings: [
      { when: { flag: 'mq.mullen.dead' }, node: 'dead' },
      { when: { flag: 'sq.ambrose.found', notFlag: 'quest.sq_where_ambrose_went.complete' }, node: 'greet_ambrose' },
      { when: { flag: 'sq.toll.settled' }, node: 'greet_paid' },
      { when: { memory: { talks: 1 } }, node: 'greet_return' },
    ],

    nodes: [
      {
        id: 'root',
        emotion: 'bored',
        text: "Road's forty caps. Before you say it: yes, it's a public road. It was public for the eleven years nobody swept the rockfall off it, and it was empty the whole time, so I don't think the public wanted it very much.",
        onEnter: [{ quest: { start: 'sq_the_toll' } }],
        choices: [
          { id: 'pay', tag: 'Barter', text: "[40 caps] Fine.", when: { caps: 40 }, effects: [{ caps: -40 }, { flag: 'sq.toll.settled' }, { give: 'laundromat_token' }, { quest: { complete: 'sq_the_toll', outcome: 'paid' } }], next: 'paid' },
          { id: 'haggle', tag: 'Barter', text: "Twenty, and I don't come back through with company.", check: { skill: 'barter', dc: 45 }, success: 'haggle_ok', failure: 'haggle_no' },
          {
            id: 'model', check: { skill: 'speech', dc: 60 },
            text: "You're taxing traffic on a road nobody uses. You're not running a business, you're running a habit.",
            success: 'model_ok', failure: 'model_no',
          },
          { id: 'intim', tag: 'Intimidate', text: "Or I walk through and you find out what that costs.", check: { skill: 'speech', dc: 75 }, success: 'intim_ok', failure: 'intim_no' },
          { id: 'ask', tag: 'Query', text: "A laundromat.", next: 'why_here' },
          { id: 'go', text: "I'll go around.", next: 'around' },
        ],
      },
      {
        id: 'around',
        text: "There isn't an around. There's the cut, the gully, and eleven feet of standing water with something living in it that I've named but won't describe. Take your time.",
        next: 'root',
      },
      {
        id: 'greet_return',
        text: [
          "Back again. You're either lost or you've decided I'm interesting.",
          "The tally's the same as it was. Nothing here has moved except the light.",
          "Say it fast, I'm counting.",
        ],
        choices: [
          { id: 'toll', text: 'About the toll.', when: { notFlag: 'sq.toll.settled' }, next: 'root' },
          { id: 'why', tag: 'Query', text: 'Why a laundromat?', next: 'why_here', once: true },
          { id: 'crew', text: 'Your crew.', next: 'crew' },
          { id: 'brother', text: "You've mentioned a brother twice now.", when: { memory: { brotherHinted: 1 } }, next: 'ambrose_open' },
          { id: 'water', text: 'The barrels on the roof rack.', when: { flag: 'mq.paper_trail' }, next: 'barrels' },
          { id: 'kessick', text: 'Kettle Spring.', next: 'kessick' },
          { id: 'go', text: 'Nothing.', exit: true },
        ],
      },
      {
        id: 'greet_paid',
        text: "Paid up. Walk where you like. I'd stay off the gully side after dark, and that's not a threat, that's the only free thing I give out.",
        next: 'greet_return',
      },
      {
        id: 'paid',
        text: "Token. Show it to Wicks at the cut so he doesn't do anything enthusiastic. He's new and he's got ideas about how this should look.",
        effects: { faction: { raiders: 4 }, xp: 25, reason: 'settled the toll' },
        end: true,
      },
      {
        id: 'haggle_ok',
        text: "Twenty. Done.\n\nYou didn't argue that the road should be free, which is what everyone argues, and it's a bad argument because I'm the one standing on it. You argued about the number. I like people who argue about the number.",
        effects: [{ caps: -20 }, { flag: 'sq.toll.settled' }, { give: 'laundromat_token' }, { faction: { raiders: 6 } }, { quest: { complete: 'sq_the_toll', outcome: 'paid' } }, { xp: 30, reason: 'haggled the toll' }],
        next: 'paid',
      },
      {
        id: 'haggle_no',
        text: "Forty. It's forty when the sun's up and it's forty when it isn't. The number is the only thing here that's never been sick.",
        next: 'root',
      },
      {
        id: 'model_ok',
        emotion: 'interested',
        text: "…Say that again slower.",
        choices: [
          {
            id: 'push', text: "Six people a week come up this road. You take forty caps and you lose a customer. Meanwhile you're sitting on a roof tank and a filter stack, and everything downhill of you is drinking poison.",
            next: 'model_ok2',
          },
          { id: 'drop', text: "Forget it. Here's forty.", when: { caps: 40 }, effects: [{ caps: -40 }, { flag: 'sq.toll.settled' }, { quest: { complete: 'sq_the_toll', outcome: 'paid' } }], next: 'paid' },
        ],
      },
      {
        id: 'model_ok2',
        emotion: 'thinking',
        text: "Nine a week. You undercounted, and I'll tell you why that matters — it means you guessed, and you still got closer than my own people.\n\nAll right. The road opens. I'll sell water instead of permission, and I'll charge Kettle Spring double because Kettle Spring can afford it and has never once asked what it costs me to be their weather.",
        effects: [
          { flag: 'sq.toll.settled' }, { flag: 'sq.toll.renegotiated' }, { flag: 'mq.mullen.truce' },
          { faction: { raiders: 18 } }, { xp: 90, reason: 'renegotiated the toll road' },
          { quest: { complete: 'sq_the_toll', outcome: 'renegotiated' } },
          { memory: { brotherHinted: 1 } },
        ],
        choices: [
          { id: 'water', tag: 'Query', text: "You already have clean water?", next: 'barrels' },
          { id: 'done', text: "Good doing business.", exit: true },
        ],
      },
      {
        id: 'model_no',
        text: "It's a habit that's put a roof on nine people. Come back when you've got a better habit and a roof.",
        next: 'root',
      },
      {
        id: 'intim_ok',
        emotion: 'flat',
        text: "Huh.\n\nGo on, then. Wicks, put it down. Put it *down*, Wicks.\n\nYou get the road. You don't get to do that twice — not because I'll stop you, but because the second time I'll have thought about it, and I'm worse when I've thought about it.",
        effects: [{ flag: 'sq.toll.settled' }, { faction: { raiders: -12 } }, { xp: 45, reason: 'faced down Chart Mullen' }, { quest: { complete: 'sq_the_toll', outcome: 'muscled' } }],
        end: true,
      },
      {
        id: 'intim_no',
        emotion: 'unimpressed',
        text: "That was a good voice. Really. Whoever taught you that voice did you a disservice, because now you'll use it in front of someone who has a rifle on the dryer line and a sightline down the cut, and she'll be less patient than me.\n\nForty caps.",
        effects: { faction: { raiders: -4 } },
        choices: [
          { id: 'pay', text: "[40 caps]", when: { caps: 40 }, effects: [{ caps: -40 }, { flag: 'sq.toll.settled' }, { quest: { complete: 'sq_the_toll', outcome: 'paid' } }], next: 'paid' },
          { id: 'draw', tag: 'Threaten', text: "[Draw on her.]", next: 'draw' },
          { id: 'back', text: "Another time.", exit: true },
        ],
      },
      {
        id: 'draw',
        emotion: 'very still',
        text: "There it is.\n\nThink about the roof for a second. There's someone on it. There's always someone on it, that's what the roof is *for*.",
        choices: [
          {
            id: 'shoot', check: { skill: 'smallGuns', dc: 40, mode: 'gate' },
            text: "[Fire.]",
            success: 'killed',
          },
          { id: 'stand', text: "[Lower it.]", next: 'stand_down' },
        ],
      },
      {
        id: 'killed',
        emotion: 'none',
        text: "She goes down against the folding counter and takes a stack of somebody's laundry with her, twenty years washed and folded and never collected.\n\nThe roof stays quiet. Whoever was on it has decided this is a different job now.",
        effects: [
          { flag: 'mq.mullen.dead' }, { faction: { raiders: -35, settlers: 5 } },
          { killNpc: 'mullen' },
          { quest: { complete: 'sq_the_toll', outcome: 'blood' } },
          { xp: 70, reason: 'killed Chart Mullen' },
          { notify: 'The Laundromat has lost its lieutenant.' },
        ],
        end: true,
      },
      {
        id: 'stand_down',
        text: "Sensible. Sensible is undervalued.\n\nForty caps. Same as it was before you got dramatic.",
        next: 'root',
      },
      {
        id: 'dead',
        text: "…",
        end: true,
      },

      // ---------------------------------------------------------- her subject
      {
        id: 'why_here',
        emotion: 'dry',
        text: "One door. Concrete floor — you can hose it. Tank on the roof and the pipes still hold pressure. And it sits where the road pinches, so nothing gets past me that I don't watch get past me.\n\nAlso the sign still lights up. Not all of it. It says WASH-O-RAM. I've stopped finding that funny, but I noticed you did.",
        effects: { memory: { brotherHinted: 0 } },
        choices: [
          { id: 'crew', text: "How many of you?", next: 'crew' },
          { id: 'raider', tag: 'Query', text: "Kettle Spring calls you raiders.", next: 'raiders' },
          { id: 'back', text: "Right.", next: 'greet_return' },
        ],
      },
      {
        id: 'crew',
        text: "Nine. Was eleven. Wicks, who is twenty-two and thinks a rifle is a personality. Bell, who does the arithmetic when I'm asleep. Six more who are fine and one who isn't, and I'm not going to explain which because you'd start looking.",
        choices: [
          { id: 'eleven', tag: 'Query', text: "Was eleven.", next: 'was_eleven' },
          { id: 'back', text: "Understood.", next: 'greet_return' },
        ],
      },
      {
        id: 'was_eleven',
        emotion: 'level',
        text: "Was eleven. One left for the coast and I hope she got there. The other went down the quarry stair in February and the stair is still there and he isn't.\n\nDon't do the face. I've had the face.",
        effects: { memory: { brotherHinted: 1 } },
        choices: [
          { id: 'ask', tag: 'Kind', text: "Who was he?", next: 'ambrose_open' },
          { id: 'drop', text: "I won't do the face.", effects: { memory: { warm: 1 } }, next: 'greet_return' },
        ],
      },
      {
        id: 'raiders',
        text: "They do. I've been to Kettle Spring twice and both times somebody offered to pray for me, so I think we're square on insults.\n\nI take forty caps off nine people a week. Ordell Kessick takes a tithe off forty-three people every single day and calls it the draw. One of us has a sign up.",
        next: 'greet_return',
      },
      {
        id: 'kessick',
        emotion: 'sour',
        text: "Kessick cut us off the tank in '75. Said the draw wouldn't stretch. Then he stood in the road and told me, with his hat in his hands, that he was sorry and that I'd understand when I had people of my own to think about.\n\nI had nine people of my own standing behind me at the time. He'd counted them. He does count.",
        choices: [
          { id: 'barrels', tag: 'Query', text: "So where do you get water?", next: 'barrels' },
          { id: 'back', text: "Hm.", next: 'greet_return' },
        ],
      },

      // ------------------------------------------------------- the reversal
      {
        id: 'barrels',
        emotion: 'careful',
        text: "Careful. That's a question with a shape to it.",
        choices: [
          {
            id: 'push', check: { skill: 'speech', dc: 45 },
            text: "You run barrels out at night. I've seen the ruts in the gully track and they only go one way loaded.",
            success: 'barrels_yes', failure: 'barrels_no',
          },
          {
            id: 'perc', check: { special: 'perception', dc: 6 },
            text: "Your rack's cut for four drums and there's grease on three of the mounts. You're running something regular.",
            success: 'barrels_yes',
          },
          { id: 'drop', text: "Forget I asked.", next: 'greet_return' },
        ],
      },
      {
        id: 'barrels_no',
        text: "Then you've seen ruts. The gully's full of ruts. It's a gully.",
        next: 'greet_return',
      },
      {
        id: 'barrels_yes',
        emotion: 'tired',
        text: "Holloway Farm. Six drums a week, filtered off my roof tank, and I take goat cheese for it because the Holloways have never had forty caps in their lives and I'm not going to be the reason they find out.\n\nKettle Spring cut *me* off. And I'm the one running water down the valley. Sit with that a while, it's the only interesting thing about me.",
        effects: [{ flag: 'mq.barrels.known' }, { xp: 60, reason: "learned where Mullen's water goes" }, { faction: { raiders: 8 } }],
        choices: [
          { id: 'why', tag: 'Query', text: "Why the Holloways?", next: 'holloway' },
          {
            id: 'kessick2', text: "Kettle Spring's water is poisoned. That's why they're rationing it.",
            when: { flag: 'mq.sample.analysed' }, next: 'told_poison',
          },
          { id: 'back', text: "That is interesting.", next: 'greet_return' },
        ],
      },
      {
        id: 'holloway',
        text: "Because Nell Holloway pulled my brother out of a thresher when he was nine and didn't send anyone a bill.\n\nThat's the whole ledger. It's a short ledger. I like it that way.",
        effects: { memory: { brotherHinted: 1 } },
        choices: [
          { id: 'ask', tag: 'Kind', text: "Your brother.", next: 'ambrose_open' },
          { id: 'back', text: "Understood.", next: 'greet_return' },
        ],
      },
      {
        id: 'told_poison',
        emotion: 'sharp',
        text: "Poisoned.\n\nSo when Ordell told me the draw wouldn't stretch, the draw was *rotting*, and he'd rather have a raider on his road than a witness in his town.\n\nWhat's in it?",
        choices: [
          { id: 'coolant', text: "Reactor coolant. Someone vented the quarry loop into the aquifer.", effects: [{ flag: 'mq.mullen.knows' }, { faction: { raiders: 10 } }], next: 'told_coolant' },
          { id: 'hold', tag: 'Lie', text: "Runoff. Nothing anyone did on purpose.", check: { skill: 'speech', dc: 60 }, success: 'told_lie', failure: 'told_caught' },
        ],
      },
      {
        id: 'told_coolant',
        text: "The quarry. Sublevel Four.\n\nThen I'd like to revise something I said about my brother. He didn't go down there to loot it. He went down there because I told him the water was going bad and he wanted to be the one who found out why.\n\nI've spent six months being angry with him for being stupid. That's going to take a while to put down.",
        effects: [{ flag: 'sq.ambrose.hook' }, { quest: { start: 'sq_where_ambrose_went' } }],
        next: 'ambrose_open',
      },
      {
        id: 'told_lie',
        text: "Runoff. Sure. Twenty years of runoff that waited until March.\n\nI'll believe it in front of you and stop believing it about an hour after you leave. That's the best offer on the table.",
        next: 'greet_return',
      },
      {
        id: 'told_caught',
        emotion: 'cold',
        text: "You came up the quarry road. You smell like the quarry road. And you're standing in my building telling me the sky did it.\n\nRoad's still open. Our conversation isn't.",
        effects: { faction: { raiders: -10 } },
        end: true,
      },

      // ------------------------------------------------------------- Ambrose
      {
        id: 'ambrose_open',
        emotion: 'flat',
        text: "Ambrose. Two years younger and about nine times more optimistic, which in this valley is a medical condition.\n\nHe went down the quarry stair in February with a lamp, a crowbar and my good coat. The lamp came back. Somebody found it on the third landing, still burning, set down neat on a step like he'd meant to come back for it.",
        choices: [
          {
            id: 'take', text: "I'm going down there anyway. I'll find out.",
            effects: [{ quest: { start: 'sq_where_ambrose_went' } }, { flag: 'sq.ambrose.taken' }],
            next: 'ambrose_take',
          },
          { id: 'hope', tag: 'Kind', text: "Setting the lamp down neatly isn't the act of someone in a panic.", next: 'ambrose_lamp' },
          { id: 'back', text: "I'm sorry.", next: 'ambrose_sorry' },
        ],
      },
      {
        id: 'ambrose_lamp',
        text: "…No. It isn't.\n\nI've turned that over about four hundred times and I never once said it out loud, because saying it out loud makes it a hope, and a hope has to be fed.",
        effects: { memory: { warm: 2 } },
        next: 'ambrose_open',
      },
      {
        id: 'ambrose_sorry',
        text: "Everyone is. It's free, so the supply's excellent.",
        next: 'greet_return',
      },
      {
        id: 'ambrose_take',
        text: "Then take this. It's his tag chain — no, the spare, he had two, he was that sort. If you find him, you'll want something to match against, because I'm told they don't look like much by the end.\n\nAnd don't dress it up for me afterwards. I'll know, and then I'll have two things to get over.",
        effects: [{ give: 'ambrose_tags' }, { flag: 'sq.ambrose.started' }],
        end: true,
      },

      // ----------------------------------------------------- Ambrose returns
      {
        id: 'greet_ambrose',
        emotion: 'braced',
        text: "You've got that walk. Say it standing up, I'd rather be standing up.",
        choices: [
          {
            id: 'truth', tag: 'Truth', text: "He was still down there. He wasn't himself any more. I ended it.",
            when: { flag: 'sq.ambrose.feral_killed' },
            effects: [{ flag: 'sq.ambrose.truth' }, { quest: { complete: 'sq_where_ambrose_went', outcome: 'truth' } }],
            next: 'ambrose_truth',
          },
          {
            id: 'lie', tag: 'Lie', text: "It was quick. The gallery flooded — he wouldn't have known.",
            when: { flag: 'sq.ambrose.found' },
            check: { skill: 'speech', dc: 60 },
            success: 'ambrose_lie_ok', failure: 'ambrose_lie_bad',
          },
          {
            id: 'show', text: "Come and see for yourself. I'm not carrying this for you.",
            when: { flag: 'sq.ambrose.found' },
            effects: [{ flag: 'sq.ambrose.shown' }, { quest: { complete: 'sq_where_ambrose_went', outcome: 'shown' } }],
            next: 'ambrose_shown',
          },
          { id: 'wait', text: "Not yet.", exit: true },
        ],
      },
      {
        id: 'ambrose_truth',
        emotion: 'controlled',
        text: "Right.\n\nRight. Thank you for using a short sentence. Everyone else in my life would have taken four minutes to arrive at it and I'd have had to watch them travel.\n\nDid he know you? At the end?",
        choices: [
          { id: 'no', tag: 'Truth', text: "No. There wasn't anything left in there to know me with.", next: 'ambrose_truth_end' },
          { id: 'maybe', tag: 'Kind', text: "He stopped. Right at the end, he stopped, and then he came on anyway.", next: 'ambrose_truth_end2' },
        ],
      },
      {
        id: 'ambrose_truth_end',
        text: "Good. That's the answer I wanted and I'd have known if you'd given me the other one.\n\nThe road's yours for good. Tell Wicks I said so, he'll want to argue and then he'll look at my face and he won't.",
        effects: [
          { flag: 'mq.mullen.truce' }, { flag: 'sq.toll.settled' }, { faction: { raiders: 25 } },
          { take: 'ambrose_tags' }, { xp: 150, reason: 'told Chart Mullen the truth' },
        ],
        end: true,
      },
      {
        id: 'ambrose_truth_end2',
        emotion: 'unsteady',
        text: "He stopped.\n\nI'm going to keep that. I know exactly what it's worth and I'm going to keep it anyway.\n\nRoad's yours. And if you ever need nine people who owe you something, you know which building has one door.",
        effects: [
          { flag: 'mq.mullen.truce' }, { flag: 'sq.toll.settled' }, { flag: 'mq.mullen.owes' },
          { faction: { raiders: 30 } }, { take: 'ambrose_tags' }, { xp: 175, reason: 'told Chart Mullen the truth, kindly' },
        ],
        end: true,
      },
      {
        id: 'ambrose_lie_ok',
        text: "Quick. All right.\n\nI'll take quick. I've been offered worse and paid more for it.\n\nRoad's yours. Go on.",
        effects: [
          { flag: 'sq.ambrose.lied' }, { flag: 'sq.toll.settled' }, { faction: { raiders: 12 } },
          { take: 'ambrose_tags' }, { quest: { complete: 'sq_where_ambrose_went', outcome: 'lie' } },
          { xp: 90, reason: 'lied to Chart Mullen' },
        ],
        end: true,
      },
      {
        id: 'ambrose_lie_bad',
        emotion: 'quiet fury',
        text: "The gallery's dry. I've had the survey off Dray since March and it's *dry*, and you've just drowned my brother in it to save yourself four minutes.\n\nGet off my road. Keep the tags. I don't want them back through your hands.",
        effects: [
          { flag: 'sq.ambrose.lied' }, { flag: 'mq.mullen.hostileMood' }, { faction: { raiders: -25 } },
          { quest: { complete: 'sq_where_ambrose_went', outcome: 'lie' } },
        ],
        end: true,
      },
      {
        id: 'ambrose_shown',
        emotion: 'set',
        text: "…Bell. Bell, you've got the counter.\n\nI'll want a lamp. Not his. One of ours.\n\nAnd when we come back up, this building is going to be a laundromat again, or a ruin, and I genuinely don't know which yet. Nine people have been waiting for me to run out of reasons to stay. I think I just did.",
        effects: [
          { flag: 'mq.laundromat.disbanded' }, { flag: 'sq.toll.settled' }, { flag: 'mq.mullen.truce' },
          { faction: { raiders: 15 } }, { xp: 160, reason: 'took Chart Mullen to her brother' },
          { notify: 'The Wash-O-Rama crew have gone down the quarry stair.' },
        ],
        end: true,
      },
    ],

    barks: {
      approach: [
        { when: { flag: 'mq.mullen.truce' }, lines: ["Road's yours.", "Anything you need, ask Bell. She's better at needing than I am."] },
        { when: { notFlag: 'sq.toll.settled' }, lines: [
          "Forty caps. It's on the sign. It's been on the sign since spring.",
          "Wicks — hands where he can see them. Both of you.",
          "You can look at the tank all you like. Looking's free.",
        ] },
        { lines: ["Mind the third dryer, it's full of somebody."] },
      ],
      idle: [
        { when: { flag: 'mq.barrels.known' }, lines: [
          "Six drums by Thursday or the Holloways drink the ditch.",
          "Bell, tally the mounts. If it's three again somebody's skimming.",
        ] },
        { lines: [
          "Nine a week. Down from twelve. Nobody wants to know why.",
          "Sign says WASH-O-RAM. Nobody's laughed at it in a year.",
          "Somebody left a load in the third machine in 2059 and I have not touched it.",
        ] },
      ],
      combat: [
        { lines: [
          "Roof! ROOF! That's what it's for!",
          "Cover the cut, not the door — nobody's ever come through the door.",
          "Bell, count them. Then shoot them.",
        ] },
      ],
      farewell: [
        { lines: ["Come back with a number.", "Try not to die on my road. It's paperwork."] },
      ],
    },
  },
};

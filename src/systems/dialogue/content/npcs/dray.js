/**
 * HOSPER DRAY — caravan trader, currently parked on the Kettle Spring apron.
 *
 * He will not say a price. A price said out loud is a price that gets
 * remembered, and remembered prices are how people find out what you're worth
 * and come back for it. So he tells you about a man in Cold Fork who once paid
 * a certain amount for a similar thing, and then he waits, and you say the
 * number yourself, and he looks sad about it.
 *
 * It works. It has worked on everyone in this valley including the doctor.
 */
export const dray = {
  id: 'dray',
  name: 'Hosper Dray',
  title: 'Independent Carriage & Barter',
  faction: 'settlers',
  archetype: 'trader',
  offset: [-8, 0, -17],
  facing: 1.2,
  tint: 0xa8895c,

  tree: {
    entry: 'root',
    greetings: [
      { when: { flag: 'dray.burned' }, node: 'greet_burned' },
      { when: { memory: { talks: 2 } }, node: 'greet_known' },
      { when: { memory: { talks: 1 } }, node: 'greet_return' },
    ],

    nodes: [
      {
        id: 'root',
        emotion: 'watchful',
        text: "Don't stand in the light like that, you're making a shape on the canvas and a shape on the canvas is a thing anyone up the ridge can count.\n\nThere. Better. What is it you're after — and I'd take it as a kindness if you didn't say the word for it too loudly.",
        choices: [
          { id: 'buy', text: "What are you carrying?", next: 'stock' },
          { id: 'name', tag: 'Query', text: "Why the whispering?", next: 'whisper' },
          { id: 'info', text: "Information, if you sell it.", next: 'info' },
          { id: 'go', text: "Nothing yet.", exit: true },
        ],
      },
      {
        id: 'greet_return',
        text: [
          "You came back. People who come back are either good customers or the other thing, and I've never worked out how to tell in advance, so I'll be pleasant and keep the crate shut.",
          "Step round the wheel. Not that side — that side's where the light falls.",
        ],
        next: 'root_topics',
      },
      {
        id: 'greet_known',
        text: "Ah. Now, I have a rule about people I've seen three times, and the rule is that I stop pretending the good crate isn't under the tarp. Don't make me regret the rule. I've made rules before.",
        effects: { flag: 'dray.trusted' },
        next: 'root_topics',
      },
      {
        id: 'greet_burned',
        emotion: 'cold',
        text: "No. I'll tell you what I've got: I've got the wheel between us and a very good memory. Go and be interesting somewhere else.",
        end: true,
      },
      {
        id: 'root_topics',
        text: "Well?",
        choices: [
          { id: 'buy', text: "Show me the crate.", next: 'stock' },
          { id: 'info', text: "Information.", next: 'info' },
          { id: 'cache', text: "The lorry in the gully.", when: { flag: 'sq.doses.started' }, next: 'lorry' },
          { id: 'sell', text: "I've got things to move.", when: { item: 'med_cache' }, next: 'sell_cache' },
          { id: 'go', text: "Later.", exit: true },
        ],
      },
      {
        id: 'whisper',
        text: "Because a price said out loud is a price that's been *heard*. And once it's been heard it belongs to whoever heard it, and they carry it up the road, and eight weeks later a man you've never met knows exactly what you're worth and exactly when your route brings you past the cut.\n\nThat is not superstition. I have been robbed twice and both times by a number.",
        choices: [
          { id: 'sym', tag: 'Kind', text: "That's a lot of care to take over caps.", next: 'care' },
          { id: 'silly', text: "It's superstition.", next: 'silly' },
        ],
      },
      {
        id: 'care',
        text: "It's a lot of care to take over *staying*. The caps are just how staying is measured.\n\n…You're the first person in a year to hear the difference. I'm going to be careful with you now, and I want you to understand that when I say careful I mean generous, and when I say generous I mean I'll still be watching your hands.",
        effects: { memory: { warm: 1 }, flag: 'dray.warm' },
        next: 'root_topics',
      },
      {
        id: 'silly',
        text: "Yes. And the man in Cold Fork thought so too, and he had a lovely voice, and he used it to say 'two hundred' in a bar.\n\nI carried what was left of his stock for a season out of respect. It sold very well.",
        next: 'root_topics',
      },

      // -------------------------------------------------------------- trade
      {
        id: 'stock',
        emotion: 'appraising',
        text: (ctx) => (ctx.state.hasFlag('dray.trusted')
          ? "Good crate. Rectifier valve, still in its sleeve. Bobby pins, forty of them, from a beauty parlour that never opened. Rad-Away, and I'd rather not discuss the foil it's in. And a bottle of ATOM-COLA that is warm, flat, and the most expensive thing I own."
          : "Bobby pins. Jerky, and it's honest jerky, which is rarer than honest anything. A bottle of ATOM-COLA. And there's a thing in the sleeve there that I'll show you when I know you better."),
        choices: [
          { id: 'pins', text: "Bobby pins.", next: 'pins' },
          { id: 'tube', text: "The valve in the sleeve.", when: { flag: 'dray.trusted' }, next: 'tube' },
          { id: 'tube2', text: "I need a 5U4-G rectifier tube.", when: { flag: 'sq.broadcast.accepted', notFlag: 'dray.trusted' }, next: 'tube_early' },
          { id: 'cola', text: "The cola.", next: 'cola' },
          { id: 'back', text: "Nothing today.", next: 'root_topics' },
        ],
      },
      {
        id: 'pins',
        text: "Now. There was a woman in Ferrous Bend who bought pins off me by the dozen, and she said to me, Hosper, she said, a dozen pins is a dozen doors, and she paid what she thought a dozen doors was worth.\n\nAnd she went away very pleased. Which tells you she paid too much, but she never knew it, and that's a kind of gift too.",
        choices: [
          { id: 'p30', tag: 'Barter', text: "Thirty caps for a dozen.", when: { caps: 30 }, effects: [{ caps: -30 }, { give: { id: 'bobbypin', count: 12 } }], next: 'sold' },
          { id: 'p15', tag: 'Barter', text: "Fifteen. A dozen doors that mostly open onto cupboards.", when: { caps: 15 }, check: { skill: 'barter', dc: 45 }, successEffects: [{ caps: -15 }, { give: { id: 'bobbypin', count: 12 } }], success: 'sold', failure: 'haggle_fail' },
          { id: 'back', text: "Not today.", next: 'stock' },
        ],
      },
      {
        id: 'tube',
        text: "Ah. The sleeve.\n\nThere was a man in Cold Fork with a radio the size of a wardrobe and one valve short of a hobby, and he came to me with his hat off. Actually off, in his hands, like a photograph. And he said a number, and the number was so large that I said no, because a man who says that number is a man who'll be sorry by Thursday.\n\nHe found me on Thursday and said it again.",
        choices: [
          { id: 't250', text: "Two hundred and fifty.", when: { caps: 250 }, effects: [{ caps: -250 }, { give: 'vacuum_tube' }, { xp: 15, reason: 'bought the tube' }], next: 'sold_tube' },
          { id: 't120', tag: 'Barter', text: "One hundred and twenty, and I'll tell you who wants it and why, which is worth more to you than the difference.", when: { caps: 120 }, check: { skill: 'barter', dc: 55 }, successEffects: [{ caps: -120 }, { give: 'vacuum_tube' }, { xp: 40, reason: 'out-traded Hosper Dray' }], success: 'sold_tube', failure: 'haggle_fail' },
          { id: 'steal', tag: 'Intimidate', text: "Or I take it and you tell a story about me.", check: { skill: 'speech', dc: 75 }, success: 'muscled', failure: 'muscle_fail' },
          { id: 'back', text: "I'll come back with caps.", next: 'stock' },
        ],
      },
      {
        id: 'tube_early',
        text: "A five-you-four-what?\n\n…No. I don't have one. I've never had one. Ask me again when I've seen your face a few more times and my memory may improve — memory's like that, it responds to familiarity.",
        next: 'stock',
      },
      {
        id: 'cola',
        text: "That bottle came out of a vending machine in a school gymnasium and I would rather not tell you what else was in the gymnasium.\n\nIt's warm. It's flat. It tastes of tin and it will not do you a single unit of good. A man in Ferrous Bend gave me a working watch for one of these and cried.",
        choices: [
          { id: 'buy', text: "Eighty caps.", when: { caps: 80 }, effects: [{ caps: -80 }, { give: 'atom_cola' }], next: 'sold' },
          { id: 'no', text: "It's a warm bottle of tin.", next: 'stock' },
        ],
      },
      { id: 'sold', text: "Pleasure. Don't tell anyone what you paid. Tell them you were robbed — it protects us both.", next: 'root_topics' },
      {
        id: 'sold_tube',
        text: "Take it in the sleeve. Don't shake it. And when the man with the mast asks who sold it to you, say a caravan. Not my caravan. A caravan.",
        next: 'root_topics',
      },
      { id: 'haggle_fail', text: "…No. No, that's the number a person says when they've decided the story was the whole transaction. The story is *never* the whole transaction.", next: 'stock' },
      {
        id: 'muscled',
        text: "…Take it. Take it, and I'll tell everyone from here to Ferrous Bend that you took it, and in four months you'll find that nobody unloads a crate in front of you any more.\n\nThat's not a threat. That's just how the road remembers.",
        effects: [{ give: 'vacuum_tube' }, { flag: 'dray.burned' }, { faction: { settlers: -10 } }],
        end: true,
      },
      {
        id: 'muscle_fail',
        emotion: 'flat',
        text: "There's a scattergun under the running board and it's been there since Cold Fork.\n\nStep back into the light. Yes — the shape on the canvas. Let's both be countable for a minute.",
        effects: { faction: { settlers: -4 } },
        end: true,
      },

      // --------------------------------------------------------- information
      {
        id: 'info',
        text: "I sell it the same way I sell everything, which is to say I'll tell you a story and you'll decide what a story's worth. Pick a subject and don't pick it too loudly.",
        choices: [
          { id: 'lorry', text: "Wrecks on the quarry road.", next: 'lorry' },
          { id: 'quarry', text: "The quarry works.", next: 'q_quarry' },
          { id: 'kessick', text: "Mayor Kessick.", next: 'q_kessick' },
          { id: 'mullen', text: "The Laundromat.", next: 'q_mullen' },
          { id: 'lark', text: "The preacher on the drive-in screen.", next: 'q_lark' },
          { id: 'back', text: "Enough.", next: 'root_topics' },
        ],
      },
      {
        id: 'lorry',
        text: "A VAULT-COR lorry went off the shoulder in '58, and it's sat in the gully ever since with its rear doors shut, which is the whole point of the story. Doors shut means nobody's been in. Nobody's been in because everybody assumes somebody has.\n\nI've told six people. Six. They all agreed it was fascinating and then they all went home.",
        effects: [{ flag: 'sq.doses.location' }, { xp: 15, reason: 'located the supply lorry' }],
        choices: [
          { id: 'where', text: "Where in the gully?", next: 'lorry_where' },
          { id: 'back', text: "Interesting.", next: 'info' },
        ],
      },
      {
        id: 'lorry_where',
        text: "Below the second cut, where the culvert comes out. You'll smell it before you see it and the smell is not what you're afraid it is, it's diesel and twenty years of standing water.\n\nDoors are seized. Bring a pin or bring somebody strong.",
        effects: { flag: 'sq.doses.directions' },
        next: 'info',
      },
      {
        id: 'q_quarry',
        text: "I don't go up there and I'll tell you why with a number, which you'll notice is unusual for me: four. Four people I've sold lamp oil to have gone up that road since the winter and none of them have bought lamp oil since.\n\nThat's not a ghost story. That's a customer list.",
        next: 'info',
      },
      {
        id: 'q_kessick',
        emotion: 'careful',
        text: "Ordell Kessick buys nothing. Twenty years on this route and that man has never bought a thing off me, not a filter, not a tablet, not a bottle of water when the tank was low and everyone else was queuing.\n\nA man who buys nothing either has nothing or has everything. He wears a clean collar.",
        effects: { flag: 'dray.kessick.hint' },
        choices: [
          { id: 'push', tag: 'Barter', text: "You've been sitting on that observation for a while. Sell it to me properly.", check: { skill: 'barter', dc: 55 }, success: 'q_kessick2', failure: 'info' },
          { id: 'back', text: "Hm.", next: 'info' },
        ],
      },
      {
        id: 'q_kessick2',
        text: "Two winters back the tank iced and the whole town was on rationed cups. I sold forty-one people water at a price I am not proud of.\n\nForty-one. Out of forty-three. The doctor wouldn't buy, because the doctor is the doctor. And Ordell Kessick didn't buy, and Ordell Kessick was not thirsty.",
        effects: [{ flag: 'mq.kessick.suspect' }, { xp: 45, reason: "bought Dray's best observation" }],
        next: 'info',
      },
      {
        id: 'q_mullen',
        text: "Chart Mullen has never once tried to rob me, which after twenty years on this road makes her the most trustworthy person in the basin, and I'm aware of how that sounds.\n\nShe buys filter media. Every month, more than nine people could possibly drink. I have never asked why. That's the arrangement.",
        effects: { flag: 'dray.mullen.hint' },
        next: 'info',
      },
      {
        id: 'q_lark',
        text: "Brother Lark preaches off the back of a drive-in screen to about eleven people and a dog, and I have sold him exactly one thing in six years: a tin of paint.\n\nHe painted the whole screen white with it. Took him a fortnight. He said a thing you preach in front of should be blank, or people will look at the picture.",
        next: 'info',
      },

      // ----------------------------------------------------------- sell cache
      {
        id: 'sell_cache',
        emotion: 'very interested',
        text: "…That foil. Don't hold it up.\n\nPut it down, put your hand over it, and let me tell you about a man in Ferrous Bend who once came to me with VAULT-COR foil and a doctor's name on his mind, and how the conversation went for both of us.",
        choices: [
          {
            id: 'sell', tag: 'Barter', text: "Half the crate. Say a number.",
            check: { skill: 'barter', dc: 45 },
            successEffects: [{ caps: 340 }, { flag: 'sq.doses.sold' }, { xp: 35, reason: 'sold half the cache' }],
            failureEffects: [{ caps: 180 }, { flag: 'sq.doses.sold' }],
            success: 'sold_half', failure: 'sold_half_low',
          },
          { id: 'no', text: "It's not for sale. It's for the clinic.", effects: { faction: { settlers: 3 } }, next: 'kept' },
        ],
      },
      {
        id: 'sold_half',
        text: "Three hundred and forty. Said quietly, and I'd like it forgotten by the time you reach the road.\n\nAnd — this is free — the doctor will find out. She always finds out. Decide now what you're going to say to her, because deciding it in front of her is where people come unstuck.",
        next: 'root_topics',
      },
      {
        id: 'sold_half_low',
        text: "One hundred and eighty. You said the number first and you said it too fast.\n\nDon't sulk. Everybody says it too fast the first time.",
        next: 'root_topics',
      },
      {
        id: 'kept',
        text: "Good. Not good for me. Good.\n\nGo on, before I make you an offer I'd enjoy.",
        next: 'root_topics',
      },
    ],

    barks: {
      approach: [
        { lines: [
          "Out of the light, out of the light — you're making a shape.",
          "Hands where the canvas can't see them.",
          "Don't say what you want. Point at it.",
        ] },
      ],
      idle: [
        { lines: [
          "Forty pins, twelve tins, one bottle. Forty pins, twelve tins, one bottle.",
          "There was a man in Cold Fork. There's always a man in Cold Fork.",
          "Brahmin's off her feed. She knows something, or she's a brahmin.",
        ] },
      ],
      combat: [
        { lines: ["Under the wagon! Under it, not behind it, behind it is where the holes go!", "Nothing here is worth this! Nothing! I'll itemise it!"] },
      ],
      farewell: [
        { lines: ["Tell them you were robbed.", "If anyone asks, we discussed the weather at length."] },
      ],
    },
  },
};

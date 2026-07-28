/**
 * BROTHER SIMEON LARK — Church of the Second Flash, preaching off the back of
 * a drive-in screen he painted white with a single tin of borrowed paint.
 *
 * Gentle, tireless, certain, and theologically inventive in the specific way
 * of a man who worked out a whole cosmology alone. His doctrine is built on
 * one observed fact — that the flash printed shadows onto walls — and he has
 * reasoned outward from it with real rigour and no supervision.
 *
 * He is not a joke and he is not a villain. He sat with a dying woman for nine
 * hours when the doctor couldn't.
 */
export const lark = {
  id: 'lark',
  name: 'Brother Simeon Lark',
  title: 'Church of the Second Flash',
  faction: 'settlers',
  archetype: 'settler',
  offset: [14, 0, 21],
  facing: 4.1,
  tint: 0xd9d2be,

  tree: {
    entry: 'root',
    greetings: [
      { when: { flag: 'mq.end.capped' }, node: 'greet_end_capped' },
      { when: { flag: 'lark.doubt' }, node: 'greet_doubt' },
      { when: { memory: { talks: 1 } }, node: 'greet_return' },
    ],

    nodes: [
      {
        id: 'root',
        emotion: 'welcoming',
        text: "Stand anywhere you like. There's no front here — I painted the screen white so there'd be nothing to look at, and people still arrange themselves in rows. Twenty years and the rows come back on their own.",
        choices: [
          { id: 'faith', tag: 'Query', text: "What is it you preach?", next: 'doctrine' },
          { id: 'screen', text: "You painted a drive-in screen.", next: 'screen' },
          { id: 'scoff', text: "You're preaching about the bomb.", next: 'scoff' },
          { id: 'go', text: "I'll leave you to it.", exit: true },
        ],
      },
      {
        id: 'greet_return',
        text: [
          "Come in out of the wind. The wind here has opinions.",
          "You're back. Nobody comes back twice by accident, whatever they tell themselves.",
          "Sit. Or don't — I've long since stopped believing that posture is doctrine.",
        ],
        next: 'topics',
      },
      {
        id: 'topics',
        text: "What's on you?",
        choices: [
          { id: 'faith', text: "Your faith.", next: 'doctrine' },
          { id: 'flock', text: "Your congregation.", next: 'flock' },
          { id: 'rads', text: "I'm carrying rads.", when: { rads: 150 }, next: 'rads' },
          { id: 'water', text: "The town's water.", when: { flag: 'mq.started' }, next: 'water' },
          { id: 'road', text: "If Kettle Spring had to move, could it?", when: { flag: 'mq.cistern.known' }, next: 'road' },
          { id: 'doubt', text: "Do you ever doubt any of it?", next: 'doubt' },
          { id: 'go', text: "Nothing.", exit: true },
        ],
      },
      {
        id: 'screen',
        text: "A tin of white and a fortnight. Hosper Dray sold it to me and told me a long story about a man in Cold Fork, and at the end of the story I paid him rather more than paint is worth, and I've never resented it because the story was excellent.\n\nA thing you preach in front of should be blank. Otherwise people look at the picture. They always look at the picture.",
        next: 'topics',
      },
      {
        id: 'doctrine',
        emotion: 'calm',
        text: "That the bomb was not the end of the world. It was the world's confession.\n\nEverything that was hidden was made to stand out in one instant. A man's shadow was printed on a wall because for a moment the light went through everything that wasn't him. That is not destruction. That is disclosure. The world had been carrying something for a very long time and it finally said it.",
        choices: [
          { id: 'second', tag: 'Query', text: "Then what's the Second Flash?", next: 'second' },
          {
            id: 'push', check: { skill: 'speech', dc: 45 },
            text: "That's a very tidy reading of an event that killed everyone you knew.",
            success: 'push_ok', failure: 'push_no',
          },
          { id: 'back', text: "Go on.", next: 'second' },
        ],
      },
      {
        id: 'second',
        text: "The first flash showed what we were. The second will show what we did about it.\n\nI don't expect it in my lifetime. I don't expect it to be light, either — I used to, when I was young and literal. Now I think it's more likely to be a Tuesday on which everyone happens to tell the truth, and nobody notices it happening, and then afterwards things are different.\n\nI'd rather be wrong about the mechanism than idle about the preparation.",
        choices: [
          { id: 'prep', tag: 'Query', text: "What's the preparation?", next: 'prep' },
          { id: 'back', text: "Hm.", next: 'topics' },
        ],
      },
      {
        id: 'prep',
        text: "Say the true thing while it's still expensive. That's it. That's the whole rite.\n\nThere's no fasting, no water, no hours. I tried hours, early on, because I thought a faith needed furniture. Eleven people came for the hours and four stayed for the rest and I decided the furniture was costing me seven.",
        effects: { give: 'church_pamphlet', xp: 20, reason: 'heard the whole doctrine' },
        next: 'topics',
      },
      {
        id: 'push_ok',
        emotion: 'unoffended',
        text: "It is tidy. I've heard how tidy it is in my own mouth and I've had to sit with that.\n\nI'll tell you the honest shape of it: I built this in a culvert over four months with a broken collarbone and no company, and a thing built alone comes out tidy, because there's nobody there to make it awkward. I've spent nineteen years trying to make it awkward again. I'm not finished.",
        effects: { memory: { warm: 2 }, xp: 35, reason: 'pressed a preacher honestly' },
        next: 'topics',
      },
      {
        id: 'push_no',
        text: "It is. And you'd be surprised how rarely anybody says so out loud, and how much I'd welcome it if they did.\n\nNot today, though. Today the wind's up and I've got eleven people coming at four.",
        next: 'topics',
      },
      {
        id: 'scoff',
        text: "I'm preaching about what came after, which is a different subject and much harder to sell.\n\nYou can stay for it or you can go, and either way I'd like you to eat something first. There's flatbread and there's a paste I've stopped describing.",
        choices: [
          { id: 'eat', tag: 'Kind', text: "I'll eat.", effects: [{ give: 'brahmin_jerky' }, { heal: 15 }, { memory: { warm: 1 } }], next: 'topics' },
          { id: 'stay', text: "I'll stay for it.", next: 'doctrine' },
        ],
      },
      {
        id: 'flock',
        text: "Eleven, and a dog that belongs to nobody and attends without fail.\n\nAna Petrossian used to make twelve. She died in March and I sat with her for nine hours, because Ilsa Voight had four other people to keep and only one pair of hands, and there is no doctrine in that, that is just arithmetic and somebody had to be the one who wasn't needed elsewhere.",
        choices: [
          { id: 'ana', tag: 'Kind', text: "Nine hours is a long time to be the one who isn't needed elsewhere.", next: 'ana' },
          { id: 'back', text: "I'm sorry.", next: 'topics' },
        ],
      },
      {
        id: 'ana',
        emotion: 'plain',
        text: "It's the job. It's most of the job, in fact — the preaching is about an hour a week and the rest is sitting.\n\nShe asked me, near the end, whether the water had done it. I said I didn't know. That was true, and I have thought about it every day since, and if it turns out somebody *did* know, I would like a word with them and I would like it to be a very quiet one.",
        effects: { flag: 'lark.ana' },
        next: 'topics',
      },
      {
        id: 'rads',
        text: "Sit under the screen. It won't help, and I'd rather you knew that from me than found it out later.\n\nWhat will help is this — Ana left me a case of Rad-Away and instructions about who should have it, and her instructions were 'whoever's standing up'. You're standing up.",
        choices: [
          { id: 'take', text: "[Take a dose.]", effects: [{ give: 'radaway' }, { flag: 'lark.gift' }], next: 'rads_taken' },
          { id: 'refuse', tag: 'Kind', text: "Give it to somebody in the east row.", effects: [{ faction: { settlers: 8 } }, { memory: { warm: 2 } }, { xp: 40, reason: 'refused a dose' }], next: 'rads_refused' },
        ],
      },
      { id: 'rads_taken', text: "Go on, then. Standing up is the only qualification and you keep meeting it.", end: true },
      { id: 'rads_refused', text: "…I'll do that. And I'll tell them who it came from, because you didn't ask me not to and I've decided that's a loophole I'm allowed.", end: true },
      {
        id: 'water',
        emotion: 'troubled',
        text: "I've buried four this year and I have preached that grief is disclosure over all four of them, and on the fourth I heard myself do it.\n\nIf the water is doing this, then somebody or something is doing this, and 'disclosure' becomes a very comfortable word to be standing behind. I'd like to stop standing behind it. Find out what it is. I'll say it out loud from the screen, whatever it is, on the day you tell me.",
        effects: { flag: 'lark.pledge' },
        next: 'topics',
      },
      {
        id: 'road',
        emotion: 'thoughtful',
        text: "Could it move? Yes. It would cost.\n\nThe Ridge road is nine days on foot to the Ferrous Bend cisterns. Forty-three people, eleven of them sick, four of them under six. I've walked it. I'd put the number that arrive at somewhere between thirty and thirty-eight and I would not gamble on which end.\n\nAnd I would go. If it came to it, I'd go at the front, because the front is where the person who told them to walk should be.",
        effects: [{ flag: 'lark.road' }, { xp: 40, reason: 'costed the Ridge road' }],
        choices: [
          { id: 'ask', tag: 'Query', text: "Thirty to thirty-eight. You've done that arithmetic before today.", next: 'road2' },
          { id: 'back', text: "I'll remember that.", next: 'topics' },
        ],
      },
      {
        id: 'road2',
        text: "Every night since the second funeral.\n\nI've also done the other arithmetic — the one where we stay, and it's five a year, and in nine years it's forty-five, which is more than there are. I don't preach that one. I've not found a way to say it that doesn't sound like a threat.",
        effects: { flag: 'lark.arithmetic' },
        next: 'topics',
      },
      {
        id: 'doubt',
        emotion: 'open',
        text: "Constantly. It's not a crisis, it's a climate.\n\nThe thing I doubt most isn't whether I'm right. It's whether being right would be any use. Ana died asking me a factual question and I gave her a beautiful answer, and I have come to think that a beautiful answer to a factual question is a species of theft.",
        effects: { flag: 'lark.doubt' },
        choices: [
          { id: 'kind', tag: 'Kind', text: "You stayed nine hours. That wasn't theft.", effects: { memory: { warm: 2 } }, next: 'doubt_kind' },
          { id: 'hard', text: "It is. And you'll do it again.", next: 'doubt_hard' },
        ],
      },
      {
        id: 'doubt_kind',
        text: "…Thank you. I'm going to take that, and I'm going to be aware, for about a week, that I asked for it.\n\nGo on. The wind's dropping and that means the eleven will be along.",
        end: true,
      },
      {
        id: 'doubt_hard',
        text: "Yes. Almost certainly.\n\nThat's the most useful thing anyone's said to me since the collarbone. I'd shake your hand but I've been at the paste.",
        effects: { xp: 30, reason: 'told a preacher the truth' },
        end: true,
      },
      {
        id: 'greet_doubt',
        text: "You. Good.\n\nI've been turning our last conversation over and it's been very inconvenient, which I've decided means it was worth having.",
        next: 'topics',
      },
      {
        id: 'greet_end_capped',
        emotion: 'weathered',
        text: "Nine days, and I walked at the front, and I was wrong about the number in the direction I could stand to be wrong about.\n\nI said the true thing from the screen the night before we left, and it was expensive, and about a third of them have not spoken to me since. That's the rite working. It's a poor advertisement for it.",
        end: true,
      },
    ],

    barks: {
      approach: [
        { lines: [
          "There's flatbread. There's also a paste, and I've stopped describing it.",
          "No rows. Stand where you like. — They always make rows.",
          "You've walked a long way on that leg.",
        ] },
      ],
      idle: [
        { lines: [
          "The first flash showed what we were.",
          "Say the true thing while it's still expensive. That's the whole rite.",
          "Eleven at four. Same eleven. Same four.",
          "The dog belongs to nobody and attends without fail.",
        ] },
      ],
      combat: [
        { lines: ["Behind the screen! It's plywood, but it's honest plywood!", "Nobody has to be shown anything today! Nobody!"] },
      ],
      farewell: [
        { lines: ["Eat before you go.", "Come back and be inconvenient."] },
      ],
    },
  },
};

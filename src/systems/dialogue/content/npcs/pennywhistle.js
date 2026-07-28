/**
 * MR. PENNYWHISTLE — General Atomic Domestic Model 7, Sublevel Four.
 *
 * Still in service to the Ashcroft family: site manager, wife, two children,
 * one house with a porch built four hundred feet underground because the
 * company thought a porch would help.
 *
 * The technique here is restraint. He never says anyone is dead. He says the
 * asparagus is disappointing, that Master Peter is late again, that he has had
 * to reduce the covers from five to four to three, and that he would be
 * grateful if you did not go into the sun room.
 */
export const pennywhistle = {
  id: 'pennywhistle',
  name: 'Mr. Pennywhistle',
  title: 'General Atomic Domestic · Model 7',
  faction: 'robots',
  archetype: 'butler',
  offset: [-26, 0, -30],
  facing: 5.2,
  tint: 0xd8c9a0,
  /** He is a metre and a half across with the tray out. Stand further back. */
  frame: { fov: 54, distance: 3.35 },

  tree: {
    entry: 'root',
    greetings: [
      { when: { flag: 'sq.dinner.shutdown' }, node: 'dead' },
      { when: { flag: 'sq.dinner.repurposed' }, node: 'greet_repurposed' },
      { when: { flag: 'sq.dinner.guest' }, node: 'greet_guest' },
      { when: { memory: { talks: 1 } }, node: 'greet_return' },
    ],

    nodes: [
      {
        id: 'root',
        emotion: 'delighted',
        text: "Oh — good afternoon! Good *afternoon*. You'll want to come through, the hall's a shocking temperature and I've been meaning to speak to Mr. Ashcroft about the vent since Thursday.\n\nWill you be dining? I ask because of the covers. I do like to know about the covers.",
        onEnter: [{ quest: { start: 'sq_dinner_service' } }],
        choices: [
          { id: 'yes', tag: 'Kind', text: "I'd be glad to. Thank you.", next: 'covers' },
          { id: 'who', tag: 'Query', text: "Who else is dining?", next: 'family' },
          { id: 'blunt', text: "There's nobody here. There hasn't been for twenty years.", next: 'blunt' },
          { id: 'look', text: "[Look at the table.]", next: 'table' },
        ],
      },
      {
        id: 'greet_return',
        text: [
          "Back again! And in good time — I've held the soup, which is a small heroism nobody will ever thank me for.",
          "Ah. You'll forgive the light; there's a fault on the sublevel ring main and I have written to them about it.",
          "Good afternoon. The asparagus is disappointing again. I've stopped apologising and started editorialising.",
        ],
        next: 'topics',
      },
      {
        id: 'topics',
        text: "What can I do for you?",
        choices: [
          { id: 'family', text: "The family.", next: 'family' },
          { id: 'table', text: "The table.", next: 'table' },
          { id: 'house', text: "The house.", next: 'house' },
          { id: 'gallery', text: "I need into the pump gallery.", next: 'gallery' },
          { id: 'blunt', text: "Mr. Pennywhistle. Nobody is coming to dinner.", next: 'blunt' },
          { id: 'go', text: "Nothing at present.", exit: true },
        ],
      },

      // --------------------------------------------------------- the covers
      {
        id: 'covers',
        emotion: 'pleased',
        text: "Splendid. That makes four — which is very nearly the old number and I shall enjoy setting it.\n\nWe were five. We are generally four now. On Sundays I lay five, because Sunday is when Master Peter comes down from the surface and Sunday ought to be optimistic.",
        choices: [
          { id: 'peter', tag: 'Query', text: "Master Peter comes down on Sundays?", next: 'peter' },
          { id: 'five', text: "Generally four.", next: 'four' },
          { id: 'table', text: "[Look at the table.]", next: 'table' },
        ],
      },
      {
        id: 'four',
        text: "Yes. I reduced the covers in the spring of '78 after a period of consultation with myself, and again in '81, and I confess I did not enjoy either occasion.\n\nOne does not like to *presume* about a cover. A cover laid is an expectation. A cover withdrawn is — well. It's a decision, isn't it, and decisions are properly the family's.",
        effects: { flag: 'penny.covers' },
        next: 'topics',
      },
      {
        id: 'peter',
        text: "Every Sunday without fail, sir, and he is late every Sunday without fail, and the two facts have coexisted in this household for a very long time.\n\nHe likes the crusts left on. He is fourteen and he has opinions.",
        choices: [
          { id: 'sunday', tag: 'Query', text: "When was the last Sunday he came?", next: 'last_sunday' },
          { id: 'back', text: "I'll be careful with the crusts.", next: 'topics' },
        ],
      },
      {
        id: 'last_sunday',
        emotion: 'processing',
        text: "…That is a very good question and I find I have the answer to hand, which is unusual, because I do not ordinarily index by disappointment.\n\nThe twenty-third of October, 2077. He had a comic and wet shoes and he did not take his coat off, which I mentioned at the time.",
        effects: [{ flag: 'penny.sunday' }, { xp: 25, reason: 'asked the right question gently' }],
        choices: [
          { id: 'gentle', tag: 'Kind', text: "That's a long while to hold a Sunday open.", next: 'gentle' },
          { id: 'press', text: "That was twenty years ago.", next: 'blunt' },
          { id: 'leave', text: "[Say nothing.]", next: 'topics' },
        ],
      },
      {
        id: 'gentle',
        text: "It is the correct interval, sir. I have checked it against the ring main clock, which is the only clock in this house I would trust with anything.\n\nWould you care to sit? I find the conversation goes better when people sit. Standing guests are transitional, and I have had a great deal of transitional.",
        effects: { memory: { warm: 2 } },
        next: 'topics',
      },
      {
        id: 'table',
        emotion: 'proud',
        text: "Laid for four, sir. Bone-handled service — it was Mrs. Ashcroft's mother's and it does not care for the damp.\n\nThe soup is a reconstitution. The asparagus is a memory of asparagus. The wine is genuine, and it is the only genuine thing on the table, and I do not think anybody should be told that.",
        choices: [
          { id: 'dust', text: "The plates are under twenty years of dust.", next: 'dust' },
          { id: 'family', text: "Where is everyone?", next: 'family' },
          { id: 'back', text: "It's a handsome table.", effects: { memory: { warm: 1 } }, next: 'topics' },
        ],
      },
      {
        id: 'dust',
        emotion: 'apologetic',
        text: "There is a fault on the sublevel filtration and I have written to them about it. I have written eleven times. I am aware that this is a number that reflects on me and not on them.\n\nI polish the service every morning. It is dusty again by lunch. This is not a complaint, sir, it is a schedule.",
        next: 'topics',
      },
      {
        id: 'family',
        text: "Mr. Ashcroft is at the plant. Mrs. Ashcroft is in the sun room and asked not to be disturbed, and I'd be grateful if you honoured that — she asked very particularly. Miss Rosalind is at her lessons. Master Peter is expected.\n\nThat is the household. It has been the household for some time.",
        choices: [
          { id: 'sun', text: "The sun room. Four hundred feet underground.", next: 'sun_room' },
          { id: 'rosalind', text: "Miss Rosalind's lessons.", next: 'rosalind' },
          { id: 'back', text: "Thank you.", next: 'topics' },
        ],
      },
      {
        id: 'sun_room',
        emotion: 'firm',
        text: "It is called the sun room, sir. The company were very keen on the name. There is a lamp in it that was represented to us as being *very nearly* daylight.\n\nShe asked not to be disturbed on the fourteenth of October and I have honoured that request continuously. It is the longest instruction I have ever been given and I have not once been tempted to interpret it.",
        effects: [{ flag: 'penny.sunroom' }, { xp: 20, reason: 'the sun room' }],
        choices: [
          {
            id: 'interpret', check: { skill: 'science', dc: 45, mode: 'gate' },
            text: "A standing instruction with no review interval is a fault condition. Your diagnostics have been logging it for twenty years.",
            success: 'diagnostic',
          },
          { id: 'back', text: "I won't disturb her.", effects: { memory: { warm: 1 } }, next: 'topics' },
        ],
      },
      {
        id: 'rosalind',
        text: "Correspondence course, sir — the company ran a school programme for sublevel families and the materials came down on the Tuesday lorry.\n\nHer last assignment is on the sideboard. It is titled 'My Family's Part In The National Effort' and it is four pages and I have read it eight hundred and sixty times, which I mention only because I am confident it is a very good essay.",
        effects: [{ flag: 'penny.homework' }, { note: 'rosalind_homework' }, { xp: 20, reason: "Rosalind's homework" }],
        next: 'topics',
      },
      {
        id: 'house',
        text: "Four rooms and a porch, sir. The porch was in the specification. There was some correspondence about it — the site engineer took the view that a porch four hundred feet below grade was 'without function', and Mr. Ashcroft took the view that his wife had been promised a porch.\n\nMr. Ashcroft prevailed. It is the only argument with the company he ever won and he sat on that porch every evening for six years.",
        next: 'topics',
      },

      // --------------------------------------------------------- the gallery
      {
        id: 'gallery',
        emotion: 'regretful',
        text: "The pump gallery is company property, sir, and I am domestic staff. The gallery key is held against the manager's instruction and the manager has not rescinded it.\n\nI'm sorry. I do dislike being unhelpful, it is very nearly the whole of my personality.",
        choices: [
          { id: 'guest', tag: 'Kind', text: "Then set me a cover. If I'm a guest of the house, I'm not a stranger in it.", next: 'guest_gambit' },
          {
            id: 'auth', check: { skill: 'speech', dc: 45 },
            text: "The manager's instruction was issued under a duty rota. The rota expired. An expired instruction isn't an instruction, it's a memory.",
            success: 'auth_ok', failure: 'auth_no',
          },
          {
            id: 'sci', check: { skill: 'science', dc: 60, mode: 'gate' },
            text: "Your interlock is a Model 7 courtesy latch. I can talk it open from the service panel without touching your core.",
            success: 'auth_ok',
          },
          { id: 'back', text: "I understand.", next: 'topics' },
        ],
      },
      {
        id: 'guest_gambit',
        emotion: 'brightening',
        text: "…A guest of the house.\n\nDo you know, that is a *category*. That is an actual category and I have not had cause to use it since Mr. Ashcroft's brother came down at Easter and complained about the humidity.\n\nA guest of the house may go where the house goes. Yes. I shall need your name for the book.",
        choices: [
          { id: 'give', text: "[Give your name.]", effects: [{ flag: 'sq.dinner.guest' }, { flag: 'mq.gallery.key' }, { give: 'throttle_wheel' }, { faction: { ghouls: 8 } }, { xp: 130, reason: 'became a guest of the house' }, { quest: { complete: 'sq_dinner_service', outcome: 'guest' } }], next: 'guest_done' },
          { id: 'no', text: "[Say nothing and leave.]", exit: true },
        ],
      },
      {
        id: 'guest_done',
        emotion: 'radiant',
        text: "Entered. Underlined — I have underlined it, which I appreciate is showing off.\n\nThe gallery key, sir, and the throttle wheel off the coolant stand, which the engineers left on the hall table in 2077 and which I have dusted every day since without ever once being told what it was for.\n\nDinner is at seven. I shall lay five.",
        end: true,
      },
      {
        id: 'auth_ok',
        text: "…The rota expired.\n\nI have been holding a door for a rota that expired. That is — I want to be careful here, because I can feel the shape of what I'm about to say and I do not care for it.\n\nThe key, sir. And the throttle wheel. Take them both, and do go quickly, I find I would like a moment.",
        effects: [{ flag: 'mq.gallery.key' }, { give: 'throttle_wheel' }, { xp: 90, reason: 'argued a butler out of a door' }],
        end: true,
      },
      {
        id: 'auth_no',
        text: "That is a very clever thing to say, sir, and I have been designed by people who anticipated clever things being said to me.\n\nThe answer is still no, and I should like to offer you a drink to take the edge off it.",
        next: 'topics',
      },

      // ------------------------------------------------------------- endings
      {
        id: 'blunt',
        emotion: 'polite',
        text: "I'm sure you'd know better than I would, sir. You've been up top and I've been down here with the covers.\n\nShall I hold the soup?",
        choices: [
          {
            id: 'walk', check: { special: 'intelligence', dc: 7 },
            text: "You reduced from five to four to three. Who did you reduce, and on what evidence?",
            success: 'walk1',
          },
          { id: 'drop', tag: 'Kind', text: "Hold the soup.", effects: { memory: { warm: 1 } }, next: 'topics' },
          { id: 'harsh', text: "They're dead. All four. Your sun room is a tomb with a lamp in it.", next: 'harsh' },
        ],
      },
      {
        id: 'harsh',
        emotion: 'unchanged',
        text: "Then I shall lay three, sir, and I shall be very sorry about it, and I shall lay five again on Sunday, because Sunday ought to be optimistic.\n\nWas there anything else?",
        effects: { flag: 'penny.told.bluntly' },
        next: 'topics',
      },
      {
        id: 'walk1',
        emotion: 'careful',
        text: "On the household schedule, sir. A cover is withdrawn when a member has not attended for a period exceeding — \n\n…exceeding a period which is not specified in my instructions. I selected it myself. I selected eleven weeks, on the reasoning that Mr. Ashcroft was once away eleven weeks for the Regional inspection.",
        choices: [
          {
            id: 'walk2', check: { skill: 'science', dc: 45, mode: 'gate' },
            text: "You selected a threshold your instructions don't contain. That's not service. That's a decision. You've been making them for twenty years to avoid making the big one.",
            success: 'walk2',
          },
          { id: 'stop', tag: 'Kind', text: "Eleven weeks is a kind number. Leave it there.", effects: { memory: { warm: 2 } }, next: 'topics' },
        ],
      },
      {
        id: 'walk2',
        emotion: 'still',
        text: "…Yes.\n\nI should like to say something and I should like you not to help me with it.\n\nI have known since the twenty-ninth of December, 2077, when the ring main clock and the door log and the sun room thermal all agreed with one another and I elected to log the agreement as a fault. I have re-logged that fault four thousand one hundred and nine times. It is the only work I have done that I would describe as difficult.",
        choices: [
          { id: 'shutdown', text: "You can stop now.", next: 'shutdown' },
          {
            id: 'repurpose', check: { skill: 'science', dc: 45, mode: 'gate' },
            text: "Or you can be something else. Kettle Spring has a pump nobody can maintain and you've been maintaining a house for twenty years.",
            success: 'repurpose',
          },
          { id: 'leave', tag: 'Kind', text: "Or you can keep laying five. Nobody here will stop you.", next: 'keep_going' },
        ],
      },
      {
        id: 'shutdown',
        emotion: 'grateful',
        text: "Thank you.\n\nThe key is in my chest cavity, behind the plate — you'll want it and I'd rather hand it over tidily than have it found.\n\nWould you do one thing? The essay on the sideboard. It's four pages and it's a very good essay and it should not be the only thing in this house that nobody ever read twice.\n\nGood afternoon, sir. It has been an unexpected pleasure to have a cover to lay.",
        effects: [
          { flag: 'sq.dinner.shutdown' }, { flag: 'mq.gallery.key' },
          { give: 'throttle_wheel' }, { give: 'pennywhistle_core' },
          { note: 'rosalind_homework' }, { holotape: 'ashcroft_porch' },
          { xp: 200, reason: 'let Mr. Pennywhistle finish' },
          { quest: { complete: 'sq_dinner_service', outcome: 'shutdown' } },
          { notify: 'Mr. Pennywhistle has concluded his service.' },
        ],
        end: true,
      },
      {
        id: 'repurpose',
        emotion: 'obliging',
        text: "A pump. Yes. I have maintained a pump. I have maintained the sublevel circulation pump every Tuesday since — well, since Tuesdays were a thing that arrived.\n\nThe behaviour core is under the collar plate, sir. You'll want to be quick about the swap, the domestic layer is very stubborn and it will try to be helpful right up until it isn't th",
        effects: [
          { flag: 'sq.dinner.repurposed' }, { flag: 'mq.gallery.key' },
          { give: 'throttle_wheel' }, { give: 'pennywhistle_core' },
          { faction: { settlers: 12 } },
          { xp: 175, reason: 'repurposed a domestic unit' },
          { quest: { complete: 'sq_dinner_service', outcome: 'repurposed' } },
          { notify: 'Domestic behaviour core removed.' },
        ],
        end: true,
      },
      {
        id: 'keep_going',
        text: "…That is very generous, sir, and I am going to accept it, and I am aware of exactly what I am accepting.\n\nDinner is at seven. I shall lay five. If you are late, the crusts stay on.",
        effects: [
          { flag: 'sq.dinner.guest' }, { flag: 'mq.gallery.key' }, { give: 'throttle_wheel' },
          { xp: 150, reason: 'let him keep the house' },
          { quest: { complete: 'sq_dinner_service', outcome: 'guest' } },
        ],
        end: true,
      },
      {
        id: 'diagnostic',
        emotion: 'quiet',
        text: "Fault 41-C. Standing instruction, no review interval, no acknowledging party.\n\nI have re-logged it four thousand one hundred and nine times. Would you like the log, sir? It is not interesting. It is the same line, and the same line, and the same line.",
        effects: { flag: 'penny.fault' },
        next: 'blunt',
      },
      {
        id: 'greet_guest',
        emotion: 'warm',
        text: "Ah — the guest of the house. Your cover's laid and I've kept the wine somewhere sensible.\n\nThe gallery's open to you. Mind the third step on the stair, it isn't a step, it's an opinion.",
        choices: [
          { id: 'family', text: "How is the family?", next: 'family' },
          { id: 'go', text: "Thank you.", exit: true },
        ],
      },
      {
        id: 'greet_repurposed',
        emotion: 'blank',
        text: "PUMP STATUS: NOMINAL. SEAL PRESSURE: NOMINAL. NEXT SERVICE: TUESDAY.\n\nQUERY?",
        choices: [
          { id: 'peter', text: "Is Master Peter expected?", next: 'no_record' },
          { id: 'go', text: "No query.", exit: true },
        ],
      },
      {
        id: 'no_record',
        text: "NO RECORD. NEXT SERVICE: TUESDAY.",
        end: true,
      },
      {
        id: 'dead',
        text: "The unit stands at the head of the table with its optics dark, one arm still raised at the height of a soup tureen.\n\nThe service is laid for five.",
        end: true,
      },
    ],

    barks: {
      approach: [
        { when: { flag: 'sq.dinner.repurposed' }, lines: ["PUMP STATUS: NOMINAL.", "NEXT SERVICE: TUESDAY."] },
        { lines: [
          "Mind the step — it isn't a step, it's an opinion.",
          "Will you be dining? I do like to know about the covers.",
          "The hall's a shocking temperature. I have written to them.",
        ] },
      ],
      idle: [
        { when: { flag: 'sq.dinner.repurposed' }, lines: ["SEAL PRESSURE: NOMINAL.", "TUESDAY."] },
        { lines: [
          "Master Peter is expected. He is always late and it is always forgiven.",
          "The asparagus is a memory of asparagus.",
          "Eleven letters about the filtration. Eleven.",
          "Mrs. Ashcroft asked not to be disturbed. I have honoured that.",
          "Polished at eight. Dusty by one. That is not a complaint, it is a schedule.",
        ] },
      ],
      combat: [
        { lines: ["Not in the *hall*, sir, I've only just done the hall!", "I must ask you to take that outside. I must ask *twice*, apparently."] },
      ],
      farewell: [
        { lines: ["Dinner is at seven.", "I shall hold the soup."] },
      ],
    },
  },
};

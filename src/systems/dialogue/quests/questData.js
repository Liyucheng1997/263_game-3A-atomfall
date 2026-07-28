/**
 * Quest definitions for the Brackwater Basin slice.
 *
 * One main line in five stages with a mid-point reversal and an ending that
 * has no clean answer, and five side quests that each have at least two real
 * resolutions — "real" meaning the world is measurably different afterwards,
 * not that the reward text changes.
 *
 * Journal prose is written in the player's voice, present tense, the way the
 * Pip-Boy has always done it.
 */

export const QUESTS = [
  // ══════════════════════════════════════════════════════════════ MAIN LINE
  {
    id: 'mq_clean_draw',
    name: 'A CLEAN DRAW',
    type: 'main',
    location: 'Kettle Spring',
    giver: 'voight',
    brief: 'Eleven cases of radiation sickness in a town drawing from four hundred feet of solid rock.',
    rewards: { xp: 600 },
    stages: [
      {
        id: 'bad_water',
        log: "Doctor Ilsa Voight has eleven cases of radiation sickness and a well four hundred feet deep. Fallout doesn't get that far down. She wants a sample from the wellhead itself, not the storage tank — she was specific about that, and she was specific in a way that means something.",
        objectives: [
          { id: 'sample', text: 'Draw a sample from the wellhead', kind: 'collect', key: 'well_sample', count: 1 },
          { id: 'return', text: 'Take the sample back to Voight', kind: 'flag', key: 'mq.sample.analysed' },
        ],
      },
      {
        id: 'paper_trail',
        log: "The sample has borate and glycol in it. That isn't weather, that's a reactor's cooling water, and somebody put it in the aquifer on purpose. Relay Station Kilo-9 handled the telemetry for the quarry works. If anyone logged it, they logged it there.",
        objectives: [
          { id: 'ashe', text: 'Speak to the ghoul at Relay Station Kilo-9', kind: 'talk', key: 'ashe', optional: true },
          { id: 'vent', text: 'Find the vent authorisation', kind: 'flag', key: 'mq.vent.known', xp: 40 },
          { id: 'survey', text: 'Pull the quarry shaft survey', kind: 'flag', key: 'mq.survey', optional: true },
        ],
      },
      {
        id: 'toll_road',
        log: "Form 1140-C. Forty-one thousand gallons of primary coolant, dispositioned into the basin aquifer at eleven minutes past two on the fourteenth of October 2077, with the town recorded as a seasonal recreation facility so it wouldn't count as resident.\n\nThe quarry road runs through the Laundromat, and the Laundromat charges.",
        objectives: [
          { id: 'toll', text: 'Get past the Wash-O-Rama toll', kind: 'flag', key: 'sq.toll.settled' },
          { id: 'barrels', text: 'Find out where Chart Mullen sends her water', kind: 'flag', key: 'mq.barrels.known', optional: true, xp: 40 },
        ],
      },
      {
        id: 'sublevel',
        log: "Chart Mullen has been running six drums a week down to Holloway Farm and taking cheese for it, since the year Kettle Spring cut her off the tank. I have been calling the wrong person the problem.\n\nThe stair is behind the crusher house. Four hundred and twelve risers. The third landing isn't a landing.",
        objectives: [
          { id: 'reach', text: 'Reach Sublevel Four', kind: 'reach', key: 'sublevel_four' },
          { id: 'breach', text: 'Find the breach on the coolant standpipe', kind: 'flag', key: 'mq.breach.found', xp: 60 },
          { id: 'wheel', text: 'Recover the standpipe throttle wheel', kind: 'collect', key: 'throttle_wheel', count: 1, optional: true },
          { id: 'ambrose', text: "Find out what happened to Chart Mullen's brother", kind: 'flag', key: 'sq.ambrose.found', optional: true },
        ],
      },
      {
        id: 'reckoning',
        terminal: true,
        log: "Closing the standpipe seals the stratum and collapses the artesian head. The head and the breach are the same pressure. There is no version of this where the water is clean and the water is there.\n\nAnd there is a second cistern under the pump house that has been clean the whole time, and a ledger in the mayor's own hand explaining who has been drinking out of it.",
        objectives: [
          { id: 'ledger', text: "Read the mayor's draw ledger", kind: 'flag', key: 'mq.cistern.known' },
          { id: 'decide', text: 'Settle it with Ordell Kessick', kind: 'flag', key: 'mq.resolved' },
        ],
      },
    ],
    outcomes: {
      capped: {
        label: 'THE WELL WAS CLOSED',
        log: "We closed the standpipe and the well died in a week, exactly as it was always going to. Forty-three people went out on the Ridge road. Lark walked at the front and Kessick walked at the back where the stragglers were.\n\nThirty-nine arrived. The valley gets to be a valley again, in about a generation, and nobody who walked it will see that.",
        effects: [
          { faction: { settlers: -10 } },
          { notify: 'Kettle Spring has taken the Ridge road.' },
          { emit: { channel: 'world:interact', payload: { target: 'kettle_spring', state: 'evacuated' } } },
        ],
      },
      dilute: {
        label: 'THE TAP STILL TURNS',
        log: "I have the cistern key. Forty gallons a day, blended into twelve thousand, at four in the morning, so that the count comes in under what Ilsa Voight's kit can read.\n\nThe town is alive. Nine names are on the list and I did not write it. Ilsa will know inside a month, and she will not say anything, and one morning in the spring there will be a note.",
        effects: [
          { faction: { settlers: 10 } },
          { notify: 'The blend continues. Nobody voted on it.' },
          { emit: { channel: 'world:interact', payload: { target: 'kettle_spring', state: 'diluted' } } },
        ],
      },
      expose: {
        label: 'THEY ALL HEARD IT AT ONCE',
        log: "Everyone heard it at the same time, once, and then it was theirs.\n\nThree families to the Laundromat, two to the farm, Ordell in the storm cellar with the keys still in his pocket because nobody could agree who should hold them. Chart Mullen has clean water and nine rifles and no reason to be gentle about it.\n\nIt is honest now. Honest is not the same as better. Ask again in a year.",
        effects: [
          { faction: { settlers: -18, raiders: 12 } },
          { notify: 'Kettle Spring knows what it has been drinking.' },
          { emit: { channel: 'world:interact', payload: { target: 'kettle_spring', state: 'fractured' } } },
        ],
      },
    },
  },

  // ══════════════════════════════════════════════════════════════ SIDE LINE
  {
    id: 'sq_eleven_doses',
    name: 'ELEVEN DOSES',
    type: 'side',
    location: 'Quarry Road Gully',
    giver: 'voight',
    brief: 'A VAULT-COR supply lorry with its rear doors shut, and a doctor rationing by whether a person can still work.',
    rewards: { xp: 180 },
    stages: [
      {
        id: 'find',
        log: "Voight rations Rad-Away by whether a person can still work, because that's the only rule that doesn't make her choose between two children. There's a VAULT-COR lorry in the gully below the second cut that went off the road in '58 with its doors shut. Nobody's been in because everybody assumes somebody has.",
        objectives: [
          { id: 'directions', text: 'Get directions from Hosper Dray', kind: 'flag', key: 'sq.doses.directions', optional: true },
          { id: 'cache', text: 'Recover the medical cache', kind: 'collect', key: 'med_cache', count: 1 },
        ],
      },
      {
        id: 'deliver',
        terminal: true,
        log: 'Twenty-two doses of Rad-Away, four of Med-X, and a box of sutures still in the paper. Dray will pay for half of it and Voight will find out. She always finds out.',
        objectives: [
          { id: 'give', text: 'Decide who gets the cache', kind: 'flag', key: 'sq.doses.resolved' },
        ],
      },
    ],
    outcomes: {
      delivered: { label: 'ALL OF IT TO THE CLINIC', log: 'She counted it twice and then asked me to leave, and not because of anything I had done.' },
      split: { label: 'HALF OF IT SOLD', log: 'Eleven days instead of twenty-two, and she will be careful about which eleven.' },
      sold: { label: 'SOLD, AND CAUGHT', log: 'She will still use it. That was the part I was counting on, and I was right, and she asked me to get out of her clinic.' },
    },
  },

  {
    id: 'sq_the_toll',
    name: 'THE TOLL',
    type: 'side',
    location: 'Bright Basin Wash-O-Rama',
    giver: 'mullen',
    brief: 'Forty caps to use a road nobody built, collected by a woman who is much better at this than the job requires.',
    rewards: { xp: 120 },
    stages: [
      {
        id: 'settle',
        terminal: true,
        log: "Chart Mullen took a laundromat because it has one door, a concrete floor and a tank on the roof, and it sits where the road pinches. The toll is forty caps. She knows the road is public. She has an answer ready about that.",
        objectives: [
          { id: 'pass', text: 'Get up the quarry road', kind: 'flag', key: 'sq.toll.settled' },
        ],
      },
    ],
    outcomes: {
      paid: { label: 'PAID', log: 'Forty caps, or twenty if you argue about the number rather than the principle. She prefers people who argue about the number.' },
      renegotiated: { label: 'THE ROAD IS OPEN', log: 'She sells water now instead of permission, and charges Kettle Spring double, and Kettle Spring can afford it.' },
      muscled: { label: 'WALKED THROUGH', log: "I got the road. I do not get it twice — not because she'll stop me, but because the second time she'll have thought about it." },
      blood: {
        label: 'THE COUNTER',
        log: 'She went down against the folding counter and took a stack of somebody\'s laundry with her, twenty years washed and folded and never collected. The barrels to Holloway Farm stopped that week.',
        effects: [
          { flag: 'mq.holloway.dry' },
          { notify: 'Holloway Farm has stopped receiving water.' },
          { emit: { channel: 'world:interact', payload: { target: 'holloway_farm', state: 'dry' } } },
        ],
      },
    },
  },

  {
    id: 'sq_last_broadcast',
    name: 'THE LAST BROADCAST',
    type: 'side',
    location: 'Relay Station Kilo-9',
    giver: 'ashe',
    brief: 'One rectifier tube stands between the band being empty and the band being held.',
    rewards: { xp: 160 },
    stages: [
      {
        id: 'find_tube',
        log: "Corwin Ashe doesn't want to say anything on the air. He wants an unmodulated carrier on 1290, day and night, so that anyone sweeping the dial the way he does gets something. One 5U4-G rectifier tube is the entire cost of the band not being empty.",
        objectives: [
          { id: 'tube', text: 'Find a 5U4-G rectifier tube', kind: 'collect', key: 'vacuum_tube', count: 1 },
        ],
      },
      {
        id: 'deliver',
        terminal: true,
        log: "The tube is glass and it remembers being dropped. Kettle Spring's pump uses the same part.",
        objectives: [
          { id: 'decide', text: 'Decide what the tube is for', kind: 'flag', key: 'sq.broadcast.resolved' },
        ],
      },
    ],
    outcomes: {
      carrier: { label: 'A CARRIER ON 1290', log: "Nothing on it, forever, for anyone. He can hear it and I can't, and that is rather the point." },
      pump: { label: 'THE PUMP GOT IT', log: "He took the box off me before he could make the speech, and the speech would have been good and entirely in his own favour. The band has been empty nine years. It will keep." },
      ledger: { label: 'THE LEDGER, ONCE, THEN THE TONE', log: "Read flat, no adjectives, and the tone over the top of it afterwards and forever. He said he would have liked music." },
    },
  },

  {
    id: 'sq_dinner_service',
    name: "MR. PENNYWHISTLE'S DINNER SERVICE",
    type: 'side',
    location: 'Sublevel Four · Staff Accommodation',
    giver: 'pennywhistle',
    brief: 'A General Atomic domestic unit is holding the soup for a family that stopped coming to dinner in 2077.',
    rewards: { xp: 200 },
    stages: [
      {
        id: 'serve',
        terminal: true,
        log: "Four covers. It was five. He reduced them himself, on a threshold he selected himself, because his instructions do not contain one. He has re-logged the same fault four thousand one hundred and nine times.\n\nThe gallery key is held against the site manager's instruction, and the site manager has not rescinded it.",
        objectives: [
          { id: 'key', text: 'Get into the pump gallery', kind: 'flag', key: 'mq.gallery.key' },
          { id: 'homework', text: "Read Rosalind Ashcroft's essay", kind: 'flag', key: 'penny.homework', optional: true, xp: 25 },
        ],
      },
    ],
    outcomes: {
      guest: { label: 'A GUEST OF THE HOUSE', log: 'A guest of the house may go where the house goes. He underlined my name in the book, which he admitted was showing off. Dinner is at seven. He is laying five.' },
      shutdown: { label: 'SERVICE CONCLUDED', log: 'He asked me to read the essay twice, because it should not be the only thing in that house nobody read twice. Then he thanked me, and told me where the key was, so it would be handed over tidily rather than found.' },
      repurposed: { label: 'PUMP STATUS: NOMINAL', log: 'The domestic layer came out under the collar plate. Kettle Spring has a pump technician now. It answers queries. It has no record of Master Peter.' },
    },
  },

  {
    id: 'sq_where_ambrose_went',
    name: 'WHERE AMBROSE WENT',
    type: 'side',
    location: 'Sublevel Four · Pump Gallery',
    giver: 'mullen',
    brief: 'He went down the quarry stair in February with a lamp, a crowbar and his sister\'s good coat. The lamp came back.',
    rewards: { xp: 250 },
    stages: [
      {
        id: 'descend',
        log: "Somebody found the lamp on the third landing, still burning, set down neatly on a step like he had meant to come back for it. Chart gave me his spare tag chain to match against, because she is told they don't look like much by the end.",
        objectives: [
          { id: 'find', text: 'Find Ambrose Mullen', kind: 'flag', key: 'sq.ambrose.found' },
          { id: 'tape', text: 'Find his recording', kind: 'flag', key: 'sq.ambrose.tape', optional: true, xp: 35 },
        ],
      },
      {
        id: 'tell',
        terminal: true,
        log: "He told the tape not to come down and tell him he was stupid, because he already knew, and he said it out loud so she couldn't have it.\n\nShe asked me not to dress it up. She said she would know, and then she'd have two things to get over.",
        objectives: [
          { id: 'say', text: 'Tell Chart Mullen', kind: 'flag', key: 'sq.ambrose.resolved' },
        ],
      },
    ],
    outcomes: {
      truth: { label: 'THE SHORT SENTENCE', log: 'She thanked me for using a short sentence, and said everyone else in her life would have taken four minutes to arrive at it and she would have had to watch them travel.' },
      lie: { label: 'QUICK', log: "I told her the gallery flooded. The gallery is dry, and she has had the survey off Dray since March." },
      shown: {
        label: 'SHE WENT DOWN HERSELF',
        log: 'She asked Bell to take the counter and asked for a lamp that wasn\'t his. Nine people have been waiting for her to run out of reasons to stay.',
        effects: [
          { flag: 'mq.laundromat.disbanded' },
          { emit: { channel: 'world:interact', payload: { target: 'wash_o_rama', state: 'abandoned' } } },
        ],
      },
    },
  },
];

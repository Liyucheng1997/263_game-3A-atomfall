/**
 * AMBROSE MULLEN — the pump gallery, Sublevel Four.
 *
 * The short one. He does not have a conversation tree because he does not have
 * a conversation left; the branching is entirely on the player's side, and the
 * only real choice is what you take back up the stair to his sister.
 *
 * Kept deliberately spare. Every extra line here would be the writer asking
 * for credit.
 */
export const ambrose = {
  id: 'ambrose',
  name: 'Ambrose Mullen',
  title: 'Pump Gallery · Sublevel Four',
  faction: 'ghouls',
  archetype: 'ghoul',
  offset: [-31, 0, -36],
  facing: 0.9,
  hostileByDefault: false,
  tint: 0x5a2c15,

  tree: {
    entry: 'root',
    greetings: [
      { when: { flag: 'sq.ambrose.feral_killed' }, node: 'after' },
      { when: { flag: 'sq.ambrose.spared' }, node: 'spared_again' },
    ],

    nodes: [
      {
        id: 'root',
        emotion: 'wrong',
        text: "It is at the far end of the gallery, where the standpipe platform meets the wall, and it has been walking the same nine feet of grating for long enough to wear the paint off it.\n\nWhen the lamp finds it, it stops. It does not run at you. It stands in the light with its head slightly on one side, the way a person does when they are trying to place a face.\n\nThere is a crowbar on the floor by the platform. There is a good coat, or what a good coat becomes in six months, and there is a tag chain around what is left of a neck.",
        choices: [
          {
            id: 'read', check: { special: 'perception', dc: 6 },
            text: "[Read the tag chain.]",
            success: 'tags',
          },
          { id: 'talk', tag: 'Kind', text: '"Ambrose."', next: 'name' },
          { id: 'shoot', text: '[Raise your weapon.]', next: 'aim' },
          { id: 'back', text: '[Back away along the grating.]', next: 'withdraw' },
        ],
      },
      {
        id: 'tags',
        text: "MULLEN, A. — and below it, scratched in by hand with something sharp and not very steady, the letters C H A R T.\n\nHe had two chains. He was that sort.",
        effects: [{ flag: 'sq.ambrose.found' }, { xp: 40, reason: 'found Ambrose Mullen' }],
        next: 'name',
      },
      {
        id: 'name',
        emotion: 'still',
        text: "It stops.\n\nFor a moment — and you will spend a long time afterwards deciding how long a moment — it does not come on.\n\nThen it does.",
        effects: [{ flag: 'sq.ambrose.found' }],
        choices: [
          {
            id: 'kill', check: { skill: 'smallGuns', dc: 35, mode: 'gate' },
            text: '[End it.]',
            success: 'killed',
          },
          {
            id: 'melee', check: { skill: 'melee', dc: 25, mode: 'gate' },
            text: '[Use the crowbar. He brought it down here himself.]',
            success: 'killed_crowbar',
          },
          { id: 'run', text: '[Get out. Get up the stair.]', next: 'withdraw' },
        ],
      },
      {
        id: 'aim',
        text: "It watches the barrel come up with no particular interest, the way you'd watch weather.",
        choices: [
          { id: 'fire', check: { skill: 'smallGuns', dc: 35, mode: 'gate' }, text: '[Fire.]', success: 'killed' },
          { id: 'lower', text: '[Lower it.]', next: 'root' },
        ],
      },
      {
        id: 'killed',
        emotion: 'after',
        text: "It goes down on the grating and the gallery gives you the sound back four times.\n\nThe tag chain comes away easily. Everything down here comes away easily.",
        effects: [
          { flag: 'sq.ambrose.found' }, { flag: 'sq.ambrose.feral_killed' },
          { give: 'ambrose_tags' }, { xp: 90, reason: 'Ambrose Mullen' },
          { killNpc: 'ambrose' },
        ],
        end: true,
      },
      {
        id: 'killed_crowbar',
        emotion: 'after',
        text: "The crowbar is where he left it. It has his grip worn into the tape.\n\nAfterwards you stand for a while with it in your hand and you cannot think of a single thing to do with it that isn't worse than putting it back down where it was.",
        effects: [
          { flag: 'sq.ambrose.found' }, { flag: 'sq.ambrose.feral_killed' },
          { give: 'ambrose_tags' }, { xp: 110, reason: 'Ambrose Mullen' },
          { killNpc: 'ambrose' },
        ],
        end: true,
      },
      {
        id: 'withdraw',
        text: "It follows you to the edge of its nine feet of grating and then it stops, exactly at the edge, and turns, and starts back the other way.\n\nIt has been stopping there for six months. Nobody taught it to.",
        effects: [{ flag: 'sq.ambrose.found' }, { flag: 'sq.ambrose.spared' }],
        end: true,
      },
      {
        id: 'spared_again',
        text: "Still nine feet. Still stopping at the edge.",
        choices: [
          { id: 'kill', check: { skill: 'smallGuns', dc: 35, mode: 'gate' }, text: '[End it.]', success: 'killed' },
          { id: 'go', text: '[Leave.]', exit: true },
        ],
      },
      {
        id: 'after',
        text: "The grating is empty. The paint is still worn off it in a strip nine feet long.",
        end: true,
      },
    ],

    barks: {
      approach: [{ lines: ['[a sound from the far end of the gallery — grating, then nothing]'] }],
      idle: [{ lines: ['[nine feet of grating, and back again]'] }],
    },
  },
};

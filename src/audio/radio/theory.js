/**
 * Just enough harmony to write a believable 1950s dance-band record.
 *
 * Degrees are semitone offsets from the key centre. Every progression here is
 * a real one — 12-bar blues, a ii-V-I ballad form, and an AABA standard with a
 * bridge that goes to the subdominant — because the ear knows immediately when
 * a chord sequence was invented by a random-number generator.
 */

export const CHORD_TYPES = {
  maj7: [0, 4, 7, 11],
  maj6: [0, 4, 7, 9],
  dom7: [0, 4, 7, 10],
  dom9: [0, 4, 7, 10, 14],
  dom7b9: [0, 4, 7, 10, 13],
  m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14],
  m6: [0, 3, 7, 9],
  m7b5: [0, 3, 6, 10],
  dim7: [0, 3, 6, 9],
};

/** Rootless left-hand voicings — what a piano actually plays behind a horn. */
export const VOICINGS = {
  maj7: [4, 7, 11, 14],
  maj6: [4, 7, 9, 14],
  dom7: [4, 10, 14, 21],
  dom9: [4, 10, 14, 21],
  dom7b9: [4, 10, 13, 16],
  m7: [3, 7, 10, 14],
  m9: [3, 7, 10, 14],
  m6: [3, 7, 9, 14],
  m7b5: [3, 6, 10, 13],
  dim7: [3, 6, 9, 12],
};

/** Scale used for approach/passing tones over each chord quality. */
export const SCALES = {
  maj7: [0, 2, 4, 5, 7, 9, 11],
  maj6: [0, 2, 4, 5, 7, 9, 11],
  dom7: [0, 2, 4, 5, 7, 9, 10],
  dom9: [0, 2, 4, 5, 7, 9, 10],
  dom7b9: [0, 1, 4, 5, 7, 8, 10],
  m7: [0, 2, 3, 5, 7, 9, 10],
  m9: [0, 2, 3, 5, 7, 9, 10],
  m6: [0, 2, 3, 5, 7, 9, 11],
  m7b5: [0, 1, 3, 5, 6, 8, 10],
  dim7: [0, 2, 3, 5, 6, 8, 9],
};

const b = (deg, type, beats = 4) => ({ deg, type, beats });

/**
 * A form is an array of bars; a bar is an array of chords with beat counts.
 */
export const FORMS = [
  {
    id: 'blues',
    label: 'twelve-bar blues',
    tempo: [128, 168],
    feel: 'uptempo',
    bars: [
      [b(0, 'dom9')], [b(5, 'dom9')], [b(0, 'dom9')], [b(0, 'm7', 2), b(5, 'dom7', 2)],
      [b(5, 'dom9')], [b(5, 'dom9')], [b(0, 'dom9')], [b(9, 'dom7b9')],
      [b(2, 'm7')], [b(7, 'dom9')], [b(0, 'dom9', 2), b(9, 'dom7b9', 2)], [b(2, 'm7', 2), b(7, 'dom9', 2)],
    ],
  },
  {
    id: 'ballad',
    label: 'crooner ballad',
    tempo: [72, 92],
    feel: 'ballad',
    bars: [
      [b(0, 'maj7')], [b(9, 'm7')], [b(2, 'm7')], [b(7, 'dom9')],
      [b(0, 'maj7')], [b(0, 'dom7')], [b(5, 'maj7')], [b(5, 'm6')],
      [b(0, 'maj7')], [b(11, 'm7b5', 2), b(4, 'dom7b9', 2)], [b(9, 'm7')], [b(2, 'm7', 2), b(7, 'dom9', 2)],
      [b(0, 'maj6')], [b(9, 'm7', 2), b(2, 'm7', 2)], [b(7, 'dom9')], [b(0, 'maj6')],
    ],
  },
  {
    id: 'standard',
    label: 'AABA standard',
    tempo: [104, 142],
    feel: 'medium',
    bars: [
      // A
      [b(0, 'maj6')], [b(9, 'm7', 2), b(2, 'm7', 2)], [b(7, 'dom9')], [b(0, 'maj6')],
      [b(4, 'm7', 2), b(9, 'dom7b9', 2)], [b(2, 'm7')], [b(7, 'dom9')], [b(0, 'maj6')],
      // A
      [b(0, 'maj6')], [b(9, 'm7', 2), b(2, 'm7', 2)], [b(7, 'dom9')], [b(0, 'maj6')],
      [b(4, 'm7', 2), b(9, 'dom7b9', 2)], [b(2, 'm7')], [b(7, 'dom9')], [b(0, 'maj6')],
      // B — bridge to the subdominant
      [b(5, 'maj7')], [b(5, 'maj7')], [b(10, 'm7', 2), b(3, 'dom9', 2)], [b(8, 'maj7')],
      [b(2, 'm7')], [b(2, 'm7')], [b(7, 'dom9')], [b(7, 'dom9')],
      // A
      [b(0, 'maj6')], [b(9, 'm7', 2), b(2, 'm7', 2)], [b(7, 'dom9')], [b(0, 'maj6')],
      [b(4, 'm7', 2), b(9, 'dom7b9', 2)], [b(2, 'm7', 2), b(7, 'dom9', 2)], [b(0, 'maj6')], [b(2, 'm7', 2), b(7, 'dom9', 2)],
    ],
  },
  {
    id: 'jump',
    label: 'jump blues',
    tempo: [150, 186],
    feel: 'uptempo',
    bars: [
      [b(0, 'dom7')], [b(0, 'dom7')], [b(5, 'dom7')], [b(5, 'dom7')],
      [b(0, 'dom7')], [b(0, 'dom7')], [b(7, 'dom9')], [b(5, 'dom7')],
      [b(0, 'dom7', 2), b(9, 'dom7b9', 2)], [b(2, 'm7', 2), b(7, 'dom9', 2)],
      [b(0, 'dom7')], [b(7, 'dom9')],
    ],
  },
];

/** Flattened chord list with absolute beat positions. */
export function expandForm(form) {
  const out = [];
  let beat = 0;
  form.bars.forEach((bar, barIndex) => {
    let inBar = 0;
    for (const ch of bar) {
      out.push({ beat, barIndex, beatInBar: inBar, beats: ch.beats, deg: ch.deg, type: ch.type });
      beat += ch.beats;
      inBar += ch.beats;
    }
  });
  return { chords: out, totalBeats: beat };
}

export function chordAtBeat(expanded, beat) {
  const b0 = ((beat % expanded.totalBeats) + expanded.totalBeats) % expanded.totalBeats;
  let found = expanded.chords[0];
  for (const c of expanded.chords) {
    if (b0 >= c.beat && b0 < c.beat + c.beats) { found = c; break; }
  }
  return found;
}

export function chordTones(key, chord) {
  return CHORD_TYPES[chord.type].map((i) => key + chord.deg + i);
}

export function voicing(key, chord) {
  return (VOICINGS[chord.type] || VOICINGS.m7).map((i) => key + chord.deg + i);
}

export function scaleTones(key, chord) {
  return (SCALES[chord.type] || SCALES.m7).map((i) => key + chord.deg + i);
}

/** Nearest member of `set` (mod 12) to `midi`, preferring upward motion. */
export function snap(midi, set) {
  let best = set[0];
  let bestD = 1e9;
  for (const s of set) {
    for (let oct = -3; oct <= 3; oct++) {
      const cand = s + oct * 12;
      const d = Math.abs(cand - midi);
      if (d < bestD) { bestD = d; best = cand; }
    }
  }
  return best;
}

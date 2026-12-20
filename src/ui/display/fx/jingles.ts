/**
 * The short tunes that ring when the name appears. Some are plain chimes,
 * the others are the first notes of old carols whose melodies are in the
 * public domain. They are data only, the synthesis lives in `voices.ts`.
 */

export type Instrument = 'bell' | 'glockenspiel' | 'musicbox' | 'celesta' | 'harp' | 'brass';

/**
 * One step of a tune: the pitch in semitones above the root (several for a
 * chord), how many beats pass until the next step, and optionally how loud
 * it is compared to the others.
 */
export type Step = readonly [pitch: number | readonly number[], beats: number, level?: number];

export interface Jingle {
  id: string;
  /** the instruments that suit the tune, one is picked for each door */
  instruments: readonly Instrument[];
  /** MIDI note of pitch 0 */
  root: number;
  /** seconds per beat */
  beat: number;
  steps: readonly Step[];
}

const CHIMES: readonly Instrument[] = ['glockenspiel', 'musicbox', 'celesta'];
const TUNEFUL: readonly Instrument[] = ['glockenspiel', 'musicbox', 'celesta', 'harp'];
const CALM: readonly Instrument[] = ['bell', 'celesta', 'glockenspiel'];

export const JINGLES: readonly Jingle[] = [
  /* ---------- chimes ---------- */
  {
    id: 'bell-fifth',
    instruments: ['bell'],
    root: 79,
    beat: 0.16,
    steps: [
      [0, 1],
      [7, 4, 0.5],
    ],
  },
  {
    id: 'doorbell',
    instruments: CALM,
    root: 72,
    beat: 0.2,
    steps: [
      [4, 2],
      [0, 4],
    ],
  },
  {
    id: 'rising-chime',
    instruments: CHIMES,
    root: 72,
    beat: 0.09,
    steps: [
      [0, 1],
      [4, 1],
      [7, 1],
      [12, 4],
    ],
  },
  {
    id: 'cascade',
    instruments: CHIMES,
    root: 84,
    beat: 0.07,
    steps: [
      [12, 1],
      [7, 1],
      [4, 1],
      [0, 1],
      [4, 1],
      [7, 1],
      [12, 4],
    ],
  },
  {
    id: 'bell-chord',
    instruments: ['bell'],
    root: 67,
    beat: 0.05,
    steps: [
      [0, 1, 0.8],
      [7, 1, 0.8],
      [12, 1, 0.8],
      [16, 4, 0.8],
    ],
  },
  {
    id: 'harp-run',
    instruments: ['harp'],
    root: 60,
    beat: 0.045,
    steps: [
      [0, 1],
      [2, 1],
      [4, 1],
      [7, 1],
      [9, 1],
      [12, 1],
      [14, 1],
      [16, 1],
      [19, 1],
      [21, 1],
      [[24, 28, 31], 4, 0.8],
    ],
  },
  {
    id: 'ta-da',
    instruments: ['brass'],
    root: 60,
    beat: 0.13,
    steps: [
      [[-5, -1, 2, 7], 1.2],
      [[0, 4, 7, 12], 4],
    ],
  },

  /* ---------- first notes of old carols ---------- */
  {
    id: 'jingle-bells',
    instruments: TUNEFUL,
    root: 72,
    beat: 0.13,
    steps: [
      [4, 1],
      [4, 1],
      [4, 2],
      [4, 1],
      [4, 1],
      [4, 2],
      [4, 1],
      [7, 1],
      [0, 1.5],
      [2, 0.5],
      [4, 4],
    ],
  },
  {
    id: 'joy-to-the-world',
    instruments: TUNEFUL,
    root: 72,
    beat: 0.11,
    steps: [
      [12, 2],
      [11, 1.5],
      [9, 0.5],
      [7, 3],
      [5, 1],
      [4, 2],
      [2, 2],
      [0, 4],
    ],
  },
  {
    id: 'morgen-kommt-der-weihnachtsmann',
    instruments: TUNEFUL,
    root: 72,
    beat: 0.15,
    steps: [
      [0, 1],
      [0, 1],
      [7, 1],
      [7, 1],
      [9, 1],
      [9, 1],
      [7, 4],
    ],
  },
  {
    id: 'deck-the-halls',
    instruments: TUNEFUL,
    root: 72,
    beat: 0.14,
    steps: [
      [7, 1.5],
      [5, 0.5],
      [4, 1],
      [2, 1],
      [0, 1],
      [2, 1],
      [4, 1],
      [0, 4],
    ],
  },
  {
    id: 'we-wish-you-a-merry-christmas',
    instruments: TUNEFUL,
    root: 79,
    beat: 0.17,
    steps: [
      [-5, 0.5],
      [-5, 0.5],
      [-3, 1],
      [2, 1],
      [-1, 1],
      [0, 4],
    ],
  },
  {
    id: 'o-tannenbaum',
    instruments: TUNEFUL,
    root: 77,
    beat: 0.2,
    steps: [
      [-5, 1],
      [0, 0.75],
      [0, 0.25],
      [0, 1.5],
      [2, 0.5],
      [4, 0.75],
      [4, 0.25],
      [4, 4],
    ],
  },
  {
    id: 'stille-nacht',
    instruments: CALM,
    root: 72,
    beat: 0.22,
    steps: [
      [7, 1.5],
      [9, 0.5],
      [7, 1],
      [4, 4],
    ],
  },
  {
    id: 'the-first-noel',
    instruments: TUNEFUL,
    root: 72,
    beat: 0.2,
    steps: [
      [4, 0.5],
      [2, 0.5],
      [0, 1.5],
      [2, 0.5],
      [4, 0.5],
      [5, 0.5],
      [7, 4],
    ],
  },
  {
    id: 'good-king-wenceslas',
    instruments: TUNEFUL,
    root: 79,
    beat: 0.15,
    steps: [
      [0, 1],
      [0, 1],
      [0, 1],
      [2, 1],
      [0, 1],
      [0, 1],
      [-5, 4],
    ],
  },
  {
    id: 'ding-dong-merrily-on-high',
    instruments: TUNEFUL,
    root: 79,
    beat: 0.16,
    steps: [
      [0, 1],
      [0, 1],
      [2, 0.5],
      [0, 0.5],
      [-1, 0.5],
      [-3, 0.5],
      [-5, 4],
    ],
  },
  {
    id: 'tochter-zion',
    instruments: TUNEFUL,
    root: 72,
    beat: 0.13,
    steps: [
      [7, 2],
      [4, 1.5],
      [5, 0.5],
      [7, 2],
      [0, 4],
    ],
  },
  {
    id: 'vom-himmel-hoch',
    instruments: TUNEFUL,
    root: 72,
    beat: 0.13,
    steps: [
      [12, 1],
      [11, 1],
      [9, 1],
      [11, 1],
      [7, 1],
      [9, 1],
      [11, 1],
      [12, 4],
    ],
  },
];

/** Frequency of a MIDI note in hertz. */
export function frequencyOf(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Seconds from the first to the last note of a tune; the last note then rings out. */
export function spanOf(jingle: Jingle): number {
  const beats = jingle.steps.slice(0, -1).reduce((sum, [, length]) => sum + length, 0);
  return beats * jingle.beat;
}

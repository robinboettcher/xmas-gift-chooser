/**
 * Which sounds a door plays. The choreography of the opening stays the same,
 * but each of its four moments has several sounds, so thirty gifts do not
 * sound thirty times alike.
 */
import { shuffle } from '../../../core/draw';
import type { Rng } from '../../../core/types';
import { JINGLES, type Instrument, type Jingle } from './jingles';

/** What is heard while the camera moves in. */
export const SUSPENSES = [
  'swell',
  'shimmer',
  'sleigh',
  'riser',
  'ratchet',
  'strings',
  'steps',
] as const;
export type SuspenseKind = (typeof SUSPENSES)[number];

/** How the knocking from the inside sounds. */
export const KNOCKS = ['wood', 'hollow', 'muffled', 'glass'] as const;
export type KnockKind = (typeof KNOCKS)[number];

/** What the door does when it swings open. */
export const OPENINGS = ['creak', 'whoosh', 'harp', 'chimes', 'pop', 'zing'] as const;
export type OpeningKind = (typeof OPENINGS)[number];

export interface Soundscape {
  suspense: SuspenseKind;
  knock: KnockKind;
  opening: OpeningKind;
  /** the tune for the name */
  jingle: Jingle;
  instrument: Instrument;
}

/**
 * Hands out items in random order. Every item comes once before any comes
 * again, and never the same one twice in a row.
 */
export class Bag<T> {
  private rest: T[] = [];
  private last: T | undefined;

  constructor(private readonly items: readonly T[]) {
    if (items.length === 0) throw new Error('a bag needs at least one item');
  }

  next(rng: Rng): T {
    if (this.rest.length === 0) {
      this.rest = shuffle(this.items, rng);
      // `pop` takes from the end: the item played last must not sit there
      const end = this.rest.length - 1;
      if (end > 0 && this.rest[end] === this.last) {
        [this.rest[0], this.rest[end]] = [this.rest[end] as T, this.rest[0] as T];
      }
    }
    const item = this.rest.pop() as T;
    this.last = item;
    return item;
  }
}

/** Picks the sounds for one door after the other. */
export class SoundPicker {
  private readonly suspenses = new Bag<SuspenseKind>(SUSPENSES);
  private readonly knocks = new Bag<KnockKind>(KNOCKS);
  private readonly openings = new Bag<OpeningKind>(OPENINGS);
  private readonly jingles = new Bag<Jingle>(JINGLES);
  private readonly instruments = new Map<string, Bag<Instrument>>();

  next(rng: Rng): Soundscape {
    const jingle = this.jingles.next(rng);
    let instruments = this.instruments.get(jingle.id);
    if (!instruments) {
      instruments = new Bag(jingle.instruments);
      this.instruments.set(jingle.id, instruments);
    }
    return {
      suspense: this.suspenses.next(rng),
      knock: this.knocks.next(rng),
      opening: this.openings.next(rng),
      jingle,
      instrument: instruments.next(rng),
    };
  }
}

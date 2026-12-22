/**
 * The draw. Pure functions, the random number generator is passed in.
 * Who is behind a door is decided when the door is opened, the door number
 * has no influence on the result.
 */
import type { Rng } from './types';

export interface Candidate {
  id: string;
  /** gifts this person still has to unwrap */
  remaining: number;
  /** gifts this person has unwrapped so far; only the draw in rounds looks at it */
  unwrapped?: number;
}

export function pickIndex(length: number, rng: Rng): number {
  return Math.min(length - 1, Math.floor(rng() * length));
}

/** Fisher-Yates shuffle, returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = pickIndex(i + 1, rng);
    [result[i], result[j]] = [result[j] as T, result[i] as T];
  }
  return result;
}

/**
 * The people who can be drawn for the next gift.
 *
 * Free draw:
 * 1. Everybody with at least one remaining gift.
 * 2. The person drawn last is left out, as long as there is someone else.
 * 3. A candidate with more remaining gifts than everybody else together is
 *    the only one. Otherwise that person would end up unwrapping several
 *    gifts in a row at the end.
 *
 * In rounds: of the people with a remaining gift, those who have unwrapped
 * the fewest so far. Everybody has a turn before anybody has the next one,
 * and whoever is behind catches up first, e.g. when rounds are switched on
 * in the middle of the evening. Derived from the gifts unwrapped, so undoing
 * a door needs no extra bookkeeping. The person drawn last is left out here
 * too, as long as there is someone else in the round.
 */
export function candidates(
  pool: readonly Candidate[],
  lastId: string | undefined,
  rounds = false,
): Candidate[] {
  const withGifts = pool.filter((p) => p.remaining > 0);
  if (rounds) {
    const fewest = Math.min(...withGifts.map((p) => p.unwrapped ?? 0));
    const inRound = withGifts.filter((p) => (p.unwrapped ?? 0) === fewest);
    const others = inRound.filter((p) => p.id !== lastId);
    return others.length > 0 ? others : inRound;
  }
  const others = withGifts.filter((p) => p.id !== lastId);
  const list = others.length > 0 ? others : withGifts;
  const total = withGifts.reduce((sum, p) => sum + p.remaining, 0);
  const dominant = list.find((p) => p.remaining > total - p.remaining);
  return dominant ? [dominant] : list;
}

/**
 * Draws the person who unwraps the next gift among the `candidates`. A free
 * draw is weighted by remaining gifts; in a round everybody has the same chance.
 */
export function drawPlayer(
  pool: readonly Candidate[],
  lastId: string | undefined,
  rng: Rng,
  rounds = false,
): string {
  const list = candidates(pool, lastId, rounds);
  const only = list[0];
  if (only === undefined) throw new Error('nobody has a gift left');
  if (list.length === 1) return only.id;

  const weightOf = (candidate: Candidate): number => (rounds ? 1 : candidate.remaining);
  let ticket = rng() * list.reduce((sum, p) => sum + weightOf(p), 0);
  for (const candidate of list) {
    ticket -= weightOf(candidate);
    if (ticket < 0) return candidate.id;
  }
  return (list[list.length - 1] as Candidate).id;
}

/**
 * Picks the photo for a person's next gift.
 *
 * Behaves like a shuffled deck: every photo is shown once before any photo
 * is shown again, and the first photo of a new round is never the last one of
 * the previous round. Derived from the photos shown so far, so undoing a door
 * gives its photo back without extra bookkeeping.
 *
 * @param photos the person's photos
 * @param shown photos shown for this person so far, oldest first
 */
export function pickPhoto(
  photos: readonly string[],
  shown: readonly string[],
  rng: Rng,
): string | undefined {
  if (photos.length === 0) return undefined;
  if (photos.length === 1) return photos[0];

  const uses = new Map<string, number>(photos.map((photo) => [photo, 0]));
  for (const photo of shown) {
    const count = uses.get(photo);
    if (count !== undefined) uses.set(photo, count + 1);
  }
  const fewest = Math.min(...uses.values());
  const last = shown[shown.length - 1];

  let candidates = photos.filter((photo) => uses.get(photo) === fewest && photo !== last);
  if (candidates.length === 0) candidates = photos.filter((photo) => photo !== last);
  return candidates[pickIndex(candidates.length, rng)];
}

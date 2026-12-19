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
 * Draws the person who unwraps the next gift.
 *
 * 1. Candidates are all people with at least one remaining gift.
 * 2. The person drawn last is left out, as long as there is someone else.
 * 3. A candidate with more remaining gifts than everybody else together is
 *    drawn right away. Otherwise that person would end up unwrapping several
 *    gifts in a row at the end.
 * 4. Otherwise a random draw, weighted by remaining gifts.
 */
export function drawPlayer(
  pool: readonly Candidate[],
  lastId: string | undefined,
  rng: Rng,
): string {
  const withGifts = pool.filter((p) => p.remaining > 0);
  if (withGifts.length === 0) throw new Error('nobody has a gift left');

  const others = withGifts.filter((p) => p.id !== lastId);
  const candidates = others.length > 0 ? others : withGifts;

  const total = withGifts.reduce((sum, p) => sum + p.remaining, 0);
  const dominant = candidates.find((p) => p.remaining > total - p.remaining);
  if (dominant) return dominant.id;

  const weight = candidates.reduce((sum, p) => sum + p.remaining, 0);
  let ticket = rng() * weight;
  for (const candidate of candidates) {
    ticket -= candidate.remaining;
    if (ticket < 0) return candidate.id;
  }
  return (candidates[candidates.length - 1] as Candidate).id;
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

/**
 * The order of the quiz questions for one evening, as pure functions.
 * The catalogue itself is content and lives with the interface; the rules
 * only need to know how many questions it holds.
 */

/** Every question comes with this many answers. The first one in the catalogue is right. */
export const ANSWERS = 3;

/** One of the answers of a question, counted as in the catalogue: 0 is the right one. */
export type Answer = 0 | 1 | 2;

/** Upper bound of the counter of questions shown; it starts over beyond it. */
export const ASKED_LIMIT = 100_000;

/** A small random generator that returns the same numbers for the same seed. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled(length: number, random: () => number): number[] {
  const order = Array.from({ length }, (_, i) => i);
  for (let i = length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const a = order[i] as number;
    order[i] = order[j] as number;
    order[j] = a;
  }
  return order;
}

let cached: { seed: number; total: number; order: number[] } | null = null;

/**
 * Which question of the catalogue is the `index`-th one of the evening.
 * Every question comes up once before the first one returns.
 */
export function questionAt(seed: number, index: number, total: number): number {
  if (total <= 0) return 0;
  if (!cached || cached.seed !== seed || cached.total !== total) {
    cached = { seed, total, order: shuffled(total, seeded(seed)) };
  }
  return cached.order[index % total] as number;
}

/**
 * Where the answers of the `index`-th question stand on screen: for every
 * position the answer shown there. The right answer moves around, so nobody
 * learns to pick the first one.
 */
export function answerOrder(seed: number, index: number): Answer[] {
  // a different stream than the one that orders the questions
  return shuffled(ANSWERS, seeded((seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0)) as Answer[];
}

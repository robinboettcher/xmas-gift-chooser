import { describe, expect, it } from 'vitest';
import { drawPlayer, pickPhoto, shuffle, type Candidate } from './draw';
import { seededRng } from './testing';

/** Draws until nobody has a gift left and returns the order. */
function drawAll(gifts: number[], seed: number): string[] {
  const rng = seededRng(seed);
  const pool: Candidate[] = gifts.map((remaining, i) => ({ id: `p${i}`, remaining }));
  const order: string[] = [];
  while (pool.some((p) => p.remaining > 0)) {
    const id = drawPlayer(pool, order[order.length - 1], rng);
    const drawn = pool.find((p) => p.id === id);
    if (!drawn) throw new Error(`unknown player ${id}`);
    drawn.remaining--;
    order.push(id);
  }
  return order;
}

function repeats(order: string[]): number {
  return order.filter((id, i) => i > 0 && order[i - 1] === id).length;
}

function count(order: string[], id: string): number {
  return order.filter((x) => x === id).length;
}

describe('drawPlayer', () => {
  it('draws everybody exactly as often as they have gifts', () => {
    const distributions = [
      [4, 4, 4, 4, 4, 4],
      [8, 2, 2, 1, 1, 1],
      [1, 1],
      [12, 12, 12, 12, 12, 12, 12, 12, 12, 12],
      [5, 3, 1],
      [10, 1, 1],
      [1, 12],
      [3, 3, 2, 2, 1],
    ];
    let games = 0;
    for (const gifts of distributions) {
      for (let seed = 1; seed <= 150; seed++) {
        const order = drawAll(gifts, seed);
        expect(order).toHaveLength(gifts.reduce((a, b) => a + b, 0));
        gifts.forEach((n, i) => expect(count(order, `p${i}`)).toBe(n));
        games++;
      }
    }
    expect(games).toBeGreaterThanOrEqual(1000);
  });

  it('never draws the same person twice in a row with equal gift counts', () => {
    for (let seed = 1; seed <= 500; seed++) {
      expect(repeats(drawAll([4, 4, 4, 4, 4, 4], seed))).toBe(0);
    }
  });

  it('keeps direct repeats minimal with uneven gift counts', () => {
    const cases: [number[], number][] = [
      [[8, 2, 2, 1, 1, 1], 0], // 8 fits exactly between the 7 others
      [[5, 3, 1], 0],
      [[3, 1, 1], 0],
      [[10, 1, 1], 7], // unavoidable: 10 gifts, only 2 others to separate them
      [[1, 12], 10],
      [[6, 2], 3],
    ];
    for (const [gifts, minimum] of cases) {
      for (let seed = 1; seed <= 300; seed++) {
        expect(repeats(drawAll(gifts, seed))).toBe(minimum);
      }
    }
  });

  it('draws a person with more gifts than all others together right away', () => {
    const pool = [
      { id: 'a', remaining: 8 },
      { id: 'b', remaining: 4 },
      { id: 'c', remaining: 3 },
    ];
    for (let seed = 1; seed <= 50; seed++) {
      expect(drawPlayer(pool, undefined, seededRng(seed))).toBe('a');
    }
  });

  it('leaves out the person drawn last while others have gifts', () => {
    const pool = [
      { id: 'a', remaining: 3 },
      { id: 'b', remaining: 3 },
    ];
    for (let seed = 1; seed <= 50; seed++) {
      expect(drawPlayer(pool, 'a', seededRng(seed))).toBe('b');
    }
  });

  it('draws the last person again if nobody else has gifts', () => {
    expect(drawPlayer([{ id: 'a', remaining: 2 }], 'a', seededRng(1))).toBe('a');
  });

  it('weights the draw by remaining gifts', () => {
    const pool = [
      { id: 'a', remaining: 3 },
      { id: 'b', remaining: 2 },
      { id: 'c', remaining: 1 },
    ];
    const rng = seededRng(42);
    const drawn = { a: 0, b: 0, c: 0 };
    const draws = 6000;
    for (let i = 0; i < draws; i++) drawn[drawPlayer(pool, undefined, rng) as 'a' | 'b' | 'c']++;
    expect(drawn.a / draws).toBeCloseTo(3 / 6, 1);
    expect(drawn.b / draws).toBeCloseTo(2 / 6, 1);
    expect(drawn.c / draws).toBeCloseTo(1 / 6, 1);
  });

  it('throws if nobody has a gift left', () => {
    expect(() => drawPlayer([{ id: 'a', remaining: 0 }], undefined, seededRng(1))).toThrow();
  });
});

describe('pickPhoto', () => {
  function sequence(photos: string[], length: number, seed: number): string[] {
    const rng = seededRng(seed);
    const shown: string[] = [];
    for (let i = 0; i < length; i++) {
      const photo = pickPhoto(photos, shown, rng);
      if (photo === undefined) throw new Error('no photo');
      shown.push(photo);
    }
    return shown;
  }

  it('returns nothing without photos and the only photo otherwise', () => {
    expect(pickPhoto([], [], seededRng(1))).toBeUndefined();
    expect(sequence(['a'], 3, 1)).toEqual(['a', 'a', 'a']);
  });

  it('shows every photo exactly once with as many photos as gifts', () => {
    const photos = ['a', 'b', 'c', 'd'];
    for (let seed = 1; seed <= 200; seed++) {
      expect([...sequence(photos, 4, seed)].sort()).toEqual(photos);
    }
  });

  it('never shows the same photo twice in a row with fewer photos than gifts', () => {
    for (const photos of [
      ['a', 'b'],
      ['a', 'b', 'c'],
    ]) {
      for (let seed = 1; seed <= 200; seed++) {
        const shown = sequence(photos, 12, seed);
        expect(repeats(shown)).toBe(0);
      }
    }
  });

  it('shows all photos before any photo comes up again', () => {
    const photos = ['a', 'b', 'c'];
    for (let seed = 1; seed <= 100; seed++) {
      const shown = sequence(photos, 9, seed);
      for (let round = 0; round < 3; round++) {
        expect([...shown.slice(round * 3, round * 3 + 3)].sort()).toEqual(photos);
      }
    }
  });

  it('mixes the order between games', () => {
    const orders = new Set<string>();
    for (let seed = 1; seed <= 50; seed++)
      orders.add(sequence(['a', 'b', 'c', 'd'], 4, seed).join());
    expect(orders.size).toBeGreaterThan(5);
  });

  it('ignores shown photos that were deleted in the meantime', () => {
    expect(pickPhoto(['a', 'b'], ['gone', 'a'], seededRng(1))).toBe('b');
  });
});

describe('shuffle', () => {
  it('keeps all items and does not change the input', () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8];
    const result = shuffle(input, seededRng(3));
    expect(input).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect([...result].sort((a, b) => a - b)).toEqual(input);
    expect(result).not.toEqual(input);
  });
});

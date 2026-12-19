/** Helpers for tests only. */
import type { Rng } from './types';

/** Small deterministic generator (mulberry32). */
export function seededRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function playerId(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

export function photoFile(player: number, index: number): string {
  return `${String(player).padStart(8, '0')}-0000-4000-8000-${String(index).padStart(12, '0')}.jpg`;
}

/** A roster with the given gift counts, e.g. roster(4, 4, 4). */
export function roster(...gifts: number[]): { id: string; gifts: number }[] {
  return gifts.map((count, index) => ({ id: playerId(index + 1), gifts: count }));
}

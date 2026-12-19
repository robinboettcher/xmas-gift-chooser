import { describe, expect, it } from 'vitest';
import { seededRng } from '../../../core/testing';
import { VARIANTS, pickVariant } from './variants';

describe('pickVariant', () => {
  it('offers at least four different looks', () => {
    expect(VARIANTS.length).toBeGreaterThanOrEqual(4);
    expect(new Set(VARIANTS.map((v) => v.id)).size).toBe(VARIANTS.length);
    expect(new Set(VARIANTS.map((v) => v.particle)).size).toBe(VARIANTS.length);
  });

  it('never picks the same variant twice in a row and uses all of them', () => {
    const rng = seededRng(4);
    const seen = new Set<string>();
    let previous: string | undefined;
    for (let i = 0; i < 400; i++) {
      const variant = pickVariant(previous, rng);
      expect(variant.id).not.toBe(previous);
      seen.add(variant.id);
      previous = variant.id;
    }
    expect(seen.size).toBe(VARIANTS.length);
  });
});

import { describe, expect, it } from 'vitest';
import { spring } from './spring';

function sample(ease: (p: number) => number): number[] {
  return Array.from({ length: 101 }, (_, i) => ease(i / 100));
}

describe('spring', () => {
  it('starts at 0 and ends exactly at 1', () => {
    for (const [damping, response] of [
      [1, 0.4],
      [0.8, 0.3],
      [0.55, 0.45],
    ] as const) {
      const { ease } = spring(damping, response);
      expect(ease(0)).toBeCloseTo(0, 5);
      expect(ease(1)).toBe(1);
    }
  });

  it('does not overshoot when critically damped', () => {
    const values = sample(spring(1, 0.4).ease);
    expect(Math.max(...values)).toBeLessThanOrEqual(1.0001);
    values.forEach((value, i) => {
      if (i > 0) expect(value).toBeGreaterThanOrEqual((values[i - 1] as number) - 1e-9);
    });
  });

  it('overshoots when under-damped, more with less damping', () => {
    const gentle = Math.max(...sample(spring(0.8, 0.4).ease));
    const bouncy = Math.max(...sample(spring(0.5, 0.4).ease));
    expect(gentle).toBeGreaterThan(1.005);
    expect(bouncy).toBeGreaterThan(gentle);
  });

  it('settles faster with a shorter response', () => {
    expect(spring(1, 0.3).duration).toBeLessThan(spring(1, 0.6).duration);
  });
});

import { describe, expect, it } from 'vitest';
import { JINGLES, frequencyOf, spanOf } from './jingles';

describe('jingles', () => {
  it('offers many different tunes with unique names', () => {
    expect(JINGLES.length).toBeGreaterThanOrEqual(15);
    expect(new Set(JINGLES.map((jingle) => jingle.id)).size).toBe(JINGLES.length);
  });

  it('keeps every tune short, so it never runs into the next door', () => {
    for (const jingle of JINGLES) {
      expect(spanOf(jingle), jingle.id).toBeLessThanOrEqual(1.8);
      expect(jingle.steps.length, jingle.id).toBeGreaterThanOrEqual(2);
    }
  });

  it('only uses notes an ear and a TV speaker can handle', () => {
    for (const jingle of JINGLES) {
      expect(jingle.instruments.length, jingle.id).toBeGreaterThan(0);
      expect(jingle.beat, jingle.id).toBeGreaterThan(0);
      for (const [pitch, beats, level = 1] of jingle.steps) {
        const pitches = typeof pitch === 'number' ? [pitch] : pitch;
        expect(pitches.length, jingle.id).toBeGreaterThan(0);
        for (const semitones of pitches) {
          const frequency = frequencyOf(jingle.root + semitones);
          expect(frequency, jingle.id).toBeGreaterThanOrEqual(190);
          expect(frequency, jingle.id).toBeLessThanOrEqual(2200);
        }
        expect(beats, jingle.id).toBeGreaterThan(0);
        expect(level, jingle.id).toBeGreaterThan(0);
        expect(level, jingle.id).toBeLessThanOrEqual(1);
      }
    }
  });

  it('ends every tune on a long note', () => {
    for (const jingle of JINGLES) {
      const last = jingle.steps[jingle.steps.length - 1];
      expect(last?.[1], jingle.id).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('frequencyOf', () => {
  it('knows the concert pitch and its octaves', () => {
    expect(frequencyOf(69)).toBeCloseTo(440);
    expect(frequencyOf(81)).toBeCloseTo(880);
    expect(frequencyOf(60)).toBeCloseTo(261.63, 1);
  });
});

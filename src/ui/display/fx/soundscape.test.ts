import { describe, expect, it } from 'vitest';
import { seededRng } from '../../../core/testing';
import { JINGLES } from './jingles';
import { Bag, KNOCKS, OPENINGS, SUSPENSES, SoundPicker } from './soundscape';

describe('Bag', () => {
  it('hands out every item once before any comes again', () => {
    const rng = seededRng(7);
    const items = ['a', 'b', 'c', 'd', 'e'];
    const bag = new Bag(items);
    for (let round = 0; round < 50; round++) {
      const drawn = items.map(() => bag.next(rng));
      expect([...drawn].sort()).toEqual(items);
    }
  });

  it('never hands out the same item twice in a row, also across rounds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = seededRng(seed);
      const bag = new Bag(['a', 'b', 'c']);
      let previous: string | undefined;
      for (let i = 0; i < 300; i++) {
        const item = bag.next(rng);
        expect(item).not.toBe(previous);
        previous = item;
      }
    }
  });

  it('copes with a single item and refuses an empty list', () => {
    const bag = new Bag(['only']);
    expect([bag.next(Math.random), bag.next(Math.random)]).toEqual(['only', 'only']);
    expect(() => new Bag([])).toThrow();
  });
});

describe('SoundPicker', () => {
  it('uses every sound of every moment within one long evening', () => {
    const rng = seededRng(3);
    const picker = new SoundPicker();
    const seen = {
      suspense: new Set<string>(),
      knock: new Set<string>(),
      opening: new Set<string>(),
      jingle: new Set<string>(),
    };
    for (let door = 0; door < JINGLES.length; door++) {
      const sounds = picker.next(rng);
      seen.suspense.add(sounds.suspense);
      seen.knock.add(sounds.knock);
      seen.opening.add(sounds.opening);
      seen.jingle.add(sounds.jingle.id);
    }
    expect(seen.suspense.size).toBe(SUSPENSES.length);
    expect(seen.knock.size).toBe(KNOCKS.length);
    expect(seen.opening.size).toBe(OPENINGS.length);
    expect(seen.jingle.size).toBe(JINGLES.length);
  });

  it('never repeats a moment from one door to the next', () => {
    const rng = seededRng(11);
    const picker = new SoundPicker();
    let previous = picker.next(rng);
    for (let door = 0; door < 500; door++) {
      const sounds = picker.next(rng);
      expect(sounds.suspense).not.toBe(previous.suspense);
      expect(sounds.knock).not.toBe(previous.knock);
      expect(sounds.opening).not.toBe(previous.opening);
      expect(sounds.jingle.id).not.toBe(previous.jingle.id);
      previous = sounds;
    }
  });

  it('plays a tune on an instrument that suits it', () => {
    const rng = seededRng(5);
    const picker = new SoundPicker();
    for (let door = 0; door < 300; door++) {
      const sounds = picker.next(rng);
      expect(sounds.jingle.instruments).toContain(sounds.instrument);
    }
  });
});

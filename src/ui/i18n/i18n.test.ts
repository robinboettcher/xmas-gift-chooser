import { afterEach, describe, expect, it } from 'vitest';
import { newGame, openDoor, setMode } from '../../core/game';
import type { Player } from '../../core/types';
import {
  afterwardsText,
  giftTitle,
  openError,
  pickWords,
  progressText,
  remainingText,
  statusLine,
} from '../text';
import { MESSAGES, language, languageOf, onLanguage, otherLanguage, setLanguage, t } from './index';

const players: Player[] = [
  { id: '00000000-0000-4000-8000-000000000001', name: 'Person 1', gifts: 2, photos: [] },
  { id: '00000000-0000-4000-8000-000000000002', name: 'Person 2', gifts: 1, photos: [] },
];

/** Every entry of a dictionary as "path: kind". */
function shape(value: unknown, path = ''): string[] {
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, entry]) => shape(entry, `${path}.${key}`));
  }
  return [`${path}: ${typeof value}`];
}

afterEach(() => {
  setLanguage('en');
});

describe('dictionaries', () => {
  it('offer the same entries in both languages', () => {
    expect(shape(MESSAGES.en).sort()).toEqual(shape(MESSAGES.de).sort());
  });

  it('leave no entry empty', () => {
    for (const messages of Object.values(MESSAGES)) {
      const texts = JSON.stringify(messages, (_key, value: unknown) =>
        typeof value === 'function' ? undefined : value,
      );
      expect(texts).not.toContain('""');
    }
  });

  it('use singular and plural', () => {
    expect(MESSAGES.en.setup.summary(1, 1, 'doors')).toBe('1 person, 1 door');
    expect(MESSAGES.en.setup.summary(6, 24, 'doors')).toBe('6 people, 24 doors');
    expect(MESSAGES.en.setup.summary(6, 24, 'tree')).toBe('6 people, 24 parcels');
    expect(MESSAGES.en.setup.summary(2, 1, 'race')).toBe('2 people, 1 gift');
    expect(MESSAGES.de.setup.summary(1, 1, 'doors')).toBe('1 Person, 1 Türchen');
    expect(MESSAGES.de.setup.summary(6, 24, 'doors')).toBe('6 Personen, 24 Türchen');
    expect(MESSAGES.de.setup.summary(6, 24, 'tree')).toBe('6 Personen, 24 Päckchen');
    expect(MESSAGES.de.setup.summary(6, 24, 'race')).toBe('6 Personen, 24 Geschenke');
    expect(MESSAGES.en.setup.photoHint(0, 3)).toBe('No photo yet');
    expect(MESSAGES.en.setup.photoHint(1, 1)).toBe('1 photo for 1 gift');
    expect(MESSAGES.en.setup.photoHint(2, 3)).toBe('2 photos for 3 gifts');
    expect(MESSAGES.de.setup.photoHint(2, 3)).toBe('2 Fotos für 3 Geschenke');
    expect(MESSAGES.en.game.afterwards(0, 'Person 1')).toBe('That was the last gift for Person 1.');
    expect(MESSAGES.en.game.afterwards(1, 'Person 1')).toContain('1 more gift is waiting');
    expect(MESSAGES.en.game.afterwards(2, 'Person 1')).toContain('2 more gifts are waiting');
    expect(MESSAGES.de.game.afterwards(1, 'Person 1')).toContain('wartet noch 1 Geschenk');
    expect(MESSAGES.de.game.afterwards(2, 'Person 1')).toContain('warten noch 2 Geschenke');
  });
});

describe('language', () => {
  it('follows the browser: German for German, English for everybody else', () => {
    expect(languageOf('de')).toBe('de');
    expect(languageOf('de-AT')).toBe('de');
    expect(languageOf('DE-ch')).toBe('de');
    expect(languageOf('en-US')).toBe('en');
    expect(languageOf('fr-FR')).toBe('en');
    expect(languageOf(undefined)).toBe('en');
  });

  it('switches the wording and tells whoever registered', () => {
    setLanguage('en');
    const owner = {};
    let calls = 0;
    onLanguage(owner, () => calls++);
    expect(setLanguage('de')).toBe(true);
    expect(language()).toBe('de');
    expect(otherLanguage()).toBe('en');
    expect(t().common.cancel).toBe('Abbrechen');
    expect(calls).toBe(1);
    expect(setLanguage('de')).toBe(false);
    expect(calls).toBe(1);
    setLanguage('en');
    expect(t().common.cancel).toBe('Cancel');
    expect(calls).toBe(2);
  });

  it('names the other language in that language', () => {
    expect(MESSAGES.de.switchTo).toBe('English');
    expect(MESSAGES.en.switchTo).toBe('Deutsch');
  });
});

describe('lines about the game', () => {
  const start = newGame(players, () => 0, { mode: 'doors', counts: true });
  const first = start.doors[0]!.number;
  const opened = openDoor(
    start,
    first,
    () => [],
    () => 0,
  );
  const winner = players.find((p) => p.id === opened.doors[0]!.openedBy)!;

  it('are written in German', () => {
    setLanguage('de');
    expect(statusLine(start, players, null).before).toBe('Wer öffnet das erste Türchen?');
    expect(statusLine(start, players, 7).before).toBe('Türchen 7 geht auf …');
    expect(statusLine({ ...opened, reveal: undefined }, players, null)).toEqual({
      before: '',
      strong: winner.name,
      after: ' wählt das nächste Türchen',
    });
    expect(progressText(opened)).toBe('1 von 3 Geschenken ausgepackt');
    expect(remainingText(2)).toBe('noch 2');
    expect(remainingText(0)).toBe('fertig');
    expect(afterwardsText(opened, players, first)).toContain(winner.name);
    expect(openError(start, 'already-open', 4)).toBe('Türchen 4 ist schon offen');

    // under the tree the same sentences speak of parcels
    const tree = setMode(start, 'tree');
    expect(statusLine(tree, players, null).before).toBe('Wer sucht das erste Päckchen aus?');
    expect(statusLine(tree, players, 7).before).toBe('Päckchen 7 geht auf …');
    expect(giftTitle(setMode(opened, 'tree'), first)).toBe(`Päckchen ${first}`);
    expect(giftTitle(opened, first)).toBe(`Türchen ${first}`);
    expect(giftTitle(setMode(opened, 'race'), first)).toBe('Geschenk 1');
    expect(openError(tree, 'unknown-door', 99)).toBe('Päckchen 99 gibt es nicht');
    expect(pickWords(tree).random).toBe('Zufälliges Päckchen');
    expect(pickWords(start).random).toBe('Zufälliges Türchen');
  });

  it('are written in English', () => {
    setLanguage('en');
    expect(statusLine(start, players, null).before).toBe('Who opens the first door?');
    expect(statusLine(start, players, 7).before).toBe('Door 7 is opening …');
    expect(statusLine({ ...opened, reveal: undefined }, players, null)).toEqual({
      before: '',
      strong: winner.name,
      after: ' picks the next door',
    });
    expect(progressText(opened)).toBe('1 of 3 gifts unwrapped');
    expect(remainingText(2)).toBe('2 left');
    expect(remainingText(0)).toBe('done');
    expect(afterwardsText(opened, players, first)).toContain(winner.name);
    expect(openError(start, 'unknown-door', 99)).toBe('There is no door 99');
  });
});

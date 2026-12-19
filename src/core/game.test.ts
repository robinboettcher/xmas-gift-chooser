import { describe, expect, it } from 'vitest';
import {
  canOpen,
  closeReveal,
  closedDoors,
  findDoor,
  isConsistent,
  isFinished,
  lastDrawn,
  matchesRoster,
  newGame,
  openDoor,
  randomClosedDoor,
  remainingFor,
  setSound,
  undo,
  unwrappedBy,
} from './game';
import { photoFile, playerId, roster, seededRng } from './testing';
import type { GameState, Rng } from './types';

const noPhotos = (_playerId: string): readonly string[] => [];

/** Opens the next closed door and closes the reveal, like one round at the TV. */
function playRound(state: GameState, rng: Rng, photosOf = noPhotos): GameState {
  const door = randomClosedDoor(state, rng);
  if (door === undefined) throw new Error('no closed door');
  return closeReveal(openDoor(state, door, photosOf, rng));
}

function playAll(state: GameState, rng: Rng, photosOf = noPhotos): GameState {
  while (!isFinished(state)) state = playRound(state, rng, photosOf);
  return state;
}

describe('newGame', () => {
  it('creates one door per gift with shuffled numbers', () => {
    const game = newGame(roster(4, 4, 4, 4, 4, 4), seededRng(1));
    expect(game.doors).toHaveLength(24);
    const numbers = game.doors.map((d) => d.number);
    expect([...numbers].sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(numbers).not.toEqual(Array.from({ length: 24 }, (_, i) => i + 1));
    expect(game.history).toEqual([]);
    expect(game.reveal).toBeUndefined();
    expect(isConsistent(game)).toBe(true);
  });
});

describe('openDoor', () => {
  it('draws a person, records the door and shows the reveal', () => {
    const game = newGame(roster(2, 2), seededRng(1));
    const opened = openDoor(game, 3, noPhotos, seededRng(2));
    const door = findDoor(opened, 3);
    expect(door?.openedBy).toBeDefined();
    expect(opened.history).toEqual([3]);
    expect(opened.reveal).toBe(3);
    expect(lastDrawn(opened)).toBe(door?.openedBy);
    expect(remainingFor(opened, door?.openedBy ?? '')).toBe(1);
    expect(game.history).toEqual([]); // the input is not changed
  });

  it('refuses unknown doors, open doors and doors while a reveal is shown', () => {
    const game = newGame(roster(2, 2), seededRng(1));
    expect(canOpen(game, 5)).toBe('unknown-door');
    expect(canOpen(game, 0)).toBe('unknown-door');
    const opened = openDoor(game, 1, noPhotos, seededRng(2));
    expect(canOpen(opened, 2)).toBe('reveal-open');
    expect(canOpen(closeReveal(opened), 1)).toBe('already-open');
    expect(canOpen(closeReveal(opened), 2)).toBeNull();
    expect(() => openDoor(opened, 2, noPhotos, seededRng(3))).toThrow();
  });

  it('lets everybody unwrap exactly their number of gifts over 1000 games', () => {
    const distributions = [
      [4, 4, 4, 4, 4, 4],
      [8, 2, 2, 1, 1, 1],
      [1, 1],
      [6, 5, 4, 3, 2, 1],
      [12, 1, 3],
    ];
    for (const gifts of distributions) {
      for (let seed = 1; seed <= 200; seed++) {
        const rng = seededRng(seed);
        const players = roster(...gifts);
        const done = playAll(newGame(players, rng), rng);
        players.forEach((p) => expect(unwrappedBy(done, p.id)).toBe(p.gifts));
        expect(closedDoors(done)).toEqual([]);
        expect(isConsistent(done)).toBe(true);
      }
    }
  });

  it('never has the same person twice in a row with 6 x 4 gifts', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = seededRng(seed);
      const done = playAll(newGame(roster(4, 4, 4, 4, 4, 4), rng), rng);
      const order = done.history.map((n) => findDoor(done, n)?.openedBy);
      order.forEach((id, i) => {
        if (i > 0) expect(id).not.toBe(order[i - 1]);
      });
    }
  });
});

describe('photos', () => {
  const players = roster(4, 4);
  const first = playerId(1);

  function photosShown(state: GameState, id: string): (string | undefined)[] {
    return state.history
      .map((n) => findDoor(state, n))
      .filter((door) => door?.openedBy === id)
      .map((door) => door?.photo);
  }

  it('shows each of four photos exactly once for four gifts', () => {
    const photos = [1, 2, 3, 4].map((i) => photoFile(1, i));
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seededRng(seed);
      const done = playAll(newGame(players, rng), rng, (id) => (id === first ? photos : []));
      expect([...photosShown(done, first)].sort()).toEqual(photos);
      expect(photosShown(done, playerId(2))).toEqual([undefined, undefined, undefined, undefined]);
    }
  });

  it('never shows the same photo twice in a row with two photos for four gifts', () => {
    const photos = [photoFile(1, 1), photoFile(1, 2)];
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seededRng(seed);
      const done = playAll(newGame(players, rng), rng, (id) => (id === first ? photos : []));
      const shown = photosShown(done, first);
      shown.forEach((photo, i) => {
        if (i > 0) expect(photo).not.toBe(shown[i - 1]);
      });
    }
  });

  it('gives the photo back on undo', () => {
    const photos = [photoFile(1, 1), photoFile(1, 2)];
    const rng = seededRng(7);
    let state = newGame(roster(2, 1), rng);
    state = openDoor(state, 1, () => photos, rng);
    const before = closeReveal(state);
    const next = openDoor(before, 2, () => photos, rng);
    expect(undo(next)).toEqual(before);
  });
});

describe('undo', () => {
  it('restores the previous state exactly', () => {
    const rng = seededRng(11);
    const game = newGame(roster(3, 3, 3), rng);
    const opened = openDoor(game, 4, noPhotos, rng);
    expect(undo(opened)).toEqual(game);
    expect(undo(closeReveal(opened))).toEqual(game);
  });

  it('works several times in a row, back to the start', () => {
    const rng = seededRng(5);
    const states: GameState[] = [newGame(roster(4, 3, 2), rng)];
    for (let i = 0; i < 9; i++) {
      states.push(playRound(states[states.length - 1] as GameState, rng));
    }
    let state = states[states.length - 1] as GameState;
    for (let i = states.length - 2; i >= 0; i--) {
      state = undo(state);
      expect(state).toEqual(states[i]);
    }
    expect(undo(state)).toBe(state); // nothing left to undo
  });

  it('allows to continue the game after an undo', () => {
    const rng = seededRng(9);
    const players = roster(3, 3);
    let state = newGame(players, rng);
    state = playRound(state, rng);
    state = playRound(state, rng);
    state = undo(state);
    state = playAll(state, rng);
    players.forEach((p) => expect(unwrappedBy(state, p.id)).toBe(3));
  });
});

describe('helpers', () => {
  it('detects a changed roster', () => {
    const game = newGame(roster(2, 3), seededRng(1));
    expect(matchesRoster(game, roster(2, 3))).toBe(true);
    expect(matchesRoster(game, [...roster(2, 3)].reverse())).toBe(true);
    expect(matchesRoster(game, roster(2, 4))).toBe(false);
    expect(matchesRoster(game, roster(2, 3, 1))).toBe(false);
    expect(matchesRoster(game, roster(2))).toBe(false);
  });

  it('toggles the sound without touching anything else', () => {
    const game = newGame(roster(1, 1), seededRng(1));
    expect(setSound(game, false)).toEqual({ ...game, sound: false });
    expect(setSound(game, true)).toBe(game);
  });

  it('rejects inconsistent states', () => {
    const game = openDoor(newGame(roster(2, 2), seededRng(1)), 1, noPhotos, seededRng(2));
    expect(isConsistent(game)).toBe(true);
    expect(isConsistent({ ...game, history: [] })).toBe(false);
    expect(isConsistent({ ...game, reveal: 2 })).toBe(false);
    expect(isConsistent({ ...game, doors: game.doors.slice(1) })).toBe(false);
    expect(isConsistent({ ...game, roster: roster(2, 2, 1) })).toBe(false);
    expect(
      isConsistent({
        ...game,
        doors: game.doors.map((d) => (d.number === 1 ? { ...d, openedBy: playerId(9) } : d)),
      }),
    ).toBe(false);
  });
});

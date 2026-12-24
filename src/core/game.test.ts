import { describe, expect, it } from 'vitest';
import {
  adjustGame,
  answerQuestion,
  askedFor,
  asksQuestions,
  canAdjust,
  canOpen,
  canPass,
  closeReveal,
  closedDoors,
  findDoor,
  isConsistent,
  isFinished,
  isPaused,
  isStrict,
  lastDrawn,
  matchesRoster,
  modeOf,
  needsRightAnswer,
  newGame,
  openDoor,
  passDoor,
  playsRounds,
  quizLeaders,
  randomClosedDoor,
  remainingFor,
  setCounts,
  setMode,
  setPaused,
  setQuiz,
  setRounds,
  setSound,
  setStrict,
  settingsOf,
  showsCounts,
  starsOf,
  staysWrapped,
  stillUnwrapping,
  undo,
  unwrappedBy,
} from './game';
import { ANSWERS, answerOrder, questionAt } from './quiz';
import { GameStateSchema, LIMITS, parse } from '../shared/schema';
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

describe('passDoor', () => {
  const holder = (state: GameState): string => {
    const door = state.reveal === undefined ? undefined : findDoor(state, state.reveal);
    if (door?.openedBy === undefined) throw new Error('no reveal');
    return door.openedBy;
  };

  it('hands the door to somebody else and gives the gift back', () => {
    const game = openDoor(newGame(roster(2, 2, 2), seededRng(1)), 4, noPhotos, seededRng(2));
    const absent = holder(game);
    expect(canPass(game)).toBe(true);

    const passed = passDoor(game, noPhotos, seededRng(3));
    expect(holder(passed)).not.toBe(absent);
    expect(passed.reveal).toBe(4);
    expect(passed.history).toEqual([4]);
    expect(passed.passed).toEqual([absent]);
    expect(remainingFor(passed, absent)).toBe(2);
    expect(remainingFor(passed, holder(passed))).toBe(1);
    expect(isConsistent(passed)).toBe(true);
    expect(game.passed).toBeUndefined(); // the input is not changed
  });

  it('never draws somebody who already passed for this door', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seededRng(seed);
      let game = openDoor(newGame(roster(3, 3, 3, 3), rng), 1, noPhotos, rng);
      const seen = [holder(game)];
      while (canPass(game)) {
        game = passDoor(game, noPhotos, rng);
        expect(seen).not.toContain(holder(game));
        seen.push(holder(game));
      }
      // everybody had their turn, the last person has to take it
      expect(seen).toHaveLength(4);
      expect(passDoor(game, noPhotos, rng)).toBe(game);
    }
  });

  it('is not possible without a reveal or when nobody else has a gift left', () => {
    const game = newGame(roster(1, 2), seededRng(1));
    expect(canPass(game)).toBe(false);
    expect(passDoor(game, noPhotos, seededRng(2))).toBe(game);

    // play until only one person has gifts left
    const rng = seededRng(5);
    let state = game;
    while (remainingFor(state, playerId(1)) > 0) state = playRound(state, rng);
    const last = randomClosedDoor(state, rng);
    if (last === undefined) throw new Error('no closed door');
    const alone = openDoor(state, last, noPhotos, rng);
    expect(holder(alone)).toBe(playerId(2));
    expect(canPass(alone)).toBe(false);
  });

  it('forgets who passed when the reveal closes or the door is undone', () => {
    const game = openDoor(newGame(roster(2, 2, 2), seededRng(1)), 2, noPhotos, seededRng(2));
    const passed = passDoor(game, noPhotos, seededRng(3));
    expect(closeReveal(passed).passed).toBeUndefined();
    expect(isConsistent(closeReveal(passed))).toBe(true);
    expect(undo(passed)).toEqual(undo(game));
  });

  it('shows a photo of the new person and gives it back with the door', () => {
    const photosOf = (id: string): readonly string[] => {
      const index = Number(id.slice(-2));
      return [photoFile(index, 1), photoFile(index, 2)];
    };
    const game = openDoor(newGame(roster(2, 2), seededRng(1)), 1, photosOf, seededRng(2));
    const passed = passDoor(game, photosOf, seededRng(3));
    expect(photosOf(holder(passed))).toContain(findDoor(passed, 1)?.photo);
  });

  it('keeps every game fair: everybody still unwraps exactly their gifts', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rng = seededRng(seed);
      const people = roster(4, 3, 1, 5);
      let game = newGame(people, rng);
      while (!isFinished(game)) {
        const door = randomClosedDoor(game, rng);
        if (door === undefined) throw new Error('no closed door');
        game = openDoor(game, door, noPhotos, rng);
        // every third reveal the person is "not in the room", sometimes twice
        while (rng() < 0.35 && canPass(game)) game = passDoor(game, noPhotos, rng);
        expect(isConsistent(game)).toBe(true);
        game = closeReveal(game);
      }
      for (const person of people) expect(remainingFor(game, person.id)).toBe(0);
    }
  });
});

describe('pause', () => {
  it('starts and ends a break without touching anything else', () => {
    const game = newGame(roster(1, 1), seededRng(1));
    expect(isPaused(game)).toBe(false);
    expect(setPaused(game, false)).toBe(game);
    const paused = setPaused(game, true);
    expect(isPaused(paused)).toBe(true);
    expect(paused).toEqual({ ...game, paused: true });
    expect(setPaused(paused, true)).toBe(paused);
    expect(isConsistent(paused)).toBe(true);
    expect(setPaused(paused, false)).toEqual(game);
  });

  it('does not start while a reveal stands', () => {
    const game = openDoor(newGame(roster(2, 2), seededRng(1)), 1, noPhotos, seededRng(2));
    expect(setPaused(game, true)).toBe(game);
    expect(isConsistent({ ...game, paused: true })).toBe(false);
    expect(isPaused(setPaused(closeReveal(game), true))).toBe(true);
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

  it('hides and shows the gift counts without touching anything else', () => {
    // a new game keeps it a secret how many gifts are left for whom
    const secret = newGame(roster(1, 1), seededRng(1));
    expect(showsCounts(secret)).toBe(false);
    expect(setCounts(secret, false)).toBe(secret);
    const open = setCounts(secret, true);
    expect(showsCounts(open)).toBe(true);
    expect(open).toEqual({ ...secret, counts: true });
    expect(setCounts(open, true)).toBe(open);
    // hidden again, the state is exactly the one from before
    expect(setCounts(open, false)).toEqual(secret);
    expect(isConsistent(open)).toBe(true);
  });

  it('keeps the choice about the gift counts for a new calendar', () => {
    const open = setCounts(newGame(roster(1, 1), seededRng(1)), true);
    expect(showsCounts(newGame(roster(1, 1), seededRng(2), settingsOf(open)))).toBe(true);
    const secret = setCounts(open, false);
    expect(showsCounts(newGame(roster(1, 1), seededRng(2), settingsOf(secret)))).toBe(false);
  });

  it('reads a game of an older version as before, and starts the next one with the defaults', () => {
    // older versions stored neither the look nor a shown list of gifts
    const { counts: _counts, mode: _mode, ...old } = newGame(roster(1, 1), seededRng(1));
    expect(isConsistent(old)).toBe(true);
    expect(showsCounts(old)).toBe(true);
    expect(modeOf(old)).toBe('doors');
    const next = newGame(roster(1, 1), seededRng(2), settingsOf(old));
    expect(showsCounts(next)).toBe(false);
    expect(modeOf(next)).toBe('tree');
  });

  it('carries the choice to hide the counts into a new and an adjusted calendar', () => {
    expect(showsCounts(newGame(roster(1, 1), seededRng(1), { counts: false }))).toBe(false);
    expect(showsCounts(newGame(roster(1, 1), seededRng(1), { counts: true }))).toBe(true);
    const secret = setCounts(newGame(roster(2, 2), seededRng(1), { counts: true }), false);
    const grown = adjustGame(secret, roster(2, 3));
    expect(grown && showsCounts(grown)).toBe(false);
  });

  it('rejects inconsistent states', () => {
    const game = openDoor(newGame(roster(2, 2), seededRng(1)), 1, noPhotos, seededRng(2));
    expect(isConsistent(game)).toBe(true);
    expect(isConsistent({ ...game, history: [] })).toBe(false);
    expect(isConsistent({ ...game, reveal: 2 })).toBe(false);
    expect(isConsistent({ ...game, doors: game.doors.slice(1) })).toBe(false);
    expect(isConsistent({ ...game, roster: roster(2, 2, 1) })).toBe(false);
    const holder = findDoor(game, 1)?.openedBy ?? '';
    const other = holder === playerId(1) ? playerId(2) : playerId(1);
    expect(isConsistent({ ...game, passed: [other] })).toBe(true);
    expect(isConsistent({ ...game, passed: [holder] })).toBe(false);
    expect(isConsistent({ ...game, passed: [other, other] })).toBe(false);
    expect(isConsistent({ ...game, passed: [playerId(9)] })).toBe(false);
    expect(isConsistent({ ...closeReveal(game), passed: [other] })).toBe(false);
    expect(
      isConsistent({
        ...game,
        doors: game.doors.map((d) => (d.number === 1 ? { ...d, openedBy: playerId(9) } : d)),
      }),
    ).toBe(false);
  });
});

describe('adjustGame', () => {
  /** A calendar for three people with three gifts each, with `rounds` doors opened. */
  function running(rounds: number): GameState {
    let game = newGame(roster(3, 3, 3), seededRng(21));
    const rng = seededRng(22);
    for (let i = 0; i < rounds; i++) game = playRound(game, rng);
    return game;
  }

  const opened = (state: GameState) => state.doors.filter((door) => door.openedBy !== undefined);

  it('adds a door for a gift that turned up late and keeps every open door', () => {
    const game = running(4);
    const next = adjustGame(game, roster(3, 4, 3));
    expect(next).not.toBeNull();
    if (!next) return;
    expect(next.doors.length).toBe(10);
    expect(next.doors.slice(0, 9)).toEqual(game.doors);
    expect(next.doors[9]).toEqual({ number: 10 });
    expect(next.history).toEqual(game.history);
    expect(remainingFor(next, playerId(2))).toBe(remainingFor(game, playerId(2)) + 1);
    expect(isConsistent(next)).toBe(true);
  });

  it('takes surplus doors from the closed ones, highest number first', () => {
    const game = running(4);
    // everybody keeps only what they already unwrapped, at least one gift
    const next = adjustGame(
      game,
      [1, 2, 3].map((n) => ({
        id: playerId(n),
        gifts: Math.max(1, unwrappedBy(game, playerId(n))),
      })),
    );
    expect(next).not.toBeNull();
    if (!next) return;
    const total = next.roster.reduce((sum, r) => sum + r.gifts, 0);
    expect(next.doors.length).toBe(total);
    expect(opened(next)).toEqual(opened(game));
    const gone = game.doors.filter((door) => !next.doors.some((d) => d.number === door.number));
    expect(gone.length).toBeGreaterThan(0);
    const stillClosed = next.doors.filter((door) => door.openedBy === undefined);
    for (const door of gone) {
      expect(door.openedBy).toBeUndefined();
      expect(stillClosed.every((closed) => closed.number < door.number)).toBe(true);
    }
    expect(isConsistent(next)).toBe(true);
  });

  it('fills the lowest free numbers when doors come back', () => {
    const smaller = adjustGame(running(2), roster(3, 3, 1));
    expect(smaller).not.toBeNull();
    if (!smaller) return;
    const numbers = (state: GameState) =>
      state.doors.map((door) => door.number).sort((a, b) => a - b);
    const again = adjustGame(smaller, roster(3, 3, 3));
    expect(again && numbers(again)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it('lets a new person join and a person without opened gifts leave', () => {
    let game = newGame(roster(2, 2, 2), seededRng(5));
    game = closeReveal(openDoor(game, 1, noPhotos, () => 0)); // person 1 unwraps
    expect(unwrappedBy(game, playerId(1))).toBe(1);
    const next = adjustGame(game, [
      { id: playerId(1), gifts: 2 },
      { id: playerId(2), gifts: 2 },
      { id: playerId(4), gifts: 3 },
    ]);
    expect(next?.roster.map((r) => r.id)).toEqual([playerId(1), playerId(2), playerId(4)]);
    expect(next?.doors.length).toBe(7);
    expect(next && isConsistent(next)).toBe(true);
  });

  it('refuses when somebody who already unwrapped is removed or gets too few gifts', () => {
    const game = running(6);
    const busy = [1, 2, 3].find((n) => unwrappedBy(game, playerId(n)) >= 2) ?? 1;
    const others = [1, 2, 3].filter((n) => n !== busy).map((n) => ({ id: playerId(n), gifts: 3 }));
    expect(canAdjust(game, others)).toBe(false);
    expect(adjustGame(game, others)).toBeNull();
    const tooFew = [...others, { id: playerId(busy), gifts: 1 }];
    expect(canAdjust(game, tooFew)).toBe(false);
    expect(adjustGame(game, tooFew)).toBeNull();
    const exact = [...others, { id: playerId(busy), gifts: unwrappedBy(game, playerId(busy)) }];
    expect(canAdjust(game, exact)).toBe(true);
  });

  it('keeps an open reveal and stays fair until the last door', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const rng = seededRng(seed);
      let game = newGame(roster(3, 3, 3), rng);
      for (let i = 0; i < 4; i++) game = playRound(game, rng);
      const door = randomClosedDoor(game, rng) as number;
      game = openDoor(game, door, noPhotos, rng);
      const grown = adjustGame(game, roster(5, 3, 4));
      expect(grown?.reveal).toBe(door);
      if (!grown) return;
      const done = playAll(closeReveal(grown), rng);
      expect(isConsistent(done)).toBe(true);
      expect([1, 2, 3].map((n) => unwrappedBy(done, playerId(n)))).toEqual([5, 3, 4]);
    }
  });

  it('forgets a person who passed for the open reveal and then leaves', () => {
    let game = openDoor(newGame(roster(2, 2, 2), seededRng(1)), 1, noPhotos, seededRng(2));
    game = passDoor(game, noPhotos, seededRng(3));
    const [absent] = game.passed ?? [];
    const stays = adjustGame(game, roster(2, 2, 3));
    expect(stays?.passed).toEqual([absent]);
    const left = adjustGame(
      game,
      roster(2, 2, 2).filter((r) => r.id !== absent),
    );
    expect(left?.passed).toBeUndefined();
    expect(left && isConsistent(left)).toBe(true);
  });

  it('can finish a calendar by removing its last closed doors', () => {
    let game = newGame(roster(2, 2), seededRng(9));
    const rng = seededRng(10);
    for (let i = 0; i < 2; i++) game = playRound(game, rng);
    const rest = [1, 2].map((n) => ({
      id: playerId(n),
      gifts: Math.max(1, unwrappedBy(game, playerId(n))),
    }));
    const next = adjustGame(game, rest);
    expect(next).not.toBeNull();
    if (next && rest.every((r) => r.gifts === unwrappedBy(game, r.id))) {
      expect(isFinished(next)).toBe(true);
    }
  });
});

describe('rounds', () => {
  /** who unwrapped, in the order of the evening */
  const orderOf = (state: GameState): (string | undefined)[] =>
    state.history.map((n) => findDoor(state, n)?.openedBy);

  it('are off unless the party chooses them', () => {
    const game = newGame(roster(2, 2), seededRng(1));
    expect(playsRounds(game)).toBe(false);
    expect(playsRounds(setRounds(game, true))).toBe(true);
    expect(setRounds(game, false)).toBe(game);
    expect(setRounds(setRounds(game, true), false)).toEqual(game);
  });

  it('give everybody a turn before anybody has the next one', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = seededRng(seed);
      const done = playAll(setRounds(newGame(roster(3, 3, 3, 3), rng), true), rng);
      const order = orderOf(done);
      for (let round = 0; round < 3; round++) {
        expect(new Set(order.slice(round * 4, round * 4 + 4)).size).toBe(4);
      }
      expect(isConsistent(done)).toBe(true);
    }
  });

  it('can start in the middle of the evening, then whoever is behind catches up', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = seededRng(seed);
      let game = newGame(roster(4, 4, 4), rng);
      for (let i = 0; i < 5; i++) game = playRound(game, rng);
      game = setRounds(game, true);
      while (!isFinished(game)) {
        const before = game;
        game = playRound(game, rng);
        const drawn = lastDrawn(game) as string;
        const fewest = Math.min(...stillUnwrapping(before).map((id) => unwrappedBy(before, id)));
        expect(unwrappedBy(before, drawn)).toBe(fewest);
      }
      roster(4, 4, 4).forEach((r) => expect(unwrappedBy(game, r.id)).toBe(4));
    }
  });

  it('let the next in line of the round step in for somebody who passes', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const rng = seededRng(seed);
      let game = setRounds(newGame(roster(2, 2, 2), rng), true);
      game = playRound(game, rng);
      const first = lastDrawn(game);
      game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
      const absent = lastDrawn(game);
      game = passDoor(game, noPhotos, rng);
      // two had no turn yet: one passed, so the other one steps in, not the first again
      expect(lastDrawn(game)).not.toBe(first);
      expect(lastDrawn(game)).not.toBe(absent);
      expect(isConsistent(game)).toBe(true);
    }
  });

  it('survive a new calendar together with the other choices of the evening', () => {
    let game = setMode(setRounds(newGame(roster(2, 2), seededRng(1)), true), 'race');
    game = setCounts(setSound(game, false), false);
    const next = newGame(roster(2, 2), seededRng(2), settingsOf(game));
    expect(playsRounds(next)).toBe(true);
    expect(modeOf(next)).toBe('race');
    expect(next.sound).toBe(false);
    expect(showsCounts(next)).toBe(false);
    expect(settingsOf(newGame(roster(2, 2), seededRng(3), settingsOf(next)))).toEqual(
      settingsOf(next),
    );
  });
});

describe('mode', () => {
  it('puts the gifts under the tree unless the party chooses another look', () => {
    const game = newGame(roster(2, 2), seededRng(1));
    expect(modeOf(game)).toBe('tree');
    const race = setMode(game, 'race');
    expect(modeOf(race)).toBe('race');
    expect(setMode(race, 'race')).toBe(race);
    expect(setMode(race, 'tree')).toEqual(game);
  });

  it('knows the doors and the race as other looks', () => {
    const game = newGame(roster(2, 2), seededRng(1));
    const doors = setMode(game, 'doors');
    expect(modeOf(doors)).toBe('doors');
    expect(modeOf(setMode(doors, 'race'))).toBe('race');
    expect(setMode(doors, 'tree')).toEqual(game);
  });

  it('starts a new game in the mode that was chosen', () => {
    for (const mode of ['doors', 'race', 'tree'] as const) {
      const game = newGame(roster(2, 2), seededRng(1), { mode });
      expect(modeOf(game)).toBe(mode);
      // the choice is stored, so a new calendar keeps it
      expect(settingsOf(game).mode).toBe(mode);
    }
  });

  it('can change in the middle of a game without touching doors or gifts', () => {
    const rng = seededRng(4);
    let game = newGame(roster(3, 3), rng);
    game = playRound(game, rng);
    const race = setMode(game, 'race');
    expect(race.doors).toBe(game.doors);
    expect(race.history).toBe(game.history);
    expect(isConsistent(playAll(race, rng))).toBe(true);
  });

  it('names who still has a gift to unwrap', () => {
    const rng = seededRng(6);
    let game = newGame(roster(1, 2), rng);
    expect(stillUnwrapping(game)).toEqual([playerId(1), playerId(2)]);
    while (unwrappedBy(game, playerId(1)) === 0) game = playRound(game, rng);
    expect(stillUnwrapping(game)).toEqual(isFinished(game) ? [] : [playerId(2)]);
  });
});

describe('quiz', () => {
  /** The position on screen of the right (0) or of a wrong answer of the question in the reveal. */
  function position(state: GameState, right: boolean): number {
    const asked = askedFor(state, state.reveal as number);
    if (!asked) throw new Error('no question in the reveal');
    const order = answerOrder(asked.seed, asked.index);
    return order.findIndex((answer) => (answer === 0) === right);
  }

  it('is off until the party switches it on, and leaves no trace before', () => {
    const rng = seededRng(1);
    let game = newGame(roster(2, 2), rng);
    expect(asksQuestions(game)).toBe(false);
    expect('quiz' in game).toBe(false);
    game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
    expect(askedFor(game, game.reveal as number)).toBeUndefined();
    expect(answerQuestion(game, 0)).toBe(game);
  });

  it('gives every gift the next question of the evening', () => {
    const rng = seededRng(2);
    let game = setQuiz(newGame(roster(3, 3), rng), true, rng);
    expect(asksQuestions(game)).toBe(true);
    const seen: number[] = [];
    while (!isFinished(game)) {
      game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
      const asked = askedFor(game, game.reveal as number);
      expect(asked?.answer).toBeUndefined();
      seen.push(asked?.index ?? -1);
      game = closeReveal(game);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5]);
    expect(isConsistent(game)).toBe(true);
    expect(parse(GameStateSchema, game)).toEqual(game);
  });

  it('counts the first answer only, and a star for a right one', () => {
    const rng = seededRng(3);
    let game = setQuiz(newGame(roster(2, 2), rng), true, rng);
    game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
    const first = lastDrawn(game) as string;
    const right = answerQuestion(game, position(game, true));
    expect(askedFor(right, right.reveal as number)?.answer).toBe(0);
    expect(starsOf(right, first)).toBe(1);
    // a second answer changes nothing
    expect(answerQuestion(right, position(game, false))).toBe(right);

    const wrong = answerQuestion(game, position(game, false));
    expect(askedFor(wrong, wrong.reveal as number)?.answer).not.toBe(0);
    expect(starsOf(wrong, first)).toBe(0);
    expect(isConsistent(right) && isConsistent(wrong)).toBe(true);
    // an answer that is not on screen
    expect(answerQuestion(game, 7)).toBe(game);
  });

  it('needs an open reveal for an answer', () => {
    const rng = seededRng(4);
    let game = setQuiz(newGame(roster(2, 2), rng), true, rng);
    expect(answerQuestion(game, 0)).toBe(game);
    game = closeReveal(openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng));
    expect(answerQuestion(game, 0)).toBe(game);
  });

  it('applies from the next gift on when it is switched during a reveal', () => {
    const rng = seededRng(5);
    let game = newGame(roster(3, 3), rng);
    game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
    const on = setQuiz(game, true, rng);
    expect(askedFor(on, on.reveal as number)).toBeUndefined();

    let next = closeReveal(on);
    next = openDoor(next, randomClosedDoor(next, rng) as number, noPhotos, rng);
    const off = setQuiz(next, false, rng);
    // the question on screen stays and can still be answered
    expect(askedFor(off, off.reveal as number)?.index).toBe(0);
    expect(starsOf(answerQuestion(off, position(off, true)), lastDrawn(off) as string)).toBe(1);
    // switched on again, the evening goes on with the next question
    let again = setQuiz(closeReveal(off), true, rng);
    expect(again.quiz?.seed).toBe(on.quiz?.seed);
    again = openDoor(again, randomClosedDoor(again, rng) as number, noPhotos, rng);
    expect(askedFor(again, again.reveal as number)?.index).toBe(1);
  });

  it('takes answer and star back with the gift, but never repeats the question', () => {
    const rng = seededRng(6);
    let game = setQuiz(newGame(roster(2, 2), rng), true, rng);
    game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
    const winner = lastDrawn(game) as string;
    game = answerQuestion(game, position(game, true));
    const back = undo(game);
    expect(starsOf(back, winner)).toBe(0);
    expect(back.doors.every((door) => door.q === undefined && door.a === undefined)).toBe(true);
    expect(isConsistent(back)).toBe(true);
    const again = openDoor(back, randomClosedDoor(back, rng) as number, noPhotos, rng);
    expect(askedFor(again, again.reveal as number)?.index).toBe(1);
  });

  it('asks whoever steps in a new question', () => {
    const rng = seededRng(7);
    let game = setQuiz(newGame(roster(2, 2, 2), rng), true, rng);
    game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
    const absent = lastDrawn(game) as string;
    game = answerQuestion(game, position(game, true));
    const passed = passDoor(game, noPhotos, rng);
    expect(lastDrawn(passed)).not.toBe(absent);
    expect(askedFor(passed, passed.reveal as number)).toMatchObject({
      index: 1,
      answer: undefined,
    });
    expect(starsOf(passed, absent)).toBe(0);
    expect(isConsistent(passed)).toBe(true);
  });

  it('keeps the questions going in a new calendar', () => {
    const rng = seededRng(8);
    let game = setQuiz(newGame(roster(1, 1), rng), true, rng);
    game = playAll(game, rng);
    const next = newGame(roster(1, 1), rng, settingsOf(game));
    expect(asksQuestions(next)).toBe(true);
    expect(next.quiz).toEqual(game.quiz);
    expect(next.quiz?.asked).toBe(2);
  });

  it('names who answered most questions right', () => {
    const rng = seededRng(9);
    let game = setQuiz(newGame(roster(2, 2), rng), true, rng);
    expect(quizLeaders(game)).toEqual({ ids: [], stars: 0 });
    while (!isFinished(game)) {
      game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
      // the first person always knows it, the second never
      game = closeReveal(answerQuestion(game, position(game, lastDrawn(game) === playerId(1))));
    }
    expect(quizLeaders(game)).toEqual({ ids: [playerId(1)], stars: 2 });
    expect(starsOf(game, playerId(2))).toBe(0);
  });

  it('rejects states in which questions and answers do not fit', () => {
    const rng = seededRng(10);
    let game = setQuiz(newGame(roster(2, 2), rng), true, rng);
    game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
    const closed = closedDoors(game)[0] as number;
    const withDoor = (
      change: (door: GameState['doors'][number]) => GameState['doors'][number],
    ) => ({
      ...game,
      doors: game.doors.map((door) => (door.number === closed ? change(door) : door)),
    });
    expect(isConsistent(withDoor((door) => ({ ...door, q: 3 })))).toBe(false);
    expect(isConsistent(withDoor((door) => ({ ...door, a: 0 })))).toBe(false);
    const { quiz: _quiz, ...withoutQuiz } = game;
    expect(isConsistent(withoutQuiz)).toBe(false);
  });

  it('orders questions and answers the same way for the same evening', () => {
    const total = 150;
    const first = Array.from({ length: total }, (_, i) => questionAt(42, i, total));
    expect(new Set(first).size).toBe(total);
    expect(first).toEqual(Array.from({ length: total }, (_, i) => questionAt(42, i, total)));
    expect(first).not.toEqual(Array.from({ length: total }, (_, i) => questionAt(43, i, total)));
    // after the last question the first one returns
    expect(questionAt(42, total, total)).toBe(first[0]);

    const places = new Set<number>();
    for (let index = 0; index < 60; index++) {
      const order = answerOrder(42, index);
      expect([...order].sort()).toEqual(Array.from({ length: ANSWERS }, (_, i) => i));
      expect(order).toEqual(answerOrder(42, index));
      places.add(order.indexOf(0));
    }
    // the right answer is not always in the same place
    expect(places.size).toBe(ANSWERS);
  });

  it('still fits into one message with the largest calendar and every question answered', () => {
    const rng = seededRng(11);
    const players = roster(...Array.from({ length: LIMITS.maxPlayers }, () => LIMITS.maxGifts));
    const photos = (id: string): readonly string[] => [
      photoFile(players.findIndex((p) => p.id === id) + 1, 1),
    ];
    let game = setQuiz(setRounds(setMode(newGame(players, rng), 'tree'), true), true, rng);
    game = { ...game, quiz: { on: true, seed: 0xffff_ffff, asked: 99_000 } };
    while (!isFinished(game)) {
      game = openDoor(game, randomClosedDoor(game, rng) as number, photos, rng);
      if (!isFinished(game)) game = closeReveal(answerQuestion(game, 0));
    }
    game = answerQuestion(game, 0);
    const message = JSON.stringify({
      type: 'state',
      snapshot: { view: 'game', phase: 'reveal', game, selected: null, opening: null, columns: 12 },
    });
    expect(new TextEncoder().encode(message).length).toBeLessThan(LIMITS.wsMessageBytes);
  });
});

describe('quiz: only a right answer unwraps', () => {
  function position(state: GameState, right: boolean): number {
    const asked = askedFor(state, state.reveal as number);
    if (!asked) throw new Error('no question in the reveal');
    const order = answerOrder(asked.seed, asked.index);
    return order.findIndex((answer) => (answer === 0) === right);
  }

  function strictGame(rng: Rng, ...gifts: number[]): GameState {
    return setStrict(setQuiz(newGame(roster(...gifts), rng), true, rng), true, rng);
  }

  const open = (state: GameState, rng: Rng): GameState =>
    openDoor(state, randomClosedDoor(state, rng) as number, noPhotos, rng);

  it('is off by default: a wrong answer costs nothing', () => {
    const rng = seededRng(1);
    let game = setQuiz(newGame(roster(2, 2), rng), true, rng);
    expect(isStrict(game)).toBe(false);
    expect('strict' in (game.quiz ?? {})).toBe(false);
    game = open(game, rng);
    const door = game.reveal as number;
    expect(needsRightAnswer(game, door)).toBe(false);
    expect(staysWrapped(game)).toBe(false);
    game = closeReveal(answerQuestion(game, position(game, false)));
    expect(findDoor(game, door)?.openedBy).toBeDefined();
    expect(game.missed).toBeUndefined();
  });

  it('unwraps after a right answer, with a star', () => {
    const rng = seededRng(2);
    let game = open(strictGame(rng, 2, 2), rng);
    const door = game.reveal as number;
    const person = lastDrawn(game) as string;
    expect(needsRightAnswer(game, door)).toBe(true);
    expect(staysWrapped(game)).toBe(true);
    game = answerQuestion(game, position(game, true));
    expect(staysWrapped(game)).toBe(false);
    game = closeReveal(game);
    expect(findDoor(game, door)?.openedBy).toBe(person);
    expect(unwrappedBy(game, person)).toBe(1);
    expect(starsOf(game, person)).toBe(1);
    expect(game.missed).toBeUndefined();
    expect(isConsistent(game)).toBe(true);
    expect(parse(GameStateSchema, game)).toEqual(game);
  });

  it('closes the door again after a wrong answer or none, and the gift stays', () => {
    for (const answers of [true, false]) {
      const rng = seededRng(3);
      const start = strictGame(rng, 2, 2);
      let game = open(start, rng);
      const door = game.reveal as number;
      const person = lastDrawn(game) as string;
      if (answers) game = answerQuestion(game, position(game, false));
      expect(staysWrapped(game)).toBe(true);
      game = closeReveal(game);

      expect(game.reveal).toBeUndefined();
      expect(findDoor(game, door)).toEqual({ number: door });
      expect(game.history).toEqual([]);
      expect(closedDoors(game)).toHaveLength(4);
      expect(remainingFor(game, person)).toBe(2);
      expect(starsOf(game, person)).toBe(0);
      expect(game.missed).toBe(person);
      // the question is used up: the next gift brings a new one
      expect(game.quiz?.asked).toBe(1);
      expect(isConsistent(game)).toBe(true);
      expect(parse(GameStateSchema, game)).toEqual(game);
    }
  });

  it('lets whoever missed choose the next door, and draws somebody else for it', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rng = seededRng(seed);
      let game = open(strictGame(rng, 3, 3, 3), rng);
      const person = lastDrawn(game) as string;
      game = closeReveal(game);
      expect(lastDrawn(game)).toBe(person);

      game = open(game, rng);
      expect(game.missed).toBeUndefined();
      expect(lastDrawn(game)).not.toBe(person);
      expect(isConsistent(game)).toBe(true);
    }
  });

  it('draws the same person again when nobody else has a gift left', () => {
    const rng = seededRng(5);
    let game = strictGame(rng, 1, 1);
    game = open(game, rng);
    const first = lastDrawn(game) as string;
    game = closeReveal(answerQuestion(game, position(game, true)));
    // the other person now misses again and again and still gets the last gift
    for (let turn = 0; turn < 3; turn++) {
      game = open(game, rng);
      expect(lastDrawn(game)).not.toBe(first);
      game = closeReveal(game);
      expect(isFinished(game)).toBe(false);
    }
    game = open(game, rng);
    game = closeReveal(answerQuestion(game, position(game, true)));
    expect(isFinished(game)).toBe(true);
    expect(game.missed).toBeUndefined();
  });

  it('keeps a round open until everybody in it has unwrapped', () => {
    const rng = seededRng(6);
    let game = setRounds(strictGame(rng, 2, 2, 2), true);
    game = open(game, rng);
    const missed = lastDrawn(game) as string;
    game = closeReveal(game);
    // the two others go first, then the person who missed is up again
    const order: string[] = [];
    for (let turn = 0; turn < 3; turn++) {
      game = open(game, rng);
      order.push(lastDrawn(game) as string);
      game = closeReveal(answerQuestion(game, position(game, true)));
    }
    expect(order.slice(0, 2)).not.toContain(missed);
    expect(order[2]).toBe(missed);
    expect(roster(2, 2, 2).map((entry) => unwrappedBy(game, entry.id))).toEqual([1, 1, 1]);
  });

  it('applies from the next gift on when it is switched during a reveal', () => {
    const rng = seededRng(7);
    let game = open(setQuiz(newGame(roster(2, 2), rng), true, rng), rng);
    const lenient = game.reveal as number;
    game = setStrict(game, true, rng);
    expect(isStrict(game)).toBe(true);
    expect(needsRightAnswer(game, lenient)).toBe(false);
    game = closeReveal(game);
    expect(findDoor(game, lenient)?.openedBy).toBeDefined();

    game = open(game, rng);
    const strict = game.reveal as number;
    game = setStrict(game, false, rng);
    expect(isStrict(game)).toBe(false);
    expect('strict' in (game.quiz ?? {})).toBe(false);
    expect(needsRightAnswer(game, strict)).toBe(true);
    game = closeReveal(game);
    expect(findDoor(game, strict)).toEqual({ number: strict });
  });

  it('can be chosen before the questions are switched on, and waits for them', () => {
    const rng = seededRng(8);
    let game = setStrict(newGame(roster(2, 2), rng), true, rng);
    expect(isStrict(game)).toBe(true);
    expect(asksQuestions(game)).toBe(false);
    game = open(game, rng);
    expect(staysWrapped(game)).toBe(false);
    game = closeReveal(game);
    expect(game.history).toHaveLength(1);

    game = open(setQuiz(game, true, rng), rng);
    expect(staysWrapped(game)).toBe(true);
    expect(setStrict(game, true, rng)).toBe(game);
  });

  it('asks whoever steps in under the same rule', () => {
    const rng = seededRng(9);
    let game = open(strictGame(rng, 2, 2), rng);
    const door = game.reveal as number;
    const absent = lastDrawn(game) as string;
    game = passDoor(game, noPhotos, rng);
    expect(lastDrawn(game)).not.toBe(absent);
    expect(needsRightAnswer(game, door)).toBe(true);
    game = closeReveal(game);
    expect(findDoor(game, door)).toEqual({ number: door });
    expect(game.passed).toBeUndefined();
    expect(game.missed).not.toBe(absent);
    expect(isConsistent(game)).toBe(true);
  });

  it('forgets who missed when the door before is undone or the person leaves', () => {
    const rng = seededRng(10);
    let game = open(strictGame(rng, 2, 2, 2), rng);
    game = closeReveal(answerQuestion(game, position(game, true)));
    game = closeReveal(open(game, rng));
    const missed = game.missed as string;
    expect(missed).toBeDefined();
    expect(undo(game).missed).toBeUndefined();
    expect(isConsistent(undo(game))).toBe(true);

    const others = game.roster.filter((entry) => entry.id !== missed);
    const adjusted = adjustGame(game, others);
    expect(adjusted?.missed).toBeUndefined();
    expect(adjusted && isConsistent(adjusted)).toBe(true);
    expect(adjustGame(game, game.roster)?.missed).toBe(missed);
  });

  it('keeps the rule in a new calendar', () => {
    const rng = seededRng(11);
    const game = strictGame(rng, 2, 2);
    const next = newGame(roster(2, 2), rng, settingsOf(game));
    expect(isStrict(next)).toBe(true);
    expect(next.missed).toBeUndefined();
  });

  it('still fits into one message with the largest calendar under this rule', () => {
    const rng = seededRng(13);
    const players = roster(...Array.from({ length: LIMITS.maxPlayers }, () => LIMITS.maxGifts));
    const photos = (id: string): readonly string[] => [
      photoFile(players.findIndex((p) => p.id === id) + 1, 1),
    ];
    let game = setRounds(setMode(newGame(players, rng), 'tree'), true);
    game = { ...game, quiz: { on: true, seed: 0xffff_ffff, asked: 99_000, strict: true } };
    while (!isFinished(game)) {
      game = openDoor(game, randomClosedDoor(game, rng) as number, photos, rng);
      game = answerQuestion(game, position(game, true));
      if (!isFinished(game)) game = closeReveal(game);
    }
    expect(game.doors.every((door) => door.strict === true)).toBe(true);
    const message = JSON.stringify({
      type: 'state',
      snapshot: { view: 'game', phase: 'reveal', game, selected: null, opening: null, columns: 12 },
    });
    expect(new TextEncoder().encode(message).length).toBeLessThan(LIMITS.wsMessageBytes);
  });

  it('rejects states in which the entries do not fit', () => {
    const rng = seededRng(12);
    const game = closeReveal(open(strictGame(rng, 2, 2), rng));
    expect(isConsistent(game)).toBe(true);
    // somebody missed while a reveal stands
    const revealed = open(game, rng);
    expect(isConsistent({ ...revealed, missed: game.missed as string })).toBe(false);
    // somebody who is not at the party
    expect(isConsistent({ ...game, missed: playerId(9) })).toBe(false);
    // the rule on a door without a question
    const [first, ...rest] = game.doors;
    expect(isConsistent({ ...game, doors: [{ ...first!, strict: true }, ...rest] })).toBe(false);
    expect(parse(GameStateSchema, { ...game, missed: 'somebody' })).toBeUndefined();
    expect(
      parse(GameStateSchema, { ...game, quiz: { ...game.quiz, strict: false } }),
    ).toBeUndefined();
  });
});

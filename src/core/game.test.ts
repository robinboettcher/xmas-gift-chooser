import { describe, expect, it } from 'vitest';
import {
  adjustGame,
  canAdjust,
  canOpen,
  canPass,
  closeReveal,
  closedDoors,
  findDoor,
  isConsistent,
  isFinished,
  isPaused,
  lastDrawn,
  matchesRoster,
  modeOf,
  newGame,
  openDoor,
  passDoor,
  playsRounds,
  randomClosedDoor,
  remainingFor,
  setCounts,
  setMode,
  setPaused,
  setRounds,
  setSound,
  settingsOf,
  showsCounts,
  stillUnwrapping,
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
    const game = newGame(roster(1, 1), seededRng(1));
    expect(showsCounts(game)).toBe(true);
    expect(setCounts(game, true)).toBe(game);
    const secret = setCounts(game, false);
    expect(showsCounts(secret)).toBe(false);
    expect(secret).toEqual({ ...game, counts: false });
    expect(setCounts(secret, false)).toBe(secret);
    // shown again, the state is exactly the one from before
    expect(setCounts(secret, true)).toEqual(game);
    expect(isConsistent(secret)).toBe(true);
  });

  it('carries the choice to hide the counts into a new and an adjusted calendar', () => {
    expect(showsCounts(newGame(roster(1, 1), seededRng(1), { counts: false }))).toBe(false);
    const secret = setCounts(newGame(roster(2, 2), seededRng(1)), false);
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
  it('shows doors unless the party chooses the race', () => {
    const game = newGame(roster(2, 2), seededRng(1));
    expect(modeOf(game)).toBe('doors');
    const race = setMode(game, 'race');
    expect(modeOf(race)).toBe('race');
    expect(setMode(race, 'race')).toBe(race);
    expect(setMode(race, 'doors')).toEqual(game);
  });

  it('knows the parcels under the tree as a third mode', () => {
    const game = newGame(roster(2, 2), seededRng(1));
    const tree = setMode(game, 'tree');
    expect(modeOf(tree)).toBe('tree');
    expect(modeOf(setMode(tree, 'race'))).toBe('race');
    expect(setMode(tree, 'doors')).toEqual(game);
  });

  it('starts a new game in the mode that was chosen', () => {
    for (const mode of ['race', 'tree'] as const) {
      const game = newGame(roster(2, 2), seededRng(1), { mode });
      expect(modeOf(game)).toBe(mode);
      expect(settingsOf(game).mode).toBe(mode);
    }
    // the doors are the default and leave no trace in the stored game
    expect('mode' in newGame(roster(2, 2), seededRng(1), { mode: 'doors' })).toBe(false);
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

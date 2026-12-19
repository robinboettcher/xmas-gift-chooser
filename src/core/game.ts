/**
 * Game rules as pure functions on an immutable GameState.
 * No DOM, no network, no storage.
 */
import { drawPlayer, pickIndex, pickPhoto, shuffle } from './draw';
import type { Door, GameState, Player, Rng } from './types';

type RosterEntry = Pick<Player, 'id' | 'gifts'>;

/** Creates a calendar with one door per gift, numbers shuffled across the grid. */
export function newGame(players: readonly RosterEntry[], rng: Rng, sound = true): GameState {
  const total = players.reduce((sum, p) => sum + p.gifts, 0);
  const numbers = shuffle(
    Array.from({ length: total }, (_, i) => i + 1),
    rng,
  );
  return {
    version: 1,
    roster: players.map(({ id, gifts }) => ({ id, gifts })),
    doors: numbers.map((number) => ({ number })),
    history: [],
    sound,
  };
}

/* ---------- selectors ---------- */

export function findDoor(state: GameState, number: number): Door | undefined {
  return state.doors.find((door) => door.number === number);
}

export function openedCount(state: GameState): number {
  return state.history.length;
}

export function isFinished(state: GameState): boolean {
  return state.doors.length > 0 && state.history.length === state.doors.length;
}

/** Gifts a person has unwrapped so far. */
export function unwrappedBy(state: GameState, playerId: string): number {
  return state.doors.reduce((count, door) => count + (door.openedBy === playerId ? 1 : 0), 0);
}

/** Gifts a person still has to unwrap. */
export function remainingFor(state: GameState, playerId: string): number {
  const entry = state.roster.find((r) => r.id === playerId);
  return entry ? entry.gifts - unwrappedBy(state, playerId) : 0;
}

/** The person drawn last. They choose the next door. */
export function lastDrawn(state: GameState): string | undefined {
  const last = state.history[state.history.length - 1];
  return last === undefined ? undefined : findDoor(state, last)?.openedBy;
}

/** Numbers of all closed doors, in grid order. */
export function closedDoors(state: GameState): number[] {
  return state.doors.filter((door) => door.openedBy === undefined).map((door) => door.number);
}

export function randomClosedDoor(state: GameState, rng: Rng): number | undefined {
  const closed = closedDoors(state);
  return closed.length === 0 ? undefined : closed[pickIndex(closed.length, rng)];
}

/** True if the calendar was created for exactly these people and gift counts. */
export function matchesRoster(state: GameState, players: readonly RosterEntry[]): boolean {
  if (state.roster.length !== players.length) return false;
  return players.every((p) => state.roster.some((r) => r.id === p.id && r.gifts === p.gifts));
}

/* ---------- actions ---------- */

export type OpenError = 'unknown-door' | 'already-open' | 'reveal-open';

export function canOpen(state: GameState, number: number): OpenError | null {
  const door = findDoor(state, number);
  if (!door) return 'unknown-door';
  if (door.openedBy !== undefined) return 'already-open';
  if (state.reveal !== undefined) return 'reveal-open';
  return null;
}

/**
 * Opens a door: draws the person and their photo for this gift.
 * @param photosOf returns the current photos of a person
 */
export function openDoor(
  state: GameState,
  number: number,
  photosOf: (playerId: string) => readonly string[],
  rng: Rng,
): GameState {
  const error = canOpen(state, number);
  if (error) throw new Error(`cannot open door ${number}: ${error}`);

  const pool = state.roster.map((r) => ({ id: r.id, remaining: remainingFor(state, r.id) }));
  const winner = drawPlayer(pool, lastDrawn(state), rng);

  const shown = state.history.flatMap((n) => {
    const door = findDoor(state, n);
    return door?.openedBy === winner && door.photo !== undefined ? [door.photo] : [];
  });
  const photo = pickPhoto(photosOf(winner), shown, rng);

  return {
    ...state,
    doors: state.doors.map((door) =>
      door.number === number
        ? { number, openedBy: winner, ...(photo === undefined ? {} : { photo }) }
        : door,
    ),
    history: [...state.history, number],
    reveal: number,
  };
}

function without<K extends keyof GameState>(state: GameState, key: K): GameState {
  const copy = { ...state };
  delete copy[key];
  return copy;
}

/** Closes the large reveal. The door stays open. */
export function closeReveal(state: GameState): GameState {
  return state.reveal === undefined ? state : without(state, 'reveal');
}

/** Closes the door opened last and gives the person their gift and photo back. */
export function undo(state: GameState): GameState {
  const last = state.history[state.history.length - 1];
  if (last === undefined) return state;
  return without(
    {
      ...state,
      doors: state.doors.map((door) => (door.number === last ? { number: last } : door)),
      history: state.history.slice(0, -1),
    },
    'reveal',
  );
}

export function setSound(state: GameState, sound: boolean): GameState {
  return state.sound === sound ? state : { ...state, sound };
}

/* ---------- consistency ---------- */

/**
 * Checks that a state that passed the schema also makes sense as a game,
 * e.g. after loading it from storage.
 */
export function isConsistent(state: GameState): boolean {
  const total = state.roster.reduce((sum, r) => sum + r.gifts, 0);
  if (state.doors.length !== total) return false;
  if (new Set(state.roster.map((r) => r.id)).size !== state.roster.length) return false;

  const numbers = new Set(state.doors.map((door) => door.number));
  if (numbers.size !== total) return false;
  for (let n = 1; n <= total; n++) if (!numbers.has(n)) return false;

  const opened = state.doors.filter((door) => door.openedBy !== undefined);
  if (opened.length !== state.history.length) return false;
  if (new Set(state.history).size !== state.history.length) return false;
  if (!state.history.every((n) => findDoor(state, n)?.openedBy !== undefined)) return false;
  if (state.doors.some((door) => door.photo !== undefined && door.openedBy === undefined)) {
    return false;
  }
  if (!state.roster.every((r) => unwrappedBy(state, r.id) <= r.gifts)) return false;
  if (!opened.every((door) => state.roster.some((r) => r.id === door.openedBy))) return false;

  if (state.reveal !== undefined && state.reveal !== state.history[state.history.length - 1]) {
    return false;
  }
  return true;
}

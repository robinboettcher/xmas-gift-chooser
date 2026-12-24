/**
 * Game rules as pure functions on an immutable GameState.
 * No DOM, no network, no storage.
 */
import { drawPlayer, pickIndex, pickPhoto, shuffle, type Candidate } from './draw';
import { DEFAULT_MODE } from '../shared/schema';
import { ASKED_LIMIT, answerOrder, type Answer } from './quiz';
import type { Door, GameState, Mode, Player, Rng } from './types';

type RosterEntry = Pick<Player, 'id' | 'gifts'>;

/** What the party chose for the evening. A new calendar keeps it. */
export type GameSettings = Partial<
  Pick<GameState, 'sound' | 'counts' | 'rounds' | 'mode' | 'quiz'>
>;

/**
 * Creates a calendar with one door per gift, numbers shuffled across the grid.
 * Without other settings the gifts lie under the tree and nobody sees how
 * many are left for whom.
 */
export function newGame(
  players: readonly RosterEntry[],
  rng: Rng,
  settings: GameSettings = {},
): GameState {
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
    sound: settings.sound ?? true,
    counts: settings.counts ?? false,
    ...(settings.rounds === true ? { rounds: true } : {}),
    mode: settings.mode ?? DEFAULT_MODE,
    // the questions of the evening go on where they stopped
    ...(settings.quiz === undefined ? {} : { quiz: settings.quiz }),
  };
}

/**
 * What a new calendar takes over. A game of an older version did not store
 * its look and its list of gifts; for those the new calendar starts with
 * today's defaults.
 */
export function settingsOf(state: GameState): GameSettings {
  return {
    sound: state.sound,
    counts: state.counts,
    rounds: state.rounds,
    mode: state.mode,
    quiz: state.quiz,
  };
}

/* ---------- selectors ---------- */

export function findDoor(state: GameState, number: number): Door | undefined {
  return state.doors.find((door) => door.number === number);
}

export function openedCount(state: GameState): number {
  return state.history.length;
}

/** True as soon as one door is open. */
export function hasStarted(state: GameState): boolean {
  return state.history.length > 0;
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

/** Everybody on the roster with what the draw needs to know about them. */
function pool(state: GameState): Candidate[] {
  return state.roster.map((r) => {
    const unwrapped = unwrappedBy(state, r.id);
    return { id: r.id, remaining: r.gifts - unwrapped, unwrapped };
  });
}

/** The people who still have a gift to unwrap, in the order of the roster. */
export function stillUnwrapping(state: GameState): string[] {
  return pool(state)
    .filter((entry) => entry.remaining > 0)
    .map((entry) => entry.id);
}

/**
 * The person drawn last. They choose the next door. Somebody whose door
 * closed again after a question counts as drawn last too.
 */
export function lastDrawn(state: GameState): string | undefined {
  if (state.missed !== undefined) return state.missed;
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

/**
 * True if a running calendar can take over these people and gift counts
 * without closing a door: everybody who already unwrapped something is still
 * there and has at least as many gifts as they unwrapped. The setup page
 * announces the same rule before saving, see needsNewCalendar() there.
 */
export function canAdjust(state: GameState, players: readonly RosterEntry[]): boolean {
  return state.roster.every((entry) => {
    const unwrapped = unwrappedBy(state, entry.id);
    if (unwrapped === 0) return true;
    const player = players.find((p) => p.id === entry.id);
    return player !== undefined && player.gifts >= unwrapped;
  });
}

/* ---------- actions ---------- */

/**
 * Fits a running calendar to changed people or gift counts, for the gift
 * that turns up late. Open doors stay exactly as they are. Missing doors are
 * added at the end with the lowest free numbers, surplus doors are taken
 * from the closed ones, highest number first. Returns null if the calendar
 * cannot be kept, see `canAdjust`.
 */
export function adjustGame(state: GameState, players: readonly RosterEntry[]): GameState | null {
  if (!canAdjust(state, players)) return null;
  const total = players.reduce((sum, p) => sum + p.gifts, 0);
  let doors = [...state.doors];

  if (doors.length > total) {
    const surplus = doors
      .filter((door) => door.openedBy === undefined)
      .map((door) => door.number)
      .sort((a, b) => b - a)
      .slice(0, doors.length - total);
    doors = doors.filter((door) => !surplus.includes(door.number));
  }
  const taken = new Set(doors.map((door) => door.number));
  for (let number = 1; doors.length < total; number++) {
    if (!taken.has(number)) doors.push({ number });
  }

  const adjusted: GameState = {
    ...state,
    roster: players.map(({ id, gifts }) => ({ id, gifts })),
    doors,
  };
  // somebody who passed for the door in the reveal, or missed the last one, may have left since
  const here = (id: string): boolean => players.some((p) => p.id === id);
  const kept =
    adjusted.missed !== undefined && !here(adjusted.missed)
      ? without(adjusted, 'missed')
      : adjusted;
  const passed = state.passed?.filter(here);
  if (passed === undefined || passed.length === 0) return without(kept, 'passed');
  return { ...kept, passed };
}

export type OpenError = 'unknown-door' | 'already-open' | 'reveal-open';

export function canOpen(state: GameState, number: number): OpenError | null {
  const door = findDoor(state, number);
  if (!door) return 'unknown-door';
  if (door.openedBy !== undefined) return 'already-open';
  if (state.reveal !== undefined) return 'reveal-open';
  return null;
}

/** Returns the current photos of a person. */
export type PhotosOf = (playerId: string) => readonly string[];

/** Opens a door: draws the person and their photo for this gift. */
export function openDoor(
  state: GameState,
  number: number,
  photosOf: PhotosOf,
  rng: Rng,
): GameState {
  const error = canOpen(state, number);
  if (error) throw new Error(`cannot open door ${number}: ${error}`);

  const winner = drawPlayer(pool(state), lastDrawn(state), rng, playsRounds(state));
  return withDoorFor(state, number, winner, photosOf, rng);
}

/** Puts a person and their photo for this gift behind a closed door and reveals it. */
function withDoorFor(
  state: GameState,
  number: number,
  winner: string,
  photosOf: PhotosOf,
  rng: Rng,
): GameState {
  const shown = state.history.flatMap((n) => {
    const door = findDoor(state, n);
    return door?.openedBy === winner && door.photo !== undefined ? [door.photo] : [];
  });
  const photo = pickPhoto(photosOf(winner), shown, rng);
  // with the quiz on, the next question of the evening comes with the gift
  const quiz = state.quiz?.on === true ? state.quiz : undefined;

  return {
    // the person drawn now is the one drawn last from here on
    ...without(state, 'missed'),
    doors: state.doors.map((door) =>
      door.number === number
        ? {
            number,
            openedBy: winner,
            ...(photo === undefined ? {} : { photo }),
            ...(quiz ? { q: quiz.asked } : {}),
            ...(quiz?.strict === true ? { strict: true as const } : {}),
          }
        : door,
    ),
    history: [...state.history, number],
    reveal: number,
    ...(quiz ? { quiz: { ...quiz, asked: (quiz.asked + 1) % ASKED_LIMIT } } : {}),
  };
}

function without<K extends keyof GameState>(state: GameState, ...keys: K[]): GameState {
  const copy = { ...state };
  for (const key of keys) delete copy[key];
  return copy;
}

/**
 * Closes the large reveal. The door stays open, unless its gift depended on
 * the question and the answer was not right: then the door closes again, the
 * person keeps the gift for later and is not drawn for the very next one.
 */
export function closeReveal(state: GameState): GameState {
  if (state.reveal === undefined) return state;
  if (!staysWrapped(state)) return without(state, 'reveal', 'passed');
  const person = findDoor(state, state.reveal)?.openedBy;
  const closed = undo(state);
  return person === undefined ? closed : { ...closed, missed: person };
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
    'passed',
    'missed',
  );
}

/* ---------- passing: the person drawn is not in the room ---------- */

/** People who could take over the door in the reveal: a gift left, and not passed for it yet. */
function standIns(state: GameState): Candidate[] {
  const door = state.reveal === undefined ? undefined : findDoor(state, state.reveal);
  if (!door || door.openedBy === undefined) return [];
  const out = new Set([door.openedBy, ...(state.passed ?? [])]);
  return pool(undo(state)).filter((entry) => !out.has(entry.id) && entry.remaining > 0);
}

/** True while a reveal stands and somebody else could unwrap this gift instead. */
export function canPass(state: GameState): boolean {
  return standIns(state).length > 0;
}

/**
 * The person in the reveal is not there: they keep their gift for later and
 * the door is drawn again among the others. Whoever passed for this door is
 * not drawn for it again. Returns the state unchanged if nobody can step in.
 */
export function passDoor(state: GameState, photosOf: PhotosOf, rng: Rng): GameState {
  const number = state.reveal;
  const absent = number === undefined ? undefined : findDoor(state, number)?.openedBy;
  const candidates = standIns(state);
  if (number === undefined || absent === undefined || candidates.length === 0) return state;

  // in rounds, the next in line of the round steps in
  const before = undo(state);
  const winner = drawPlayer(candidates, lastDrawn(before), rng, playsRounds(state));
  return {
    ...withDoorFor(before, number, winner, photosOf, rng),
    passed: [...(state.passed ?? []), absent],
  };
}

export function setSound(state: GameState, sound: boolean): GameState {
  return state.sound === sound ? state : { ...state, sound };
}

/**
 * True if everybody can see how many gifts are left for whom. A new game
 * hides it; a game of an older version without the entry shows it.
 */
export function showsCounts(state: GameState): boolean {
  return state.counts !== false;
}

export function setCounts(state: GameState, shown: boolean): GameState {
  if (showsCounts(state) === shown) return state;
  return { ...state, counts: shown };
}

/** True if everybody has a turn before anybody has the next one. */
export function playsRounds(state: GameState): boolean {
  return state.rounds === true;
}

/** Switches between rounds and the free draw. It applies from the next gift on. */
export function setRounds(state: GameState, rounds: boolean): GameState {
  if (playsRounds(state) === rounds) return state;
  return rounds ? { ...state, rounds: true } : without(state, 'rounds');
}

/** The look of the draw. A game of an older version without the entry plays with doors. */
export function modeOf(state: GameState): Mode {
  return state.mode ?? 'doors';
}

/** Changes how the draw is shown. Doors, people and gifts stay as they are. */
export function setMode(state: GameState, mode: Mode): GameState {
  if (modeOf(state) === mode) return state;
  return { ...state, mode };
}

/* ---------- quiz: a question before unwrapping ---------- */

/** True if the next gift comes with a question. */
export function asksQuestions(state: GameState): boolean {
  return state.quiz?.on === true;
}

/**
 * Switches the questions on or off. It applies from the next gift on: a
 * question that is on screen stays, a reveal without one gets none. The
 * order of the questions is fixed when they are first switched on.
 */
export function setQuiz(state: GameState, on: boolean, rng: Rng): GameState {
  if (asksQuestions(state) === on) return state;
  if (state.quiz) return { ...state, quiz: { ...state.quiz, on } };
  return { ...state, quiz: { on, seed: newSeed(rng), asked: 0 } };
}

/** Fixes the order of the questions for the evening. */
function newSeed(rng: Rng): number {
  return Math.floor(rng() * 0x1_0000_0000) >>> 0;
}

/** True if a wrong answer costs the turn from the next gift on. */
export function isStrict(state: GameState): boolean {
  return state.quiz?.strict === true;
}

/**
 * Decides what a wrong answer costs: nothing, or the turn. Then the door
 * closes again and the gift stays for later. Like the questions themselves
 * it applies from the next gift on; a reveal that stands keeps its rule.
 */
export function setStrict(state: GameState, strict: boolean, rng: Rng): GameState {
  if (isStrict(state) === strict) return state;
  // the rule can be chosen before the questions are switched on for the first time
  const { on, seed, asked } = state.quiz ?? { on: false, seed: newSeed(rng), asked: 0 };
  return { ...state, quiz: { on, seed, asked, ...(strict ? { strict: true as const } : {}) } };
}

/** True if the gift of a door depends on its question: only a right answer unwraps it. */
export function needsRightAnswer(state: GameState, number: number): boolean {
  const door = findDoor(state, number);
  return door !== undefined && door.strict === true && door.q !== undefined;
}

/**
 * True if the gift in the reveal stays wrapped when the reveal closes now:
 * it depends on its question, and that was answered wrong or not at all.
 */
export function staysWrapped(state: GameState): boolean {
  if (state.reveal === undefined || !needsRightAnswer(state, state.reveal)) return false;
  return findDoor(state, state.reveal)?.a !== 0;
}

/** The question that came with a gift. */
export interface Asked {
  seed: number;
  /** the position of the question in the order of the evening */
  index: number;
  /** what was answered, counted as in the catalogue: 0 is right */
  answer: Answer | undefined;
}

export function askedFor(state: GameState, number: number): Asked | undefined {
  const door = findDoor(state, number);
  if (!door || door.q === undefined || !state.quiz) return undefined;
  return { seed: state.quiz.seed, index: door.q, answer: door.a };
}

/**
 * Answers the question in the reveal. `option` is the position of the answer
 * on screen. The first answer counts; without an open question nothing changes.
 */
export function answerQuestion(state: GameState, option: number): GameState {
  const number = state.reveal;
  const asked = number === undefined ? undefined : askedFor(state, number);
  if (number === undefined || !asked || asked.answer !== undefined) return state;
  const answer = answerOrder(asked.seed, asked.index)[option];
  if (answer === undefined) return state;
  return {
    ...state,
    doors: state.doors.map((door) => (door.number === number ? { ...door, a: answer } : door)),
  };
}

/** Questions a person answered right. A gift that is taken back takes its star along. */
export function starsOf(state: GameState, playerId: string): number {
  return state.doors.reduce(
    (count, door) => count + (door.openedBy === playerId && door.a === 0 ? 1 : 0),
    0,
  );
}

/** The people with the most right answers and their number; nobody without a right answer. */
export function quizLeaders(state: GameState): { ids: string[]; stars: number } {
  const stars = Math.max(0, ...state.roster.map((r) => starsOf(state, r.id)));
  const ids =
    stars === 0 ? [] : state.roster.map((r) => r.id).filter((id) => starsOf(state, id) === stars);
  return { ids, stars };
}

/** True while the party takes a break. */
export function isPaused(state: GameState): boolean {
  return state.paused === true;
}

/** A break starts between two doors only, never while a reveal stands. */
export function setPaused(state: GameState, paused: boolean): GameState {
  if (isPaused(state) === paused) return state;
  if (paused && state.reveal !== undefined) return state;
  return paused ? { ...state, paused: true } : without(state, 'paused');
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

  // numbers are unique, but not always 1..n: a calendar that lost a door
  // during the evening keeps the numbers of its open doors
  if (new Set(state.doors.map((door) => door.number)).size !== total) return false;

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
  if (state.passed !== undefined) {
    // only for the door in the reveal, and never the person who has it now
    const holder = state.reveal === undefined ? undefined : findDoor(state, state.reveal)?.openedBy;
    if (holder === undefined || state.passed.includes(holder)) return false;
    if (new Set(state.passed).size !== state.passed.length) return false;
    if (!state.passed.every((id) => state.roster.some((r) => r.id === id))) return false;
  }
  if (state.paused === true && state.reveal !== undefined) return false;
  // whoever missed a gift is known, and no reveal stands: the next door clears the entry
  if (state.missed !== undefined) {
    if (state.reveal !== undefined) return false;
    if (!state.roster.some((r) => r.id === state.missed)) return false;
  }
  if (state.doors.some((door) => door.strict === true && door.q === undefined)) return false;
  // a question belongs to an open door, an answer to a question
  if (state.doors.some((door) => door.q !== undefined && door.openedBy === undefined)) return false;
  if (state.doors.some((door) => door.a !== undefined && door.q === undefined)) return false;
  if (state.quiz === undefined && state.doors.some((door) => door.q !== undefined)) return false;
  return true;
}

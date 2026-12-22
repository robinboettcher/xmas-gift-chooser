/** Lines of text that depend on the state of the game, in the current language. */
import { findDoor, isFinished, lastDrawn, modeOf, openedCount, remainingFor } from '../core/game';
import type { GameState, Player } from '../core/types';
import { h, replace } from './dom';
import { t, type Messages, type StatusLine } from './i18n';

export type { StatusLine } from './i18n';

const plain = (text: string): StatusLine => ({ before: text, strong: '', after: '' });

/**
 * The sentences about the thing somebody picks: a door of the calendar, or a
 * parcel under the tree. Both are numbered and work alike, only the word differs.
 */
export type PickWords = Messages['tree'];

export function pickWords(state: GameState | null): PickWords {
  if (state && modeOf(state) === 'tree') return t().tree;
  const { game, common, remote } = t();
  return {
    scene: common.calendar,
    label: game.doorLabel,
    opened: game.doorOpened,
    opening: game.opening,
    first: game.firstDoor,
    chooses: game.chooses,
    typed: game.typed,
    revealLabel: game.revealLabel,
    unknown: game.unknownDoor,
    alreadyOpen: game.alreadyOpen,
    noneOpen: game.noDoorOpen,
    closedAgain: game.closedAgain,
    random: common.randomDoor,
    open: remote.openDoor,
  };
}

export function nameOf(players: readonly Player[], id: string | undefined): string {
  return players.find((p) => p.id === id)?.name ?? t().common.someone;
}

export function statusLine(
  state: GameState,
  players: readonly Player[],
  opening: number | null,
): StatusLine {
  const { game, race } = t();
  const racing = modeOf(state) === 'race';
  const words = pickWords(state);
  if (opening !== null) return plain(racing ? race.running : words.opening(opening));
  if (isFinished(state)) return plain(game.allUnwrapped);
  const chooser = lastDrawn(state);
  if (chooser === undefined) return plain(racing ? race.first : words.first);
  const name = nameOf(players, chooser);
  return racing ? race.starts(name) : words.chooses(name);
}

/**
 * What stands above the name in the large reveal: the number of the door or
 * parcel, or in a race, where nobody chose one, the how-manieth gift this is.
 */
export function giftTitle(state: GameState, door: number): string {
  if (modeOf(state) !== 'race') return pickWords(state).label(door);
  return t().race.gift(state.history.indexOf(door) + 1);
}

/** The same for screen readers, as a whole sentence with the name. */
export function giftLabel(state: GameState, door: number, name: string): string {
  if (modeOf(state) !== 'race') return pickWords(state).revealLabel(door, name);
  return t().race.revealLabel(state.history.indexOf(door) + 1, name);
}

/** Writes a status line into its heading, with the name set off. */
export function writeStatus(el: HTMLElement, line: StatusLine): void {
  replace(
    el,
    line.before,
    line.strong === '' ? null : h('strong', { class: 'status__name' }, line.strong),
    line.after,
  );
}

export function remainingText(remaining: number): string {
  return t().game.remaining(remaining);
}

export function progressText(state: GameState): string {
  return t().game.progress(openedCount(state), state.doors.length);
}

/** Extra line of the large reveal for the door that was just opened. */
export function afterwardsText(state: GameState, players: readonly Player[], door: number): string {
  const id = findDoor(state, door)?.openedBy;
  const remaining = id === undefined ? 0 : remainingFor(state, id);
  return t().game.afterwards(remaining, nameOf(players, id));
}

export function openError(
  state: GameState,
  error: 'unknown-door' | 'already-open',
  door: number,
): string {
  const words = pickWords(state);
  return error === 'unknown-door' ? words.unknown(door) : words.alreadyOpen(door);
}

/** Up to two initials, e.g. "Person 1" gives "P1". */
export function initials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s\-_.]+/u)
    .filter(Boolean);
  const first = [...(parts[0] ?? '')][0] ?? '?';
  const second = parts.length > 1 ? ([...(parts[parts.length - 1] ?? '')][0] ?? '') : '';
  return (first + second).toLocaleUpperCase('de');
}

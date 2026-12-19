/** German wording of the interface, shared by the TV page and the remote. */
import { findDoor, isFinished, lastDrawn, openedCount, remainingFor } from '../core/game';
import type { GameState, Player } from '../core/types';

/** A line of text in which one part (a name) is emphasised. */
export interface StatusLine {
  before: string;
  strong: string;
  after: string;
}

const plain = (text: string): StatusLine => ({ before: text, strong: '', after: '' });

export function nameOf(players: readonly Player[], id: string | undefined): string {
  return players.find((p) => p.id === id)?.name ?? 'Jemand';
}

export function statusLine(
  state: GameState,
  players: readonly Player[],
  opening: number | null,
): StatusLine {
  if (opening !== null) return plain(`Türchen ${opening} geht auf …`);
  if (isFinished(state)) return plain('Alle Geschenke sind ausgepackt');
  const chooser = lastDrawn(state);
  if (chooser === undefined) return plain('Wer öffnet das erste Türchen?');
  return { before: '', strong: nameOf(players, chooser), after: ' wählt das nächste Türchen' };
}

export function remainingText(remaining: number): string {
  return remaining > 0 ? `noch ${remaining}` : 'fertig';
}

export function progressText(state: GameState): string {
  return `${openedCount(state)} von ${state.doors.length} Geschenken ausgepackt`;
}

/** Extra line of the large reveal for the door that was just opened. */
export function afterwardsText(state: GameState, players: readonly Player[], door: number): string {
  const id = findDoor(state, door)?.openedBy;
  const name = nameOf(players, id);
  const remaining = id === undefined ? 0 : remainingFor(state, id);
  if (remaining === 0) return `Das war das letzte Geschenk für ${name}.`;
  if (remaining === 1) return `Danach wartet noch 1 Geschenk auf ${name}.`;
  return `Danach warten noch ${remaining} Geschenke auf ${name}.`;
}

export function summaryText(people: number, doors: number): string {
  const persons = people === 1 ? '1 Person' : `${people} Personen`;
  return `${persons}, ${doors} Türchen`;
}

export function photoHint(photos: number, gifts: number): string {
  const p = photos === 1 ? '1 Foto' : `${photos} Fotos`;
  const g = gifts === 1 ? '1 Geschenk' : `${gifts} Geschenke`;
  return photos === 0 ? 'Noch kein Foto' : `${p} für ${g}`;
}

export function openError(error: 'unknown-door' | 'already-open', door: number): string {
  return error === 'unknown-door'
    ? `Türchen ${door} gibt es nicht`
    : `Türchen ${door} ist schon offen`;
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

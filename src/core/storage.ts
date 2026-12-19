/**
 * Persists the running game in the browser of the TV page.
 * The storage is passed in, so tests can use a plain in-memory object.
 */
import { GameStateSchema, parse } from '../shared/schema';
import { isConsistent } from './game';
import type { GameState } from './types';

/** The "v1" is the storage format. A new, incompatible format gets a new key. */
export const STORAGE_KEY = 'xmas-gift-chooser-v1';

export type GameStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function serialize(state: GameState): string {
  return JSON.stringify(state);
}

/** Returns null for anything that is not a valid, consistent game. */
export function deserialize(text: string | null): GameState | null {
  if (text === null) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  const state = parse(GameStateSchema, raw);
  return state && isConsistent(state) ? state : null;
}

export function loadGame(storage: GameStorage): GameState | null {
  try {
    return deserialize(storage.getItem(STORAGE_KEY));
  } catch {
    return null; // storage blocked, e.g. in private browsing
  }
}

export function saveGame(storage: GameStorage, state: GameState): void {
  try {
    storage.setItem(STORAGE_KEY, serialize(state));
  } catch {
    // storage full or blocked: the game keeps running in memory
  }
}

export function clearGame(storage: GameStorage): void {
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // nothing to clear
  }
}

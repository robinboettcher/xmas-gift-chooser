import { describe, expect, it } from 'vitest';
import { closeReveal, newGame, openDoor } from './game';
import {
  STORAGE_KEY,
  clearGame,
  deserialize,
  loadGame,
  saveGame,
  serialize,
  type GameStorage,
} from './storage';
import { photoFile, roster, seededRng } from './testing';

function memoryStorage(): GameStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

describe('storage', () => {
  const rng = seededRng(3);
  const fresh = newGame(roster(3, 2, 1), rng);
  const withReveal = openDoor(fresh, 2, () => [photoFile(1, 1)], rng);
  const midGame = openDoor(closeReveal(withReveal), 5, () => [], rng);

  it('survives serialisation and loading unchanged', () => {
    for (const state of [fresh, withReveal, closeReveal(withReveal), midGame]) {
      expect(deserialize(serialize(state))).toEqual(state);
    }
  });

  it('restores a game including an open reveal', () => {
    const storage = memoryStorage();
    saveGame(storage, withReveal);
    expect(storage.data.has(STORAGE_KEY)).toBe(true);
    expect(loadGame(storage)).toEqual(withReveal);
    expect(loadGame(storage)?.reveal).toBe(2);
  });

  it('returns null without a saved game and after clearing', () => {
    const storage = memoryStorage();
    expect(loadGame(storage)).toBeNull();
    saveGame(storage, fresh);
    clearGame(storage);
    expect(loadGame(storage)).toBeNull();
  });

  it('rejects broken, foreign and inconsistent data', () => {
    expect(deserialize('not json')).toBeNull();
    expect(deserialize('null')).toBeNull();
    expect(deserialize('{"version":2}')).toBeNull();
    expect(deserialize(JSON.stringify({ ...fresh, extra: true }))).toBeNull();
    expect(deserialize(JSON.stringify({ ...withReveal, history: [] }))).toBeNull();
    expect(
      deserialize(JSON.stringify({ ...fresh, doors: [{ number: 1, photo: '../secret.jpg' }] })),
    ).toBeNull();
  });

  it('does not throw if the storage is blocked', () => {
    const blocked: GameStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadGame(blocked)).toBeNull();
    expect(() => saveGame(blocked, fresh)).not.toThrow();
    expect(() => clearGame(blocked)).not.toThrow();
  });
});

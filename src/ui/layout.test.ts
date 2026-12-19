import { describe, expect, it } from 'vitest';
import { MIN_TOUCH_DOOR, bestGrid, doorTone, remoteGrid } from './layout';

describe('bestGrid', () => {
  it('fits every door into the area', () => {
    for (const count of [2, 6, 24, 37, 60, 120]) {
      for (const [w, h] of [
        [1238, 850],
        [2476, 1700],
        [800, 500],
        [500, 900],
      ] as const) {
        const { columns, rows, size } = bestGrid(count, w, h, 12);
        expect(columns * rows).toBeGreaterThanOrEqual(count);
        expect(columns * size + (columns - 1) * 12).toBeLessThanOrEqual(w);
        expect(rows * size + (rows - 1) * 12).toBeLessThanOrEqual(h);
      }
    }
  });

  it('makes the doors as large as possible', () => {
    expect(bestGrid(24, 1238, 850, 12)).toMatchObject({ columns: 6, rows: 4 });
    const fit = bestGrid(60, 1238, 850, 12);
    for (let columns = 1; columns <= 60; columns++) {
      const rows = Math.ceil(60 / columns);
      const size = Math.min((1238 - 12 * (columns - 1)) / columns, (850 - 12 * (rows - 1)) / rows);
      expect(fit.size).toBeGreaterThanOrEqual(Math.floor(size));
    }
  });
});

describe('remoteGrid', () => {
  it('uses four columns on a phone in portrait and keeps doors touchable', () => {
    const fit = remoteGrid(24, 360 - 32, 560, 6, 8);
    expect(fit.columns).toBe(4);
    expect(fit.size).toBeGreaterThanOrEqual(MIN_TOUCH_DOOR);
    expect(fit.columns * fit.size + (fit.columns - 1) * 8).toBeLessThanOrEqual(360 - 32);
  });

  it('uses fewer columns if that makes the doors larger without scrolling', () => {
    const fit = remoteGrid(9, 328, 500, 3, 8);
    expect(fit.columns).toBe(3);
    expect(fit.rows * fit.size + (fit.rows - 1) * 8).toBeLessThanOrEqual(500);
    expect(remoteGrid(2, 328, 500, 2, 8).columns).toBe(2);
  });

  it('uses the columns of the TV on a tablet in landscape', () => {
    expect(remoteGrid(24, 1100, 620, 6, 10).columns).toBe(6);
    expect(remoteGrid(60, 1100, 620, 10, 10).columns).toBe(10);
  });

  it('never makes doors smaller than the minimum, even with 60 doors', () => {
    for (const [w, h] of [
      [328, 500],
      [640, 300],
      [700, 380],
      [1000, 600],
      [1300, 900],
    ] as const) {
      for (const tv of [6, 10, 12]) {
        const fit = remoteGrid(60, w, h, tv, 8);
        expect(fit.size).toBeGreaterThanOrEqual(MIN_TOUCH_DOOR);
        expect(fit.columns * fit.size + (fit.columns - 1) * 8).toBeLessThanOrEqual(w);
      }
    }
  });
});

describe('doorTone', () => {
  it('cycles through four colours by number', () => {
    expect([1, 2, 3, 4, 5].map(doorTone)).toEqual([
      'cranberry',
      'paper',
      'fir',
      'gold',
      'cranberry',
    ]);
  });
});

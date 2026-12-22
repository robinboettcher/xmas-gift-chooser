import { describe, expect, it } from 'vitest';
import {
  MIN_TOUCH_DOOR,
  bestGrid,
  doorTone,
  neighbourAt,
  neighbourDoor,
  pile,
  remoteGrid,
  type Point,
} from './layout';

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

describe('neighbourDoor', () => {
  // three columns:  7 2 9
  //                 4 5 1
  //                 8 3 6
  const doors = [7, 2, 9, 4, 5, 1, 8, 3, 6];
  const all = new Set(doors);

  it('starts at the first closed door in reading order', () => {
    expect(neighbourDoor(doors, all, 3, null, 'ArrowRight')).toBe(7);
    expect(neighbourDoor(doors, new Set([5, 6]), 3, null, 'ArrowUp')).toBe(5);
    expect(neighbourDoor(doors, new Set(), 3, null, 'ArrowDown')).toBeNull();
  });

  it('moves to the door next to the marker', () => {
    expect(neighbourDoor(doors, all, 3, 5, 'ArrowLeft')).toBe(4);
    expect(neighbourDoor(doors, all, 3, 5, 'ArrowRight')).toBe(1);
    expect(neighbourDoor(doors, all, 3, 5, 'ArrowUp')).toBe(2);
    expect(neighbourDoor(doors, all, 3, 5, 'ArrowDown')).toBe(3);
  });

  it('stays where it is at the edge of the calendar', () => {
    expect(neighbourDoor(doors, all, 3, 7, 'ArrowLeft')).toBeNull();
    expect(neighbourDoor(doors, all, 3, 7, 'ArrowUp')).toBeNull();
    expect(neighbourDoor(doors, all, 3, 6, 'ArrowRight')).toBeNull();
    expect(neighbourDoor(doors, all, 3, 6, 'ArrowDown')).toBeNull();
  });

  it('jumps over open doors', () => {
    const closed = new Set([7, 9, 8, 6]);
    expect(neighbourDoor(doors, closed, 3, 7, 'ArrowRight')).toBe(9);
    expect(neighbourDoor(doors, closed, 3, 7, 'ArrowDown')).toBe(8);
  });

  it('prefers a door in the same row to a nearer one beside it', () => {
    // from 4 to the right: 1 is two steps away in the same row, 2 is one step up
    expect(neighbourDoor(doors, new Set([4, 2, 1]), 3, 4, 'ArrowRight')).toBe(1);
    // with nothing left in the row, the door beside the path is taken
    expect(neighbourDoor(doors, new Set([4, 2]), 3, 4, 'ArrowRight')).toBe(2);
  });

  it('ignores other keys', () => {
    expect(neighbourDoor(doors, all, 3, 5, 'Enter')).toBeNull();
  });
});

describe('pile', () => {
  it('holds every parcel and fits into the area', () => {
    for (const count of [1, 2, 3, 7, 24, 37, 60, 120]) {
      for (const [w, h] of [
        [1040, 340],
        [1800, 500],
        [600, 300],
      ] as const) {
        const { rows, size } = pile(count, w, h);
        expect(rows.reduce((sum, row) => sum + row, 0)).toBe(count);
        expect(Math.max(...rows) * size).toBeLessThanOrEqual(w);
        expect(rows.length * size).toBeLessThanOrEqual(h);
        expect(size).toBeGreaterThan(0);
      }
    }
  });

  it('gets narrower towards the back, one parcel per row', () => {
    for (const count of [5, 12, 24, 60]) {
      const { rows } = pile(count, 1040, 340);
      for (let i = 1; i < rows.length; i++) {
        const back = rows[i - 1] as number;
        const front = rows[i] as number;
        // the back row takes what is left over, every other row is one shorter
        expect(back).toBeLessThan(front);
        if (i > 1) expect(front - back).toBe(1);
      }
    }
  });

  it('uses the height: 24 parcels lie in three rows', () => {
    expect(pile(24, 1040, 340).rows).toEqual([7, 8, 9]);
  });

  it('keeps a single row when the area is flat', () => {
    expect(pile(6, 1200, 100).rows).toEqual([6]);
  });

  it('copes with nothing to show', () => {
    expect(pile(0, 800, 300).rows).toEqual([1]);
  });
});

describe('neighbourAt', () => {
  // a pile of 2 + 3: the back row sits between the parcels of the front row
  const points = new Map<number, Point>([
    [1, { x: 150, y: 50 }],
    [2, { x: 250, y: 50 }],
    [3, { x: 100, y: 150 }],
    [4, { x: 200, y: 150 }],
    [5, { x: 300, y: 150 }],
  ]);

  it('takes the first parcel without a marker', () => {
    expect(neighbourAt(points, null, 'ArrowRight')).toBe(1);
    expect(neighbourAt(points, 99, 'ArrowLeft')).toBe(1);
  });

  it('walks along a row', () => {
    expect(neighbourAt(points, 3, 'ArrowRight')).toBe(4);
    expect(neighbourAt(points, 5, 'ArrowLeft')).toBe(4);
  });

  it('steps to the nearest parcel of the other row', () => {
    expect(neighbourAt(points, 4, 'ArrowUp')).toBe(1);
    expect(neighbourAt(points, 2, 'ArrowDown')).toBe(4);
    expect(neighbourAt(points, 5, 'ArrowUp')).toBe(2);
  });

  it('stays at the edge', () => {
    expect(neighbourAt(points, 5, 'ArrowRight')).toBeNull();
    expect(neighbourAt(points, 1, 'ArrowUp')).toBeNull();
    expect(neighbourAt(points, 3, 'ArrowDown')).toBeNull();
  });

  it('skips what is not offered, e.g. open parcels', () => {
    const closed = new Map([...points].filter(([number]) => number !== 4));
    expect(neighbourAt(closed, 3, 'ArrowRight')).toBe(5);
  });

  it('copes with nothing to mark', () => {
    expect(neighbourAt(new Map(), null, 'ArrowRight')).toBeNull();
  });
});

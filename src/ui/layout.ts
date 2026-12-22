/** Grid calculations for the calendar and the pile of parcels. Pure functions. */

export interface GridFit {
  columns: number;
  rows: number;
  /** edge length of one square door */
  size: number;
}

/**
 * Picks the number of columns that makes the square doors as large as
 * possible while everything fits into the given area without scrolling.
 */
export function bestGrid(count: number, width: number, height: number, gap: number): GridFit {
  let best: GridFit = { columns: 1, rows: Math.max(1, count), size: 0 };
  for (let columns = 1; columns <= Math.max(1, count); columns++) {
    const rows = Math.ceil(count / columns);
    const size = Math.min(
      (width - gap * (columns - 1)) / columns,
      (height - gap * (rows - 1)) / rows,
    );
    if (size > best.size) best = { columns, rows, size };
  }
  return { ...best, size: Math.max(0, Math.floor(best.size)) };
}

/** Smallest edge of a door on a remote: comfortable to hit with a thumb. */
export const MIN_TOUCH_DOOR = 60;

/** Larger doors than this look clumsy on a phone or tablet. */
const MAX_TOUCH_DOOR = 168;

/**
 * Grid of the calendar on a phone or tablet.
 *
 * A tablet in landscape uses the columns of the TV, so every door sits in the
 * same place. Phones and portrait screens use at most four or six columns in
 * the same reading order, fewer if that makes the doors larger. Doors never
 * get smaller than MIN_TOUCH_DOOR: if the space runs out, the calendar
 * scrolls instead.
 */
export function remoteGrid(
  count: number,
  width: number,
  height: number,
  tvColumns: number,
  gap: number,
): GridFit {
  const doors = Math.max(1, count);
  const fitting = Math.max(1, Math.floor((width + gap) / (MIN_TOUCH_DOOR + gap)));
  const landscapeTablet = width > height && width >= 640;
  const wanted = landscapeTablet ? tvColumns : width < 600 ? 4 : 6;
  const most = Math.max(1, Math.min(wanted, fitting, doors));

  const sizeFor = (columns: number): { byWidth: number; byHeight: number } => {
    const rows = Math.ceil(doors / columns);
    return {
      byWidth: (width - gap * (columns - 1)) / columns,
      byHeight: (height - gap * (rows - 1)) / rows,
    };
  };

  let columns = most;
  if (!landscapeTablet) {
    // Fewer columns if the doors get clearly larger and still fit without
    // scrolling. Among nearly equal sizes the wider grid wins.
    const sizes = new Map<number, number>();
    for (let candidate = 1; candidate <= most; candidate++) {
      const { byWidth, byHeight } = sizeFor(candidate);
      const size = Math.min(byWidth, byHeight, MAX_TOUCH_DOOR);
      if (size >= MIN_TOUCH_DOOR) sizes.set(candidate, size);
    }
    const best = Math.max(0, ...sizes.values());
    for (const [candidate, size] of sizes) {
      if (size >= best * 0.9) columns = candidate;
    }
  }

  const { byWidth, byHeight } = sizeFor(columns);
  // use the height as well if that still leaves a comfortable door
  const size = Math.min(byWidth, Math.max(byHeight, MIN_TOUCH_DOOR), MAX_TOUCH_DOOR);
  return { columns, rows: Math.ceil(doors / columns), size: Math.floor(size) };
}

/**
 * The closed door the marker moves to with an arrow key: the nearest one in
 * that direction, and rather one in the same row or column than one beside it.
 * `doors` are the numbers in the order of the calendar. Without a marker the
 * first closed door is taken. Null means that the marker stays where it is.
 */
export function neighbourDoor(
  doors: readonly number[],
  closed: ReadonlySet<number>,
  columns: number,
  from: number | null,
  key: string,
): number | null {
  if (from === null) return doors.find((number) => closed.has(number)) ?? null;
  const position = (number: number): { column: number; row: number } => {
    const index = doors.indexOf(number);
    return { column: index % columns, row: Math.floor(index / columns) };
  };
  const start = position(from);
  const dx = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
  const dy = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
  let best: number | null = null;
  let bestCost = Infinity;
  for (const number of closed) {
    if (number === from) continue;
    const to = position(number);
    const along = (to.column - start.column) * dx + (to.row - start.row) * dy;
    const across = Math.abs((to.column - start.column) * dy) + Math.abs((to.row - start.row) * dx);
    if (along <= 0) continue;
    const cost = along + across * 2.5;
    if (cost < bestCost) {
      bestCost = cost;
      best = number;
    }
  }
  return best;
}

export interface Point {
  x: number;
  y: number;
}

/**
 * The same choice for things that do not sit in a grid, like the parcels
 * under the tree: `points` are the centres of everything that can be marked.
 * The nearest one in the direction of the arrow wins, and rather one straight
 * ahead than one off to the side. Without a marker the first one is taken.
 */
export function neighbourAt(
  points: ReadonlyMap<number, Point>,
  from: number | null,
  key: string,
): number | null {
  const start = from === null ? undefined : points.get(from);
  if (!start) return points.keys().next().value ?? null;
  const dx = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
  const dy = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
  let best: number | null = null;
  let bestCost = Infinity;
  for (const [number, point] of points) {
    if (number === from) continue;
    const along = (point.x - start.x) * dx + (point.y - start.y) * dy;
    const across = Math.abs((point.x - start.x) * dy) + Math.abs((point.y - start.y) * dx);
    // a step of less than a pixel is the same row or column, not a direction
    if (along < 1) continue;
    const cost = along + across * 2.5;
    if (cost < bestCost) {
      bestCost = cost;
      best = number;
    }
  }
  return best;
}

export interface Pile {
  /** parcels per row, from the back row to the front row */
  rows: number[];
  /** edge length of the square each parcel has for itself */
  size: number;
}

/**
 * Stacks parcels into a pile: every row towards the back is one parcel
 * shorter than the row in front of it, and what is left over lies at the
 * very back. Picks the number of rows that makes the parcels as large as
 * possible while the pile fits into the given area.
 */
export function pile(count: number, width: number, height: number): Pile {
  const parcels = Math.max(1, count);
  let best: Pile = { rows: [parcels], size: 0 };
  for (let rowCount = 1; rowCount <= parcels; rowCount++) {
    // the shortest front row whose pile holds everything
    const front = Math.ceil(parcels / rowCount + (rowCount - 1) / 2);
    if (front < rowCount) break;
    const rows: number[] = [];
    let left = parcels;
    for (let row = 0; row < rowCount && left > 0; row++) {
      const here = Math.min(left, front - row);
      rows.unshift(here);
      left -= here;
    }
    const size = Math.min(width / front, height / rows.length);
    if (size > best.size) best = { rows, size };
  }
  return { rows: best.rows, size: Math.max(0, Math.floor(best.size)) };
}

export type DoorTone = 'paper' | 'cranberry' | 'fir' | 'gold';
const TONES: readonly DoorTone[] = ['cranberry', 'paper', 'fir', 'gold'];

/** Four paper colours take turns. The colour belongs to the number, not the position. */
export function doorTone(number: number): DoorTone {
  return TONES[(number - 1) % TONES.length] as DoorTone;
}

/** Grid calculations for the calendar. Pure functions. */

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

export type DoorTone = 'paper' | 'cranberry' | 'fir' | 'gold';
const TONES: readonly DoorTone[] = ['cranberry', 'paper', 'fir', 'gold'];

/** Four paper colours take turns. The colour belongs to the number, not the position. */
export function doorTone(number: number): DoorTone {
  return TONES[(number - 1) % TONES.length] as DoorTone;
}

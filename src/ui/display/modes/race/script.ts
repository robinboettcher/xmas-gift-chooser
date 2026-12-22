/**
 * The course of one race, worked out before it starts. Who wins is decided
 * by the draw; this only writes the story around it: who leads when, who
 * falls back, who comes from behind. Pure, the random generator is passed in.
 */
import type { Rng } from '../../../../core/types';

export interface RaceScript {
  /** seconds from the start until the winner crosses the line */
  duration: number;
  /** per runner the share of the track covered, at even steps from start to finish */
  tracks: Map<string, number[]>;
  /** somebody loses a moment on the way; `at` is a share of the duration */
  stumble: { id: string; at: number } | null;
}

const STEPS = 120;
/** points between which the speed of a runner changes */
const SECTIONS = 6;
/** how far a runner who does not win gets at most: clearly not over the line */
const BEST_LOSER = 0.985;
const STUMBLE_LENGTH = 0.07;

type Shape = 'even' | 'late' | 'early';

/** Speeds along the track: steady, strong at the end, or strong at the start. */
function speeds(shape: Shape, rng: Rng): number[] {
  return Array.from({ length: SECTIONS + 1 }, (_, i) => {
    const along = i / SECTIONS;
    const base = shape === 'late' ? 0.7 + 0.8 * along : shape === 'early' ? 1.45 - 0.7 * along : 1;
    return base + (rng() - 0.5) * (shape === 'even' ? 0.5 : 0.24);
  });
}

/** Turns speeds into the way covered, ending exactly at `end`. */
function track(speedAt: readonly number[], end: number, stumbleAt: number | null): number[] {
  const way = [0];
  let total = 0;
  for (let step = 1; step <= STEPS; step++) {
    const along = (step - 0.5) / STEPS;
    const section = Math.min(SECTIONS - 1, Math.floor(along * SECTIONS));
    const within = along * SECTIONS - section;
    const from = speedAt[section] ?? 1;
    const to = speedAt[section + 1] ?? 1;
    let speed = from + (to - from) * within;
    // away from the start line it takes a moment to get going
    speed *= Math.min(1, 0.2 + along / 0.07);
    if (stumbleAt !== null && along >= stumbleAt && along < stumbleAt + STUMBLE_LENGTH) {
      speed *= 0.12;
    }
    total += Math.max(0.05, speed);
    way.push(total);
  }
  return way.map((value) => (value / total) * end);
}

/**
 * Writes the race for these runners. The winner covers the whole track in
 * `duration`; everybody else is still on the way at that moment.
 */
export function raceScript(runners: readonly string[], winner: string, rng: Rng): RaceScript {
  const others = runners.filter((id) => id !== winner);
  const tracks = new Map<string, number[]>();
  if (others.length === 0) {
    // nobody to race against: a short run on their own
    tracks.set(winner, track(speeds('even', rng), 1, null));
    return { duration: 3.4, tracks, stumble: null };
  }

  const plot = rng();
  const comeback = plot < 0.4;
  const stumbling = !comeback && plot < 0.65;
  // the rival makes it exciting: in front for long, beaten in the end
  const rival = others[Math.min(others.length - 1, Math.floor(rng() * others.length))] as string;
  const stumble = stumbling ? { id: rival, at: 0.68 + rng() * 0.12 } : null;

  tracks.set(winner, track(speeds(comeback ? 'late' : 'even', rng), 1, null));
  for (const id of others) {
    if (id === rival) {
      const end = BEST_LOSER - rng() * 0.045;
      tracks.set(
        id,
        track(speeds(comeback || stumbling ? 'early' : 'even', rng), end, stumble?.at ?? null),
      );
    } else {
      tracks.set(id, track(speeds(rng() < 0.3 ? 'early' : 'even', rng), 0.7 + rng() * 0.23, null));
    }
  }
  return { duration: 6.5 + rng() * 2, tracks, stumble };
}

/** How far a runner is after this share of the duration, between 0 and 1. */
export function positionAt(way: readonly number[], share: number): number {
  const at = Math.max(0, Math.min(1, share)) * STEPS;
  const step = Math.min(STEPS - 1, Math.floor(at));
  const from = way[step] ?? 0;
  const to = way[step + 1] ?? from;
  return from + (to - from) * (at - step);
}

/** The two runners in front at this moment, the leader first. */
export function leadersAt(script: RaceScript, share: number): { id: string; way: number }[] {
  return [...script.tracks]
    .map(([id, way]) => ({ id, way: positionAt(way, share) }))
    .sort((a, b) => b.way - a.way)
    .slice(0, 2);
}

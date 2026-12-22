/**
 * A game mode is a "skin" on top of the draw: it shows who was drawn, it
 * never decides it. The TV page talks to every mode through `GameMode` and
 * hands it the `ModeContext`; the party can change the mode between two gifts.
 *
 * Three modes exist: the doors of the calendar, the reindeer race, and the
 * parcels under the tree.
 */
import type { GameState, Player } from '../../core/types';
import type { StatusLine } from '../i18n';
import type { ParticleField } from './fx/particles';
import type { Sound } from './fx/sound';
import type { Soundscape } from './fx/soundscape';
import type { Variant } from './fx/variants';
import type { Reveal, RevealContent } from './reveal';

export interface ModeContext {
  /** people as currently configured (names and photos can change during a game) */
  players(): readonly Player[];
  /** null while nothing is configured */
  game(): GameState | null;
  particles: ParticleField;
  sound: Sound;
  /** the large reveal that takes over from the mode */
  reveal: Reveal;
  /** parts of the page that step back while the show runs (status line, sidebar) */
  chrome: readonly HTMLElement[];
  /** somebody clicked a closed door */
  onPick(door: number): void;
  /** somebody asked for the next gift without choosing a door */
  onStart(): void;
  /** a line for the status line while a show runs, null to give it back */
  comment(line: StatusLine | null): void;
  reducedMotion(): boolean;
}

/** One gift is drawn: everything a mode needs to put on its show. */
export interface Show {
  /** the door that stands for this gift */
  door: number;
  /** the last gift of the evening gets a longer build-up */
  last: boolean;
  variant: Variant;
  /** the sounds of this show, they change from gift to gift */
  sounds: Soundscape;
  reveal: RevealContent;
  /** the person drawn, and everybody who had a gift left before the draw */
  winner: string;
  runners: readonly string[];
}

export interface GameMode {
  /** columns of the calendar, for the arrow keys and the remotes */
  readonly columns: number;
  /** Brings the mode in line with the game state. */
  render(): void;
  /** Marks a door, or none. */
  setSelected(door: number | null): void;
  /**
   * The closed door an arrow key moves the marker to, null if it stays where
   * it is. Without a marker the first closed door is taken.
   */
  neighbour(from: number | null, key: string): number | null;
  /** Marks the door whose photo is on its way or in the reveal. */
  setAway(door: number | null): void;
  /** Somebody else takes over the gift behind the standing reveal. */
  refresh(door: number): void;
  /** Puts on the show. Resolves once the large reveal stands still. */
  play(show: Show): Promise<void>;
  /** The way back after "Weiter". `onLanding` fires when the photo arrives. */
  settle(door: number, onLanding: () => void): Promise<void>;
  /** Stops a running show and puts the stage back to rest. */
  cancel(): void;
  /** The entrance at the start of a game. */
  intro(): Promise<void>;
  /** Quiet motion while the finale stands. */
  startWave(): void;
  stopWave(): void;
}

/**
 * Resolves when a timeline has run to its end, after `onComplete`. A timeline
 * that is killed resolves too: the caller checks whether its show still applies.
 */
export function finished(timeline: GSAPTimeline, onComplete: () => void): Promise<void> {
  return new Promise<void>((resolve) => {
    timeline.eventCallback('onComplete', () => {
      onComplete();
      resolve();
    });
    timeline.eventCallback('onInterrupt', () => resolve());
  });
}

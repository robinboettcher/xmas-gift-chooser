/**
 * A game mode is a "skin" on top of the draw: it shows who was drawn, it
 * never decides it. This is what a mode gets from the page around it.
 */
import type { GameState, Player } from '../../core/types';
import type { ParticleField } from './fx/particles';
import type { Sound } from './fx/sound';
import type { Reveal } from './reveal';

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
  reducedMotion(): boolean;
}

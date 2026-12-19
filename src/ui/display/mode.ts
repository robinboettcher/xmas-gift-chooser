/**
 * A game mode is a "skin" on top of the draw: it shows who was drawn, it
 * never decides it. Version 1 ships one mode, the advent calendar doors.
 */
import type { GameState, Player } from '../../core/types';
import type { ParticleField } from './fx/particles';
import type { Sound } from './fx/sound';
import type { Reveal } from './reveal';

export interface ModeContext {
  /** people as currently configured (names and photos can change during a game) */
  players(): readonly Player[];
  game(): GameState;
  particles: ParticleField;
  sound: Sound;
  /** the large reveal that takes over from the mode */
  reveal: Reveal;
  /** parts of the page that step back while the show runs (status line, sidebar) */
  chrome: readonly HTMLElement[];
  /** somebody picked something with the mouse, e.g. clicked a door */
  onPick(input: unknown): void;
  reducedMotion(): boolean;
}

export interface GameMode {
  mount(el: HTMLElement, ctx: ModeContext): void;
  /**
   * The winner is known before the animation starts. The mode only puts on
   * the show and resolves once the large reveal stands still.
   */
  play(winner: Player, photo: string | undefined, input: unknown): Promise<void>;
  unmount(): void;
}

export function colorIndexOf(players: readonly Player[], id: string | undefined): number {
  return Math.max(
    0,
    players.findIndex((p) => p.id === id),
  );
}

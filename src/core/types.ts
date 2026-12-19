export type { Config, Door, GameState, Player } from '../shared/schema';

/** Returns a float in [0, 1), like Math.random. Injected to keep draws testable. */
export type Rng = () => number;

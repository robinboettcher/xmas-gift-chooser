/** Looks of the opening show. The choreography stays, particles and light change. */
import { pickIndex } from '../../../core/draw';
import type { Rng } from '../../../core/types';

export type ParticleKind = 'dust' | 'snow' | 'star' | 'confetti';

export interface Variant {
  id: string;
  particle: ParticleKind;
  /** colour of the light that falls out of the niche */
  light: string;
  colors: readonly string[];
}

export const VARIANTS: readonly Variant[] = [
  {
    id: 'gold-dust',
    particle: 'dust',
    light: '#ffd27a',
    colors: ['#e0a93b', '#ffd27a', '#fff1c9', '#c98a1e'],
  },
  {
    id: 'snow-swirl',
    particle: 'snow',
    light: '#cfe6ff',
    colors: ['#ffffff', '#dcebff', '#b9d4f5'],
  },
  {
    id: 'star-sparks',
    particle: 'star',
    light: '#fff0c2',
    colors: ['#ffffff', '#fff0c2', '#ffd98a'],
  },
  {
    id: 'confetti',
    particle: 'confetti',
    light: '#ffc7a6',
    colors: ['#f3ead8', '#b3323f', '#1f6b52', '#e0a93b'],
  },
];

/** Picks a variant at random, never the same one twice in a row. */
export function pickVariant(previous: string | undefined, rng: Rng): Variant {
  const choices = VARIANTS.filter((variant) => variant.id !== previous);
  return choices[pickIndex(choices.length, rng)] as Variant;
}

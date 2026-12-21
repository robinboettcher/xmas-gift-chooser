/** Photo of a person, or a coloured circle with initials if there is none. */
import type { Door, Player } from '../core/types';
import { photoUrl } from '../net/api';
import { h } from './dom';
import { initials } from './text';

/** Number of fixed colours for people without a photo, see components.css. */
const AVATAR_COLORS = 10;

/** People get their colour by their place in the list; unknown people the first one. */
export function colorIndexOf(players: readonly Player[], id: string | undefined): number {
  return Math.max(
    0,
    players.findIndex((p) => p.id === id),
  );
}

/** The photo an open door shows: the one drawn for it, or the main photo if that was deleted. */
export function photoOf(door: Door | undefined, player: Player | undefined): string | undefined {
  return door?.photo !== undefined && player?.photos.includes(door.photo)
    ? door.photo
    : player?.photos[0];
}

export function avatar(
  name: string,
  colorIndex: number,
  photo: string | undefined,
  className = '',
): HTMLElement {
  const el = h('div', {
    class: `avatar ${className}`.trim(),
    dataset: { color: ((colorIndex % AVATAR_COLORS) + AVATAR_COLORS) % AVATAR_COLORS },
  });
  const letters = h('span', { class: 'avatar__initials', 'aria-hidden': 'true' }, initials(name));
  el.append(letters);
  if (photo !== undefined) {
    const img = h('img', {
      class: 'avatar__img',
      src: photo.startsWith('blob:') ? photo : photoUrl(photo),
      alt: '',
      draggable: 'false',
      decoding: 'async',
    });
    // Initials only show if there is no photo: no flash of letters while it loads.
    el.classList.add('avatar--photo');
    img.addEventListener('error', () => {
      img.remove();
      el.classList.remove('avatar--photo');
    });
    el.append(img);
  }
  return el;
}

/** Photo of a person, or a coloured circle with initials if there is none. */
import { photoUrl } from '../net/api';
import { h } from './dom';
import { initials } from './text';

/** Number of fixed colours for people without a photo, see avatar.css. */
export const AVATAR_COLORS = 10;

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

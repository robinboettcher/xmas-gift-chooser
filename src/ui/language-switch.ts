/** The switch between German and English. The choice applies to every device. */
import { ApiError, putLanguage } from '../net/api';
import type { Language } from '../shared/schema';
import { h } from './dom';
import { attrs, language, onLanguage, setLanguage } from './i18n';

const NAMES: Record<Language, string> = { de: 'Deutsch', en: 'English' };

/**
 * Switches this device at once and tells the server, which tells all other
 * devices. If the server cannot be reached the choice only holds here until
 * the page is loaded again.
 */
export function chooseLanguage(next: Language, onPinRequired?: () => void): void {
  setLanguage(next);
  putLanguage(next).catch((error: unknown) => {
    if (error instanceof ApiError && error.pinRequired) onPinRequired?.();
  });
}

/** Two buttons side by side, each named in its own language. */
export function languageSwitch(onPinRequired?: () => void): HTMLElement {
  const buttons = (Object.keys(NAMES) as Language[]).map((code) => {
    const button = h(
      'button',
      { class: 'segmented__option', type: 'button', lang: code },
      NAMES[code],
    );
    button.addEventListener('click', () => chooseLanguage(code, onPinRequired));
    return { code, button };
  });
  const el = attrs(
    h('div', { class: 'segmented', role: 'group' }, ...buttons.map((entry) => entry.button)),
    { 'aria-label': (m) => m.setup.language },
  );
  const mark = (): void => {
    for (const { code, button } of buttons) {
      button.setAttribute('aria-pressed', String(code === language()));
    }
  };
  mark();
  onLanguage(el, mark);
  return el;
}

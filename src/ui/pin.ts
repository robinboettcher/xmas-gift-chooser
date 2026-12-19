/** PIN entry, shown when the server runs with ACCESS_PIN. */
import { ApiError, login } from '../net/api';
import { h } from './dom';

export function pinScreen(onDone: () => void): HTMLElement {
  const input = h('input', {
    class: 'field pin__input',
    type: 'password',
    inputmode: 'numeric',
    autocomplete: 'off',
    maxlength: '64',
    'aria-label': 'PIN',
    placeholder: 'PIN',
  });
  const error = h('p', { class: 'field-error', role: 'alert' });
  const submit = h(
    'button',
    { class: 'button button--primary button--large', type: 'submit' },
    'Weiter',
  );

  const form = h(
    'form',
    { class: 'pin' },
    h('h1', { class: 'pin__title' }, 'Bitte die PIN eingeben'),
    h('p', { class: 'pin__text' }, 'Sie schützt die Auslosung, solange Gäste im WLAN sind.'),
    input,
    error,
    submit,
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (input.value.trim() === '') {
      error.textContent = 'Bitte die PIN eintragen.';
      return;
    }
    submit.disabled = true;
    error.textContent = '';
    login(input.value)
      .then(onDone)
      .catch((reason: unknown) => {
        const status = reason instanceof ApiError ? reason.status : 0;
        error.textContent =
          status === 429
            ? 'Zu viele Versuche. Bitte eine Minute warten.'
            : status === 401
              ? 'Die PIN stimmt nicht.'
              : 'Der Laptop ist gerade nicht erreichbar.';
        input.select();
      })
      .finally(() => (submit.disabled = false));
  });

  queueMicrotask(() => input.focus());
  return form;
}

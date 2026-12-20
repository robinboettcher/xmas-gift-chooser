/** PIN entry, shown when the server runs with ACCESS_PIN. */
import { ApiError, login } from '../net/api';
import { h } from './dom';
import { t, tx } from './i18n';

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
    tx((m) => m.common.next),
  );

  const form = h(
    'form',
    { class: 'pin' },
    h(
      'h1',
      { class: 'pin__title' },
      tx((m) => m.pin.title),
    ),
    h(
      'p',
      { class: 'pin__text' },
      tx((m) => m.pin.text),
    ),
    input,
    error,
    submit,
  );

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (input.value.trim() === '') {
      error.textContent = t().pin.empty;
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
            ? t().pin.tooMany
            : status === 401
              ? t().pin.wrong
              : t().common.laptopOffline;
        input.select();
      })
      .finally(() => (submit.disabled = false));
  });

  queueMicrotask(() => input.focus());
  return form;
}

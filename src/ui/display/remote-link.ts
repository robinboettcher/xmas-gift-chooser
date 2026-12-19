/**
 * Address and QR code of the remote page.
 *
 * Inside a container the server does not know the Wi-Fi address of the
 * laptop. The address therefore comes from, in this order: PUBLIC_HOST, the
 * host name this page was opened with (unless it is localhost), or a field
 * that is filled in once and remembered in this browser.
 */
import { h, replace } from '../dom';
import { qrCode } from '../qr';

const STORAGE_KEY = 'xmas-gift-chooser-host';
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const HOST_PATTERN =
  /^(?:(?:\d{1,3}\.){3}\d{1,3}|[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*)$/i;

function storedHost(): string | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value !== null && HOST_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

function knownHost(publicHost: string | null): string | null {
  if (publicHost !== null) return publicHost;
  if (!LOCAL.has(location.hostname)) return location.hostname;
  return null;
}

export function remoteUrl(host: string): string {
  const port = location.port === '' ? '' : `:${location.port}`;
  return `${location.protocol}//${host}${port}/remote`;
}

/**
 * A card with QR code and address. Shows the address field instead if the
 * address of the laptop is not known yet.
 */
export function remoteCard(publicHost: string | null, title: string, compact = false): HTMLElement {
  const body = h('div', { class: 'remote-card__body' });
  const card = h('section', { class: 'remote-card' }, body);

  function render(): void {
    const fixed = knownHost(publicHost);
    const host = fixed ?? storedHost();

    const input = h('input', {
      class: 'field',
      type: 'text',
      inputmode: 'url',
      placeholder: 'z. B. 192.168.0.42',
      'aria-label': 'Adresse des Laptops im WLAN',
      autocomplete: 'off',
      spellcheck: 'false',
      value: host ?? '',
    });
    const error = h('p', { class: 'field-error', role: 'alert' });
    const form = h(
      'form',
      { class: 'remote-card__form' },
      h('label', { class: 'remote-card__label' }, 'Adresse des Laptops im WLAN'),
      h(
        'div',
        { class: 'remote-card__row' },
        input,
        h('button', { class: 'button', type: 'submit' }, 'Übernehmen'),
      ),
      error,
      h(
        'p',
        { class: 'remote-card__hint' },
        'So findest du sie unter Windows: Eingabeaufforderung öffnen, ',
        h('code', {}, 'ipconfig'),
        ' eintippen und die IPv4-Adresse ablesen.',
      ),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = input.value
        .trim()
        .replace(/^https?:\/\//i, '')
        .replace(/[:/].*$/, '');
      if (!HOST_PATTERN.test(value) || LOCAL.has(value.toLowerCase())) {
        error.textContent = 'Bitte die Adresse des Laptops eintragen, zum Beispiel 192.168.0.42';
        return;
      }
      try {
        localStorage.setItem(STORAGE_KEY, value);
      } catch {
        // without storage the address only lasts until the page is reloaded
      }
      render();
    });

    if (host === null && compact) {
      replace(
        body,
        h(
          'div',
          { class: 'remote-card__text' },
          h('h2', { class: 'remote-card__title' }, title),
          h(
            'p',
            { class: 'remote-card__url' },
            'Zum Verbinden oben auf das Telefon-Symbol klicken.',
          ),
        ),
      );
      return;
    }
    if (host === null) {
      replace(
        body,
        h(
          'div',
          { class: 'remote-card__text' },
          h('h2', { class: 'remote-card__title' }, title),
          h(
            'p',
            {},
            'Damit Handy oder Tablet den Laptop finden, braucht es einmal seine Adresse im WLAN.',
          ),
          form,
        ),
      );
      return;
    }

    const url = remoteUrl(host);
    replace(
      body,
      h('div', { class: 'remote-card__qr' }, qrCode(url, `QR-Code für ${url}`)),
      h(
        'div',
        { class: 'remote-card__text' },
        h('h2', { class: 'remote-card__title' }, title),
        h(
          'p',
          {},
          'QR-Code mit der Kamera scannen. Das Gerät muss im selben WLAN sein wie der Laptop.',
        ),
        h('p', { class: 'remote-card__url' }, url.replace(/^https?:\/\//, '')),
        // an address typed in by hand can be corrected
        fixed === null && !compact ? form : null,
      ),
    );
  }

  render();
  return card;
}

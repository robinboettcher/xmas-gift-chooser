/**
 * Address and QR code of the remote page.
 *
 * Inside a container the server does not know the Wi-Fi address of the
 * laptop. The address therefore comes from, in this order: PUBLIC_HOST, the
 * host name this page was opened with (unless it is localhost), or a field
 * that is filled in once and remembered in this browser.
 */
import { h, replace } from '../dom';
import { onLanguage, t, type Messages } from '../i18n';
import { qrCode } from '../qr';

const STORAGE_KEY = 'xmas-gift-chooser-host';
/** A QR code that nobody followed for this long is probably not reachable. */
const HELP_AFTER_MS = 45_000;

/** Remotes that are connected right now, as the server reports it. */
let remotes = 0;
const watchers = new Set<() => void>();

/** Tells every card on the page how many remotes are connected. */
export function setRemoteCount(count: number): void {
  if (count === remotes) return;
  remotes = count;
  watchers.forEach((update) => update());
}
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

function remoteUrl(host: string): string {
  const port = location.port === '' ? '' : `:${location.port}`;
  return `${location.protocol}//${host}${port}/remote`;
}

/**
 * The address as people read it, without "http://". Where space is tight it
 * breaks before the port or before the path, never in the middle of a number.
 */
function readableAddress(host: string): (Node | string)[] {
  const port = location.port === '' ? [] : [h('wbr'), `:${location.port}`];
  return [host, ...port, h('wbr'), '/remote'];
}

/**
 * A card with QR code and address. Shows the address field instead if the
 * address of the laptop is not known yet.
 */
export function remoteCard(
  publicHost: string | null,
  pickTitle: (messages: Messages) => string,
  compact = false,
): HTMLElement {
  const body = h('div', { class: 'remote-card__body' });
  const footer = h('div', { class: 'remote-card__footer' });
  const card = h('section', { class: 'remote-card' }, body, footer);
  /** the address the QR code leads to, null while only the address field is shown */
  let shownUrl: string | null = null;
  let helpOpen = false;
  let helpTimer = 0;

  /**
   * Below the QR code: whether a device followed it, and what to check if
   * none does. The help opens by itself after a while without a device.
   */
  function renderFooter(): void {
    window.clearTimeout(helpTimer);
    if (shownUrl === null || compact) {
      replace(footer);
      return;
    }
    const words = t().remoteCard;
    if (remotes > 0) {
      helpOpen = false;
      replace(
        footer,
        h(
          'p',
          { class: 'remote-card__status remote-card__status--ok', role: 'status' },
          words.connected(remotes),
        ),
      );
      return;
    }
    const help = h(
      'details',
      { class: 'remote-card__help' },
      h('summary', {}, words.helpTitle),
      h(
        'ol',
        {},
        h('li', {}, words.helpWifi),
        h(
          'li',
          {},
          words.helpTestBefore,
          h('a', { href: shownUrl, target: '_blank', rel: 'noopener' }, words.helpTestLink),
          words.helpTestAfter,
        ),
        h('li', {}, words.helpFirewall),
        h('li', {}, words.helpLaptop),
      ),
    );
    help.open = helpOpen;
    help.addEventListener('toggle', () => (helpOpen = help.open));
    replace(
      footer,
      h('p', { class: 'remote-card__status', role: 'status' }, words.noneConnected),
      help,
    );
    if (!helpOpen) {
      helpTimer = window.setTimeout(() => {
        if (card.isConnected && remotes === 0) help.open = true;
      }, HELP_AFTER_MS);
    }
  }

  const onRemotes = (): void => {
    // a card that left the page stops listening
    if (!card.isConnected) {
      watchers.delete(onRemotes);
      window.clearTimeout(helpTimer);
      return;
    }
    renderFooter();
  };
  // the small card has no footer, so it has nothing to keep up to date
  if (!compact) watchers.add(onRemotes);

  function render(): void {
    const words = t().remoteCard;
    const title = pickTitle(t());
    const fixed = knownHost(publicHost);
    const host = fixed ?? storedHost();

    const input = h('input', {
      class: 'field',
      type: 'text',
      inputmode: 'url',
      placeholder: words.placeholder,
      'aria-label': words.address,
      autocomplete: 'off',
      spellcheck: 'false',
      value: host ?? '',
    });
    const error = h('p', { class: 'field-error', role: 'alert' });
    const form = h(
      'form',
      { class: 'remote-card__form' },
      h('label', { class: 'remote-card__label' }, words.address),
      h(
        'div',
        { class: 'remote-card__row' },
        input,
        h('button', { class: 'button', type: 'submit' }, words.apply),
      ),
      error,
      h(
        'p',
        { class: 'remote-card__hint' },
        words.hintBefore,
        h('code', {}, 'ipconfig'),
        words.hintAfter,
      ),
    );
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const value = input.value
        .trim()
        .replace(/^https?:\/\//i, '')
        .replace(/[:/].*$/, '');
      if (!HOST_PATTERN.test(value) || LOCAL.has(value.toLowerCase())) {
        error.textContent = t().remoteCard.invalid;
        return;
      }
      try {
        localStorage.setItem(STORAGE_KEY, value);
      } catch {
        // without storage the address only lasts until the page is reloaded
      }
      render();
    });

    shownUrl = host === null ? null : remoteUrl(host);
    renderFooter();

    if (host === null && compact) {
      replace(
        body,
        h(
          'div',
          { class: 'remote-card__text' },
          h('h2', { class: 'remote-card__title' }, title),
          h('p', { class: 'remote-card__url' }, words.clickPhone),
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
          h('p', {}, words.needsAddress),
          form,
        ),
      );
      return;
    }

    const url = remoteUrl(host);
    replace(
      body,
      h('div', { class: 'remote-card__qr' }, qrCode(url, words.qrLabel(url))),
      h(
        'div',
        { class: 'remote-card__text' },
        h('h2', { class: 'remote-card__title' }, title),
        h('p', {}, words.scan),
        h('p', { class: 'remote-card__url' }, ...readableAddress(host)),
        // an address typed in by hand can be corrected
        fixed === null && !compact ? form : null,
      ),
    );
  }

  render();
  onLanguage(card, render);
  return card;
}

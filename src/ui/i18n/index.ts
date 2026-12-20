/**
 * The language of the interface: German or English.
 *
 * One language applies to the whole party. The server remembers it and tells
 * every device when it changes. Until somebody has chosen, each device
 * follows the language of its browser.
 *
 * Views do not reload on a change (the TV page would lose its sound and an
 * open setup its draft). Instead they register what to refresh with
 * `onLanguage`, or use `tx` and `attrs` for texts that never change otherwise.
 */
import type { Language } from '../../shared/schema';
import { de, type Messages } from './de';
import { en } from './en';

export type { Language } from '../../shared/schema';
export type { Messages, StatusLine } from './de';

export const MESSAGES: Record<Language, Messages> = { de, en };

const STORAGE_KEY = 'xmas-gift-chooser-language';

/** German for browsers set to German, English for everybody else. */
export function languageOf(browserLanguage: string | undefined): Language {
  return browserLanguage?.toLowerCase().startsWith('de') ? 'de' : 'en';
}

function initialLanguage(): Language {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (stored === 'de' || stored === 'en') return stored;
  } catch {
    // storage is blocked: fall through to the browser language
  }
  return languageOf(globalThis.navigator?.language);
}

let current: Language = initialLanguage();

export function language(): Language {
  return current;
}

/** The wording in the current language. */
export function t(): Messages {
  return MESSAGES[current];
}

export function otherLanguage(): Language {
  return current === 'de' ? 'en' : 'de';
}

/* ---------- refreshing on a change ---------- */

/**
 * Updates are kept per owner in a WeakMap, so an element that left the page
 * for good takes its updates with it.
 */
const updates = new WeakMap<object, (() => void)[]>();
let owners: WeakRef<object>[] = [];
const PRUNE_AT = 400;

function prune(): void {
  owners = owners.filter((ref) => ref.deref() !== undefined);
}

/**
 * Runs `update` after every change of language, for as long as `owner`
 * (usually the element the update writes to) is alive.
 */
export function onLanguage(owner: object, update: () => void): void {
  const list = updates.get(owner);
  if (list) {
    list.push(update);
    return;
  }
  updates.set(owner, [update]);
  if (owners.length >= PRUNE_AT) prune();
  owners.push(new WeakRef(owner));
}

function applyToDocument(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.lang = current;
  document.title = root.classList.contains('remote') ? t().titles.remote : t().titles.display;
}

/** Switches the language on this device. Returns false if nothing changed. */
export function setLanguage(next: Language): boolean {
  if (next === current) return false;
  current = next;
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, next);
  } catch {
    // without storage the choice still comes back from the server
  }
  applyToDocument();
  prune();
  for (const ref of [...owners]) {
    const owner = ref.deref();
    if (owner) for (const update of updates.get(owner) ?? []) update();
  }
  return true;
}

applyToDocument();

/* ---------- helpers for texts that only depend on the language ---------- */

/** A text node that follows the language. */
export function tx(pick: (messages: Messages) => string): Text {
  const node = document.createTextNode(pick(t()));
  onLanguage(node, () => (node.data = pick(t())));
  return node;
}

/** Sets attributes (title, aria-label, placeholder …) that follow the language. */
export function attrs<E extends Element>(
  el: E,
  values: Record<string, (messages: Messages) => string>,
): E {
  const apply = (): void => {
    for (const [name, pick] of Object.entries(values)) el.setAttribute(name, pick(t()));
  };
  apply();
  onLanguage(el, apply);
  return el;
}

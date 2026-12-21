/** Small modal windows. Used sparingly: questions only for actions that lose something. */
import { hasStarted, isFinished } from '../core/game';
import type { GameState } from '../core/types';
import { h } from './dom';
import { t } from './i18n';

interface ConfirmOptions {
  title: string;
  message: string;
  confirm: string;
  /** marks the confirming button as destructive */
  danger?: boolean;
}

/** Opens a dialog on top of the page. It closes on a click beside it and removes itself. */
function showModal(dialog: HTMLDialogElement): void {
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.body.append(dialog);
  dialog.showModal();
}

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const cancel = h('button', { class: 'button', type: 'button' }, t().common.cancel);
    const confirm = h(
      'button',
      { class: `button ${options.danger ? 'button--danger' : 'button--primary'}`, type: 'button' },
      options.confirm,
    );
    const dialog = h(
      'dialog',
      { class: 'dialog' },
      h('h2', { class: 'dialog__title' }, options.title),
      h('p', { class: 'dialog__text' }, options.message),
      h('div', { class: 'dialog__actions' }, cancel, confirm),
    );
    let result = false;
    cancel.addEventListener('click', () => dialog.close());
    confirm.addEventListener('click', () => {
      result = true;
      dialog.close();
    });
    dialog.addEventListener('close', () => resolve(result));
    showModal(dialog);
    cancel.focus();
  });
}

/**
 * Asks before a calendar with open doors is thrown away. A calendar that
 * has not started or is finished loses nothing, so nobody is asked.
 */
export async function confirmNewCalendar(game: GameState | null): Promise<boolean> {
  if (!game || !hasStarted(game) || isFinished(game)) return true;
  return confirmDialog({
    title: t().game.newGameTitle,
    message: t().game.newGameText,
    confirm: t().common.newCalendar,
  });
}

/** Shows any content in a modal with a close button. Returns a function that closes it. */
export function openSheet(title: string, content: HTMLElement): () => void {
  const close = h('button', { class: 'button', type: 'button' }, t().common.close);
  const dialog = h(
    'dialog',
    { class: 'dialog dialog--sheet' },
    h('h2', { class: 'dialog__title' }, title),
    content,
    h('div', { class: 'dialog__actions' }, close),
  );
  close.addEventListener('click', () => dialog.close());
  showModal(dialog);
  return () => dialog.close();
}

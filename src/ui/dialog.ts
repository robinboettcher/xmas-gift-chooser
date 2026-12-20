/** A small modal question. Used sparingly: only for actions that lose something. */
import { h } from './dom';
import { t } from './i18n';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirm: string;
  cancel?: string;
  /** marks the confirming button as destructive */
  danger?: boolean;
}

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    const cancel = h(
      'button',
      { class: 'button', type: 'button' },
      options.cancel ?? t().common.cancel,
    );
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
    dialog.addEventListener('close', () => {
      dialog.remove();
      resolve(result);
    });
    // a click on the dimmed background cancels
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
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
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  document.body.append(dialog);
  dialog.showModal();
  return () => dialog.close();
}

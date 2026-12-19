/**
 * The setup: people, number of gifts, photos. The same view on the TV page
 * and on the remote. Everything is a draft in the browser until it is saved.
 */
import { ApiError, putConfig, resetEverything, uploadPhoto } from '../../net/api';
import { LIMITS, type Config, type ConfigInput } from '../../shared/schema';
import { avatar } from '../avatar';
import { confirmDialog } from '../dialog';
import { clear, h, replace } from '../dom';
import { icon } from '../icons';
import { photoHint, summaryText } from '../text';
import { squarePhoto } from './image';

type DraftPhoto = { kind: 'stored'; file: string } | { kind: 'pending'; blob: Blob; url: string };

interface DraftPlayer {
  /** local key, only for this view */
  key: number;
  /** id on the server, missing for people that were not saved yet */
  id?: string;
  name: string;
  gifts: number;
  photos: DraftPhoto[];
}

export interface SetupOptions {
  variant: 'display' | 'remote';
  config: Config | null;
  /** a calendar is in progress on the TV */
  gameRunning: boolean;
  /** shown above the list, e.g. the QR code on the TV */
  intro?: HTMLElement | undefined;
  /** the configuration was saved */
  onSaved(config: Config): void;
  /** leave without saving */
  onBack(): void;
  /** configuration and photos were deleted */
  onReset(): void;
  /** the server asks for the PIN */
  onPinRequired(): void;
}

export interface SetupView {
  el: HTMLElement;
  /** true while unsaved changes exist */
  isDirty(): boolean;
  /** true while saving or uploading */
  isBusy(): boolean;
  /** replaces the draft, e.g. after another device saved */
  load(config: Config | null): void;
  setGameRunning(running: boolean): void;
  destroy(): void;
}

const DEFAULT_GIFTS = 3;
const SAMPLE_PEOPLE = 6;
const SAMPLE_GIFTS = 4;

let nextKey = 1;

function photoSource(photo: DraftPhoto): string {
  return photo.kind === 'stored' ? photo.file : photo.url;
}

export function createSetup(options: SetupOptions): SetupView {
  let config = options.config;
  let gameRunning = options.gameRunning;
  let players: DraftPlayer[] = [];
  let dirty = false;
  let busy = false;
  let showErrors = false;

  /* ---------- draft ---------- */

  function fromConfig(source: Config | null): DraftPlayer[] {
    if (!source) return [emptyPlayer(), emptyPlayer()];
    return source.players.map((p) => ({
      key: nextKey++,
      id: p.id,
      name: p.name,
      gifts: p.gifts,
      photos: p.photos.map((file) => ({ kind: 'stored', file })),
    }));
  }

  function emptyPlayer(): DraftPlayer {
    return { key: nextKey++, name: '', gifts: DEFAULT_GIFTS, photos: [] };
  }

  function releasePhotos(list: readonly DraftPlayer[]): void {
    for (const player of list) {
      for (const photo of player.photos) {
        if (photo.kind === 'pending') URL.revokeObjectURL(photo.url);
      }
    }
  }

  /** People were added or removed, or a number of gifts changed. */
  function isStructural(): boolean {
    if (!config) return true;
    if (players.length !== config.players.length) return true;
    return players.some((draft) => {
      const saved = config?.players.find((p) => p.id === draft.id);
      return !saved || saved.gifts !== draft.gifts;
    });
  }

  function nameError(player: DraftPlayer): string {
    if (player.name.trim() === '') return 'Bitte einen Namen eintragen';
    return '';
  }

  function listError(): string {
    if (players.length < LIMITS.minPlayers) return 'Bitte mindestens zwei Personen eintragen';
    return '';
  }

  function totalDoors(): number {
    return players.reduce((sum, p) => sum + p.gifts, 0);
  }

  /* ---------- elements ---------- */

  const list = h('ul', { class: 'setup__people' });
  const listMessage = h('p', { class: 'field-error', role: 'alert' });
  const summary = h('p', { class: 'setup__summary', 'aria-live': 'polite' });
  const message = h('p', { class: 'setup__message', role: 'status' });

  const addButton = h(
    'button',
    { class: 'button button--add', type: 'button', onclick: addPerson },
    icon('plus'),
    'Person hinzufügen',
  );
  const sampleButton = h(
    'button',
    { class: 'button button--quiet', type: 'button', onclick: loadSamples },
    'Beispieldaten laden',
  );
  const resetButton = h(
    'button',
    { class: 'button button--quiet button--danger-text', type: 'button', onclick: resetAll },
    'Alles zurücksetzen',
  );
  const backButton = h(
    'button',
    { class: 'button button--large', type: 'button', onclick: () => options.onBack() },
    'Zurück zum Spiel',
  );
  const saveButton = h('button', {
    class: 'button button--primary button--large',
    type: 'button',
    onclick: () => void save(),
  });

  const el = h(
    'section',
    { class: `setup setup--${options.variant}`, 'aria-labelledby': 'setup-title' },
    h(
      'div',
      { class: 'setup__scroll' },
      h(
        'header',
        { class: 'setup__header' },
        h('h1', { class: 'setup__title', id: 'setup-title' }, 'Wer feiert mit?'),
        h(
          'p',
          { class: 'setup__lead' },
          'Trage alle ein, die Geschenke auspacken, und wie viele Geschenke jede Person bekommt. Fotos sind freiwillig.',
        ),
      ),
      options.intro ?? null,
      list,
      listMessage,
      h('div', { class: 'setup__below' }, addButton, sampleButton, resetButton),
    ),
    h(
      'footer',
      { class: 'setup__footer' },
      h('div', { class: 'setup__status' }, summary, message),
      h('div', { class: 'setup__actions' }, backButton, saveButton),
    ),
  );

  /* ---------- rendering ---------- */

  function renderList(focusKey?: number): void {
    clear(list);
    players.forEach((player, index) => list.append(personCard(player, index)));
    if (focusKey !== undefined) {
      list.querySelector<HTMLInputElement>(`[data-key="${focusKey}"] .person__name`)?.focus();
    }
    refresh();
  }

  /** Updates everything that depends on the draft but does not rebuild inputs. */
  function refresh(): void {
    summary.textContent = summaryText(players.length, totalDoors());
    listMessage.textContent = showErrors ? listError() : '';
    addButton.disabled = busy || players.length >= LIMITS.maxPlayers;
    sampleButton.hidden = config !== null;
    resetButton.hidden = config === null;
    backButton.hidden = !gameRunning || config === null;
    sampleButton.disabled = resetButton.disabled = backButton.disabled = busy;
    saveButton.disabled = busy;
    if (!busy) {
      saveButton.textContent = !gameRunning
        ? 'Kalender starten'
        : isStructural()
          ? 'Neuen Kalender starten'
          : 'Speichern';
    }
    el.classList.toggle('is-busy', busy);
  }

  function touch(): void {
    dirty = true;
    message.textContent = '';
    refresh();
  }

  function personCard(player: DraftPlayer, index: number): HTMLElement {
    const error = h('p', { class: 'field-error', role: 'alert' });
    const portrait = h('div', { class: 'person__portrait' });
    const strip = h('div', { class: 'person__photos' });
    const hint = h('p', { class: 'person__hint' });
    const count = h('output', { class: 'stepper__value', 'aria-live': 'polite' });
    const fewer = h(
      'button',
      { class: 'stepper__button', type: 'button', 'aria-label': 'Ein Geschenk weniger' },
      icon('minus'),
    );
    const more = h(
      'button',
      { class: 'stepper__button', type: 'button', 'aria-label': 'Ein Geschenk mehr' },
      icon('plus'),
    );

    const name = h('input', {
      class: 'field person__name',
      type: 'text',
      value: player.name,
      maxlength: String(LIMITS.maxNameLength),
      placeholder: 'Name',
      'aria-label': `Name von Person ${index + 1}`,
      autocomplete: 'off',
      autocapitalize: 'words',
      spellcheck: 'false',
      enterkeyhint: 'done',
    });
    name.addEventListener('input', () => {
      player.name = name.value;
      updatePortrait();
      if (showErrors) showNameError();
      touch();
    });
    name.addEventListener('blur', () => {
      if (dirty && player.name.trim() === '') showNameError();
    });
    name.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') name.blur();
    });

    function showNameError(): void {
      const text = nameError(player);
      error.textContent = text;
      name.classList.toggle('field--invalid', text !== '');
      name.setAttribute('aria-invalid', String(text !== ''));
    }

    function updatePortrait(): void {
      const main = player.photos[0];
      replace(
        portrait,
        avatar(player.name || '?', index, main ? photoSource(main) : undefined, 'avatar--portrait'),
      );
    }

    function updateGifts(): void {
      count.textContent = String(player.gifts);
      fewer.disabled = player.gifts <= LIMITS.minGifts;
      more.disabled = player.gifts >= LIMITS.maxGifts;
      hint.textContent = photoHint(player.photos.length, player.gifts);
    }

    function step(delta: number): void {
      player.gifts = Math.max(LIMITS.minGifts, Math.min(LIMITS.maxGifts, player.gifts + delta));
      updateGifts();
      touch();
    }
    fewer.addEventListener('click', () => step(-1));
    more.addEventListener('click', () => step(1));

    function updatePhotos(): void {
      clear(strip);
      player.photos.forEach((photo, position) => {
        const isMain = position === 0;
        const choose = h(
          'button',
          {
            class: `thumb ${isMain ? 'thumb--main' : ''}`,
            type: 'button',
            'aria-pressed': String(isMain),
            'aria-label': isMain ? 'Hauptfoto' : 'Als Hauptfoto verwenden',
            title: isMain ? 'Hauptfoto' : 'Als Hauptfoto verwenden',
          },
          h('img', { src: photoSourceUrl(photo), alt: '', draggable: 'false' }),
        );
        choose.addEventListener('click', () => {
          if (isMain) return;
          player.photos.splice(position, 1);
          player.photos.unshift(photo);
          updatePhotos();
          touch();
        });
        const remove = h(
          'button',
          { class: 'thumb__remove', type: 'button', 'aria-label': 'Foto entfernen' },
          icon('close'),
        );
        remove.addEventListener('click', () => {
          player.photos.splice(position, 1);
          if (photo.kind === 'pending') URL.revokeObjectURL(photo.url);
          updatePhotos();
          touch();
        });
        strip.append(h('div', { class: 'thumb-wrap' }, choose, remove));
      });
      const full = player.photos.length >= LIMITS.maxPhotosPerPlayer;
      strip.append(photoPicker('Fotos wählen', 'image', false, full));
      if (options.variant === 'remote' || window.matchMedia('(pointer: coarse)').matches) {
        strip.append(photoPicker('Foto aufnehmen', 'camera', true, full));
      }
      updatePortrait();
      updateGifts();
    }

    function photoPicker(
      label: string,
      symbol: 'image' | 'camera',
      capture: boolean,
      disabled: boolean,
    ): HTMLElement {
      const input = h('input', {
        class: 'visually-hidden',
        type: 'file',
        accept: 'image/*',
        multiple: !capture,
        capture: capture ? 'user' : undefined,
        disabled,
        tabindex: '-1',
      });
      input.addEventListener('change', () => {
        const files = [...(input.files ?? [])];
        input.value = '';
        void addPhotos(files);
      });
      const button = h(
        'button',
        { class: 'thumb thumb--add', type: 'button', disabled, 'aria-label': label, title: label },
        icon(symbol),
        h('span', { class: 'thumb__label' }, capture ? 'Kamera' : 'Fotos'),
      );
      button.addEventListener('click', () => input.click());
      return h('div', { class: 'thumb-wrap' }, button, input);
    }

    async function addPhotos(files: File[]): Promise<void> {
      let failed = 0;
      for (const file of files) {
        if (player.photos.length >= LIMITS.maxPhotosPerPlayer) {
          message.textContent = `Höchstens ${LIMITS.maxPhotosPerPlayer} Fotos pro Person.`;
          break;
        }
        try {
          const blob = await squarePhoto(file);
          player.photos.push({ kind: 'pending', blob, url: URL.createObjectURL(blob) });
        } catch {
          failed++;
        }
      }
      updatePhotos();
      touch();
      if (failed > 0) {
        message.textContent =
          failed === 1
            ? 'Ein Bild konnte nicht gelesen werden.'
            : `${failed} Bilder konnten nicht gelesen werden.`;
      }
    }

    const remove = h(
      'button',
      {
        class: 'person__remove',
        type: 'button',
        'aria-label': 'Person entfernen',
        title: 'Entfernen',
      },
      icon('trash'),
    );
    remove.addEventListener('click', () => {
      players = players.filter((p) => p !== player);
      releasePhotos([player]);
      renderList();
      touch();
    });

    updatePhotos();
    if (showErrors) showNameError();

    return h(
      'li',
      { class: 'person', dataset: { key: player.key } },
      h(
        'div',
        { class: 'person__main' },
        portrait,
        h('div', { class: 'person__fields' }, name, error),
        remove,
      ),
      h(
        'div',
        { class: 'person__gifts' },
        h('span', { class: 'person__label' }, 'Geschenke'),
        h(
          'div',
          { class: 'stepper', role: 'group', 'aria-label': 'Anzahl der Geschenke' },
          fewer,
          count,
          more,
        ),
      ),
      h('div', { class: 'person__gallery' }, strip, hint),
    );
  }

  function photoSourceUrl(photo: DraftPhoto): string {
    return photo.kind === 'stored' ? `/photos/${photo.file}` : photo.url;
  }

  /* ---------- actions ---------- */

  function addPerson(): void {
    if (players.length >= LIMITS.maxPlayers) return;
    const player = emptyPlayer();
    players.push(player);
    renderList(player.key);
    touch();
  }

  async function loadSamples(): Promise<void> {
    const hasInput = players.some((p) => p.name.trim() !== '' || p.photos.length > 0);
    if (hasInput) {
      const ok = await confirmDialog({
        title: 'Beispieldaten laden?',
        message: 'Die bisherigen Einträge werden ersetzt.',
        confirm: 'Ersetzen',
      });
      if (!ok) return;
    }
    releasePhotos(players);
    players = Array.from({ length: SAMPLE_PEOPLE }, (_, i) => ({
      key: nextKey++,
      name: `Person ${i + 1}`,
      gifts: SAMPLE_GIFTS,
      photos: [],
    }));
    showErrors = false;
    renderList();
    touch();
  }

  async function resetAll(): Promise<void> {
    const ok = await confirmDialog({
      title: 'Alles zurücksetzen?',
      message: 'Alle Personen, alle Fotos und der laufende Kalender werden gelöscht.',
      confirm: 'Alles löschen',
      danger: true,
    });
    if (!ok) return;
    setBusy(true, 'Lösche …');
    try {
      await resetEverything();
      dirty = false;
      options.onReset();
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }

  function setBusy(value: boolean, label?: string): void {
    busy = value;
    if (label !== undefined) saveButton.textContent = label;
    refresh();
  }

  function report(error: unknown): void {
    if (error instanceof ApiError && error.pinRequired) {
      options.onPinRequired();
      return;
    }
    const status = error instanceof ApiError ? error.status : -1;
    message.textContent =
      status === 0
        ? 'Der Laptop ist gerade nicht erreichbar. Bitte noch einmal versuchen.'
        : status === 429
          ? 'Das ging zu schnell. Bitte kurz warten und noch einmal versuchen.'
          : status === 413
            ? 'Ein Foto ist zu groß.'
            : status === 415 || status === 409
              ? 'Ein Foto konnte nicht gespeichert werden.'
              : 'Das Speichern hat nicht geklappt. Bitte noch einmal versuchen.';
  }

  function toInput(source: readonly DraftPlayer[]): ConfigInput {
    return {
      version: 1,
      players: source.map((p) => ({
        ...(p.id === undefined ? {} : { id: p.id }),
        name: p.name.trim(),
        gifts: p.gifts,
        photos: p.photos.flatMap((photo) => (photo.kind === 'stored' ? [photo.file] : [])),
      })),
    };
  }

  async function save(): Promise<void> {
    if (busy) return;
    showErrors = true;
    const invalid = players.find((p) => nameError(p) !== '');
    if (invalid || listError() !== '') {
      renderList(invalid?.key);
      message.textContent = '';
      return;
    }
    if (gameRunning && isStructural()) {
      const ok = await confirmDialog({
        title: 'Neuen Kalender starten?',
        message:
          'Du hast Personen oder Geschenke geändert. Dafür beginnt ein neuer Kalender, alle geöffneten Türchen werden wieder geschlossen.',
        confirm: 'Neuen Kalender starten',
      });
      if (!ok) return;
    }

    setBusy(true, 'Speichere …');
    try {
      // 1. people and the photos that already exist
      let saved = await putConfig(toInput(players));
      players.forEach((draft, i) => (draft.id = saved.players[i]?.id));

      // 2. new photos, one after the other
      const pending = players.flatMap((draft) =>
        draft.photos.flatMap((photo) => (photo.kind === 'pending' ? [{ draft, photo }] : [])),
      );
      let done = 0;
      for (const { draft, photo } of pending) {
        saveButton.textContent = `Lade Fotos hoch (${++done} von ${pending.length}) …`;
        if (draft.id === undefined) continue;
        const file = await uploadPhoto(draft.id, photo.blob);
        URL.revokeObjectURL(photo.url);
        draft.photos[draft.photos.indexOf(photo)] = { kind: 'stored', file };
      }

      // 3. the order chosen here (main photo first), if uploads changed it
      if (pending.length > 0) saved = await putConfig(toInput(players));

      config = saved;
      dirty = false;
      showErrors = false;
      options.onSaved(saved);
    } catch (error) {
      renderList();
      report(error);
    } finally {
      setBusy(false);
    }
  }

  function load(next: Config | null): void {
    releasePhotos(players);
    config = next;
    players = fromConfig(next);
    dirty = false;
    showErrors = false;
    message.textContent = '';
    renderList();
  }

  load(config);

  return {
    el,
    isDirty: () => dirty,
    isBusy: () => busy,
    load,
    setGameRunning(running) {
      gameRunning = running;
      refresh();
    },
    destroy() {
      releasePhotos(players);
      el.remove();
    },
  };
}

/**
 * The setup: people, number of gifts, photos, and how the evening is played.
 * The same view on the TV page and on the remote. Everything is a draft in
 * the browser until it is saved.
 */
import { ApiError, photoUrl, putConfig, resetEverything, uploadPhoto } from '../../net/api';
import { LIMITS, type Config, type ConfigInput, type Mode } from '../../shared/schema';
import { avatar } from '../avatar';
import { confirmDialog } from '../dialog';
import { clear, h, replace } from '../dom';
import { onLanguage, t, tx } from '../i18n';
import { icon } from '../icons';
import { languageSwitch } from '../language-switch';
import { modeChoice } from '../mode-choice';
import { setOwnQuestions } from '../quiz/catalogue';
import { squarePhoto } from './image';
import { questionsSection } from './questions';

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

/** How the evening is played: the look of the draw, its order and the task that comes with it. */
export interface GameChoice {
  mode: Mode;
  rounds: boolean;
  quiz: boolean;
  /** only a right answer unwraps the gift */
  strict: boolean;
}

export interface SetupOptions {
  variant: 'display' | 'remote';
  config: Config | null;
  /** what the running game plays, or what a first game starts with */
  choice: GameChoice;
  /** a calendar is in progress on the TV */
  gameRunning: boolean;
  /** gifts a person has already unwrapped in that calendar */
  unwrapped(playerId: string): number;
  /** shown above the list, e.g. the QR code on the TV */
  intro?: HTMLElement | undefined;
  /**
   * The configuration was saved. The game mode is not part of it: the game
   * lives on the TV page, which is told about the choice.
   */
  onSaved(config: Config, choice: GameChoice): void;
  /** leave without saving */
  onBack(): void;
  /** configuration and photos were deleted */
  onReset(): void;
  /** the server asks for the PIN */
  onPinRequired(): void;
  /** the party's own quiz questions were uploaded or removed here */
  onQuestionsChanged(): void;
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
  /** the quiz questions of the party changed on another device */
  questionsChanged(): void;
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
  let choice: GameChoice = { ...options.choice };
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

  /**
   * A running calendar keeps its open doors when people or gifts change, as
   * long as everybody who already unwrapped something stays and keeps at
   * least that many gifts. Otherwise saving starts a new calendar.
   * The same rule as canAdjust() in core/game.ts, which decides on the TV page.
   */
  function needsNewCalendar(): boolean {
    if (!config) return true;
    return config.players.some((saved) => {
      const unwrapped = options.unwrapped(saved.id);
      if (unwrapped === 0) return false;
      const draft = players.find((p) => p.id === saved.id);
      return !draft || draft.gifts < unwrapped;
    });
  }

  function nameError(player: DraftPlayer): string {
    if (player.name.trim() === '') return t().setup.nameMissing;
    return '';
  }

  function listError(): string {
    if (players.length < LIMITS.minPlayers) return t().setup.tooFewPeople;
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
    tx((m) => m.setup.addPerson),
  );
  const sampleButton = h(
    'button',
    { class: 'button button--quiet', type: 'button', onclick: loadSamples },
    tx((m) => m.setup.loadSamples),
  );
  const resetButton = h(
    'button',
    { class: 'button button--quiet button--danger-text', type: 'button', onclick: resetAll },
    tx((m) => m.setup.resetAll),
  );
  // the same two switches as during the game, where both can still change
  const chooser = modeChoice({
    onMode: (mode) => choose({ ...choice, mode }),
    onRounds: (rounds) => choose({ ...choice, rounds }),
    onQuiz: (quiz) => choose({ ...choice, quiz }),
    onStrict: (strict) => choose({ ...choice, strict }),
  });
  chooser.render({ ...choice, canSwitchMode: true });
  const modeSection = h(
    'section',
    { class: 'setup__mode', 'aria-labelledby': 'setup-mode' },
    h(
      'h2',
      { class: 'setup__subtitle', id: 'setup-mode' },
      tx((m) => m.setup.modeTitle),
    ),
    chooser.el,
  );
  const questions = questionsSection({
    onPinRequired: () => options.onPinRequired(),
    onChanged: () => {
      // the switch above says which questions are asked
      chooser.render({ ...choice, canSwitchMode: true });
      options.onQuestionsChanged();
    },
  });
  const backButton = h(
    'button',
    { class: 'button button--large', type: 'button', onclick: () => options.onBack() },
    tx((m) => m.setup.back),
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
        h(
          'div',
          { class: 'setup__heading' },
          h(
            'h1',
            { class: 'setup__title', id: 'setup-title' },
            tx((m) => m.setup.title),
          ),
          languageSwitch(() => options.onPinRequired()),
        ),
        h(
          'p',
          { class: 'setup__lead' },
          tx((m) => m.setup.lead),
        ),
      ),
      options.intro ?? null,
      list,
      listMessage,
      h('div', { class: 'setup__below' }, addButton, sampleButton, resetButton),
      modeSection,
      questions.el,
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
    summary.textContent = t().setup.summary(players.length, totalDoors(), choice.mode);
    listMessage.textContent = showErrors ? listError() : '';
    addButton.disabled = busy || players.length >= LIMITS.maxPlayers;
    sampleButton.hidden = config !== null;
    resetButton.hidden = config === null;
    backButton.hidden = !gameRunning || config === null;
    sampleButton.disabled = resetButton.disabled = backButton.disabled = busy;
    saveButton.disabled = busy;
    if (!busy) {
      saveButton.textContent = !gameRunning
        ? t().setup.start
        : needsNewCalendar()
          ? t().setup.startNew
          : t().setup.save;
    }
    el.classList.toggle('is-busy', busy);
  }

  function touch(): void {
    dirty = true;
    message.textContent = '';
    refresh();
  }

  function choose(next: GameChoice): void {
    if (busy) return;
    choice = next;
    chooser.render({ ...choice, canSwitchMode: true });
    touch();
  }

  function personCard(player: DraftPlayer, index: number): HTMLElement {
    const words = t().setup;
    const error = h('p', { class: 'field-error', role: 'alert' });
    const portrait = h('div', { class: 'person__portrait' });
    const strip = h('div', { class: 'person__photos' });
    const hint = h('p', { class: 'person__hint' });
    const count = h('output', { class: 'stepper__value', 'aria-live': 'polite' });
    const fewer = h(
      'button',
      { class: 'stepper__button', type: 'button', 'aria-label': words.fewerGifts },
      icon('minus'),
    );
    const more = h(
      'button',
      { class: 'stepper__button', type: 'button', 'aria-label': words.moreGifts },
      icon('plus'),
    );

    const name = h('input', {
      class: 'field person__name',
      type: 'text',
      value: player.name,
      maxlength: String(LIMITS.maxNameLength),
      placeholder: words.name,
      'aria-label': words.nameOfPerson(index + 1),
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
      hint.textContent = words.photoHint(player.photos.length, player.gifts);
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
            'aria-label': isMain ? words.mainPhoto : words.useAsMainPhoto,
            title: isMain ? words.mainPhoto : words.useAsMainPhoto,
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
          { class: 'thumb__remove', type: 'button', 'aria-label': words.removePhoto },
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
      strip.append(photoPicker(words.choosePhotos, 'image', false, full));
      if (options.variant === 'remote' || window.matchMedia('(pointer: coarse)').matches) {
        strip.append(photoPicker(words.takePhoto, 'camera', true, full));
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
        h('span', { class: 'thumb__label' }, capture ? words.camera : words.photos),
      );
      button.addEventListener('click', () => input.click());
      return h('div', { class: 'thumb-wrap' }, button, input);
    }

    async function addPhotos(files: File[]): Promise<void> {
      let failed = 0;
      let full = false;
      for (const file of files) {
        if (player.photos.length >= LIMITS.maxPhotosPerPlayer) {
          full = true;
          break;
        }
        try {
          const blob = await squarePhoto(file);
          // removed or replaced by a fresh list while the photo was prepared
          if (!players.includes(player)) return;
          player.photos.push({ kind: 'pending', blob, url: URL.createObjectURL(blob) });
        } catch {
          failed++;
        }
      }
      updatePhotos();
      touch();
      // after touch(), which clears the line for messages
      if (failed > 0) message.textContent = t().setup.unreadable(failed);
      else if (full) message.textContent = t().setup.tooManyPhotos(LIMITS.maxPhotosPerPlayer);
    }

    const remove = h(
      'button',
      {
        class: 'person__remove',
        type: 'button',
        'aria-label': words.removePerson,
        title: words.remove,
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
        h('span', { class: 'person__label' }, words.gifts),
        h(
          'div',
          { class: 'stepper', role: 'group', 'aria-label': words.giftCount },
          fewer,
          count,
          more,
        ),
      ),
      h('div', { class: 'person__gallery' }, strip, hint),
    );
  }

  function photoSourceUrl(photo: DraftPhoto): string {
    return photo.kind === 'stored' ? photoUrl(photo.file) : photo.url;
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
        title: t().setup.samplesTitle,
        message: t().setup.samplesText,
        confirm: t().setup.replace,
      });
      if (!ok) return;
    }
    releasePhotos(players);
    players = Array.from({ length: SAMPLE_PEOPLE }, (_, i) => ({
      ...emptyPlayer(),
      name: t().setup.samplePerson(i + 1),
      gifts: SAMPLE_GIFTS,
    }));
    showErrors = false;
    renderList();
    touch();
  }

  async function resetAll(): Promise<void> {
    const ok = await confirmDialog({
      title: t().setup.resetTitle,
      message: t().setup.resetText,
      confirm: t().setup.deleteAll,
      danger: true,
    });
    if (!ok) return;
    setBusy(true, t().setup.deleting);
    try {
      await resetEverything();
      setOwnQuestions([]);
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
        ? t().setup.offline
        : status === 429
          ? t().setup.tooFast
          : status === 413
            ? t().setup.photoTooLarge
            : status === 415 || status === 409
              ? t().setup.photoNotSaved
              : t().setup.saveFailed;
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
    if (gameRunning && needsNewCalendar()) {
      const ok = await confirmDialog({
        title: t().game.newGameTitle,
        message: t().setup.structuralText,
        confirm: t().setup.startNew,
      });
      if (!ok) return;
    }

    setBusy(true, t().setup.saving);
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
        saveButton.textContent = t().setup.uploading(++done, pending.length);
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
      options.onSaved(saved, choice);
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

  // the cards are rebuilt in the new language, the draft stays as it is
  onLanguage(el, () => {
    message.textContent = '';
    renderList();
  });

  return {
    el,
    isDirty: () => dirty,
    isBusy: () => busy,
    load,
    setGameRunning(running) {
      gameRunning = running;
      refresh();
    },
    questionsChanged() {
      chooser.render({ ...choice, canSwitchMode: true });
      questions.render();
    },
    destroy() {
      releasePhotos(players);
      el.remove();
    },
  };
}

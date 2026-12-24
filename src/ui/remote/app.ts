/**
 * The remote page for phones and tablets. It shows the state the TV page
 * sends and turns taps into commands. It stores nothing and decides nothing:
 * the TV page checks every command itself.
 */
import {
  askedFor,
  asksQuestions,
  canPass,
  findDoor,
  hasStarted,
  isFinished,
  isPaused,
  isStrict,
  modeOf,
  playsRounds,
  showsCounts,
  unwrappedBy,
} from '../../core/game';
import type { Config, Door, GameState, Player } from '../../core/types';
import { ApiError, getConfig } from '../../net/api';
import { createLink, type Link, type LinkStatus } from '../../net/link';
import { DEFAULT_MODE } from '../../shared/schema';
import type { Command, DisplayMessage, ServerMessage, Snapshot } from '../../shared/schema';
import { avatar, colorIndexOf, photoOf } from '../avatar';
import { confirmNewCalendar, openSheet } from '../dialog';
import { reindeer } from '../display/modes/race/reindeer';
import { h, replace } from '../dom';
import { attrs, language, onLanguage, otherLanguage, setLanguage, t, tx } from '../i18n';
import { icon } from '../icons';
import { chooseLanguage } from '../language-switch';
import { doorTone, remoteGrid } from '../layout';
import { modeChoice } from '../mode-choice';
import { quizCard } from '../quiz/card';
import { setOwnQuestions } from '../quiz/catalogue';
import { crownText, giftInDoubt, quizView, unwrapLine } from '../quiz/view';
import { pinScreen } from '../pin';
import { createSetup, type SetupView } from '../setup/setup';
import {
  afterwardsText,
  giftTitle,
  nameOf,
  pickWords,
  progressText,
  statusLine,
  writeStatus,
} from '../text';
import { keepAwake } from '../wake-lock';

type Panel =
  'offline' | 'tv-setup' | 'calendar' | 'race' | 'paused' | 'opening' | 'reveal' | 'finale';

/** How long to wait before asking the laptop again when it did not answer. */
const RETRY_MS = 1500;

/** A panel that only says something: a headline, a sentence and maybe a note below. */
function messagePanel(
  title: string,
  text: string,
  options: { big?: boolean; note?: string | null; pulse?: number } = {},
): HTMLElement {
  return h(
    'section',
    { class: 'r-panel' },
    options.pulse === undefined
      ? null
      : h('div', { class: 'r-pulse', 'aria-hidden': 'true' }, String(options.pulse)),
    h('h1', { class: `r-panel__title ${options.big ? 'r-panel__title--big' : ''}`.trim() }, title),
    h('p', { class: 'r-panel__text' }, text),
    options.note ? h('p', { class: 'r-panel__note' }, options.note) : null,
  );
}

export class RemoteApp {
  private config: Config | null = null;
  private snapshot: Snapshot | null = null;
  private displays = 0;
  private linkStatus: LinkStatus = 'connecting';
  private view: 'loading' | 'pin' | 'setup' | 'main' = 'loading';
  private setup: SetupView | null = null;
  private firstRun = false;
  /** door tapped here, shown at once without waiting for the TV */
  private selected: number | null = null;
  private panel: Panel | null = null;
  /** what the panel below the bar was built from, so it is only built again when that changes */
  private panelKey = '';
  private configTimer = 0;
  /** the connection has been open before: the next time it opens, it is a return */
  private wasConnected = false;
  private readonly link: Link<'remote'>;

  private readonly connection = h('p', { class: 'r-connection', role: 'status' });
  private readonly menuButton: HTMLButtonElement;
  private readonly menu = h('div', { class: 'r-menu', hidden: true, role: 'menu' });
  private readonly countsLabel = document.createTextNode('');
  private readonly pauseLabel = document.createTextNode('');
  /** opens a door or parcel at random; a race starts with the large button instead */
  private randomItem: HTMLButtonElement | null = null;
  private readonly randomLabel = document.createTextNode('');
  /** the switches of the game mode, shown in a sheet */
  private readonly choice = modeChoice({
    onMode: (mode) => this.send({ type: 'mode', mode }),
    onRounds: (on) => this.send({ type: 'rounds', on }),
    onQuiz: (on) => this.send({ type: 'quiz', on }),
    onStrict: (on) => this.send({ type: 'strict', on }),
  });
  private readonly status = h('h1', { class: 'r-status', 'aria-live': 'polite' });
  private readonly body = h('main', { class: 'r-body' });
  private readonly grid = attrs(h('div', { class: 'r-calendar', role: 'group' }), {
    'aria-label': (m) => m.common.calendar,
  });
  private readonly actionButton = h('button', {
    class: 'button button--primary button--action',
    type: 'button',
  });
  private readonly action = h('footer', { class: 'r-action' }, this.actionButton);
  private readonly main: HTMLElement;
  private readonly doors = new Map<number, HTMLButtonElement>();
  private doorOrder = '';
  private actionCommand: (() => void) | null = null;

  constructor(private readonly root: HTMLElement) {
    this.menuButton = attrs(
      h(
        'button',
        {
          class: 'r-menu-button',
          type: 'button',
          'aria-haspopup': 'menu',
          'aria-expanded': 'false',
        },
        icon('more'),
      ),
      { 'aria-label': (m) => m.remote.menu },
    );
    this.menuButton.addEventListener('click', () => this.toggleMenu());
    this.main = h(
      'div',
      { class: 'remote' },
      h('header', { class: 'r-bar' }, this.connection, this.menuButton, this.menu),
      this.body,
      this.action,
    );
    this.buildMenu();

    this.actionButton.addEventListener('click', () => this.actionCommand?.());
    this.grid.addEventListener('click', (event) => {
      const door =
        event.target instanceof Element ? event.target.closest<HTMLButtonElement>('.rdoor') : null;
      if (door && !door.disabled) this.choose(Number(door.dataset.number));
    });

    // no context menu on long press, no text selection, see remote.css
    document.addEventListener('contextmenu', (event) => event.preventDefault());
    document.addEventListener('pointerdown', (event) => {
      const target = event.target instanceof Node ? event.target : null;
      const inside = this.menu.contains(target) || this.menuButton.contains(target);
      if (!this.menu.hidden && !inside) this.toggleMenu(false);
    });
    window.addEventListener('resize', () => this.layout());
    onLanguage(this, () => {
      // the panels are written from the state, so they are simply written again
      this.panel = null;
      this.panelKey = '';
      this.render();
    });
    keepAwake();

    this.link = createLink('remote', {
      onMessage: (message) => this.onMessage(message),
      onStatus: (status) => {
        this.linkStatus = status;
        if (status === 'open') {
          this.link.send({ type: 'hello' });
          // While the phone was away, people or the language may have changed,
          // and the message about it went past this phone.
          if (this.wasConnected) void this.loadConfig();
          this.wasConnected = true;
        } else {
          this.displays = 0;
        }
        this.render();
      },
    });
    // a phone that was locked asks for the current state when it wakes up
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.link.send({ type: 'hello' });
    });

    void this.loadConfig();
  }

  /* ---------- configuration ---------- */

  private async loadConfig(): Promise<void> {
    window.clearTimeout(this.configTimer);
    try {
      const { config, language: chosen, questions } = await getConfig();
      if (chosen !== null) setLanguage(chosen);
      if (setOwnQuestions(questions)) this.questionsChanged();
      this.applyConfig(config);
    } catch (error) {
      if (error instanceof ApiError && error.pinRequired) {
        this.showPin();
        return;
      }
      // one timer for all callers, so several failures do not multiply the requests
      window.clearTimeout(this.configTimer);
      this.configTimer = window.setTimeout(() => void this.loadConfig(), RETRY_MS);
    }
  }

  /** The party's own quiz questions changed: a question on screen is written again. */
  private questionsChanged(): void {
    this.setup?.questionsChanged();
    this.render();
  }

  private showPin(): void {
    this.view = 'pin';
    this.setup?.destroy();
    this.setup = null;
    replace(
      this.root,
      pinScreen(() => {
        this.link.retry();
        void this.loadConfig();
      }),
    );
  }

  private applyConfig(next: Config | null): void {
    this.config = next;
    if (next === null) {
      if (this.setup && !this.firstRun) this.closeSetup();
      if (!this.setup) this.openSetup(true);
      else if (!this.setup.isDirty()) this.setup.load(null);
      return;
    }
    // a setup that was only open because nothing was configured follows along
    if (this.setup && this.firstRun) this.closeSetup();
    if (this.setup) {
      if (!this.setup.isDirty()) this.setup.load(next);
      return;
    }
    this.showMain();
  }

  private get players(): readonly Player[] {
    return this.config?.players ?? [];
  }

  private get game(): GameState | null {
    return this.snapshot?.game ?? null;
  }

  private get gameRunning(): boolean {
    return this.game !== null && hasStarted(this.game);
  }

  private openSetup(firstRun: boolean): void {
    if (this.setup) return;
    this.firstRun = firstRun;
    this.view = 'setup';
    this.setup = createSetup({
      variant: 'remote',
      config: this.config,
      gameRunning: this.gameRunning,
      unwrapped: (id) => (this.game ? unwrappedBy(this.game, id) : 0),
      choice: {
        mode: this.game ? modeOf(this.game) : DEFAULT_MODE,
        rounds: this.game ? playsRounds(this.game) : false,
        quiz: this.game ? asksQuestions(this.game) : false,
        strict: this.game ? isStrict(this.game) : false,
      },
      onSaved: (config, choice) => {
        this.closeSetup();
        this.applyConfig(config);
        // The game lives on the TV page: it takes the choice for a first game
        // at once, and during a show it follows after the gift.
        this.send({ type: 'rounds', on: choice.rounds });
        this.send({ type: 'quiz', on: choice.quiz });
        this.send({ type: 'strict', on: choice.strict });
        this.send({ type: 'mode', mode: choice.mode });
      },
      onBack: () => {
        this.closeSetup();
        this.showMain();
      },
      onReset: () => {
        this.closeSetup();
        this.applyConfig(null);
      },
      onPinRequired: () => this.showPin(),
      onQuestionsChanged: () => this.questionsChanged(),
    });
    replace(this.root, this.setup.el);
  }

  private closeSetup(): void {
    this.setup?.destroy();
    this.setup = null;
    this.firstRun = false;
  }

  private showMain(): void {
    if (this.view !== 'main') {
      this.view = 'main';
      replace(this.root, this.main);
    }
    this.render();
  }

  /* ---------- messages ---------- */

  private onMessage(message: DisplayMessage | ServerMessage): void {
    if (message.type === 'state') {
      this.snapshot = message.snapshot;
      this.selected = message.snapshot.selected;
      this.setup?.setGameRunning(this.gameRunning);
      this.render();
    } else if (message.type === 'language') {
      setLanguage(message.language);
    } else if (message.type === 'presence') {
      const appeared = this.displays === 0 && message.displays > 0;
      this.displays = message.displays;
      if (message.displays === 0) this.snapshot = null;
      if (appeared) this.link.send({ type: 'hello' });
      this.render();
    } else if (message.type === 'configChanged') {
      // our own setup reports back itself when its upload is done
      if (!this.setup?.isBusy()) void this.loadConfig();
    }
  }

  private send(command: Command): void {
    this.link.send(command);
  }

  private choose(door: number): void {
    if (this.panel !== 'calendar') return;
    this.selected = door;
    this.send({ type: 'select', door });
    this.renderCalendar();
    this.renderAction();
  }

  /* ---------- menu ---------- */

  private buildMenu(): void {
    const item = (label: Text, action: () => void): HTMLButtonElement => {
      const button = h(
        'button',
        { class: 'r-menu__item', type: 'button', role: 'menuitem' },
        label,
      );
      button.addEventListener('click', () => {
        this.toggleMenu(false);
        action();
      });
      return button;
    };
    this.randomItem = item(this.randomLabel, () => this.send({ type: 'random' }));
    this.menu.append(
      this.randomItem,
      item(
        tx((m) => m.common.undo),
        () => this.send({ type: 'undo' }),
      ),
      // doors or reindeer race, a free draw or rounds
      item(
        tx((m) => m.common.gameMode),
        () => this.showModeSheet(),
      ),
      // dinner is ready: the TV shows a calm picture until the party continues
      item(this.pauseLabel, () =>
        this.send({ type: 'pause', on: !(this.game ? isPaused(this.game) : false) }),
      ),
      item(
        tx((m) => m.common.players),
        () => this.openSetup(false),
      ),
      item(
        tx((m) => m.common.newCalendar),
        () => void this.askNewGame(),
      ),
      // shows or hides on the TV how many gifts everybody has left
      item(this.countsLabel, () =>
        this.send({ type: 'counts', shown: !(this.game ? showsCounts(this.game) : false) }),
      ),
      // the other language, named in that language
      item(
        tx((m) => m.switchTo),
        () => chooseLanguage(otherLanguage(), () => this.showPin()),
      ),
    );
  }

  private toggleMenu(open = this.menu.hidden): void {
    // the entries name what a tap would do right now
    const shown = this.game ? showsCounts(this.game) : false;
    this.countsLabel.data = shown ? t().remote.hideGifts : t().remote.showGifts;
    const paused = this.game ? isPaused(this.game) : false;
    this.pauseLabel.data = paused ? t().common.resume : t().common.pause;
    this.randomLabel.data = pickWords(this.game).random;
    if (this.randomItem) this.randomItem.hidden = this.game ? modeOf(this.game) === 'race' : false;
    this.menu.hidden = !open;
    this.menuButton.setAttribute('aria-expanded', String(open));
  }

  private showModeSheet(): void {
    // a sheet that was just closed stays in the page for a moment longer
    if (this.choice.el.closest('dialog[open]')) return;
    this.renderChoice();
    openSheet(t().common.gameMode, this.choice.el);
  }

  /** The switches show what the TV plays; a tap only asks the TV to change it. */
  private renderChoice(): void {
    const game = this.game;
    this.choice.render({
      mode: game ? modeOf(game) : DEFAULT_MODE,
      rounds: game ? playsRounds(game) : false,
      quiz: game ? asksQuestions(game) : false,
      strict: game ? isStrict(game) : false,
      canSwitchMode: this.snapshot?.phase === 'idle' && game !== null && !isPaused(game),
    });
  }

  private async askNewGame(): Promise<void> {
    if (await confirmNewCalendar(this.game)) this.send({ type: 'newGame' });
  }

  /* ---------- rendering ---------- */

  private currentPanel(): Panel {
    const snapshot = this.snapshot;
    if (this.linkStatus !== 'open' || this.displays === 0 || !snapshot) return 'offline';
    if (snapshot.view === 'setup' || !snapshot.game) return 'tv-setup';
    if (snapshot.phase === 'opening' && snapshot.opening !== null) return 'opening';
    if (snapshot.phase === 'reveal' && snapshot.game.reveal !== undefined) return 'reveal';
    if (snapshot.phase === 'finale') return 'finale';
    if (snapshot.phase === 'idle' && isPaused(snapshot.game)) return 'paused';
    return modeOf(snapshot.game) === 'race' ? 'race' : 'calendar';
  }

  private render(): void {
    if (this.view !== 'main') return;
    this.renderConnection();
    this.renderChoice();
    const panel = this.currentPanel();
    const changed = panel !== this.panel;
    this.panel = panel;

    if (panel === 'calendar') {
      if (changed) replace(this.body, this.status, this.grid);
      this.panelKey = '';
      this.renderStatus();
      this.renderCalendar();
    } else {
      this.renderPanel(panel);
    }
    this.renderAction();
  }

  /**
   * Everything but the calendar is a panel built from a few values. It is
   * only built again when one of them changes: messages arrive often, and a
   * new button under a finger would swallow the tap.
   */
  private renderPanel(panel: Exclude<Panel, 'calendar'>): void {
    const game = this.game;
    const { remote, game: words, common } = t();
    let key: unknown[];
    let build: () => HTMLElement;
    if (panel === 'reveal' && game?.reveal !== undefined) {
      const reveal = this.revealModel(game, game.reveal);
      key = [reveal];
      build = () => this.revealPanel(reveal);
    } else if (panel === 'race' && game) {
      // no doors to choose from: the large button below starts the next race
      const line = statusLine(game, this.players, null);
      const note = showsCounts(game) ? progressText(game) : null;
      key = [line, note];
      build = () => {
        const title = h('h1', { class: 'r-panel__title' });
        writeStatus(title, line);
        return h(
          'section',
          { class: 'r-panel r-panel--race' },
          h('div', { class: 'r-deer' }, reindeer('', 0)),
          title,
          note === null ? null : h('p', { class: 'r-panel__note' }, note),
        );
      };
    } else if (panel === 'opening') {
      const door = this.snapshot?.opening ?? 0;
      const racing = game !== null && modeOf(game) === 'race';
      key = [door, racing];
      build = () =>
        racing
          ? messagePanel(t().race.running, remote.lookAtTv)
          : messagePanel(pickWords(game).opening(door), remote.lookAtTv, { pulse: door });
    } else if (panel === 'paused') {
      const note = game && showsCounts(game) ? progressText(game) : null;
      key = [note];
      build = () => messagePanel(common.pause, remote.pausedText, { big: true, note });
    } else if (panel === 'finale') {
      const crown = game ? crownText(game, this.players) : '';
      key = [crown];
      build = () =>
        messagePanel(words.merryChristmas, words.allUnwrappedSentence, {
          big: true,
          note: crown === '' ? null : crown,
        });
    } else if (panel === 'tv-setup') {
      key = [];
      build = () => messagePanel(remote.tvSetupTitle, remote.tvSetupText);
    } else {
      const connecting = this.linkStatus !== 'open';
      key = [connecting];
      build = () =>
        connecting
          ? messagePanel(remote.connectingTitle, remote.connectingText)
          : messagePanel(remote.noTvTitle, remote.noTvText);
    }
    const panelKey = JSON.stringify([language(), panel, ...key]);
    if (panelKey === this.panelKey) return;
    this.panelKey = panelKey;
    replace(this.body, build());
  }

  private renderConnection(): void {
    const state =
      this.linkStatus !== 'open' ? 'connecting' : this.displays === 0 ? 'no-tv' : 'connected';
    this.connection.dataset.state = state;
    this.connection.textContent =
      state === 'connected'
        ? t().remote.connected
        : state === 'no-tv'
          ? t().remote.noTv
          : t().remote.connecting;
  }

  private renderStatus(): void {
    const game = this.game;
    if (!game) return;
    writeStatus(this.status, statusLine(game, this.players, null));
  }

  private renderCalendar(): void {
    const game = this.game;
    if (!game) return;
    const order = game.doors.map((door) => door.number).join(',');
    if (order !== this.doorOrder) {
      // a new calendar: build the doors once, in the order of the TV
      this.doorOrder = order;
      this.doors.clear();
      const fragment = document.createDocumentFragment();
      for (const door of game.doors) {
        const el = h('button', {
          class: `rdoor rdoor--${doorTone(door.number)}`,
          type: 'button',
          dataset: { number: door.number },
        });
        this.doors.set(door.number, el);
        fragment.append(el);
      }
      this.grid.replaceChildren(fragment);
    }
    this.layout();
    // under the tree the same grid shows parcels: a ribbon and a round label
    const parcels = modeOf(game) === 'tree';
    this.grid.classList.toggle('r-calendar--parcels', parcels);
    this.grid.setAttribute('aria-label', pickWords(game).scene);
    const locked = this.snapshot?.phase !== 'idle';
    for (const door of game.doors) this.renderDoor(door, locked, parcels);
  }

  private renderDoor(door: Door, locked: boolean, parcel: boolean): void {
    const el = this.doors.get(door.number);
    if (!el) return;
    const words = pickWords(this.game);
    const open = door.openedBy !== undefined;
    const player = this.players.find((p) => p.id === door.openedBy);
    const photo = photoOf(door, player);
    // the language is part of it because of the label read out by screen readers
    const kind = parcel ? 'parcel' : 'door';
    const signature = open
      ? `${language()}:${kind}:open:${door.openedBy}:${photo ?? ''}:${player?.name ?? ''}`
      : `${language()}:${kind}:closed`;
    if (el.dataset.signature !== signature) {
      el.dataset.signature = signature;
      if (open) {
        const color = colorIndexOf(this.players, door.openedBy);
        replace(
          el,
          avatar(player?.name ?? '', color, photo, 'avatar--rdoor'),
          h('span', { class: 'rdoor__name' }, player?.name ?? ''),
        );
        el.setAttribute('aria-label', words.opened(door.number, player?.name ?? ''));
      } else {
        replace(el, h('span', { class: 'rdoor__number' }, String(door.number)));
        el.setAttribute('aria-label', words.label(door.number));
      }
      el.classList.toggle('is-open', open);
    }
    el.disabled = open || locked;
    const isSelected = !open && door.number === this.selected;
    el.classList.toggle('is-selected', isSelected);
    el.setAttribute('aria-pressed', String(isSelected));
  }

  /** What the panel of a reveal shows, as plain values. */
  private revealModel(game: GameState, number: number) {
    const door = findDoor(game, number);
    const player = this.players.find((p) => p.id === door?.openedBy);
    const quiz = quizView(game, number);
    return {
      title: giftTitle(game, number),
      name: player?.name ?? '',
      color: colorIndexOf(this.players, door?.openedBy),
      photo: photoOf(door, player),
      passed: (game.passed ?? []).map((id) => nameOf(this.players, id)),
      line: unwrapLine(quiz),
      // how many gifts are left stays a secret while the party hides it, and
      // nothing is counted down while it is open whether the gift is unwrapped
      afterwards:
        showsCounts(game) && !giftInDoubt(quiz) ? afterwardsText(game, this.players, number) : null,
      // whoever answered is in the room
      canPass: canPass(game) && (quiz === null || quiz.chosen === null),
      quiz,
    };
  }

  private revealPanel(reveal: ReturnType<RemoteApp['revealModel']>): HTMLElement {
    let pass: HTMLElement | null = null;
    if (reveal.canPass) {
      // the person is not in the room: somebody else is drawn for this door
      const button = h(
        'button',
        { class: 'button r-pass__button', type: 'button' },
        t().common.pass,
      );
      button.addEventListener('click', () => this.send({ type: 'pass' }));
      pass = h(
        'div',
        { class: 'r-pass' },
        button,
        h('p', { class: 'r-pass__hint' }, t().remote.passHint),
      );
    }
    return h(
      'section',
      { class: `r-panel r-panel--reveal ${reveal.quiz ? 'r-panel--quiz' : ''}`.trim() },
      h('p', { class: 'r-panel__eyebrow' }, reveal.title),
      reveal.passed.length > 0
        ? h('p', { class: 'r-panel__note' }, t().game.sitsOut(reveal.passed))
        : null,
      avatar(reveal.name, reveal.color, reveal.photo, 'avatar--remote-hero'),
      h('h1', { class: 'r-panel__name' }, reveal.name),
      h('p', { class: 'r-panel__text' }, reveal.line),
      reveal.afterwards === null ? null : h('p', { class: 'r-panel__note' }, reveal.afterwards),
      reveal.quiz
        ? quizCard(reveal.quiz, (option) =>
            this.send({ type: 'answer', option: option as 0 | 1 | 2 }),
          )
        : null,
      pass,
    );
  }

  /** The large button at the bottom edge, always within reach of the thumb. */
  private renderAction(): void {
    const game = this.game;
    let label = '';
    let quiet = false;
    this.actionCommand = null;
    if (this.panel === 'calendar' && game) {
      const idle = this.snapshot?.phase === 'idle';
      if (idle && this.selected !== null && findDoor(game, this.selected)?.openedBy === undefined) {
        const door = this.selected;
        label = pickWords(game).open(door);
        this.actionCommand = () => this.send({ type: 'open', door });
      } else if (idle && isFinished(game)) {
        label = t().common.newCalendar;
        this.actionCommand = () => void this.askNewGame();
      }
    } else if (this.panel === 'race' && game && this.snapshot?.phase === 'idle') {
      if (isFinished(game)) {
        label = t().common.newCalendar;
        this.actionCommand = () => void this.askNewGame();
      } else {
        label = t().common.startRace;
        this.actionCommand = () => this.send({ type: 'random' });
      }
    } else if (this.panel === 'reveal') {
      // nobody should skip a question by habit: the button steps back until it is answered
      const asked = game?.reveal === undefined ? undefined : askedFor(game, game.reveal);
      quiet = asked !== undefined && asked.answer === undefined;
      label = quiet ? t().quiz.skip : t().common.next;
      this.actionCommand = () => this.send({ type: 'next' });
    } else if (this.panel === 'paused') {
      label = t().common.resume;
      this.actionCommand = () => this.send({ type: 'pause', on: false });
    } else if (this.panel === 'finale') {
      label = t().common.viewCalendar;
      this.actionCommand = () => this.send({ type: 'next' });
    } else if (this.panel === 'tv-setup') {
      label = t().remote.editPlayers;
      this.actionCommand = () => this.openSetup(false);
    }
    if (label !== '') this.actionButton.textContent = label;
    this.actionButton.classList.toggle('button--primary', !quiet);
    this.action.classList.toggle('is-visible', label !== '');
    this.actionButton.disabled = label === '';
  }

  /** Columns and door size for this screen, recalculated when the device is turned. */
  private layout(): void {
    const count = this.doors.size;
    if (count === 0 || this.view !== 'main') return;
    const style = getComputedStyle(this.grid);
    const gap = parseFloat(style.columnGap) || 8;
    const bodyStyle = getComputedStyle(this.body);
    const width =
      this.body.clientWidth -
      parseFloat(bodyStyle.paddingLeft) -
      parseFloat(bodyStyle.paddingRight);
    const height =
      window.innerHeight - this.grid.getBoundingClientRect().top - this.action.offsetHeight;
    const fit = remoteGrid(count, width, Math.max(0, height), this.snapshot?.columns ?? 6, gap);
    this.grid.style.setProperty('--columns', String(fit.columns));
    this.grid.style.setProperty('--door', `${fit.size}px`);
  }
}

/**
 * The TV page. It runs the game: the draw happens here, the state lives in
 * this browser, and every command from a remote is checked here before
 * anything happens.
 */
import {
  adjustGame,
  answerQuestion,
  askedFor,
  asksQuestions,
  canOpen,
  canPass,
  closeReveal,
  findDoor,
  hasStarted,
  isFinished,
  isPaused,
  isStrict,
  matchesRoster,
  modeOf,
  newGame,
  openDoor,
  passDoor,
  playsRounds,
  randomClosedDoor,
  setCounts,
  setMode,
  setPaused,
  setQuiz,
  setRounds,
  setSound,
  setStrict,
  settingsOf,
  showsCounts,
  staysWrapped,
  stillUnwrapping,
  undo,
  unwrappedBy,
  type PhotosOf,
} from '../../core/game';
import { clearGame, loadGame, saveGame } from '../../core/storage';
import type { Config, GameState, Player } from '../../core/types';
import { colorIndexOf, photoOf } from '../avatar';
import { ApiError, getConfig } from '../../net/api';
import { createLink, type Link } from '../../net/link';
import { DEFAULT_MODE, MODES } from '../../shared/schema';
import type { Command, Mode, Phase, ServerMessage, Snapshot } from '../../shared/schema';
import { confirmNewCalendar, openSheet } from '../dialog';
import { h, prefersReducedMotion, replace } from '../dom';
import { onLanguage, setLanguage, t, tx } from '../i18n';
import { modeChoice } from '../mode-choice';
import { pinScreen } from '../pin';
import { setOwnQuestions } from '../quiz/catalogue';
import { answeredRight, crownText, giftInDoubt, quizView, unwrapLine } from '../quiz/view';
import { createSetup, type SetupView } from '../setup/setup';
import {
  afterwardsText,
  giftLabel,
  giftTitle,
  nameOf,
  openError,
  pickWords,
  progressText,
  statusLine,
  writeStatus,
  type StatusLine,
} from '../text';
import { keepAwake } from '../wake-lock';
import { Finale } from './finale';
import { ParticleField } from './fx/particles';
import { Sound } from './fx/sound';
import { SoundPicker } from './fx/soundscape';
import { pickVariant } from './fx/variants';
import type { GameMode, Show } from './mode';
import { DoorsMode } from './modes/doors/doors';
import { RaceMode } from './modes/race/race';
import { TreeMode } from './modes/tree/tree';
import { Pause } from './pause';
import { remoteCard, setRemoteCount } from './remote-link';
import { Reveal, type RevealContent } from './reveal';
import { Sidebar } from './sidebar';
import { Toolbar } from './toolbar';

const MESSAGE_MS = 2800;
/** how long the hint about sound stays on screen */
const SOUND_HINT_MS = 12000;
const SNOW = ['#ffffff', '#dcebff'];
/** flakes per second: a few over the calendar, more in the picture of the break */
const SNOWFALL = 3;
const SNOWFALL_PAUSE = 9;
/** how long to wait before asking the server again when it did not answer */
const RETRY_MS = 1500;

/** While a reveal is open, list and status line still show the gift as wrapped. */
function beforeReveal(game: GameState): GameState {
  return game.reveal !== undefined ? undo(game) : game;
}

export class DisplayApp {
  private config: Config | null = null;
  private publicHost: string | null = null;
  private game: GameState | null = null;
  private phase: Phase = 'idle';
  private selected: number | null = null;
  private opening: number | null = null;
  private typed = '';
  private view: 'loading' | 'pin' | 'setup' | 'game' = 'loading';
  /** counts shows, so a finished animation can tell whether it was overtaken */
  private showId = 0;
  private lastVariant: string | undefined;
  private readonly sounds = new SoundPicker();
  private messageTimer = 0;
  private message: string | null = null;
  /** what a running show has to say, e.g. who leads the race */
  private comment: StatusLine | null = null;
  private configTimer = 0;
  /** the connection has been open before: the next time it opens, it is a return */
  private wasConnected = false;

  private readonly link: Link<'display'>;
  private setup: SetupView | null = null;
  /** the setup is shown because there is no configuration yet */
  private firstRun = false;

  // game view, built once
  private readonly canvas = h('canvas', { class: 'fx', 'aria-hidden': 'true' });
  private readonly particles: ParticleField;
  private readonly sound = new Sound();
  private readonly status = h('h1', { class: 'status', 'aria-live': 'polite' });
  private readonly tools = new Toolbar({
    random: () => this.handle({ type: 'random' }),
    mode: () => this.showModeSheet(),
    undo: () => this.handle({ type: 'undo' }),
    pause: () => this.handle({ type: 'pause', on: true }),
    people: () => this.openSetup(false),
    remote: () => this.showRemoteSheet(),
    showCounts: () => this.toggleCounts(true),
    toggleSound: () => this.toggleSound(),
    fullscreen: () => this.toggleFullscreen(),
  });
  private readonly topbar = h('header', { class: 'topbar' }, this.status, this.tools.el);
  private readonly calendarArea = h('div', { class: 'calendar-area' });
  private readonly raceArea = h('div', { class: 'race-area', hidden: true });
  private readonly treeArea = h('div', { class: 'tree-area', hidden: true });
  /** the switches of the game mode, shown in a sheet */
  private readonly choice = modeChoice({
    onMode: (mode) => this.handle({ type: 'mode', mode }),
    onRounds: (on) => this.handle({ type: 'rounds', on }),
    onQuiz: (on) => this.handle({ type: 'quiz', on }),
    onStrict: (on) => this.handle({ type: 'strict', on }),
  });
  private readonly reveal = new Reveal({
    onNext: () => this.handle({ type: 'next' }),
    onPass: () => this.handle({ type: 'pass' }),
    onAnswer: (option) => this.handle({ type: 'answer', option: option as 0 | 1 | 2 }),
  });
  private readonly pause = new Pause(() => this.handle({ type: 'pause', on: false }));
  private readonly sidebar: Sidebar;
  private readonly finale: Finale;
  /** all three exist all evening, the one the party plays is on screen */
  private readonly modes: Record<Mode, GameMode>;
  private readonly areas: Record<Mode, HTMLElement>;
  /**
   * What somebody chose while it could not apply: before the first game, or
   * in the middle of a show. A wished look follows by itself between two gifts.
   */
  private wishedMode: Mode | null = null;
  private wishedRounds: boolean | null = null;
  private wishedQuiz: boolean | null = null;
  private wishedStrict: boolean | null = null;
  /**
   * A tap on a button of the reveal in the last moment of the show: the
   * buttons are on screen a little before it ends. It counts as soon as it can.
   */
  private early: Command | null = null;
  private readonly gameEl: HTMLElement;
  private readonly soundHint = h(
    'p',
    { class: 'sound-hint', hidden: true },
    tx((m) => m.display.soundHint),
  );
  private hintShown = false;
  private hintTimer = 0;

  constructor(private readonly root: HTMLElement) {
    this.particles = new ParticleField(this.canvas);
    this.sidebar = new Sidebar(this.particles, this.sound, () => this.toggleCounts(false));
    this.finale = new Finale(this.particles, this.sound, {
      onView: () => this.handle({ type: 'next' }),
      onNewGame: () => void this.askNewGame(),
    });
    const context = {
      players: () => this.players,
      game: () => this.game,
      particles: this.particles,
      sound: this.sound,
      reveal: this.reveal,
      chrome: [this.topbar, this.sidebar.el],
      onPick: (door: number) => this.handle({ type: 'open', door }),
      onStart: () => this.handle({ type: 'random' }),
      comment: (line: StatusLine | null) => {
        this.comment = line;
        this.renderStatus();
      },
      reducedMotion: prefersReducedMotion,
    };
    this.areas = { doors: this.calendarArea, race: this.raceArea, tree: this.treeArea };
    this.modes = {
      doors: new DoorsMode(this.calendarArea, context),
      race: new RaceMode(this.raceArea, context),
      tree: new TreeMode(this.treeArea, context),
    };
    this.gameEl = h(
      'div',
      { class: 'game' },
      this.topbar,
      h(
        'main',
        { class: 'stage' },
        this.calendarArea,
        this.raceArea,
        this.treeArea,
        this.sidebar.el,
      ),
      this.canvas,
      this.soundHint,
      this.reveal.el,
      this.finale.el,
      this.pause.el,
    );

    this.sound.whenUnlocked(() => this.renderSoundHint());
    onLanguage(this, () => this.relabel());
    window.addEventListener('keydown', (event) => this.onKey(event));
    // the laptop must not dim the TV picture or fall asleep during the evening
    keepAwake();
    window.addEventListener('resize', () => {
      this.sidebar.placeHighlight(false);
      this.fitStatus();
      this.reveal.refit();
    });
    document.addEventListener('fullscreenchange', () => this.sidebar.placeHighlight(false));

    this.link = createLink('display', {
      onMessage: (message) => this.onLinkMessage(message),
      onStatus: (status) => {
        if (status !== 'open') return;
        this.broadcast();
        // while the connection was down, a phone may have changed people or the language
        if (this.wasConnected) void this.loadConfig();
        this.wasConnected = true;
      },
    });

    void this.loadConfig();
  }

  /* ---------- configuration ---------- */

  private async loadConfig(): Promise<void> {
    window.clearTimeout(this.configTimer);
    try {
      const response = await getConfig();
      this.publicHost = response.publicHost;
      if (response.language !== null) setLanguage(response.language);
      if (setOwnQuestions(response.questions)) this.questionsChanged();
      this.applyConfig(response.config);
    } catch (error) {
      if (error instanceof ApiError && error.pinRequired) {
        this.showPin();
        return;
      }
      // The server is restarting or the laptop just woke up: try again shortly.
      // One timer for all callers, so several failures do not multiply the requests.
      window.clearTimeout(this.configTimer);
      this.configTimer = window.setTimeout(() => void this.loadConfig(), RETRY_MS);
    }
  }

  /**
   * The party's own quiz questions arrived, were replaced or removed: a
   * question that is on screen is written again, so that the TV and the
   * phones, which read the same list, show the same one.
   */
  private questionsChanged(): void {
    this.setup?.questionsChanged();
    this.renderChoice();
    if (this.game) this.renderCounts(this.game);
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

  private get players(): readonly Player[] {
    return this.config?.players ?? [];
  }

  private applyConfig(next: Config | null): void {
    this.config = next;

    if (next === null) {
      this.dropGame();
      if (this.setup && !this.firstRun) this.closeSetup();
      if (!this.setup) this.openSetup(true);
      else if (!this.setup.isDirty()) this.setup.load(null);
      this.broadcast();
      return;
    }

    // a setup that was only open because nothing was configured follows along
    if (this.setup && this.firstRun) this.closeSetup();
    if (this.setup) {
      if (!this.setup.isDirty()) this.setup.load(next);
      this.syncGame();
      this.broadcast();
      return;
    }

    this.showGame();
  }

  /** Makes sure a calendar exists that fits the configured people. */
  private syncGame(): boolean {
    if (!this.config) return false;
    let game = this.game ?? loadGame(localStorage);
    const previous = game;
    if (game && !matchesRoster(game, this.config.players)) {
      // A gift turned up late or somebody joined: a calendar with open doors
      // keeps them and only gains or loses closed doors. Without an open
      // door a new calendar is just as good and has its numbers mixed again.
      game = hasStarted(game) ? adjustGame(game, this.config.players) : null;
      if (game) {
        saveGame(localStorage, game);
        // the doors changed: a running show ends, an open reveal stays open
        this.resetShow();
      }
    }
    const fresh = game === null;
    if (game === null) {
      game = this.freshGame(this.config, previous);
      // a gift that is added during dinner does not end the break
      if (previous && isPaused(previous)) game = setPaused(game, true);
      saveGame(localStorage, game);
      this.resetShow();
    }
    this.game = game;
    this.sound.setEnabled(game.sound);
    return fresh;
  }

  /**
   * A new calendar that keeps what was chosen for the last one, e.g. sound
   * and game mode. What was chosen since, in the setup, counts more.
   */
  private freshGame(config: Config, previous: GameState | null): GameState {
    const settings = {
      ...(previous ? settingsOf(previous) : {}),
      ...(this.wishedMode === null ? {} : { mode: this.wishedMode }),
      ...(this.wishedRounds === null ? {} : { rounds: this.wishedRounds }),
    };
    let game = newGame(config.players, Math.random, settings);
    if (this.wishedQuiz !== null) game = setQuiz(game, this.wishedQuiz, Math.random);
    if (this.wishedStrict !== null) game = setStrict(game, this.wishedStrict, Math.random);
    this.wishedMode = null;
    this.wishedRounds = null;
    this.wishedQuiz = null;
    this.wishedStrict = null;
    return game;
  }

  /** The mode the party plays right now. */
  private get mode(): GameMode {
    return this.modes[this.game ? modeOf(this.game) : DEFAULT_MODE];
  }

  private get racing(): boolean {
    return this.game !== null && modeOf(this.game) === 'race';
  }

  private dropGame(): void {
    this.resetShow();
    this.game = null;
    clearGame(localStorage);
  }

  /** Stops whatever is running and returns to the plain calendar. */
  private resetShow(): void {
    this.showId++;
    this.phase = 'idle';
    this.opening = null;
    this.selected = null;
    this.typed = '';
    this.comment = null;
    this.early = null;
    for (const mode of Object.values(this.modes)) {
      mode.cancel();
      mode.stopWave();
      mode.setAway(null);
      mode.setSelected(null);
    }
    this.reveal.reset();
    this.finale.hide();
    this.particles.clear();
  }

  /* ---------- views ---------- */

  private openSetup(firstRun: boolean): void {
    if (this.setup) return;
    this.firstRun = firstRun;
    this.view = 'setup';
    this.particles.setAmbient(null);
    this.setup = createSetup({
      variant: 'display',
      config: this.config,
      gameRunning: this.game !== null && hasStarted(this.game),
      unwrapped: (id) => (this.game ? unwrappedBy(this.game, id) : 0),
      choice: {
        mode: this.wishedMode ?? (this.game ? modeOf(this.game) : DEFAULT_MODE),
        rounds: this.wishedRounds ?? (this.game ? playsRounds(this.game) : false),
        quiz: this.wishedQuiz ?? (this.game ? asksQuestions(this.game) : false),
        strict: this.wishedStrict ?? (this.game ? isStrict(this.game) : false),
      },
      intro: remoteCard(this.publicHost, (m) =>
        firstRun ? m.display.setupOnPhone : m.common.remote,
      ),
      onSaved: (config, choice) => {
        this.closeSetup();
        // kept until the game is on screen again, or until there is a game at all
        this.switchRounds(choice.rounds);
        this.switchQuiz(choice.quiz);
        this.switchStrict(choice.strict);
        this.switchMode(choice.mode);
        this.applyConfig(config);
      },
      onBack: () => {
        this.closeSetup();
        this.showGame();
      },
      onReset: () => {
        this.closeSetup();
        this.applyConfig(null);
      },
      onPinRequired: () => this.showPin(),
      onQuestionsChanged: () => this.questionsChanged(),
    });
    replace(this.root, this.setup.el);
    this.broadcast();
  }

  private closeSetup(): void {
    this.setup?.destroy();
    this.setup = null;
    this.firstRun = false;
  }

  private showGame(): void {
    const fresh = this.syncGame();
    if (!this.game) return;
    const entering = this.view !== 'game';
    this.view = 'game';
    if (entering) replace(this.root, this.gameEl);

    this.restore(fresh || entering);
    if (fresh) void this.mode.intro();
    this.renderSoundHint();
    this.broadcast();
    // a look chosen in the setup during a show follows as soon as it can
    this.grantWish();
  }

  /** Brings every part of the game view in line with the state. */
  private restore(full: boolean): void {
    const game = this.game;
    if (!game) return;
    const revealDoor = game.reveal;
    this.renderCounts(game);
    for (const mode of MODES) this.areas[mode].hidden = mode !== modeOf(game);

    if (full || this.phase === 'idle') {
      this.mode.setAway(revealDoor ?? null);
      this.mode.setSelected(this.selected);
      this.mode.render();
    }

    if (revealDoor !== undefined && this.phase === 'idle') {
      // after a reload: the reveal stands again, exactly as before
      this.phase = 'reveal';
      this.reveal.showInstant(this.revealContent(game, revealDoor));
      this.reveal.focusNext();
    } else if (revealDoor === undefined && isFinished(game) && this.phase === 'idle' && full) {
      this.phase = 'finale';
      this.finale.show(!prefersReducedMotion(), crownText(game, this.players));
      this.mode.startWave();
    }

    this.renderSidebar();
    this.renderStatus();
    this.renderTools();
    this.renderPause(false);
  }

  /** Shows or removes the picture of the break, and lets it snow to match. */
  private renderPause(animate: boolean): void {
    const game = this.game;
    if (!game) return;
    const paused = isPaused(game) && this.phase === 'idle';
    const moving = !prefersReducedMotion();
    if (paused) this.pause.show(animate && moving);
    else this.pause.hide(animate && moving);
    if (this.phase === 'idle' && moving) {
      this.particles.setAmbient('snow', SNOW, paused ? SNOWFALL_PAUSE : SNOWFALL);
    }
  }

  /** Everything that tells or hides how many gifts are left, apart from the list itself. */
  private renderCounts(game: GameState): void {
    const shown = showsCounts(game);
    this.gameEl.classList.toggle('game--secret', !shown);
    this.pause.setProgress(shown ? progressText(game) : '');
    if (game.reveal !== undefined) this.reveal.relabel(this.revealContent(game, game.reveal));
  }

  private renderSidebar(): void {
    if (!this.game) return;
    this.sidebar.render(this.players, beforeReveal(this.game));
  }

  private readonly photosOf: PhotosOf = (id) => this.players.find((p) => p.id === id)?.photos ?? [];

  private revealContent(game: GameState, door: number): RevealContent {
    const entry = findDoor(game, door);
    const player = this.players.find((p) => p.id === entry?.openedBy);
    const passed = game.reveal === door ? (game.passed ?? []) : [];
    const quiz = quizView(game, door);
    return {
      title: giftTitle(game, door),
      label: giftLabel(game, door, player?.name ?? ''),
      name: player?.name ?? '',
      line: unwrapLine(quiz),
      photo: photoOf(entry, player),
      colorIndex: colorIndexOf(this.players, entry?.openedBy),
      // nothing is counted down while it is open whether the gift is unwrapped
      afterwards:
        showsCounts(game) && !giftInDoubt(quiz) ? afterwardsText(game, this.players, door) : '',
      note:
        passed.length === 0 ? '' : t().game.sitsOut(passed.map((id) => nameOf(this.players, id))),
      // whoever answered is in the room
      canPass: game.reveal === door && canPass(game) && (quiz === null || quiz.chosen === null),
      quiz,
    };
  }

  /** The language changed: everything that was written from the state is written again. */
  private relabel(): void {
    if (!this.game) return;
    // also while the setup covers the game: the game view is kept and comes back
    this.renderStatus();
    this.renderTools();
    this.renderSidebar();
    this.renderCounts(this.game);
    this.finale.setCrown(crownText(this.game, this.players));
  }

  /* ---------- status line and tools ---------- */

  private renderStatus(): void {
    if (!this.game) return;
    let line: StatusLine;
    if (this.message !== null) line = { before: this.message, strong: '', after: '' };
    else if (this.comment !== null && this.phase === 'opening') line = this.comment;
    else if (this.typed !== '') {
      line = pickWords(this.game).typed(this.typed);
    } else {
      line = statusLine(beforeReveal(this.game), this.players, this.opening);
    }
    writeStatus(this.status, line);
    this.fitStatus();
  }

  /**
   * A long name next to all the buttons can be wider than the line. The type
   * then shrinks a little, so the sentence stays complete instead of ending
   * in dots. Below 70 percent the dots are the better choice.
   */
  private fitStatus(): void {
    const el = this.status;
    el.style.fontSize = '';
    const available = el.clientWidth;
    const needed = el.scrollWidth;
    if (available === 0 || needed <= available) return;
    const size = parseFloat(getComputedStyle(el).fontSize);
    el.style.fontSize = `${Math.max(size * 0.7, Math.floor((size * available) / needed))}px`;
  }

  private say(text: string): void {
    this.message = text;
    this.renderStatus();
    window.clearTimeout(this.messageTimer);
    this.messageTimer = window.setTimeout(() => {
      this.message = null;
      this.renderStatus();
    }, MESSAGE_MS);
  }

  private renderTools(): void {
    this.tools.render({
      sound: this.game?.sound ?? true,
      counts: this.game ? showsCounts(this.game) : false,
      mode: this.game ? modeOf(this.game) : DEFAULT_MODE,
    });
    this.renderChoice();
    // one button more or less changes the room for the status line
    this.fitStatus();
  }

  /**
   * Browsers only play sound after a click or a key press on this page. Until
   * then the sound button carries a mark, and a hint explains it for a moment.
   */
  private renderSoundHint(): void {
    const waiting = !this.sound.unlocked && (this.game?.sound ?? false);
    this.tools.setSoundWaiting(waiting);
    window.clearTimeout(this.hintTimer);
    if (!waiting) {
      this.soundHint.hidden = true;
      return;
    }
    if (this.hintShown) return;
    this.hintShown = true;
    this.soundHint.hidden = false;
    this.hintTimer = window.setTimeout(() => (this.soundHint.hidden = true), SOUND_HINT_MS);
  }

  private toggleSound(): void {
    if (!this.game) return;
    this.setGame(setSound(this.game, !this.game.sound));
    this.sound.setEnabled(this.game.sound);
    this.renderSoundHint();
    this.renderTools();
    this.broadcast();
  }

  /**
   * Shows or hides how many gifts everybody has left: the list at the side
   * and the line below the name. Hidden, nobody can count along.
   */
  private toggleCounts(shown?: boolean): void {
    const game = this.game;
    if (!game) return;
    const next = setCounts(game, shown ?? !showsCounts(game));
    if (next === game) return;
    this.setGame(next);
    this.renderCounts(next);
    this.renderSidebar();
    this.renderTools();
    this.broadcast();
  }

  /**
   * Starts or ends a break. It starts between two doors only: a show or a
   * reveal is finished first, so nobody wonders later whose turn it was.
   */
  private setPause(on: boolean): void {
    const game = this.game;
    if (!game || (on && this.phase !== 'idle')) return;
    const next = setPaused(game, on);
    if (next === game) return;
    this.setGame(next);
    if (on) {
      this.typed = '';
      this.selected = null;
      this.mode.setSelected(null);
      this.renderStatus();
    }
    this.renderPause(true);
    this.broadcast();
    if (!on) this.grantWish();
  }

  /**
   * The person in the reveal is not in the room: the door is drawn again
   * among the others, and the person keeps the gift for a later door.
   */
  private pass(): void {
    const game = this.game;
    if (!game || this.phase !== 'reveal' || game.reveal === undefined) return;
    // an answer was given, so the person is here
    if (askedFor(game, game.reveal)?.answer !== undefined) return;
    const next = passDoor(game, this.photosOf, Math.random);
    if (next === game) return;
    this.setGame(next);
    const door = game.reveal;
    this.mode.refresh(door);
    this.reveal.swap(this.revealContent(next, door));
    this.sound.pop();
    this.broadcast();
  }

  /* ---------- game mode: doors or race, free draw or rounds ---------- */

  private renderChoice(): void {
    this.choice.render({
      mode: this.game ? modeOf(this.game) : DEFAULT_MODE,
      rounds: this.game ? playsRounds(this.game) : false,
      quiz: this.game ? asksQuestions(this.game) : false,
      strict: this.game ? isStrict(this.game) : false,
      canSwitchMode: this.phase === 'idle',
    });
  }

  private showModeSheet(): void {
    // a sheet that was just closed stays in the page for a moment longer
    if (this.choice.el.closest('dialog[open]')) return;
    this.renderChoice();
    openSheet(t().common.gameMode, this.choice.el);
  }

  /**
   * Changes how the draw is shown, between two gifts only: a show or a
   * reveal is finished first, then the look follows by itself. Doors, people
   * and gifts stay as they are, so the evening simply continues in the other
   * look. Before the first game the choice waits for it.
   */
  private switchMode(mode: Mode): void {
    const game = this.game;
    if (!game) {
      this.wishedMode = mode;
      return;
    }
    if (modeOf(game) === mode) {
      this.wishedMode = null;
      return;
    }
    if (!this.betweenGifts) {
      this.wishedMode = mode;
      if (this.view === 'game' && !isPaused(game)) this.say(t().game.afterThisGift);
      return;
    }
    this.wishedMode = null;
    this.resetShow();
    this.setGame(setMode(game, mode));
    this.restore(true);
    void this.mode.intro();
    // before the first gift there is nothing to go on with: the scene speaks for itself
    if (hasStarted(game)) {
      const { nowDoors, nowRace, nowTree } = t().mode;
      this.say({ doors: nowDoors, race: nowRace, tree: nowTree }[mode]);
    }
    this.broadcast();
  }

  /** The game is on screen and waits for the next gift: nothing runs, nothing is revealed. */
  private get betweenGifts(): boolean {
    return (
      this.view === 'game' && this.phase === 'idle' && this.game !== null && !isPaused(this.game)
    );
  }

  /** A look that was asked for in the middle of a show follows now, if the moment is right. */
  private grantWish(): void {
    if (this.wishedMode !== null && this.betweenGifts) this.switchMode(this.wishedMode);
  }

  /**
   * Rounds or a free draw. Changes nothing on screen: it applies to the next
   * gift. Before the first game the choice waits for it.
   */
  private switchRounds(rounds: boolean): void {
    const game = this.game;
    if (!game) {
      this.wishedRounds = rounds;
      return;
    }
    const next = setRounds(game, rounds);
    if (next === game) return;
    this.setGame(next);
    this.renderChoice();
    // "from now on" only means something once the first gift is unwrapped
    if (this.view === 'game' && hasStarted(game)) {
      this.say(rounds ? t().mode.nowRounds : t().mode.nowFree);
    }
    this.broadcast();
  }

  /**
   * A quiz question before unwrapping, or none. Like the rounds it changes
   * nothing on screen: a reveal that stands keeps its question or stays
   * without one, the next gift follows the switch.
   */
  private switchQuiz(on: boolean): void {
    const game = this.game;
    if (!game) {
      this.wishedQuiz = on;
      return;
    }
    const next = setQuiz(game, on, Math.random);
    if (next === game) return;
    this.setGame(next);
    this.renderChoice();
    if (this.view === 'game' && hasStarted(game)) {
      this.say(on ? t().quiz.nowOn : t().quiz.nowOff);
    }
    this.broadcast();
  }

  /**
   * What a wrong answer costs: nothing, or the turn. Like the quiz itself it
   * applies to the next gift; a reveal that stands keeps its rule.
   */
  private switchStrict(on: boolean): void {
    const game = this.game;
    if (!game) {
      this.wishedStrict = on;
      return;
    }
    const next = setStrict(game, on, Math.random);
    if (next === game) return;
    this.setGame(next);
    this.renderChoice();
    // without the quiz the rule waits unseen until the questions are switched on
    if (this.view === 'game' && hasStarted(game) && asksQuestions(next)) {
      this.say(on ? t().quiz.nowStrict : t().quiz.nowLenient);
    }
    this.broadcast();
  }

  /**
   * Answers the question in the reveal. A right answer is celebrated, a
   * wrong one shows what would have been right. Whether the gift is still
   * unwrapped then is decided when the reveal closes, see next().
   */
  private answer(option: number): void {
    const game = this.game;
    if (!game || this.phase !== 'reveal' || game.reveal === undefined) return;
    const next = answerQuestion(game, option);
    if (next === game) return;
    this.setGame(next);
    const content = this.revealContent(next, game.reveal);
    const at = this.reveal.resolve(content);
    if (answeredRight(content.quiz)) {
      this.sound.sparkle(7);
      if (at && !prefersReducedMotion()) {
        this.particles.burst('star', at.x, at.y, {
          colors: ['#ffffff', '#ffd98a', '#e0a93b', '#7fe0b4'],
          count: 46,
          speed: 0.42,
          spread: at.size * 0.4,
          angle: -Math.PI / 2,
          cone: Math.PI * 1.6,
          life: 1.6,
        });
      }
    } else {
      this.sound.thud(0.22);
    }
    this.broadcast();
  }

  private toggleFullscreen(): void {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }

  private showRemoteSheet(): void {
    openSheet(
      t().display.connectRemote,
      remoteCard(this.publicHost, (m) => m.display.phoneAsRemote),
    );
  }

  /* ---------- state ---------- */

  private setGame(game: GameState): void {
    this.game = game;
    saveGame(localStorage, game);
  }

  private snapshot(): Snapshot {
    // while a door is opening, remotes must not learn who is behind it yet
    const game = this.game && this.phase === 'opening' ? undo(this.game) : this.game;
    return {
      view: this.view === 'game' ? 'game' : 'setup',
      phase: this.phase,
      game,
      selected: this.selected,
      opening: this.opening,
      columns: this.mode.columns,
    };
  }

  private broadcast(): void {
    if (this.view !== 'game' && this.view !== 'setup') return;
    this.link.send({ type: 'state', snapshot: this.snapshot() });
  }

  private onLinkMessage(message: Command | ServerMessage): void {
    if (message.type === 'configChanged') {
      // our own setup is saving: it reports back itself when it is done
      if (this.setup?.isBusy()) return;
      void this.loadConfig();
    } else if (message.type === 'language') {
      setLanguage(message.language);
    } else if (message.type === 'presence') {
      setRemoteCount(message.remotes);
    } else {
      this.handle(message);
    }
  }

  /* ---------- commands: from remotes, keyboard and mouse alike ---------- */

  handle(command: Command): void {
    if (command.type === 'hello') {
      this.broadcast();
      return;
    }
    // The game mode can be chosen at any time, also in the setup before the
    // first game: what cannot apply yet is kept and follows later.
    if (command.type === 'mode') {
      this.switchMode(command.mode);
      return;
    }
    if (command.type === 'rounds') {
      this.switchRounds(command.on);
      return;
    }
    if (command.type === 'quiz') {
      this.switchQuiz(command.on);
      return;
    }
    if (command.type === 'strict') {
      this.switchStrict(command.on);
      return;
    }
    if (this.view !== 'game' || !this.game) return;
    if (command.type === 'pause') {
      this.setPause(command.on);
      return;
    }
    // during a break the calendar rests; only the list of gifts can still be switched
    if (isPaused(this.game) && command.type !== 'counts') return;
    if (
      this.phase === 'opening' &&
      this.reveal.isReady &&
      (command.type === 'next' || command.type === 'pass' || command.type === 'answer')
    ) {
      this.early = command;
      return;
    }
    switch (command.type) {
      case 'select':
        // a race has no doors to choose from
        if (!this.racing) this.select(command.door);
        break;
      case 'open':
        if (!this.racing) void this.open(command.door);
        break;
      case 'next':
        void this.next();
        break;
      case 'undo':
        this.undoLast();
        break;
      case 'random': {
        if (this.phase !== 'idle') return;
        const door = randomClosedDoor(this.game, Math.random);
        if (door !== undefined) void this.open(door);
        break;
      }
      case 'counts':
        this.toggleCounts(command.shown);
        break;
      case 'pass':
        this.pass();
        break;
      case 'answer':
        this.answer(command.option);
        break;
      case 'newGame':
        this.startNewGame();
        break;
    }
  }

  private select(door: number | null): void {
    if (!this.game || this.phase !== 'idle') return;
    if (door !== null && canOpen(this.game, door) !== null) return;
    if (door === this.selected) return;
    this.selected = door;
    this.mode.setSelected(door);
    if (door !== null) this.sound.tick();
    this.broadcast();
  }

  private async open(door: number): Promise<void> {
    const before = this.game;
    if (!before || this.phase !== 'idle') return;
    const error = canOpen(before, door);
    if (error === 'unknown-door' || error === 'already-open') {
      this.say(openError(before, error, door));
      return;
    }
    if (error !== null) return;

    // The draw. From here on the winner is fixed, the rest is show.
    const game = openDoor(before, door, this.photosOf, Math.random);
    this.setGame(game);
    const winner = this.players.find((p) => p.id === findDoor(game, door)?.openedBy);
    if (!winner) return;

    const id = ++this.showId;
    this.early = null;
    this.phase = 'opening';
    this.opening = door;
    this.selected = null;
    this.typed = '';
    this.message = null;
    this.particles.setAmbient(null);
    this.renderStatus();
    this.broadcast();

    const variant = pickVariant(this.lastVariant, Math.random);
    this.lastVariant = variant.id;
    const show: Show = {
      door,
      last: isFinished(game),
      variant,
      sounds: this.sounds.next(Math.random),
      reveal: this.revealContent(game, door),
      winner: winner.id,
      runners: stillUnwrapping(before),
    };
    this.renderChoice();
    await this.mode.play(show);
    if (id !== this.showId) return;

    this.phase = 'reveal';
    this.opening = null;
    this.comment = null;
    this.reveal.hold();
    this.reveal.focusNext();
    this.broadcast();
    const early = this.early;
    this.early = null;
    if (early) this.handle(early);
  }

  private async next(): Promise<void> {
    const game = this.game;
    if (!game) return;

    if (this.phase === 'finale') {
      // "Kalender ansehen": the finale steps aside, the calendar stays
      this.finale.hide();
      this.mode.stopWave();
      this.phase = 'idle';
      this.renderStatus();
      this.renderChoice();
      this.broadcast();
      this.grantWish();
      return;
    }

    const door = game.reveal;
    if (this.phase !== 'reveal' || door === undefined) return;
    const winner = findDoor(game, door)?.openedBy;
    if (staysWrapped(game)) {
      this.closeAgain(game, winner);
      return;
    }
    const closed = closeReveal(game);
    this.setGame(closed);

    const id = ++this.showId;
    this.phase = 'closing';
    this.broadcast();
    const animate = !prefersReducedMotion();
    await this.mode.settle(door, () => {
      if (id !== this.showId) return;
      this.renderStatus();
      if (winner !== undefined) {
        // a hidden list has no gift box that could dissolve
        this.sidebar.unwrap(this.players, closed, winner, animate && showsCounts(closed));
      }
    });
    if (id !== this.showId) return;
    // names or photos that changed during the show reach the doors now
    this.mode.render();

    if (isFinished(closed)) {
      this.phase = 'finale';
      this.finale.show(animate, crownText(closed, this.players));
      this.mode.startWave();
    } else {
      this.phase = 'idle';
      if (animate) this.particles.setAmbient('snow', SNOW, SNOWFALL);
    }
    this.renderStatus();
    this.renderChoice();
    this.broadcast();
    this.grantWish();
  }

  /**
   * The gift depended on its question and the answer was not right: the door
   * closes again as if it had never opened. The person keeps the gift for
   * later and chooses the next door.
   */
  private closeAgain(game: GameState, person: string | undefined): void {
    this.resetShow();
    this.setGame(closeReveal(game));
    this.restore(true);
    this.renderChoice();
    this.say(t().quiz.staysWrapped(nameOf(this.players, person)));
    this.broadcast();
    this.grantWish();
  }

  /** Closes the door opened last. Works at any moment, also in the middle of a show. */
  private undoLast(): void {
    const game = this.game;
    if (!game || game.history.length === 0) {
      if (game) this.say(this.racing ? t().race.noneYet : pickWords(game).noneOpen);
      return;
    }
    const door = game.history[game.history.length - 1];
    this.resetShow();
    this.setGame(undo(game));
    this.restore(true);
    if (this.racing) this.say(t().race.undone);
    else if (door !== undefined) this.say(pickWords(game).closedAgain(door));
    this.broadcast();
  }

  private startNewGame(): void {
    if (!this.config) return;
    const game = this.freshGame(this.config, this.game);
    this.resetShow();
    this.setGame(game);
    this.restore(true);
    void this.mode.intro();
    this.broadcast();
  }

  private async askNewGame(): Promise<void> {
    if (await confirmNewCalendar(this.game)) this.startNewGame();
  }

  /* ---------- keyboard: the fallback if the Wi-Fi fails ---------- */

  private onKey(event: KeyboardEvent): void {
    if (this.view !== 'game' || !this.game) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    const target = event.target instanceof Element ? event.target : null;
    if (target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA') return;

    const key = event.key;
    const confirmKey = key === 'Enter' || key === ' ';
    const letter = key.toLowerCase();

    if (isPaused(this.game)) {
      if (confirmKey || key === 'Escape' || letter === 'p') {
        event.preventDefault();
        this.handle({ type: 'pause', on: false });
      } else if (letter === 'f') this.toggleFullscreen();
      else if (letter === 'l') this.toggleCounts();
      return;
    }

    // the buttons of the reveal are on screen a moment before the show ends
    const revealed = this.phase === 'reveal' || (this.phase === 'opening' && this.reveal.isReady);
    if (revealed || this.phase === 'finale') {
      if (confirmKey) {
        event.preventDefault();
        this.handle({ type: 'next' });
      } else if (letter === 'u') this.handle({ type: 'undo' });
      else if (letter === 'f') this.toggleFullscreen();
      else if (letter === 'l') this.toggleCounts();
      // "Aussetzen" or "skip": the person is not in the room
      else if (letter === 'a' || letter === 's') this.handle({ type: 'pass' });
      // the three answers of a quiz question
      else if (key === '1' || key === '2' || key === '3') {
        this.handle({ type: 'answer', option: (Number(key) - 1) as 0 | 1 | 2 });
      }
      return;
    }

    if (letter === 'm') {
      this.showModeSheet();
      return;
    }
    if (this.racing) {
      // no doors to walk through: Enter or Space starts the race
      if (confirmKey) {
        if (target?.tagName === 'BUTTON') return;
        event.preventDefault();
        this.handle({ type: 'random' });
      } else this.onLetter(letter);
      return;
    }

    if (/^\d$/.test(key)) {
      if (this.phase !== 'idle') return;
      this.typed = (this.typed + key).slice(0, 3);
      this.message = null;
      const door = Number(this.typed);
      this.select(canOpen(this.game, door) === null ? door : null);
      this.renderStatus();
      return;
    }
    if (key === 'Backspace' || key === 'Escape') {
      event.preventDefault();
      this.typed = '';
      this.select(null);
      this.renderStatus();
      return;
    }
    if (confirmKey) {
      // a focused button keeps its own Enter and Space
      if (target?.tagName === 'BUTTON') return;
      event.preventDefault();
      const door = this.typed !== '' ? Number(this.typed) : this.selected;
      this.typed = '';
      if (door !== null) this.handle({ type: 'open', door });
      this.renderStatus();
      return;
    }
    if (key.startsWith('Arrow')) {
      event.preventDefault();
      this.typed = '';
      this.moveSelection(key);
      this.renderStatus();
      return;
    }
    this.onLetter(letter);
  }

  /** The keys that work between two gifts, whatever the mode. */
  private onLetter(letter: string): void {
    switch (letter) {
      case 'p':
        this.handle({ type: 'pause', on: true });
        break;
      case 'z': // "Zufall"
      case 'r': // "random"
        this.handle({ type: 'random' });
        break;
      case 'u':
        this.handle({ type: 'undo' });
        break;
      case 'f':
        this.toggleFullscreen();
        break;
      case 'l': // the list of gifts
        this.toggleCounts();
        break;
    }
  }

  /** Moves the marker to the nearest closed door in the direction of the arrow. */
  private moveSelection(key: string): void {
    const game = this.game;
    if (!game || this.phase !== 'idle') return;
    const door = this.mode.neighbour(this.selected, key);
    if (door !== null) this.select(door);
  }
}

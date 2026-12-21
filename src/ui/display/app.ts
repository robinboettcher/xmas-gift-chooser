/**
 * The TV page. It runs the game: the draw happens here, the state lives in
 * this browser, and every command from a remote is checked here before
 * anything happens.
 */
import {
  adjustGame,
  canOpen,
  canPass,
  closeReveal,
  closedDoors,
  findDoor,
  isFinished,
  isPaused,
  matchesRoster,
  newGame,
  openDoor,
  passDoor,
  randomClosedDoor,
  setCounts,
  setPaused,
  setSound,
  showsCounts,
  undo,
  unwrappedBy,
} from '../../core/game';
import { clearGame, loadGame, saveGame } from '../../core/storage';
import type { Config, GameState, Player } from '../../core/types';
import { ApiError, getConfig } from '../../net/api';
import { createLink, type Link } from '../../net/link';
import type { Command, Phase, ServerMessage, Snapshot } from '../../shared/schema';
import { confirmDialog, openSheet } from '../dialog';
import { h, prefersReducedMotion, replace } from '../dom';
import { attrs, onLanguage, setLanguage, t, tx, type Messages } from '../i18n';
import { icon, type IconName } from '../icons';
import { pinScreen } from '../pin';
import { createSetup, type SetupView } from '../setup/setup';
import {
  afterwardsText,
  nameOf,
  openError,
  progressText,
  statusLine,
  type StatusLine,
} from '../text';
import { keepAwake } from '../wake-lock';
import { Finale } from './finale';
import { ParticleField } from './fx/particles';
import { Sound } from './fx/sound';
import { SoundPicker } from './fx/soundscape';
import { pickVariant } from './fx/variants';
import { colorIndexOf } from './mode';
import { DoorsMode, type DoorShow } from './modes/doors/doors';
import { Pause } from './pause';
import { remoteCard, setRemoteCount } from './remote-link';
import { Reveal, type RevealContent } from './reveal';
import { Sidebar } from './sidebar';

const MESSAGE_MS = 2800;
/** how long the hint about sound stays on screen */
const SOUND_HINT_MS = 12000;
const SNOW = ['#ffffff', '#dcebff'];
/** flakes per second: a few over the calendar, more in the picture of the break */
const SNOWFALL = 3;
const SNOWFALL_PAUSE = 9;

export class DisplayApp {
  private config: Config | null = null;
  private publicHost: string | null = null;
  private game: GameState | null = null;
  private phase: Phase = 'idle';
  private selected: number | null = null;
  private opening: number | null = null;
  private typed = '';
  private remotes = 0;
  private view: 'loading' | 'pin' | 'setup' | 'game' = 'loading';
  /** counts shows, so a finished animation can tell whether it was overtaken */
  private showId = 0;
  private lastVariant: string | undefined;
  private readonly sounds = new SoundPicker();
  private messageTimer = 0;
  private message: string | null = null;

  private readonly link: Link<'display'>;
  private setup: SetupView | null = null;
  /** the setup is shown because there is no configuration yet */
  private firstRun = false;

  // game view, built once
  private readonly canvas = h('canvas', { class: 'fx', 'aria-hidden': 'true' });
  private readonly particles: ParticleField;
  private readonly sound = new Sound();
  private readonly status = h('h1', { class: 'status', 'aria-live': 'polite' });
  private readonly tools = h('div', { class: 'tools' });
  private readonly topbar = h('header', { class: 'topbar' }, this.status, this.tools);
  private readonly calendarArea = h('div', { class: 'calendar-area' });
  private readonly reveal = new Reveal({
    onNext: () => this.handle({ type: 'next' }),
    onPass: () => this.handle({ type: 'pass' }),
  });
  private readonly pause = new Pause(() => this.handle({ type: 'pause', on: false }));
  private readonly sidebar: Sidebar;
  private readonly finale: Finale;
  private readonly mode = new DoorsMode();
  private readonly gameEl: HTMLElement;
  private readonly soundHint = h(
    'p',
    { class: 'sound-hint', hidden: true },
    tx((m) => m.display.soundHint),
  );
  private soundButton!: HTMLButtonElement;
  private countsButton!: HTMLButtonElement;
  private hintShown = false;
  private hintTimer = 0;
  private modeMounted = false;

  constructor(private readonly root: HTMLElement) {
    this.particles = new ParticleField(this.canvas);
    this.sidebar = new Sidebar(this.particles, this.sound, () => this.toggleCounts(false));
    this.finale = new Finale(this.particles, this.sound, {
      onView: () => this.handle({ type: 'next' }),
      onNewGame: () => void this.askNewGame(),
    });
    this.buildTools();
    this.gameEl = h(
      'div',
      { class: 'game' },
      this.topbar,
      h('main', { class: 'stage' }, this.calendarArea, this.sidebar.el),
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
    });
    document.addEventListener('fullscreenchange', () => this.sidebar.placeHighlight(false));

    this.link = createLink('display', {
      onMessage: (message) => this.onLinkMessage(message),
      onStatus: (status) => {
        if (status === 'open') this.broadcast();
      },
    });

    void this.loadConfig();
  }

  /* ---------- configuration ---------- */

  private async loadConfig(): Promise<void> {
    try {
      const response = await getConfig();
      this.publicHost = response.publicHost;
      if (response.language !== null) setLanguage(response.language);
      this.applyConfig(response.config);
    } catch (error) {
      if (error instanceof ApiError && error.pinRequired) {
        this.showPin();
      } else {
        // the server is restarting or the laptop just woke up: try again shortly
        window.setTimeout(() => void this.loadConfig(), 1500);
      }
    }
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
      game = game.history.length > 0 ? adjustGame(game, this.config.players) : null;
      if (game) {
        saveGame(localStorage, game);
        // the doors changed: a running show ends, an open reveal stays open
        this.resetShow();
      }
    }
    const fresh = game === null;
    if (fresh) {
      game = newGame(
        this.config.players,
        Math.random,
        previous?.sound ?? true,
        previous ? showsCounts(previous) : true,
      );
      // a gift that is added during dinner does not end the break
      if (previous && isPaused(previous)) game = setPaused(game, true);
      saveGame(localStorage, game);
      this.resetShow();
    }
    this.game = game;
    this.sound.setEnabled(game?.sound ?? true);
    return fresh;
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
    if (this.modeMounted) {
      this.mode.cancel();
      this.mode.stopWave();
      this.mode.setAway(null);
      this.mode.setSelected(null);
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
    const running = this.game !== null && this.game.history.length > 0;
    this.setup = createSetup({
      variant: 'display',
      config: this.config,
      gameRunning: running,
      unwrapped: (id) => (this.game ? unwrappedBy(this.game, id) : 0),
      intro: remoteCard(this.publicHost, (m) =>
        firstRun ? m.display.setupOnPhone : m.common.remote,
      ),
      onSaved: (config) => {
        this.closeSetup();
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

    if (!this.modeMounted) {
      this.mode.mount(this.calendarArea, {
        players: () => this.players,
        game: () => this.game as GameState,
        particles: this.particles,
        sound: this.sound,
        reveal: this.reveal,
        chrome: [this.topbar, this.sidebar.el],
        onPick: (door) => this.handle({ type: 'open', door: Number(door) }),
        reducedMotion: prefersReducedMotion,
      });
      this.modeMounted = true;
    }

    this.restore(fresh || entering);
    if (fresh) void this.mode.intro();
    this.renderSoundHint();
    this.broadcast();
  }

  /** Brings every part of the game view in line with the state. */
  private restore(full: boolean): void {
    const game = this.game;
    if (!game) return;
    const revealDoor = game.reveal;
    this.gameEl.classList.toggle('game--secret', !showsCounts(game));

    if (full || this.phase === 'idle') {
      this.mode.setAway(revealDoor ?? null);
      this.mode.setSelected(this.selected);
      this.mode.render();
    }

    if (revealDoor !== undefined && this.phase === 'idle') {
      // after a reload: the reveal stands again, exactly as before
      this.phase = 'reveal';
      this.reveal.showInstant(this.revealContent(revealDoor));
      this.reveal.focusNext();
    } else if (revealDoor === undefined && isFinished(game) && this.phase === 'idle' && full) {
      this.phase = 'finale';
      this.finale.show(!prefersReducedMotion());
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
    this.pause.setProgress(showsCounts(game) ? progressText(game) : '');
    const moving = !prefersReducedMotion();
    if (paused) this.pause.show(animate && moving);
    else this.pause.hide(animate && moving);
    if (this.phase === 'idle' && moving) {
      this.particles.setAmbient('snow', SNOW, paused ? SNOWFALL_PAUSE : SNOWFALL);
    }
  }

  private renderSidebar(): void {
    if (!this.game) return;
    // while a reveal is open the list still shows the gift as wrapped
    const shown = this.game.reveal !== undefined ? undo(this.game) : this.game;
    this.sidebar.render(this.players, shown);
    this.renderRemoteHint();
  }

  /** On the start screen the sidebar shows how to connect a phone, if there is room. */
  private renderRemoteHint(): void {
    const start = this.game !== null && this.game.history.length === 0 && this.remotes === 0;
    if (start && this.players.length <= 6) {
      replace(
        this.sidebar.extra,
        remoteCard(this.publicHost, (m) => m.common.remote, true),
      );
    } else {
      replace(this.sidebar.extra);
    }
    this.sidebar.placeHighlight(false);
  }

  private revealContent(door: number): RevealContent {
    const game = this.game as GameState;
    const entry = findDoor(game, door);
    const player = this.players.find((p) => p.id === entry?.openedBy);
    const photo =
      entry?.photo !== undefined && player?.photos.includes(entry.photo)
        ? entry.photo
        : player?.photos[0];
    const passed = game.reveal === door ? (game.passed ?? []) : [];
    return {
      door,
      name: player?.name ?? '',
      photo,
      colorIndex: colorIndexOf(this.players, entry?.openedBy),
      afterwards: showsCounts(game) ? afterwardsText(game, this.players, door) : '',
      note:
        passed.length === 0 ? '' : t().game.sitsOut(passed.map((id) => nameOf(this.players, id))),
      canPass: game.reveal === door && canPass(game),
    };
  }

  /** The language changed: everything that was written from the state is written again. */
  private relabel(): void {
    if (!this.game) return;
    // also while the setup covers the game: the game view is kept and comes back
    this.renderStatus();
    this.renderTools();
    this.renderSidebar();
    const door = this.game.reveal;
    if (door !== undefined) this.reveal.relabel(this.revealContent(door));
    this.pause.setProgress(showsCounts(this.game) ? progressText(this.game) : '');
  }

  /* ---------- status line and tools ---------- */

  private renderStatus(): void {
    if (!this.game) return;
    let line: StatusLine;
    if (this.message !== null) line = { before: this.message, strong: '', after: '' };
    else if (this.typed !== '') {
      line = t().game.typed(this.typed);
    } else {
      const shown = this.game.reveal !== undefined ? undo(this.game) : this.game;
      line = statusLine(shown, this.players, this.opening);
    }
    replace(
      this.status,
      line.before,
      line.strong === '' ? null : h('strong', { class: 'status__name' }, line.strong),
      line.after,
    );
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

  private tool(
    label: (messages: Messages) => string,
    symbol: IconName,
    action: () => void,
    key?: (messages: Messages) => string,
  ): HTMLButtonElement {
    const button = attrs(h('button', { class: 'tool', type: 'button' }, icon(symbol)), {
      title: (m) => (key === undefined ? label(m) : `${label(m)} (${key(m)})`),
      'aria-label': label,
    });
    button.addEventListener('click', () => {
      action();
      button.blur(); // keep Space and Enter free for the game
    });
    return button;
  }

  private buildTools(): void {
    // title and label of the sound button depend on the state, see renderTools
    this.soundButton = h('button', { class: 'tool', type: 'button' }, icon('soundOn'));
    this.soundButton.addEventListener('click', () => {
      this.toggleSound();
      this.soundButton.blur();
    });
    // brings the list of gifts back; the button that hides it sits on the list itself
    this.countsButton = this.tool(
      (m) => m.display.showGifts,
      'listShow',
      () => this.toggleCounts(true),
      () => 'L',
    );
    this.tools.append(
      this.tool(
        (m) => m.common.randomDoor,
        'dice',
        () => this.handle({ type: 'random' }),
        (m) => m.display.randomKey,
      ),
      this.tool(
        (m) => m.common.undo,
        'undo',
        () => this.handle({ type: 'undo' }),
        () => 'U',
      ),
      this.tool(
        (m) => m.common.pause,
        'pause',
        () => this.handle({ type: 'pause', on: true }),
        () => 'P',
      ),
      this.tool(
        (m) => m.common.players,
        'people',
        () => this.openSetup(false),
      ),
      this.tool(
        (m) => m.common.remote,
        'phone',
        () => this.showRemoteSheet(),
      ),
      this.countsButton,
      this.soundButton,
      this.tool(
        (m) => m.display.fullscreen,
        'fullscreen',
        () => this.toggleFullscreen(),
        () => 'F',
      ),
    );
    this.renderTools();
  }

  private renderTools(): void {
    const on = this.game?.sound ?? true;
    replace(this.soundButton, icon(on ? 'soundOn' : 'soundOff'));
    const label = on ? t().display.soundOff : t().display.soundOn;
    this.soundButton.title = label;
    this.soundButton.setAttribute('aria-label', label);
    this.soundButton.setAttribute('aria-pressed', String(!on));

    const shown = this.game ? showsCounts(this.game) : true;
    this.countsButton.hidden = shown;
    // one button more or less changes the room for the status line
    this.fitStatus();
  }

  /**
   * Browsers only play sound after a click or a key press on this page. Until
   * then the sound button carries a mark, and a hint explains it for a moment.
   */
  private renderSoundHint(): void {
    const waiting = !this.sound.unlocked && (this.game?.sound ?? false);
    this.soundButton.classList.toggle('tool--waiting', waiting);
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
    this.gameEl.classList.toggle('game--secret', !showsCounts(next));
    if (next.reveal !== undefined) this.reveal.relabel(this.revealContent(next.reveal));
    this.pause.setProgress(showsCounts(next) ? progressText(next) : '');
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
  }

  /**
   * The person in the reveal is not in the room: the door is drawn again
   * among the others, and the person keeps the gift for a later door.
   */
  private pass(): void {
    const game = this.game;
    if (!game || this.phase !== 'reveal' || game.reveal === undefined) return;
    const next = passDoor(
      game,
      (id) => this.players.find((p) => p.id === id)?.photos ?? [],
      Math.random,
    );
    if (next === game) return;
    this.setGame(next);
    const door = game.reveal;
    this.mode.refresh(door);
    this.reveal.swap(this.revealContent(door));
    this.sound.pop();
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
      columns: this.modeMounted ? this.mode.columns : 1,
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
      const changed = message.remotes !== this.remotes;
      this.remotes = message.remotes;
      setRemoteCount(message.remotes);
      if (changed && this.view === 'game') this.renderRemoteHint();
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
    if (this.view !== 'game' || !this.game) return;
    if (command.type === 'pause') {
      this.setPause(command.on);
      return;
    }
    // during a break the calendar rests; only the list of gifts can still be switched
    if (isPaused(this.game) && command.type !== 'counts') return;
    switch (command.type) {
      case 'select':
        this.select(command.door);
        break;
      case 'open':
        void this.open(command.door);
        break;
      case 'next':
        void this.next();
        break;
      case 'undo':
        this.undo();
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
      this.say(openError(error, door));
      return;
    }
    if (error !== null) return;

    // The draw. From here on the winner is fixed, the rest is show.
    const game = openDoor(
      before,
      door,
      (id) => this.players.find((p) => p.id === id)?.photos ?? [],
      Math.random,
    );
    this.setGame(game);
    const winner = this.players.find((p) => p.id === findDoor(game, door)?.openedBy);
    if (!winner) return;

    const id = ++this.showId;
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
    const show: DoorShow = {
      door,
      last: isFinished(game),
      variant,
      sounds: this.sounds.next(Math.random),
      reveal: this.revealContent(door),
    };
    await this.mode.play(winner, show.reveal.photo, show);
    if (id !== this.showId) return;

    this.phase = 'reveal';
    this.opening = null;
    this.reveal.hold();
    this.reveal.focusNext();
    this.broadcast();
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
      this.broadcast();
      return;
    }

    const door = game.reveal;
    if (this.phase !== 'reveal' || door === undefined) return;
    const winner = findDoor(game, door)?.openedBy;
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
      this.renderRemoteHint();
    });
    if (id !== this.showId) return;

    if (isFinished(closed)) {
      this.phase = 'finale';
      this.finale.show(animate);
      this.mode.startWave();
    } else {
      this.phase = 'idle';
      if (animate) this.particles.setAmbient('snow', SNOW, SNOWFALL);
    }
    this.renderStatus();
    this.broadcast();
  }

  /** Closes the door opened last. Works at any moment, also in the middle of a show. */
  private undo(): void {
    const game = this.game;
    if (!game || game.history.length === 0) {
      if (game) this.say(t().game.noDoorOpen);
      return;
    }
    const door = game.history[game.history.length - 1];
    this.resetShow();
    this.setGame(undo(game));
    this.restore(true);
    if (door !== undefined) this.say(t().game.closedAgain(door));
    this.broadcast();
  }

  private startNewGame(): void {
    if (!this.config) return;
    const sound = this.game?.sound ?? true;
    const counts = this.game ? showsCounts(this.game) : true;
    this.resetShow();
    this.game = newGame(this.config.players, Math.random, sound, counts);
    saveGame(localStorage, this.game);
    this.restore(true);
    void this.mode.intro();
    this.broadcast();
  }

  private async askNewGame(): Promise<void> {
    if (this.game && !isFinished(this.game) && this.game.history.length > 0) {
      const ok = await confirmDialog({
        title: t().game.newGameTitle,
        message: t().game.newGameText,
        confirm: t().common.newCalendar,
      });
      if (!ok) return;
    }
    this.startNewGame();
  }

  /* ---------- keyboard: the fallback if the Wi-Fi fails ---------- */

  private onKey(event: KeyboardEvent): void {
    if (this.view !== 'game' || !this.game) return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (document.querySelector('dialog[open]')) return;
    const target = event.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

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

    if (this.phase === 'reveal' || this.phase === 'finale') {
      if (confirmKey) {
        event.preventDefault();
        this.handle({ type: 'next' });
      } else if (letter === 'u') this.handle({ type: 'undo' });
      else if (letter === 'f') this.toggleFullscreen();
      else if (letter === 'l') this.toggleCounts();
      // "Aussetzen" or "skip": the person is not in the room
      else if (letter === 'a' || letter === 's') this.handle({ type: 'pass' });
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
    const closed = new Set(closedDoors(game));
    if (closed.size === 0) return;
    const columns = this.mode.columns;
    const position = (number: number): { column: number; row: number } => {
      const index = game.doors.findIndex((door) => door.number === number);
      return { column: index % columns, row: Math.floor(index / columns) };
    };
    if (this.selected === null) {
      // start at the first closed door in reading order
      this.select(game.doors.find((door) => closed.has(door.number))?.number ?? null);
      return;
    }
    const from = position(this.selected);
    const dx = key === 'ArrowRight' ? 1 : key === 'ArrowLeft' ? -1 : 0;
    const dy = key === 'ArrowDown' ? 1 : key === 'ArrowUp' ? -1 : 0;
    let best: number | null = null;
    let bestCost = Infinity;
    for (const number of closed) {
      if (number === this.selected) continue;
      const to = position(number);
      const along = (to.column - from.column) * dx + (to.row - from.row) * dy;
      const across = Math.abs((to.column - from.column) * dy) + Math.abs((to.row - from.row) * dx);
      if (along <= 0) continue;
      const cost = along + across * 2.5;
      if (cost < bestCost) {
        bestCost = cost;
        best = number;
      }
    }
    if (best !== null) this.select(best);
  }
}

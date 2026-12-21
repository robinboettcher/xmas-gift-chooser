/** The round buttons at the top right of the TV page. */
import { h, replace } from '../dom';
import { attrs, t, type Messages } from '../i18n';
import { icon, type IconName } from '../icons';

type Text = (messages: Messages) => string;

export interface ToolbarActions {
  random(): void;
  undo(): void;
  pause(): void;
  people(): void;
  remote(): void;
  showCounts(): void;
  toggleSound(): void;
  fullscreen(): void;
}

function tool(label: Text, symbol: IconName, action: () => void, key?: Text): HTMLButtonElement {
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

export class Toolbar {
  readonly el = h('div', { class: 'tools' });
  /** its symbol and label depend on the state, see render() */
  private readonly sound = h('button', { class: 'tool', type: 'button' });
  /** brings the list of gifts back; the button that hides it sits on the list itself */
  private readonly counts: HTMLButtonElement;

  constructor(actions: ToolbarActions) {
    this.sound.addEventListener('click', () => {
      actions.toggleSound();
      this.sound.blur();
    });
    this.counts = tool(
      (m) => m.display.showGifts,
      'listShow',
      actions.showCounts,
      () => 'L',
    );
    this.el.append(
      tool(
        (m) => m.common.randomDoor,
        'dice',
        actions.random,
        (m) => m.display.randomKey,
      ),
      tool(
        (m) => m.common.undo,
        'undo',
        actions.undo,
        () => 'U',
      ),
      tool(
        (m) => m.common.pause,
        'pause',
        actions.pause,
        () => 'P',
      ),
      tool((m) => m.common.players, 'people', actions.people),
      tool((m) => m.common.remote, 'phone', actions.remote),
      this.counts,
      this.sound,
      tool(
        (m) => m.display.fullscreen,
        'fullscreen',
        actions.fullscreen,
        () => 'F',
      ),
    );
    this.render({ sound: true, counts: true });
  }

  /** Brings the buttons that depend on the state in line with it, in the current language. */
  render(state: { sound: boolean; counts: boolean }): void {
    replace(this.sound, icon(state.sound ? 'soundOn' : 'soundOff'));
    const label = state.sound ? t().display.soundOff : t().display.soundOn;
    this.sound.title = label;
    this.sound.setAttribute('aria-label', label);
    this.sound.setAttribute('aria-pressed', String(!state.sound));
    this.counts.hidden = state.counts;
  }

  /** A mark on the sound button: the browser still waits for a click before it plays anything. */
  setSoundWaiting(waiting: boolean): void {
    this.sound.classList.toggle('tool--waiting', waiting);
  }
}

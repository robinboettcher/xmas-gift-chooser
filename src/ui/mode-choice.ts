/**
 * The choice of how the evening is played: doors, reindeer race or parcels
 * under the tree, a free draw or rounds, with or without a quiz question.
 * The setup, the TV page and the remote show the same three switches. All of
 * them can change in the middle of a game.
 */
import { DEFAULT_MODE, type Mode } from '../shared/schema';
import { h } from './dom';
import { onLanguage, t, tx, type Messages } from './i18n';
import { ownQuestionCount } from './quiz/catalogue';

export interface ModeChoiceState {
  mode: Mode;
  rounds: boolean;
  /** a quiz question before unwrapping */
  quiz: boolean;
  /** only a right answer unwraps the gift */
  strict: boolean;
  /** false while a show runs: the look only changes between two gifts */
  canSwitchMode: boolean;
}

export interface ModeChoice {
  el: HTMLElement;
  render(state: ModeChoiceState): void;
}

type Label = (messages: Messages) => string;

/** One question with a few answers side by side and a sentence about the chosen one. */
function question<T>(
  label: Label,
  options: readonly { value: T; label: Label }[],
  onChoose: (value: T) => void,
): { el: HTMLElement; buttons: Map<T, HTMLButtonElement>; text: HTMLElement } {
  const buttons = new Map<T, HTMLButtonElement>();
  for (const option of options) {
    const button = h('button', { class: 'segmented__option', type: 'button' }, tx(option.label));
    button.addEventListener('click', () => onChoose(option.value));
    buttons.set(option.value, button);
  }
  const text = h('p', { class: 'choice__text' });
  const el = h(
    'div',
    { class: 'choice' },
    h('h3', { class: 'choice__label' }, tx(label)),
    h('div', { class: 'segmented', role: 'group' }, ...buttons.values()),
    text,
  );
  return { el, buttons, text };
}

export function modeChoice(handlers: {
  onMode(mode: Mode): void;
  onRounds(rounds: boolean): void;
  onQuiz(quiz: boolean): void;
  onStrict(strict: boolean): void;
}): ModeChoice {
  const look = question<Mode>(
    (m) => m.mode.look,
    [
      { value: 'doors', label: (m) => m.mode.doors },
      { value: 'race', label: (m) => m.mode.race },
      { value: 'tree', label: (m) => m.mode.tree },
    ],
    handlers.onMode,
  );
  const order = question<boolean>(
    (m) => m.mode.order,
    [
      { value: false, label: (m) => m.mode.free },
      { value: true, label: (m) => m.mode.rounds },
    ],
    handlers.onRounds,
  );
  const task = question<boolean>(
    (m) => m.quiz.task,
    [
      { value: false, label: (m) => m.quiz.none },
      { value: true, label: (m) => m.quiz.question },
    ],
    handlers.onQuiz,
  );
  // only shown with the quiz: what a wrong answer costs
  const wrong = question<boolean>(
    (m) => m.quiz.wrongAnswer,
    [
      { value: false, label: (m) => m.quiz.lenient },
      { value: true, label: (m) => m.quiz.strict },
    ],
    handlers.onStrict,
  );
  wrong.el.classList.add('choice--wrong');
  const note = h(
    'p',
    { class: 'choice__note' },
    tx((m) => m.mode.betweenGifts),
  );
  const el = h('div', { class: 'choices' }, look.el, order.el, task.el, wrong.el, note);

  let state: ModeChoiceState = {
    mode: DEFAULT_MODE,
    rounds: false,
    quiz: false,
    strict: false,
    canSwitchMode: true,
  };
  const render = (next: ModeChoiceState = state): void => {
    state = next;
    for (const [mode, button] of look.buttons) {
      const chosen = mode === state.mode;
      button.setAttribute('aria-pressed', String(chosen));
      button.disabled = !chosen && !state.canSwitchMode;
    }
    for (const [rounds, button] of order.buttons) {
      button.setAttribute('aria-pressed', String(rounds === state.rounds));
    }
    for (const [quiz, button] of task.buttons) {
      button.setAttribute('aria-pressed', String(quiz === state.quiz));
    }
    wrong.el.hidden = !state.quiz;
    for (const [strict, button] of wrong.buttons) {
      button.setAttribute('aria-pressed', String(strict === state.strict));
    }
    wrong.text.textContent = state.strict ? t().quiz.strictText : t().quiz.lenientText;
    task.text.textContent = !state.quiz
      ? t().quiz.noneText
      : ownQuestionCount() > 0
        ? t().quiz.questionTextOwn
        : t().quiz.questionText;
    look.text.textContent = t().mode[`${state.mode}Text`];
    order.text.textContent = state.rounds ? t().mode.roundsText : t().mode.freeText;
  };
  render();
  onLanguage(el, () => render());
  return { el, render };
}

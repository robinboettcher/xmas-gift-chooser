/** The card with a question and its three answers, the same on the TV and on the remote. */
import { h } from '../dom';
import { t } from '../i18n';
import type { QuizView } from './view';

/**
 * Builds the card for a view. `onAnswer` gets the position of the answer
 * that was tapped. Once a question is answered, the buttons only show the
 * result: the right answer, and the wrong one that was given.
 */
export function quizCard(view: QuizView, onAnswer: (option: number) => void): HTMLElement {
  const answered = view.chosen !== null;
  const options = view.options.map((answer, index) => {
    const state = !answered
      ? ''
      : index === view.right
        ? 'is-right'
        : index === view.chosen
          ? 'is-wrong'
          : 'is-other';
    const button = h(
      'button',
      {
        class: `quiz__option ${state}`.trim(),
        type: 'button',
        'aria-label': t().quiz.option(index + 1, answer),
      },
      h('span', { class: 'quiz__key', 'aria-hidden': 'true' }, String(index + 1)),
      h('span', { class: 'quiz__answer' }, answer),
    );
    button.disabled = answered;
    button.addEventListener('click', () => onAnswer(index));
    return button;
  });
  // long answers stand below each other, short ones side by side
  const long = view.options.some((answer) => answer.length > 18);
  const result = h('p', { class: 'quiz__result', 'aria-live': 'polite' }, view.result);
  result.hidden = !answered;
  return h(
    'div',
    {
      class: [
        'quiz',
        long ? 'quiz--long' : '',
        answered ? (view.chosen === view.right ? 'quiz--right' : 'quiz--wrong') : '',
      ]
        .filter(Boolean)
        .join(' '),
    },
    h('p', { class: 'quiz__eyebrow' }, view.eyebrow),
    h('p', { class: 'quiz__question' }, view.question),
    h('div', { class: 'quiz__options' }, ...options),
    result,
  );
}

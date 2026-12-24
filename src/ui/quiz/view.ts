/** What the question of a gift looks like on screen, as plain values for the TV and the remote. */
import { askedFor, findDoor, needsRightAnswer, quizLeaders, starsOf } from '../../core/game';
import { answerOrder, questionAt } from '../../core/quiz';
import type { GameState, Player } from '../../core/types';
import { language, t } from '../i18n';
import { catalogue } from './catalogue';
import type { Question } from './questions';

export interface QuizView {
  /** the small line above the question, with its topic */
  eyebrow: string;
  question: string;
  /** the answers in the order they stand on screen */
  options: readonly string[];
  /** the position of the answer that was given; null while nobody answered */
  chosen: number | null;
  /** the position of the right answer */
  right: number;
  /** the sentence below the answers; empty while nobody answered */
  result: string;
  /** true: the gift is only unwrapped after a right answer */
  strict: boolean;
}

/**
 * The question that came with a door, in the current language. `questions`
 * is only passed by tests.
 */
export function quizView(
  game: GameState,
  door: number,
  questions: readonly Question[] = catalogue(),
): QuizView | null {
  const asked = askedFor(game, door);
  const entry = asked
    ? questions[questionAt(asked.seed, asked.index, questions.length)]
    : undefined;
  if (!asked || !entry) return null;
  const words = entry[language()];
  const order = answerOrder(asked.seed, asked.index);
  const right = order.indexOf(0);
  const chosen = asked.answer === undefined ? null : order.indexOf(asked.answer);
  const messages = t().quiz;
  return {
    eyebrow: entry.topic === null ? messages.first : messages.eyebrow(messages.topics[entry.topic]),
    question: words.question,
    options: order.map((answer) => words.answers[answer]),
    chosen,
    right,
    result:
      chosen === null
        ? ''
        : chosen === right
          ? messages.right(starsOf(game, findDoor(game, door)?.openedBy ?? ''))
          : messages.wrong(words.answers[0]),
    strict: needsRightAnswer(game, door),
  };
}

/**
 * The line below the name in a reveal: the person unwraps a gift, or only
 * if the answer is right, or not this time.
 */
export function unwrapLine(view: QuizView | null): string {
  if (view === null || !view.strict) return t().game.unwraps;
  if (view.chosen === null) return t().quiz.ifRight;
  return view.chosen === view.right ? t().game.unwraps : t().quiz.notNow;
}

/** True while it is open whether the gift of the view is unwrapped, or once it is clear that it is not. */
export function giftInDoubt(view: QuizView | null): boolean {
  return view !== null && view.strict && view.chosen !== view.right;
}

/** True once the question of the view was answered right. */
export function answeredRight(view: QuizView | null): boolean {
  return view !== null && view.chosen === view.right;
}

/** The line of the finale about the most right answers; empty if nobody had one. */
export function crownText(game: GameState, players: readonly Player[]): string {
  const { ids, stars } = quizLeaders(game);
  const names = ids.flatMap((id) => players.find((p) => p.id === id)?.name ?? []);
  return names.length === 0 ? '' : t().quiz.crown(names, stars);
}

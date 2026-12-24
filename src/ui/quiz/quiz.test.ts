import { afterEach, describe, expect, it } from 'vitest';
import {
  answerQuestion,
  closeReveal,
  lastDrawn,
  newGame,
  openDoor,
  randomClosedDoor,
  setQuiz,
  setStrict,
} from '../../core/game';
import { ANSWERS } from '../../core/quiz';
import { roster, seededRng } from '../../core/testing';
import type { GameState, Player } from '../../core/types';
import { MESSAGES, setLanguage } from '../i18n';
import { catalogue, ownQuestionCount, setOwnQuestions } from './catalogue';
import { QUESTIONS, type Question, type Topic } from './questions';
import { answeredRight, crownText, giftInDoubt, quizView, unwrapLine } from './view';

const noPhotos = (): readonly string[] => [];
const LANGUAGES = ['de', 'en'] as const;

afterEach(() => {
  setLanguage('en');
  setOwnQuestions([]);
});

describe('the catalogue', () => {
  it('holds enough questions for a long evening', () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(150);
  });

  it('gives every question three different answers in both languages', () => {
    for (const entry of QUESTIONS) {
      for (const language of LANGUAGES) {
        const { question, answers } = entry[language];
        expect(question.trim(), question).toBe(question);
        expect(question.length, question).toBeGreaterThan(10);
        expect(answers, question).toHaveLength(ANSWERS);
        expect(new Set(answers.map((a) => a.toLowerCase())).size, question).toBe(ANSWERS);
        for (const answer of answers) {
          expect(answer.trim(), question).toBe(answer);
          expect(answer.length, question).toBeGreaterThan(0);
        }
      }
    }
  });

  it('keeps questions and answers short enough for a phone and a TV', () => {
    for (const entry of QUESTIONS) {
      for (const language of LANGUAGES) {
        const { question, answers } = entry[language];
        expect(question.length, question).toBeLessThanOrEqual(100);
        for (const answer of answers) expect(answer.length, answer).toBeLessThanOrEqual(40);
      }
    }
  });

  it('asks no question twice', () => {
    for (const language of LANGUAGES) {
      const questions = QUESTIONS.map((entry) => entry[language].question);
      expect(new Set(questions).size).toBe(questions.length);
    }
  });

  it('has a name for every topic in both languages', () => {
    for (const entry of QUESTIONS) {
      for (const language of LANGUAGES) {
        const topic = entry.topic ?? '';
        expect(MESSAGES[language].quiz.topics[topic as Topic], topic).toBeTruthy();
      }
    }
  });
});

describe('the question on screen', () => {
  const catalogue: Question[] = [
    {
      topic: 'geography',
      de: { question: 'Frage eins?', answers: ['richtig', 'falsch a', 'falsch b'] },
      en: { question: 'Question one?', answers: ['right', 'wrong a', 'wrong b'] },
    },
  ];
  const players: Player[] = roster(2, 2).map((entry, index) => ({
    ...entry,
    name: `Person ${index + 1}`,
    photos: [],
  }));

  function revealWithQuestion(): GameState {
    const rng = seededRng(3);
    const game = setQuiz(newGame(roster(2, 2), rng), true, rng);
    return openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
  }

  it('is missing without the quiz', () => {
    const rng = seededRng(1);
    const game = newGame(roster(2, 2), rng);
    const open = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
    expect(quizView(open, open.reveal as number, catalogue)).toBeNull();
  });

  it('shows the question in the current language with mixed answers', () => {
    const game = revealWithQuestion();
    setLanguage('de');
    const de = quizView(game, game.reveal as number, catalogue);
    expect(de).toMatchObject({ question: 'Frage eins?', chosen: null, result: '' });
    expect(de?.eyebrow).toBe('Erst die Frage · Geografie');
    expect([...(de?.options ?? [])].sort()).toEqual(['falsch a', 'falsch b', 'richtig']);
    expect(de?.options[de.right]).toBe('richtig');

    setLanguage('en');
    const en = quizView(game, game.reveal as number, catalogue);
    expect(en?.question).toBe('Question one?');
    // the answers keep their places when the language changes
    expect(en?.right).toBe(de?.right);
    expect(en?.options[en.right]).toBe('right');
  });

  it('tells a right answer from a wrong one', () => {
    const game = revealWithQuestion();
    const open = quizView(game, game.reveal as number, catalogue);
    if (!open) throw new Error('no question');
    expect(answeredRight(open)).toBe(false);

    const right = answerQuestion(game, open.right);
    const rightView = quizView(right, right.reveal as number, catalogue);
    expect(rightView).toMatchObject({
      chosen: open.right,
      result: 'Correct! That is the first star.',
    });
    expect(answeredRight(rightView)).toBe(true);

    const other = (open.right + 1) % ANSWERS;
    const wrong = answerQuestion(game, other);
    const wrongView = quizView(wrong, wrong.reveal as number, catalogue);
    expect(wrongView).toMatchObject({
      chosen: other,
      right: open.right,
      result: 'Not quite. The right answer is: right',
    });
    expect(answeredRight(wrongView)).toBe(false);
  });

  it('finds a question of the real catalogue for every gift of a long evening', () => {
    const rng = seededRng(5);
    let game = setQuiz(newGame(roster(8, 8, 8), rng), true, rng);
    const seen = new Set<string>();
    while (randomClosedDoor(game, rng) !== undefined) {
      game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
      const view = quizView(game, game.reveal as number);
      expect(view?.options).toHaveLength(ANSWERS);
      seen.add(view?.question ?? '');
      game = closeReveal(game);
    }
    expect(seen.size).toBe(24);
  });

  it('names who wears the quiz crown', () => {
    const rng = seededRng(7);
    let game = setQuiz(newGame(roster(2, 2), rng), true, rng);
    expect(crownText(game, players)).toBe('');
    while (randomClosedDoor(game, rng) !== undefined) {
      game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
      const view = quizView(game, game.reveal as number, catalogue);
      if (!view) throw new Error('no question');
      // only the first person knows the answers
      const first = lastDrawn(game) === players[0]?.id;
      game = closeReveal(answerQuestion(game, first ? view.right : (view.right + 1) % ANSWERS));
    }
    expect(MESSAGES.en.quiz.right(2)).toBe('Correct! That is star number 2.');
    expect(MESSAGES.de.quiz.right(1)).toBe('Richtig! Das ist der erste Stern.');
    expect(MESSAGES.de.quiz.right(3)).toBe('Richtig! Das ist Stern Nummer 3.');
    expect(crownText(game, players)).toBe('The quiz crown goes to Person 1: 2 right answers');
    setLanguage('de');
    expect(crownText(game, players)).toBe('Die Quizkrone geht an Person 1: 2 richtige Antworten');
    expect(MESSAGES.de.quiz.crown(['Person 1', 'Person 2', 'Person 3'], 1)).toBe(
      'Die Quizkrone geht an Person 1, Person 2 und Person 3: je 1 richtige Antwort',
    );
    expect(MESSAGES.en.quiz.crown(['Person 1', 'Person 2'], 3)).toBe(
      'The quiz crown goes to Person 1 and Person 2: 3 right answers each',
    );
  });
});

describe("the party's own questions", () => {
  const own = [
    {
      question: 'Wie heißt unser Hund?',
      answers: ['Bello', 'Rex', 'Waldi'] as [string, string, string],
    },
  ];

  function revealWithQuestion(): GameState {
    const rng = seededRng(3);
    const game = setQuiz(newGame(roster(2, 2), rng), true, rng);
    return openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
  }

  it('are asked instead of the built-in ones, which come back when they go', () => {
    expect(catalogue()).toBe(QUESTIONS);
    expect(ownQuestionCount()).toBe(0);

    expect(setOwnQuestions(own)).toBe(true);
    expect(ownQuestionCount()).toBe(1);
    expect(catalogue()).toHaveLength(1);
    // the same list again, as every device gets it with the configuration
    expect(setOwnQuestions(structuredClone(own))).toBe(false);

    expect(setOwnQuestions([])).toBe(true);
    expect(catalogue()).toBe(QUESTIONS);
    expect(setOwnQuestions([])).toBe(false);
  });

  it('are shown as they were written, in every language and without a topic', () => {
    setOwnQuestions(own);
    const game = revealWithQuestion();
    setLanguage('de');
    const de = quizView(game, game.reveal as number);
    expect(de).toMatchObject({ question: 'Wie heißt unser Hund?', eyebrow: 'Erst die Frage' });
    expect(de?.options[de.right]).toBe('Bello');
    setLanguage('en');
    const en = quizView(game, game.reveal as number);
    expect(en).toMatchObject({ question: 'Wie heißt unser Hund?', eyebrow: 'First the question' });
    expect(en?.options).toEqual(de?.options);

    const wrong = answerQuestion(game, ((de?.right ?? 0) + 1) % ANSWERS);
    expect(quizView(wrong, wrong.reveal as number)?.result).toBe(
      'Not quite. The right answer is: Bello',
    );
  });

  it('keep every gift of a long evening supplied, also when there are only a few', () => {
    setOwnQuestions(own);
    const rng = seededRng(5);
    let game = setQuiz(newGame(roster(4, 4, 4), rng), true, rng);
    for (let gift = 0; gift < 12; gift++) {
      game = openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
      expect(quizView(game, game.reveal as number)?.question).toBe('Wie heißt unser Hund?');
      game = closeReveal(game);
    }
  });
});

describe('a gift that depends on the answer', () => {
  const catalogue: Question[] = [
    {
      topic: 'geography',
      de: { question: 'Frage eins?', answers: ['richtig', 'falsch a', 'falsch b'] },
      en: { question: 'Question one?', answers: ['right', 'wrong a', 'wrong b'] },
    },
  ];

  function reveal(strict: boolean): GameState {
    const rng = seededRng(3);
    let game = setQuiz(newGame(roster(2, 2), rng), true, rng);
    game = setStrict(game, strict, rng);
    return openDoor(game, randomClosedDoor(game, rng) as number, noPhotos, rng);
  }

  it('says below the name what the answer decides', () => {
    const game = reveal(true);
    const open = quizView(game, game.reveal as number, catalogue);
    if (!open) throw new Error('no question');
    expect(open.strict).toBe(true);
    expect(unwrapLine(open)).toBe('unwraps a gift if the answer is right');
    expect(giftInDoubt(open)).toBe(true);

    const right = answerQuestion(game, open.right);
    const rightView = quizView(right, right.reveal as number, catalogue);
    expect(unwrapLine(rightView)).toBe('gets to unwrap a gift');
    expect(giftInDoubt(rightView)).toBe(false);

    const wrong = answerQuestion(game, (open.right + 1) % ANSWERS);
    const wrongView = quizView(wrong, wrong.reveal as number, catalogue);
    expect(unwrapLine(wrongView)).toBe('does not unwrap this time');
    expect(giftInDoubt(wrongView)).toBe(true);
    expect(wrongView?.result).toBe('Not quite. The right answer is: right');

    setLanguage('de');
    expect(unwrapLine(open)).toBe('darf auspacken, wenn die Antwort stimmt');
    expect(unwrapLine(wrongView)).toBe('packt dieses Mal noch nicht aus');
  });

  it('is unwrapped in any case without the rule, and without a question', () => {
    const game = reveal(false);
    const open = quizView(game, game.reveal as number, catalogue);
    expect(open?.strict).toBe(false);
    const wrong = answerQuestion(game, ((open?.right ?? 0) + 1) % ANSWERS);
    for (const view of [open, quizView(wrong, wrong.reveal as number, catalogue), null]) {
      expect(unwrapLine(view)).toBe('gets to unwrap a gift');
      expect(giftInDoubt(view)).toBe(false);
    }
  });
});

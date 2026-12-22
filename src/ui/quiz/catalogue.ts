/**
 * The questions that are asked: the party's own ones if it uploaded any,
 * otherwise the built-in catalogue. Both pages learn about the own questions
 * from the server and keep them here.
 */
import type { CustomQuestion } from '../../shared/schema';
import { QUESTIONS, type Question } from './questions';

let own: readonly Question[] = [];
let signature = '[]';

/**
 * Takes the own questions as the server has them. Returns true if they
 * changed, so that a question on screen can be drawn again.
 */
export function setOwnQuestions(questions: readonly CustomQuestion[]): boolean {
  const next = JSON.stringify(questions);
  if (next === signature) return false;
  signature = next;
  // written once and shown as they are, whatever the language of the interface
  own = questions.map((entry) => ({ topic: null, de: entry, en: entry }));
  return true;
}

/** How many own questions there are; 0 while the built-in ones are asked. */
export function ownQuestionCount(): number {
  return own.length;
}

export function catalogue(): readonly Question[] {
  return own.length > 0 ? own : QUESTIONS;
}

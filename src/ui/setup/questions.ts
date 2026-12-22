/**
 * The part of the setup for the party's own quiz questions: upload a file,
 * fetch a template, or go back to the built-in questions. Unlike people and
 * photos this is no draft: a file that is fine is stored at once.
 */
import { ApiError, deleteQuestions, putQuestions } from '../../net/api';
import { LIMITS } from '../../shared/schema';
import { confirmDialog } from '../dialog';
import { h, prefersReducedMotion, replace } from '../dom';
import { attrs, onLanguage, t, tx } from '../i18n';
import { icon } from '../icons';
import { ownQuestionCount, setOwnQuestions } from '../quiz/catalogue';
import { MAX_FILE_BYTES, decodeFile, parseQuestions, type FileProblem } from '../quiz/file';
import { QUESTIONS } from '../quiz/questions';

export interface QuestionsSection {
  el: HTMLElement;
  /** the questions changed, here or on another device */
  render(): void;
}

/** So many lines of a file are named, the rest is counted. */
const SHOWN_PROBLEMS = 5;

function problemText(problem: FileProblem): string {
  const m = t().questions;
  switch (problem.kind) {
    case 'columns':
      return m.columns(problem.line, problem.found);
    case 'questionLength':
      return m.questionLength(problem.line, LIMITS.maxQuestionLength);
    case 'answerLength':
      return m.answerLength(problem.line, LIMITS.maxAnswerLength);
    case 'sameAnswers':
      return m.sameAnswers(problem.line);
    case 'tooMany':
      return m.tooMany(LIMITS.maxQuestions);
    case 'empty':
      return m.empty;
  }
}

export function questionsSection(handlers: {
  /** the server asks for the PIN */
  onPinRequired(): void;
  /** the questions that are asked changed */
  onChanged(): void;
}): QuestionsSection {
  let busy = false;

  const status = h('p', { class: 'questions__status' });
  const note = h('p', { class: 'questions__note', role: 'status' });
  const problems = h('div', { class: 'questions__problems', role: 'alert' });

  const input = h('input', {
    class: 'visually-hidden',
    type: 'file',
    accept: '.csv,.txt,.tsv,text/csv,text/plain,text/tab-separated-values',
    tabindex: '-1',
  });
  input.addEventListener('change', () => {
    const [file] = input.files ?? [];
    input.value = '';
    if (file) void upload(file);
  });

  const uploadLabel = h('span');
  const uploadButton = h(
    'button',
    { class: 'button', type: 'button', onclick: () => input.click() },
    icon('upload'),
    uploadLabel,
  );
  // every language has its own template, with the separator its spreadsheets use
  const template = attrs(
    h(
      'a',
      { class: 'button button--quiet' },
      tx((m) => m.questions.template),
    ),
    {
      href: (m) => `/${m.questions.templateFile}`,
      download: (m) => m.questions.templateFile,
    },
  );
  const removeButton = h(
    'button',
    { class: 'button button--quiet button--danger-text', type: 'button', onclick: remove },
    tx((m) => m.questions.remove),
  );

  const el = h(
    'section',
    { class: 'setup__questions questions', 'aria-labelledby': 'setup-questions' },
    h(
      'h2',
      { class: 'setup__subtitle', id: 'setup-questions' },
      tx((m) => m.questions.title),
    ),
    status,
    h(
      'p',
      { class: 'questions__hint' },
      tx((m) => m.questions.hint),
    ),
    h('div', { class: 'questions__actions' }, uploadButton, input, template, removeButton),
    note,
    problems,
  );

  function render(): void {
    const own = ownQuestionCount();
    status.textContent = own > 0 ? t().questions.own(own) : t().questions.builtIn(QUESTIONS.length);
    uploadLabel.textContent = busy
      ? t().questions.uploading
      : own > 0
        ? t().questions.replace
        : t().questions.upload;
    uploadButton.disabled = busy;
    removeButton.disabled = busy;
    removeButton.hidden = own === 0;
  }

  /** The footer of the setup lies over the lower edge: what was just written moves into view. */
  function show(message: HTMLElement): void {
    message.scrollIntoView({
      block: 'center',
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    });
  }

  function say(text: string): void {
    note.textContent = text;
    replace(problems);
    if (text !== '') show(note);
  }

  function complain(lines: readonly string[], rest = 0): void {
    note.textContent = '';
    replace(
      problems,
      h('p', {}, t().questions.notUsed),
      h('ul', {}, ...lines.map((line) => h('li', {}, line))),
      rest > 0 ? h('p', {}, t().questions.more(rest)) : null,
    );
    show(problems);
  }

  function failed(error: unknown): void {
    if (error instanceof ApiError && error.pinRequired) {
      handlers.onPinRequired();
      return;
    }
    const status = error instanceof ApiError ? error.status : -1;
    say('');
    replace(
      problems,
      h(
        'p',
        {},
        status === 0
          ? t().setup.offline
          : status === 429
            ? t().setup.tooFast
            : t().questions.failed,
      ),
    );
    show(problems);
  }

  async function run(work: () => Promise<void>): Promise<void> {
    if (busy) return;
    busy = true;
    render();
    try {
      await work();
    } catch (error) {
      failed(error);
    } finally {
      busy = false;
      render();
    }
  }

  async function upload(file: File): Promise<void> {
    if (file.size > MAX_FILE_BYTES) return complain([t().questions.tooLarge]);
    let text: string | null;
    try {
      text = decodeFile(new Uint8Array(await file.arrayBuffer()));
    } catch {
      return complain([t().questions.unreadable]);
    }
    if (text === null) return complain([t().questions.notText]);

    const parsed = parseQuestions(text);
    if (parsed.problems.length > 0) {
      const lines = parsed.problems.slice(0, SHOWN_PROBLEMS).map(problemText);
      return complain(lines, parsed.problems.length - lines.length);
    }
    await run(async () => {
      await putQuestions(parsed.questions);
      setOwnQuestions(parsed.questions);
      say(t().questions.saved(parsed.questions.length));
      handlers.onChanged();
    });
  }

  async function remove(): Promise<void> {
    const ok = await confirmDialog({
      title: t().questions.removeTitle,
      message: t().questions.removeText,
      confirm: t().questions.remove,
      danger: true,
    });
    if (!ok) return;
    await run(async () => {
      await deleteQuestions();
      setOwnQuestions([]);
      say(t().questions.removed);
      handlers.onChanged();
    });
  }

  render();
  // messages name lines of a file in the old language: they go, the state stays
  onLanguage(el, () => {
    say('');
    render();
  });

  return { el, render };
}

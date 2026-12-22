/**
 * Reads a file with the party's own quiz questions: one question per line,
 * with the right answer and two wrong ones, as a spreadsheet saves it (CSV)
 * or as plain text. Nothing here touches the page or the network.
 */
import { LIMITS, distinctAnswers, type CustomQuestion } from '../../shared/schema';

/** What is wrong with a file. `line` counts the lines of the file from 1. */
export type FileProblem =
  | { kind: 'columns'; line: number; found: number }
  | { kind: 'questionLength'; line: number }
  | { kind: 'answerLength'; line: number }
  | { kind: 'sameAnswers'; line: number }
  | { kind: 'tooMany' }
  | { kind: 'empty' };

export interface ParsedFile {
  questions: CustomQuestion[];
  /** if there is any, the file is not used */
  problems: FileProblem[];
}

/** Larger files are not read at all. The longest valid list is far smaller. */
export const MAX_FILE_BYTES = 1024 * 1024;

/** What may stand between the fields; the file decides by what it uses. */
const SEPARATORS = [';', '\t', ','] as const;
const HEADERS = new Set(['frage', 'fragen', 'question', 'questions']);
const FIELDS = 4;

/**
 * Turns the bytes of a file into text. Spreadsheets save as UTF-8, as
 * UTF-16 ("Unicode text") or, on Windows, in the old Western code page.
 * Returns null for a file that is not text at all, a workbook for example.
 */
export function decodeFile(bytes: Uint8Array): string | null {
  const [a, b, c] = bytes;
  if (a === 0xff && b === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (a === 0xfe && b === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (bytes.includes(0)) return null;
  const body = a === 0xef && b === 0xbb && c === 0xbf ? bytes.subarray(3) : bytes;
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch {
    return new TextDecoder('windows-1252').decode(body);
  }
}

/**
 * A field in quotes, as a spreadsheet writes it when the text holds the
 * separator: "" inside stands for one quote. Null if the field at `start`
 * is not one, e.g. a question that merely begins with a quoted word.
 */
function quotedField(
  line: string,
  start: number,
  separator: string,
): { text: string; end: number } | null {
  let i = start;
  while (line[i] === ' ') i++;
  if (line[i] !== '"') return null;
  let text = '';
  for (i++; i < line.length; i++) {
    if (line[i] !== '"') text += line[i];
    else if (line[i + 1] === '"') {
      text += '"';
      i++;
    } else break;
  }
  if (i >= line.length) return null;
  i++;
  while (line[i] === ' ') i++;
  return i === line.length || line[i] === separator ? { text, end: i } : null;
}

/** Splits one line into its fields. */
function fields(line: string, separator: string): string[] {
  const out: string[] = [];
  let i = 0;
  for (;;) {
    const quoted = quotedField(line, i, separator);
    if (quoted) {
      out.push(quoted.text);
      i = quoted.end;
    } else {
      const next = line.indexOf(separator, i);
      const end = next === -1 ? line.length : next;
      out.push(line.slice(i, end));
      i = end;
    }
    if (i >= line.length) break;
    i++;
  }
  // every kind of white space becomes one blank, and nothing invisible stays
  const clean = out.map((text) =>
    text
      .normalize('NFC')
      .replace(/\u200B/g, '')
      .replace(/[\p{Cc}\s]+/gu, ' ')
      .trim(),
  );
  // a spreadsheet likes to add empty columns at the end
  while (clean.length > 0 && clean[clean.length - 1] === '') clean.pop();
  return clean;
}

interface Row {
  line: number;
  fields: string[];
}

function rows(text: string, separator: string): Row[] {
  return (
    text
      .split(/\r\n|\r|\n/)
      .map((line, index) => ({ line: index + 1, raw: line }))
      .filter(({ raw }) => raw.trim() !== '')
      .map(({ line, raw }) => ({ line, fields: fields(raw, separator) }))
      // a note for whoever edits the file, also when a spreadsheet put it in quotes
      .filter((row) => row.fields.length > 0 && !(row.fields[0] ?? '').startsWith('#'))
  );
}

function complete(row: Row): boolean {
  return row.fields.length === FIELDS && row.fields.every((field) => field !== '');
}

/**
 * Reads the questions of a file: per line the question, the right answer
 * and two wrong answers. Empty lines and lines that start with # are left
 * out, and so is a first line with headings.
 */
export function parseQuestions(text: string): ParsedFile {
  // the separator that turns most lines into a question with three answers
  let best: Row[] = [];
  let bestScore = -1;
  for (const separator of SEPARATORS) {
    const candidate = rows(text, separator);
    const score = candidate.filter(complete).length;
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  const [first] = best;
  if (first && HEADERS.has((first.fields[0] ?? '').toLowerCase())) best = best.slice(1);

  const questions: CustomQuestion[] = [];
  const problems: FileProblem[] = [];
  for (const row of best) {
    if (!complete(row)) {
      problems.push({ kind: 'columns', line: row.line, found: row.fields.length });
      continue;
    }
    const [question, right, wrong, other] = row.fields as [string, string, string, string];
    const answers: [string, string, string] = [right, wrong, other];
    if (question.length > LIMITS.maxQuestionLength) {
      problems.push({ kind: 'questionLength', line: row.line });
    } else if (answers.some((answer) => answer.length > LIMITS.maxAnswerLength)) {
      problems.push({ kind: 'answerLength', line: row.line });
    } else if (!distinctAnswers(answers)) {
      problems.push({ kind: 'sameAnswers', line: row.line });
    } else {
      questions.push({ question, answers });
    }
  }
  if (best.length === 0) problems.push({ kind: 'empty' });
  if (best.length > LIMITS.maxQuestions) problems.push({ kind: 'tooMany' });
  return { questions, problems };
}

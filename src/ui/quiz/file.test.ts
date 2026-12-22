import { describe, expect, it } from 'vitest';
import german from '../../../public/quiz-fragen-vorlage.csv?raw';
import english from '../../../public/quiz-questions-template.csv?raw';
import { LIMITS, QuestionsSchema, parse } from '../../shared/schema';
import { decodeFile, parseQuestions } from './file';

const bytes = (...values: number[]): Uint8Array => new Uint8Array(values);
const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);

describe('a file with own questions', () => {
  it('holds one question per line with the right answer first', () => {
    const { questions, problems } = parseQuestions(
      'Wie heißt unser Hund?;Bello;Rex;Waldi\nWer kocht am besten?;Oma;Opa;Niemand\n',
    );
    expect(problems).toEqual([]);
    expect(questions).toEqual([
      { question: 'Wie heißt unser Hund?', answers: ['Bello', 'Rex', 'Waldi'] },
      { question: 'Wer kocht am besten?', answers: ['Oma', 'Opa', 'Niemand'] },
    ]);
  });

  it('reads semicolons, commas and tabs, whatever the line endings', () => {
    const expected = [
      { question: 'One?', answers: ['a', 'b', 'c'] },
      { question: 'Two?', answers: ['d', 'e', 'f'] },
    ];
    for (const text of [
      'One?;a;b;c\r\nTwo?;d;e;f\r\n',
      'One?,a,b,c\nTwo?,d,e,f',
      'One?\ta\tb\tc\rTwo?\td\te\tf\r',
      '\uFEFFOne? ;  a ; b;c  \n\n\n  Two?;d;e;f',
    ]) {
      expect(parseQuestions(text), JSON.stringify(text)).toEqual({
        questions: expected,
        problems: [],
      });
    }
  });

  it('keeps a comma in a question when the file uses semicolons', () => {
    const { questions } = parseQuestions('Rot, Gelb oder Blau?;Rot;Gelb;Blau\nZwei?;a;b;c');
    expect(questions[0]?.question).toBe('Rot, Gelb oder Blau?');
  });

  it('leaves out headings, notes and the empty columns of a spreadsheet', () => {
    const { questions, problems } = parseQuestions(
      [
        'Frage;Richtige Antwort;Falsche Antwort;Falsche Antwort',
        '# a note',
        '"# a note; with the separator in it";;;',
        ';;;',
        'Eins?;a;b;c;;',
      ].join('\n'),
    );
    expect(problems).toEqual([]);
    expect(questions).toEqual([{ question: 'Eins?', answers: ['a', 'b', 'c'] }]);
    expect(parseQuestions('Question,Right,Wrong,Wrong\nOne?,a,b,c').questions).toHaveLength(1);
  });

  it('understands the quotes of a spreadsheet', () => {
    const { questions, problems } = parseQuestions(
      [
        '"Red, yellow or blue?",Red,Yellow,Blue',
        '"Who sang ""Last Christmas""?","Wham!", ABBA ,Queen',
        '"Silent Night" comes from which country?,Austria,Germany,Sweden',
        'Who wrote "Faust"?,Goethe,Schiller,Heine',
      ].join('\n'),
    );
    expect(problems).toEqual([]);
    expect(questions.map((entry) => entry.question)).toEqual([
      'Red, yellow or blue?',
      'Who sang "Last Christmas"?',
      '"Silent Night" comes from which country?',
      'Who wrote "Faust"?',
    ]);
    expect(questions[1]?.answers).toEqual(['Wham!', 'ABBA', 'Queen']);
  });

  it('names the line of everything it cannot use, and then uses nothing of it', () => {
    const long = 'x'.repeat(LIMITS.maxQuestionLength);
    const answer = 'y'.repeat(LIMITS.maxAnswerLength);
    const { problems } = parseQuestions(
      [
        `${long};${answer};b;c`,
        'Nur eine Frage?',
        'Zwei Antworten?;a;b',
        '',
        'Fünf Felder?;a;b;c;d',
        'Leere Antwort?;a;;c',
        `${long}x;a;b;c`,
        `Lang?;${answer}y;b;c`,
        'Gleich?;Oma;Opa;oma',
      ].join('\n'),
    );
    expect(problems).toEqual([
      { kind: 'columns', line: 2, found: 1 },
      { kind: 'columns', line: 3, found: 3 },
      { kind: 'columns', line: 5, found: 5 },
      { kind: 'columns', line: 6, found: 4 },
      { kind: 'questionLength', line: 7 },
      { kind: 'answerLength', line: 8 },
      { kind: 'sameAnswers', line: 9 },
    ]);
  });

  it('refuses a file without questions and one with too many', () => {
    for (const text of ['', '\n\n', '# only a note', 'Frage;Richtig;Falsch;Falsch']) {
      expect(parseQuestions(text)).toEqual({ questions: [], problems: [{ kind: 'empty' }] });
    }
    const line = (n: number): string => `Frage ${n}?;a;b;c`;
    const full = Array.from({ length: LIMITS.maxQuestions }, (_, n) => line(n)).join('\n');
    expect(parseQuestions(full).problems).toEqual([]);
    expect(parseQuestions(`${full}\n${line(-1)}`).problems).toEqual([{ kind: 'tooMany' }]);
  });

  it('produces only what the server accepts', () => {
    const { questions } = parseQuestions(
      'Tab\u0007 und \u200Bmehr\u00A0Platz?;  a\u0000 ;b;c\n<b>Fett?</b>;<i>ja</i>;nein;vielleicht',
    );
    expect(questions[0]).toEqual({ question: 'Tab und mehr Platz?', answers: ['a', 'b', 'c'] });
    expect(questions[1]?.question).toBe('<b>Fett?</b>');
    expect(parse(QuestionsSchema, { version: 1, questions })).toEqual({ version: 1, questions });
  });
});

describe('the encoding of a file', () => {
  it('is UTF-8 with or without a mark at the start', () => {
    expect(decodeFile(utf8('Käse?;ä;ö;ü'))).toBe('Käse?;ä;ö;ü');
    expect(decodeFile(bytes(0xef, 0xbb, 0xbf, ...utf8('Käse?')))).toBe('Käse?');
    expect(decodeFile(bytes())).toBe('');
  });

  it('may be the old code page of Windows or the "Unicode text" of a spreadsheet', () => {
    // "Käse?" as Excel on Windows saves a CSV
    expect(decodeFile(bytes(0x4b, 0xe4, 0x73, 0x65, 0x3f))).toBe('Käse?');
    expect(decodeFile(bytes(0xff, 0xfe, 0x4b, 0x00, 0xe4, 0x00, 0x09, 0x00))).toBe('Kä\t');
    expect(decodeFile(bytes(0xfe, 0xff, 0x00, 0x4b, 0x00, 0xe4))).toBe('Kä');
  });

  it('is unknown for a file that is not text, a workbook for example', () => {
    expect(decodeFile(bytes(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x06, 0x00))).toBeNull();
  });
});

describe('the templates', () => {
  it('can be uploaded as they are', () => {
    for (const template of [german, english]) {
      const { questions, problems } = parseQuestions(template);
      expect(problems).toEqual([]);
      expect(questions).toHaveLength(4);
    }
  });

  it('use the separator a spreadsheet in that language expects', () => {
    expect(german.split('\n')[0]).toContain(';');
    expect(english.split('\n')[0]).toContain(',');
  });
});

/** Reads and writes data/config.json, data/settings.json and data/questions.json. */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  ConfigSchema,
  QuestionsSchema,
  SettingsSchema,
  parse,
  type Config,
  type ConfigInput,
  type CustomQuestion,
  type Language,
  type Questions,
} from '../src/shared/schema.js';
import { SerialQueue, writeFileAtomic } from './files.js';
import { HttpError } from './http.js';

async function writeJson(dataDir: string, file: string, content: unknown): Promise<void> {
  await mkdir(dataDir, { recursive: true });
  await writeFileAtomic(file, JSON.stringify(content, null, 2) + '\n');
}

export class ConfigStore {
  private current: Config | null = null;
  private readonly queue = new SerialQueue();
  private readonly file: string;

  constructor(private readonly dataDir: string) {
    this.file = join(dataDir, 'config.json');
  }

  /**
   * Loads the configuration. A broken file is kept under another name and
   * the app starts with the first-run setup instead of overwriting it.
   * A file that is there but cannot be read stops the start: the setup
   * would otherwise save over it.
   */
  async load(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    let text: string;
    try {
      text = await readFile(this.file, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      this.current = null;
      return;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      raw = undefined;
    }
    const config = parse(ConfigSchema, raw);
    if (config) {
      this.current = config;
      return;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    await rename(this.file, join(this.dataDir, `config.broken-${stamp}.json`));
    console.warn('config.json was not valid and has been set aside, starting with the setup');
    this.current = null;
  }

  get(): Config | null {
    return this.current;
  }

  /**
   * Runs one change after the other. The function gets the current
   * configuration and returns the new one (null deletes it). If it throws,
   * nothing changes.
   */
  update(change: (current: Config | null) => Config | null): Promise<void> {
    return this.queue.run(async () => {
      const config = change(this.current);
      if (config === null) await rm(this.file, { force: true });
      else await writeJson(this.dataDir, this.file, config);
      this.current = config;
    });
  }
}

/**
 * The language of the interface, kept apart from the people in
 * data/settings.json: it also applies before anybody is entered and
 * survives "reset everything".
 */
export class SettingsStore {
  private current: Language | null = null;
  private readonly queue = new SerialQueue();
  private readonly file: string;

  constructor(private readonly dataDir: string) {
    this.file = join(dataDir, 'settings.json');
  }

  /** A missing or broken file simply means that nobody has chosen yet. */
  async load(): Promise<void> {
    try {
      const raw: unknown = JSON.parse(await readFile(this.file, 'utf8'));
      this.current = parse(SettingsSchema, raw)?.language ?? null;
    } catch {
      this.current = null;
    }
  }

  get language(): Language | null {
    return this.current;
  }

  setLanguage(language: Language): Promise<void> {
    return this.queue.run(async () => {
      await writeJson(this.dataDir, this.file, { language });
      this.current = language;
    });
  }
}

/**
 * The party's own quiz questions in data/questions.json. Without the file
 * the built-in questions are asked.
 */
export class QuestionStore {
  private current: readonly CustomQuestion[] = [];
  private readonly queue = new SerialQueue();
  private readonly file: string;

  constructor(private readonly dataDir: string) {
    this.file = join(dataDir, 'questions.json');
  }

  /** A missing or broken file simply means that there are no own questions. */
  async load(): Promise<void> {
    try {
      const raw: unknown = JSON.parse(await readFile(this.file, 'utf8'));
      this.current = parse(QuestionsSchema, raw)?.questions ?? [];
    } catch {
      this.current = [];
    }
  }

  get(): readonly CustomQuestion[] {
    return this.current;
  }

  set(questions: Questions): Promise<void> {
    return this.queue.run(async () => {
      await writeJson(this.dataDir, this.file, questions);
      this.current = questions.questions;
    });
  }

  clear(): Promise<void> {
    return this.queue.run(async () => {
      await rm(this.file, { force: true });
      this.current = [];
    });
  }
}

/**
 * Turns the body of PUT /api/config into the new configuration.
 * Ids are created here, never taken from the client, and a person can only
 * keep photos that already belong to them.
 */
export function applyConfigInput(
  current: Config | null,
  input: ConfigInput,
): { config: Config; removedPhotos: string[] } {
  const known = new Map((current?.players ?? []).map((player) => [player.id, player]));

  const players = input.players.map((entry) => {
    if (entry.id === undefined) {
      if (entry.photos.length > 0) throw new HttpError(400, 'unknown-photo');
      return { id: randomUUID(), name: entry.name, gifts: entry.gifts, photos: [] };
    }
    const existing = known.get(entry.id);
    if (!existing) throw new HttpError(400, 'unknown-player');
    if (!entry.photos.every((photo) => existing.photos.includes(photo))) {
      throw new HttpError(400, 'unknown-photo');
    }
    return { id: entry.id, name: entry.name, gifts: entry.gifts, photos: entry.photos };
  });

  const config = parse(ConfigSchema, { version: 1, players });
  if (!config) throw new HttpError(400, 'invalid-config');

  const kept = new Set(config.players.flatMap((player) => player.photos));
  const removedPhotos = (current?.players ?? [])
    .flatMap((player) => player.photos)
    .filter((photo) => !kept.has(photo));
  return { config, removedPhotos };
}

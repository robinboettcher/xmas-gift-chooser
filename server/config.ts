/** Reads and writes data/config.json. */
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ConfigSchema, parse, type Config, type ConfigInput } from '../src/shared/schema.js';
import { HttpError } from './http.js';

export class ConfigStore {
  private current: Config | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly file: string;

  constructor(private readonly dataDir: string) {
    this.file = join(dataDir, 'config.json');
  }

  /**
   * Loads the configuration. A broken file is kept under another name and
   * the app starts with the first-run setup instead of overwriting it.
   */
  async load(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    let text: string;
    try {
      text = await readFile(this.file, 'utf8');
    } catch {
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
   * configuration and returns the new one (null deletes it).
   */
  update<T>(change: (current: Config | null) => Promise<{ config: Config | null; result: T }>) {
    const run = this.queue.then(async () => {
      const { config, result } = await change(this.current);
      if (config === null) await rm(this.file, { force: true });
      else await this.write(config);
      this.current = config;
      return result;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Writes to a temporary file first and renames it, so the file is never half written. */
  private async write(config: Config): Promise<void> {
    await mkdir(this.dataDir, { recursive: true });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    await writeFile(temporary, JSON.stringify(config, null, 2) + '\n', 'utf8');
    try {
      await rename(temporary, this.file);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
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

/** Photo uploads: check the content, re-encode, store, delete. */
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { LIMITS, PHOTO_FILE_PATTERN } from '../src/shared/schema.js';
import { HttpError } from './http.js';

/** Upper bound for the decoded size of an upload (width x height). */
const MAX_INPUT_PIXELS = 40_000_000;

export type ImageType = 'jpeg' | 'png' | 'webp';

/** Detects the image type from the file content, not from a name or header. */
export function sniffImageType(data: Buffer): ImageType | null {
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return 'jpeg';
  if (
    data.length >= 8 &&
    data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).toString('latin1') === 'RIFF' &&
    data.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

/**
 * Decodes the upload and encodes it again as a JPEG of at most 1200 x 1200.
 * Only the new image is stored. It carries no metadata (EXIF, GPS, ICC, XMP).
 */
export async function reencode(data: Buffer): Promise<Buffer> {
  if (!sniffImageType(data)) throw new HttpError(415, 'unsupported-image');
  try {
    return await sharp(data, {
      limitInputPixels: MAX_INPUT_PIXELS,
      failOn: 'error',
      animated: false,
    })
      .rotate() // apply the EXIF orientation before the metadata is dropped
      .resize({
        width: LIMITS.photoEdge,
        height: LIMITS.photoEdge,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .flatten({ background: '#0a1226' })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new HttpError(400, 'invalid-image');
  }
}

export class PhotoStore {
  readonly dir: string;

  constructor(dataDir: string) {
    this.dir = join(dataDir, 'photos');
  }

  async init(): Promise<void> {
    await mkdir(this.dir, { recursive: true });
  }

  /** Stores an already re-encoded image under a new random name. */
  async save(jpeg: Buffer): Promise<string> {
    await this.init();
    const file = `${randomUUID()}.jpg`;
    const temporary = join(this.dir, `${file}.tmp`);
    await writeFile(temporary, jpeg);
    await rename(temporary, join(this.dir, file));
    return file;
  }

  /** Path of a stored photo, or null if the name is not one of ours. */
  private pathOf(file: string): string | null {
    return PHOTO_FILE_PATTERN.test(file) ? join(this.dir, file) : null;
  }

  async open(file: string): Promise<{ size: number; stream: () => NodeJS.ReadableStream } | null> {
    const path = this.pathOf(file);
    if (path === null) return null;
    try {
      const info = await stat(path);
      if (!info.isFile()) return null;
      return { size: info.size, stream: () => createReadStream(path) };
    } catch {
      return null;
    }
  }

  async remove(files: readonly string[]): Promise<void> {
    await Promise.all(
      files.map(async (file) => {
        const path = this.pathOf(file);
        if (path !== null) await rm(path, { force: true });
      }),
    );
  }

  /** Deletes every stored photo. */
  async clear(): Promise<void> {
    let entries: string[];
    try {
      entries = await readdir(this.dir);
    } catch {
      return;
    }
    await Promise.all(entries.map((entry) => rm(join(this.dir, entry), { force: true })));
  }
}

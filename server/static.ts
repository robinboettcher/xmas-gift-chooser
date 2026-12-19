/** Serves the built app. The file list is read once at start. */
import { createReadStream } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};

interface Entry {
  path: string;
  size: number;
  type: string;
  immutable: boolean;
}

async function walk(dir: string, prefix: string, files: Map<string, Entry>): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const path = join(dir, entry.name);
    const url = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      await walk(path, url, files);
    } else if (entry.isFile()) {
      const type = TYPES[extname(entry.name).toLowerCase()];
      if (type === undefined) continue;
      const info = await stat(path);
      // Vite puts a content hash into every name below /assets
      files.set(url, { path, size: info.size, type, immutable: url.startsWith('/assets/') });
    }
  }
}

export class StaticFiles {
  private readonly files = new Map<string, Entry>();

  /** Requests can only ever reach files found here, whatever the URL looks like. */
  async load(dir: string): Promise<void> {
    this.files.clear();
    try {
      await walk(dir, '', this.files);
    } catch {
      console.warn(`no built app found in ${dir}, run "npm run build" first`);
    }
    const index = this.files.get('/index.html');
    if (index) this.files.set('/', index);
    const remote = this.files.get('/remote.html');
    if (remote) this.files.set('/remote', remote);
  }

  /** Returns false if there is no such file. */
  serve(req: IncomingMessage, res: ServerResponse, pathname: string): boolean {
    const entry = this.files.get(pathname);
    if (!entry) return false;
    res.writeHead(200, {
      'Content-Type': entry.type,
      'Content-Length': entry.size,
      'Cache-Control': entry.immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(entry.path).pipe(res);
    return true;
  }
}

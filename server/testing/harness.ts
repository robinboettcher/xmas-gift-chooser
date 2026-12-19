/** Starts the real server on a free port with temporary folders. Tests only. */
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { WebSocket } from 'ws';
import { createApp, type App, type AppOptions } from '../app.js';

export interface Reply {
  status: number;
  headers: IncomingHttpHeaders;
  body: Buffer;
  json: () => unknown;
}

export interface RequestOptions {
  headers?: Record<string, string>;
  body?: Buffer | string | object;
  /** set to null to send no Origin header */
  origin?: string | null;
  host?: string;
}

export interface Harness {
  app: App;
  port: number;
  origin: string;
  dataDir: string;
  staticDir: string;
  request(method: string, path: string, options?: RequestOptions): Promise<Reply>;
  connect(role: string, options?: { origin?: string; headers?: Record<string, string> }): WebSocket;
  restart(): Promise<void>;
  stop(): Promise<void>;
}

export async function startServer(options: Partial<AppOptions> = {}): Promise<Harness> {
  const root = await mkdtemp(join(tmpdir(), 'xgc-test-'));
  const dataDir = join(root, 'data');
  const staticDir = join(root, 'dist');
  await mkdir(join(staticDir, 'assets'), { recursive: true });
  await writeFile(join(staticDir, 'index.html'), '<!doctype html><title>display</title>');
  await writeFile(join(staticDir, 'remote.html'), '<!doctype html><title>remote</title>');
  await writeFile(join(staticDir, 'assets', 'app-abc123.js'), 'console.log("app")');
  await writeFile(join(root, 'secret.txt'), 'outside of the static folder');

  const harness = { dataDir, staticDir } as Harness;

  async function boot(): Promise<void> {
    harness.app = await createApp({ dataDir, staticDir, ...options });
    await new Promise<void>((resolve) => harness.app.server.listen(0, '127.0.0.1', resolve));
    harness.port = (harness.app.server.address() as AddressInfo).port;
    harness.origin = `http://127.0.0.1:${harness.port}`;
  }
  await boot();

  harness.request = (method, path, opts = {}) =>
    new Promise<Reply>((resolve, reject) => {
      const headers: Record<string, string> = { ...opts.headers };
      let payload: Buffer | undefined;
      if (opts.body !== undefined) {
        if (Buffer.isBuffer(opts.body)) payload = opts.body;
        else if (typeof opts.body === 'string') payload = Buffer.from(opts.body);
        else {
          payload = Buffer.from(JSON.stringify(opts.body));
          headers['Content-Type'] ??= 'application/json';
        }
        headers['Content-Length'] = String(payload.length);
      }
      const reading = method === 'GET' || method === 'HEAD';
      if (opts.origin !== null && (opts.origin !== undefined || !reading)) {
        headers['Origin'] = opts.origin ?? harness.origin;
      }
      if (opts.host !== undefined) headers['Host'] = opts.host;
      const req = httpRequest(
        { host: '127.0.0.1', port: harness.port, method, path, headers },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () => {
            const body = Buffer.concat(chunks);
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              body,
              json: () => JSON.parse(body.toString('utf8')) as unknown,
            });
          });
        },
      );
      req.on('error', reject);
      req.end(payload);
    });

  harness.connect = (role, opts = {}) =>
    new WebSocket(`ws://127.0.0.1:${harness.port}/ws?role=${role}`, {
      origin: opts.origin ?? harness.origin,
      headers: opts.headers ?? {},
    });

  harness.restart = async () => {
    await harness.app.close();
    await boot();
  };

  harness.stop = async () => {
    await harness.app.close();
    await rm(root, { recursive: true, force: true });
  };

  return harness;
}

/** Neutral sample people, as the setup would send them. */
export function people(count: number, gifts = 2): { name: string; gifts: number; photos: [] }[] {
  return Array.from({ length: count }, (_, i) => ({ name: `Person ${i + 1}`, gifts, photos: [] }));
}

export async function sampleImage(
  format: 'jpeg' | 'png' | 'webp',
  width = 64,
  height = 48,
): Promise<Buffer> {
  const image = sharp({
    create: { width, height, channels: 3, background: { r: 179, g: 50, b: 63 } },
  });
  if (format === 'png') return image.png().toBuffer();
  if (format === 'webp') return image.webp().toBuffer();
  return image.jpeg().toBuffer();
}

/** Resolves with the next message of a socket, parsed. */
export function nextMessage(socket: WebSocket, timeoutMs = 2000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('no message received')), timeoutMs);
    socket.once('message', (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(String(data)));
    });
  });
}

export function opened(socket: WebSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.once('open', () => resolve());
    socket.once('error', reject);
  });
}

/** Resolves with the HTTP status of a refused WebSocket handshake. */
export function refused(socket: WebSocket): Promise<number> {
  return new Promise((resolve, reject) => {
    socket.once('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
    socket.once('open', () => reject(new Error('handshake was accepted')));
    socket.once('error', () => undefined);
  });
}

export function closed(socket: WebSocket): Promise<number> {
  return new Promise((resolve) => socket.once('close', (code) => resolve(code)));
}

/** Collects all messages of a socket and lets a test wait for a particular one. */
export function inbox(socket: WebSocket) {
  const messages: Record<string, unknown>[] = [];
  const waiting: (() => void)[] = [];
  socket.on('message', (data) => {
    messages.push(JSON.parse(String(data)) as Record<string, unknown>);
    waiting.splice(0).forEach((notify) => notify());
  });
  return {
    messages,
    async waitFor(
      match: (message: Record<string, unknown>) => boolean,
      timeoutMs = 2000,
    ): Promise<Record<string, unknown>> {
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        const found = messages.find(match);
        if (found) return found;
        const left = deadline - Date.now();
        if (left <= 0) throw new Error('expected message did not arrive');
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, left);
          waiting.push(() => {
            clearTimeout(timer);
            resolve();
          });
        });
      }
    },
  };
}

export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

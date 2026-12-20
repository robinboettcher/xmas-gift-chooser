/** The HTTP server: routing, checks and the API. */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  ConfigInputSchema,
  LIMITS,
  LoginSchema,
  PHOTO_FILE_PATTERN,
  PLAYER_ID_PATTERN,
  RoleSchema,
  SettingsSchema,
  parse,
  type ConfigResponse,
} from '../src/shared/schema.js';
import { Auth } from './auth.js';
import { ConfigStore, SettingsStore, applyConfigInput } from './config.js';
import { HttpError, readBody, readJson, sendEmpty, sendJson } from './http.js';
import { PhotoStore, reencode } from './photos.js';
import { Relay } from './relay.js';
import {
  RateLimiter,
  applySecurityHeaders,
  clientAddress,
  isAllowedHost,
  isSameOrigin,
  normalizePublicHost,
} from './security.js';
import { StaticFiles } from './static.js';

export interface AppOptions {
  /** folder for config.json, settings.json and photos/ */
  dataDir: string;
  /** folder with the built app */
  staticDir: string;
  publicHost?: string | undefined;
  accessPin?: string | undefined;
  /** overrides for tests */
  limits?: Partial<{
    loginsPerMinute: number;
    writesPerMinute: number;
    uploadsPerMinute: number;
    connections: number;
  }>;
}

export interface App {
  server: Server;
  close(): Promise<void>;
}

const MINUTE = 60_000;

/**
 * Splits a request target into path and query without normalising it.
 * "/photos/.." stays exactly that and never turns into another route.
 */
function splitTarget(target: string | undefined): { pathname: string; query: URLSearchParams } {
  if (target === undefined || !target.startsWith('/') || target.startsWith('//')) {
    throw new HttpError(400, 'bad-request');
  }
  const mark = target.indexOf('?');
  return {
    pathname: mark === -1 ? target : target.slice(0, mark),
    query: new URLSearchParams(mark === -1 ? '' : target.slice(mark + 1)),
  };
}

export async function createApp(options: AppOptions): Promise<App> {
  const publicHost = normalizePublicHost(options.publicHost);
  if (options.publicHost?.trim() && publicHost === null) {
    console.warn('PUBLIC_HOST is not a host name or IP address and is ignored');
  }
  const auth = new Auth(options.accessPin);
  const store = new ConfigStore(options.dataDir);
  const settings = new SettingsStore(options.dataDir);
  const photos = new PhotoStore(options.dataDir);
  const files = new StaticFiles();
  const relay = new Relay(options.limits?.connections ?? LIMITS.maxConnections);
  const logins = new RateLimiter(options.limits?.loginsPerMinute ?? 5, MINUTE);
  const writes = new RateLimiter(options.limits?.writesPerMinute ?? 240, MINUTE);
  const uploads = new RateLimiter(options.limits?.uploadsPerMinute ?? 120, MINUTE);

  await store.load();
  await settings.load();
  await photos.init();
  await files.load(options.staticDir);

  const respondConfig = (res: ServerResponse): void => {
    const body: ConfigResponse = { config: store.get(), publicHost, language: settings.language };
    sendJson(res, 200, body);
  };

  /* ---------- API handlers ---------- */

  async function login(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!auth.enabled) throw new HttpError(404, 'not-found');
    if (!logins.take(clientAddress(req))) throw new HttpError(429, 'too-many-attempts');
    const body = parse(LoginSchema, await readJson(req, LIMITS.jsonBodyBytes));
    if (!body || !auth.checkPin(body.pin)) throw new HttpError(401, 'wrong-pin');
    res.setHeader('Set-Cookie', auth.issueCookie());
    sendEmpty(res);
  }

  async function putConfig(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const input = parse(ConfigInputSchema, await readJson(req, LIMITS.jsonBodyBytes));
    if (!input) throw new HttpError(400, 'invalid-config');
    const removed = await store.update(async (current) => {
      const { config, removedPhotos } = applyConfigInput(current, input);
      return { config, result: removedPhotos };
    });
    await photos.remove(removed);
    relay.broadcast({ type: 'configChanged' });
    respondConfig(res);
  }

  /** "Reset everything": deletes the configuration and all photos. */
  async function deleteConfig(res: ServerResponse): Promise<void> {
    await store.update(async () => ({ config: null, result: undefined }));
    await photos.clear();
    relay.broadcast({ type: 'configChanged' });
    sendEmpty(res);
  }

  /** Switches the language of the interface for every device. */
  async function putLanguage(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const input = parse(SettingsSchema, await readJson(req, LIMITS.jsonBodyBytes));
    if (!input) throw new HttpError(400, 'invalid-language');
    await settings.setLanguage(input.language);
    relay.broadcast({ type: 'language', language: input.language });
    sendEmpty(res);
  }

  async function uploadPhoto(
    req: IncomingMessage,
    res: ServerResponse,
    playerId: string,
  ): Promise<void> {
    if (!uploads.take(clientAddress(req))) throw new HttpError(429, 'too-many-requests');
    const player = store.get()?.players.find((p) => p.id === playerId);
    if (!player) throw new HttpError(404, 'unknown-player');
    if (player.photos.length >= LIMITS.maxPhotosPerPlayer) {
      throw new HttpError(409, 'too-many-photos');
    }
    const jpeg = await reencode(await readBody(req, LIMITS.uploadBytes));
    const file = await photos.save(jpeg);
    try {
      await store.update(async (current) => {
        const target = current?.players.find((p) => p.id === playerId);
        if (!current || !target) throw new HttpError(404, 'unknown-player');
        if (target.photos.length >= LIMITS.maxPhotosPerPlayer) {
          throw new HttpError(409, 'too-many-photos');
        }
        const players = current.players.map((p) =>
          p.id === playerId ? { ...p, photos: [...p.photos, file] } : p,
        );
        return { config: { ...current, players }, result: undefined };
      });
    } catch (error) {
      await photos.remove([file]);
      throw error;
    }
    relay.broadcast({ type: 'configChanged' });
    sendJson(res, 201, { file });
  }

  async function deletePhoto(res: ServerResponse, file: string): Promise<void> {
    await store.update(async (current) => {
      if (!current || !current.players.some((p) => p.photos.includes(file))) {
        throw new HttpError(404, 'not-found');
      }
      const players = current.players.map((p) => ({
        ...p,
        photos: p.photos.filter((photo) => photo !== file),
      }));
      return { config: { ...current, players }, result: undefined };
    });
    await photos.remove([file]);
    relay.broadcast({ type: 'configChanged' });
    sendEmpty(res);
  }

  async function sendPhoto(req: IncomingMessage, res: ServerResponse, file: string): Promise<void> {
    const photo = await photos.open(file);
    if (!photo) throw new HttpError(404, 'not-found');
    res.writeHead(200, {
      'Content-Type': 'image/jpeg',
      'Content-Length': photo.size,
      // names are random and never reused
      'Cache-Control': 'private, max-age=31536000, immutable',
    });
    if (req.method === 'HEAD') res.end();
    else photo.stream().pipe(res);
  }

  /* ---------- routing ---------- */

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isAllowedHost(req.headers.host, publicHost)) throw new HttpError(403, 'forbidden-host');

    const method = req.method ?? 'GET';
    const reading = method === 'GET' || method === 'HEAD';
    const { pathname } = splitTarget(req.url);

    if (pathname === '/healthz' && reading) {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end('ok');
      return;
    }

    if (!reading) {
      if (!isSameOrigin(req)) throw new HttpError(403, 'forbidden-origin');
      if (!writes.take(clientAddress(req))) throw new HttpError(429, 'too-many-requests');
    }

    const isApi = pathname.startsWith('/api/');
    const isPhoto = pathname.startsWith('/photos/');

    if (pathname === '/api/login') {
      if (method !== 'POST') throw new HttpError(405, 'method-not-allowed');
      return login(req, res);
    }

    if ((isApi || isPhoto) && !auth.isAuthorized(req)) throw new HttpError(401, 'pin-required');

    if (pathname === '/api/config') {
      if (reading) return respondConfig(res);
      if (method === 'PUT') return putConfig(req, res);
      if (method === 'DELETE') return deleteConfig(res);
      throw new HttpError(405, 'method-not-allowed');
    }

    if (pathname === '/api/language') {
      if (method !== 'PUT') throw new HttpError(405, 'method-not-allowed');
      return putLanguage(req, res);
    }

    const upload = /^\/api\/players\/([^/]+)\/photos$/.exec(pathname);
    if (upload) {
      if (method !== 'POST') throw new HttpError(405, 'method-not-allowed');
      const playerId = upload[1] ?? '';
      // strict pattern: nothing but a server generated id gets through
      if (!PLAYER_ID_PATTERN.test(playerId)) throw new HttpError(400, 'invalid-id');
      return uploadPhoto(req, res, playerId);
    }

    const apiPhoto = /^\/api\/photos\/([^/]+)$/.exec(pathname);
    if (apiPhoto) {
      if (method !== 'DELETE') throw new HttpError(405, 'method-not-allowed');
      const file = apiPhoto[1] ?? '';
      if (!PHOTO_FILE_PATTERN.test(file)) throw new HttpError(400, 'invalid-file');
      return deletePhoto(res, file);
    }

    if (isPhoto) {
      if (!reading) throw new HttpError(405, 'method-not-allowed');
      const file = pathname.slice('/photos/'.length);
      if (!PHOTO_FILE_PATTERN.test(file)) throw new HttpError(400, 'invalid-file');
      return sendPhoto(req, res, file);
    }

    if (isApi) throw new HttpError(404, 'not-found');
    if (!reading) throw new HttpError(405, 'method-not-allowed');
    if (!files.serve(req, res, pathname)) throw new HttpError(404, 'not-found');
  }

  const server = createServer((req, res) => {
    applySecurityHeaders(res);
    route(req, res).catch((error: unknown) => {
      const status = error instanceof HttpError ? error.status : 500;
      const code = error instanceof HttpError ? error.code : 'server-error';
      // no names and no request contents in the log
      if (status === 500)
        console.error('request failed:', error instanceof Error ? error.name : '');
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (!req.complete) {
        // the body was not read to the end: do not reuse this connection
        res.setHeader('Connection', 'close');
        res.on('finish', () => req.destroy());
      }
      sendJson(res, status, { error: code });
    });
  });

  function reject(socket: Duplex, status: number, reason: string): void {
    socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
  }

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on('error', () => socket.destroy());
    let target: { pathname: string; query: URLSearchParams };
    try {
      target = splitTarget(req.url);
    } catch {
      return reject(socket, 400, 'Bad Request');
    }
    if (target.pathname !== '/ws') return reject(socket, 404, 'Not Found');
    if (!isAllowedHost(req.headers.host, publicHost)) return reject(socket, 403, 'Forbidden');
    if (!isSameOrigin(req)) return reject(socket, 403, 'Forbidden');
    if (!auth.isAuthorized(req)) return reject(socket, 401, 'Unauthorized');
    const role = parse(RoleSchema, target.query.get('role'));
    if (!role) return reject(socket, 400, 'Bad Request');
    if (!relay.hasCapacity) return reject(socket, 503, 'Service Unavailable');
    relay.accept(req, socket, head, role);
  });

  return {
    server,
    close: () =>
      new Promise<void>((resolve) => {
        relay.close();
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Config, ConfigResponse } from '../src/shared/schema.js';
import { createApp } from './app.js';
import { CONTENT_SECURITY_POLICY } from './security.js';
import { people, sampleImage, startServer, type Harness } from './testing/harness.js';

let server: Harness;
beforeEach(async () => {
  server = await startServer();
});
afterEach(async () => {
  await server.stop();
});

async function saveConfig(players: object[]): Promise<Config> {
  const reply = await server.request('PUT', '/api/config', { body: { version: 1, players } });
  expect(reply.status).toBe(200);
  const config = (reply.json() as ConfigResponse).config;
  if (!config) throw new Error('no config returned');
  return config;
}

async function currentConfig(): Promise<Config | null> {
  return ((await server.request('GET', '/api/config')).json() as ConfigResponse).config;
}

async function upload(playerId: string, body: Buffer, type = 'image/jpeg') {
  return server.request('POST', `/api/players/${playerId}/photos`, {
    body,
    headers: { 'Content-Type': type },
  });
}

describe('security headers', () => {
  it('are set on pages, API replies, photos and errors', async () => {
    const [first] = (await saveConfig(people(2))).players;
    const photo = (await upload(first!.id, await sampleImage('jpeg'))).json() as { file: string };
    const paths = ['/', '/remote', '/api/config', `/photos/${photo.file}`, '/nothing-here'];
    for (const path of paths) {
      const { headers } = await server.request('GET', path);
      expect(headers['content-security-policy']).toBe(CONTENT_SECURITY_POLICY);
      expect(headers['x-content-type-options']).toBe('nosniff');
      expect(headers['referrer-policy']).toBe('no-referrer');
      expect(headers['cross-origin-opener-policy']).toBe('same-origin');
      expect(headers['permissions-policy']).toBe('camera=(), microphone=(), geolocation=()');
      expect(Object.keys(headers).filter((h) => h.startsWith('access-control-'))).toEqual([]);
    }
  });

  it('use a strict policy without inline scripts and eval', () => {
    expect(CONTENT_SECURITY_POLICY).toBe(
      "default-src 'self'; img-src 'self' blob: data:; connect-src 'self'; " +
        "frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    expect(CONTENT_SECURITY_POLICY).not.toContain('unsafe');
  });

  it('do not answer CORS preflights', async () => {
    const reply = await server.request('OPTIONS', '/api/config', {
      origin: 'http://evil.example',
      headers: { 'Access-Control-Request-Method': 'PUT' },
    });
    expect(reply.status).toBe(403);
    expect(Object.keys(reply.headers).filter((h) => h.startsWith('access-control-'))).toEqual([]);
  });
});

describe('host and origin checks', () => {
  it('rejects requests for a foreign host name (DNS rebinding)', async () => {
    for (const path of ['/', '/api/config', '/healthz']) {
      expect((await server.request('GET', path, { host: 'evil.example:8080' })).status).toBe(403);
    }
    expect((await server.request('GET', '/api/config', { host: 'localhost:8080' })).status).toBe(
      200,
    );
  });

  it('accepts PUBLIC_HOST as host name', async () => {
    const named = await startServer({ publicHost: 'my-laptop.local' });
    try {
      const host = `my-laptop.local:${named.port}`;
      expect((await named.request('GET', '/api/config', { host })).status).toBe(200);
      const body = (await named.request('GET', '/api/config')).json() as ConfigResponse;
      expect(body.publicHost).toBe('my-laptop.local');
      const write = await named.request('PUT', '/api/config', {
        host,
        origin: `http://${host}`,
        body: { version: 1, players: people(2) },
      });
      expect(write.status).toBe(200);
    } finally {
      await named.stop();
    }
  });

  it('rejects writing requests from a foreign or missing origin', async () => {
    const body = { version: 1, players: people(2) };
    for (const origin of ['http://evil.example', 'null', `http://127.0.0.1:1`, null]) {
      expect((await server.request('PUT', '/api/config', { body, origin })).status).toBe(403);
      expect((await server.request('DELETE', '/api/config', { origin })).status).toBe(403);
    }
    expect(await currentConfig()).toBeNull();
    expect((await server.request('PUT', '/api/config', { body })).status).toBe(200);
  });
});

describe('configuration', () => {
  it('starts without a configuration', async () => {
    const reply = await server.request('GET', '/api/config');
    expect(reply.status).toBe(200);
    expect(reply.json()).toEqual({ config: null, publicHost: null, language: null, questions: [] });
  });

  it('stores people and creates the ids on the server', async () => {
    const config = await saveConfig(people(3, 4));
    expect(config.players.map((p) => p.name)).toEqual(['Person 1', 'Person 2', 'Person 3']);
    for (const player of config.players) {
      expect(player.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(player.gifts).toBe(4);
    }
    expect(new Set(config.players.map((p) => p.id)).size).toBe(3);
    expect(await currentConfig()).toEqual(config);
  });

  it('keeps ids of known people and refuses ids made up by the client', async () => {
    const config = await saveConfig(people(2));
    const renamed = config.players.map((p) => ({ ...p, name: `${p.name} neu` }));
    expect((await saveConfig(renamed)).players.map((p) => p.id)).toEqual(
      config.players.map((p) => p.id),
    );
    const made = [...people(2), { ...people(1)[0], id: '11111111-2222-4333-8444-555555555555' }];
    const reply = await server.request('PUT', '/api/config', {
      body: { version: 1, players: made },
    });
    expect(reply.status).toBe(400);
  });

  it('stores a name with markup as plain text', async () => {
    const name = '<img src=x onerror=alert(1)>';
    const config = await saveConfig([{ name, gifts: 1, photos: [] }, ...people(1)]);
    expect(config.players[0]?.name).toBe(name);
    const stored = JSON.parse(
      await readFile(join(server.dataDir, 'config.json'), 'utf8'),
    ) as Config;
    expect(stored.players[0]?.name).toBe(name);
  });

  it('rejects invalid input', async () => {
    const ok = people(2);
    const invalid: unknown[] = [
      { version: 1, players: people(1) },
      { version: 1, players: people(11) },
      { version: 2, players: ok },
      { version: 1, players: ok, extra: true },
      { version: 1, players: [{ ...ok[0], gifts: 0 }, ok[1]] },
      { version: 1, players: [{ ...ok[0], gifts: 13 }, ok[1]] },
      { version: 1, players: [{ ...ok[0], gifts: 1.5 }, ok[1]] },
      { version: 1, players: [{ ...ok[0], gifts: '3' }, ok[1]] },
      { version: 1, players: [{ ...ok[0], name: '' }, ok[1]] },
      { version: 1, players: [{ ...ok[0], name: '   ' }, ok[1]] },
      { version: 1, players: [{ ...ok[0], name: 'x'.repeat(31) }, ok[1]] },
      { version: 1, players: [{ ...ok[0], name: 'a\nb' }, ok[1]] },
      { version: 1, players: [{ ...ok[0], admin: true }, ok[1]] },
      { version: 1, players: [{ ...ok[0], id: '../../etc/passwd' }, ok[1]] },
      { version: 1, players: [{ ...ok[0], photos: ['../../etc/passwd'] }, ok[1]] },
      { version: 1, players: 'nobody' },
      { version: 1 },
      [],
      null,
      'text',
    ];
    for (const body of invalid) {
      const reply = await server.request('PUT', '/api/config', {
        body: JSON.stringify(body),
        headers: { 'Content-Type': 'application/json' },
      });
      expect(reply.status, JSON.stringify(body)).toBe(400);
    }
    expect(await currentConfig()).toBeNull();
  });

  it('rejects broken JSON, other content types and bodies over 64 KB', async () => {
    const json = { 'Content-Type': 'application/json' };
    expect(
      (await server.request('PUT', '/api/config', { body: '{"version":', headers: json })).status,
    ).toBe(400);
    const form = { 'Content-Type': 'application/x-www-form-urlencoded' };
    expect(
      (await server.request('PUT', '/api/config', { body: 'a=b', headers: form })).status,
    ).toBe(415);
    const big = JSON.stringify({ version: 1, players: people(2), pad: 'x'.repeat(70_000) });
    expect((await server.request('PUT', '/api/config', { body: big, headers: json })).status).toBe(
      413,
    );
    expect(await currentConfig()).toBeNull();
  });

  it('survives a restart', async () => {
    const config = await saveConfig(people(4, 3));
    await server.restart();
    expect(await currentConfig()).toEqual(config);
  });

  it('sets a broken file aside instead of overwriting it', async () => {
    await writeFile(join(server.dataDir, 'config.json'), '{"version":1,"players":[{"na');
    await server.restart();
    expect(await currentConfig()).toBeNull();
    const kept = (await readdir(server.dataDir)).filter((f) => f.startsWith('config.broken-'));
    expect(kept).toHaveLength(1);
    expect(await readFile(join(server.dataDir, kept[0]!), 'utf8')).toContain('"na');
  });

  it('does not start over a file it cannot read, so the setup never replaces it', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'xgc-test-'));
    try {
      // a folder in place of the file: there, but not readable as one
      await mkdir(join(dataDir, 'config.json'));
      await expect(createApp({ dataDir, staticDir: server.staticDir })).rejects.toThrow();
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it('writes atomically and leaves no temporary files behind', async () => {
    await saveConfig(people(2));
    await saveConfig(people(3));
    expect((await readdir(server.dataDir)).sort()).toEqual(['config.json', 'photos']);
  });

  it('limits writing requests per client', async () => {
    const limited = await startServer({ limits: { writesPerMinute: 3 } });
    try {
      const body = { version: 1, players: people(2) };
      const statuses = [];
      for (let i = 0; i < 5; i++) {
        statuses.push((await limited.request('PUT', '/api/config', { body })).status);
      }
      expect(statuses).toEqual([200, 200, 200, 429, 429]);
    } finally {
      await limited.stop();
    }
  });

  it('answers unknown API paths and methods with errors', async () => {
    expect((await server.request('GET', '/api/nothing')).status).toBe(404);
    expect((await server.request('POST', '/api/config', { body: {} })).status).toBe(405);
    expect((await server.request('POST', '/api/login', { body: { pin: '1' } })).status).toBe(404);
    expect((await server.request('POST', '/', { body: {} })).status).toBe(405);
  });
});

describe('photos', () => {
  let playerId: string;
  beforeEach(async () => {
    playerId = (await saveConfig(people(2))).players[0]!.id;
  });

  const storedPhotos = () => readdir(join(server.dataDir, 'photos'));

  it('accepts JPEG, PNG and WebP and stores a JPEG', async () => {
    for (const format of ['jpeg', 'png', 'webp'] as const) {
      // the declared type is irrelevant, only the content counts
      const reply = await upload(playerId, await sampleImage(format), 'application/octet-stream');
      expect(reply.status).toBe(201);
      const { file } = reply.json() as { file: string };
      expect(file).toMatch(/^[0-9a-f-]{36}\.jpg$/);
      const meta = await sharp(join(server.dataDir, 'photos', file)).metadata();
      expect(meta.format).toBe('jpeg');
    }
    expect((await currentConfig())?.players[0]?.photos).toHaveLength(3);
    expect(await storedPhotos()).toHaveLength(3);
  });

  it('serves photos as image/jpeg with nosniff', async () => {
    const { file } = (await upload(playerId, await sampleImage('png'))).json() as { file: string };
    const reply = await server.request('GET', `/photos/${file}`);
    expect(reply.status).toBe(200);
    expect(reply.headers['content-type']).toBe('image/jpeg');
    expect(reply.headers['x-content-type-options']).toBe('nosniff');
    expect(reply.body.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  });

  it('shrinks large images to at most 1200 x 1200', async () => {
    const { file } = (await upload(playerId, await sampleImage('jpeg', 3000, 2000))).json() as {
      file: string;
    };
    const meta = await sharp(join(server.dataDir, 'photos', file)).metadata();
    expect(meta.width).toBe(1200);
    expect(meta.height).toBe(800);
  });

  it('removes all metadata, including GPS coordinates', async () => {
    const withGps = await sharp({
      create: { width: 80, height: 60, channels: 3, background: '#1f6b52' },
    })
      .withExif({
        IFD0: { Make: 'Test Camera', Artist: 'Somebody' },
        IFD3: {
          GPSLatitudeRef: 'N',
          GPSLatitude: '51/1 30/1 0/1',
          GPSLongitudeRef: 'E',
          GPSLongitude: '7/1 28/1 0/1',
        },
      })
      .withIccProfile('p3')
      .jpeg()
      .toBuffer();
    const before = await sharp(withGps).metadata();
    expect(before.exif).toBeDefined();
    expect(withGps.includes('Test Camera')).toBe(true);

    const { file } = (await upload(playerId, withGps)).json() as { file: string };
    const stored = await readFile(join(server.dataDir, 'photos', file));
    const after = await sharp(stored).metadata();
    expect(after.exif).toBeUndefined();
    expect(after.icc).toBeUndefined();
    expect(after.xmp).toBeUndefined();
    expect(after.iptc).toBeUndefined();
    expect(stored.includes('Test Camera')).toBe(false);
    expect(stored.includes('Exif')).toBe(false);
    expect(stored.includes('GPS')).toBe(false);
  });

  it('rejects files that are not images, whatever they claim to be', async () => {
    const fakes = [
      Buffer.from('#!/bin/sh\necho "renamed to photo.jpg"\n'),
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      Buffer.from('GIF89a' + 'x'.repeat(100)),
      Buffer.from('%PDF-1.7 not an image'),
      Buffer.alloc(0),
    ];
    for (const fake of fakes) {
      expect((await upload(playerId, fake, 'image/jpeg')).status).toBe(415);
    }
    // right first bytes, but no image behind them
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]);
    expect((await upload(playerId, broken)).status).toBe(400);
    expect(await storedPhotos()).toEqual([]);
    expect((await currentConfig())?.players[0]?.photos).toEqual([]);
  });

  it('rejects uploads over 5 MB', async () => {
    const tooBig = Buffer.concat([await sampleImage('jpeg'), Buffer.alloc(5 * 1024 * 1024)]);
    expect((await upload(playerId, tooBig)).status).toBe(413);
    expect(await storedPhotos()).toEqual([]);
  });

  it('rejects images with an excessive number of pixels', async () => {
    // tiny as a file, 49 megapixels when decoded
    const bomb = await sampleImage('png', 7000, 7000);
    expect(bomb.length).toBeLessThan(5 * 1024 * 1024);
    expect((await upload(playerId, bomb)).status).toBe(400);
    expect(await storedPhotos()).toEqual([]);
  });

  it('rejects unknown people and path tricks instead of ids', async () => {
    const image = await sampleImage('jpeg');
    expect((await upload('11111111-2222-4333-8444-555555555555', image)).status).toBe(404);
    for (const id of ['..%2F..%2Fetc%2Fpasswd', '..', 'abc', '%2e%2e', `${playerId}%00`]) {
      expect((await upload(id, image)).status).toBe(400);
    }
    expect((await upload('../../etc/passwd', image)).status).toBe(404);
    expect(await storedPhotos()).toEqual([]);
  });

  it('never serves anything outside of the photo folder', async () => {
    const paths = [
      '/photos/..%2F..%2Fetc%2Fpasswd',
      '/photos/..%2Fconfig.json',
      '/photos/%2e%2e%2fconfig.json',
      '/photos/config.json',
      '/photos/..',
      '/photos/',
    ];
    for (const path of paths) {
      const reply = await server.request('GET', path);
      expect([400, 404], path).toContain(reply.status);
      expect(reply.body.toString()).not.toContain('Person');
    }
    expect((await server.request('GET', '/photos/../../etc/passwd')).status).toBe(400);
    expect(
      (await server.request('GET', '/photos/11111111-2222-4333-8444-555555555555.jpg')).status,
    ).toBe(404);
    expect(await currentConfig()).not.toBeNull();
  });

  it('allows at most 20 photos per person', async () => {
    const image = await sampleImage('jpeg', 8, 8);
    for (let i = 0; i < 20; i++) expect((await upload(playerId, image)).status).toBe(201);
    expect((await upload(playerId, image)).status).toBe(409);
    expect(await storedPhotos()).toHaveLength(20);
  });

  it('limits uploads per client', async () => {
    const limited = await startServer({ limits: { uploadsPerMinute: 2 } });
    try {
      const reply = await limited.request('PUT', '/api/config', {
        body: { version: 1, players: people(2) },
      });
      const id = (reply.json() as ConfigResponse).config!.players[0]!.id;
      const image = await sampleImage('jpeg', 8, 8);
      const statuses = [];
      for (let i = 0; i < 4; i++) {
        const r = await limited.request('POST', `/api/players/${id}/photos`, { body: image });
        statuses.push(r.status);
      }
      expect(statuses).toEqual([201, 201, 429, 429]);
    } finally {
      await limited.stop();
    }
  });

  it('lets a save reorder and drop photos, and deletes the dropped files', async () => {
    const image = await sampleImage('jpeg');
    const files = [];
    for (let i = 0; i < 3; i++) {
      files.push(((await upload(playerId, image)).json() as { file: string }).file);
    }
    const config = (await currentConfig())!;
    const [a, b, c] = files as [string, string, string];
    const players = config.players.map((p, i) => (i === 0 ? { ...p, photos: [c, a] } : p));
    expect((await saveConfig(players)).players[0]?.photos).toEqual([c, a]);
    expect((await storedPhotos()).sort()).toEqual([a, c].sort());
    expect((await server.request('GET', `/photos/${b}`)).status).toBe(404);
  });

  it('refuses photos that do not belong to the person', async () => {
    const image = await sampleImage('jpeg');
    const file = ((await upload(playerId, image)).json() as { file: string }).file;
    const config = (await currentConfig())!;
    const stolen = config.players.map((p, i) => ({ ...p, photos: i === 1 ? [file] : [] }));
    const reply = await server.request('PUT', '/api/config', {
      body: { version: 1, players: stolen },
    });
    expect(reply.status).toBe(400);
    const invented = config.players.map((p, i) =>
      i === 0 ? { ...p, photos: ['11111111-2222-4333-8444-555555555555.jpg'] } : p,
    );
    expect(
      (await server.request('PUT', '/api/config', { body: { version: 1, players: invented } }))
        .status,
    ).toBe(400);
    expect(await storedPhotos()).toEqual([file]);
  });

  it('deletes the photos of a removed person', async () => {
    await upload(playerId, await sampleImage('jpeg'));
    const config = (await currentConfig())!;
    await saveConfig([...config.players.slice(1), ...people(1)]);
    expect(await storedPhotos()).toEqual([]);
  });

  it('deletes configuration and photos on reset', async () => {
    await upload(playerId, await sampleImage('jpeg'));
    expect((await server.request('DELETE', '/api/config')).status).toBe(204);
    expect(await currentConfig()).toBeNull();
    expect(await storedPhotos()).toEqual([]);
    expect(await readdir(server.dataDir)).toEqual(['photos']);
  });
});

describe('language', () => {
  const chosen = async (): Promise<string | null> =>
    ((await server.request('GET', '/api/config')).json() as ConfigResponse).language;
  const choose = (body: object | string, origin?: string | null) =>
    server.request('PUT', '/api/language', origin === undefined ? { body } : { body, origin });

  it('is not chosen at first, so every device follows its browser', async () => {
    expect(await chosen()).toBeNull();
  });

  it('is stored for everybody and survives a restart', async () => {
    expect((await choose({ language: 'en' })).status).toBe(204);
    expect(await chosen()).toBe('en');
    await server.restart();
    expect(await chosen()).toBe('en');
    expect((await choose({ language: 'de' })).status).toBe(204);
    expect(await chosen()).toBe('de');
    expect((await readdir(server.dataDir)).sort()).toEqual(['photos', 'settings.json']);
  });

  it('accepts nothing but the known languages', async () => {
    for (const body of [
      { language: 'fr' },
      { language: 'EN' },
      {},
      { language: 'en', x: 1 },
      ['en'],
    ]) {
      expect((await choose(body)).status).toBe(400);
    }
    expect(await chosen()).toBeNull();
    expect((await server.request('POST', '/api/language', { body: {} })).status).toBe(405);
    expect((await server.request('GET', '/api/language')).status).toBe(405);
  });

  it('rejects a foreign or missing origin', async () => {
    for (const origin of ['http://evil.example', null]) {
      expect((await choose({ language: 'en' }, origin)).status).toBe(403);
    }
    expect(await chosen()).toBeNull();
  });

  it('stays when everything else is reset, and ignores a broken file', async () => {
    await saveConfig(people(2));
    await choose({ language: 'en' });
    expect((await server.request('DELETE', '/api/config')).status).toBe(204);
    expect(await chosen()).toBe('en');
    await writeFile(join(server.dataDir, 'settings.json'), '{"language":"x');
    await server.restart();
    expect(await chosen()).toBeNull();
  });
});

describe('quiz questions', () => {
  const question = (n: number) => ({
    question: `Question ${n}?`,
    answers: [`right ${n}`, `wrong ${n}`, `other ${n}`],
  });
  const stored = async (): Promise<unknown[]> =>
    ((await server.request('GET', '/api/config')).json() as ConfigResponse).questions;
  const put = (questions: unknown, origin?: string | null) => {
    const body = { version: 1, questions };
    return server.request(
      'PUT',
      '/api/questions',
      origin === undefined ? { body } : { body, origin },
    );
  };

  it('are the built-in ones at first: the party has none of its own', async () => {
    expect(await stored()).toEqual([]);
    expect(await readdir(server.dataDir)).toEqual(['photos']);
  });

  it('are stored for every device and survive a restart', async () => {
    const questions = [question(1), question(2)];
    expect((await put(questions)).status).toBe(204);
    expect(await stored()).toEqual(questions);
    await server.restart();
    expect(await stored()).toEqual(questions);
    // a second upload replaces the first
    expect((await put([question(3)])).status).toBe(204);
    expect(await stored()).toEqual([question(3)]);
    expect((await readdir(server.dataDir)).sort()).toEqual(['photos', 'questions.json']);
  });

  it('do not depend on the people: they can be uploaded before anybody is entered', async () => {
    expect((await put([question(1)])).status).toBe(204);
    expect(await currentConfig()).toBeNull();
    await saveConfig(people(2));
    expect(await stored()).toEqual([question(1)]);
  });

  it('are stored trimmed, and markup stays plain text', async () => {
    const reply = await put([
      { question: '  <img src=x onerror=alert(1)>?  ', answers: [' <b>a</b> ', 'b', 'c'] },
    ]);
    expect(reply.status).toBe(204);
    expect(await stored()).toEqual([
      { question: '<img src=x onerror=alert(1)>?', answers: ['<b>a</b>', 'b', 'c'] },
    ]);
    const config = await server.request('GET', '/api/config');
    expect(config.headers['content-type']).toBe('application/json; charset=utf-8');
  });

  it('accept the longest list the setup lets through', async () => {
    const questions = Array.from({ length: 500 }, (_, n) => ({
      question: `${n} `.padEnd(120, 'ä'),
      answers: [`a${n} `.padEnd(40, 'ö'), `b${n} `.padEnd(40, 'ü'), `c${n} `.padEnd(40, 'ß')],
    }));
    expect((await put(questions)).status).toBe(204);
    expect(await stored()).toHaveLength(500);
  });

  it('reject everything else', async () => {
    const good = question(1);
    const invalid: unknown[] = [
      [],
      Array.from({ length: 501 }, (_, n) => question(n)),
      [{ ...good, question: '' }],
      [{ ...good, question: '   ' }],
      [{ ...good, question: 'x'.repeat(121) }],
      [{ ...good, question: 'two\nlines' }],
      [{ ...good, question: 7 }],
      [{ ...good, answers: ['a', 'b'] }],
      [{ ...good, answers: ['a', 'b', 'c', 'd'] }],
      [{ ...good, answers: ['a', 'b', ''] }],
      [{ ...good, answers: ['a', 'b', 'y'.repeat(41)] }],
      [{ ...good, answers: ['Same', 'b', ' same '] }],
      [{ ...good, answers: 'abc' }],
      [{ ...good, topic: 'geography' }],
      [{ question: 'No answers?' }],
      ['Question?;a;b;c'],
      'Question?;a;b;c',
      null,
    ];
    for (const questions of invalid) {
      const reply = await put(questions);
      expect(reply.status, JSON.stringify(questions)?.slice(0, 80)).toBe(400);
      expect(reply.json()).toEqual({ error: 'invalid-questions' });
    }
    for (const body of [{ questions: [good] }, { version: 2, questions: [good] }, [good], {}]) {
      expect((await server.request('PUT', '/api/questions', { body })).status).toBe(400);
    }
    expect(await stored()).toEqual([]);
  });

  it('reject other content types and bodies over 512 KB', async () => {
    const text = await server.request('PUT', '/api/questions', {
      body: 'Question?;a;b;c',
      headers: { 'Content-Type': 'text/csv' },
    });
    expect(text.status).toBe(415);
    const large = await server.request('PUT', '/api/questions', {
      body: { version: 1, questions: [question(1)], padding: 'x'.repeat(520 * 1024) },
    });
    expect(large.status).toBe(413);
    expect(await stored()).toEqual([]);
  });

  it('reject a foreign or missing origin and other methods', async () => {
    for (const origin of ['http://evil.example', null]) {
      expect((await put([question(1)], origin)).status).toBe(403);
      expect((await server.request('DELETE', '/api/questions', { origin })).status).toBe(403);
    }
    expect((await server.request('GET', '/api/questions')).status).toBe(405);
    expect((await server.request('POST', '/api/questions', { body: {} })).status).toBe(405);
    expect(await stored()).toEqual([]);
  });

  it('give way to the built-in ones again when they are removed', async () => {
    await put([question(1)]);
    expect((await server.request('DELETE', '/api/questions')).status).toBe(204);
    expect(await stored()).toEqual([]);
    expect(await readdir(server.dataDir)).toEqual(['photos']);
    // nothing to remove is no error
    expect((await server.request('DELETE', '/api/questions')).status).toBe(204);
  });

  it('are deleted with everything else on reset', async () => {
    await saveConfig(people(2));
    await put([question(1)]);
    expect((await server.request('DELETE', '/api/config')).status).toBe(204);
    expect(await stored()).toEqual([]);
    expect(await readdir(server.dataDir)).toEqual(['photos']);
  });

  it('ignore a broken or invalid file', async () => {
    for (const content of [
      '{"version":1,"questions":[',
      '{"version":1,"questions":[{"question":"?"}]}',
    ]) {
      await writeFile(join(server.dataDir, 'questions.json'), content);
      await server.restart();
      expect(await stored()).toEqual([]);
    }
  });
});

describe('static files', () => {
  it('serves the TV page, the remote page and assets', async () => {
    const display = await server.request('GET', '/');
    expect(display.status).toBe(200);
    expect(display.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(display.body.toString()).toContain('display');
    expect((await server.request('GET', '/remote')).body.toString()).toContain('remote');
    const asset = await server.request('GET', '/assets/app-abc123.js');
    expect(asset.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(asset.headers['cache-control']).toContain('immutable');
    expect((await server.request('HEAD', '/')).body.length).toBe(0);
  });

  it('serves nothing outside of the app folder', async () => {
    const paths = [
      '/../secret.txt',
      '/..%2Fsecret.txt',
      '/%2e%2e/secret.txt',
      '/assets/../../secret.txt',
      '/assets/..%2F..%2Fsecret.txt',
      '/secret.txt',
      '/.env',
    ];
    for (const path of paths) {
      const reply = await server.request('GET', path);
      expect(reply.status, path).toBe(404);
      expect(reply.body.toString()).not.toContain('outside');
    }
    expect((await server.request('GET', '//secret.txt')).status).toBe(400);
  });

  it('keeps running when a file disappears after the start', async () => {
    await rm(join(server.staticDir, 'assets', 'app-abc123.js'));
    // the size was promised already, so the connection is cut instead of an error page
    await expect(server.request('GET', '/assets/app-abc123.js')).rejects.toThrow();
    expect((await server.request('GET', '/healthz')).status).toBe(200);
  });

  it('answers the health check', async () => {
    const reply = await server.request('GET', '/healthz');
    expect(reply.status).toBe(200);
    expect(reply.body.toString()).toBe('ok');
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigResponse } from '../src/shared/schema.js';
import {
  closed,
  opened,
  people,
  refused,
  sampleImage,
  startServer,
  type Harness,
} from './testing/harness.js';

const PIN = '2468';

describe('with ACCESS_PIN set', () => {
  let server: Harness;
  beforeEach(async () => {
    server = await startServer({ accessPin: PIN });
  });
  afterEach(async () => {
    await server.stop();
  });

  async function login(pin = PIN): Promise<string> {
    const reply = await server.request('POST', '/api/login', { body: { pin } });
    expect(reply.status).toBe(204);
    const cookie = reply.headers['set-cookie']?.[0] ?? '';
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    return cookie.split(';')[0] ?? '';
  }

  it('locks API, photos and WebSocket without a session', async () => {
    expect((await server.request('GET', '/api/config')).status).toBe(401);
    const body = { version: 1, players: people(2) };
    expect((await server.request('PUT', '/api/config', { body })).status).toBe(401);
    expect((await server.request('DELETE', '/api/config')).status).toBe(401);
    expect(
      (await server.request('PUT', '/api/language', { body: { language: 'en' } })).status,
    ).toBe(401);
    const questions = [{ question: 'Question?', answers: ['right', 'wrong', 'other'] }];
    expect(
      (await server.request('PUT', '/api/questions', { body: { version: 1, questions } })).status,
    ).toBe(401);
    expect((await server.request('DELETE', '/api/questions')).status).toBe(401);
    expect(
      (await server.request('GET', '/photos/11111111-2222-4333-8444-555555555555.jpg')).status,
    ).toBe(401);
    expect(
      (
        await server.request('POST', '/api/players/11111111-2222-4333-8444-555555555555/photos', {
          body: await sampleImage('jpeg'),
        })
      ).status,
    ).toBe(401);
    expect(await refused(server.connect('remote'))).toBe(401);
    expect(await refused(server.connect('display'))).toBe(401);
  });

  it('still serves the pages and the health check, so the PIN can be entered', async () => {
    expect((await server.request('GET', '/')).status).toBe(200);
    expect((await server.request('GET', '/remote')).status).toBe(200);
    expect((await server.request('GET', '/healthz')).status).toBe(200);
  });

  it('rejects a wrong PIN and invalid login bodies', async () => {
    for (const body of [{ pin: '0000' }, { pin: '' }, {}, { pin: 2468 }, { pin: PIN, extra: 1 }]) {
      const reply = await server.request('POST', '/api/login', { body });
      expect(reply.status).toBe(401);
      expect(reply.headers['set-cookie']).toBeUndefined();
    }
  });

  it('opens everything after the PIN was entered once', async () => {
    const cookie = await login();
    const headers = { Cookie: cookie };
    expect((await server.request('GET', '/api/config', { headers })).status).toBe(200);
    const saved = await server.request('PUT', '/api/config', {
      headers,
      body: { version: 1, players: people(2) },
    });
    expect(saved.status).toBe(200);
    const id = (saved.json() as ConfigResponse).config!.players[0]!.id;
    const uploaded = await server.request('POST', `/api/players/${id}/photos`, {
      headers,
      body: await sampleImage('jpeg'),
    });
    expect(uploaded.status).toBe(201);
    const { file } = uploaded.json() as { file: string };
    expect((await server.request('GET', `/photos/${file}`, { headers })).status).toBe(200);
    expect((await server.request('GET', `/photos/${file}`)).status).toBe(401);

    const socket = server.connect('remote', { headers });
    await opened(socket);
    socket.close();
    await closed(socket);
  });

  it('rejects forged sessions', async () => {
    const cookie = await login();
    for (const forged of ['xgc_session=a.b', `${cookie}x`, 'xgc_session=', cookie.slice(0, -4)]) {
      const reply = await server.request('GET', '/api/config', { headers: { Cookie: forged } });
      expect(reply.status).toBe(401);
    }
  });

  it('requires the same origin for the login itself', async () => {
    const reply = await server.request('POST', '/api/login', {
      body: { pin: PIN },
      origin: 'http://evil.example',
    });
    expect(reply.status).toBe(403);
  });

  it('limits attempts to 5 per minute and address', async () => {
    const statuses = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await server.request('POST', '/api/login', { body: { pin: '0000' } })).status);
    }
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429, 429]);
    // even the right PIN has to wait now
    expect((await server.request('POST', '/api/login', { body: { pin: PIN } })).status).toBe(429);
  });

  it('never writes the PIN to the log', async () => {
    const lines: string[] = [];
    const record = (...args: unknown[]) => void lines.push(args.map(String).join(' '));
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation(record),
    );
    try {
      await login();
      await server.request('POST', '/api/login', { body: { pin: '975311' } });
      await server.request('POST', '/api/login', {
        body: '{"pin":',
        headers: { 'Content-Type': 'application/json' },
      });
      await server.restart();
    } finally {
      spies.forEach((spy) => spy.mockRestore());
    }
    expect(lines.join('\n')).not.toContain(PIN);
    expect(lines.join('\n')).not.toContain('975311');
  });
});

describe('without ACCESS_PIN', () => {
  it('is open and has no login', async () => {
    const server = await startServer();
    try {
      expect((await server.request('GET', '/api/config')).status).toBe(200);
      expect((await server.request('POST', '/api/login', { body: { pin: PIN } })).status).toBe(404);
    } finally {
      await server.stop();
    }
  });
});

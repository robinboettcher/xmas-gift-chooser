import { connect } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LIMITS, type Snapshot } from '../src/shared/schema.js';
import {
  closed,
  inbox,
  opened,
  pause,
  people,
  refused,
  startServer,
  type Harness,
} from './testing/harness.js';

let server: Harness;
beforeEach(async () => {
  server = await startServer({ limits: { connections: 5 } });
});
afterEach(async () => {
  await server.stop();
});

const snapshot: Snapshot = {
  view: 'game',
  phase: 'idle',
  selected: 3,
  opening: null,
  columns: 2,
  game: {
    version: 1,
    roster: [
      { id: '00000000-0000-4000-8000-000000000001', gifts: 1 },
      { id: '00000000-0000-4000-8000-000000000002', gifts: 1 },
    ],
    doors: [{ number: 2 }, { number: 1 }],
    history: [],
    sound: true,
  },
};

async function pair() {
  const display = server.connect('display');
  const toDisplay = inbox(display);
  await opened(display);
  const remote = server.connect('remote');
  const toRemote = inbox(remote);
  await opened(remote);
  return { display, remote, toDisplay, toRemote };
}

describe('handshake', () => {
  it('rejects a foreign or missing origin', async () => {
    expect(await refused(server.connect('remote', { origin: 'http://evil.example' }))).toBe(403);
    expect(await refused(server.connect('display', { origin: 'http://127.0.0.1:1' }))).toBe(403);
    expect(await refused(server.connect('remote', { origin: 'null' }))).toBe(403);
  });

  it('rejects a foreign host name', async () => {
    const socket = server.connect('remote', {
      origin: 'http://evil.example:8080',
      headers: { Host: 'evil.example:8080' },
    });
    expect(await refused(socket)).toBe(403);
  });

  it('rejects unknown roles and other paths', async () => {
    expect(await refused(server.connect('admin'))).toBe(400);
    expect(await refused(server.connect(''))).toBe(400);
  });

  it('hangs up after a refusal, also when the client keeps its side open', async () => {
    const open = () =>
      new Promise<number>((resolve) =>
        server.app.server.getConnections((_, count) => resolve(count)),
      );
    const socket = connect({ port: server.port, host: '127.0.0.1', allowHalfOpen: true });
    const answered = new Promise<void>((resolve) => socket.once('end', () => resolve()));
    socket.on('data', () => undefined);
    socket.write(
      `GET /elsewhere HTTP/1.1\r\nHost: 127.0.0.1:${server.port}\r\n` +
        'Connection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
    );
    await answered;
    // the client has not closed anything, and still the server holds no connection
    for (let i = 0; i < 20 && (await open()) > 0; i++) await pause(25);
    expect(await open()).toBe(0);
    socket.destroy();
  });

  it('allows a limited number of connections', async () => {
    const sockets = [];
    for (let i = 0; i < 5; i++) {
      const socket = server.connect('remote');
      await opened(socket);
      sockets.push(socket);
    }
    expect(await refused(server.connect('remote'))).toBe(503);
    sockets[0]?.close();
    await closed(sockets[0]!);
    const again = server.connect('remote');
    await opened(again);
  });
});

describe('relay', () => {
  it('passes commands from a remote to the TV page', async () => {
    const { remote, toDisplay, toRemote } = await pair();
    const commands = [
      { type: 'hello' },
      { type: 'select', door: 7 },
      { type: 'select', door: null },
      { type: 'open', door: 7 },
      { type: 'next' },
      { type: 'undo' },
      { type: 'random' },
      { type: 'counts', shown: false },
      { type: 'counts', shown: true },
      { type: 'pass' },
      { type: 'pause', on: true },
      { type: 'pause', on: false },
      { type: 'quiz', on: true },
      { type: 'strict', on: true },
      { type: 'strict', on: false },
      { type: 'answer', option: 2 },
      { type: 'newGame' },
    ];
    for (const command of commands) remote.send(JSON.stringify(command));
    await toDisplay.waitFor((m) => m.type === 'newGame');
    expect(toDisplay.messages.filter((m) => m.type !== 'presence')).toEqual(commands);
    // commands are not echoed to remotes
    expect(toRemote.messages.every((m) => m.type === 'presence')).toBe(true);
  });

  it('passes the state from the TV page to all remotes', async () => {
    const { display, toRemote, toDisplay } = await pair();
    const second = server.connect('remote');
    await opened(second);
    const toSecond = inbox(second);
    display.send(JSON.stringify({ type: 'state', snapshot }));
    expect(await toRemote.waitFor((m) => m.type === 'state')).toEqual({ type: 'state', snapshot });
    expect(await toSecond.waitFor((m) => m.type === 'state')).toEqual({ type: 'state', snapshot });
    expect(toDisplay.messages.every((m) => m.type === 'presence')).toBe(true);
  });

  it('passes on a state that hides the gift counts', async () => {
    const { display, toRemote } = await pair();
    const secret = { ...snapshot, game: { ...snapshot.game, counts: false } };
    display.send(JSON.stringify({ type: 'state', snapshot: secret }));
    expect(await toRemote.waitFor((m) => m.type === 'state')).toEqual({
      type: 'state',
      snapshot: secret,
    });
  });

  it('passes on a state with a break', async () => {
    const { display, toRemote } = await pair();
    const paused = { ...snapshot, game: { ...snapshot.game, paused: true } };
    display.send(JSON.stringify({ type: 'state', snapshot: paused }));
    expect(await toRemote.waitFor((m) => m.type === 'state')).toEqual({
      type: 'state',
      snapshot: paused,
    });
  });

  it('passes on a state with people who passed for the door in the reveal', async () => {
    const { display, toRemote } = await pair();
    const first = '00000000-0000-4000-8000-000000000001';
    const second = '00000000-0000-4000-8000-000000000002';
    const passed = {
      ...snapshot,
      phase: 'reveal',
      selected: null,
      game: {
        ...snapshot.game,
        doors: [{ number: 2 }, { number: 1, openedBy: second }],
        history: [1],
        reveal: 1,
        passed: [first],
      },
    };
    display.send(JSON.stringify({ type: 'state', snapshot: passed }));
    expect(await toRemote.waitFor((m) => m.type === 'state')).toEqual({
      type: 'state',
      snapshot: passed,
    });
  });

  it('drops messages that do not match the schema', async () => {
    const { display, remote, toDisplay, toRemote } = await pair();
    const fromRemote: unknown[] = [
      { type: 'open' },
      { type: 'open', door: '7' },
      { type: 'open', door: 7, extra: true },
      { type: 'open', door: 0 },
      { type: 'open', door: 1e9 },
      { type: 'shutdown' },
      { type: 'counts' },
      { type: 'counts', shown: 'no' },
      { type: 'pass', door: 3 },
      { type: 'pause' },
      { type: 'pause', on: 1 },
      { type: 'strict' },
      { type: 'strict', on: 'yes' },
      { type: 'state', snapshot },
      { type: 'configChanged' },
      { type: 'presence', displays: 5, remotes: 5 },
      { door: 7 },
      [],
      null,
      7,
    ];
    for (const message of fromRemote) remote.send(JSON.stringify(message));
    remote.send('not json');
    remote.send(Buffer.from([1, 2, 3]));
    const fromDisplay: unknown[] = [
      { type: 'open', door: 7 },
      { type: 'state' },
      { type: 'state', snapshot: { ...snapshot, extra: 1 } },
      { type: 'state', snapshot: { ...snapshot, phase: 'party' } },
      {
        type: 'state',
        snapshot: {
          ...snapshot,
          game: { ...snapshot.game, doors: [{ number: 1, photo: '../../etc/passwd' }] },
        },
      },
      { type: 'configChanged' },
    ];
    for (const message of fromDisplay) display.send(JSON.stringify(message));
    // a valid message at the end proves that everything before it was handled
    remote.send(JSON.stringify({ type: 'next' }));
    display.send(JSON.stringify({ type: 'state', snapshot }));
    await toDisplay.waitFor((m) => m.type === 'next');
    await toRemote.waitFor((m) => m.type === 'state');
    expect(toDisplay.messages.filter((m) => m.type !== 'presence')).toEqual([{ type: 'next' }]);
    expect(toRemote.messages.filter((m) => m.type !== 'presence')).toEqual([
      { type: 'state', snapshot },
    ]);
  });

  it('closes a connection that sends a message over the limit', async () => {
    const { remote } = await pair();
    remote.send(JSON.stringify({ type: 'hello', pad: 'x'.repeat(LIMITS.wsMessageBytes + 1024) }));
    expect(await closed(remote)).toBe(1009);
  });

  it('limits the number of messages per second', async () => {
    const { remote, toDisplay } = await pair();
    for (let i = 0; i < 200; i++) remote.send(JSON.stringify({ type: 'next' }));
    await pause(200);
    const passed = toDisplay.messages.filter((m) => m.type === 'next').length;
    expect(passed).toBeGreaterThan(0);
    expect(passed).toBeLessThanOrEqual(60);
  });

  it('tells everybody who is connected', async () => {
    const { display, toRemote } = await pair();
    await toRemote.waitFor((m) => m.type === 'presence' && m.displays === 1 && m.remotes === 1);
    display.close();
    await toRemote.waitFor((m) => m.type === 'presence' && m.displays === 0);
  });

  it('announces a saved configuration to all pages', async () => {
    const { toDisplay, toRemote } = await pair();
    const reply = await server.request('PUT', '/api/config', {
      body: { version: 1, players: people(2) },
    });
    expect(reply.status).toBe(200);
    await toDisplay.waitFor((m) => m.type === 'configChanged');
    await toRemote.waitFor((m) => m.type === 'configChanged');
  });

  it('announces uploaded and removed quiz questions to all pages', async () => {
    const { toDisplay, toRemote } = await pair();
    const count = (log: typeof toDisplay): number =>
      log.messages.filter((m) => m.type === 'configChanged').length;
    const questions = [{ question: 'Question?', answers: ['right', 'wrong', 'other'] }];
    const saved = await server.request('PUT', '/api/questions', {
      body: { version: 1, questions },
    });
    expect(saved.status).toBe(204);
    await toDisplay.waitFor(() => count(toDisplay) === 1);
    await toRemote.waitFor(() => count(toRemote) === 1);
    expect((await server.request('DELETE', '/api/questions')).status).toBe(204);
    await toDisplay.waitFor(() => count(toDisplay) === 2);
    await toRemote.waitFor(() => count(toRemote) === 2);
  });

  it('announces a change of language to all pages', async () => {
    const { toDisplay, toRemote } = await pair();
    const reply = await server.request('PUT', '/api/language', { body: { language: 'en' } });
    expect(reply.status).toBe(204);
    await toDisplay.waitFor((m) => m.type === 'language' && m.language === 'en');
    await toRemote.waitFor((m) => m.type === 'language' && m.language === 'en');
  });
});

/**
 * WebSocket relay between the TV page and the remotes.
 * The server holds no game logic: it checks every message against the shared
 * schema and passes it on. Commands go to the TV page, states to the remotes.
 */
import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocket, WebSocketServer, type RawData } from 'ws';
import {
  CommandSchema,
  DisplayMessageSchema,
  LIMITS,
  parse,
  type Role,
  type ServerMessage,
} from '../src/shared/schema.js';

const HEARTBEAT_MS = 30_000;
/** messages per second a single connection may send */
const MAX_MESSAGES_PER_SECOND = 30;

interface Client {
  socket: WebSocket;
  role: Role;
  alive: boolean;
  windowStart: number;
  messages: number;
}

export class Relay {
  private readonly wss = new WebSocketServer({
    noServer: true,
    maxPayload: LIMITS.wsMessageBytes,
    perMessageDeflate: false,
  });
  private readonly clients = new Set<Client>();
  private readonly heartbeat: NodeJS.Timeout;

  constructor(private readonly maxConnections: number = LIMITS.maxConnections) {
    this.heartbeat = setInterval(() => this.checkConnections(), HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  get hasCapacity(): boolean {
    return this.clients.size < this.maxConnections;
  }

  /** Completes a handshake that already passed the host, origin and PIN checks. */
  accept(req: IncomingMessage, socket: Duplex, head: Buffer, role: Role): void {
    this.wss.handleUpgrade(req, socket, head, (ws) => this.add(ws, role));
  }

  /** Sends a message of the server itself to everybody. */
  broadcast(message: ServerMessage): void {
    const text = JSON.stringify(message);
    for (const client of this.clients) this.send(client, text);
  }

  close(): void {
    clearInterval(this.heartbeat);
    for (const client of this.clients) client.socket.terminate();
    this.clients.clear();
    this.wss.close();
  }

  private add(socket: WebSocket, role: Role): void {
    const client: Client = { socket, role, alive: true, windowStart: Date.now(), messages: 0 };
    this.clients.add(client);
    socket.on('pong', () => (client.alive = true));
    socket.on('message', (data, isBinary) => this.onMessage(client, data, isBinary));
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      this.clients.delete(client);
      this.announcePresence();
    });
    this.announcePresence();
  }

  private onMessage(client: Client, data: RawData, isBinary: boolean): void {
    if (isBinary || !this.withinRate(client)) return;
    let raw: unknown;
    try {
      raw = JSON.parse(String(data));
    } catch {
      return;
    }
    // Only messages that match the schema are passed on, in the parsed form.
    if (client.role === 'display') {
      const message = parse(DisplayMessageSchema, raw);
      if (message) this.sendTo('remote', JSON.stringify(message));
    } else {
      const command = parse(CommandSchema, raw);
      if (!command) return;
      // One TV page runs the game. With several open, the oldest one gets the commands.
      const display = this.first('display');
      if (display) this.send(display, JSON.stringify(command));
    }
  }

  private withinRate(client: Client): boolean {
    const now = Date.now();
    if (now - client.windowStart >= 1000) {
      client.windowStart = now;
      client.messages = 0;
    }
    return ++client.messages <= MAX_MESSAGES_PER_SECOND;
  }

  private first(role: Role): Client | undefined {
    for (const client of this.clients) if (client.role === role) return client;
    return undefined;
  }

  private count(role: Role): number {
    let total = 0;
    for (const client of this.clients) if (client.role === role) total++;
    return total;
  }

  private sendTo(role: Role, text: string): void {
    for (const client of this.clients) if (client.role === role) this.send(client, text);
  }

  private send(client: Client, text: string): void {
    if (client.socket.readyState === WebSocket.OPEN) client.socket.send(text);
  }

  private announcePresence(): void {
    this.broadcast({
      type: 'presence',
      displays: this.count('display'),
      remotes: this.count('remote'),
    });
  }

  private checkConnections(): void {
    for (const client of this.clients) {
      if (!client.alive) {
        client.socket.terminate();
        continue;
      }
      client.alive = false;
      client.socket.ping();
    }
  }
}

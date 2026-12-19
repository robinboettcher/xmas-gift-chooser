/** WebSocket connection to the server that reconnects on its own. */
import {
  DisplayInboundSchema,
  RemoteInboundSchema,
  parse,
  type Command,
  type DisplayMessage,
  type Role,
  type ServerMessage,
} from '../shared/schema';

export type LinkStatus = 'connecting' | 'open' | 'closed';

type Inbound<R extends Role> = R extends 'display'
  ? Command | ServerMessage
  : DisplayMessage | ServerMessage;
type Outbound<R extends Role> = R extends 'display' ? DisplayMessage : Command;

export interface Link<R extends Role> {
  send(message: Outbound<R>): void;
  readonly status: LinkStatus;
  /** Reconnects right away, e.g. after the PIN was entered. */
  retry(): void;
  close(): void;
}

const FIRST_RETRY_MS = 400;
const MAX_RETRY_MS = 4000;

export function createLink<R extends Role>(
  role: R,
  handlers: {
    onMessage(message: Inbound<R>): void;
    onStatus?(status: LinkStatus): void;
  },
): Link<R> {
  const schema = role === 'display' ? DisplayInboundSchema : RemoteInboundSchema;
  let socket: WebSocket | null = null;
  let status: LinkStatus = 'connecting';
  let delay = FIRST_RETRY_MS;
  let timer: number | undefined;
  let stopped = false;

  function setStatus(next: LinkStatus): void {
    if (status === next) return;
    status = next;
    handlers.onStatus?.(status);
  }

  function connect(): void {
    window.clearTimeout(timer);
    if (stopped) return;
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${scheme}://${location.host}/ws?role=${role}`);
    socket = ws;
    setStatus('connecting');

    ws.addEventListener('open', () => {
      delay = FIRST_RETRY_MS;
      setStatus('open');
    });
    ws.addEventListener('message', (event) => {
      if (typeof event.data !== 'string') return;
      let raw: unknown;
      try {
        raw = JSON.parse(event.data);
      } catch {
        return;
      }
      const message = parse(schema, raw);
      if (message) handlers.onMessage(message as Inbound<R>);
    });
    ws.addEventListener('close', () => {
      if (socket !== ws) return;
      socket = null;
      setStatus('closed');
      if (stopped) return;
      timer = window.setTimeout(connect, delay);
      delay = Math.min(MAX_RETRY_MS, delay * 1.7);
    });
    ws.addEventListener('error', () => ws.close());
  }

  function retry(): void {
    if (stopped || socket?.readyState === WebSocket.OPEN) return;
    if (socket?.readyState === WebSocket.CONNECTING) return;
    delay = FIRST_RETRY_MS;
    connect();
  }

  // A phone that was locked comes back with a dead connection: reconnect at once.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') retry();
  });
  window.addEventListener('online', retry);
  window.addEventListener('pageshow', retry);

  connect();

  return {
    send(message) {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
    },
    get status() {
      return status;
    },
    retry,
    close() {
      stopped = true;
      window.clearTimeout(timer);
      socket?.close();
    },
  };
}

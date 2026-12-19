/**
 * Optional PIN. If ACCESS_PIN is set, every device enters it once and gets a
 * session cookie. The cookie is a random value signed with a key derived from
 * the PIN, so it stays valid across restarts and never contains the PIN.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

export const SESSION_COOKIE = 'xgc_session';
const SESSION_DAYS = 30;

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function equalInConstantTime(a: string, b: string): boolean {
  // comparing digests hides the length of the values
  return timingSafeEqual(digest(a), digest(b));
}

export function readCookie(req: IncomingMessage, name: string): string | undefined {
  const header = req.headers.cookie;
  if (header === undefined) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return undefined;
}

export class Auth {
  private readonly pin: string | null;
  private readonly key: Buffer;

  constructor(pin: string | undefined) {
    const trimmed = pin?.trim() ?? '';
    this.pin = trimmed === '' ? null : trimmed;
    this.key = digest(`xmas-gift-chooser session key:${this.pin ?? ''}`);
  }

  /** False if no PIN is set: the app is then open to everybody in the network. */
  get enabled(): boolean {
    return this.pin !== null;
  }

  checkPin(attempt: string): boolean {
    return this.pin !== null && equalInConstantTime(attempt.trim(), this.pin);
  }

  private sign(nonce: string): string {
    return createHmac('sha256', this.key).update(nonce).digest('base64url');
  }

  /** Value for the Set-Cookie header of a fresh session. */
  issueCookie(): string {
    const nonce = randomBytes(18).toString('base64url');
    const maxAge = SESSION_DAYS * 24 * 60 * 60;
    return `${SESSION_COOKIE}=${nonce}.${this.sign(nonce)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict`;
  }

  /** True if no PIN is required or the request carries a valid session. */
  isAuthorized(req: IncomingMessage): boolean {
    if (!this.enabled) return true;
    const token = readCookie(req, SESSION_COOKIE);
    if (token === undefined) return false;
    const [nonce, signature, ...rest] = token.split('.');
    if (nonce === undefined || signature === undefined || rest.length > 0) return false;
    return equalInConstantTime(signature, this.sign(nonce));
  }
}

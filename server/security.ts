/** Host and Origin checks, security headers and rate limiting. */
import type { IncomingMessage, ServerResponse } from 'node:http';

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;
const IPV6 = /^\[[0-9a-f:.]+\]$/;
const HOSTNAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;

/** Returns a usable PUBLIC_HOST (host name or IP, no scheme, no port) or null. */
export function normalizePublicHost(value: string | undefined): string | null {
  const host = value?.trim().toLowerCase() ?? '';
  if (host === '') return null;
  if (IPV4.test(host) || IPV6.test(host) || HOSTNAME.test(host)) return host;
  return null;
}

function splitHost(header: string): { name: string; port: string } | null {
  const match = /^(\[[^\]]+\]|[^:]+)(?::(\d{1,5}))?$/.exec(header.trim().toLowerCase());
  if (!match || match[1] === undefined) return null;
  return { name: match[1], port: match[2] ?? '' };
}

/**
 * The Host header has to be an IP address, "localhost" or PUBLIC_HOST.
 * A website that points its own domain name at this server (DNS rebinding)
 * is turned away, because its domain name is none of these.
 */
export function isAllowedHost(header: string | undefined, publicHost: string | null): boolean {
  if (header === undefined) return false;
  const host = splitHost(header);
  if (!host) return false;
  return (
    host.name === 'localhost' ||
    IPV4.test(host.name) ||
    IPV6.test(host.name) ||
    (publicHost !== null && host.name === publicHost)
  );
}

/**
 * Writing requests and WebSocket handshakes have to come from a page served
 * by this server: the Origin header must name the same host as the Host header.
 */
export function isSameOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin;
  const host = req.headers.host;
  if (origin === undefined || host === undefined) return false;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  return url.host.toLowerCase() === host.trim().toLowerCase();
}

export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' blob: data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

export function applySecurityHeaders(res: ServerResponse): void {
  res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
}

/** Fixed window counter per key, e.g. per client address. */
export class RateLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Counts one attempt. Returns false if the limit is used up. */
  take(key: string): boolean {
    const now = this.now();
    if (this.windows.size > 5000) this.prune(now);
    const entry = this.windows.get(key);
    if (!entry || entry.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    entry.count++;
    return entry.count <= this.limit;
  }

  private prune(now: number): void {
    for (const [key, entry] of this.windows) {
      if (entry.resetAt <= now) this.windows.delete(key);
    }
  }
}

export function clientAddress(req: IncomingMessage): string {
  return req.socket.remoteAddress ?? 'unknown';
}

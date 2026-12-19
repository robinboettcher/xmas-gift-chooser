import { describe, expect, it } from 'vitest';
import { Auth, SESSION_COOKIE } from './auth.js';
import { sniffImageType } from './photos.js';
import { RateLimiter, isAllowedHost, normalizePublicHost } from './security.js';
import type { IncomingMessage } from 'node:http';

describe('isAllowedHost', () => {
  it('accepts IP addresses, localhost and PUBLIC_HOST', () => {
    expect(isAllowedHost('localhost:8080', null)).toBe(true);
    expect(isAllowedHost('LOCALHOST', null)).toBe(true);
    expect(isAllowedHost('192.168.0.42:8080', null)).toBe(true);
    expect(isAllowedHost('10.0.0.7', null)).toBe(true);
    expect(isAllowedHost('[::1]:8080', null)).toBe(true);
    expect(isAllowedHost('[fe80::1]', null)).toBe(true);
    expect(isAllowedHost('my-laptop.local:8080', 'my-laptop.local')).toBe(true);
    expect(isAllowedHost('My-Laptop.local', 'my-laptop.local')).toBe(true);
  });

  it('rejects foreign names, as used for DNS rebinding', () => {
    expect(isAllowedHost(undefined, null)).toBe(false);
    expect(isAllowedHost('', null)).toBe(false);
    expect(isAllowedHost('evil.example:8080', null)).toBe(false);
    expect(isAllowedHost('evil.example', 'my-laptop.local')).toBe(false);
    expect(isAllowedHost('192.168.0.42.evil.example', null)).toBe(false);
    expect(isAllowedHost('localhost.evil.example', null)).toBe(false);
    expect(isAllowedHost('999.1.1.1', null)).toBe(false);
    expect(isAllowedHost('localhost:8080:1', null)).toBe(false);
    expect(isAllowedHost('localhost@evil.example', null)).toBe(false);
  });
});

describe('normalizePublicHost', () => {
  it('accepts host names and addresses without scheme and port', () => {
    expect(normalizePublicHost(' My-Laptop.local ')).toBe('my-laptop.local');
    expect(normalizePublicHost('192.168.0.42')).toBe('192.168.0.42');
    expect(normalizePublicHost('')).toBeNull();
    expect(normalizePublicHost(undefined)).toBeNull();
    expect(normalizePublicHost('http://my-laptop.local')).toBeNull();
    expect(normalizePublicHost('my-laptop.local:8080')).toBeNull();
    expect(normalizePublicHost('a b')).toBeNull();
  });
});

describe('RateLimiter', () => {
  it('allows the limit per window and key, then blocks until the window ends', () => {
    let now = 1000;
    const limiter = new RateLimiter(3, 60_000, () => now);
    expect([1, 2, 3, 4, 5].map(() => limiter.take('a'))).toEqual([true, true, true, false, false]);
    expect(limiter.take('b')).toBe(true);
    now += 59_999;
    expect(limiter.take('a')).toBe(false);
    now += 2;
    expect(limiter.take('a')).toBe(true);
  });
});

describe('Auth', () => {
  const request = (cookie?: string) => ({ headers: { cookie } }) as unknown as IncomingMessage;
  const tokenOf = (setCookie: string) => setCookie.split(';')[0] ?? '';

  it('is open without a PIN', () => {
    const auth = new Auth(undefined);
    expect(auth.enabled).toBe(false);
    expect(auth.isAuthorized(request())).toBe(true);
    expect(new Auth('   ').enabled).toBe(false);
    expect(auth.checkPin('')).toBe(false);
  });

  it('checks the PIN', () => {
    const auth = new Auth('2468');
    expect(auth.checkPin('2468')).toBe(true);
    expect(auth.checkPin(' 2468 ')).toBe(true);
    expect(auth.checkPin('2467')).toBe(false);
    expect(auth.checkPin('24680')).toBe(false);
    expect(auth.checkPin('')).toBe(false);
  });

  it('issues a strict, script-proof cookie that does not contain the PIN', () => {
    const auth = new Auth('2468');
    const cookie = auth.issueCookie();
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Path=/');
    expect(cookie).not.toContain('2468');
    expect(tokenOf(cookie).startsWith(`${SESSION_COOKIE}=`)).toBe(true);
  });

  it('accepts its own sessions only', () => {
    const auth = new Auth('2468');
    const token = tokenOf(auth.issueCookie());
    expect(auth.isAuthorized(request(token))).toBe(true);
    expect(auth.isAuthorized(request(`other=1; ${token}`))).toBe(true);
    expect(auth.isAuthorized(request())).toBe(false);
    expect(auth.isAuthorized(request(`${SESSION_COOKIE}=abc.def`))).toBe(false);
    expect(auth.isAuthorized(request(`${token}x`))).toBe(false);
    expect(auth.isAuthorized(request(`${SESSION_COOKIE}=`))).toBe(false);
    // a session of another PIN is worthless
    expect(auth.isAuthorized(request(tokenOf(new Auth('1357').issueCookie())))).toBe(false);
    // sessions survive a restart with the same PIN
    expect(new Auth('2468').isAuthorized(request(token))).toBe(true);
  });
});

describe('sniffImageType', () => {
  it('detects images by their first bytes', () => {
    expect(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(sniffImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe(
      'png',
    );
    expect(sniffImageType(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1'))).toBe('webp');
    expect(sniffImageType(Buffer.from('GIF89a'))).toBeNull();
    expect(sniffImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImageType(Buffer.from('MZ executable'))).toBeNull();
    expect(sniffImageType(Buffer.alloc(0))).toBeNull();
  });
});

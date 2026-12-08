import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { HTTPException } from 'hono/http-exception';
import { db } from './db';

export const OWNER_COOKIE = 'gs_owner';
export const RECIPIENT_COOKIE = 'gs_recipient';
const OWNER_TTL_DAYS = 30;
const RECIPIENT_TTL_DAYS = 365;
// Secure cookies whenever the public URL is https (required in production behind TLS).
const secure = process.env.COOKIE_SECURE === '1' || (process.env.PUBLIC_URL ?? '').startsWith('https://');

export function sha256(v: string) {
  return createHash('sha256').update(v).digest('hex');
}

export function newToken() {
  return randomBytes(32).toString('base64url');
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [alg, saltB64, hashB64] = stored.split('$');
  if (alg !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
  return timingSafeEqual(expected, actual);
}

// ── Owner sessions ──

export function createOwnerSession(c: Context, userId: number) {
  const token = newToken();
  const expires = new Date(Date.now() + OWNER_TTL_DAYS * 864e5);
  db().prepare('INSERT INTO auth_sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha256(token), userId, expires.toISOString());
  setCookie(c, OWNER_COOKIE, token, { httpOnly: true, sameSite: 'Strict', secure, path: '/', expires });
}

export function destroyOwnerSession(c: Context) {
  const token = getCookie(c, OWNER_COOKIE);
  if (token) db().prepare('DELETE FROM auth_sessions WHERE token_hash = ?').run(sha256(token));
  deleteCookie(c, OWNER_COOKIE, { path: '/' });
}

export type OwnerVars = { Variables: { ownerId: number } };
export type RecipientVars = { Variables: { recipientId: number } };

/** Server-side authorization for every owner API: no frontend-only access control. */
export const requireOwner: MiddlewareHandler<OwnerVars> = async (c, next) => {
  const token = getCookie(c, OWNER_COOKIE);
  if (!token) throw new HTTPException(401, { message: 'Требуется вход' });
  const row = db().prepare('SELECT user_id, expires_at FROM auth_sessions WHERE token_hash = ?').get(sha256(token)) as
    | { user_id: number; expires_at: string } | undefined;
  if (!row || new Date(row.expires_at) < new Date()) throw new HTTPException(401, { message: 'Сессия истекла' });
  c.set('ownerId', row.user_id);
  await next();
};

// ── Recipient access (secret link → httpOnly cookie) ──

export function findRecipientByToken(token: string) {
  return db().prepare('SELECT id, name FROM recipient_profiles WHERE access_token_hash = ?').get(sha256(token)) as
    | { id: number; name: string } | undefined;
}

function defaultRecipient() {
  return db().prepare('SELECT id, name FROM recipient_profiles ORDER BY id DESC LIMIT 1').get() as
    | { id: number; name: string } | undefined;
}

export function setRecipientCookie(c: Context, token: string) {
  setCookie(c, RECIPIENT_COOKIE, token, {
    httpOnly: true, sameSite: 'Lax', secure, path: '/', expires: new Date(Date.now() + RECIPIENT_TTL_DAYS * 864e5),
  });
}

export const requireRecipient: MiddlewareHandler<RecipientVars> = async (c, next) => {
  const token = getCookie(c, RECIPIENT_COOKIE);
  // A personal link (cookie) wins; otherwise the site root serves the newest recipient profile,
  // so one plain URL is enough to share.
  const r = (token ? findRecipientByToken(token) : undefined) ?? defaultRecipient();
  if (!r) throw new HTTPException(401, { message: 'Профиль получателя ещё не создан' });
  c.set('recipientId', r.id);
  await next();
};

// ── Very small in-memory rate limiter for login attempts ──

const attempts = new Map<string, { n: number; until: number }>();
export function rateLimit(key: string, max = 10, windowMs = 15 * 60_000) {
  const now = Date.now();
  const e = attempts.get(key);
  if (!e || e.until < now) {
    attempts.set(key, { n: 1, until: now + windowMs });
    return;
  }
  e.n++;
  if (e.n > max) throw new HTTPException(429, { message: 'Слишком много попыток, попробуйте позже' });
}

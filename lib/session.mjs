// Visitor sessions for the API. The demo has no accounts, so the server gives every visitor of a page a signed,
// short-lived session cookie (HttpOnly, SameSite=Strict), and every API call must carry a valid one: the paid model
// routes cannot be called by scripts that never loaded the app, and quotas count per session as well as per IP.
// Calls from this machine itself (loopback, not forwarded by a proxy) are allowed without a session, for dev scripts.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CACHE_ROOT } from './cache.mjs';

const COOKIE = 'assemble_session';
const LIFETIME_MS = 12 * 60 * 60 * 1000;
const RENEW_MS = 6 * 60 * 60 * 1000; // a session used in its last 6 hours is renewed
const SECRET = loadSecret();

// SESSION_SECRET from the environment, else one random secret kept in cache/ so sessions survive restarts.
function loadSecret() {
  if (process.env.SESSION_SECRET?.length >= 32) return process.env.SESSION_SECRET;
  const file = join(CACHE_ROOT, '.session-secret');
  try {
    const kept = readFileSync(file, 'utf8').trim();
    if (kept.length >= 32) return kept;
  } catch {}
  const secret = randomBytes(32).toString('hex');
  try { mkdirSync(CACHE_ROOT, { recursive: true }); writeFileSync(file, secret, { mode: 0o600 }); } catch {}
  return secret;
}

const sign = (payload) => createHmac('sha256', SECRET).update(payload).digest('base64url');

export function newToken(id = randomBytes(16).toString('hex'), now = Date.now()) {
  const payload = `${id}.${now + LIFETIME_MS}`;
  return `${payload}.${sign(payload)}`;
}

// The session a request carries ({ id, expires }), or null when it has none or it is forged or expired.
export function sessionOf(req, now = Date.now()) {
  const token = cookieValue(req.headers.cookie, COOKIE);
  const [id, expires, mac] = token ? token.split('.') : [];
  if (!/^[a-f0-9]{32}$/.test(id || '') || !/^\d{13}$/.test(expires || '') || !mac) return null;
  const expected = Buffer.from(sign(`${id}.${expires}`));
  const given = Buffer.from(mac);
  if (given.length !== expected.length || !timingSafeEqual(given, expected) || +expires <= now) return null;
  return { id, expires: +expires };
}

function cookieValue(header, name) {
  for (const part of String(header || '').split(';')) {
    const [key, ...value] = part.trim().split('=');
    if (key === name) return value.join('=');
  }
  return null;
}

export function sessionCookie(req, token) {
  const secure = process.env.TRUST_PROXY || req.socket?.encrypted ? '; Secure' : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${LIFETIME_MS / 1000}${secure}`;
}

// Pages: start a session for a new visitor, renew one that is about to expire.
export function ensureSession(req, res, now = Date.now()) {
  const session = sessionOf(req, now);
  if (!session || session.expires - now < RENEW_MS) res.setHeader('Set-Cookie', sessionCookie(req, newToken(session?.id, now)));
}

const LOOPBACK = /^(127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/;
export const isLocalCall = (req) => LOOPBACK.test(req.socket?.remoteAddress || '') && !req.headers['x-forwarded-for'];

// API calls must come from this site's own pages: a cross-site request is refused even if the browser sent a cookie.
export function isSameOrigin(req) {
  const site = req.headers['sec-fetch-site'];
  if (site && site !== 'same-origin' && site !== 'none') return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

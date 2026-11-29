// HTTP building blocks: security headers, request body limits and parsing, per-IP rate limiting, JSON responses.
import { createHash } from 'node:crypto';

// Only the exact CDN packages the pages load (not all of jsDelivr), so the CSP cannot be bypassed via other packages.
const CDN_SCRIPTS = ['https://cdn.jsdelivr.net/npm/three@0.160.0/', 'https://cdn.jsdelivr.net/npm/imagetracerjs@1.2.6/'];

// Non-HTML responses (JSON, images, audio) get a CSP that allows nothing.
export const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

// Security headers (Aikido findings): CSP with hashes of the page's inline scripts, HSTS, no framing, no sniffing.
export function securityHeaders(html = '') {
  return {
    'Content-Security-Policy': pageCsp(inlineScriptHashes(html)),
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
    'X-Frame-Options': 'DENY',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'microphone=(self), camera=(), geolocation=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
}

const inlineScriptHashes = (html) => [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)]
  .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);

const pageCsp = (hashes) => [
  "default-src 'self'",
  `script-src 'self' ${CDN_SCRIPTS.join(' ')} ${hashes.join(' ')}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  'font-src https://fonts.gstatic.com',
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "connect-src 'self' https://cdn.jsdelivr.net",
  "object-src 'none'", "base-uri 'self'", "frame-ancestors 'none'", "form-action 'self'",
].join('; ');

const KB = 1024;
const MB = KB * KB;

// Small JSON by default; larger only where images or audio are uploaded.
export function bodyLimit(path) {
  if (path === '/api/voice/listen') return 6 * MB; // ~80 s of 24 kHz speech
  if (path === '/api/examples') return 12 * MB;
  if (path === '/api/manuals') return 4 * MB; // MANUAL_LIMITS.chars
  if (/^\/api\/(vision|manual|f13)\//.test(path)) return 4 * MB;
  return 256 * KB;
}

export const httpError = (status, message) => Object.assign(new Error(message), { status });

export async function readBody(req, limit) {
  if (+req.headers['content-length'] > limit) throw httpError(413, 'Body too large');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw httpError(413, 'Body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// Bodies are untrusted: invalid JSON is a 400, and only a plain JSON object is accepted.
export async function readJson(req, limit) {
  const text = (await readBody(req, limit)).toString('utf8') || '{}';
  let value;
  try { value = JSON.parse(text); } catch { throw httpError(400, 'Invalid JSON'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw httpError(400, 'Expected a JSON object');
  return value;
}

export function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

export function sendError(res, error) {
  const status = error.code === 'ENOENT' || error.code === 'EISDIR' ? 404 : error.status || 500;
  if (status === 500) console.error('Server error:', error); // details stay in the server log
  if (res.headersSent) return res.end();
  const message = status === 404 ? 'Not found' : status === 500 ? 'Internal server error' : error.message;
  sendJson(res, status, { error: message, ...(error.apiCode && { code: error.apiCode }) });
}

// In-memory limit per key (an IP or a session) and window. The table of keys is bounded: when it is full, expired
// entries go first, then the oldest.
export function createRateLimiter({ max, windowMs, maxKeys = 50_000 }) {
  const hits = new Map();
  const forget = (now) => { for (const [key, h] of hits) if (now - h.start > windowMs) hits.delete(key); };
  setInterval(() => forget(Date.now()), windowMs).unref();
  return {
    isLimited(key, now = Date.now()) {
      const h = hits.get(key);
      if (!h || now - h.start > windowMs) {
        if (!h && hits.size >= maxKeys) { forget(now); if (hits.size >= maxKeys) hits.delete(hits.keys().next().value); }
        hits.set(key, { start: now, n: 1 });
        return false;
      }
      return ++h.n > max;
    },
  };
}

// One budget for the whole deployment: at most max calls per window and at most `parallel` running at once, whoever
// makes them. Paid model routes go through it, so many clients together cannot run up the provider bill.
export function createBudget({ max, windowMs, parallel }) {
  let start = 0, used = 0, running = 0;
  return {
    // A release function when the call may run, or null when the budget is spent or too many calls are running.
    take(now = Date.now()) {
      if (now - start > windowMs) { start = now; used = 0; }
      if (used >= max || running >= parallel) return null;
      used++; running++;
      let released = false;
      return () => { if (!released) { released = true; running--; } };
    },
  };
}

// The client address. Behind the reverse proxy (TRUST_PROXY=1) only a request that really comes from a proxy on a
// private network is trusted, and then the last X-Forwarded-For entry is used: the address the proxy itself saw.
// Entries a client writes into the header come before it and are ignored.
const PRIVATE = /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd][0-9a-f]{2}:|::ffff:(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.)/i;
export function clientIp(req) {
  const peer = req.socket.remoteAddress || '?';
  if (!process.env.TRUST_PROXY || !PRIVATE.test(peer)) return peer;
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map((s) => s.trim()).filter(Boolean);
  const last = forwarded.at(-1) || '';
  return /^[0-9a-f.:]{2,45}$/i.test(last) ? last : peer;
}

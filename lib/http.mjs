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

// In-memory per-IP limit for the routes that call paid AI APIs.
export function createRateLimiter({ max, windowMs }) {
  const hits = new Map();
  const forget = (now) => { for (const [ip, h] of hits) if (now - h.start > windowMs) hits.delete(ip); };
  setInterval(() => forget(Date.now()), windowMs).unref();
  return {
    isLimited(ip, now = Date.now()) {
      const h = hits.get(ip);
      if (!h || now - h.start > windowMs) { hits.set(ip, { start: now, n: 1 }); return false; }
      return ++h.n > max;
    },
  };
}

export const clientIp = (req) => (process.env.TRUST_PROXY && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';

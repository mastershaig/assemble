import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { bodyLimit, createRateLimiter, readJson, securityHeaders } from '../lib/http.mjs';
import { isDataImage, isText, ROUTES } from '../lib/routes.mjs';
import { PUBLIC_ROOT, resolvePublicFile } from '../lib/static.mjs';

const fakeRequest = (text, headers = {}) => ({ headers, async *[Symbol.asyncIterator]() { yield Buffer.from(text); } });

test('body limits are small by default and larger only for uploads', () => {
  assert.equal(bodyLimit('/api/vision/describe'), 4 * 1024 * 1024);
  assert.equal(bodyLimit('/api/manual/edit'), 4 * 1024 * 1024);
  assert.equal(bodyLimit('/api/f13/draw'), 4 * 1024 * 1024);
  assert.equal(bodyLimit('/api/voice/listen'), 6 * 1024 * 1024);
  assert.equal(bodyLimit('/api/examples'), 12 * 1024 * 1024);
  assert.equal(bodyLimit('/api/voice/speak'), 256 * 1024);
});

test('readJson accepts a plain object', async () => {
  assert.deepEqual(await readJson(fakeRequest('{"a":1}'), 100), { a: 1 });
  assert.deepEqual(await readJson(fakeRequest(''), 100), {});
});

test('readJson rejects invalid JSON, arrays, null and oversized bodies', async () => {
  await assert.rejects(readJson(fakeRequest('{oops'), 100), { status: 400, message: 'Invalid JSON' });
  await assert.rejects(readJson(fakeRequest('[1,2]'), 100), { status: 400 });
  await assert.rejects(readJson(fakeRequest('null'), 100), { status: 400 });
  await assert.rejects(readJson(fakeRequest('{"a":"xxxxxxxx"}'), 5), { status: 413 });
  await assert.rejects(readJson(fakeRequest('{}', { 'content-length': '999' }), 5), { status: 413 });
});

test('static files resolve inside public/ only', () => {
  assert.deepEqual(resolvePublicFile('/'), { full: join(PUBLIC_ROOT, 'assemble.html'), type: 'text/html' });
  assert.equal(resolvePublicFile('/bench').full, join(PUBLIC_ROOT, 'bench.html'));
  assert.equal(resolvePublicFile('/samples/bookcase.jpg').type, 'image/jpeg');
});

test('static guard refuses traversal, dotfiles, _private folders and unknown types', () => {
  for (const path of ['/../server.mjs', '/.env', '/x/.git/config.json', '/_eval/bench/truth.json', '/examples/_x.json', '/server.mjs', '/a.exe', '/a\0.html', '/studio', '/fig1']) {
    assert.equal(resolvePublicFile(path), null, path);
  }
});

test('parent-directory segments are clamped to public/', () => {
  assert.equal(resolvePublicFile('/../../etc/passwd.json').full, join(PUBLIC_ROOT, 'etc', 'passwd.json'));
});

test('rate limiter allows max requests per window, per IP', () => {
  const limiter = createRateLimiter({ max: 2, windowMs: 1000 });
  assert.equal(limiter.isLimited('a', 0), false);
  assert.equal(limiter.isLimited('a', 10), false);
  assert.equal(limiter.isLimited('a', 20), true);
  assert.equal(limiter.isLimited('b', 20), false);
  assert.equal(limiter.isLimited('a', 1500), false);
});

test('page CSP allows inline scripts only by hash', () => {
  const csp = securityHeaders('<script>alert(1)</script><script src="x.js"></script>')['Content-Security-Policy'];
  assert.match(csp, /'sha256-[A-Za-z0-9+/=]+'/);
  assert.equal((csp.match(/sha256-/g) || []).length, 1);
  assert.doesNotMatch(csp, /unsafe-eval/);
});

test('input validators', () => {
  assert.ok(isText('abc', 3));
  assert.ok(!isText('', 3) && !isText('abcd', 3) && !isText(4, 3));
  assert.ok(isDataImage('data:image/png;base64,AAAA'));
  assert.ok(!isDataImage('data:image/svg+xml;base64,AAAA') && !isDataImage('https://x/y.png'));
});

test('only the Assemble API is exposed', () => {
  assert.deepEqual([...ROUTES.keys()].map((k) => k.split(' ')[1].split('/')[2]).filter((v, i, a) => a.indexOf(v) === i).sort(), ['examples', 'f13', 'guide', 'manual', 'manuals', 'research', 'vision', 'voice']);
});

test('client IP: forwarded addresses count only from a private proxy, and only the entry it added', async () => {
  const { clientIp } = await import('../lib/http.mjs');
  const req = (peer, xff) => ({ socket: { remoteAddress: peer }, headers: xff ? { 'x-forwarded-for': xff } : {} });
  process.env.TRUST_PROXY = '1';
  try {
    assert.equal(clientIp(req('172.18.0.2', '6.6.6.6, 1.2.3.4')), '1.2.3.4');
    assert.equal(clientIp(req('8.8.8.8', '6.6.6.6')), '8.8.8.8');
  } finally { delete process.env.TRUST_PROXY; }
  assert.equal(clientIp(req('172.18.0.2', '1.2.3.4')), '172.18.0.2');
});

test('provider budget caps calls per window and calls at once', async () => {
  const { createBudget } = await import('../lib/http.mjs');
  const budget = createBudget({ max: 3, windowMs: 1000, parallel: 2 });
  const a = budget.take(0), b = budget.take(0);
  assert.ok(a && b);
  assert.equal(budget.take(0), null); // two running
  a();
  assert.ok(budget.take(0));
  assert.equal(budget.take(0), null); // three used this window
  b();
  assert.ok(budget.take(2000));
});

test('sessions: signed cookies are accepted, forged or expired ones are not', async () => {
  const { newToken, sessionOf } = await import('../lib/session.mjs');
  const token = newToken(undefined, 1_000_000_000_000);
  const req = (t) => ({ headers: { cookie: `x=1; assemble_session=${t}` } });
  assert.ok(sessionOf(req(token), 1_000_000_000_000));
  assert.equal(sessionOf(req(token.slice(0, -2) + 'aa'), 1_000_000_000_000), null);
  assert.equal(sessionOf(req(token), 1_000_000_000_000 + 13 * 3600_000), null);
  assert.equal(sessionOf({ headers: {} }), null);
});

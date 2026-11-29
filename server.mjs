// Assemble server: static pages from public/ and the JSON API in lib/routes.mjs.
// Env (.env): F13_API_KEY, F13_API_URL, F13_MODEL, GEMINI_API_KEY, GRADIUM_API_KEY, TAVILY_API_KEY, PORT, RATE_LIMIT, NO_CACHE,
// PAID_LIMIT, PROVIDER_BUDGET, PROVIDER_PARALLEL, SESSION_SECRET, TRUST_PROXY
import http from 'node:http';
import { API_CSP, bodyLimit, clientIp, createBudget, createRateLimiter, readBody, readJson, securityHeaders, sendError, sendJson } from './lib/http.mjs';
import { PAID_ROUTES, ROUTES } from './lib/routes.mjs';
import { isLocalCall, isSameOrigin, sessionCookie, sessionOf, newToken } from './lib/session.mjs';
import { serveStatic } from './lib/static.mjs';

const PORT = process.env.PORT || 5173;
const HOUR = 60 * 60_000;
// Every API call: per IP and per session, per minute. Paid model calls: also per IP and per session, per hour, and a
// cap on paid requests at once in this process. The aggregate Gemini/F13 spend is bounded below the routes: every
// provider attempt (retries and fan-out included) passes withinBudget in lib/provider-budget.mjs, an hourly count shared
// by every process and container of the deployment (a counter file in the mounted cache folder), so no route, visitor
// or instance can push the deployment past PROVIDER_CALLS attempts per hour.
const limiter = createRateLimiter({ max: +process.env.RATE_LIMIT || 120, windowMs: 60_000 });
const paidLimiter = createRateLimiter({ max: +process.env.PAID_LIMIT || 600, windowMs: HOUR });
const providerBudget = createBudget({ max: +process.env.PROVIDER_BUDGET || 5000, windowMs: HOUR, parallel: +process.env.PROVIDER_PARALLEL || 48 });

http.createServer(async (req, res) => {
  try {
    setDefaultHeaders(res);
    const url = new URL(req.url, 'http://localhost');
    const route = ROUTES.get(`${req.method} ${url.pathname}`);
    if (!route) return await serveStatic(req, res); // pages also start the visitor's session
    if (!isSameOrigin(req)) return sendJson(res, 403, { error: 'Requests must come from this site' });
    const session = sessionOf(req);
    if (!session && !isLocalCall(req)) return sendJson(res, 401, { error: 'Your session has expired, please reload the page' });
    if (session && session.expires - Date.now() < HOUR) res.setHeader('Set-Cookie', sessionCookie(req, newToken(session.id)));
    const keys = [clientIp(req), session && `s:${session.id}`].filter(Boolean);
    if (keys.some((key) => limiter.isLimited(key))) return tooManyRequests(res);
    const paid = PAID_ROUTES.has(`${req.method} ${url.pathname}`);
    if (paid && keys.some((key) => paidLimiter.isLimited(key))) return tooManyRequests(res, 'You have made many guides this hour, please wait a while');
    const release = paid ? providerBudget.take() : () => {};
    if (!release) return sendJson(res, 503, { error: 'Assemble is very busy right now, please try again in a few minutes' });
    try {
      const limit = bodyLimit(url.pathname);
      const answer = await route({ req, res, url, json: () => readJson(req, limit), body: () => readBody(req, limit) });
      if (answer !== undefined) sendJson(res, 200, answer);
    } finally {
      release();
    }
  } catch (e) {
    sendError(res, e);
  }
}).listen(PORT, () => console.log(`Assemble on http://localhost:${PORT}  (${services()})`));

// Every response gets the security headers with a CSP that allows nothing; HTML pages replace it with their own.
function setDefaultHeaders(res) {
  for (const [name, value] of Object.entries(securityHeaders())) res.setHeader(name, name === 'Content-Security-Policy' ? API_CSP : value);
}

function tooManyRequests(res, error = 'Too many requests, please wait a minute') {
  res.setHeader('Retry-After', '60');
  sendJson(res, 429, { error });
}

const services = () => [['F13 Espresso', 'F13_API_KEY'], ['Gemini', 'GEMINI_API_KEY'], ['Gradium', 'GRADIUM_API_KEY'], ['Tavily', 'TAVILY_API_KEY']]
  .map(([name, key]) => `${name} ${process.env[key] ? 'ON' : 'off'}`).join(' · ');

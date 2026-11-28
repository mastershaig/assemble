// Assemble server: static pages from public/ and the JSON API in lib/routes.mjs.
// Env (.env): F13_API_KEY, F13_API_URL, F13_MODEL, GEMINI_API_KEY, GRADIUM_API_KEY, TAVILY_API_KEY, PORT, RATE_LIMIT, NO_CACHE
import http from 'node:http';
import { API_CSP, bodyLimit, clientIp, createRateLimiter, readBody, readJson, securityHeaders, sendError, sendJson } from './lib/http.mjs';
import { ROUTES } from './lib/routes.mjs';
import { serveStatic } from './lib/static.mjs';

const PORT = process.env.PORT || 5173;
const limiter = createRateLimiter({ max: +process.env.RATE_LIMIT || 120, windowMs: 60_000 });

http.createServer(async (req, res) => {
  try {
    setDefaultHeaders(res);
    const url = new URL(req.url, 'http://localhost');
    const route = ROUTES.get(`${req.method} ${url.pathname}`);
    if (!route) return await serveStatic(req, res);
    if (limiter.isLimited(clientIp(req))) return tooManyRequests(res);
    const limit = bodyLimit(url.pathname);
    const answer = await route({ req, res, url, json: () => readJson(req, limit), body: () => readBody(req, limit) });
    if (answer !== undefined) sendJson(res, 200, answer);
  } catch (e) {
    sendError(res, e);
  }
}).listen(PORT, () => console.log(`Assemble on http://localhost:${PORT}  (${services()})`));

// Every response gets the security headers with a CSP that allows nothing; HTML pages replace it with their own.
function setDefaultHeaders(res) {
  for (const [name, value] of Object.entries(securityHeaders())) res.setHeader(name, name === 'Content-Security-Policy' ? API_CSP : value);
}

function tooManyRequests(res) {
  res.setHeader('Retry-After', '60');
  sendJson(res, 429, { error: 'Too many requests, please wait a minute' });
}

const services = () => [['F13 Espresso', 'F13_API_KEY'], ['Gemini', 'GEMINI_API_KEY'], ['Gradium', 'GRADIUM_API_KEY'], ['Tavily', 'TAVILY_API_KEY']]
  .map(([name, key]) => `${name} ${process.env[key] ? 'ON' : 'off'}`).join(' · ');

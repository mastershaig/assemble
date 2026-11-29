// Outbound requests for the benchmark collectors. URLs come from catalogue data and product pages, so each one must be
// https on a host the collector expects (redirects are checked hop by hop), and every response body is read with a
// size cap and a time limit instead of being buffered whole.
const MB = 1024 * 1024;
export const LIMITS = { html: 8 * MB, json: 8 * MB, image: 20 * MB, pdf: 80 * MB };

const allowedHost = (host, hosts) => hosts.some((h) => (h.startsWith('.') ? host.endsWith(h) || host === h.slice(1) : host === h));

export function checkUrl(url, hosts) {
  let u;
  try { u = new URL(url); } catch { throw Object.assign(new Error(`bad URL ${String(url).slice(0, 100)}`), { final: true }); }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443') || !allowedHost(u.hostname.toLowerCase(), hosts)) {
    throw Object.assign(new Error(`host not allowed: ${u.hostname}`), { final: true });
  }
  return u;
}

// fetch(url) restricted to hosts; returns { ok, status, headers, url, bytes() } where bytes() stops at maxBytes.
export async function safeFetch(url, { hosts, maxBytes, headers = {}, timeout = 30_000 }) {
  const signal = AbortSignal.timeout(timeout);
  let current = checkUrl(url, hosts);
  for (let hop = 0; ; hop++) {
    const res = await fetch(current, { headers, signal, redirect: 'manual' });
    const location = res.headers.get('location');
    if (res.status >= 300 && res.status < 400 && location) {
      if (hop >= 5) throw new Error('too many redirects');
      await res.body?.cancel();
      current = checkUrl(new URL(location, current).href, hosts);
      continue;
    }
    return { ok: res.ok, status: res.status, headers: res.headers, url: current.href, bytes: () => readCapped(res, maxBytes) };
  }
}

async function readCapped(res, maxBytes) {
  if (+res.headers.get('content-length') > maxBytes) { await res.body?.cancel(); throw new Error(`response over ${maxBytes} bytes`); }
  const chunks = [];
  let size = 0;
  for await (const chunk of res.body || []) {
    size += chunk.length;
    if (size > maxBytes) throw new Error(`response over ${maxBytes} bytes`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

// Optional DNS fallback for flaky venue Wi-Fi: when the system resolver fails, resolve names over DNS-over-HTTPS
// (Cloudflare, reached by IP so it needs no DNS itself). Load with: node --import ./lib/doh.mjs server.mjs
import dns from 'node:dns';

const system = dns.lookup;
const cache = new Map();

async function doh(name) {
  const hit = cache.get(name);
  if (hit && hit.until > Date.now()) return hit.ips;
  for (const host of ['1.1.1.1', '8.8.8.8']) {
    try {
      const r = await fetch(`https://${host}/${host === '1.1.1.1' ? 'dns-query' : 'resolve'}?name=${encodeURIComponent(name)}&type=A`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000) });
      const d = await r.json();
      const ans = (d.Answer || []).filter((a) => a.type === 1);
      if (!ans.length) continue;
      const ips = ans.map((a) => a.data);
      cache.set(name, { ips, until: Date.now() + Math.max(30, Math.min(...ans.map((a) => a.TTL))) * 1000 });
      return ips;
    } catch {}
  }
  throw Object.assign(new Error(`DoH could not resolve ${name}`), { code: 'ENOTFOUND' });
}

dns.lookup = function lookup(name, options, cb) {
  if (typeof options === 'function') { cb = options; options = {}; }
  const opts = typeof options === 'number' ? { family: options } : options || {};
  system.call(dns, name, opts, (err, address, family) => {
    if (!err) return cb(null, address, family);
    if (opts.family === 6) return cb(err);
    doh(name).then((ips) => (opts.all ? cb(null, ips.map((a) => ({ address: a, family: 4 }))) : cb(null, ips[0], 4)), () => cb(err));
  });
};

// Tavily: one real, sourced fact per level, so the narration is grounded rather than invented.
const cache = new Map();

export async function fact(subject) {
  const key = process.env.TAVILY_API_KEY;
  if (!key || !subject) return null;
  if (cache.has(subject)) return cache.get(subject);
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: `surprising science fact about ${subject}`, include_answer: 'basic', max_results: 3, search_depth: 'basic', exclude_domains: ['youtube.com', 'tiktok.com', 'reddit.com', 'quora.com', 'facebook.com', 'instagram.com', 'pinterest.com', 'x.com'] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) return null;
  const d = await res.json();
  let text = (d.answer || d.results?.[0]?.content || '').split(/(?<=[.!?])\s/)[0].trim();
  if (text.length > 220) text = text.slice(0, 217).replace(/\s\S*$/, '') + '…';
  if (!text) return null;
  const src = d.results?.[0];
  const out = { text, url: src?.url, site: src?.url ? new URL(src.url).hostname.replace(/^www\./, '') : null };
  cache.set(subject, out);
  return out;
}

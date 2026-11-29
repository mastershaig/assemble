// Tavily: looks the product up on the web (official assembly instructions, hardware, tools), so the plan can follow the
// real product instead of a guess. The answer is context for the planner, never shown as fact without its sources.
import { cached } from './cache.mjs';

const MAX_SUMMARY = 700;
const MAX_SOURCES = 3;
const NOISY_SITES = ['youtube.com', 'tiktok.com', 'reddit.com', 'quora.com', 'facebook.com', 'instagram.com', 'pinterest.com', 'x.com'];

export const isResearchConfigured = () => Boolean(process.env.TAVILY_API_KEY);

export function researchProduct(subject) {
  const query = `${subject} assembly instructions: hardware (screws, dowels, cam locks, bolts), tools and number of steps`;
  return cached('research', query, async () => summarise(await searchTavily(query)));
}

async function searchTavily(query) {
  const res = await fetch('https://api.tavily.com/search', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.TAVILY_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, include_answer: 'advanced', max_results: 5, search_depth: 'advanced', exclude_domains: NOISY_SITES }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Tavily ${res.status}`);
  return res.json();
}

// Spam mirrors show up as hosts like "iw1axr.eulandy.example.com": a random first label (digits inside letters) or
// a deep subdomain chain. Real shops and manuals live on short, plain hostnames.
function looksLikeSpam(url) {
  const labels = siteOf(url).split('.');
  return !labels[0] || labels.length > 4 || /[a-z]\d|\d[a-z]/i.test(labels[0]) || (labels.length > 3 && labels[0].length <= 6);
}

function summarise({ answer, results: all = [] }) {
  const results = all.filter((r) => !looksLikeSpam(r.url));
  const summary = shorten(answer || results[0]?.content || '', MAX_SUMMARY);
  const sources = results.slice(0, MAX_SOURCES).map(({ title, url }) => ({ title: String(title || '').slice(0, 120), site: siteOf(url), url }));
  return { summary, sources: summary ? sources : [] };
}

const shorten = (text, max) => (text.length <= max ? text : text.slice(0, max - 1).replace(/\s\S*$/, '') + '…');
const siteOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

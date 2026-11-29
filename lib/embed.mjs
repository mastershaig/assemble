// Gemini text embeddings (small vectors, compared by cosine similarity). Every request counts in the deployment-wide
// provider budget (lib/provider-budget.mjs).
import { withinBudget } from './provider-budget.mjs';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
export const EMBED_MODEL = 'gemini-embedding-001';
export const EMBED_DIMENSIONS = 256;
const BATCH = 100;

export async function embedTexts(texts) {
  const vectors = [];
  for (let start = 0; start < texts.length; start += BATCH) vectors.push(...(await embedBatch(texts.slice(start, start + BATCH))));
  return vectors;
}

async function embedBatch(texts) {
  const requests = texts.map((text) => ({ model: `models/${EMBED_MODEL}`, content: { parts: [{ text }] }, taskType: 'SEMANTIC_SIMILARITY', outputDimensionality: EMBED_DIMENSIONS }));
  return withinBudget(async () => {
    const res = await fetch(`${API}/${EMBED_MODEL}:batchEmbedContents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ requests }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`Gemini embeddings ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return (await res.json()).embeddings.map((e) => normalize(e.values));
  });
}

const normalize = (v) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };
export const cosine = (a, b) => a.reduce((sum, x, k) => sum + x * b[k], 0);

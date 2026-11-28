// Gemini paints the world around F13's characters: a seamless ground texture, a sky panorama,
// and a Lyria soundtrack for every game. Files are cached on disk and served from /media/.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const DIR = join(import.meta.dirname, '..', 'cache', 'media');
const inflight = new Map();

const KINDS = {
  ground: { model: 'gemini-3.1-flash-image', ext: 'jpg', prompt: (p) => `Seamless tileable top-down photo texture of ${p}. Photorealistic, natural, evenly lit, no objects, no people, no text, fills the whole frame.` },
  sky: { model: 'gemini-3.1-flash-image', ext: 'jpg', prompt: (p) => `Wide cinematic panoramic background of ${p}. Only distant sky and horizon scenery, no characters, no foreground objects, no text. Photorealistic, atmospheric, game background.` },
  // Spawn Learn: a full-frame 2D side-scroller background behind F13's characters.
  scene2d: { model: 'gemini-3.1-flash-image', ext: 'jpg', prompt: (p) => `Wide 16:9 background for a 2D side-scrolling kids' game: ${p}. Flat vector cartoon illustration, layered parallax depth, bright friendly colors, soft gradients, clean shapes. The lower fifth is a simple flat empty ground strip; nothing in the foreground. No characters, no people, no animals, no vehicles, no text, no UI.` },
  // First-person weapon view model on a key-able green background (cut out in the browser).
  viewmodel: { model: 'gemini-3.1-flash-image', ext: 'jpg', prompt: (p) => `First-person shooter view model, like a modern FPS game: the player's hands holding ${p}, seen from behind the shooter, the weapon pointing forward and slightly left toward the center of the screen, positioned in the lower right of a 16:9 frame, cropped by the bottom and right edges like a real FPS. High-quality realistic game render, dramatic lighting. The background must be a perfectly flat solid pure green (#00FF00) with nothing else: no scenery, no shadows on the background, no text.` },
  music: { model: 'lyria-3-pro-preview', ext: 'mp3', prompt: (p) => `${p}. Instrumental game soundtrack that loops well, energetic, about 30 seconds.` },
};

export async function media(kind, subject) {
  const k = KINDS[kind];
  if (!k || !subject || !process.env.GEMINI_API_KEY) return null;
  const id = createHash('sha1').update(kind + '|' + subject).digest('hex').slice(0, 20);
  const name = `${id}.${k.ext}`;
  try { await readFile(join(DIR, name)); return `/media/${name}`; } catch {}
  if (inflight.has(name)) return inflight.get(name);
  const job = (async () => {
   for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${k.model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ parts: [{ text: k.prompt(subject) }] }],
        ...(kind !== 'music' && { generationConfig: { responseModalities: ['IMAGE'] } }),
      }),
      signal: AbortSignal.timeout(120_000),
    });
    const d = await res.json();
    const part = d.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
    if (!part && attempt < 2) continue; // occasional empty answers: just ask again
    if (!part) throw new Error(d.error?.message || `Gemini gave no ${kind}`);
    await mkdir(DIR, { recursive: true });
    await writeFile(join(DIR, name), Buffer.from(part.inlineData.data, 'base64'));
    return `/media/${name}`;
   }
  })();
  inflight.set(name, job);
  try { return await job; } finally { inflight.delete(name); }
}

export async function file(name) {
  if (!/^[0-9a-f]{20}\.(jpg|mp3)$/.test(name)) return null;
  try { return await readFile(join(DIR, name)); } catch { return null; }
}

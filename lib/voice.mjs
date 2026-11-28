// Narration for the build video: Gradium TTS, Gemini TTS as a fallback, cached on disk as WAV.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CACHE_ROOT } from './cache.mjs';
import * as gradium from './gradium.mjs';
import { speakWithGemini } from './gemini.mjs';

export async function speak(text) {
  if (!text) return null;
  const file = join(CACHE_ROOT, 'v-' + createHash('sha1').update(text).digest('hex').slice(0, 16) + '.wav');
  try { return await readFile(file); } catch {}
  const wav = (await gradium.speak(text).catch(() => null)) || (await geminiWav(text));
  if (!wav) return null;
  await mkdir(CACHE_ROOT, { recursive: true });
  await writeFile(file, wav);
  return wav;
}

async function geminiWav(text) {
  const speech = await speakWithGemini(text);
  return speech && pcmToWav(speech.pcm, speech.rate);
}

// 16-bit mono PCM → a WAV file (44-byte RIFF header + samples).
export function pcmToWav(pcm, rate) {
  const head = Buffer.alloc(44);
  head.write('RIFF', 0); head.writeUInt32LE(36 + pcm.length, 4); head.write('WAVE', 8);
  head.write('fmt ', 12); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head, pcm]);
}

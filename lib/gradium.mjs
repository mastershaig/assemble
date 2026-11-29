// Gradium: narration voice (TTS) and dictation (ASR). Both count in the deployment-wide provider budget.
import { withinBudget } from './provider-budget.mjs';
const KEY = () => process.env.GRADIUM_API_KEY;
// Brianna: a warm, clear young American voice from Gradium's catalog, made for educational content.
export const VOICE = process.env.GRADIUM_VOICE || 'fggSYM_FGJ30QTTl';

export async function speak(text) {
  if (!KEY() || !text) return null;
  return withinBudget(() => speakNow(text));
}

async function speakNow(text) {
  const res = await fetch('https://api.gradium.ai/api/speech/tts', {
    method: 'POST',
    headers: { 'x-api-key': KEY(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voice_id: VOICE, output_format: 'wav', only_audio: true }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Gradium TTS ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// pcm: 16-bit mono little-endian at 24 kHz, one finished recording. Gradium's one-shot endpoint, made for complete
// clips; delay_in_frames 16 lets it hear a little more context per word (their recommended start, default 10).
export function transcribe(pcm, language = 'en') {
  if (!KEY()) return Promise.resolve(null);
  return withinBudget(() => transcribeNow(pcm, language));
}

async function transcribeNow(pcm, language) {
  const config = encodeURIComponent(JSON.stringify({ language, delay_in_frames: 16 }));
  const res = await fetch(`https://api.gradium.ai/api/speech/asr?input_format=pcm&json_config=${config}`, {
    method: 'POST',
    headers: { 'x-api-key': KEY(), 'Content-Type': 'audio/pcm' },
    body: pcm,
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Gradium ASR ${res.status}`);
  const lines = (await res.text()).split('\n').filter(Boolean).map((line) => JSON.parse(line));
  const failed = lines.find((m) => m.type === 'error');
  if (failed) throw new Error(failed.message || 'Gradium ASR error');
  return lines.filter((m) => m.type === 'text').map((m) => m.text).join(' ').replace(/\s+/g, ' ').trim();
}

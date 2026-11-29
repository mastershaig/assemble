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

// pcm: 16-bit mono little-endian at 24 kHz. Streams it to Gradium in 80 ms frames and returns the transcript.
export function transcribe(pcm, language = 'en') {
  if (!KEY()) return Promise.resolve(null);
  return withinBudget(() => transcribeNow(pcm, language));
}

function transcribeNow(pcm, language) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('wss://api.gradium.ai/api/speech/asr', { headers: { 'x-api-key': KEY() } });
    const words = [];
    let done = false;
    const finish = () => { if (done) return; done = true; clearTimeout(timer); try { ws.close(); } catch {} resolve(words.join(' ').replace(/\s+/g, ' ').trim()); };
    const timer = setTimeout(finish, 12_000);
    ws.onerror = (e) => { if (!done) { done = true; clearTimeout(timer); reject(new Error('Gradium ASR connection failed')); } };
    ws.onopen = () => ws.send(JSON.stringify({ type: 'setup', model_name: 'default', input_format: 'pcm', json_config: { language } }));
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.type === 'ready') {
        const frame = 1920 * 2;
        for (let i = 0; i < pcm.length; i += frame) ws.send(JSON.stringify({ type: 'audio', audio: pcm.subarray(i, i + frame).toString('base64') }));
        // a little trailing silence lets the model close the last word
        const silence = Buffer.alloc(frame);
        for (let i = 0; i < 12; i++) ws.send(JSON.stringify({ type: 'audio', audio: silence.toString('base64') }));
        ws.send(JSON.stringify({ type: 'end_of_stream' }));
      } else if (m.type === 'text') words.push(m.text);
      else if (m.type === 'end_of_stream') finish();
      else if (m.type === 'error') { done = true; clearTimeout(timer); reject(new Error(m.message || 'Gradium ASR error')); }
    };
    ws.onclose = finish;
  });
}

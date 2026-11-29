// Google Gemini client: text/JSON answers (with retries) and image generation. Every attempt is counted in the shared
// provider budget (lib/provider-budget.mjs).
import { withinBudget } from './provider-budget.mjs';
const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const RETRIES = 2;

export const imagePart = (dataUrl) => ({ inline_data: { mime_type: mimeOf(dataUrl), data: dataUrl.split(',')[1] } });
const mimeOf = (dataUrl) => dataUrl.slice(5, dataUrl.indexOf(';')) || 'image/jpeg';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function askGemini(system, parts, { json = true, temperature = 0.2, model } = {}) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY missing');
  const body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }], generationConfig: { ...(json && { responseMimeType: 'application/json' }), temperature } };
  for (let attempt = 0; ; attempt++) {
    try {
      const text = answerText(await generate(model || process.env.GEMINI_MODEL || 'gemini-3.5-flash', body, 90_000));
      return json ? JSON.parse(text) : text;
    } catch (e) {
      if (e.noRetry || attempt >= RETRIES) throw e;
      await wait(1200 * (attempt + 1));
    }
  }
}

// Returns the first image Gemini draws as a data URL, or null when it answered without one.
export async function drawWithGemini(prompt, dataUrl) {
  const body = { contents: [{ parts: [{ text: prompt }, imagePart(dataUrl)] }], generationConfig: { responseModalities: ['IMAGE'] } };
  const answer = await generate(process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image', body, 120_000);
  const image = answer.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
  if (image) return { image: `data:${image.inlineData.mimeType || 'image/png'};base64,${image.inlineData.data}` };
  return { image: null, error: answer.error?.message };
}

// Speech as raw 16-bit PCM plus its sample rate, or null.
export async function speakWithGemini(text) {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const body = {
    contents: [{ parts: [{ text: `Say this warmly, with playful wonder, like a nature documentary narrator who is having fun: ${text}` }] }],
    generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: process.env.GEMINI_VOICE || 'Aoede' } } } },
  };
  const answer = await generate(process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts', body, 30_000);
  const audio = answer.candidates?.[0]?.content?.parts?.find((p) => p.inlineData);
  if (!audio) return null;
  return { pcm: Buffer.from(audio.inlineData.data, 'base64'), rate: +(audio.inlineData.mimeType.match(/rate=(\d+)/) || [])[1] || 24000 };
}

function generate(model, body, timeoutMs) {
  return withinBudget(async () => {
    const res = await fetch(`${API}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.json();
  });
}

function answerText(answer) {
  const text = answer.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  if (!text) throw new Error(answer.error?.message || 'Gemini gave no answer');
  return text;
}

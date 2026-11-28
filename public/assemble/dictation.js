// Hold-to-talk: record while the button is held, then Gradium speech-to-text turns it into text.
const SAMPLE_RATE = 24000; // what the speech-to-text endpoint expects (16-bit mono PCM)
const MIN_SECONDS = 0.4;
let recording = null;
let listening = false;

// handlers: onText(text), onDenied() when the microphone is blocked, onMissed() when nothing was understood.
export function bindHoldToTalk(button, handlers) {
  button.onpointerdown = () => startRecording(button, handlers);
  if (!listening) { addEventListener('pointerup', finishRecording); listening = true; }
}

async function startRecording(button, handlers) {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
    const context = new AudioContext({ sampleRate: SAMPLE_RATE });
    const processor = context.createScriptProcessor(4096, 1, 1), chunks = [];
    processor.onaudioprocess = (e) => chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    context.createMediaStreamSource(stream).connect(processor);
    processor.connect(context.destination);
    recording = { stream, context, processor, chunks, button, handlers };
    button.classList.add('on');
  } catch { handlers.onDenied?.(); }
}

async function finishRecording() {
  if (!recording) return;
  const { stream, context, processor, chunks, button, handlers } = recording;
  recording = null;
  button.classList.remove('on');
  processor.disconnect();
  stream.getTracks().forEach((track) => track.stop());
  context.close();
  const samples = chunks.reduce((n, chunk) => n + chunk.length, 0);
  if (samples < SAMPLE_RATE * MIN_SECONDS) return;
  try {
    const { text } = await fetch('/api/voice/listen', { method: 'POST', body: toPcm16(chunks, samples).buffer }).then((r) => r.json());
    if (text) handlers.onText(text); else handlers.onMissed?.();
  } catch { handlers.onMissed?.(); }
}

function toPcm16(chunks, samples) {
  const pcm = new Int16Array(samples);
  let offset = 0;
  for (const chunk of chunks) for (const value of chunk) pcm[offset++] = Math.max(-1, Math.min(1, value)) * 0x7fff;
  return pcm;
}

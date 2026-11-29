// Hold-to-talk: record while the button is held, then Gradium speech-to-text turns it into text.
const SAMPLE_RATE = 24000; // what the speech-to-text endpoint expects (16-bit mono PCM)
const MIN_SECONDS = 0.4;
let recording = null; // the hold in progress: { button, handlers, released, stream?, context?, processor?, chunks? }
let listening = false;

// handlers: onText(text), onDenied() when the microphone is blocked, onMissed() when nothing was understood.
export function bindHoldToTalk(button, handlers) {
  button.onpointerdown = () => startRecording(button, handlers);
  if (!listening) { addEventListener('pointerup', finishRecording); addEventListener('pointercancel', finishRecording); listening = true; }
}

// The hold exists before the microphone is granted, so a release while the permission prompt is still open cancels
// it: audio is only ever captured while the button is held, and only the hold that is still active is sent.
async function startRecording(button, handlers) {
  if (recording) stopCapture(recording); // a second press never leaves an earlier stream running
  const hold = { button, handlers, released: false, chunks: [] };
  recording = hold;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
    hold.stream = stream;
    if (hold.released || recording !== hold) return stopCapture(hold);
    const context = new AudioContext({ sampleRate: SAMPLE_RATE });
    const processor = context.createScriptProcessor(4096, 1, 1);
    Object.assign(hold, { context, processor });
    processor.onaudioprocess = (e) => { if (!hold.released) hold.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
    context.createMediaStreamSource(stream).connect(processor);
    processor.connect(context.destination);
    button.classList.add('on');
  } catch {
    stopCapture(hold);
    if (recording === hold) recording = null;
    handlers.onDenied?.();
  }
}

function stopCapture(hold) {
  hold.released = true;
  hold.button.classList.remove('on');
  hold.processor?.disconnect();
  hold.stream?.getTracks().forEach((track) => track.stop());
  if (hold.context && hold.context.state !== 'closed') hold.context.close();
}

async function finishRecording() {
  const hold = recording;
  if (!hold) return;
  recording = null;
  const wasCapturing = Boolean(hold.processor) && !hold.released;
  stopCapture(hold);
  if (!wasCapturing) return; // released before the microphone opened: nothing was recorded, nothing is sent
  const { chunks, handlers } = hold;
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

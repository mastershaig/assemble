// Click-to-talk: one click starts recording (the button turns red), the next click stops it, and Gradium
// speech-to-text turns what was said into text. The button pulses while the text is on its way.
const SAMPLE_RATE = 24000; // what the speech-to-text endpoint expects (16-bit mono PCM)
const MIN_SECONDS = 0.4;
const MAX_SECONDS = 60; // a forgotten recording stops by itself
const IDLE_TITLE = 'Click to speak, click again to stop';
let recording = null; // the take in progress: { button, handlers, stopped, stream?, context?, processor?, chunks, timer }

// handlers: onText(text), onDenied() when the microphone is blocked, onMissed() when nothing was understood.
export function bindTalkButton(button, handlers) {
  button.title = IDLE_TITLE;
  button.setAttribute('aria-label', IDLE_TITLE);
  button.setAttribute('aria-pressed', 'false');
  button.onclick = (e) => {
    e.preventDefault();
    if (button.classList.contains('busy')) return; // still turning the last take into text
    if (recording?.button === button) finishRecording();
    else startRecording(button, handlers);
  };
}

async function startRecording(button, handlers) {
  if (recording) stopCapture(recording); // another mic was on: it stops, nothing of it is sent
  const take = { button, handlers, stopped: false, chunks: [] };
  recording = take;
  showState(button, 'on');
  take.timer = setTimeout(() => { if (recording === take) finishRecording(); }, MAX_SECONDS * 1000);
  // The audio context is made inside the click: made after the permission prompt, Chrome may keep it suspended
  // (no gesture any more) and the recording comes back silent.
  take.context = new AudioContext({ sampleRate: SAMPLE_RATE });
  take.context.resume().catch(() => {});
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
    take.stream = stream;
    if (take.stopped || recording !== take) return stopCapture(take); // clicked off while the permission prompt was open
    const { context } = take;
    const processor = context.createScriptProcessor(4096, 1, 1);
    take.processor = processor;
    processor.onaudioprocess = (e) => { if (!take.stopped) take.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
    context.createMediaStreamSource(stream).connect(processor);
    processor.connect(context.destination);
  } catch {
    stopCapture(take);
    if (recording === take) recording = null;
    handlers.onDenied?.();
  }
}

function stopCapture(take) {
  take.stopped = true;
  clearTimeout(take.timer);
  showState(take.button, 'idle');
  take.processor?.disconnect();
  take.stream?.getTracks().forEach((track) => track.stop());
  if (take.context && take.context.state !== 'closed') take.context.close();
}

async function finishRecording() {
  const take = recording;
  if (!take) return;
  recording = null;
  const wasCapturing = Boolean(take.processor) && !take.stopped;
  stopCapture(take);
  if (!wasCapturing) return; // stopped before the microphone opened: nothing was recorded, nothing is sent
  const { chunks, handlers, button } = take;
  const samples = chunks.reduce((n, chunk) => n + chunk.length, 0);
  if (samples < SAMPLE_RATE * MIN_SECONDS) return handlers.onMissed?.();
  showState(button, 'busy');
  try {
    const { text } = await fetch('/api/voice/listen', { method: 'POST', body: toPcm16(chunks, samples).buffer }).then((r) => r.json());
    if (text) handlers.onText(text); else handlers.onMissed?.();
  } catch { handlers.onMissed?.(); }
  finally { showState(button, 'idle'); }
}

function showState(button, state) {
  button.classList.toggle('on', state === 'on');
  button.classList.toggle('busy', state === 'busy');
  button.setAttribute('aria-pressed', String(state === 'on'));
  const title = state === 'on' ? 'Recording… click to stop' : state === 'busy' ? 'Writing down what you said…' : IDLE_TITLE;
  button.title = title;
  button.setAttribute('aria-label', title);
}

function toPcm16(chunks, samples) {
  const pcm = new Int16Array(samples);
  let offset = 0;
  for (const chunk of chunks) for (const value of chunk) pcm[offset++] = Math.max(-1, Math.min(1, value)) * 0x7fff;
  return pcm;
}

// Talk button, both ways: a quick click starts recording (the button turns red) and the next click stops it; press and
// hold records while held and stops on release. Gradium speech-to-text turns what was said into text.
const SAMPLE_RATE = 24000; // what the speech-to-text endpoint expects (16-bit mono PCM)
const SILENT = 0.01; // loudest sample below this: the microphone gave only silence
const MIN_SECONDS = 0.4;
const MAX_SECONDS = 60; // a forgotten recording stops by itself
const IDLE_TITLE = 'Click to speak, click again to stop (or hold while you speak)';
const HOLD_MS = 450; // pressed longer than this: a hold, so letting go stops the recording
let recording = null; // the take in progress: { button, handlers, stopped, stream?, context?, processor?, chunks, timer }

// handlers: onText(text), onDenied() when the microphone is blocked, onMissed(why) when nothing was understood.
export function bindTalkButton(button, handlers) {
  button.title = IDLE_TITLE;
  button.setAttribute('aria-label', IDLE_TITLE);
  button.setAttribute('aria-pressed', 'false');
  button.onclick = (e) => e.preventDefault();
  button.onpointerdown = (e) => {
    e.preventDefault();
    if (button.classList.contains('busy')) return; // still turning the last take into text
    if (recording?.button === button) return finishRecording(); // second click: stop
    startRecording(button, handlers);
    const pressedAt = Date.now();
    const release = () => {
      removeEventListener('pointerup', release);
      removeEventListener('pointercancel', release);
      if (Date.now() - pressedAt >= HOLD_MS && recording?.button === button) finishRecording(); // a hold ends on release
    };
    addEventListener('pointerup', release);
    addEventListener('pointercancel', release);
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
  // Recorded at the microphone's own rate (forcing 24 kHz can give silence in Chrome) and converted when sent.
  take.context = new AudioContext();
  take.context.resume().catch(() => {});
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
    take.stream = stream;
    if (take.stopped || recording !== take) return stopCapture(take); // clicked off while the permission prompt was open
    const { context } = take;
    const processor = context.createScriptProcessor(4096, 1, 1);
    take.processor = processor;
    processor.onaudioprocess = (e) => { if (!take.stopped) take.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0))); };
    // Kept on the take: an unreferenced microphone source is garbage-collected by Chrome and the recording goes
    // silent after a second or so.
    take.source = context.createMediaStreamSource(stream);
    take.source.connect(processor);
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
  take.source?.disconnect();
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
  const rate = take.context.sampleRate;
  const samples = chunks.reduce((n, chunk) => n + chunk.length, 0);
  if (samples < rate * MIN_SECONDS) return handlers.onMissed?.('That was too short: click the mic, speak, then click it again.');
  const loudest = chunks.reduce((max, chunk) => chunk.reduce((m, v) => Math.max(m, Math.abs(v)), max), 0);
  if (loudest < SILENT) return handlers.onMissed?.('I only heard silence: check which microphone your browser uses.');
  showState(button, 'busy');
  try {
    const res = await fetch('/api/voice/listen', { method: 'POST', body: toPcm16(chunks, samples, rate, Math.min(20, 0.9 / loudest)).buffer });
    const { text, error } = await res.json();
    if (text) handlers.onText(text); else handlers.onMissed?.(error ? `Speech-to-text failed: ${error}` : 'I did not catch any words, try again a bit closer to the mic.');
  } catch { handlers.onMissed?.('Speech-to-text is not reachable right now.'); }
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

// Float samples at the microphone's rate → 16-bit PCM at 24 kHz (linear interpolation), raised by gain so a quiet
// microphone still reaches full level.
function toPcm16(chunks, samples, rate, gain = 1) {
  const all = new Float32Array(samples);
  let offset = 0;
  for (const chunk of chunks) { all.set(chunk, offset); offset += chunk.length; }
  const step = rate / SAMPLE_RATE;
  const pcm = new Int16Array(Math.floor(samples / step));
  for (let i = 0; i < pcm.length; i++) {
    const at = i * step, k = Math.floor(at), next = all[Math.min(k + 1, samples - 1)];
    pcm[i] = Math.max(-1, Math.min(1, (all[k] + (next - all[k]) * (at - k)) * gain)) * 0x7fff;
  }
  return pcm;
}

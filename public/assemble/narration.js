// Spoken captions: Gradium voice from the server (cached per text), the browser's own speech as a fallback.
const MAX_RATE = 1.3;
const clips = new Map(); // caption text → Promise<object URL | null>
let playing = null;

// isWanted is checked again once the clip is ready, so a paused or muted video stays silent.
export function narrate(text, { rate, isWanted }) {
  stopNarration();
  clipFor(text).then((url) => {
    if (!isWanted()) return;
    if (!url) { speechSynthesis.speak(new SpeechSynthesisUtterance(text)); return; }
    playing = new Audio(url);
    playing.playbackRate = Math.min(MAX_RATE, rate);
    playing.play().catch(() => {});
  });
}

function clipFor(text) {
  if (!clips.has(text)) {
    clips.set(text, fetch('/api/voice/speak', { method: 'POST', body: JSON.stringify({ text }) })
      .then((r) => (r.status === 200 ? r.blob() : null))
      .then((blob) => blob && URL.createObjectURL(blob))
      .catch(() => null));
  }
  return clips.get(text);
}

export function stopNarration() {
  playing?.pause();
  speechSynthesis.cancel();
}

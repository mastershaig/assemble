// Spoken captions: Gradium voice from the server (cached per text), the browser's own speech as a fallback.
const MAX_RATE = 1.3;
const clips = new Map(); // caption text → Promise<object URL | null>
let playing = null;
let latest = 0; // only the newest caption may speak: fast clicks never stack two voices

// isWanted is checked again once the clip is ready, so a paused or muted video stays silent.
export function narrate(text, { rate, isWanted }) {
  stopNarration();
  const turn = latest;
  clipFor(text).then((url) => {
    if (turn !== latest || !isWanted()) return;
    if (!url) { speechSynthesis.speak(browserUtterance(text)); return; }
    playing = new Audio(url);
    playing.playbackRate = Math.min(MAX_RATE, rate);
    playing.play().catch(() => {});
  });
}

// Fallback when the server has no clip: the browser's own voice, a female English one when the system has it.
const FEMALE = /samantha|ava|allison|susan|victoria|karen|serena|moira|tessa|zira|aria|jenny|female|google us english|google uk english female/i;
function browserUtterance(text) {
  const say = new SpeechSynthesisUtterance(text);
  const english = speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang));
  say.voice = english.find((v) => FEMALE.test(v.name)) || english[0] || null;
  return say;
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
  latest += 1;
  playing?.pause();
  playing = null;
  speechSynthesis.cancel();
}

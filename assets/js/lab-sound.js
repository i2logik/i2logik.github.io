let audio;

export function enableSound() {
  if (!window.AudioContext) return false;
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") audio.resume();
    return true;
  } catch {
    return false;
  }
}

export function chime() {
  if (!audio) return;
  const now = audio.currentTime;
  for (const [frequency, delay] of [[660, 0], [880, .17]]) {
    const tone = audio.createOscillator();
    const gain = audio.createGain();
    const start = now + delay;
    tone.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(.09, start + .015);
    gain.gain.exponentialRampToValueAtTime(.0001, start + .85);
    tone.connect(gain).connect(audio.destination);
    tone.start(start);
    tone.stop(start + .85);
  }
}

export function pop() {
  if (!enableSound()) return;
  const sound = audio.createBuffer(1, Math.ceil(audio.sampleRate * .09), audio.sampleRate);
  const samples = sound.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const t = i / audio.sampleRate;
    const snap = (Math.random() - .5) * .25 * Math.exp(-180 * t);
    samples[i] = snap + .15 * Math.sin(2 * Math.PI * 145 * t) * Math.exp(-58 * t);
  }
  const source = audio.createBufferSource();
  source.buffer = sound;
  source.connect(audio.destination);
  source.start();
}

const player = document.querySelector("#player");
const canvas = player.querySelector("canvas");
const drawing = canvas.getContext("2d");
const clock = player.querySelector("time");
const track = player.querySelector("#track");
const slider = player.querySelector("input");
const tracks = [
  { title: "Loopback", root: 110, step: .169, bass: [0, -5, -2, -7], notes: [0, 7, 12, 15, 19, 15, 12, 7] },
  { title: "After hours", root: 130.81, step: .216, bass: [0, 3, -2, -5], notes: [12, 14, 7, 3, 10, 7, 3, 0] },
  { title: "Serial line", root: 98, step: .142, bass: [0, 5, 3, -2], notes: [0, 3, 7, 14, 12, 7, 15, 10] }
];
let audio;
let gain;
let meter;
let timer;
let frame;
let current = 0;

function title() {
  track.textContent = "0" + (current + 1) + "  " + tracks[current].title;
}
title();

function note(frequency, when, duration, type, level) {
  const tone = audio.createOscillator();
  const envelope = audio.createGain();
  tone.type = type;
  tone.frequency.value = frequency;
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(level, when + .014);
  envelope.gain.exponentialRampToValueAtTime(.0001, when + duration);
  tone.connect(envelope).connect(gain);
  tone.start(when);
  tone.stop(when + duration);
}

function play() {
  if (audio) return;
  audio = new AudioContext();
  gain = audio.createGain();
  gain.gain.value = slider.value / 100;
  meter = audio.createAnalyser();
  meter.fftSize = 512;
  gain.connect(meter).connect(audio.destination);
  const { root, bass, step, notes } = tracks[current];
  let next = .04;
  let beat = 0;
  function sequence() {
    if (next < audio.currentTime) next = audio.currentTime;
    while (next < audio.currentTime + .25) {
      const base = root * 2 ** (bass[Math.floor(beat / 16) % 4] / 12);
      if (beat % 4 === 0) note(base / 2, next, step * 6, "triangle", .46);
      note(base * 2 ** (1 + notes[beat % 8] / 12), next, step * 4, "sine", .185);
      if (beat % 4 === 3) note(base * 3, next + .04, step * 7, "triangle", .098);
      next += step;
      beat++;
    }
  }
  sequence();
  timer = setInterval(sequence, 100);
  const levels = new Uint8Array(meter.frequencyBinCount);
  function update() {
    const seconds = Math.floor(audio.currentTime);
    clock.textContent = String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
    drawing.clearRect(0, 0, canvas.width, canvas.height);
    meter.getByteFrequencyData(levels);
    drawing.fillStyle = "#86f189";
    for (let i = 0; i < 46; i++) drawing.fillRect(i * 4, 34, 3, -levels[i] / 7.5);
    frame = requestAnimationFrame(update);
  }
  update();
}

export function stopPlayer() {
  if (!audio) return;
  clearInterval(timer);
  cancelAnimationFrame(frame);
  audio.close();
  audio = null;
  drawing.clearRect(0, 0, canvas.width, canvas.height);
  clock.textContent = "00:00";
}

function change(delta) {
  const playing = !!audio;
  stopPlayer();
  current = (current + delta + tracks.length) % tracks.length;
  title();
  if (playing) play();
}
slider.oninput = () => {
  if (audio) gain.gain.setTargetAtTime(slider.value / 100, audio.currentTime, .025);
};
document.querySelector("#prev-track").onclick = () => change(-1);
document.querySelector("#next-track").onclick = () => change(1);
document.querySelector("#play").onclick = play;
document.querySelector("#stop").onclick = stopPlayer;

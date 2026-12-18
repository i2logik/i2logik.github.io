const player = document.querySelector("#player");
const canvas = player.querySelector("canvas");
const drawing = canvas.getContext("2d");
const clock = player.querySelector("time");
const track = player.querySelector("#track");
const playlist = player.querySelector("#playlist");
const slider = player.querySelector("input");
const tracks = [
  { title: "Northbridge", root: 110, step: .15625, bass: [0, -4, 3, -2, 0, -4, -5, -2], notes: [0, 7, 14, 12, 19, 15, 12, 7], lead: [19, 22, 26, 24, 19, 15, 14, 12] },
  { title: "Night Shift", root: 92.5, step: .1875, bass: [0, 3, -4, -5], notes: [12, 7, 3, 7, 14, 7, 3, 10], lead: [15, 14, 10, 12, 7, 10, 14, 19] },
  { title: "Crystal Oscillator", root: 123.47, step: .125, bass: [0, 0, -2, -4, -5, -5, -4, -2], notes: [0, 12, 7, 19, 10, 7, 15, 12], lead: [24, 22, 19, 14, 15, 12, 10, 14] },
  { title: "Last Train West", major: true, root: 130.81, step: .205, bass: [0, -5, -9, -2], notes: [4, 7, 12, 16, 19, 16, 14, 7], lead: [28, 26, 24, 19, 16, 14, 16, 19] },
  { title: "Loopback", root: 110, step: .169, bass: [0, -5, -2, -7], notes: [0, 7, 12, 15, 19, 15, 12, 7] },
  { title: "After hours", root: 130.81, step: .216, bass: [0, 3, -2, -5], notes: [12, 14, 7, 3, 10, 7, 3, 0] },
  { title: "Serial line", root: 98, step: .142, bass: [0, 5, 3, -2], notes: [0, 3, 7, 14, 12, 7, 15, 10] }
];
let audio;
let gain;
let meter;
let noise;
let synth;
let timer;
let frame;
let current = 0;

for (const [index, song] of tracks.entries()) {
  const button = document.createElement("button");
  button.textContent = String(index + 1).padStart(2, "0") + "  " + song.title;
  button.onclick = () => {
    change(index - current);
    play();
  };
  playlist.append(button);
}

function title() {
  track.textContent = playlist.children[current].textContent;
  for (const button of playlist.children) button.setAttribute("aria-current", button === playlist.children[current]);
}
title();

function note(frequency, when, duration, type, level, attack = .014, bus = gain) {
  const tone = audio.createOscillator();
  const envelope = audio.createGain();
  tone.type = type;
  tone.frequency.value = frequency;
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(level, when + attack);
  envelope.gain.exponentialRampToValueAtTime(.0001, when + duration);
  tone.connect(envelope).connect(bus);
  tone.start(when);
  tone.stop(when + duration);
}

function percussion(when, snare) {
  const source = audio.createBufferSource();
  source.buffer = noise;
  const filter = audio.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = snare ? 1350 : 7200;
  const envelope = audio.createGain();
  const end = when + (snare ? .23 : .065);
  envelope.gain.setValueAtTime(snare ? .23 : .073, when);
  envelope.gain.exponentialRampToValueAtTime(.0001, end);
  source.connect(filter).connect(envelope).connect(gain);
  source.start(when);
  source.stop(end);
  if (snare) note(181, when, .14, "triangle", .14, .002);
}

function arrange(song, tick, when) {
  const { root, step, notes, bass, lead } = song;
  const bar = Math.floor(tick / 16);
  const pos = tick % 16;
  const semitones = bass[bar % bass.length];
  const pitch = offset => root * 2 ** (offset / 12);
  const base = pitch(semitones);
  const drums = bar >= 4 && bar < 30 && (bar < 16 || bar >= 20);
  if (pos === 0) {
    const minor = song.major ? semitones === -9 : semitones === 0 || semitones === -5;
    for (const offset of [0, minor ? 3 : 4, 7, 14]) {
      const hz = pitch(semitones + offset);
      note(hz, when, step * 24, "triangle", .079, step * 4, synth);
      note(hz * 1.004, when, step * 23, "sawtooth", .029, step * 5, synth);
    }
  }
  if (pos % 2 === 0 || (bar >= 20 && bar < 28)) {
    const arp = notes[(pos + Math.floor(pos / 8) + (bar % 2)) % 8];
    note(pitch(arp + 12), when, step * 3, "triangle", pos % 4 ? .085 : .13, .01, synth);
  }
  if (bar >= 8 && bar < 30 && [0, 6, 10].includes(pos)) {
    const melody = lead[(bar * 2 + (pos === 6 ? 1 : pos === 10 ? 2 : 0)) % lead.length];
    note(pitch(melody), when, step * 7, "sine", .17, .045, synth);
    note(pitch(melody) * .997, when, step * 6, "sawtooth", .043, .06, synth);
  }
  if (!drums) return;
  if (pos % 2 === 0) note(base * (pos === 6 || pos === 14 ? 1 : .5), when, step * 3, "triangle", .32, .006);
  if (pos % 8 === 0 || pos === 11) {
    const kick = audio.createOscillator();
    const decay = audio.createGain();
    kick.frequency.setValueAtTime(136, when);
    kick.frequency.exponentialRampToValueAtTime(46, when + .087);
    decay.gain.setValueAtTime(.45, when);
    decay.gain.exponentialRampToValueAtTime(.0001, when + .3);
    kick.connect(decay).connect(gain);
    kick.start(when);
    kick.stop(when + .3);
  }
  if (pos % 8 === 4) percussion(when, true);
  if (pos % 4 === 2 || (bar % 4 === 3 && pos >= 13)) percussion(when, false);
}

function play() {
  if (audio) return;
  audio = new AudioContext();
  gain = audio.createGain();
  gain.gain.value = slider.value / 100;
  meter = audio.createAnalyser();
  meter.fftSize = 512;
  gain.connect(meter).connect(audio.destination);
  const song = tracks[current];
  const { root, bass, step, notes } = song;
  if (song.lead) {
    noise = audio.createBuffer(1, Math.ceil(audio.sampleRate * .25), audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    synth = audio.createBiquadFilter();
    synth.frequency.value = 2600;
    synth.connect(gain);
    const echo = audio.createDelay();
    echo.delayTime.value = step * 3;
    const feedback = audio.createGain();
    feedback.gain.value = .33;
    synth.connect(echo).connect(feedback).connect(echo);
    feedback.connect(gain);
  }
  let next = .04;
  let beat = 0;
  function sequence() {
    if (beat === 512 && audio.currentTime >= next) return change(1);
    if (next < audio.currentTime) next = audio.currentTime;
    while (beat < 512 && next < audio.currentTime + .25) {
      if (beat === 496) {
        gain.gain.setValueAtTime(gain.gain.value, next);
        gain.gain.linearRampToValueAtTime(0, next + step * 16);
      }
      if (song.lead) {
        arrange(song, beat++, next);
        next += step;
        continue;
      }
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

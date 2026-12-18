import { pitch } from "./tuner.js";

const amp = document.querySelector("#amp");
const clean = amp.querySelector("#clean");
const crunch = amp.querySelector("#crunch");
const knobs = amp.querySelectorAll(".knobs input");
const settings = { clean: {}, crunch: {} };
const gain = amp.querySelector("#gain");
const tone = amp.querySelector("#tone");
const reverb = amp.querySelector("#reverb");
const volume = amp.querySelector("#volume");
const delay = amp.querySelector("#delay");
const delayTime = amp.querySelector("#delay-time");
const repeats = amp.querySelector("#repeats");
const live = amp.querySelector("#live");
const device = amp.querySelector("#audio-device");
const output = amp.querySelector("#audio-output");
const status = amp.querySelector("#amp-status");
const tune = amp.querySelector("#tune");
const tuner = amp.querySelector("#tuner");
const mute = amp.querySelector("#tuner-mute");
const note = tuner.querySelector("#tuner-note");
const frequency = tuner.querySelector("#tuner-frequency");
const offset = tuner.querySelector("#tuner-offset");
const needle = tuner.querySelector(".tuner-scale i");
const latency = .001;
let activeChannel = clean;
let audio;
let source;
let analyser;
let timer;
let drive;
let mids;
let crunchDrive;
let speaker;
let crunchMix;
let cleanMix;
let filter;
let wet;
let echo;
let echoLevel;
let feedback;
let master;
let input;
let stream;
let request = 0;

function updateControls() {
  if (!audio) return;
  const time = audio.currentTime;
  const overdrive = activeChannel === crunch;
  const amount = gain.valueAsNumber / 100;
  const boost = Math.max(0, (gain.valueAsNumber - 40) / 60) ** 2;
  const toneLevel = tone.valueAsNumber / 100;
  drive.gain.setTargetAtTime(overdrive ? 2 + 26 * amount ** 2 : (.25 + 2.5 * amount) * (1 + boost), time, .01);
  input.frequency.setTargetAtTime(overdrive ? 155 : 65, time, .01);
  mids.gain.setTargetAtTime(overdrive ? 4.5 : 0, time, .01);
  crunchDrive.gain.setTargetAtTime(1.5 + amount * 4, time, .01);
  cleanMix.gain.setTargetAtTime(overdrive ? 0 : 1, time, .008);
  crunchMix.gain.setTargetAtTime(overdrive ? .62 : 0, time, .008);
  speaker.frequency.setTargetAtTime(3400 + 1700 * toneLevel, time, .01);
  filter.frequency.setTargetAtTime(overdrive ? 1550 * 3.5 ** toneLevel : 900 * 9 ** toneLevel, time, .01);
  wet.gain.setTargetAtTime(reverb.valueAsNumber / 100, time, .02);
  echo.delayTime.setTargetAtTime(delayTime.valueAsNumber / 1000, time, .03);
  echoLevel.gain.setTargetAtTime(delay.valueAsNumber / 100, time, .015);
  feedback.gain.setTargetAtTime(.75 * repeats.valueAsNumber / 100, time, .015);
  updateVolume();
}

function updateVolume() {
  if (!audio) return;
  const muted = !tuner.hidden && mute.checked;
  const level = (volume.valueAsNumber / 100) ** 1.4 * .72;
  master.gain.setTargetAtTime(muted ? 0 : level, audio.currentTime, .01);
}

function showPitch(result) {
  needle.hidden = !result;
  tuner.classList.toggle("in-tune", Boolean(result) && Math.abs(result.cents) <= 3);
  if (!result) {
    note.textContent = "";
    frequency.textContent = "";
    offset.textContent = source ? "Play one string" : "Input off";
    return;
  }
  note.textContent = result.name;
  frequency.textContent = result.frequency.toFixed(1) + " Hz";
  needle.style.left = (50 + result.cents) + "%";
  offset.textContent = (result.cents > 0 ? "+" : "") + result.cents + " cents";
}

function updateTuner() {
  clearInterval(timer);
  if (analyser) source.disconnect(analyser);
  analyser = null;
  if (tuner.hidden) return;
  showPitch(null);
  if (!source) return;
  analyser = audio.createAnalyser();
  analyser.fftSize = Math.min(32768, 2 ** Math.ceil(Math.log2(audio.sampleRate * .06)));
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples);
    showPitch(pitch(samples, audio.sampleRate));
  }, 80);
}

tune.onclick = () => {
  tuner.hidden = !tuner.hidden;
  tune.setAttribute("aria-pressed", !tuner.hidden);
  updateVolume();
  updateTuner();
};
mute.onchange = updateVolume;

function drawKnob(knob) {
  const range = Number(knob.max || 100) - Number(knob.min);
  const position = (knob.valueAsNumber - Number(knob.min)) / range;
  const label = knob.parentElement;
  label.style.setProperty("--angle", position * 270 + "deg");
  const value = knob === delayTime ? knob.value + " ms" : knob.value;
  label.querySelector("output").value = value;
  knob.setAttribute("aria-valuetext", value);
}

for (const channel of [clean, crunch]) {
  channel.onclick = () => {
    if (channel === activeChannel) return;
    for (const knob of knobs) {
      settings[activeChannel.id][knob.id] = knob.value;
      knob.value = settings[channel.id][knob.id] ?? knob.defaultValue;
      drawKnob(knob);
    }
    activeChannel.setAttribute("aria-pressed", "false");
    activeChannel = channel;
    activeChannel.setAttribute("aria-pressed", "true");
    updateControls();
  };
}

for (const knob of knobs) {
  const range = Number(knob.max || 100) - Number(knob.min);
  let start;
  drawKnob(knob);
  knob.oninput = () => {
    drawKnob(knob);
    updateControls();
  };
  knob.onpointerdown = event => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    knob.focus({ preventScroll: true });
    knob.setPointerCapture(event.pointerId);
    start = knob.valueAsNumber + (event.clientY - event.clientX) * range / 150;
  };
  knob.onpointermove = event => {
    if (!knob.hasPointerCapture(event.pointerId)) return;
    knob.value = start + (event.clientX - event.clientY) * range / 150;
    knob.oninput();
  };
}

function startAmp() {
  const options = { latencyHint: latency };
  if (output.value) options.sinkId = output.value;
  audio = new AudioContext(options);
  input = audio.createBiquadFilter();
  input.type = "highpass";
  input.frequency.value = 65;
  mids = audio.createBiquadFilter();
  mids.type = "peaking";
  mids.frequency.value = 780;
  mids.Q.value = .8;
  drive = audio.createGain();
  const saturation = audio.createWaveShaper();
  saturation.curve = Float32Array.from({ length: 4097 }, (_, i) => Math.tanh((i - 2048) / 1500));
  saturation.oversample = "2x";
  cleanMix = audio.createGain();
  crunchDrive = audio.createGain();
  const powerAmp = audio.createWaveShaper();
  powerAmp.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const sample = (i - 2048) / 2048;
    return Math.tanh(sample * (sample < 0 ? 1.5 : 2.1));
  });
  powerAmp.oversample = "2x";
  const cabinet = audio.createBiquadFilter();
  cabinet.type = "highpass";
  cabinet.frequency.value = 95;
  cabinet.Q.value = 2;
  speaker = audio.createBiquadFilter();
  speaker.type = "lowpass";
  speaker.Q.value = -3;
  crunchMix = audio.createGain();
  crunchMix.gain.value = 0;
  filter = audio.createBiquadFilter();
  filter.type = "lowpass";
  const room = audio.createConvolver();
  const impulse = audio.createBuffer(2, Math.floor(audio.sampleRate * 1.65), audio.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = impulse.getChannelData(channel);
    for (let i = 0; i < data.length; i++) data[i] = (2 * Math.random() - 1) * (1 - i / data.length) ** 3;
  }
  room.buffer = impulse;
  wet = audio.createGain();
  echo = audio.createDelay(1);
  echo.delayTime.value = delayTime.valueAsNumber / 1000;
  const damping = audio.createBiquadFilter();
  damping.type = "lowpass";
  damping.frequency.value = 4200;
  damping.Q.value = -3;
  feedback = audio.createGain();
  feedback.gain.value = 0;
  echoLevel = audio.createGain();
  echoLevel.gain.value = 0;
  master = audio.createGain();
  master.gain.value = 0;
  input.connect(mids).connect(drive).connect(saturation);
  saturation.connect(cleanMix).connect(filter);
  saturation.connect(crunchDrive).connect(powerAmp).connect(cabinet).connect(speaker).connect(crunchMix).connect(filter);
  filter.connect(master);
  filter.connect(room).connect(wet).connect(master);
  filter.connect(echo).connect(damping).connect(echoLevel).connect(master);
  damping.connect(feedback).connect(echo);
  master.connect(audio.destination);
  updateControls();
  return audio.resume();
}

function release(stream) {
  for (const track of stream.getTracks()) track.stop();
}

function stopAmp() {
  request++;
  if (stream) release(stream);
  stream = null;
  clearInterval(timer);
  analyser = null;
  source = null;
  showPitch(null);
  if (audio) audio.close();
  audio = null;
  output.disabled = device.disabled = false;
  if (device.hidden) output.hidden = true;
  live.textContent = device.hidden ? "Choose input" : "Start input";
  live.setAttribute("aria-pressed", "false");
  live.disabled = !navigator.mediaDevices?.getUserMedia;
  status.textContent = !isSecureContext ? "Live input needs HTTPS or localhost." :
    live.disabled ? "Live input is unavailable in this browser." : "Select your instrument interface and start input.";
}

stopAmp();
amp.addEventListener("close", stopAmp);
window.addEventListener("pagehide", stopAmp);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) stopAmp();
});

live.onclick = async () => {
  const running = Boolean(stream);
  stopAmp();
  if (running) return;
  const id = request;
  live.disabled = true;
  status.textContent = "Waiting for audio input…";
  try {
    if (device.hidden) {
      const permission = await navigator.mediaDevices.getUserMedia({ audio: true });
      try {
        if (request !== id) return;
        const devices = await navigator.mediaDevices.enumerateDevices();
        if (request !== id) return;
        const inputs = devices.filter(item => item.kind === "audioinput" && item.deviceId);
        if (!inputs.length) throw new Error("No audio inputs");
        device.replaceChildren(...inputs.map((item, i) => new Option(item.label || "Input " + (i + 1), item.deviceId)));
        device.hidden = false;
        const outputs = devices.filter(item => item.kind === "audiooutput" && item.deviceId && item.deviceId !== "default");
        if (outputs.length && "setSinkId" in AudioContext.prototype) {
          output.replaceChildren(new Option("System default", ""),
            ...outputs.map((item, i) => new Option(item.label || "Output " + (i + 1), item.deviceId)));
          output.hidden = false;
        }
      } finally {
        release(permission);
      }
      stopAmp();
      device.focus();
      return;
    }
    output.disabled = device.disabled = true;
    await startAmp();
    if (request !== id) return;
    const capture = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: { exact: device.value },
        latency: { ideal: latency },
        sampleRate: { ideal: audio.sampleRate },
        channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false
      }
    });
    if (request !== id) return release(capture);
    stream = capture;
    const track = stream.getAudioTracks()[0];
    track.onended = () => {
      device.hidden = true;
      stopAmp();
      status.textContent = "Audio input disconnected.";
    };
    source = audio.createMediaStreamSource(stream);
    source.connect(input);
    updateTuner();
    live.disabled = false;
    live.textContent = "Stop input";
    live.setAttribute("aria-pressed", "true");
    const times = [
      ["Input", track.getSettings().latency],
      ["Buffer", audio.baseLatency],
      ["Output", audio.outputLatency]
    ];
    const reported = times.filter(([, seconds]) => seconds > 0);
    status.textContent = reported.length
      ? reported.map(([name, seconds]) => name + " " + Math.round(seconds * 10000) / 10 + " ms").join(" · ")
      : "Live input · " + track.label;
  } catch (error) {
    if (request !== id) return;
    device.hidden = true;
    stopAmp();
    status.textContent = error.name === "NotAllowedError" ? "Audio input permission denied." : "Could not open the audio input.";
  }
};

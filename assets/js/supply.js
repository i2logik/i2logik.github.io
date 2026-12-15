import { pop } from "./lab-sound.js";

const bench = document.querySelector("#bench");
const panel = document.querySelector("#supply-control");
const label = document.querySelector("#supply-label");
const range = document.querySelector("#supply-range");
const output = document.querySelector("#supply-output");
const value = panel.querySelector("output");
const meter = document.querySelector("#supply-meter");
const voltageKnob = document.querySelector("#voltage-knob");
const currentKnob = document.querySelector("#current-knob");
const loadOhms = 5 / .428;
const brownoutVoltage = 4.5;
const tripVoltage = 6;
let voltage = 5;
let currentLimit = 1;
let enabled = true;
let knob;

function close() {
  panel.hidden = true;
  knob?.setAttribute("aria-expanded", "false");
  knob = null;
}

function trip() {
  close();
  enabled = false;
  voltage = 5;
  currentLimit = 1;
  bench.classList.add("tripped", "scorched");
  output.disabled = true;
  setTimeout(() => {
    bench.classList.remove("tripped");
    output.disabled = false;
  }, 3900);
  pop();
}

function update() {
  let volts = enabled ? Math.min(voltage, currentLimit * loadOhms) : 0;
  if (volts > tripVoltage) {
    trip();
    volts = 0;
  }
  meter.hidden = false;
  meter.firstElementChild.textContent = volts.toFixed(3) + " V";
  meter.lastElementChild.textContent = (volts / loadOhms).toFixed(3) + " A";
  bench.classList.toggle("output-off", !enabled);
  bench.classList.toggle("brownout", enabled && volts < brownoutVoltage);
  bench.dispatchEvent(new Event("powerchange"));
  output.textContent = enabled ? "Output on" : "Output off";
  output.setAttribute("aria-pressed", enabled);
  if (!knob) return;
  const units = knob === voltageKnob ? " V" : " A";
  value.textContent = range.valueAsNumber.toFixed(2) + units;
  range.setAttribute("aria-valuetext", value.textContent);
}

function position() {
  const bounds = voltageKnob.getBoundingClientRect();
  const left = bounds.left + bounds.width / 2 - panel.offsetWidth / 2;
  panel.style.left = Math.max(8, Math.min(innerWidth - panel.offsetWidth - 8, left)) + "px";
  panel.style.top = Math.max(8, bounds.top - panel.offsetHeight - 16) + "px";
}

function open(button) {
  if (button === knob) return close();
  close();
  knob = button;
  knob.setAttribute("aria-expanded", "true");
  const tuningVoltage = knob === voltageKnob;
  label.textContent = tuningVoltage ? "Voltage" : "Current limit";
  range.max = tuningVoltage ? 30 : 5;
  range.step = tuningVoltage ? .05 : .01;
  range.value = tuningVoltage ? voltage : currentLimit;
  panel.hidden = false;
  panel.classList.toggle("current", !tuningVoltage);
  update();
  position();
  range.focus({ preventScroll: true });
}

function adjust() {
  if (knob === voltageKnob) voltage = range.valueAsNumber;
  else if (knob === currentKnob) currentLimit = range.valueAsNumber;
  update();
}

voltageKnob.onclick = () => open(voltageKnob);
currentKnob.onclick = () => open(currentKnob);
range.oninput = adjust;
document.querySelector("#supply-minus").onclick = () => {
  range.stepDown();
  adjust();
};
document.querySelector("#supply-plus").onclick = () => {
  range.stepUp();
  adjust();
};
output.onclick = () => {
  enabled = !enabled;
  if (enabled) bench.classList.remove("scorched");
  update();
};
panel.onkeydown = event => {
  event.stopPropagation();
  if (event.key === "Escape") {
    const button = knob;
    close();
    button.focus({ preventScroll: true });
  }
};
function dismiss(event) {
  if (knob && !event.target.closest("#supply-control, .supply-knob")) close();
}
document.addEventListener("pointerdown", dismiss);
document.addEventListener("focusin", dismiss);
window.addEventListener("hashchange", close);
window.addEventListener("resize", close);
document.querySelector(".stage").addEventListener("wheel", close);

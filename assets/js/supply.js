import { pop } from "./lab-sound.js";

const bench = document.querySelector("#bench");
const panel = document.querySelector("#supply-control");
const voltage = document.querySelector("#supply-voltage");
const current = document.querySelector("#supply-current");
const output = document.querySelector("#supply-output");
const meter = document.querySelector("#supply-meter");
const voltageKnob = document.querySelector("#voltage-knob");
const currentKnob = document.querySelector("#current-knob");
const loadOhms = 5 / .428;
const brownoutVoltage = 2.7;
const tripVoltage = 5.5;
const damageKey = "lab-board-burned";
let enabled = true;
let knob;

try {
  if (localStorage.getItem(damageKey) === "1") bench.classList.add("scorched");
} catch (error) {
  console.warn("Could not read board damage", error);
}

window.addEventListener("storage", event => {
  if (event.key !== damageKey || event.newValue !== "1") return;
  bench.classList.add("scorched");
  update();
});

function close() {
  panel.hidden = true;
  knob?.setAttribute("aria-expanded", "false");
  knob = null;
}

function trip() {
  close();
  enabled = false;
  voltage.value = voltage.defaultValue;
  current.value = current.defaultValue;
  bench.classList.add("tripped", "scorched");
  try {
    localStorage.setItem(damageKey, "1");
  } catch (error) {
    console.warn("Could not save board damage", error);
  }
  output.disabled = true;
  setTimeout(() => {
    bench.classList.remove("tripped");
    output.disabled = false;
  }, 3900);
  pop();
}

function reading(range, unit) {
  const text = range.valueAsNumber.toFixed(2) + unit;
  range.parentElement.querySelector("output").textContent = text;
  range.setAttribute("aria-valuetext", text);
}

function update() {
  const burned = bench.classList.contains("scorched");
  let volts = enabled ? voltage.valueAsNumber : 0;
  let amps = 0;
  if (!burned) {
    volts = Math.min(volts, current.valueAsNumber * loadOhms);
    if (volts > tripVoltage) {
      trip();
      volts = 0;
    }
    amps = volts / loadOhms;
  }
  meter.hidden = false;
  meter.firstElementChild.textContent = volts.toFixed(3) + " V";
  meter.lastElementChild.textContent = amps.toFixed(3) + " A";
  bench.classList.toggle("output-off", !enabled);
  bench.classList.toggle("brownout", enabled && !burned && volts < brownoutVoltage);
  bench.dispatchEvent(new Event("powerchange"));
  output.textContent = enabled ? "Output on" : "Output off";
  output.setAttribute("aria-pressed", enabled);
  reading(voltage, " V");
  reading(current, " A");
}

function position() {
  const bounds = voltageKnob.getBoundingClientRect();
  const monitor = bench.querySelector(".crt").getBoundingClientRect();
  const left = bounds.left + bounds.width / 2 - panel.offsetWidth / 2;
  const right = Math.max(8, Math.min(innerWidth, monitor.left) - panel.offsetWidth - 8);
  panel.style.left = Math.max(8, Math.min(right, left)) + "px";
  let top = bounds.top - panel.offsetHeight - 16;
  if (monitor.left < panel.offsetWidth + 16) top = monitor.bottom + 12;
  panel.style.top = Math.max(8, Math.min(innerHeight - panel.offsetHeight - 8, top)) + "px";
}

function open(button, range) {
  if (button === knob) return close();
  close();
  knob = button;
  knob.setAttribute("aria-expanded", "true");
  panel.hidden = false;
  position();
  range.focus({ preventScroll: true });
}

voltageKnob.onclick = () => open(voltageKnob, voltage);
currentKnob.onclick = () => open(currentKnob, current);
for (const range of [voltage, current]) {
  const [minus, plus] = range.parentElement.querySelectorAll("button");
  range.oninput = update;
  minus.onclick = () => {
    range.stepDown();
    update();
  };
  plus.onclick = () => {
    range.stepUp();
    update();
  };
}
output.onclick = () => {
  enabled = !enabled;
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
update();

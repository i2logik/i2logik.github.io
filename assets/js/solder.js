const panel = document.querySelector("#solder");
const pads = [...panel.querySelectorAll(".pad")];
const tip = panel.querySelector(".iron-tip");
const heat = panel.querySelector(".heat span");
const count = panel.querySelector("#joint-count");
const message = panel.querySelector("#joint");
const test = panel.querySelector("#solder-test");
let active;
let start;
let frame;

function updateCount() {
  count.textContent = pads.filter(pad => pad.disabled).length + " / 8 joints";
}

function level() {
  const duration = ["GND", "VDD"].includes(active.dataset.pin) ? 1950 : 1650;
  return Math.min(1, (performance.now() - start) / duration);
}

function release(cancel = false) {
  if (!active) return;
  const pad = active;
  const amount = level();
  active = null;
  cancelAnimationFrame(frame);
  tip.hidden = true;
  pad.classList.remove("heating");
  if (cancel) {
    heat.style.left = "0";
    message.textContent = "";
    return;
  }
  pad.classList.toggle("cold", amount < .4);
  pad.classList.toggle("hot", amount >= .75);
  if (amount < .4) message.textContent = "Cold joint. Hold a little longer.";
  else if (amount >= .75) message.textContent = "Too hot. Reflow with less heat.";
  else {
    pad.disabled = true;
    updateCount();
    message.textContent = pad.dataset.pin + " soldered.";
    const next = pads.find(other => !other.disabled);
    if (!next) message.textContent = "Ready to test.";
    if (pad.matches(":focus-visible")) (next || test).focus({ preventScroll: true });
  }
}

function warm() {
  const amount = level();
  heat.style.left = amount * 100 + "%";
  if (amount === 1) release();
  else frame = requestAnimationFrame(warm);
}

function press(pad) {
  if (active || pad.disabled) return;
  active = pad;
  pad.classList.add("heating");
  message.textContent = pad.dataset.pin;
  tip.style.left = pad.offsetLeft + "px";
  tip.style.top = pad.offsetTop + "px";
  tip.hidden = false;
  start = performance.now();
  warm();
}

for (const pad of pads) {
  pad.oncontextmenu = event => event.preventDefault();
  pad.onpointerdown = event => {
    if (event.button || !event.isPrimary || active) return;
    pad.setPointerCapture(event.pointerId);
    press(pad);
  };
  pad.onpointerup = () => { if (active === pad) release(); };
  pad.onlostpointercapture = () => { if (active === pad) release(true); };
  pad.onkeydown = event => {
    if (![" ", "Enter"].includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) press(pad);
  };
  pad.onkeyup = event => {
    if (active === pad && [" ", "Enter"].includes(event.key)) release();
  };
  pad.onblur = () => { if (active === pad) release(true); };
}

test.onclick = () => {
  const missing = pads.find(pad => !pad.disabled);
  if (missing) {
    message.textContent = "Open circuit. Check " + missing.getAttribute("aria-label") + ".";
    missing.focus({ preventScroll: true });
    return;
  }
  const on = panel.classList.toggle("testing");
  test.textContent = on ? "Power off" : "Test circuit";
  message.textContent = on ? "5 V · 0.99 Hz · 53% duty" : "Ready to test.";
};

panel.querySelector("#solder-reset").onclick = () => {
  release(true);
  for (const pad of pads) {
    pad.disabled = false;
    pad.classList.remove("hot", "cold");
  }
  panel.classList.remove("testing");
  test.textContent = "Test circuit";
  heat.style.left = "0";
  message.textContent = "";
  updateCount();
};
panel.addEventListener("close", () => release(true));
window.addEventListener("blur", () => release(true));
updateCount();

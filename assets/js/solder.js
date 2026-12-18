const panel = document.querySelector("#solder");
const pads = [...panel.querySelectorAll(".pad")];
const tip = panel.querySelector(".iron-tip");
const heat = panel.querySelector(".heat span");
const count = panel.querySelector("#joint-count");
const message = panel.querySelector("#joint");
const reset = panel.querySelector("#solder-reset");
let active;
let start;
let frame;

function updateCount() {
  count.textContent = pads.filter(pad => pad.disabled).length + " / " + pads.length + " joints";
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
  pad.classList.remove("heating", "molten");
  if (cancel) {
    heat.style.left = "0";
    message.textContent = "";
    return;
  }
  if (amount < .4) {
    message.textContent = "Solder still solid. Hold a little longer.";
    return;
  }
  const keyboard = pad.matches(":focus-visible");
  pad.classList.toggle("hot", amount >= .75);
  pad.disabled = true;
  updateCount();
  const next = pads.find(other => !other.disabled);
  message.textContent = next ? pad.dataset.pin + " soldered." : "All joints soldered.";
  if (amount >= .75) message.textContent += " Flux scorched.";
  if (keyboard) (next || reset).focus({ preventScroll: true });
}

function warm() {
  const amount = level();
  active.classList.toggle("molten", amount >= .4);
  heat.style.left = amount * 100 + "%";
  if (amount === 1) release();
  else frame = requestAnimationFrame(warm);
}

function press(pad, pointerType) {
  if (active || pad.disabled) return;
  active = pad;
  pad.classList.add("heating");
  message.textContent = pad.dataset.pin;
  tip.style.left = pad.offsetLeft + "px";
  tip.style.top = pad.offsetTop + "px";
  tip.hidden = pointerType === "mouse";
  start = performance.now();
  warm();
}

for (const pad of pads) {
  pad.oncontextmenu = event => event.preventDefault();
  pad.onpointerdown = event => {
    if (event.button || !event.isPrimary || active) return;
    pad.setPointerCapture(event.pointerId);
    press(pad, event.pointerType);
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

reset.onclick = () => {
  release(true);
  for (const pad of pads) {
    pad.disabled = false;
    pad.classList.remove("hot");
  }
  heat.style.left = "0";
  message.textContent = "";
  updateCount();
};
panel.addEventListener("close", () => release(true));
window.addEventListener("blur", () => release(true));
updateCount();

const caliper = document.querySelector(".caliper-body");
const left = document.querySelector(".fixed");
const right = document.querySelector(".moving");
const reading = document.querySelector("#reading");
const matchCard = document.querySelector("#match-card");
const cardScale = document.querySelector("#card-scale");
const resetScale = document.querySelector("#default-scale");
const cardWidthMm = 53.98;
const calibration = document.querySelector("#calibration");
const scale = caliper.querySelector("canvas");
const defaultScale = 96 / 25.4;
let pixelsPerMm = defaultScale;
let calibrated = false;
let calibratedZoom;
const zoom = () => devicePixelRatio * (window.visualViewport?.scale || 1);
let inches = false;
let origin = null;
let start = 0;
let end;

function drawScale() {
  const width = caliper.clientWidth;
  scale.width = width * devicePixelRatio;
  scale.height = 48 * devicePixelRatio;
  const context = scale.getContext("2d");
  context.scale(devicePixelRatio, devicePixelRatio);
  context.font = "11px monospace";
  context.fillStyle = "#323639";
  context.textAlign = "center";
  const step = Math.max(1, Math.ceil(3 / pixelsPerMm));
  for (let mm = 0; mm * pixelsPerMm <= width - start; mm += step) {
    const x = start + mm * pixelsPerMm;
    const major = mm % (10 * step) === 0;
    context.fillRect(x, 2, 1, major ? 22 : mm % (5 * step) === 0 ? 16 : 10);
    if (major) context.fillText(mm, x, 39);
  }
}

function measure() {
  const value = ((end - start) / pixelsPerMm - (origin ?? 0)) / (inches ? 25.4 : 1);
  const unit = inches ? " in" : " mm";
  reading.textContent = cardScale.hidden ? value.toFixed(inches ? 3 : 1) + unit : "CARD";
  calibration.textContent = [origin === null ? "" : "Relative", calibrated ? "" : "Estimate"].filter(Boolean).join(" · ");
  resetScale.hidden = !calibrated || !cardScale.hidden;
  caliper.style.setProperty("--opening", end + "px");
  left.style.left = start + "px";
  right.style.left = end + "px";
  left.setAttribute("aria-valuemax", end);
  left.setAttribute("aria-valuenow", start);
  right.setAttribute("aria-valuemin", start);
  right.setAttribute("aria-valuemax", caliper.clientWidth);
  right.setAttribute("aria-valuenow", end);
  for (const jaw of [left, right]) {
    jaw.setAttribute("aria-valuetext", cardScale.hidden ? reading.textContent : Math.round(end - start) + " pixels");
  }
  document.querySelector("#calibrate").disabled = start === end;
  drawScale();
}

function move(jaw, x) {
  if (jaw === left) start = Math.max(0, Math.min(end, x));
  else end = Math.min(caliper.clientWidth, Math.max(start, x));
  measure();
}

for (const jaw of [left, right]) {
  let offset;
  jaw.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    jaw.setPointerCapture(event.pointerId);
    offset = event.clientX - (jaw === left ? start : end);
  };
  jaw.onpointermove = event => {
    if (jaw.hasPointerCapture(event.pointerId)) move(jaw, event.clientX - offset);
  };
  jaw.onkeydown = event => {
    let position = jaw === left ? start : end;
    const step = event.shiftKey ? 10 : 1;
    switch (event.key) {
      case "Home": position = 0; break;
      case "End": position = caliper.clientWidth; break;
      case "ArrowRight": case "ArrowUp": position += step; break;
      case "ArrowLeft": case "ArrowDown": position -= step; break;
      default: return;
    }
    event.preventDefault();
    move(jaw, position);
  };
}

document.querySelector("#zero").onclick = () => {
  origin = (end - start) / pixelsPerMm;
  measure();
};
document.querySelector("#absolute").onclick = () => {
  origin = null;
  measure();
};
document.querySelector("#units").onclick = () => {
  inches = !inches;
  measure();
};
function setCardMode(active) {
  cardScale.hidden = !active;
  matchCard.parentElement.hidden = active;
  matchCard.setAttribute("aria-expanded", active);
  calibration.hidden = active;
  scale.hidden = active;
  for (const button of calibration.parentElement.querySelectorAll("button")) button.disabled = active;
  measure();
  if (active) right.focus();
  else matchCard.focus();
}
matchCard.onclick = () => setCardMode(true);
document.querySelector("#cancel-scale").onclick = () => setCardMode(false);
document.querySelector("#calibrate").onclick = () => {
  if (start === end) return;
  pixelsPerMm = (end - start) / cardWidthMm;
  calibrated = true;
  calibratedZoom = zoom();
  origin = null;
  setCardMode(false);
  try {
    localStorage.setItem("caliper", JSON.stringify({ pixelsPerMm, zoom: calibratedZoom }));
  } catch {
    calibration.textContent = "Scale saved for this session only.";
  }
};
resetScale.onclick = () => {
  pixelsPerMm = defaultScale;
  calibrated = false;
  origin = null;
  measure();
  try {
    localStorage.removeItem("caliper");
  } catch {
    calibration.textContent = "Reset for this session only.";
  }
};

try {
  const saved = JSON.parse(localStorage.getItem("caliper"));
  if (saved?.zoom === zoom() && Number.isFinite(saved.pixelsPerMm) && saved.pixelsPerMm > 0) {
    pixelsPerMm = saved.pixelsPerMm;
    calibratedZoom = saved.zoom;
    calibrated = true;
  }
} catch {
  calibrated = false;
}
function resizeCaliper() {
  if (calibrated && zoom() !== calibratedZoom) {
    calibrated = false;
    origin = null;
    pixelsPerMm = defaultScale;
  }
  if (!caliper.clientWidth) return;
  end = Math.min(caliper.clientWidth, end ?? 50 * pixelsPerMm);
  start = Math.min(start, end);
  measure();
}
new ResizeObserver(resizeCaliper).observe(caliper);
window.visualViewport?.addEventListener("resize", resizeCaliper);
window.addEventListener("resize", resizeCaliper);

const spool = document.querySelector("#filament");
const price = document.querySelector("#cost");
function estimate() {
  const inputs = [...spool.querySelectorAll("input")];
  if (inputs.some(input => !input.value || !input.validity.valid)) {
    price.textContent = "Check the values above.";
    return;
  }
  const [length, diameter, density, weight, cost] = inputs.map(input => input.valueAsNumber);
  const grams = Math.PI * (diameter / 2) ** 2 * length * density;
  price.textContent = grams.toFixed(1) + " g  ·  £" + (grams * cost / weight).toFixed(2);
}
spool.oninput = estimate;
estimate();

const portfolio = document.querySelector("#portfolio");
const previous = document.querySelector("#prev");
const next = document.querySelector("#next");
const leaf = portfolio.querySelector(".leaf");
const drawings = portfolio.querySelectorAll("svg > g");
let page = 0;

function turn(index) {
  if (index < 0 || index >= drawings.length) return;
  if (index !== page && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const angles = ["rotateY(0deg)", "rotateY(-180deg)"];
    leaf.animate({ transform: index > page ? angles : angles.reverse(), opacity: [1, 1, 0] },
      { duration: 500, easing: "ease-in-out" });
  }
  page = index;
  drawings.forEach((drawing, i) => drawing.toggleAttribute("hidden", i !== page));
  portfolio.querySelector("h3").textContent = "Project " + String(page + 1).padStart(2, "0");
  document.querySelector("#page").value = page + 1 + " / " + drawings.length;
  previous.disabled = page === 0;
  next.disabled = page === drawings.length - 1;
}
previous.onclick = () => turn(page - 1);
next.onclick = () => turn(page + 1);
portfolio.querySelector(".drawing").onclick = previous.onclick;
portfolio.querySelector(".notes").onclick = next.onclick;
window.addEventListener("keydown", event => {
  if (!portfolio.closest("dialog[open]") || event.altKey || event.metaKey) return;
  if (event.key === "ArrowRight") turn(page + 1);
  if (event.key === "ArrowLeft") turn(page - 1);
});
turn(0);

const calendar = document.querySelector(".calendar");
function today() {
  const now = new Date();
  calendar.querySelector("time").textContent = now.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  calendar.querySelector("span").textContent = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
today();
setInterval(today, 10000);

const caliper = document.querySelector(".caliper-body");
const left = document.querySelector(".fixed");
const right = document.querySelector(".moving");
const reading = document.querySelector("#reading");
const diagonal = document.querySelector("#screen-diagonal");
const density = document.querySelector("#pixel-density");
const resetScale = document.querySelector("#default-scale");
const units = document.querySelector("#units");
const calibration = document.querySelector("#calibration");
const scale = caliper.querySelector("canvas");
let screenKey;
let pixelsPerInch;
let pixelsPerMm;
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
  const spacing = pixelsPerMm || 1;
  const step = pixelsPerMm ? Math.max(1, Math.ceil(3 / spacing)) : 5;
  for (let mm = 0; mm * spacing <= width - start; mm += step) {
    const x = start + mm * spacing;
    const major = mm % (10 * step) === 0;
    context.fillRect(x, 2, 1, major ? 22 : mm % (5 * step) === 0 ? 16 : 10);
    if (major) context.fillText(mm, x, 39);
  }
}

function measure() {
  const gap = (end - start) / (pixelsPerMm || 1) - (origin ?? 0);
  reading.textContent = Math.round(gap) + " px";
  if (pixelsPerMm) reading.textContent = inches ? (gap / 25.4).toFixed(3) + " in" : gap.toFixed(1) + " mm";
  calibration.textContent = origin === null ? "" : "Relative";
  units.disabled = !pixelsPerMm;
  resetScale.hidden = !pixelsPerMm;
  caliper.style.setProperty("--opening", end + "px");
  left.style.left = start + "px";
  right.style.left = end + "px";
  left.setAttribute("aria-valuemax", end);
  left.setAttribute("aria-valuenow", start);
  right.setAttribute("aria-valuemin", start);
  right.setAttribute("aria-valuemax", caliper.clientWidth);
  right.setAttribute("aria-valuenow", end);
  for (const jaw of [left, right]) {
    jaw.setAttribute("aria-valuetext", reading.textContent);
  }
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
  origin = (end - start) / (pixelsPerMm || 1);
  measure();
};
document.querySelector("#absolute").onclick = () => {
  origin = null;
  measure();
};
units.onclick = () => {
  inches = !inches;
  measure();
};

function screenPixels() {
  return Math.hypot(screen.width, screen.height) * devicePixelRatio;
}

function showScale(ppi, size) {
  pixelsPerInch = ppi;
  density.value = ppi ? +ppi.toFixed(3) : "";
  diagonal.value = size ? +size.toFixed(3) : "";
  origin = null;
}

function setScale(ppi, size) {
  showScale(ppi, size);
  try {
    if (ppi) localStorage.setItem(screenKey, JSON.stringify({ ppi, size }));
    else localStorage.removeItem(screenKey);
  } catch (error) {
    console.warn("Screen size could not be saved", error);
  }
  resizeCaliper();
}

for (const field of [diagonal, density]) {
  field.onchange = () => {
    if (!field.value) return setScale(null, null);
    if (!field.reportValidity()) return;
    const value = field.valueAsNumber;
    if (field === diagonal) setScale(screenPixels() / value, value);
    else setScale(value, screenPixels() / value);
  };
}
resetScale.onclick = () => setScale(null, null);

function loadScreen() {
  const side = screen.availLeft ?? screen.left ?? 0;
  const top = screen.availTop ?? screen.top ?? 0;
  const key = "caliper:" + [side, top, Math.max(screen.width, screen.height), Math.min(screen.width, screen.height)].join(":");
  if (screenKey === key) return;
  screenKey = key;
  showScale(null, null);
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (Number.isFinite(saved?.ppi) && saved.ppi > 0 && Number.isFinite(saved.size)) showScale(saved.ppi, saved.size);
  } catch (error) {
    console.warn("Screen size could not be loaded", error);
  }
}

function resizeCaliper() {
  if (!caliper.clientWidth) return;
  loadScreen();
  const zoom = devicePixelRatio * (window.visualViewport?.scale || 1);
  pixelsPerMm = pixelsPerInch / (25.4 * zoom);
  end = Math.min(caliper.clientWidth, end ?? (pixelsPerMm ? 50 * pixelsPerMm : 200));
  start = Math.min(start, end);
  measure();
}

const ppi = Number(new URLSearchParams(location.search).get("ppi"));
if (location.hash === "#caliper" && ppi >= 10 && ppi <= 2000) {
  loadScreen();
  setScale(ppi, screenPixels() / ppi);
}
new ResizeObserver(resizeCaliper).observe(caliper);
window.visualViewport?.addEventListener("resize", resizeCaliper);
window.addEventListener("resize", resizeCaliper);
window.addEventListener("focus", resizeCaliper);
caliper.addEventListener("pointerdown", resizeCaliper, true);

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

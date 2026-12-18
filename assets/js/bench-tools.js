const caliper = document.querySelector(".caliper-body");
const left = document.querySelector(".fixed");
const right = document.querySelector(".moving");
const reading = document.querySelector("#reading");
const units = document.querySelectorAll("#units button");
const calibration = document.querySelector("#calibration");
const scale = caliper.querySelector("canvas");
let screenKey;
let pixelsPerInch;
let pixelsPerMm;
let unit = "px";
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
  let interval = 50;
  let spacing = 1;
  if (unit === "mm") {
    spacing = pixelsPerMm;
    interval = 10 * Math.max(1, Math.ceil(3 / spacing));
  } else if (unit === "in") {
    spacing = pixelsPerMm * 25.4;
    interval = Math.max(1, Math.ceil(48 / spacing));
  }
  const divisions = unit === "in" ? 16 : 10;
  const step = interval * spacing / divisions;
  for (let tick = 0; tick * step <= width - start; tick++) {
    const x = start + tick * step;
    const major = tick % divisions === 0;
    context.fillRect(x, 2, 1, major ? 22 : tick % (divisions / 2) === 0 ? 16 : 10);
    if (!major || tick === 0) continue;
    const label = String(tick / divisions * interval);
    const half = context.measureText(label).width / 2;
    if (x + half > width || (x + half > end && x - half < end + 32)) continue;
    context.fillText(label, x, 39);
  }
}

function measure() {
  const gap = end - start - (origin ?? 0);
  const estimate = unit !== "px" && !pixelsPerInch;
  let value = Math.round(gap);
  if (unit === "mm") value = (gap / pixelsPerMm).toFixed(1);
  if (unit === "in") value = (gap / pixelsPerMm / 25.4).toFixed(estimate ? 2 : 3);
  reading.textContent = (estimate ? "≈" : "") + value + " " + unit;
  calibration.textContent = origin === null ? "" : "Relative";
  caliper.style.setProperty("--opening", end + "px");
  left.style.left = start + "px";
  right.style.left = end + "px";
  left.setAttribute("aria-valuemax", end);
  left.setAttribute("aria-valuenow", start);
  right.setAttribute("aria-valuemin", start);
  right.setAttribute("aria-valuemax", caliper.clientWidth);
  right.setAttribute("aria-valuenow", end);
  for (const jaw of [left, right]) {
    jaw.setAttribute("aria-valuetext", reading.textContent.replace("≈", "Approximately "));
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
  origin = end - start;
  measure();
};
document.querySelector("#absolute").onclick = () => {
  origin = null;
  measure();
};
function selectUnit(name) {
  unit = name;
  for (const button of units) button.setAttribute("aria-pressed", button.textContent === unit);
}
for (const button of units) {
  button.onclick = () => {
    selectUnit(button.textContent);
    measure();
  };
}

function loadScreen() {
  const side = screen.availLeft ?? screen.left ?? 0;
  const top = screen.availTop ?? screen.top ?? 0;
  const key = "caliper:" + [side, top, Math.max(screen.width, screen.height), Math.min(screen.width, screen.height)].join(":");
  if (screenKey === key) return;
  const first = !screenKey;
  screenKey = key;
  pixelsPerInch = null;
  origin = null;
  const ppi = Number(new URLSearchParams(location.search).get("ppi"));
  if (first && location.hash === "#caliper" && ppi >= 10 && ppi <= 2000) {
    pixelsPerInch = ppi;
    try {
      localStorage.setItem(key, JSON.stringify({ ppi }));
    } catch (error) {
      console.warn("Screen scale could not be saved", error);
    }
  } else {
    try {
      const saved = JSON.parse(localStorage.getItem(key));
      if (Number.isFinite(saved?.ppi) && saved.ppi >= 10 && saved.ppi <= 2000) pixelsPerInch = saved.ppi;
    } catch (error) {
      console.warn("Screen scale could not be loaded", error);
    }
  }
  selectUnit(pixelsPerInch ? "mm" : "px");
}

function resizeCaliper() {
  if (!caliper.clientWidth) return;
  loadScreen();
  const zoom = window.visualViewport?.scale || 1;
  const cssPixelsPerInch = pixelsPerInch ? pixelsPerInch / devicePixelRatio : 96;
  pixelsPerMm = cssPixelsPerInch / (25.4 * zoom);
  end = Math.min(caliper.clientWidth, end ?? (pixelsPerInch ? 50 * pixelsPerMm : 200));
  start = Math.min(start, end);
  measure();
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

const stage = document.querySelector(".stage");
const lamp = document.querySelector(".lamp");
const companySections = [
  "#services", "#industries", "#about", "#contact",
  "#core-expertise", "#product-realization", "#connected-technologies"
];
const dialog = document.querySelector("body > main > dialog");
const computer = document.querySelector("#computer");
const rooms = ["network", "bench", "boards", "printing"].map(id => document.getElementById(id));
const panorama = document.querySelector(".panorama");
const pc = document.querySelector("#terminal");
const printArea = document.querySelector("#print");
const printContext = printArea.getContext("2d");
const printer = document.createElement("video");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let printerVisible = false;
let printTime = 0;
let yaw = 0;
let tilt = 14;
let day = false;
let drag;
let moved = false;
let previousParent;

printer.muted = true;
printer.playsInline = true;
printer.disablePictureInPicture = true;
printer.disableRemotePlayback = true;

function drawPrint() {
  if (printer.readyState >= 2) printContext.drawImage(printer, 0, 0);
  if (printer.requestVideoFrameCallback) printer.requestVideoFrameCallback(drawPrint);
}
if (printer.requestVideoFrameCallback) printer.requestVideoFrameCallback(drawPrint);
else printer.ontimeupdate = drawPrint;

function updatePrinter() {
  const source = day ? printArea.dataset.src.replace("night", "day") : printArea.dataset.src;
  if (printer.getAttribute("src") !== source) {
    printContext.clearRect(0, 0, printArea.width, printArea.height);
  }
  if (!printerVisible || document.hidden || reducedMotion.matches || document.querySelector("dialog[open]")) {
    printer.pause();
    return;
  }
  if (printer.getAttribute("src") !== source) {
    printTime = printer.currentTime;
    printer.src = source;
  }
  if (printer.ended) return;
  printer.play().catch(error => {
    if (error.name !== "AbortError") console.warn("Printer animation unavailable", error);
  });
}

printer.onloadedmetadata = () => {
  if (printTime) printer.currentTime = Math.min(printTime, printer.duration - .05);
};
new IntersectionObserver(([entry]) => {
  printerVisible = entry.isIntersecting;
  updatePrinter();
}).observe(printArea);
document.addEventListener("visibilitychange", updatePrinter);
reducedMotion.addEventListener("change", updatePrinter);

function setLight() {
  const name = day ? "day" : "night";
  for (const room of rooms) {
    const image = room.querySelector("img");
    image.src = (image.dataset.src || image.src).replace(/(night|day)\.webp/, name + ".webp");
  }
  lamp.setAttribute("aria-label", day ? "Switch to night" : "Switch to daylight");
  updatePrinter();
}

function rotate(angle, animate = false, pitch = tilt) {
  yaw = angle;
  const halfView = Math.atan(stage.clientHeight / rooms[1].clientWidth) * 180 / Math.PI;
  tilt = Math.max(halfView - 14, Math.min(47 - halfView, pitch));
  panorama.style.setProperty("--tilt", -tilt + "deg");
  panorama.classList.toggle("turning", animate);
  panorama.style.setProperty("--yaw", yaw + "deg");
  for (const [index, room] of rooms.entries()) {
    const offset = (index - 1) * 90 - yaw;
    room.inert = Math.cos(offset * Math.PI / 180) < -.15;
  }
}

lamp.onclick = () => {
  day = !day;
  setLight();
};
stage.onpointerdown = event => {
  if (computer.open || !event.isPrimary || event.button !== 0) return;
  moved = false;
  drag = {
    id: event.pointerId, x: event.clientX, y: event.clientY, yaw, tilt,
    time: event.timeStamp, speed: 0,
    rate: (event.pointerType === "touch" ? 76 : 115) / stage.clientWidth
  };
};

stage.onpointermove = event => {
  if (event.pointerId !== drag?.id) return;
  const delta = drag.x - event.clientX;
  const vertical = drag.y - event.clientY;
  if (!moved && Math.hypot(delta, vertical) < 6) return;
  if (!moved) {
    moved = true;
    stage.setPointerCapture(event.pointerId);
    stage.classList.add("dragging");
  }
  const angle = drag.yaw + delta * drag.rate;
  const elapsed = Math.max(8, event.timeStamp - drag.time);
  drag.speed = .6 * (angle - yaw) / elapsed + .4 * drag.speed;
  drag.time = event.timeStamp;
  rotate(angle, false, drag.tilt + vertical * 40 / stage.clientHeight);
};

function endDrag(event) {
  if (event.pointerId !== drag?.id) return;
  if (moved && event.type === "pointerup" && event.timeStamp - drag.time < 70 &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    rotate(yaw + Math.max(-22, Math.min(22, drag.speed * 125)), true);
  }
  drag = null;
  stage.classList.remove("dragging");
}

stage.addEventListener("wheel", event => {
  if (computer.open || event.ctrlKey || event.metaKey) return;
  if (!event.shiftKey && Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
  event.preventDefault();
  const delta = event.deltaX || event.deltaY;
  rotate(yaw + delta * (event.deltaMode === 1 ? 2 : .07));
}, { passive: false });

stage.addEventListener("focusin", event => {
  if (computer.open || !event.target.matches(":focus-visible")) return;
  const room = event.target.closest(".room");
  const direction = (rooms.indexOf(room) - 1) * 90;
  const offset = (event.target.offsetLeft + event.target.offsetWidth / 2) / room.clientWidth - .5;
  const angle = direction + Math.atan(2 * offset) * 180 / Math.PI;
  rotate(angle + 360 * Math.round((yaw - angle) / 360), true, 14);
});

stage.onpointerup = endDrag;
stage.onpointercancel = endDrag;
stage.addEventListener("touchmove", event => {
  if (drag && moved && event.touches.length === 1 && event.cancelable) event.preventDefault();
}, { passive: false });
stage.onlostpointercapture = event => {
  if (event.target === stage) endDrag(event);
};
stage.addEventListener("click", event => {
  if (computer.open) return;
  if (moved && event.detail) {
    event.preventDefault();
    event.stopPropagation();
  }
  moved = false;
}, { capture: true });
stage.ondragstart = event => event.preventDefault();
window.addEventListener("keydown", event => {
  if (document.querySelector("dialog[open]") || event.altKey || event.metaKey || event.ctrlKey) return;
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home"].includes(event.key)) event.preventDefault();
  if (event.key === "Home") rotate(Math.round(yaw / 360) * 360, true, 14);
  if (event.key === "ArrowUp") rotate(yaw, true, tilt - 5);
  if (event.key === "ArrowDown") rotate(yaw, true, tilt + 5);
  if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
    const wall = Math.round(yaw / 90);
    const step = event.key === "ArrowRight" ? 1 : -1;
    rotate((wall + step) * 90, true, 14);
  }
  if (event.key === "Enter" && event.target === document.body) document.querySelector(".graphical").click();
});

function openPanel() {
  if (companySections.includes(location.hash)) {
    location.replace(document.querySelector("#browser iframe").src + location.search + location.hash);
    return;
  }
  const section = document.getElementById(location.hash.slice(1));
  const previous = dialog.querySelector("section");
  if (previous) {
    previous.dispatchEvent(new Event("close"));
    previousParent.append(previous);
  }
  if (section === pc) {
    dialog.close();
    computer.inert = false;
    if (!computer.open) computer.showModal();
    computer.dispatchEvent(new Event("open"));
    return;
  }
  if (computer.open) {
    computer.close();
    computer.inert = true;
  }
  if (!section?.matches(".panel")) {
    dialog.close();
    return;
  }
  if (section.id === "pins") {
    const frame = section.querySelector("iframe");
    if (!frame.src) frame.src = document.querySelector("#printing .pi").href;
  }
  previousParent = section.parentElement;
  dialog.append(section);
  dialog.setAttribute("aria-label", section.querySelector("h2").textContent);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
  dialog.querySelector(".close").focus({ preventScroll: true });
}

function closePanel() {
  history.replaceState(null, "", location.href.split("#")[0]);
  openPanel();
}

if (typeof dialog.showModal === "function") {
  const pinout = document.querySelector("#pins iframe");
  for (const board of document.querySelectorAll('#printing a[href*="/pinout/"]')) {
    board.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      pinout.src = board.href;
      location.hash = "pins";
    };
  }
  document.querySelector(".crt .graphical").href = "#terminal";
  for (const link of stage.querySelectorAll('a[href="#terminal"]')) {
    link.onclick = event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.pushState(null, "", link.hash);
      openPanel();
    };
  }
  rooms.forEach(room => { room.hidden = false; });
  setLight();
  rotate(0);
  window.addEventListener("resize", () => rotate(yaw));
  stage.classList.add("interactive");
  for (const modal of [dialog, computer]) {
    modal.addEventListener("close", updatePrinter);
    modal.addEventListener("toggle", updatePrinter);
    modal.querySelector(".close").onclick = closePanel;
    modal.oncancel = event => {
      event.preventDefault();
      closePanel();
    };
    modal.onclick = event => {
      if (event.target !== modal) return;
      const bounds = modal.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) closePanel();
    };
  }
  window.addEventListener("hashchange", openPanel);
  openPanel();
}

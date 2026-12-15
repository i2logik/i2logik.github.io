import { disconnect, openSerial, resetSerial } from "./serial.js";
import { stopPlayer } from "./player.js";

const computer = document.querySelector("#computer");
const screen = document.querySelector("#screen");
const monitor = document.querySelector(".crt");
const desktop = document.querySelector("#desktop");
const clock = desktop.querySelector(".taskbar time");
const browser = document.querySelector("#browser");
const shell = document.querySelector("#shell");
const serial = document.querySelector("#serial");
const player = document.querySelector("#player");
const frame = browser.querySelector("iframe");
const address = document.querySelector("#address");
const back = document.querySelector("#back");
const forward = document.querySelector("#forward");
const loading = document.querySelector("#loading-site");
let linux;
let pages = [];
let index = 0;
let clockTimer;

function fit() {
  if (!screen.clientWidth) return;
  computer.style.setProperty("--sx", monitor.offsetWidth / screen.clientWidth);
  computer.style.setProperty("--sy", monitor.offsetHeight / screen.clientHeight);
}
const observer = new ResizeObserver(fit);
observer.observe(screen);
observer.observe(monitor);

function updateClock() {
  const now = new Date();
  clock.textContent = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) +
    "\n" + now.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function navigate(hash, record) {
  const doc = frame.contentDocument;
  const target = doc?.getElementById(hash.slice(1));
  if (!target) return;
  if (record && pages[index] !== hash) {
    pages.splice(index + 1);
    pages.push(hash);
    index = pages.length - 1;
  }
  back.disabled = index === 0;
  forward.disabled = index >= pages.length - 1;
  address.textContent = "i2logik.com/" + (hash === "#top" ? "" : hash);
  frame.contentWindow.scrollTo({ top: hash === "#top" ? 0 : target.offsetTop });
}

function loadSite() {
  pages = ["#top"];
  index = 0;
  back.disabled = forward.disabled = true;
  loading.hidden = false;
  address.textContent = "i2logik.com/";
  frame.contentWindow.location.replace(frame.dataset.src);
}

frame.onload = () => {
  const doc = frame.contentDocument;
  if (!doc?.querySelector(".hero")) return;
  loading.hidden = true;
  doc.documentElement.classList.add("in-workstation");
  doc.querySelector("#about a").target = "_blank";
  doc.querySelector("#about a").rel = "noopener noreferrer";
  doc.addEventListener("click", event => {
    const link = event.target.closest("a");
    if (!link) return;
    if (link.classList.contains("lab-link")) {
      event.preventDefault();
      computer.querySelector(".close").click();
      return;
    }
    if (link.hash && doc.getElementById(link.hash.slice(1))) {
      event.preventDefault();
      navigate(link.hash, true);
    }
  });
  navigate("#top", false);
};
back.onclick = () => navigate(pages[--index], false);
forward.onclick = () => navigate(pages[++index], false);
document.querySelector("#home").onclick = () => navigate("#top", true);
document.querySelector("#reload").onclick = loadSite;

const tasks = desktop.querySelector(".tasks");
const launchers = desktop.querySelector(".taskbar");
const taskButtons = new Map();
for (const win of [browser, shell, serial, player]) {
  const button = document.createElement("button");
  button.append(win.querySelector(".titlebar svg").cloneNode(true), document.createElement("span"));
  button.hidden = true;
  button.onclick = () => {
    if (win.hidden) launch(button.dataset.app);
    else win.querySelector("[data-min]").click();
  };
  tasks.append(button);
  taskButtons.set(win, button);
}

function launch(app) {
  if (app !== "audio") {
    browser.hidden = app !== "web";
    shell.hidden = app !== "terminal";
    if (shell.hidden) linux.pause();
    serial.hidden = app !== "serial";
  }
  player.hidden = app !== "audio";
  for (const [win, task] of taskButtons) {
    task.setAttribute("aria-pressed", !win.hidden);
    if (win.hidden || (app === "audio" && win !== player)) continue;
    task.hidden = false;
    task.dataset.app = app;
    task.querySelector("span").textContent = win.querySelector("strong").textContent;
  }
  if (!player.hidden) {
    player.querySelector("#play").focus({ preventScroll: true });
  } else if (!browser.hidden) {
    if (!pages.length) loadSite();
    if (computer.open) browser.querySelector("[data-close]").focus({ preventScroll: true });
  } else if (!shell.hidden) {
    linux.open();
  } else if (!serial.hidden) {
    openSerial();
  }
}

for (const button of desktop.querySelectorAll(".shortcuts button")) {
  const icon = button.cloneNode(true);
  icon.title = button.textContent;
  launchers.insertBefore(icon, clock);
}
for (const button of desktop.querySelectorAll("[data-app]")) {
  button.onclick = () => launch(button.dataset.app);
}

function movable(win) {
  const bar = win.querySelector(".titlebar");
  let drag;
  bar.onpointerdown = event => {
    if (event.button !== 0 || event.target.closest("button") || win.classList.contains("maximised")) return;
    if (win.offsetWidth >= desktop.clientWidth) return;
    const bounds = win.getBoundingClientRect();
    const parent = desktop.getBoundingClientRect();
    drag = {
      x: event.clientX - bounds.left + parent.left,
      y: event.clientY - bounds.top + parent.top,
      width: bounds.width,
      height: bounds.height
    };
    bar.setPointerCapture(event.pointerId);
  };
  bar.onpointermove = event => {
    if (!drag || !bar.hasPointerCapture(event.pointerId)) return;
    const x = Math.min(desktop.clientWidth - drag.width, Math.max(0, event.clientX - drag.x));
    const y = Math.min(launchers.offsetTop - drag.height, Math.max(tasks.offsetHeight, event.clientY - drag.y));
    win.style.cssText = "inset:" + y + "px auto auto " + x + "px;width:" + drag.width + "px;height:" + drag.height + "px;transform:none";
  };
  bar.onlostpointercapture = () => { drag = null; };
}

for (const [win, task] of taskButtons) {
  movable(win);
  const minimise = () => {
    if (win === player) {
      player.hidden = true;
      task.setAttribute("aria-pressed", "false");
    } else launch("desk");
  };
  const maximise = win.querySelector("[data-max]");
  if (maximise) {
    maximise.onclick = () => {
      win.removeAttribute("style");
      const large = win.classList.toggle("maximised");
      const name = win === browser ? "browser" : win === serial ? "serial terminal" : "terminal";
      maximise.setAttribute("aria-label", (large ? "Restore " : "Maximise ") + name);
    };
    win.querySelector(".titlebar").ondblclick = event => {
      if (!event.target.closest("button")) maximise.click();
    };
  }
  win.querySelector("[data-min]").onclick = minimise;
  win.querySelector("[data-close]").onclick = () => {
    minimise();
    task.hidden = true;
    win.removeAttribute("style");
    if (win === browser) {
      pages = [];
      frame.contentWindow.location.replace("about:blank");
    }
    if (win === player) stopPlayer();
    if (win === shell) linux.close();
    if (win === serial) resetSerial();
  };
}

window.addEventListener("resize", () => {
  for (const win of taskButtons.keys()) win.removeAttribute("style");
});

window.addEventListener("pagehide", () => {
  stopPlayer();
  disconnect();
});

export function startDesktop(vm) {
  linux = vm;
  desktop.hidden = false;
  updateClock();
  launch("web");
}

export function suspend(paused) {
  clearInterval(clockTimer);
  if (paused) {
    stopPlayer();
    if (!computer.open) disconnect();
  } else if (!desktop.hidden) {
    updateClock();
    clockTimer = setInterval(updateClock, 10000);
  }
}

export function reset() {
  suspend(true);
  resetSerial();
  for (const [win, task] of taskButtons) {
    task.hidden = true;
    win.removeAttribute("style");
    if (win.classList.contains("maximised")) win.querySelector("[data-max]").click();
  }
  desktop.hidden = true;
  pages = [];
  if (frame.contentWindow) frame.contentWindow.location.replace("about:blank");
}

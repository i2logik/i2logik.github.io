import { startDesktop, reset, suspend } from "./desktop.js?v=3";

const display = document.querySelector("#display");
const status = document.querySelector("#boot");
const computer = document.querySelector("#computer");
const shell = document.querySelector("#shell");
const monitor = document.querySelector(".graphical");
const assets = new URL("../lab/", import.meta.url);
let worker;
let timeout;
let ready = false;

function focus() {
  if (computer.open && !shell.hidden && !document.hidden) {
    display.firstElementChild?.contentWindow.postMessage("focus", "*");
  }
}

function stopLinux() {
  clearTimeout(timeout);
  worker?.terminate();
  worker = null;
  display.replaceChildren();
  ready = false;
}

function logOut() {
  stopLinux();
  reset();
  delete computer.dataset.on;
  monitor.removeAttribute("aria-label");
  if (computer.open) computer.querySelector(".close").click();
}

function unavailable() {
  stopLinux();
  status.hidden = false;
  status.textContent = "Linux could not start. Open Linux VM to retry.";
}

function syncLinux() {
  if (!worker) return;
  const paused = !computer.open || document.hidden || shell.hidden;
  worker.postMessage({ paused });
  clearTimeout(timeout);
  if (paused) return;
  if (ready) focus();
  else timeout = setTimeout(unavailable, 30000);
}

function updateVisibility() {
  suspend(!computer.open || document.hidden);
  syncLinux();
}

function openComputer() {
  if (!computer.hasAttribute("data-on")) {
    computer.dataset.on = "";
    monitor.setAttribute("aria-label", "Open workstation");
    startDesktop({ open: launchTerminal, pause: syncLinux, close: stopLinux });
  }
  updateVisibility();
}

function launchTerminal() {
  if (worker) return syncLinux();
  status.hidden = false;
  status.textContent = "Starting Linux…";
  try {
    const current = new Worker(new URL("worker.js?v=2", assets));
    worker = current;
    current.onerror = () => {
      if (worker === current) unavailable();
    };
    current.onmessage = ({ data }) => {
      if (worker !== current) return;
      if (data.error) return unavailable();
      if (data.stopped) return logOut();
      status.hidden = true;
      if (data.ready) {
        ready = true;
        clearTimeout(timeout);
        focus();
      }
    };
    const frame = document.createElement("iframe");
    frame.sandbox = "allow-scripts";
    frame.title = "Linux VM";
    frame.src = new URL("console.html", assets);
    frame.addEventListener("load", () => {
      if (worker !== current) return;
      const channel = new MessageChannel();
      frame.contentWindow.postMessage("connect", "*", [channel.port1]);
      current.postMessage("connect", [channel.port2]);
    }, { once: true });
    display.replaceChildren(frame);
    syncLinux();
  } catch {
    unavailable();
  }
}

computer.addEventListener("open", openComputer);
computer.addEventListener("close", updateVisibility);
document.addEventListener("visibilitychange", updateVisibility);
window.addEventListener("pagehide", () => {
  if (worker) shell.querySelector("[data-close]").click();
});
if (typeof computer.showModal === "function") openComputer();

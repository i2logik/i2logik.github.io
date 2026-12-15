import { startDesktop, reset, suspend } from "./desktop.js";

const display = document.querySelector("#display");
const status = document.querySelector("#boot");
const computer = document.querySelector("#computer");
const shell = document.querySelector("#shell");
const monitor = document.querySelector(".graphical");
const assets = new URL("../lab/", import.meta.url);
let terminal;
let worker;
let timeout;
let ready = false;

function resize() {
  if (!terminal || !display.clientWidth) return;
  terminal.options.fontSize = display.clientWidth < 465 ? 13 : 16;
  const grid = display.querySelector(".xterm-screen");
  if (!grid.clientHeight || !grid.clientWidth) return;
  const panel = display.parentElement;
  const style = getComputedStyle(panel);
  const height = panel.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const rowHeight = grid.clientHeight / terminal.rows;
  const colWidth = grid.clientWidth / terminal.cols;
  const cols = Math.max(2, Math.floor(display.clientWidth / colWidth));
  const rows = Math.max(1, Math.floor(height / rowHeight));
  terminal.resize(cols, rows);
}

function launchTerminal() {
  if (!worker) return startLinux();
  if (!ready) return;
  resize();
  terminal.focus();
}

function stopLinux() {
  clearTimeout(timeout);
  worker?.terminate();
  worker = null;
  terminal?.dispose();
  terminal = null;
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

function pause() {
  const paused = !computer.open || document.hidden;
  suspend(paused);
  worker?.postMessage({ paused });
  clearTimeout(timeout);
  if (!paused && !ready && worker) timeout = setTimeout(unavailable, 30000);
}

function openComputer() {
  if (!computer.hasAttribute("data-on")) {
    computer.dataset.on = "";
    monitor.setAttribute("aria-label", "Open workstation");
    startDesktop(launchTerminal);
  }
  pause();
  resize();
  if (!shell.hidden && computer.open) terminal?.focus();
}

function startLinux() {
  status.hidden = false;
  status.textContent = "Starting Linux…";
  try {
    const current = new Worker(new URL("worker.js", assets));
    worker = current;
    pause();
    terminal = new window.Terminal({
      fontFamily: '"Liberation Mono", Consolas, monospace',
      lineHeight: 1.14,
      scrollback: 500,
      linkHandler: { activate: () => false },
      cursorBlink: !matchMedia("(prefers-reduced-motion: reduce)").matches,
      allowTransparency: true,
      theme: {
        background: "#00000000", foreground: "#c4eadc", cursor: "#72ffc5",
        cyan: "#39b49c", brightCyan: "#6bffe1", brightMagenta: "#fa96ce",
        brightYellow: "#ffcf78", brightWhite: "#e7fff9"
      }
    });
    terminal.open(display);
    terminal.attachCustomKeyEventHandler(event => {
      if (event.key === "Escape") event.preventDefault();
      return true;
    });
    resize();
    terminal.onData(input => {
      if (ready) current.postMessage({ input });
    });
    current.onerror = unavailable;
    current.onmessage = ({ data }) => {
      if (worker !== current) return;
      if (data.error) return unavailable();
      if (data.stopped) return logOut();
      status.hidden = true;
      terminal.write(data.output, () => {
        if (current !== worker) return;
        if (data.ready && !ready) {
          ready = true;
          clearTimeout(timeout);
          if (!shell.hidden) launchTerminal();
        }
        current.postMessage({ flushed: true });
      });
    };
  } catch {
    unavailable();
  }
}

computer.addEventListener("open", openComputer);
computer.addEventListener("close", pause);
document.addEventListener("visibilitychange", pause);
new ResizeObserver(resize).observe(display.parentElement);
window.addEventListener("resize", resize);
window.addEventListener("pagehide", event => {
  if (!event.persisted) stopLinux();
});
if (typeof computer.showModal === "function") openComputer();

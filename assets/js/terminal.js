const display = document.querySelector("#display");
const computer = document.querySelector("#computer");
const serial = document.querySelector("#serial");
const assets = new URL("../lab/", import.meta.url);

export function createBoard(onStop) {
  const frame = document.createElement("iframe");
  let worker;
  let timeout;
  let loaded = false;
  let ready = false;
  let connected = false;

  function stop() {
    clearTimeout(timeout);
    worker?.terminate();
    worker = null;
    ready = false;
    if (loaded) frame.contentWindow.postMessage("poweroff", "*");
  }

  function unavailable() {
    stop();
    onStop("Linux could not start. Connect to retry.");
  }

  function sync() {
    if (!worker) return;
    worker.postMessage({ paused: document.hidden });
    clearTimeout(timeout);
    if (!document.hidden && !ready) timeout = setTimeout(unavailable, 30000);
  }

  function focus() {
    if (loaded && connected && computer.open && !serial.hidden && !document.hidden) {
      frame.focus({ preventScroll: true });
      frame.contentWindow.postMessage("focus", "*");
    }
  }

  function clear() {
    frame.contentWindow.postMessage("clear", "*");
  }

  function connect(active) {
    connected = active;
    if (loaded) frame.contentWindow.postMessage({ connected }, "*");
    focus();
  }

  function boot() {
    const channel = new MessageChannel();
    frame.contentWindow.postMessage("connect", "*", [channel.port1]);
    worker.postMessage("connect", [channel.port2]);
  }

  function power(enabled) {
    if (enabled === Boolean(worker)) return;
    if (!enabled) return stop();
    try {
      worker = new Worker(new URL("worker.js?v=4", assets));
    } catch {
      return unavailable();
    }
    worker.onerror = unavailable;
    worker.onmessage = ({ data }) => {
      if (data.error) return unavailable();
      if (data.stopped) {
        stop();
        onStop("Linux stopped");
      }
      if (data.ready) {
        ready = true;
        clearTimeout(timeout);
      }
    };
    sync();
    if (loaded) boot();
  }

  frame.sandbox = "allow-scripts";
  frame.title = "Devboard Linux console";
  frame.src = new URL("console.html?v=5", assets);
  frame.addEventListener("load", () => {
    loaded = true;
    connect(connected);
    if (worker) boot();
  }, { once: true });
  display.replaceChildren(frame);
  document.addEventListener("visibilitychange", sync);
  return { power, connect, focus, clear };
}

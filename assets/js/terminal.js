const display = document.querySelector("#display");
const computer = document.querySelector("#computer");
const serial = document.querySelector("#serial");
const assets = new URL("../lab/", import.meta.url);

export function startLinux(onReady, onStop) {
  const worker = new Worker(new URL("worker.js?v=2", assets));
  const frame = document.createElement("iframe");
  let timeout;
  let ready = false;
  let stopped = false;

  function stop() {
    stopped = true;
    clearTimeout(timeout);
    worker.terminate();
    frame.remove();
  }

  function unavailable() {
    if (!stopped) onStop("Linux could not start. Connect to retry.");
  }

  function sync() {
    const paused = !computer.open || document.hidden || serial.hidden;
    worker.postMessage({ paused });
    clearTimeout(timeout);
    if (paused) return;
    if (ready) frame.contentWindow.postMessage("focus", "*");
    else timeout = setTimeout(unavailable, 30000);
  }

  function clear() {
    frame.contentWindow.postMessage("clear", "*");
  }

  worker.onerror = unavailable;
  worker.onmessage = ({ data }) => {
    if (stopped) return;
    if (data.error) return unavailable();
    if (data.stopped) return onStop("Linux stopped");
    if (data.ready) {
      ready = true;
      onReady();
      sync();
    }
  };
  frame.sandbox = "allow-scripts";
  frame.title = "RISC-V Linux console";
  frame.src = new URL("console.html?v=2", assets);
  frame.addEventListener("load", () => {
    if (stopped) return;
    const channel = new MessageChannel();
    frame.contentWindow.postMessage("connect", "*", [channel.port1]);
    worker.postMessage("connect", [channel.port2]);
  }, { once: true });
  display.replaceChildren(frame);
  sync();
  return { stop, sync, clear };
}

const terminal = new window.Terminal({
  fontFamily: '"Liberation Mono", Consolas, monospace',
  lineHeight: 1.14,
  scrollback: 500,
  linkHandler: { activate: () => false },
  cursorBlink: false,
  disableStdin: true,
  allowTransparency: true,
  theme: {
    background: "#00000000", foreground: "#c4eadc", cursor: "#72ffc5",
    cyan: "#39b49c", brightCyan: "#6bffe1", brightMagenta: "#fa96ce",
    brightYellow: "#ffcf78", brightWhite: "#e7fff9"
  }
});
terminal.open(document.body);
terminal.attachCustomKeyEventHandler(event => {
  if (event.key === "Escape") event.preventDefault();
  return true;
});

function resize() {
  if (!innerWidth || !innerHeight) return;
  terminal.options.fontSize = innerWidth < 465 || innerHeight < 200 ? 13 : 16;
  const grid = document.querySelector(".xterm-screen");
  if (!grid.clientHeight || !grid.clientWidth) return;
  const rowHeight = grid.clientHeight / terminal.rows;
  const colWidth = grid.clientWidth / terminal.cols;
  const cols = Math.max(2, Math.floor(innerWidth / colWidth));
  const rows = Math.max(1, Math.floor(innerHeight / rowHeight));
  terminal.resize(cols, rows);
}

let port;
let connected = false;
function updateCursor() {
  const active = connected && Boolean(port);
  terminal.options.disableStdin = !active;
  terminal.options.cursorBlink = active && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  terminal.write(active ? "\x1b[?25h" : "\x1b[?25l");
}
updateCursor();
terminal.onData(input => {
  if (connected) port?.postMessage({ input });
});
window.addEventListener("message", event => {
  if (event.source !== parent || parent === window || event.origin !== location.origin) return;
  if (event.data === "connect" && event.ports.length === 1) {
    const channel = event.ports[0];
    port = channel;
    updateCursor();
    const flushed = () => channel.postMessage({ flushed: true });
    channel.onmessage = ({ data }) => {
      if (connected) terminal.write(data, flushed);
      else flushed();
    };
  } else if (event.data === "poweroff") {
    port?.close();
    port = null;
    updateCursor();
  } else if (typeof event.data?.connected === "boolean") {
    connected = event.data.connected;
    updateCursor();
  } else if (event.data === "clear") {
    terminal.clear();
    terminal.write("\x1b[2J\x1b[H");
    terminal.focus();
  } else if (event.data === "focus") {
    resize();
    terminal.focus();
  }
});
window.addEventListener("resize", resize);
resize();

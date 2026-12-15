const terminal = new window.Terminal({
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
window.addEventListener("message", event => {
  if (event.source !== parent || parent === window || event.origin !== location.origin) return;
  if (!port && event.ports.length === 1) {
    port = event.ports[0];
    port.onmessage = ({ data }) => terminal.write(data, () => port.postMessage({ flushed: true }));
    terminal.onData(input => port.postMessage({ input }));
  }
  if (event.data === "clear") {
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

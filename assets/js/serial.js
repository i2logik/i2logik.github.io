import { startLinux } from "./terminal.js?v=2";

const bench = document.querySelector("#bench");
const computer = document.querySelector("#computer");
const serial = document.querySelector("#serial");
const ports = document.querySelector("#serial-port");
const display = document.querySelector("#serial-display");
const connect = document.querySelector("#serial-connect");
const baud = document.querySelector("#baud");
const customBaud = document.querySelector("#custom-baud");
const lineEnd = document.querySelector("#line-end");
const echo = document.querySelector("#local-echo");
const state = document.querySelector("#serial-state");
const received = document.querySelector("#received");
const sent = document.querySelector("#sent");
const encoder = new TextEncoder();
let terminal;
let session;
let device;

function boardFault() {
  if (bench.classList.contains("scorched")) return "Supply tripped";
  if (bench.classList.contains("output-off")) return "Supply off";
  if (bench.classList.contains("brownout")) return "Board voltage too low";
  return "";
}

function updateBoard() {
  if (ports.value !== "board") return;
  const fault = boardFault();
  if (fault && session?.linux) disconnect(fault);
  if (ports.disabled) return;
  state.textContent = fault || "Virtual board ready";
  connect.disabled = !!fault;
}
bench.addEventListener("powerchange", updateBoard);

baud.onchange = () => {
  customBaud.hidden = baud.value !== "custom";
  if (!customBaud.hidden) customBaud.focus();
};

function resize() {
  if (!terminal || !display.clientWidth || !display.clientHeight) return;
  terminal.options.fontSize = display.clientWidth < 465 || display.clientHeight < 200 ? 13 : 16;
  const grid = display.querySelector(".xterm-screen");
  if (!grid.clientWidth || !grid.clientHeight) return;
  const cols = Math.floor(display.clientWidth / (grid.clientWidth / terminal.cols));
  const rows = Math.floor(display.clientHeight / (grid.clientHeight / terminal.rows));
  terminal.resize(Math.max(2, cols), Math.max(1, rows));
}
new ResizeObserver(resize).observe(display);

function focus() {
  if (serial.hidden || !computer.open) return;
  if (session?.linux) return session.linux.sync();
  if (session?.writer) terminal.focus();
  else connect.focus({ preventScroll: true });
}

export function syncSerial() {
  if (session?.linux) session.linux.sync();
  else if (!computer.open) disconnect();
}

function hardwareTerminal() {
  if (!terminal) {
    terminal = new window.Terminal({
      fontFamily: '"Liberation Mono", Consolas, monospace',
      lineHeight: 1.14,
      allowTransparency: true,
      theme: { background: "#00000000", foreground: "#c4eadc", cursor: "#72ffc5" },
      linkHandler: { activate: () => false },
      scrollback: 2000,
      disableStdin: true,
      convertEol: true
    });
    terminal.open(display);
    terminal.onData(send);
    terminal.attachCustomKeyEventHandler(event => {
      if (event.key === "Escape" && session?.writer) event.preventDefault();
      return true;
    });
  }
  resize();
}

export function openSerial() {
  if (ports.value === "board") updateBoard();
  else hardwareTerminal();
  focus();
}

async function send(text) {
  const current = session;
  if (!current?.writer || serial.hidden) return;
  if (text === "\r") {
    if (lineEnd.value === "LF") text = "\n";
    if (lineEnd.value === "CR+LF") text = "\r\n";
  }
  const bytes = encoder.encode(text);
  try {
    await current.writer.write(bytes);
    if (current !== session) return;
    current.tx += bytes.length;
    sent.textContent = "TX " + current.tx + " B";
    if (echo.checked) terminal.write(text === "\r" ? "\r\n" : text);
  } catch (error) {
    if (current === session) disconnect("Write failed. " + error.message);
  }
}

async function read(current) {
  try {
    while (session === current) {
      const { value, done } = await current.reader.read();
      if (done || session !== current) break;
      current.rx += value.length;
      received.textContent = "RX " + current.rx + " B";
      await new Promise(resolve => terminal.write(value, resolve));
    }
    if (session === current) disconnect("Device disconnected");
  } catch (error) {
    if (session === current) disconnect("Read failed. " + error.message);
  }
}

export async function disconnect(message = "Disconnected") {
  const current = session;
  if (!current) return;
  session = null;
  current.linux?.stop();
  if (terminal) terminal.options.disableStdin = true;
  serial.removeAttribute("data-connected");
  connect.disabled = ports.disabled = true;
  state.textContent = "Disconnecting…";
  if (current.reader) {
    await current.reader.cancel().catch(error => { message = error.message; });
    current.reader.releaseLock();
  }
  current.writer?.releaseLock();
  if (current.port) {
    try {
      await current.port.close();
    } catch (error) {
      message = "Port closed with an error. " + error.message;
    }
  }
  connect.textContent = "Connect";
  state.textContent = message;
  baud.disabled = customBaud.disabled = connect.disabled = ports.disabled = false;
  if (current.port && ports.value === "board") updateBoard();
}

function connected() {
  state.textContent = "Connected";
  serial.dataset.connected = "";
  connect.textContent = "Disconnect";
  connect.disabled = false;
}

function forgetDevice() {
  device = null;
  ports.querySelector('[value="device"]')?.remove();
}

async function chooseDevice() {
  if (!navigator.serial?.requestPort) {
    connect.disabled = true;
    state.textContent = isSecureContext ? "Web Serial unavailable in this browser." : "Web Serial requires HTTPS or localhost.";
    return;
  }
  const current = {};
  session = current;
  connect.disabled = ports.disabled = true;
  state.textContent = "Choose a port";
  try {
    const port = await navigator.serial.requestPort();
    if (session !== current) return;
    device = port;
    const { usbVendorId, usbProductId } = port.getInfo();
    const hex = id => id.toString(16).padStart(4, "0");
    const name = usbVendorId == null || usbProductId == null
      ? "Selected port" : "USB " + hex(usbVendorId) + ":" + hex(usbProductId);
    ports.add(new Option(name, "device", false, true), 1);
    session = null;
    connect.disabled = ports.disabled = false;
    state.textContent = "Port selected";
    focus();
  } catch (error) {
    if (session !== current) return;
    if (error.name === "NotFoundError") disconnect("No port selected");
    else if (error.name === "SecurityError") disconnect("Serial access denied");
    else disconnect("Cannot select port. " + error.message);
  }
}

ports.onchange = () => {
  const board = ports.value === "board";
  serial.toggleAttribute("data-board", board);
  forgetDevice();
  if (board) return updateBoard();
  hardwareTerminal();
  chooseDevice();
};

connect.onclick = async () => {
  if (session) return disconnect();
  if (ports.value === "board") {
    if (boardFault()) return updateBoard();
    ports.disabled = true;
    connect.textContent = "Disconnect";
    state.textContent = "Booting Linux…";
    session = {};
    try {
      session.linux = startLinux(connected, disconnect);
    } catch {
      disconnect("Linux could not start. Connect to retry.");
    }
    return;
  }
  if (!device) return chooseDevice();
  if (baud.value === "custom" && !customBaud.reportValidity()) return;
  const baudRate = baud.value === "custom" ? customBaud.valueAsNumber : Number(baud.value);
  const current = { rx: 0, tx: 0 };
  session = current;
  connect.disabled = baud.disabled = customBaud.disabled = ports.disabled = true;
  state.textContent = "Connecting…";
  try {
    const port = device;
    await port.open({ baudRate });
    if (session !== current) {
      await port.close();
      return;
    }
    current.port = port;
    current.reader = port.readable.getReader();
    current.writer = port.writable.getWriter();
    terminal.reset();
    terminal.options.disableStdin = false;
    sent.textContent = "TX 0 B";
    received.textContent = "RX 0 B";
    connected();
    focus();
    read(current);
  } catch (error) {
    if (session !== current) return;
    disconnect("Cannot connect. " + error.message);
  }
};
document.querySelector("#serial-clear").onclick = () => {
  if (ports.value === "board") return session?.linux?.clear();
  terminal.clear();
  terminal.write("\x1b[2J\x1b[H");
  focus();
};
lineEnd.onchange = echo.onchange = focus;

export function resetSerial() {
  disconnect();
  forgetDevice();
  ports.value = "board";
  serial.setAttribute("data-board", "");
  updateBoard();
  terminal?.dispose();
  terminal = null;
  display.replaceChildren();
  received.textContent = "RX 0 B";
  sent.textContent = "TX 0 B";
}

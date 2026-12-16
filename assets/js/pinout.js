import { boards } from "./boards.js?v=2";

const embedded = window.parent !== window;
if (embedded) document.documentElement.classList.add("lab-frame");
const model = document.querySelector("#model");
const find = document.querySelector("#find");
const map = document.querySelector(".pinmap");
const label = document.querySelector("#label");
const storage = document.querySelector("#storage");
const connections = document.querySelector("#connections");
let selected;
let pins;
let labels;
let key;

function address(side, row) {
  const left = side === "left";
  if (model.value === "pi") return String(2 * row + (left ? 1 : 2));
  if (model.value.startsWith("pico")) return String(left ? row + 1 : 40 - row);
  if (model.value === "esp32") return (left ? "J2-" : "J3-") + (row + 1);
  if (model.value === "esp32c3") return (left ? "J1-" : "J3-") + (row + 1);
  const gap = left && model.value.startsWith("uno") ? 4 : 0;
  return (left ? "L" : "R") + (row + 1 - gap);
}

function selectPin(pin) {
  selected?.button.removeAttribute("aria-current");
  selected = pin;
  pin.button.setAttribute("aria-current", "true");
  document.querySelector("#address").textContent = pin.side + " · " + pin.id;
  document.querySelector("#pin-name").textContent = pin.name;
  document.querySelector("#functions").textContent = pin.functions;
  label.value = labels[pin.id] || "";
}

function search() {
  const query = find.value.trim().toLowerCase();
  let count = 0;
  let first;
  for (const pin of pins) {
    const text = [pin.id, pin.name, pin.functions, labels[pin.id]].join(" ");
    const match = text.toLowerCase().includes(query);
    pin.button.classList.toggle("dim", !match);
    if (match) {
      first ??= pin;
      count++;
    }
  }
  document.querySelector("#matches").textContent = query ? count + " / " + pins.length : "";
  return first;
}

function updateLabels() {
  connections.replaceChildren();
  for (const pin of pins) {
    const text = labels[pin.id];
    pin.summary.textContent = text || pin.functions;
    pin.summary.classList.toggle("tagged", !!text);
    pin.button.title = [pin.name, pin.functions, text].filter(Boolean).join(" · ");
    if (!text) continue;
    const link = document.createElement("button");
    link.textContent = pin.id + " · " + pin.name + "  " + text;
    link.onclick = () => {
      selectPin(pin);
      pin.button.scrollIntoView({ block: "center" });
    };
    connections.append(link);
  }
  search();
}

function addPin(side, row) {
  const description = boards[model.value][side][row];
  if (!description) {
    map.append(document.createElement("span"));
    return;
  }

  const [name, ...rest] = description.split(" ");
  const functions = rest.join(" ");
  const id = address(side, row);
  const button = document.createElement("button");
  const position = document.createElement("b");
  const title = document.createElement("span");
  const summary = document.createElement("small");
  position.textContent = id;
  title.textContent = name;
  button.className = side;
  if (name.endsWith("GND")) button.classList.add("ground");
  else if (/^(3V3|5V|VIN|VSYS|VBUS)$/.test(name)) button.classList.add("power");
  else if (functions.includes("UART")) button.classList.add("serial");
  else if (functions.includes("I2C")) button.classList.add("i2c");
  else if (functions.includes("SPI")) button.classList.add("spi");
  else if (functions.includes("ADC")) button.classList.add("analog");
  const pin = { button, summary, name, functions, id, side };
  button.append(position, title, summary);
  button.onclick = () => selectPin(pin);
  map.append(button);
  pins.push(pin);
}

function displayBoard() {
  const hash = location.hash.slice(1);
  const wireless = hash === "picow" || hash === "pico2w";
  const id = wireless ? hash.slice(0, -1) : hash;
  model.value = Object.hasOwn(boards, id) ? id : "pi";
  const board = boards[model.value];
  document.querySelector("#orientation").textContent = board.orientation;
  document.querySelector("#datasheet").href = board.source;
  map.replaceChildren();
  key = "pinout-" + model.value;
  pins = [];
  labels = {};
  find.value = "";
  storage.textContent = "Labels stay in this browser.";
  try {
    if (model.value.startsWith("pico") && (wireless || !localStorage.getItem(key)) && localStorage.getItem(key + "w")) {
      key += "w";
    }
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && typeof saved === "object") labels = saved;
  } catch {
    storage.textContent = "Saved labels could not be read.";
  }
  for (let row = 0; row < board.left.length; row++) {
    addPin("left", row);
    addPin("right", row);
  }
  updateLabels();
  selectPin(pins[0]);
}

label.oninput = () => {
  if (label.value.trim()) labels[selected.id] = label.value;
  else delete labels[selected.id];
  try {
    localStorage.setItem(key, JSON.stringify(labels));
    storage.textContent = "Saved in this browser.";
  } catch {
    storage.textContent = "Storage unavailable. Export before leaving.";
  }
  updateLabels();
};
document.querySelector("#clear").onclick = () => {
  label.value = "";
  label.oninput();
  label.focus();
};

function csvField(value = "") {
  if (/^\s*[=+@-]/.test(value)) value = "'" + value;
  return '"' + value.replaceAll('"', '""') + '"';
}

document.querySelector("#export").onclick = () => {
  const rows = [["Board", "Side", "Position", "Pin", "Functions", "Label"]];
  for (const pin of pins) {
    rows.push([boards[model.value].name, pin.side, pin.id, pin.name, pin.functions, labels[pin.id]]);
  }
  const csv = rows.map(row => row.map(csvField).join(",")).join("\r\n");
  const link = document.createElement("a");
  link.download = model.value + "-pinout.csv";
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
};

for (const [id, board] of Object.entries(boards).sort((a, b) => a[1].name.localeCompare(b[1].name))) model.add(new Option(board.name, id));
model.onchange = () => {
  if (embedded) location.replace("#" + model.value);
  else location.hash = model.value;
};
window.addEventListener("hashchange", displayBoard);
find.oninput = search;
find.onkeydown = event => {
  if (event.key !== "Enter") return;
  const first = search();
  if (!first) return;
  selectPin(first);
  first.button.scrollIntoView({ block: "center" });
};
displayBoard();

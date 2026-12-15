import {
  assignLeases, checkNetwork, connect, device, dualExample, example, isBridge, join, ping, wirelessExample
} from "./routing.js?v=4";

const panel = document.querySelector("#netlab");
const map = panel.querySelector("#net-map");
const links = panel.querySelector("#net-links");
const settings = panel.querySelector("#net-settings");
const deviceName = panel.querySelector("#net-name");
const nameError = panel.querySelector("#net-name-error");
const ports = panel.querySelector("#net-ports");
const gateway = panel.querySelector("#net-gateway");
const routes = panel.querySelector("#net-routes");
const from = panel.querySelector("#net-from");
const to = panel.querySelector("#net-to");
const test = panel.querySelector("#net-ping");
const status = panel.querySelector("#net-result");
const compact = matchMedia("(max-width: 580px)");
const ssid = panel.querySelector("#net-ssid");
const radio = panel.querySelector("#radio-on");
const isolation = panel.querySelector("#net-isolate");
const serving = panel.querySelector("#net-serving");
const dhcp = panel.querySelector("#dhcp-on");
const poolInputs = panel.querySelectorAll("[data-pool]");
const examples = panel.querySelector("#net-example");
const check = panel.querySelector("#net-check");
let nodes = wirelessExample();
let selected = nodes[0];
let nameBeforeEdit;
let sources = [];
let targets = [];
let result;

function line(start, end, style) {
  const segment = document.createElementNS("http://www.w3.org/2000/svg", "line");
  segment.setAttribute("x1", start.x + "%");
  segment.setAttribute("y1", start.y + "%");
  segment.setAttribute("x2", end.x + "%");
  segment.setAttribute("y2", end.y + "%");
  segment.setAttribute("class", style);
  links.append(segment);
  return segment;
}

function drawLinks() {
  links.replaceChildren();
  for (const node of nodes) {
    for (const port of node.ports) {
      if (!port.peer || (!port.peer.wireless && node.defaultName > port.peer.node.defaultName)) continue;
      const style = port.peer.wireless ? "wireless" : "cable";
      line(node, port.peer.node, port.up && port.peer.up ? style : "down");
    }
  }
  if (!result) return;
  let step = 0;
  for (const path of [result.request, result.reply]) {
    for (let i = 1; i < path.length; i++) {
      line(path[i - 1], path[i], "path");
      const packet = line(path[i - 1], path[i], "packet");
      packet.setAttribute("pathLength", "1");
      packet.style.animationDelay = step++ * 230 + "ms";
    }
  }
}

function clearTest() {
  map.querySelector(".blocked")?.classList.remove("blocked");
  result = null;
  status.replaceChildren();
  delete status.dataset.state;
  drawLinks();
}

function portOption(port) {
  const name = port.node.name + (port.node.ports.length > 1 ? " " + port.name : "");
  return new Option(name + (port.address && !compact.matches ? " · " + port.address.split("/")[0] : ""));
}

function updateEndpoints() {
  const previousFrom = sources[from.selectedIndex];
  const previousTo = targets[to.selectedIndex];
  sources = [];
  targets = [];
  from.replaceChildren();
  to.replaceChildren();
  for (const node of nodes) {
    if (isBridge(node)) continue;
    let ports = node.ports;
    if (node.type === "Client") {
      ports = ports.filter(port => port.peer || port.address || port.automatic);
      if (!ports.length) ports = [node.ports[0]];
      sources.push(node);
      from.add(ports.length > 1 ? new Option(node.name + " · Auto") : portOption(ports[0]));
    }
    for (const port of ports) {
      targets.push(port);
      to.add(portOption(port));
      if (node.type === "Client" && ports.length === 1) continue;
      sources.push(port);
      from.add(portOption(port));
    }
  }
  from.selectedIndex = sources.includes(previousFrom) ? sources.indexOf(previousFrom)
    : Math.max(0, sources.indexOf(previousFrom?.node));
  const source = sources[from.selectedIndex];
  const origin = source?.node || source;
  to.selectedIndex = targets.includes(previousTo) ? targets.indexOf(previousTo)
    : targets.findIndex(port => port.node !== origin);
  clearTest();
  check.disabled = !nodes.length;
  test.disabled = !targets.some(port => port.node !== origin);
}

function runTest() {
  const source = sources[from.selectedIndex];
  const target = targets[to.selectedIndex];
  clearTest();
  if (!source || !target || (source.node || source) === target.node) {
    status.textContent = "Choose two different devices.";
    return;
  }
  result = ping(source, target);
  status.dataset.state = result.error ? "failed" : "success";
  const title = document.createElement("strong");
  title.textContent = result.error ? (result.reply.length ? "Reply failed" : "Unreachable") : "Reachable";
  status.append(title);
  if (result.error) {
    status.append(result.error);
    const stopped = result.reply.at(-1) || result.request.at(-1);
    const index = nodes.indexOf(result.blocked || stopped);
    map.querySelectorAll(".net-device")[index].classList.add("blocked");
  }
  const path = document.createElement("div");
  const format = (nodes, start, end) => nodes.map(node => {
    const port = node === start?.node ? start : node === end?.node ? end : null;
    return node.name + (port && node.type === "Client" ? " " + port.name : "");
  }).join(" → ");
  path.textContent = format(result.request, result.source, target);
  status.append(path);
  if (result.reply.length) {
    const back = document.createElement("div");
    const reversed = [...result.request].reverse();
    const reply = format(result.reply, result.returnPort, result.source);
    back.textContent = format(reversed, target, result.source) === reply
      ? "Reply returned along the same path." : "Reply · " + reply;
    status.append(back);
  }
  drawLinks();
}

function position(button, node) {
  button.style.left = node.x + "%";
  button.style.top = node.y + "%";
}

function addIcon(node) {
  const button = document.createElement("button");
  button.className = "net-device";
  button.innerHTML = '<svg aria-hidden="true"><use href="#net-' + node.type + '"/></svg><b></b><small></small>';
  button.setAttribute("aria-pressed", node === selected);
  position(button, node);
  map.append(button);
  let drag;
  let moved;
  button.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    moved = false;
    drag = { x: event.clientX, y: event.clientY, left: node.x, top: node.y };
    button.setPointerCapture(event.pointerId);
  };
  button.onpointermove = event => {
    if (!drag || !button.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    const margin = 4300 / map.clientWidth;
    node.x = Math.min(100 - margin, Math.max(margin, drag.left + dx * 100 / map.clientWidth));
    node.y = Math.min(85, Math.max(15, drag.top + dy * 100 / map.clientHeight));
    position(button, node);
    drawLinks();
  };
  button.onlostpointercapture = () => { drag = null; };
  button.onclick = event => {
    if (event.detail && moved) return;
    selected = node;
    map.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", false);
    button.setAttribute("aria-pressed", true);
    inspect();
  };
}

function showLeases() {
  if (selected?.type === "Client") {
    ports.querySelectorAll(".net-interface").forEach((row, index) => {
      const port = selected.ports[index];
      const lease = row.querySelector("output");
      if (!lease || !port.automatic) return;
      lease.textContent = port.leaseError || port.address + "\n" + port.server.name;
      row.querySelector("label input").value = port.gateway;
    });
  }
  if (selected?.pool?.enabled) {
    const leases = nodes.flatMap(node => node.ports).filter(port => port.server === selected);
    const rows = leases.map(port => port.node.name + " " + port.name + " · " + port.address);
    panel.querySelector("#net-leases").textContent = rows.join("\n") || "No leases";
  }
}

function updateLabels() {
  assignLeases(nodes);
  showLeases();
  const buttons = map.querySelectorAll(".net-device");
  nodes.forEach((node, i) => {
    buttons[i].querySelector("b").textContent = node.name;
    buttons[i].title = node.name;
    const label = buttons[i].querySelector("small");
    const up = node.ports.filter(port => port.up);
    const active = up.filter(port => port.peer?.up);
    const address = active.find(port => port.address)?.address || up.find(port => port.address)?.address;
    if (node.type === "AP") label.textContent = node.radio ? node.ssid || "No SSID" : "Radio off";
    else if (!up.length) label.textContent = "Down";
    else if (node.type === "Client" && active.length > 1) label.textContent = "LAN + Wi-Fi";
    else if (node.type === "Client" || node.type === "Server") label.textContent = address?.split("/")[0] || "No IP";
    else label.textContent = active.length + " / " + node.ports.length + " ports";
  });
  updateEndpoints();
}

function field(label, object, key, hint) {
  const input = document.createElement("input");
  input.placeholder = hint;
  input.setAttribute("aria-label", label);
  input.autocomplete = "off";
  input.spellcheck = false;
  input.value = object[key];
  input.oninput = () => {
    object[key] = input.value.trim();
    updateLabels();
  };
  return input;
}

function clientSettings(row, port) {
  const controls = panel.querySelector("#net-client").content.cloneNode(true);
  const mode = controls.querySelector("select");
  mode.setAttribute("aria-label", port.name + " address assignment");
  mode.value = port.automatic ? "auto" : "manual";
  mode.onchange = () => {
    port.automatic = mode.value === "auto";
    if (port.automatic) {
      port.manualAddress = port.address;
      port.manualGateway = port.gateway;
    } else {
      port.address = port.manualAddress || "";
      port.gateway = port.manualGateway || "";
      port.server = null;
      port.leaseError = "";
    }
    updateLabels();
    inspect();
  };
  if (!port.automatic) {
    controls.querySelector("output").replaceWith(field(port.name + " IPv4 address and prefix", port, "address", "IPv4 / prefix"));
  }
  const gatewayField = controls.querySelector("label input");
  gatewayField.setAttribute("aria-label", port.name + " gateway");
  gatewayField.value = port.gateway;
  gatewayField.readOnly = port.automatic;
  gatewayField.oninput = () => {
    port.gateway = gatewayField.value.trim();
    clearTest();
  };
  row.append(controls);
}

function showName() {
  deviceName.value = selected.name === selected.defaultName ? "" : selected.name;
  nameError.hidden = true;
}

function inspect() {
  settings.hidden = !selected;
  if (!selected) return;
  settings.querySelector("h3").textContent = selected.defaultName;
  showName();
  ports.replaceChildren();
  const client = selected.type === "Client";
  const ap = selected.type === "AP";
  const bridge = isBridge(selected);
  for (const port of selected.ports) {
    const row = document.createElement("div");
    row.className = "net-port";
    if (client) {
      row.classList.add("net-interface");
      const heading = document.createElement("b");
      heading.textContent = port.wireless ? "Wi-Fi" : "Ethernet";
      row.append(heading);
    }
    const state = document.createElement("button");
    state.setAttribute("aria-pressed", port.up);
    state.textContent = port.name + (port.up ? " · Up" : " · Down");
    state.onclick = () => {
      port.up = !port.up;
      updateLabels();
      inspect();
    };
    row.append(state);
    const cable = document.createElement("select");
    cable.setAttribute("aria-label", port.name + " connection");
    cable.add(new Option(port.peer ? "Disconnect" : port.wireless ? "Join Wi-Fi…" : "Connect to…"));
    const peers = port.wireless ? nodes.filter(node => node.type === "AP")
      : nodes.filter(node => node !== selected).flatMap(node => node.ports)
        .filter(other => !other.wireless && (!other.peer || other === port.peer));
    for (const peer of peers) {
      const label = port.wireless ? peer.ssid + " (" + peer.name + ")" : peer.node.name + " · " + peer.name;
      cable.add(new Option(label));
    }
    cable.selectedIndex = peers.indexOf(port.wireless ? port.peer?.node : port.peer) + 1;
    cable.onchange = () => {
      const peer = peers[cable.selectedIndex - 1];
      if (port.wireless && peer) join(port, peer);
      else connect(port, peer || null);
      updateLabels();
      inspect();
    };
    row.append(cable);
    if (client) clientSettings(row, port);
    else if (!bridge) {
      row.append(field(port.name + " IPv4 address and prefix", port, "address", "IPv4 / prefix"));
    }
    ports.append(row);
  }
  panel.querySelector("#net-radio").hidden = !ap;
  if (ap) {
    ssid.value = selected.ssid;
    radio.checked = selected.radio;
    isolation.checked = selected.isolated;
    const clients = selected.stations.map(port => port.peer.node.name);
    panel.querySelector("#net-stations").textContent = clients.join(", ") || "No clients";
  }
  gateway.hidden = bridge || client;
  const gatewayField = gateway.querySelector("input");
  gatewayField.value = selected.gateway;
  panel.querySelector("#net-server").hidden = !selected.pool;
  if (selected.pool) {
    dhcp.checked = selected.pool.enabled;
    panel.querySelector("#net-pool").hidden = !dhcp.checked;
    serving.parentElement.hidden = selected.ports.length === 1;
    serving.replaceChildren(...selected.ports.map(port => new Option(port.name)));
    serving.selectedIndex = selected.pool.port;
    for (const input of poolInputs) input.value = selected.pool[input.dataset.pool];
  }
  showLeases();
  panel.querySelector("#net-static").hidden = selected.type !== "Router";
  routes.replaceChildren();
  if (selected.routes.length) {
    const labels = document.createElement("div");
    labels.className = "net-route";
    labels.innerHTML = "<span>Network / prefix</span><span>Next hop</span>";
    routes.append(labels);
  }
  for (const route of selected.routes) {
    const row = document.createElement("div");
    row.className = "net-route";
    const remove = document.createElement("button");
    remove.textContent = "×";
    remove.setAttribute("aria-label", "Remove route");
    remove.onclick = () => {
      selected.routes.splice(selected.routes.indexOf(route), 1);
      inspect();
      clearTest();
    };
    row.append(field("Destination network", route, "network", "Network / prefix"),
      field("Next hop", route, "via", "Next hop"), remove);
    routes.append(row);
  }
}

function render() {
  map.querySelectorAll(".net-device").forEach(button => button.remove());
  panel.querySelector("#net-empty").hidden = nodes.length > 0;
  for (const node of nodes) addIcon(node);
  updateLabels();
  inspect();
}

function nameTaken(name, except) {
  return nodes.some(node => node !== except && (node.name === name || node.defaultName === name));
}

function add(type) {
  let number = 1;
  while (nameTaken(type + " " + number)) number++;
  const slots = [];
  for (const y of [50, 19, 81]) {
    for (const x of [50, 16, 84, 33, 67]) {
      const distance = Math.min(...nodes.map(n => Math.hypot((x - n.x) * map.clientWidth, (y - n.y) * map.clientHeight)));
      slots.push({ x, y, distance });
    }
  }
  slots.sort((a, b) => b.distance - a.distance);
  selected = device(type, number, slots[0].x, slots[0].y);
  nodes.push(selected);
  render();
}

deviceName.onfocus = () => {
  nameBeforeEdit = selected.name;
};
deviceName.oninput = () => {
  const name = deviceName.value.trim() || selected.defaultName;
  const duplicate = nameTaken(name, selected);
  nameError.hidden = !duplicate;
  selected.name = duplicate ? nameBeforeEdit : name;
  updateLabels();
};
deviceName.onblur = showName;
deviceName.onkeydown = event => {
  if (event.key === "Enter" && !event.isComposing) deviceName.blur();
};
ssid.oninput = () => {
  selected.ssid = ssid.value.trim();
  updateLabels();
};
radio.onchange = () => {
  selected.radio = radio.checked;
  updateLabels();
};
isolation.onchange = () => {
  selected.isolated = isolation.checked;
  updateLabels();
};
dhcp.onchange = () => {
  selected.pool.enabled = dhcp.checked;
  updateLabels();
  inspect();
};
serving.onchange = () => {
  selected.pool.port = serving.selectedIndex;
  updateLabels();
};
for (const input of poolInputs) {
  input.oninput = () => {
    selected.pool[input.dataset.pool] = input.value.trim();
    updateLabels();
  };
}
gateway.querySelector("input").oninput = event => {
  selected.gateway = event.target.value.trim();
  clearTest();
};
panel.querySelector("#net-add-route").onclick = () => {
  selected.routes.push({ network: "", via: "" });
  inspect();
  routes.lastElementChild.querySelector("input").focus();
};
panel.querySelector("#net-delete").onclick = () => {
  for (const station of [...(selected.stations || [])]) connect(station.peer, null);
  for (const port of selected.ports) connect(port, null);
  nodes.splice(nodes.indexOf(selected), 1);
  selected = nodes[0];
  render();
};
for (const button of panel.querySelectorAll("[data-add]")) {
  button.onclick = () => add(button.dataset.add);
}
panel.querySelector("#net-clear").onclick = () => {
  nodes = [];
  selected = null;
  render();
};
panel.querySelector("#net-wifi").onclick = async () => {
  const point = selected?.type === "AP" ? selected : selected?.ports.find(port => port.wireless)?.peer?.node;
  try {
    const { openWifi } = await import("./wifi.js?v=1");
    if (panel.closest("dialog[open]")) openWifi(point?.ssid ?? nodes.find(node => node.type === "AP")?.ssid ?? "");
  } catch (error) {
    clearTest();
    status.textContent = "Could not load the QR tool. Reload the page and try again.";
    console.error(error);
  }
};
check.onclick = () => {
  clearTest();
  const issues = checkNetwork(nodes);
  status.dataset.state = issues.length ? "failed" : "success";
  const title = document.createElement("strong");
  title.textContent = issues.length ? "Check configuration" : "No configuration issues found";
  status.append(title);
  for (const issue of issues) {
    const item = document.createElement("div");
    item.textContent = issue;
    status.append(item);
  }
};
examples.onchange = () => {
  if (!examples.value) return;
  const load = { wifi: wirelessExample, dual: dualExample, routed: example };
  nodes = load[examples.value]();
  examples.value = "";
  selected = nodes[0];
  render();
};
compact.addEventListener("change", updateEndpoints);
from.onchange = clearTest;
to.onchange = clearTest;
test.onclick = runTest;
render();

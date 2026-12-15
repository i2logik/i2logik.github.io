import {
  assignLeases, checkNetwork, connect, device, example, isBridge, join, ping, wirelessExample
} from "./routing.js?v=2";

const panel = document.querySelector("#netlab");
const map = panel.querySelector("#net-map");
const links = panel.querySelector("#net-links");
const settings = panel.querySelector("#net-settings");
const ports = panel.querySelector("#net-ports");
const gateway = panel.querySelector("#net-gateway");
const routes = panel.querySelector("#net-routes");
const from = panel.querySelector("#net-from");
const to = panel.querySelector("#net-to");
const test = panel.querySelector("#net-ping");
const status = panel.querySelector("#net-result");
const compact = matchMedia("(max-width: 580px)");
const mode = panel.querySelector("#net-mode");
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
let endpoints = [];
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
      if (!port.peer || (!port.peer.wireless && node.name > port.peer.node.name)) continue;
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

function updateEndpoints() {
  const previousFrom = endpoints[from.selectedIndex];
  const previousTo = endpoints[to.selectedIndex];
  endpoints = nodes.filter(node => !isBridge(node)).flatMap(node => node.ports);
  for (const select of [from, to]) {
    select.replaceChildren();
    for (const port of endpoints) {
      const name = port.node.name + (port.node.type === "Router" ? " " + port.name : "");
      select.add(new Option(name + (port.address && !compact.matches ? " · " + port.address.split("/")[0] : "")));
    }
  }
  from.selectedIndex = endpoints.includes(previousFrom) ? endpoints.indexOf(previousFrom) : 0;
  to.selectedIndex = endpoints.includes(previousTo) ? endpoints.indexOf(previousTo) : 1;
  if (from.selectedIndex === to.selectedIndex) {
    to.selectedIndex = endpoints.findIndex(p => p.node !== endpoints[from.selectedIndex]?.node);
  }
  clearTest();
  check.disabled = !nodes.length;
  test.disabled = !endpoints.some(p => p.node !== endpoints[0].node);
}

function runTest() {
  const source = endpoints[from.selectedIndex];
  const target = endpoints[to.selectedIndex];
  clearTest();
  if (!source || !target || source.node === target.node) {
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
  const format = nodes => nodes.map(node => node.name).join(" → ");
  path.textContent = format(result.request);
  status.append(path);
  if (result.reply.length) {
    const back = document.createElement("div");
    const reversed = [...result.request].reverse();
    back.textContent = format(reversed) === format(result.reply)
      ? "Reply returned along the same path." : "Reply · " + format(result.reply);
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
  button.querySelector("b").textContent = node.name;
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
  if (selected?.pool?.enabled) {
    const leases = nodes.filter(node => node.automatic && node.server === selected);
    const rows = leases.map(client => client.name + " · " + client.ports[0].address);
    panel.querySelector("#net-leases").textContent = rows.join("\n") || "No leases";
  }
}

function updateLabels() {
  assignLeases(nodes);
  showLeases();
  const buttons = map.querySelectorAll(".net-device");
  nodes.forEach((node, i) => {
    const label = buttons[i].querySelector("small");
    const up = node.ports.filter(port => port.up);
    const active = up.filter(port => port.peer?.up);
    const address = up.find(port => port.address)?.address;
    if (node.type === "AP") label.textContent = node.radio ? node.ssid || "No SSID" : "Radio off";
    else if (!up.length) label.textContent = "Down";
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

function inspect() {
  settings.hidden = !selected;
  if (!selected) return;
  settings.querySelector("h3").textContent = selected.name;
  ports.replaceChildren();
  const client = selected.type === "Client";
  const ap = selected.type === "AP";
  const bridge = isBridge(selected);
  for (const port of selected.ports) {
    const row = document.createElement("div");
    row.className = "net-port";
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
    cable.add(new Option(port.peer ? "Disconnect" : "Connect to…"));
    const peers = nodes.filter(node => node !== selected).flatMap(node => node.ports)
      .filter(other => !other.peer || other === port.peer);
    for (const peer of peers) {
      cable.add(new Option(peer.node.name + " · " + peer.name));
    }
    const accessPoints = client ? nodes.filter(node => node.type === "AP") : [];
    for (const point of accessPoints) {
      cable.add(new Option("Wi-Fi · " + point.ssid + " (" + point.name + ")"));
    }
    if (port.peer?.wireless) cable.selectedIndex = 1 + peers.length + accessPoints.indexOf(port.peer.node);
    else cable.selectedIndex = peers.indexOf(port.peer) + 1;
    cable.onchange = () => {
      const index = cable.selectedIndex - 1;
      if (index >= peers.length) join(port, accessPoints[index - peers.length]);
      else connect(port, peers[index] || null);
      updateLabels();
      inspect();
    };
    row.append(cable);
    if (!bridge && !selected.automatic) {
      row.append(field(port.name + " IPv4 address and prefix", port, "address", "IPv4 / prefix"));
    }
    ports.append(row);
  }
  panel.querySelector("#net-client").hidden = !client;
  mode.value = selected.automatic ? "auto" : "manual";
  const lease = panel.querySelector("#net-lease");
  lease.hidden = !selected.automatic;
  if (selected.automatic) {
    lease.textContent = selected.leaseError || selected.ports[0].address + " from " + selected.server.name;
  }
  panel.querySelector("#net-radio").hidden = !ap;
  if (ap) {
    ssid.value = selected.ssid;
    radio.checked = selected.radio;
    isolation.checked = selected.isolated;
    const clients = selected.stations.map(port => port.peer.node.name);
    panel.querySelector("#net-stations").textContent = clients.join(", ") || "No clients";
  }
  gateway.hidden = bridge;
  const gatewayField = gateway.querySelector("input");
  gatewayField.readOnly = Boolean(selected.automatic);
  gatewayField.value = selected.gateway;
  panel.querySelector("#net-server").hidden = !selected.pool;
  if (selected.pool) {
    dhcp.checked = selected.pool.enabled;
    panel.querySelector("#net-pool").hidden = !dhcp.checked;
    serving.parentElement.hidden = selected.ports.length === 1;
    serving.replaceChildren(...selected.ports.map(port => new Option(port.name)));
    serving.selectedIndex = selected.pool.port;
    for (const input of poolInputs) input.value = selected.pool[input.dataset.pool];
    showLeases();
  }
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

function add(type) {
  let number = 1;
  while (nodes.some(node => node.name === type + " " + number)) number++;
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

mode.onchange = () => {
  selected.automatic = mode.value === "auto";
  if (selected.automatic) {
    selected.manualAddress = selected.ports[0].address;
    selected.manualGateway = selected.gateway;
  } else {
    selected.ports[0].address = selected.manualAddress || "";
    selected.gateway = selected.manualGateway || "";
    selected.server = null;
  }
  updateLabels();
  inspect();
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
  nodes = examples.value === "wifi" ? wirelessExample() : example();
  examples.value = "";
  selected = nodes[0];
  render();
};
compact.addEventListener("change", updateEndpoints);
from.onchange = clearTest;
to.onchange = clearTest;
test.onclick = runTest;
render();

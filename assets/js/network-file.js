import { connect, device, join, setStation } from "./routing.js?v=5";

export function saveNetwork(nodes) {
  const devices = nodes.map(node => {
    const { name, defaultName, type, x, y, gateway, routes, pool, mode, ssid, radio, isolated } = node;
    const ports = node.ports.map(port => {
      const { up, address, gateway, automatic, manualAddress, manualGateway, peer } = port;
      const link = peer ? [nodes.indexOf(peer.node), peer.node.ports.indexOf(peer)] : null;
      return { up, address, gateway, automatic, manualAddress, manualGateway, link };
    });
    return { name, defaultName, type, x, y, gateway, routes, pool, mode, ssid, radio, isolated, ports };
  });
  return JSON.stringify({ version: 1, devices }, null, 2);
}

function requireValid(condition) {
  if (!condition) throw new Error("Invalid network file.");
}

export function openNetwork(text) {
  const { version, devices } = JSON.parse(text);
  requireValid(version === 1 && Array.isArray(devices) && devices.length <= 256);
  const names = new Set();
  const nodes = devices.map(data => {
    const { name, type, defaultName, x, y } = data;
    requireValid(["Client", "Server", "Router", "Switch", "AP"].includes(type));
    requireValid(typeof name === "string" && name.trim() && name.length <= 32 && !names.has(name));
    requireValid(typeof defaultName === "string" && defaultName.startsWith(type + " ") && / [1-9]\d*$/.test(defaultName));
    names.add(name);
    requireValid([x, y].every(value => Number.isFinite(value) && value >= 0 && value <= 100));
    const node = device(type, Number(defaultName.split(" ")[1]), x, y);
    requireValid(node.defaultName === defaultName && typeof data.gateway === "string");
    node.name = name;
    node.gateway = data.gateway;
    if (node.pool) {
      const { port, enabled, start, end, gateway } = data.pool;
      requireValid(Number.isInteger(port) && node.ports[port] && typeof enabled === "boolean");
      requireValid([start, end, gateway].every(value => typeof value === "string"));
      node.pool = { port, enabled, start, end, gateway };
    }
    if (type === "Router") {
      node.routes = data.routes.map(({ network, via, metric = 10, enabled = true }) => {
        requireValid(typeof network === "string" && typeof via === "string" && typeof enabled === "boolean");
        requireValid(Number.isInteger(metric) && metric >= 0 && metric <= 65535);
        return { network, via, metric, enabled };
      });
    }
    if (type === "AP") {
      requireValid(["sta", "ap"].includes(data.mode) && typeof data.ssid === "string");
      node.radio = Boolean(data.radio);
      node.isolated = Boolean(data.isolated);
      node.ssid = data.ssid;
      setStation(node, data.mode === "sta");
    }
    requireValid(data.ports.length === node.ports.length);
    node.ports.forEach((port, i) => {
      if (node.mode === "sta" && port.wireless) return;
      const saved = data.ports[i];
      requireValid(typeof saved.up === "boolean" && typeof saved.address === "string");
      port.up = saved.up;
      port.address = saved.address;
      if (node.type === "Client") {
        port.automatic = Boolean(saved.automatic);
        port.gateway = String(saved.gateway || "");
        port.manualAddress = String(saved.manualAddress || "");
        port.manualGateway = String(saved.manualGateway || "");
      }
    });
    return node;
  });
  requireValid(new Set(nodes.map(node => node.defaultName)).size === nodes.length);
  nodes.forEach((node, i) => node.ports.forEach((port, j) => {
    const link = devices[i].ports[j].link;
    if (!link) return;
    const [other, index] = link;
    requireValid(Number.isInteger(other) && Number.isInteger(index) && nodes[other] && other !== i);
    if (port.wireless) {
      requireValid(index === -1);
      join(port, nodes[other]);
    } else {
      const back = devices[other].ports[index]?.link;
      requireValid(back?.[0] === i && back[1] === j);
      if (!port.peer) connect(port, nodes[other].ports[index]);
    }
  }));
  return nodes;
}

export function download(blob, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}

async function iconSheet(panel) {
  const symbols = panel.querySelector(".symbols").cloneNode(true);
  symbols.removeAttribute("class");
  symbols.setAttribute("width", "440");
  symbols.setAttribute("height", "64");
  symbols.querySelectorAll("symbol").forEach((item, i) => {
    const use = document.createElementNS(symbols.namespaceURI, "use");
    use.setAttribute("href", "#" + item.id);
    use.setAttribute("x", i * 88);
    use.setAttribute("width", 88);
    use.setAttribute("height", 64);
    symbols.append(use);
  });
  const image = new Image();
  const svg = new XMLSerializer().serializeToString(symbols);
  image.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

export async function downloadMap(panel, nodes) {
  const icons = await iconSheet(panel);
  const canvas = document.createElement("canvas");
  const width = 1200;
  const rows = [];
  for (const node of nodes) {
    const info = node.ports.filter(port => port.address || port.peer).map(port => {
      const peer = port.peer;
      const endpoint = peer ? " → " + peer.node.name + " " + peer.name : "";
      return port.name + (port.up ? "" : " (down)") + (port.address ? "  " + port.address : "") + endpoint;
    });
    for (const route of node.routes) info.push(route.network + " via " + route.via + " · metric " + (route.metric ?? 10) + (route.enabled === false ? " · disabled" : ""));
    if (node.gateway) info.push("Default via " + node.gateway);
    rows.push({ name: node.name, info });
  }
  const height = 784 + rows.reduce((total, row) => total + 25 * Math.max(1, row.info.length) + 18, 0);
  const scale = Math.min(2, 8192 / height);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#0d171e";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#23333c";
  for (let x = 10; x < width; x += 20) {
    for (let y = 10; y < 740; y += 20) ctx.fillRect(x, y, 2, 2);
  }
  const x = percent => 80 + parseFloat(percent) * 10.4;
  const y = percent => 42 + parseFloat(percent) * 6.46;
  for (const line of panel.querySelectorAll("#net-links line:not(.packet)")) {
    ctx.beginPath();
    ctx.setLineDash(line.matches(".wireless") ? [4, 7] : line.matches(".down") ? [9, 7] : []);
    ctx.strokeStyle = getComputedStyle(line).stroke;
    ctx.lineWidth = 3;
    ctx.moveTo(x(line.getAttribute("x1")), y(line.getAttribute("y1")));
    ctx.lineTo(x(line.getAttribute("x2")), y(line.getAttribute("y2")));
    ctx.stroke();
  }
  ctx.textAlign = "center";
  const types = [...panel.querySelectorAll("symbol")].map(symbol => symbol.id.slice(4));
  panel.querySelectorAll(".net-device").forEach((button, i) => {
    const node = nodes[i];
    const left = x(node.x);
    const top = y(node.y);
    ctx.fillStyle = button.matches(".blocked") ? "#49221f" : "#101f28";
    ctx.beginPath();
    ctx.roundRect(left - 92, top - 65, 184, 130, 12);
    ctx.fill();
    ctx.drawImage(icons, 88 * types.indexOf(node.type), 0, 88, 64, left - 44, top - 57, 88, 64);
    ctx.font = "600 20px Geist, sans-serif";
    ctx.fillStyle = "#eff9ff";
    ctx.fillText(node.name, left, top + 31, 169);
    ctx.font = "16px monospace";
    ctx.fillStyle = "#90d7d3";
    ctx.fillText(button.querySelector("small").textContent, left, top + 53, 169);
  });
  ctx.textAlign = "left";
  let top = 752;
  for (const row of rows) {
    ctx.fillStyle = "#30444d";
    ctx.fillRect(35, top, width - 70, 1);
    top += 28;
    ctx.font = "600 18px Geist, sans-serif";
    ctx.fillStyle = "#93efd6";
    ctx.fillText(row.name, 42, top, 250);
    ctx.fillStyle = "#d1e0eb";
    ctx.font = "17px monospace";
    row.info.forEach((line, i) => ctx.fillText(line, 315, top + i * 25, 838));
    top += Math.max(1, row.info.length) * 25 - 10;
  }
  const image = await new Promise(resolve => canvas.toBlob(resolve));
  if (!image) throw new Error("Cannot create image.");
  download(image, "network.png");
}

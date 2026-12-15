export function device(type, number, x, y) {
  const node = { type, name: type + " " + number, x, y, gateway: "", ports: [], routes: [] };
  const count = { Client: 1, Router: 3, Switch: 6 }[type];
  for (let i = 0; i < count; i++) {
    node.ports.push({ node, name: "eth" + i, address: "", up: true, peer: null });
  }
  return node;
}

export function connect(port, peer) {
  if (port.peer) port.peer.peer = null;
  port.peer = peer;
  if (peer) peer.peer = port;
}

export function example() {
  const left = device("Client", 1, 31, 81);
  const right = device("Client", 2, 69, 81);
  const first = device("Router", 1, 31, 19);
  const second = device("Router", 2, 69, 19);
  const west = device("Switch", 1, 14, 50);
  const east = device("Switch", 2, 86, 50);
  left.ports[0].address = "192.168.1.10/24";
  right.ports[0].address = "192.168.2.10/24";
  left.gateway = "192.168.1.1";
  right.gateway = "192.168.2.1";
  first.ports[0].address = "192.168.1.1/24";
  second.ports[0].address = "192.168.2.1/24";
  first.ports[1].address = "10.0.0.1/30";
  second.ports[1].address = "10.0.0.2/30";
  first.routes.push({ network: "192.168.2.0/24", via: "10.0.0.2" });
  second.routes.push({ network: "192.168.1.0/24", via: "10.0.0.1" });
  connect(left.ports[0], west.ports[0]);
  connect(west.ports[1], first.ports[0]);
  connect(first.ports[1], second.ports[1]);
  connect(second.ports[0], east.ports[1]);
  connect(east.ports[0], right.ports[0]);
  return [left, right, first, second, west, east];
}

function ipv4(value) {
  const parts = value.split(".");
  if (parts.length !== 4 || parts.some(n => !/^(0|[1-9]\d{0,2})$/.test(n) || Number(n) > 255)) return null;
  return parts.reduce((ip, n) => ip * 256 + Number(n), 0);
}

function prefix(address, network = false) {
  const [ip, bits, ...extra] = address.split("/");
  const value = ipv4(ip);
  if (value === null || extra.length || !/^(0|[1-9]\d?)$/.test(bits) || Number(bits) > 32) return null;
  const size = 2 ** (32 - Number(bits));
  const base = value - value % size;
  if (network && value !== base) return null;
  if (!network && (value < 2 ** 24 || value >= 224 * 2 ** 24 ||
      (size > 2 && (value === base || value === base + size - 1)))) return null;
  return { ip, bits: Number(bits), matches: n => n >= base && n < base + size };
}

function route(node, target) {
  const value = ipv4(target);
  const ports = [];
  for (const port of node.ports) {
    if (!port.up || !port.address) continue;
    const subnet = prefix(port.address);
    if (!subnet) return { error: port.name + " needs a valid IPv4 address and prefix." };
    ports.push({ port, subnet });
  }
  ports.sort((a, b) => b.subnet.bits - a.subnet.bits);
  const direct = ports.find(entry => entry.subnet.matches(value));
  let best = direct ? direct.subnet.bits : -1;
  let via;
  for (const row of node.routes) {
    if (!row.network && !row.via) continue;
    const subnet = prefix(row.network, true);
    if (!subnet || ipv4(row.via) === null) return { error: "Check the route network and next hop." };
    if (subnet.matches(value) && subnet.bits > best) {
      via = row.via;
      best = subnet.bits;
    }
  }
  if (!via && direct) return { port: direct.port, next: target };
  const next = via || node.gateway;
  if (!next) return { error: "No route to " + target + ". Set a gateway or a matching route." };
  if (ipv4(next) === null) return { error: "Invalid gateway address." };
  if (ports.some(entry => entry.subnet.ip === next)) return { error: "The gateway is this device." };
  const exit = ports.find(entry => entry.subnet.matches(ipv4(next)));
  if (!exit) return { error: next + " is outside all enabled subnets." };
  return { port: exit.port, next };
}

function resolve(port, next) {
  const queue = [{ port, switches: [] }];
  const visited = new Set();
  let found;
  for (const entry of queue) {
    const peer = entry.port.peer;
    if (!peer?.up) continue;
    if (peer.node.type === "Switch") {
      if (visited.has(peer.node)) continue;
      visited.add(peer.node);
      for (const other of peer.node.ports) {
        if (other !== peer && other.up) queue.push({ port: other, switches: [...entry.switches, peer.node] });
      }
    } else if (peer.node !== port.node && prefix(peer.address)?.ip === next) {
      if (found) return { error: "Duplicate address " + next + " on this link." };
      found = { peer, switches: entry.switches };
    }
  }
  if (!port.peer) return { error: port.name + " is unplugged." };
  if (!port.peer.up) return { error: port.peer.node.name + " " + port.peer.name + " is down." };
  return found || { error: "No answer from " + next + " on " + port.name + ". Check cables and addresses." };
}

function send(source, target, path) {
  const visited = new Set();
  const destination = prefix(target.address).ip;
  let node = source.node;
  while (node !== target.node) {
    if (visited.has(node)) return "Routing loop at " + node.name + ".";
    visited.add(node);
    if (node !== source.node && node.type !== "Router") return node.name + " cannot forward packets.";
    const { port, next, error } = route(node, destination);
    if (error) return node.name + " · " + error;
    const result = resolve(port, next);
    if (result.error) return node.name + " · " + result.error;
    node = result.peer.node;
    path.push(...result.switches, node);
    if (next === destination && result.peer !== target) return "Another interface is using " + next + ".";
  }
  return "";
}

export function ping(source, target) {
  const request = [source.node];
  const reply = [];
  for (const port of [source, target]) {
    const label = port.node.name + " " + port.name;
    if (!port.up) return { request, reply, blocked: port.node, error: label + " is down." };
    if (!prefix(port.address)) return { request, reply, blocked: port.node, error: label + " needs a valid IPv4 address and prefix." };
  }
  if (prefix(source.address).ip === prefix(target.address).ip) {
    return { request, reply, error: "Both endpoints have the same address." };
  }
  let error = send(source, target, request);
  if (!error) {
    reply.push(target.node);
    error = send(target, source, reply);
  }
  return { request, reply, error };
}

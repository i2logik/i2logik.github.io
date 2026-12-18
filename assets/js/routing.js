export function device(type, number, x, y) {
  const name = type + " " + number;
  const node = { type, name, defaultName: name, x, y, gateway: "", ports: [], routes: [] };
  if (type === "AP") {
    node.mode = "ap";
    node.ssid = "Lab-" + number;
    node.radio = true;
    node.isolated = false;
    node.stations = [];
  }
  if (type === "Router" || type === "Server") {
    node.pool = { enabled: type === "Server", port: 0, start: "", end: "", gateway: "" };
  }
  const count = { Client: 2, Router: 3, Switch: 6, Server: 1, AP: 1 }[type];
  for (let i = 0; i < count; i++) {
    const wireless = type === "Client" && i === 1;
    const port = { node, name: wireless ? "wlan0" : "eth" + i, wireless, address: "", up: true, peer: null };
    if (type === "Client") {
      port.automatic = false;
      port.gateway = "";
    }
    node.ports.push(port);
  }
  return node;
}

export function connect(port, peer) {
  if (peer && port.wireless !== peer.wireless) throw new Error("Incompatible interfaces.");
  if (port.peer?.wireless) {
    const ap = port.peer.node;
    ap.stations.splice(ap.stations.indexOf(port.peer), 1);
  }
  if (port.peer) port.peer.peer = null;
  port.peer = peer;
  if (peer) peer.peer = port;
}

export function join(port, ap) {
  if (ap.mode !== "ap" || port.node === ap) throw new Error("Incompatible access point.");
  const station = { node: ap, name: "Wi-Fi", wireless: true, get up() { return ap.radio; } };
  connect(port, station);
  ap.stations.push(station);
}

export function setStation(ap, station) {
  if (station === (ap.mode === "sta")) return;
  if (station) {
    for (const port of [...ap.stations]) connect(port.peer, null);
    ap.mode = "sta";
    ap.ports.push({ node: ap, name: "wlan0", wireless: true, get up() { return ap.radio; }, peer: null });
  } else {
    connect(ap.ports.pop(), null);
    ap.mode = "ap";
  }
}

export function wirelessExample() {
  const laptop = device("Client", 1, 15, 24);
  const wired = device("Client", 2, 15, 76);
  const ap = device("AP", 1, 50, 24);
  const lan = device("Switch", 1, 85, 24);
  const router = device("Router", 1, 50, 76);
  const server = device("Server", 1, 85, 76);
  laptop.ports[1].automatic = true;
  wired.ports[0].address = "192.168.2.10/24";
  wired.ports[0].gateway = "192.168.2.1";
  router.ports[0].address = "192.168.1.1/24";
  router.ports[1].address = "192.168.2.1/24";
  server.ports[0].address = "192.168.1.2/24";
  server.gateway = "192.168.1.1";
  server.pool.start = "192.168.1.100";
  server.pool.end = "192.168.1.149";
  server.pool.gateway = "192.168.1.1";
  join(laptop.ports[1], ap);
  connect(ap.ports[0], lan.ports[0]);
  connect(lan.ports[1], router.ports[0]);
  connect(lan.ports[2], server.ports[0]);
  connect(router.ports[1], wired.ports[0]);
  return [laptop, wired, ap, lan, router, server];
}

export function dualExample() {
  const nodes = wirelessExample();
  const [laptop, , , , router] = nodes;
  laptop.ports[0].address = "10.0.0.2/24";
  laptop.ports[0].gateway = "10.0.0.1";
  router.ports[2].address = "10.0.0.1/24";
  connect(laptop.ports[0], router.ports[2]);
  return nodes;
}

export function bridgeExample() {
  const nodes = wirelessExample();
  const [client, wired, ap] = nodes;
  const station = device("AP", 2, 15, 16);
  setStation(station, true);
  connect(client.ports[1], null);
  client.ports[1].automatic = false;
  client.ports[0].automatic = true;
  client.y = 47;
  ap.y = 16;
  wired.y = 81;
  connect(client.ports[0], station.ports[0]);
  join(station.ports[1], ap);
  return [...nodes, station];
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
  left.ports[0].gateway = "192.168.1.1";
  right.ports[0].gateway = "192.168.2.1";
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

export function backupExample() {
  const [left, right, first, second] = example();
  const backup = device("Router", 3, 50, 55);
  left.x = first.x = 16;
  right.x = second.x = 84;
  for (const [index, router] of [first, second].entries()) {
    const client = index === 0 ? left : right;
    connect(router.ports[0], null);
    connect(client.ports[0], router.ports[0]);
    const subnet = "10.0." + (index + 1);
    router.ports[2].address = subnet + ".1/30";
    backup.ports[index].address = subnet + ".2/30";
    connect(router.ports[2], backup.ports[index]);
    router.routes.push({ network: router.routes[0].network, via: subnet + ".2", metric: 50 });
    backup.routes.push({ network: "192.168." + (index + 1) + ".0/24", via: subnet + ".1" });
  }
  return [left, right, first, second, backup];
}

function ipv4(value) {
  const parts = value.split(".");
  if (parts.length !== 4 || parts.some(n => !/^(0|[1-9]\d{0,2})$/.test(n) || Number(n) > 255)) return null;
  return parts.reduce((ip, n) => ip * 256 + Number(n), 0);
}

function dotted(value) {
  return [24, 16, 8, 0].map(shift => (value >>> shift) & 255).join(".");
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
  return { ip, bits: Number(bits), network: dotted(base) + "/" + bits, matches: n => n >= base && n < base + size };
}

export function networks(node) {
  const entries = [];
  for (const port of node.ports) {
    if (!port.up || !port.address) continue;
    const subnet = prefix(port.address);
    if (subnet) entries.push({ port, subnet });
  }
  return entries.sort((a, b) => b.subnet.bits - a.subnet.bits);
}

export function gateways(node) {
  const hops = [];
  for (const { port, subnet } of networks(node)) {
    for (const { peer } of neighbours(port)) {
      if (peer.node.type !== "Router") continue;
      const ip = prefix(peer.address)?.ip;
      if (ip && subnet.matches(ipv4(ip))) hops.push({ ip, name: peer.node.name, port: port.name });
    }
  }
  return hops;
}

function clientPort(node, target) {
  const value = ipv4(target);
  const ready = node.ports.filter(port => port.up && port.peer?.up && prefix(port.address));
  const local = ready.filter(port => prefix(port.address).matches(value));
  local.sort((a, b) => prefix(b.address).bits - prefix(a.address).bits);
  return local[0] || ready.find(port => port.gateway) || ready[0] ||
    node.ports.find(port => port.peer || port.address || port.automatic) || node.ports[0];
}

function route(node, target, source) {
  const value = ipv4(target);
  const client = node.type === "Client";
  const ports = client ? [{ port: source, subnet: prefix(source.address) }] : networks(node);
  const direct = ports.find(entry => entry.subnet.matches(value));
  const matches = [];
  for (const row of node.routes) {
    if (row.enabled === false || (!row.network && !row.via)) continue;
    const subnet = prefix(row.network, true);
    if (!subnet || ipv4(row.via) === null) return { error: "Check the route network and next hop." };
    if (!subnet.matches(value) || (direct && subnet.bits <= direct.subnet.bits)) continue;
    const exit = ports.find(entry => entry.subnet.matches(ipv4(row.via)));
    matches.push({ row, exit, bits: subnet.bits, metric: row.metric ?? 10 });
  }
  matches.sort((a, b) => b.bits - a.bits || a.metric - b.metric);
  const active = matches.find(match => match.exit?.port.peer?.up);
  if (!active && direct) {
    return { port: direct.port, next: target, network: direct.subnet.network, kind: "Direct" };
  }
  const gateway = client ? source.gateway : node.gateway;
  const chosen = active || (gateway ? null : matches[0]);
  const next = chosen ? chosen.row.via : gateway;
  if (!next) return { error: "No route to " + target + ". Set a gateway or a matching route." };
  if (ipv4(next) === null) return { error: "Invalid gateway address." };
  if (ports.some(entry => entry.subnet.ip === next)) return { error: "The gateway is this device." };
  const exit = ports.find(entry => entry.subnet.matches(ipv4(next)));
  if (!exit) return { error: next + " is outside all enabled subnets." };
  return chosen
    ? { port: exit.port, next, network: chosen.row.network, metric: chosen.metric, kind: "Static" }
    : { port: exit.port, next, network: "0.0.0.0/0", kind: "Default" };
}

export function isBridge(node) {
  return node.type === "Switch" || node.type === "AP";
}

function neighbours(port) {
  const queue = [{ port, switches: [] }];
  const visited = new Set();
  const hosts = [];
  for (const entry of queue) {
    const peer = entry.port.peer;
    if (!peer?.up || peer.node === port.node) continue;
    const node = peer.node;
    if (!isBridge(node)) {
      hosts.push({ peer, switches: entry.switches });
      continue;
    }
    if (visited.has(node)) continue;
    visited.add(node);
    const exits = node.stations && !(peer.wireless && node.isolated)
      ? [...node.ports, ...node.stations] : node.ports;
    for (const other of exits) {
      if (other !== peer && other.up) queue.push({ port: other, switches: [...entry.switches, node] });
    }
  }
  return hosts;
}

function resolve(port, next) {
  const matches = neighbours(port).filter(({ peer }) => prefix(peer.address)?.ip === next);
  if (matches.length > 1) return { error: "Duplicate address " + next + " on this link." };
  if (matches.length) return matches[0];
  if (!port.peer) return { error: port.name + " is unplugged." };
  if (!port.peer.up) return { error: port.peer.node.name + " " + port.peer.name + " is down." };
  return { error: "No answer from " + next + " on " + port.name + ". Check cables and addresses." };
}

function poolError(server) {
  const pool = server.pool;
  const subnet = prefix(server.ports[pool.port].address);
  if (!subnet) return "Set an IPv4 address and prefix on the serving port.";
  const start = ipv4(pool.start);
  const end = ipv4(pool.end);
  if (start === null || end === null || start > end) return "Check the DHCP pool range.";
  for (const ip of [pool.start, pool.end, pool.gateway].filter(Boolean)) {
    if (!prefix(ip + "/" + subnet.bits) || !subnet.matches(ipv4(ip))) {
      return ip + " is not a usable host in the serving subnet.";
    }
  }
  return "";
}

function lease(port) {
  if (!port.up) return "Interface is down.";
  if (!port.peer) return "No connection.";
  if (port.peer.wireless && !port.peer.up) return port.peer.node.name + " radio is off.";
  const hosts = neighbours(port);
  const servers = hosts.filter(({ peer }) => {
    const pool = peer.node.pool;
    return pool?.enabled && peer.node.ports[pool.port] === peer;
  });
  if (!servers.length) return "No DHCP server on this network.";
  if (servers.length > 1) return "Multiple DHCP servers · " + servers.map(s => s.peer.node.name).join(", ") + ".";
  const server = servers[0].peer;
  const error = poolError(server.node);
  if (error) return server.node.name + " · " + error;
  const { start, end, gateway } = server.node.pool;
  const subnet = prefix(server.address);
  const used = new Set(neighbours(server).map(({ peer }) => prefix(peer.address)?.ip));
  used.add(subnet.ip);
  used.add(gateway);
  const last = ipv4(end);
  for (let value = ipv4(start); value <= last; value++) {
    const address = dotted(value);
    if (used.has(address)) continue;
    port.address = address + "/" + subnet.bits;
    port.gateway = gateway;
    port.server = server.node;
    return "";
  }
  return server.node.name + " has no free addresses.";
}

export function assignLeases(nodes) {
  const ports = nodes.flatMap(node => node.ports).filter(port => port.automatic);
  for (const port of ports) {
    port.address = "";
    port.gateway = "";
    port.server = null;
  }
  for (const port of ports) port.leaseError = lease(port);
}

function checkHop(port, hop) {
  if (!port || ipv4(hop) === null || !prefix(port.address)?.matches(ipv4(hop))) {
    return hop + " is outside the interface subnet.";
  }
  if (prefix(port.address).ip === hop) return "The gateway is this device.";
  const result = resolve(port, hop);
  if (result.error) return result.error;
  if (result.peer.node.type !== "Router") return hop + " does not forward packets.";
  return "";
}

export function checkNetwork(nodes) {
  const issues = new Set();
  for (const node of nodes) {
    const report = message => issues.add(node.name + " · " + message);
    if (node.type === "AP") {
      if (!node.radio) report("Radio is off.");
      if (node.mode === "ap" && !node.ssid) report("Set a Wi-Fi name.");
      if (node.mode === "sta" && !node.ports[1].peer?.up) report("No wireless uplink.");
      if (!node.ports[0].up || !node.ports[0].peer?.up) report("No wired uplink.");
    }
    if (isBridge(node)) continue;
    const client = node.type === "Client";
    if (node.pool?.enabled) {
      const error = poolError(node);
      if (error) report(error);
      if (!node.ports[node.pool.port].up) report("DHCP port is down.");
    }
    for (const port of node.ports) {
      if (!port.peer && !port.address && !port.automatic && (client || node.type === "Router")) continue;
      if (port.automatic && port.leaseError) {
        report(port.name + " · " + port.leaseError);
        continue;
      }
      if (!port.up) {
        report(port.name + " is down.");
        continue;
      }
      if (!port.peer) report(port.name + " is unplugged.");
      else if (!port.peer.up) report(port.peer.node.name + " " + port.peer.name + " is down.");
      const subnet = prefix(port.address);
      if (!subnet) report("Check the IPv4 address and prefix on " + port.name + ".");
      else if (node.ports.some(other => other !== port && other.up && prefix(other.address)?.ip === subnet.ip) ||
               neighbours(port).some(({ peer }) => prefix(peer.address)?.ip === subnet.ip)) {
        report("Duplicate address " + subnet.ip + ".");
      }
      if (client && port.gateway) {
        const error = checkHop(port, port.gateway);
        if (error) report(port.name + " · " + error);
      }
    }
    if (client) {
      const connected = node.ports.filter(port => port.up && port.peer?.up);
      if (!node.ports.some(port => port.peer)) report("No connection.");
      if (connected.some(port => port.address) && !connected.some(port => port.gateway)) {
        report("No gateway. Only local addresses are reachable.");
      }
      continue;
    }
    const enabled = node.routes.filter(row => row.enabled !== false);
    for (const entry of enabled) {
      if (!prefix(entry.network, true) || ipv4(entry.via) === null) report("Check the static route.");
    }
    for (const hop of [node.gateway, ...enabled.map(row => row.via)].filter(Boolean)) {
      const out = node.ports.find(port => port.up && ipv4(hop) !== null && prefix(port.address)?.matches(ipv4(hop)));
      const error = checkHop(out, hop);
      if (error) report(error);
    }
  }
  return [...issues];
}

function send(source, target, path, steps) {
  const visited = new Set();
  const destination = prefix(target.address).ip;
  let node = source.node;
  while (node !== target.node) {
    if (visited.has(node)) return "Routing loop at " + node.name + ".";
    visited.add(node);
    if (node !== source.node && node.type !== "Router") return node.name + " cannot forward packets.";
    const decision = route(node, destination, source);
    const { port, next, error } = decision;
    steps.push({ node, ...decision });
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
  if (source.type === "Client") source = clientPort(source, target.address.split("/")[0]);
  const request = [source.node];
  const reply = [];
  for (const port of [source, target]) {
    const label = port.node.name + " " + port.name;
    if (port.automatic && port.leaseError) {
      return { request, reply, blocked: port.node, error: label + " · " + port.leaseError };
    }
    if (!port.up) return { request, reply, blocked: port.node, error: label + " is down." };
    if (!prefix(port.address)) return { request, reply, blocked: port.node, error: label + " needs a valid IPv4 address and prefix." };
  }
  if (prefix(source.address).ip === prefix(target.address).ip) {
    return { request, reply, error: "Both endpoints have the same address." };
  }
  const outbound = [];
  const inbound = [];
  let error = send(source, target, request, outbound);
  let returnPort = target;
  if (!error) {
    reply.push(target.node);
    if (target.node.type === "Client") returnPort = clientPort(target.node, prefix(source.address).ip);
    error = send(returnPort, source, reply, inbound);
  }
  return { request, reply, error, source, returnPort, outbound, inbound };
}

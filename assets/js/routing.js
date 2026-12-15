export function device(type, number, x, y) {
  const node = { type, name: type + " " + number, x, y, gateway: "", ports: [], routes: [] };
  if (type === "AP") {
    node.ssid = "Lab-" + number;
    node.radio = true;
    node.isolated = false;
    node.stations = [];
  }
  if (type === "Client") node.automatic = false;
  if (type === "Router" || type === "Server") {
    node.pool = { enabled: type === "Server", port: 0, start: "", end: "", gateway: "" };
  }
  const count = { Client: 1, Router: 3, Switch: 6, Server: 1, AP: 1 }[type];
  for (let i = 0; i < count; i++) {
    node.ports.push({ node, name: "eth" + i, address: "", up: true, peer: null });
  }
  return node;
}

export function connect(port, peer) {
  if (port.peer?.wireless) {
    const ap = port.peer.node;
    ap.stations.splice(ap.stations.indexOf(port.peer), 1);
    port.name = "eth0";
  }
  if (port.peer) port.peer.peer = null;
  port.peer = peer;
  if (peer) peer.peer = port;
}

export function join(port, ap) {
  const station = { node: ap, name: "Wi-Fi", wireless: true, get up() { return ap.radio; } };
  connect(port, station);
  ap.stations.push(station);
  port.name = "wlan0";
}

export function wirelessExample() {
  const laptop = device("Client", 1, 15, 24);
  const wired = device("Client", 2, 15, 76);
  const ap = device("AP", 1, 50, 24);
  const lan = device("Switch", 1, 85, 24);
  const router = device("Router", 1, 50, 76);
  const server = device("Server", 1, 85, 76);
  laptop.automatic = true;
  wired.ports[0].address = "192.168.2.10/24";
  wired.gateway = "192.168.2.1";
  router.ports[0].address = "192.168.1.1/24";
  router.ports[1].address = "192.168.2.1/24";
  server.ports[0].address = "192.168.1.2/24";
  server.gateway = "192.168.1.1";
  server.pool.start = "192.168.1.100";
  server.pool.end = "192.168.1.149";
  server.pool.gateway = "192.168.1.1";
  join(laptop.ports[0], ap);
  connect(ap.ports[0], lan.ports[0]);
  connect(lan.ports[1], router.ports[0]);
  connect(lan.ports[2], server.ports[0]);
  connect(router.ports[1], wired.ports[0]);
  return [laptop, wired, ap, lan, router, server];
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

function lease(client) {
  const port = client.ports[0];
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
    const address = [24, 16, 8, 0].map(shift => (value >>> shift) & 255).join(".");
    if (used.has(address)) continue;
    port.address = address + "/" + subnet.bits;
    client.gateway = gateway;
    client.server = server.node;
    return "";
  }
  return server.node.name + " has no free addresses.";
}

export function assignLeases(nodes) {
  const clients = nodes.filter(node => node.automatic);
  for (const client of clients) {
    client.ports[0].address = "";
    client.gateway = "";
    client.server = null;
  }
  for (const client of clients) client.leaseError = lease(client);
}

export function checkNetwork(nodes) {
  const issues = new Set();
  for (const node of nodes) {
    const report = message => issues.add(node.name + " · " + message);
    if (node.type === "AP") {
      if (!node.radio) report("Radio is off.");
      if (!node.ssid) report("Set a Wi-Fi name.");
      if (!node.ports[0].up || !node.ports[0].peer?.up) report("No wired uplink.");
    }
    if (isBridge(node)) continue;
    if (node.automatic && node.leaseError) {
      report(node.leaseError);
      continue;
    }
    if (node.pool?.enabled) {
      const error = poolError(node);
      if (error) report(error);
      if (!node.ports[node.pool.port].up) report("DHCP port is down.");
    }
    for (const port of node.ports) {
      if (!port.peer && !port.address && node.type === "Router") continue;
      if (!port.up) {
        report(port.name + " is down.");
        continue;
      }
      if (!port.peer) report(port.name + " is unplugged.");
      else if (!port.peer.up) report(port.peer.node.name + " " + port.peer.name + " is down.");
      const subnet = prefix(port.address);
      if (!subnet) report("Check the IPv4 address and prefix on " + port.name + ".");
      else if (neighbours(port).some(({ peer }) => prefix(peer.address)?.ip === subnet.ip)) {
        report("Duplicate address " + subnet.ip + ".");
      }
    }
    if (!node.gateway && node.type === "Client") report("No gateway. Only local addresses are reachable.");
    for (const entry of node.routes) {
      if (!prefix(entry.network, true) || ipv4(entry.via) === null) report("Check the static route.");
    }
    for (const hop of [node.gateway, ...node.routes.map(row => row.via)].filter(Boolean)) {
      const out = node.ports.find(port => port.up && ipv4(hop) !== null && prefix(port.address)?.matches(ipv4(hop)));
      if (!out) report(hop + " is outside all enabled subnets.");
      else {
        const result = resolve(out, hop);
        if (result.error) report(result.error);
        else if (result.peer.node.type !== "Router") report(hop + " does not forward packets.");
      }
    }
  }
  return [...issues];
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
    if (port.node.automatic && port.node.leaseError) {
      return { request, reply, blocked: port.node, error: label + " · " + port.node.leaseError };
    }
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

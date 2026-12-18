import assert from "node:assert/strict";
import test from "node:test";
import { assignLeases, backupExample, bridgeExample, checkNetwork, connect, device, dualExample, example, gateways, join, ping, setStation, wirelessExample } from "../../assets/js/routing.js";
import { openNetwork, saveNetwork } from "../../assets/js/network-file.js";

test("a ping crosses two routed networks in both directions", () => {
  const [a, b, first, second, west, east] = example();
  const result = ping(a.ports[0], b.ports[0]);
  assert.equal(result.error, "");
  assert.deepEqual(result.request, [a, west, first, second, east, b]);
  assert.deepEqual(result.reply, [...result.request].reverse());
});

test("the reply requires its own static route", () => {
  const [a, b, , second] = example();
  second.routes = [];
  const result = ping(a.ports[0], b.ports[0]);
  assert.match(result.error, /Router 2 .*No route/);
  assert.equal(result.request.at(-1), b);
  assert.equal(result.reply.at(-1), second);
});

test("a more specific static route overrides a default route", () => {
  const [a, b, first] = example();
  first.routes.unshift({ network: "0.0.0.0/0", via: "192.168.1.90" });
  assert.equal(ping(a.ports[0], b.ports[0]).error, "");
  first.routes.pop();
  assert.match(ping(a.ports[0], b.ports[0]).error, /No answer from 192.168.1.90/);
});

test("a routing loop ends at the repeated router", () => {
  const [a, b, , second] = example();
  second.routes.push({ network: "192.168.2.10/32", via: "10.0.0.1" });
  assert.match(ping(a.ports[0], b.ports[0]).error, /Routing loop at Router 1/);
});

test("clients on the same subnet still need a working cable path", () => {
  const [a, b, , , west, east] = example();
  b.ports[0].address = "192.168.1.20/24";
  a.ports[0].gateway = b.ports[0].gateway = "";
  const run = () => ping(a.ports[0], b.ports[0]);
  assert.match(run().error, /No answer/);
  connect(west.ports[2], east.ports[2]);
  assert.equal(run().error, "");
  east.ports[2].up = false;
  assert.match(run().error, /No answer/);
  connect(a.ports[0], null);
  assert.match(run().error, /unplugged/);
  assert.equal(west.ports[0].peer, null);
});

test("a switch loop terminates and duplicate hosts are detected", () => {
  const [a, b, , , west] = example();
  const extra = device("Switch", 3, 0, 0);
  connect(west.ports[2], extra.ports[0]);
  connect(west.ports[3], extra.ports[1]);
  assert.equal(ping(a.ports[0], b.ports[0]).error, "");
  const duplicate = device("Client", 3, 0, 0);
  duplicate.ports[0].address = a.ports[0].gateway + "/24";
  connect(extra.ports[2], duplicate.ports[0]);
  assert.match(ping(a.ports[0], b.ports[0]).error, /Duplicate address/);
});

test("prefixes, gateway addresses and local network boundaries are checked", () => {
  const [a, b] = example();
  const run = () => ping(a.ports[0], b.ports[0]);
  for (const address of ["", "192.168.1.256/24", "192.168.1.10/33", "192.168.1.255/24"]) {
    a.ports[0].address = address;
    assert.match(run().error, /valid IPv4/);
  }
  a.ports[0].address = "192.168.1.10/29";
  assert.match(run().error, /outside/);
  a.ports[0].gateway = "192.168.1.10";
  assert.match(run().error, /this device/);
});

test("the wireless client receives a gateway and can reach the wired network", () => {
  const nodes = wirelessExample();
  const [client, wired, ap, lan, router, server] = nodes;
  assignLeases(nodes);
  assert.equal(client.ports[1].address, "192.168.1.100/24");
  assert.equal(client.ports[1].server, server);
  assert.equal(client.ports[1].gateway, router.ports[0].address.split("/")[0]);
  assert.deepEqual(checkNetwork(nodes), []);
  const result = ping(client.ports[1], wired.ports[0]);
  assert.equal(result.error, "");
  assert.deepEqual(result.request, [client, ap, lan, router, wired]);
  assert.deepEqual(result.reply, [...result.request].reverse());
});

test("a router can serve one interface without forwarding DHCP to the other", () => {
  const nodes = wirelessExample();
  const [wireless, wired, , , router, server] = nodes;
  server.pool.enabled = false;
  router.pool = { enabled: true, port: 1, start: "192.168.2.1", end: "192.168.2.3", gateway: "192.168.2.1" };
  wired.ports[0].automatic = true;
  assignLeases(nodes);
  assert.match(wireless.ports[1].leaseError, /No DHCP server/);
  assert.equal(wired.ports[0].address, "192.168.2.2/24");
  assert.equal(wired.ports[0].server, router);
});

test("an isolated wireless client gets a distinct lease but cannot reach its neighbour", () => {
  const nodes = wirelessExample();
  const [a, wired, ap] = nodes;
  const b = device("Client", 3, 0, 0);
  b.ports[1].automatic = true;
  join(b.ports[1], ap);
  nodes.push(b);
  ap.isolated = true;
  assignLeases(nodes);
  assert.equal(b.ports[1].address, "192.168.1.101/24");
  assert.match(ping(a.ports[1], b.ports[1]).error, /No answer/);
  assert.equal(ping(b.ports[1], wired.ports[0]).error, "");
  ap.isolated = false;
  assert.equal(ping(a.ports[1], b.ports[1]).error, "");
});

test("an unplugged access point, radio shutdown and a network change revoke the old lease", () => {
  const nodes = wirelessExample();
  const [client, , ap, lan] = nodes;
  const port = client.ports[1];
  assignLeases(nodes);
  ap.radio = false;
  assignLeases(nodes);
  assert.equal(port.address, "");
  assert.match(client.ports[1].leaseError, /radio is off/);
  ap.radio = true;
  connect(ap.ports[0], null);
  assignLeases(nodes);
  assert.match(client.ports[1].leaseError, /No DHCP server/);
  connect(port, null);
  connect(client.ports[0], lan.ports[3]);
  client.ports[0].automatic = true;
  assignLeases(nodes);
  assert.equal(port.name, "wlan0");
  assert.equal(port.address, "");
  assert.equal(ap.stations.length, 0);
  assert.equal(client.ports[0].address, "192.168.1.100/24");
});

test("the pool skips static addresses and reports exhaustion", () => {
  const nodes = wirelessExample();
  const [client, , , lan, , server] = nodes;
  const fixed = device("Client", 3, 0, 0);
  fixed.ports[0].address = "192.168.1.100/24";
  connect(fixed.ports[0], lan.ports[3]);
  nodes.push(fixed);
  assignLeases(nodes);
  assert.equal(client.ports[1].address, "192.168.1.101/24");
  server.pool.end = "192.168.1.100";
  assignLeases(nodes);
  assert.match(client.ports[1].leaseError, /no free addresses/);
  assert.equal(client.ports[1].address, "");
});

test("conflicting servers, invalid pools and missing gateways are reported", () => {
  const nodes = wirelessExample();
  const [client, , , , router, server] = nodes;
  router.pool.enabled = true;
  assignLeases(nodes);
  assert.match(client.ports[1].leaseError, /Multiple DHCP servers/);
  router.pool.enabled = false;
  server.pool.end = "192.168.2.140";
  assignLeases(nodes);
  assert.match(client.ports[1].leaseError, /serving subnet/);
  server.pool.end = "192.168.1.140";
  server.pool.gateway = "";
  assignLeases(nodes);
  assert.match(checkNetwork(nodes).join(" "), /No gateway/);
  server.pool.gateway = "192.168.1.3";
  assignLeases(nodes);
  assert.match(checkNetwork(nodes).join(" "), /No answer from 192.168.1.3/);
});

test("checking a network flags a failed access point uplink and disabled client port", () => {
  const nodes = wirelessExample();
  const [, wired, ap] = nodes;
  ap.ports[0].up = false;
  wired.ports[0].up = false;
  assignLeases(nodes);
  const issues = checkNetwork(nodes);
  assert(issues.includes("AP 1 · No wired uplink."));
  assert(issues.includes("Client 2 · eth0 is down."));
});

test("a client can use Ethernet and Wi-Fi together and select either for ping", () => {
  const nodes = dualExample();
  const [client, wired, ap, lan, router, server] = nodes;
  const [ethernet, wifi] = client.ports;
  assignLeases(nodes);
  assert.deepEqual(checkNetwork(nodes), []);
  assert.equal(ethernet.address, "10.0.0.2/24");
  assert.equal(wifi.address, "192.168.1.100/24");
  const target = wired.ports[0];
  assert.equal(ping(client, target).source, ethernet);
  assert.deepEqual(ping(client, target).request, [client, router, wired]);
  assert.equal(ping(client, server.ports[0]).source, wifi);
  const wireless = ping(wifi, target);
  assert.equal(wireless.error, "");
  assert.deepEqual(wireless.request, [client, ap, lan, router, wired]);
  assert.deepEqual(wireless.reply, [...wireless.request].reverse());
  assert.equal(ping(ethernet, server.ports[0]).error, "");
  assert.deepEqual(ping(ethernet, server.ports[0]).request, [client, router, lan, server]);
});

test("disabling one link leaves the other usable and the return path can differ", () => {
  const nodes = dualExample();
  const [client, wired, ap, lan, router] = nodes;
  const [ethernet, wifi] = client.ports;
  assignLeases(nodes);
  const result = ping(wired, wifi);
  assert.equal(result.error, "");
  assert.deepEqual(result.request, [wired, router, lan, ap, client]);
  assert.deepEqual(result.reply, [client, router, wired]);
  assert.equal(result.returnPort, ethernet);
  ethernet.up = false;
  assignLeases(nodes);
  assert.equal(ping(client, wired.ports[0]).source, wifi);
  assert.equal(ping(client, wired.ports[0]).error, "");
  assert.match(ping(ethernet, wired.ports[0]).error, /eth0 is down/);
  ethernet.up = true;
  ap.radio = false;
  assignLeases(nodes);
  assert.equal(wifi.address, "");
  assert.equal(ping(client, wired.ports[0]).error, "");
  assert.match(ping(wifi, wired.ports[0]).error, /radio is off/);
});

test("two interfaces on one LAN receive distinct leases and never bridge clients", () => {
  const nodes = wirelessExample();
  const [client, , ap, lan, , server] = nodes;
  const [ethernet, wifi] = client.ports;
  ethernet.automatic = true;
  connect(ethernet, lan.ports[3]);
  assignLeases(nodes);
  assert.equal(ethernet.server, server);
  assert.equal(wifi.server, server);
  assert.notEqual(ethernet.address, wifi.address);
  assert.deepEqual(checkNetwork(nodes), []);
  assert.throws(() => connect(wifi, lan.ports[4]), /Incompatible/);
  assert.throws(() => join(ethernet, ap), /Incompatible/);
  connect(ap.ports[0], null);
  assignLeases(nodes);
  assert.match(wifi.leaseError, /No DHCP/);
  assert.equal(ethernet.server, server);
});

test("gateways belong to their interface and the longest local prefix wins", () => {
  const nodes = dualExample();
  const [client, , , , , server] = nodes;
  const [ethernet, wifi] = client.ports;
  assignLeases(nodes);
  ethernet.gateway = wifi.gateway;
  assert.match(checkNetwork(nodes).join(" "), /eth0 .*outside/);
  ethernet.address = "192.168.0.2/16";
  assert.equal(ping(client, server.ports[0]).source, wifi);
  ethernet.address = wifi.address;
  assert.match(checkNetwork(nodes).join(" "), /Duplicate address/);
});

test("ping reports the chosen network and gateway in both directions", () => {
  const [a, b, first, second] = example();
  const result = ping(a, b.ports[0]);
  assert.deepEqual(result.outbound.map(row => row.kind), ["Default", "Static", "Direct"]);
  assert.equal(result.outbound[1].network, "192.168.2.0/24");
  assert.equal(result.outbound[1].port, first.ports[1]);
  assert.equal(result.outbound[1].next, "10.0.0.2");
  assert.equal(result.inbound[1].node, second);
  assert.equal(result.inbound[1].next, "10.0.0.1");
  assert.deepEqual(gateways(first), [{ ip: "10.0.0.2", name: "Router 2", port: "eth1" }]);
});

test("a lower metric wins only for equal prefixes", () => {
  const [a, b, first, second, backup] = backupExample();
  const run = () => ping(a, b.ports[0]);
  assert.deepEqual(run().request, [a, first, second, b]);
  first.routes[1].metric = 5;
  assert.deepEqual(run().request, [a, first, backup, second, b]);
  assert.deepEqual(run().reply, [b, second, first, a]);
  first.routes[0].network = "192.168.2.10/32";
  assert.deepEqual(run().request, [a, first, second, b]);
  first.routes[0].enabled = false;
  assert.equal(run().outbound[1].metric, 5);
});

test("a backup path takes over when the primary link fails", () => {
  const nodes = backupExample();
  const [a, b, first, second, backup] = nodes;
  assert.deepEqual(checkNetwork(nodes), []);
  second.ports[1].up = false;
  const result = ping(a, b.ports[0]);
  assert.deepEqual(result.request, [a, first, backup, second, b]);
  assert.deepEqual(result.reply, [...result.request].reverse());
  assert.equal(result.error, "");
  first.ports[2].up = false;
  assert.ok(ping(a, b.ports[0]).error);
});

test("a station bridges Ethernet to Wi-Fi for DHCP and routed traffic", () => {
  const nodes = bridgeExample();
  const [client, wired, ap, , , server, station] = nodes;
  assignLeases(nodes);
  assert.equal(client.ports[0].server, server);
  assert.deepEqual(checkNetwork(nodes), []);
  assert.deepEqual(ping(client, wired.ports[0]).request.slice(0, 3), [client, station, ap]);
  station.radio = false;
  assignLeases(nodes);
  assert.match(client.ports[0].leaseError, /No DHCP/);
  station.radio = true;
  setStation(ap, true);
  assert.equal(station.ports[1].peer, null);
  assert.throws(() => join(station.ports[1], ap), /Incompatible/);
  setStation(ap, false);
  join(station.ports[1], ap);
  assignLeases(nodes);
  assert.equal(ping(client, wired.ports[0]).error, "");
});

test("saved networks restore wiring, station mode, routes and DHCP leases", () => {
  for (const build of [example, backupExample, bridgeExample, wirelessExample, dualExample]) {
    const nodes = build();
    nodes[0].name = "Workbench";
    if (build === backupExample) nodes[2].routes[0].enabled = false;
    assignLeases(nodes);
    const restored = openNetwork(saveNetwork(nodes));
    assignLeases(restored);
    assert.equal(restored[0].name, "Workbench");
    assert.deepEqual(checkNetwork(restored), []);
    const result = ping(restored[0], restored[1].ports[0]);
    assert.equal(result.error, "");
    if (build === backupExample) assert.equal(result.outbound[1].metric, 50);
  }
});

test("a bad device type or inconsistent cable is rejected before import", () => {
  const file = JSON.parse(saveNetwork(example()));
  file.devices[0].type = "Unknown";
  assert.throws(() => openNetwork(JSON.stringify(file)), /Invalid/);
  file.devices[0].type = "Client";
  file.devices[0].ports[0].link = [1, 0];
  assert.throws(() => openNetwork(JSON.stringify(file)), /Invalid/);
});

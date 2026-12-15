import assert from "node:assert/strict";
import test from "node:test";
import { assignLeases, checkNetwork, connect, device, example, join, ping, wirelessExample } from "../../assets/js/routing.js";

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
  a.gateway = b.gateway = "";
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
  duplicate.ports[0].address = a.gateway + "/24";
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
  a.gateway = "192.168.1.10";
  assert.match(run().error, /this device/);
});

test("the wireless client receives a gateway and can reach the wired network", () => {
  const nodes = wirelessExample();
  const [client, wired, ap, lan, router, server] = nodes;
  assignLeases(nodes);
  assert.equal(client.ports[0].address, "192.168.1.100/24");
  assert.equal(client.server, server);
  assert.equal(client.gateway, router.ports[0].address.split("/")[0]);
  assert.deepEqual(checkNetwork(nodes), []);
  const result = ping(client.ports[0], wired.ports[0]);
  assert.equal(result.error, "");
  assert.deepEqual(result.request, [client, ap, lan, router, wired]);
  assert.deepEqual(result.reply, [...result.request].reverse());
});

test("a router can serve one interface without forwarding DHCP to the other", () => {
  const nodes = wirelessExample();
  const [wireless, wired, , , router, server] = nodes;
  server.pool.enabled = false;
  router.pool = { enabled: true, port: 1, start: "192.168.2.1", end: "192.168.2.3", gateway: "192.168.2.1" };
  wired.automatic = true;
  assignLeases(nodes);
  assert.match(wireless.leaseError, /No DHCP server/);
  assert.equal(wired.ports[0].address, "192.168.2.2/24");
  assert.equal(wired.server, router);
});

test("an isolated wireless client gets a distinct lease but cannot reach its neighbour", () => {
  const nodes = wirelessExample();
  const [a, wired, ap] = nodes;
  const b = device("Client", 3, 0, 0);
  b.automatic = true;
  join(b.ports[0], ap);
  nodes.push(b);
  ap.isolated = true;
  assignLeases(nodes);
  assert.equal(b.ports[0].address, "192.168.1.101/24");
  assert.match(ping(a.ports[0], b.ports[0]).error, /No answer/);
  assert.equal(ping(b.ports[0], wired.ports[0]).error, "");
  ap.isolated = false;
  assert.equal(ping(a.ports[0], b.ports[0]).error, "");
});

test("an unplugged access point, radio shutdown and a network change revoke the old lease", () => {
  const nodes = wirelessExample();
  const [client, , ap, lan] = nodes;
  const port = client.ports[0];
  assignLeases(nodes);
  ap.radio = false;
  assignLeases(nodes);
  assert.equal(port.address, "");
  assert.match(client.leaseError, /radio is off/);
  ap.radio = true;
  connect(ap.ports[0], null);
  assignLeases(nodes);
  assert.match(client.leaseError, /No DHCP server/);
  connect(port, lan.ports[3]);
  assignLeases(nodes);
  assert.equal(port.name, "eth0");
  assert.equal(ap.stations.length, 0);
  assert.equal(port.address, "192.168.1.100/24");
});

test("the pool skips static addresses and reports exhaustion", () => {
  const nodes = wirelessExample();
  const [client, , , lan, , server] = nodes;
  const fixed = device("Client", 3, 0, 0);
  fixed.ports[0].address = "192.168.1.100/24";
  connect(fixed.ports[0], lan.ports[3]);
  nodes.push(fixed);
  assignLeases(nodes);
  assert.equal(client.ports[0].address, "192.168.1.101/24");
  server.pool.end = "192.168.1.100";
  assignLeases(nodes);
  assert.match(client.leaseError, /no free addresses/);
  assert.equal(client.ports[0].address, "");
});

test("conflicting servers, invalid pools and missing gateways are reported", () => {
  const nodes = wirelessExample();
  const [client, , , , router, server] = nodes;
  router.pool.enabled = true;
  assignLeases(nodes);
  assert.match(client.leaseError, /Multiple DHCP servers/);
  router.pool.enabled = false;
  server.pool.end = "192.168.2.140";
  assignLeases(nodes);
  assert.match(client.leaseError, /serving subnet/);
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

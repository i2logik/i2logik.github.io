import assert from "node:assert/strict";
import test from "node:test";
import { connect, device, example, ping } from "../../assets/js/routing.js";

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

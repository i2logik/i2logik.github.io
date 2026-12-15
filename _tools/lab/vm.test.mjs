import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";

const assets = new URL("../../assets/lab/", import.meta.url);
const machine = new WebAssembly.Module(readFileSync(new URL("rv32.wasm", assets)));
const image = gunzipSync(readFileSync(new URL("linux.gz", assets)));

function start() {
  const input = [];
  let output = "";
  let idle = false;
  const env = {
    pending: () => input.length > 0,
    receive: () => input.shift() || 0,
    transmit: byte => { output += String.fromCharCode(byte); },
    shutdown: () => assert.fail("Unexpected shutdown")
  };
  const { boot, step, memory } = new WebAssembly.Instance(machine, { env }).exports;
  new Uint8Array(memory.buffer, boot()).set(image);

  function run(command) {
    if (command) input.push(...Buffer.from(command + "\r"));
    output = "";
    let ticks = 0;
    for (let i = 0; i < 1500; i++) {
      idle = step(idle ? 10000 : 180) === 1;
      if (idle && !input.length && ++ticks === 120) return output.replaceAll("\r", "");
    }
    assert.fail("VM did not settle after " + (command || "boot"));
  }

  const log = run();
  assert.match(log, /Linux 6\.1\.195\nlab@devboard:~\$ $/);
  return run;
}

test("the emulator imports only console I/O and shutdown", () => {
  assert.deepEqual(WebAssembly.Module.imports(machine).map(entry => entry.module + "." + entry.name).sort(),
    ["env.pending", "env.receive", "env.shutdown", "env.transmit"]);
});

test("Linux boots with a restricted account and no network or disk utilities", () => {
  const run = start();
  assert.match(run("hostname"), /\ndevboard\n/);
  assert.match(run("id"), /uid=1000\(lab\) gid=1000\(lab\)/);
  assert.match(run("ulimit -Hu"), /\n16\n/);
  assert.match(run("ulimit -Hn"), /\n256\n/);
  assert.match(run("ulimit -Hf"), /\n1024\n/);
  assert.match(run("echo test > /etc/check"), /Permission denied/);
  const mounts = run("cat /proc/mounts");
  assert.match(mounts, /proc \/proc proc ro,/);
  assert.match(mounts, /sysfs \/sys sysfs ro,/);
  const commands = run("busybox --list");
  assert.match(commands, /^vi$/m);
  assert.doesNotMatch(commands, /^(wget|telnet|nc|ping|dd|shred|nuke|mkfs.*)$/m);
});

test("vi saves a file that disappears on a fresh boot", () => {
  const run = start();
  run("vi sample");
  run("ihello\x1b");
  run(":wq");
  assert.match(run("cat sample"), /\nhello\n/);
  assert.match(start()("cat sample"), /No such file or directory/);
});

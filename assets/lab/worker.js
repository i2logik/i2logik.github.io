const input = [];
const escapeGap = Symbol();
let idleTicks = 0;
const encoder = new TextEncoder();
let output = "";
let port;
let cpu;
let idle = false;
let paused = false;
let stopped = false;
let timer;
let ready = false;
let writing = false;
let writeDelay = 0;
let tail = "";

const env = {
  pending: () => input.length > 0 && input[0] !== escapeGap,
  receive: () => input[0] === escapeGap ? 0 : input.shift() || 0,
  transmit: byte => { output += String.fromCharCode(byte); },
  shutdown: () => { stopped = true; }
};

async function download(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(path + " unavailable");
  return new Uint8Array(await response.arrayBuffer());
}

async function boot() {
  const [wasm, file] = await Promise.all([download("rv32.wasm"), download("linux.gz?v=3")]);
  const { instance } = await WebAssembly.instantiate(wasm, { env });
  let image = file;
  if (file[0] === 31 && file[1] === 139) {
    const stream = new Blob([file]).stream().pipeThrough(new DecompressionStream("gzip"));
    image = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  cpu = instance.exports;
  new Uint8Array(cpu.memory.buffer, cpu.boot()).set(image);
  tick();
}

function tick() {
  if (paused || writing) return;
  const end = performance.now() + (ready ? 3 : 7);
  do {
    idle = cpu.step(idle ? 10000 : 180) === 1;
    if (idle && input[0] === escapeGap && ++idleTicks >= 7) {
      input.shift();
      idleTicks = 0;
    }
  } while (!idle && !stopped && output.length < (ready ? 4096 : 512) && performance.now() < end);
  if (output) {
    if (!ready) {
      if (!tail) postMessage({ started: true });
      tail += output;
      ready = tail.includes("lab@devboard:~$");
      if (ready) postMessage({ ready });
      tail = tail.slice(-32);
    }
    writing = true;
    writeDelay = ready ? 10 : output.length * 10000 / 115200;
    const bytes = Uint8Array.from(output, char => char.charCodeAt(0));
    port.postMessage(bytes, [bytes.buffer]);
    output = "";
  }
  if (stopped) postMessage({ stopped });
  else if (!writing) timer = setTimeout(tick, idle || ready ? 10 : 0);
}

function consoleMessage({ data }) {
  if (data.flushed && writing) {
    writing = false;
    if (!paused) timer = setTimeout(tick, writeDelay);
  }
  if (typeof data.input === "string" && ready && !paused && input.length < 4096) {
    input.push(...encoder.encode(data.input.slice(0, 4096 - input.length)));
    if (data.input === "\x1b") input.push(escapeGap);
  }
}

onmessage = ({ data, ports }) => {
  if (data === "connect" && !port) {
    port = ports[0];
    port.onmessage = consoleMessage;
    boot().catch(error => postMessage({ error: error.message }));
  } else if (typeof data.paused === "boolean") {
    paused = data.paused;
    clearTimeout(timer);
    if (cpu && !paused) tick();
  }
};

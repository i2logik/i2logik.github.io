import { encode } from "../lab/uqr-0.1.3.js";

const network = document.querySelector("#netlab");
const panel = network.querySelector("#wifi-qr");
const ssid = panel.querySelector("#wifi-name");
const security = panel.querySelector("#wifi-security");
const secret = panel.querySelector("#wifi-secret");
const password = panel.querySelector("#wifi-password");
const show = panel.querySelector("#wifi-show");
const hidden = panel.querySelector("#wifi-hidden");
const preview = panel.querySelector("canvas");
const message = panel.querySelector("output");
const download = panel.querySelector("#wifi-download");
const encoder = new TextEncoder();

function escapeField(value) {
  return value.replace(/[\\;,":]/g, "\\$&");
}

function clearPreview() {
  preview.hidden = true;
  preview.width = 0;
  download.disabled = true;
  message.textContent = "";
}

function draw() {
  clearPreview();
  const protectedNetwork = security.value === "WPA";
  const length = encoder.encode(password.value).length;
  if (!ssid.value) {
    message.textContent = "Enter the network name.";
    return;
  }
  if (encoder.encode(ssid.value).length > 32) {
    message.textContent = "The network name must fit in 32 bytes.";
    return;
  }
  if (protectedNetwork && !password.value) {
    message.textContent = "Enter a password or generate one.";
    return;
  }
  if (protectedNetwork && (length < 8 || length > 63) && !/^[\da-f]{64}$/i.test(password.value)) {
    message.textContent = "Use 8 to 63 bytes or a 64-digit hex key.";
    return;
  }
  let payload = "WIFI:T:" + security.value + ";S:" + escapeField(ssid.value) + ";";
  if (protectedNetwork) payload += "P:" + escapeField(password.value) + ";";
  if (hidden.checked) payload += "H:true;";
  const { size, data } = encode(payload + ";", { ecc: "M", border: 4 });
  const scale = Math.ceil(768 / size);
  preview.width = preview.height = size * scale;
  const ctx = preview.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, preview.width, preview.height);
  ctx.fillStyle = "#000";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (data[y][x]) ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  preview.hidden = false;
  download.disabled = false;
  if (protectedNetwork) message.textContent = "Anyone with this code can read the password.";
}

function clearPassword() {
  show.checked = false;
  password.type = "password";
  password.value = "";
}

function closeWifi() {
  if (panel.hidden) return;
  clearPreview();
  clearPassword();
  ssid.value = "";
  security.value = "WPA";
  secret.hidden = false;
  hidden.checked = false;
  panel.hidden = true;
  network.querySelector(".net-tools").hidden = false;
  network.querySelector(".net-workspace").hidden = false;
}

export function openWifi(name) {
  network.querySelector(".net-tools").hidden = true;
  network.querySelector(".net-workspace").hidden = true;
  panel.hidden = false;
  ssid.value = name;
  draw();
  panel.querySelector("#wifi-back").focus({ preventScroll: true });
}

ssid.oninput = password.oninput = hidden.onchange = draw;
security.onchange = () => {
  secret.hidden = security.value === "nopass";
  clearPassword();
  draw();
};
show.onchange = () => {
  password.type = show.checked ? "text" : "password";
};
panel.querySelector("#wifi-generate").onclick = () => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  password.value = Array.from(bytes, value => alphabet[value % alphabet.length]).join("");
  password.type = "text";
  show.checked = true;
  draw();
};
download.onclick = () => {
  const link = document.createElement("a");
  link.href = preview.toDataURL("image/png");
  link.download = "wifi.png";
  link.click();
};
panel.querySelector("#wifi-back").onclick = () => {
  closeWifi();
  network.querySelector("#net-wifi").focus();
};
network.addEventListener("close", closeWifi);
window.addEventListener("pagehide", closeWifi);

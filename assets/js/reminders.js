import { chime, enableSound } from "./lab-sound.js";

const form = document.querySelector("#reminder-form");
const message = document.querySelector("#reminder-message");
const date = document.querySelector("#reminder-date");
const time = document.querySelector("#reminder-time");
const sound = document.querySelector("#reminder-sound");
const desktop = document.querySelector("#reminder-desktop");
const status = document.querySelector("#reminder-status");
const list = document.querySelector("#reminders");
const nextReminder = document.querySelector("#next-reminder");
const popup = document.querySelector("#reminder-alert");
const reminders = [];
let timer;
let active;
let notification;

function localDateTime(when) {
  return new Date(when.getTime() - when.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function defaultTime() {
  const next = new Date(Date.now() + 5 * 60000);
  [date.value, time.value] = localDateTime(next).split("T");
}
defaultTime();
window.addEventListener("hashchange", () => {
  if (location.hash === "#agenda" && date.value + "T" + time.value <= localDateTime(new Date())) {
    defaultTime();
  }
});

if (window.isSecureContext && "Notification" in window && Notification.permission !== "denied") {
  desktop.parentElement.hidden = false;
  desktop.onchange = async () => {
    if (!desktop.checked || Notification.permission === "granted") return;
    try {
      if (await Notification.requestPermission() === "granted") return;
    } catch {
      desktop.parentElement.hidden = true;
    }
    desktop.checked = false;
    status.textContent = "Desktop notifications unavailable. Reminders will appear in this tab.";
  };
}

function showReminder() {
  active = reminders.shift();
  document.querySelector("#alert-message").textContent = active.text;
  popup.returnValue = "";
  popup.showModal();
  if (active.sound) chime();
  if (active.desktop && document.hidden && Notification.permission === "granted") {
    try {
      notification = new Notification("Lab reminder", { body: active.text, silent: true });
      notification.onclick = () => window.focus();
    } catch {
      desktop.checked = false;
      desktop.parentElement.hidden = true;
      status.textContent = "This browser only supports reminders in the tab.";
    }
  }
}

function checkReminders() {
  clearTimeout(timer);
  if (active || !reminders.length) return;
  const delay = reminders[0].when - Date.now();
  if (delay > 0) {
    timer = setTimeout(checkReminders, Math.min(delay, 60000));
    return;
  }
  showReminder();
  render();
}

function render() {
  nextReminder.textContent = reminders[0]?.text ?? "No reminders";
  nextReminder.title = reminders[0]?.text ?? "";
  list.replaceChildren();
  for (const reminder of reminders) {
    const item = document.createElement("li");
    const label = document.createElement("span");
    label.textContent = reminder.text;
    const due = document.createElement("time");
    due.dateTime = reminder.when.toISOString();
    due.textContent = reminder.when.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.setAttribute("aria-label", "Cancel reminder to " + reminder.text);
    cancel.onclick = () => {
      reminders.splice(reminders.indexOf(reminder), 1);
      render();
      checkReminders();
    };
    item.append(label, due, cancel);
    list.append(item);
  }
}

function add(reminder) {
  reminders.push(reminder);
  reminders.sort((a, b) => a.when - b.when);
  render();
  checkReminders();
}

form.onsubmit = event => {
  event.preventDefault();
  const text = message.value.trim();
  const local = date.value + "T" + time.value.slice(0, 5);
  const when = new Date(local);
  if (!text) {
    message.focus();
    status.textContent = "Enter a reminder.";
    return;
  }
  if (!Number.isFinite(when.getTime()) || localDateTime(when) !== local || when <= Date.now()) {
    status.textContent = "Choose a future date and time.";
    return;
  }
  const playSound = sound.checked && enableSound();
  status.textContent = sound.checked && !playSound ? "Sound unavailable. The reminder will still appear." : "";
  add({ text, when, sound: playSound, desktop: desktop.checked });
  message.value = "";
  defaultTime();
};

popup.onclose = () => {
  notification?.close();
  notification = null;
  const reminder = active;
  active = null;
  if (popup.returnValue === "snooze") {
    reminder.when = new Date(Date.now() + 5 * 60000);
    add(reminder);
  } else {
    checkReminders();
  }
};

document.addEventListener("visibilitychange", checkReminders);
window.addEventListener("pageshow", checkReminders);

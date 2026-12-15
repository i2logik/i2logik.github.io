const addLine = document.querySelector("#add-line");
const mpn = document.querySelector("#mpn");
const needed = document.querySelector("#needed");
const price = document.querySelector("#bom-price");
const findPart = document.querySelector("#find-part");
const supplier = document.querySelector("#supplier");
const saveBill = document.querySelector("#save-bom");
const billStatus = document.querySelector("#bom-status");
const total = document.querySelector("#total");
const money = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
let bill;
try {
  bill = new Map(JSON.parse(localStorage.getItem("lab-bom")));
} catch {
  bill = new Map();
  billStatus.textContent = "Could not load the saved bill of materials.";
}

function cell(value) {
  if (/^[=+@'-]/.test(value)) value = "'" + value;
  return '"' + value.replaceAll('"', '""') + '"';
}

function download(filename, lines) {
  const link = document.createElement("a");
  link.download = filename;
  link.href = URL.createObjectURL(new Blob(["\uFEFF" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" }));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function searchLink(name) {
  return supplier.value + encodeURIComponent(name);
}
mpn.oninput = () => {
  const name = mpn.value.trim();
  if (name) findPart.href = searchLink(name);
  else findPart.removeAttribute("href");
};
supplier.onchange = () => {
  mpn.oninput();
  showBill();
};

function updateBill() {
  let amount = 0;
  let missing = 0;
  for (const line of bill.values()) {
    if (line.price === null) missing++;
    else amount += line.quantity * line.price;
  }
  total.textContent = (missing ? "Subtotal " : "Total ") + money.format(amount) +
    (missing ? " · " + missing + " unpriced" : "");
  saveBill.disabled = !bill.size;
}

function saveLines() {
  updateBill();
  try {
    localStorage.setItem("lab-bom", JSON.stringify([...bill]));
  } catch {
    billStatus.textContent = "Storage unavailable. Download the CSV before leaving.";
  }
}

function showBill() {
  const list = document.querySelector("#bom-lines");
  list.replaceChildren();
  for (const [name, line] of bill) {
    const row = document.createElement("li");
    const search = findPart.cloneNode(false);
    search.removeAttribute("id");
    search.href = searchLink(name);
    search.textContent = name + " ↗︎";
    search.title = "Search " + supplier.selectedOptions[0].textContent;
    for (const [field, original] of [["quantity", needed], ["price", price]]) {
      const input = original.cloneNode(false);
      input.removeAttribute("id");
      input.setAttribute("aria-label", name + " " + field);
      input.value = line[field] ?? "";
      input.onchange = () => {
        if (!input.checkValidity()) {
          input.value = line[field] ?? "";
          return;
        }
        line[field] = input.value ? input.valueAsNumber : null;
        saveLines();
      };
      row.append(input);
    }
    const remove = document.createElement("button");
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", "Remove " + name + " from bill");
    remove.onclick = () => {
      bill.delete(name);
      row.remove();
      saveLines();
    };
    row.prepend(search);
    row.append(remove);
    list.append(row);
  }
  updateBill();
}

addLine.onsubmit = event => {
  event.preventDefault();
  const name = mpn.value.trim();
  const existing = bill.get(name);
  const quantity = (existing?.quantity || 0) + needed.valueAsNumber;
  if (quantity > Number(needed.max)) {
    billStatus.textContent = "Combined quantity exceeds " + needed.max + ".";
    return;
  }
  bill.set(name, { quantity, price: price.value ? price.valueAsNumber : existing?.price ?? null });
  saveLines();
  showBill();
  addLine.reset();
  mpn.oninput();
  mpn.focus();
};
saveBill.onclick = () => {
  const rows = ["Manufacturer part number,Quantity,Unit price GBP,Line total GBP"];
  for (const [name, line] of bill) {
    const amount = line.price === null ? "" : (line.quantity * line.price).toFixed(2);
    rows.push([cell(name), line.quantity, line.price, amount].join(","));
  }
  download("i2logik-bom.csv", rows);
};
showBill();

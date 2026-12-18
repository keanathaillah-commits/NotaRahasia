import { createCommitment, disclosureCode, exposureReport, verifyDisclosure } from "./core.js";
import { createAdapter } from "./adapter.js";

const $ = (id) => document.getElementById(id);
const itemsEl = $("items");
const adapter = createAdapter(); // MOCK by default: no network, no wallet, no funds.
let lastPrivateView = null;
let lastPublicView = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function addItem(label = "", amount = "") {
  const row = el("div", "item-row");

  const labelWrap = el("label", "", "Item ");
  const labelInput = document.createElement("input");
  labelInput.className = "item-label";
  labelInput.value = label;
  labelInput.placeholder = "Landing page design";
  labelInput.required = true;
  labelInput.autocomplete = "off";
  labelWrap.appendChild(labelInput);

  const amountWrap = el("label", "", "Amount ");
  const amountInput = document.createElement("input");
  amountInput.className = "item-amount";
  amountInput.type = "number";
  amountInput.min = "0";
  amountInput.step = "any";
  amountInput.value = amount;
  amountInput.placeholder = "450";
  amountInput.required = true;
  amountWrap.appendChild(amountInput);

  const remove = el("button", "ghost remove", "×");
  remove.type = "button";
  remove.setAttribute("aria-label", "Remove item");
  remove.addEventListener("click", () => row.remove());

  row.append(labelWrap, amountWrap, remove);
  itemsEl.appendChild(row);
}

function resetSample() {
  $("issuer").value = "Studio Senja";
  $("client").value = "Client A";
  $("currency").value = "USDT";
  itemsEl.replaceChildren();
  addItem("Landing page design", 450);
  addItem("Copywriting", 180);
  addItem("Rush fee", 70);
  $("form-error").textContent = "";
}

resetSample();
$("add-item").addEventListener("click", () => addItem());
$("reset-sample").addEventListener("click", resetSample);

function readInvoice() {
  return {
    issuerAlias: $("issuer").value.trim(),
    clientAlias: $("client").value.trim(),
    currency: $("currency").value.trim().toUpperCase(),
    items: [...itemsEl.querySelectorAll(".item-row")].map((row) => ({
      label: row.querySelector(".item-label").value.trim(),
      amount: Number(row.querySelector(".item-amount").value),
    })),
  };
}

function renderPublicSummary(publicView) {
  const box = $("public-summary");
  box.replaceChildren();
  const rows = [
    ["Commitment", `${publicView.commitment.slice(0, 16)}…${publicView.commitment.slice(-8)}`],
    ["Currency", publicView.currency],
    ["Amount band", publicView.amountBand],
    ["Items", String(publicView.itemCount)],
    ["Hidden", publicView.hides.join(", ")],
  ];
  for (const [key, value] of rows) {
    const row = el("div", "kv");
    row.append(el("span", "k", key), el("span", "v", value));
    box.appendChild(row);
  }
}

function renderAdapterPlan(prepared) {
  const box = $("adapter-plan");
  box.replaceChildren();
  const status = el("p", "status", prepared.status);
  box.appendChild(status);
  const list = el("ol", "steps");
  for (const step of prepared.plan.steps) {
    const item = el("li");
    item.append(
      el("strong", "", step.label),
      el("span", "step-status", step.status),
      el("small", "", step.sdkSurface),
    );
    list.appendChild(item);
  }
  box.appendChild(list);
}

async function copyText(text, button) {
  const original = button.textContent;
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Copy failed";
  }
  setTimeout(() => { button.textContent = original; }, 1400);
}

$("invoice-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("form-error").textContent = "";
  try {
    const { publicView, privateView } = await createCommitment(readInvoice());
    lastPrivateView = privateView;
    lastPublicView = publicView;
    renderPublicSummary(publicView);
    $("public-view").textContent = JSON.stringify(publicView, null, 2);
    $("copy-public").disabled = false;

    const prepared = await adapter.prepare(publicView);
    renderAdapterPlan(prepared);
    $("intent-view").textContent = JSON.stringify(prepared, null, 2);

    const select = $("disclose-index");
    select.replaceChildren(
      ...privateView.invoice.items.map((item, i) => {
        const option = document.createElement("option");
        option.value = String(i);
        option.textContent = `#${i} ${item.label}`;
        return option;
      }),
    );
    $("make-code").disabled = false;
    $("code-out").value = "";
    $("code-in").value = "";
    $("copy-code").disabled = true;
    $("tamper").disabled = true;
    $("verify-summary").textContent = "Disclosure code not generated yet.";
    $("verify-out").textContent = "—";
  } catch (error) {
    $("form-error").textContent = error.message;
  }
});

$("copy-public").addEventListener("click", (event) => {
  if (lastPublicView) copyText(JSON.stringify(lastPublicView, null, 2), event.currentTarget);
});

$("make-code").addEventListener("click", () => {
  if (!lastPrivateView) return;
  const code = disclosureCode(lastPrivateView, Number($("disclose-index").value));
  $("code-out").value = code;
  $("code-in").value = code;
  $("copy-code").disabled = false;
  $("tamper").disabled = false;
  $("verify-summary").textContent = "Code generated. Verify it, or tamper the amount to see verification fail.";
});

$("copy-code").addEventListener("click", (event) => copyText($("code-out").value, event.currentTarget));

function encodePayload(payload) {
  const json = JSON.stringify(payload);
  const b64 = btoa(unescape(encodeURIComponent(json)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  return `NR1.${b64}`;
}

$("tamper").addEventListener("click", () => {
  const code = $("code-in").value.trim();
  if (!code.startsWith("NR1.")) return;
  try {
    const b64 = code.slice(4).replaceAll("-", "+").replaceAll("_", "/");
    const payload = JSON.parse(decodeURIComponent(escape(atob(b64))));
    payload.amount = Number(payload.amount) + 1000;
    $("code-in").value = encodePayload(payload);
    $("verify-summary").textContent = "Amount tampered for demo. Now click Verify — it should fail.";
  } catch {
    $("verify-summary").textContent = "Could not tamper this code; generate a fresh disclosure code first.";
  }
});

$("verify").addEventListener("click", async () => {
  const result = await verifyDisclosure($("code-in").value.trim());
  $("verify-out").textContent = JSON.stringify(result, null, 2);
  const box = $("verify-summary");
  box.className = `summary ${result.valid ? "ok" : "bad"}`;
  box.textContent = result.valid
    ? `Valid: ${result.disclosed.label} — ${result.disclosed.amount} ${result.disclosed.currency}. Still hidden: ${result.stillHidden.join(", ")}.`
    : `Invalid: ${result.reason}. Nothing was disclosed.`;
});

function showExposure(level) {
  document.querySelectorAll(".tab").forEach((tab) => {
    const active = tab.dataset.level === level;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  const report = exposureReport(level);
  $("exposure").textContent = JSON.stringify(report, null, 2);
  const box = $("exposure-summary");
  box.replaceChildren(
    el("p", "", `${report.audience} sees: ${report.sees.join(", ")}.`),
    el("p", "", `Does not see: ${report.doesNotSee.join(", ")}.`),
    el("p", "risk", `Risk: ${report.risk}`),
  );
}
document.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => showExposure(tab.dataset.level)));
showExposure("public");

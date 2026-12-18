import assert from "node:assert/strict";
import test from "node:test";
import {
  amountBand,
  createCommitment,
  disclosureCode,
  exposureReport,
  invoiceTotal,
  mockShieldedIntent,
  validateInvoice,
  verifyDisclosure,
} from "../src/core.js";

const invoice = {
  issuerAlias: "Studio Senja",
  clientAlias: "Client A",
  currency: "USDT",
  items: [
    { label: "Landing page design", amount: 450 },
    { label: "Copywriting", amount: 180 },
    { label: "Rush fee", amount: 70 },
  ],
};

test("validateInvoice accepts a good invoice and rejects a bad one", () => {
  assert.deepEqual(validateInvoice(invoice), []);
  assert.ok(validateInvoice({ issuerAlias: "", clientAlias: "", currency: "x", items: [] }).length >= 3);
});

test("total and amount band", () => {
  assert.equal(invoiceTotal(invoice), 700);
  assert.equal(amountBand(700), "100–999");
  assert.equal(amountBand(50), "under 100");
});

test("commitment hides exact total and identities in public view", async () => {
  const { publicView } = await createCommitment(invoice, () => "fixed-test-salt");
  assert.match(publicView.commitment, /^[0-9a-f]{64}$/);
  assert.equal(publicView.amountBand, "100–999");
  assert.equal(publicView.itemCount, 3);
  const serialized = JSON.stringify(publicView);
  assert.ok(!serialized.includes("Studio Senja"));
  assert.ok(!serialized.includes("Landing page"));
  assert.ok(!serialized.includes("700"));
});

test("commitment is deterministic with fixed salts and changes when amount changes", async () => {
  const a = await createCommitment(invoice, () => "fixed-test-salt");
  const b = await createCommitment(invoice, () => "fixed-test-salt");
  assert.equal(a.publicView.commitment, b.publicView.commitment);
  const changed = structuredClone(invoice);
  changed.items[0].amount = 451;
  const c = await createCommitment(changed, () => "fixed-test-salt");
  assert.notEqual(a.publicView.commitment, c.publicView.commitment);
});

test("selective disclosure verifies one item and rejects tampering", async () => {
  const { privateView } = await createCommitment(invoice, () => "fixed-test-salt");
  const code = disclosureCode(privateView, 1);
  const ok = await verifyDisclosure(code);
  assert.equal(ok.valid, true);
  assert.deepEqual(ok.disclosed, { index: 1, label: "Copywriting", amount: 180, currency: "USDT" });

  const tamperedPayload = JSON.parse(Buffer.from(code.slice(4), "base64url").toString("utf8"));
  tamperedPayload.amount = 9999;
  const tampered = `NR1.${Buffer.from(JSON.stringify(tamperedPayload)).toString("base64url")}`;
  const bad = await verifyDisclosure(tampered);
  assert.equal(bad.valid, false);
  assert.equal(bad.disclosed, null);
});

test("exposure report covers public/client/auditor and rejects unknown level", () => {
  for (const level of ["public", "client", "auditor"]) {
    const report = exposureReport(level);
    assert.ok(report.sees.length > 0);
    assert.ok(report.doesNotSee.length > 0);
    assert.ok(report.risk.length > 10);
  }
  assert.throws(() => exposureReport("everyone"), /unknown disclosure level/);
});

test("mock shielded intent moves no funds", async () => {
  const { publicView } = await createCommitment(invoice, () => "fixed-test-salt");
  const intent = mockShieldedIntent(publicView);
  assert.match(intent.status, /not submitted/);
  assert.equal(intent.intentHash, publicView.commitment);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createCommitment } from "../src/core.js";
import {
  ADAPTER_MODES,
  MockAnomaPayAdapter,
  SdkAnomaPayAdapter,
  buildPaymentPlan,
  createAdapter,
} from "../src/adapter.js";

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

async function samplePublicView() {
  const { publicView } = await createCommitment(invoice, () => "fixed-test-salt");
  return publicView;
}

test("payment plan maps commitment to AnomaPay steps without exact total", async () => {
  const publicView = await samplePublicView();
  const plan = buildPaymentPlan(publicView);
  assert.equal(plan.invoiceCommitment, publicView.commitment);
  assert.deepEqual(plan.steps.map((s) => s.id), ["shield", "transfer", "anchor", "unshield"]);
  const serialized = JSON.stringify(plan);
  assert.ok(!serialized.includes("700"));
  assert.ok(!serialized.includes("Studio Senja"));
  assert.ok(!serialized.includes("Landing page"));
});

test("mock adapter prepares locally and refuses to submit", async () => {
  const adapter = createAdapter();
  assert.equal(adapter.describe().mode, ADAPTER_MODES.MOCK);
  assert.equal(adapter.describe().networkCalls, false);
  assert.equal(adapter.describe().fundsMoved, false);
  const prepared = await adapter.prepare(await samplePublicView());
  assert.match(prepared.status, /not submitted/);
  await assert.rejects(() => adapter.submit(prepared), /Mock adapter cannot submit/);
});

test("sdk adapter is hard to enable accidentally", () => {
  assert.throws(() => new SdkAnomaPayAdapter(), /allowNetwork and allowWallet/);
  assert.throws(
    () =>
      new SdkAnomaPayAdapter({
        config: { allowNetwork: true, allowWallet: true, networkLabel: "BNB Smart Chain mainnet" },
        sdkClient: { transfer: async () => ({}) },
      }),
    /Mainnet is disabled/,
  );
  assert.throws(
    () =>
      new SdkAnomaPayAdapter({
        config: { allowNetwork: true, allowWallet: true, networkLabel: "BNB Smart Chain testnet" },
      }),
    /injected SDK client/,
  );
});

test("sdk adapter prepares a plan but submission wiring stays disabled", async () => {
  const adapter = new SdkAnomaPayAdapter({
    config: { allowNetwork: true, allowWallet: true, networkLabel: "BNB Smart Chain testnet" },
    sdkClient: { transfer: async () => ({ transaction_hash: "should-not-be-used" }) },
  });
  const prepared = await adapter.prepare(await samplePublicView());
  assert.equal(prepared.adapter.mode, ADAPTER_MODES.SDK);
  await assert.rejects(() => adapter.submit(prepared), /not enabled in this prototype/);
});

test("buildPaymentPlan rejects malformed public views", () => {
  assert.throws(() => buildPaymentPlan(null), /publicView is required/);
  assert.throws(() => buildPaymentPlan({ commitment: "nope" }), /SHA-256/);
});

test("mock adapter class is the default createAdapter result", () => {
  assert.ok(createAdapter() instanceof MockAnomaPayAdapter);
});

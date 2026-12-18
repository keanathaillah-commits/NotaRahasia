// NotaRahasia core logic — local/mock only.
// No wallet, no network calls, no real funds. Hash commitments simulate the
// selective-disclosure layer that a shielded-payment adapter (e.g. AnomaPay
// on BNB Chain testnet) would anchor onchain in a later integration step.

const encoder = new TextEncoder();

export function canonical(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(",")}}`;
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function randomSalt(bytes = 16) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function validateInvoice(invoice) {
  const errors = [];
  if (!invoice || typeof invoice !== "object") errors.push("invoice must be an object");
  if (!invoice?.issuerAlias?.trim()) errors.push("issuerAlias is required");
  if (!invoice?.clientAlias?.trim()) errors.push("clientAlias is required");
  if (!Array.isArray(invoice?.items) || invoice.items.length === 0) {
    errors.push("at least one line item is required");
  } else {
    invoice.items.forEach((item, i) => {
      if (!item.label?.trim()) errors.push(`items[${i}].label is required`);
      if (!(Number(item.amount) > 0)) errors.push(`items[${i}].amount must be > 0`);
    });
  }
  if (!/^[A-Z]{3,5}$/.test(invoice?.currency || "")) errors.push("currency must be a 3-5 letter code");
  return errors;
}

export function invoiceTotal(invoice) {
  return invoice.items.reduce((sum, item) => sum + Number(item.amount), 0);
}

export function amountBand(total) {
  if (total < 100) return "under 100";
  if (total < 1000) return "100–999";
  if (total < 10000) return "1,000–9,999";
  return "10,000+";
}

/**
 * Create a public commitment + per-item disclosure secrets.
 * Public view: commitment, currency, amount band, item count.
 * Private view (issuer/client): full invoice + salts.
 */
export async function createCommitment(invoice, saltFactory = randomSalt) {
  const errors = validateInvoice(invoice);
  if (errors.length) throw new Error(errors.join("; "));

  const itemSecrets = [];
  for (const [index, item] of invoice.items.entries()) {
    const salt = saltFactory();
    const itemHash = await sha256Hex(canonical({ index, label: item.label, amount: Number(item.amount), salt }));
    itemSecrets.push({ index, salt, itemHash });
  }

  const total = invoiceTotal(invoice);
  const commitment = await sha256Hex(
    canonical({
      issuerAlias: invoice.issuerAlias,
      clientAlias: invoice.clientAlias,
      currency: invoice.currency,
      total,
      itemHashes: itemSecrets.map((s) => s.itemHash),
    }),
  );

  return {
    publicView: {
      scheme: "notarahasia-commitment-v1",
      network: "BNB Smart Chain testnet (mock anchor, not submitted)",
      commitment,
      currency: invoice.currency,
      amountBand: amountBand(total),
      itemCount: invoice.items.length,
      reveals: ["commitment hash", "currency", "amount band", "item count"],
      hides: ["issuer identity", "client identity", "line-item labels", "exact amounts", "exact total"],
    },
    privateView: { invoice, total, itemSecrets },
  };
}

/** Build a selective-disclosure code for ONE line item (e.g. for an auditor). */
export function disclosureCode(privateView, itemIndex) {
  const secret = privateView.itemSecrets[itemIndex];
  const item = privateView.invoice.items[itemIndex];
  if (!secret || !item) throw new Error(`no line item at index ${itemIndex}`);
  const payload = {
    scheme: "notarahasia-disclosure-v1",
    index: itemIndex,
    label: item.label,
    amount: Number(item.amount),
    currency: privateView.invoice.currency,
    salt: secret.salt,
    itemHash: secret.itemHash,
  };
  const json = canonical(payload);
  const b64 = typeof Buffer !== "undefined"
    ? Buffer.from(json, "utf8").toString("base64url")
    : btoa(unescape(encodeURIComponent(json))).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
  return `NR1.${b64}`;
}

export async function verifyDisclosure(code) {
  if (typeof code !== "string" || !code.startsWith("NR1.")) {
    return { valid: false, reason: "code must start with NR1." };
  }
  let payload;
  try {
    const b64 = code.slice(4);
    const json = typeof Buffer !== "undefined"
      ? Buffer.from(b64, "base64url").toString("utf8")
      : decodeURIComponent(escape(atob(b64.replaceAll("-", "+").replaceAll("_", "/"))));
    payload = JSON.parse(json);
  } catch {
    return { valid: false, reason: "code is not valid base64url JSON" };
  }
  const expected = await sha256Hex(
    canonical({ index: payload.index, label: payload.label, amount: Number(payload.amount), salt: payload.salt }),
  );
  const valid = expected === payload.itemHash;
  return {
    valid,
    reason: valid ? "line item matches its commitment hash" : "line item does not match its commitment hash",
    disclosed: valid
      ? { index: payload.index, label: payload.label, amount: payload.amount, currency: payload.currency }
      : null,
    stillHidden: ["other line items", "exact invoice total", "issuer/client legal identity"],
  };
}

/** Plain-language exposure report: who learns what, at each disclosure level. */
export function exposureReport(level) {
  const levels = {
    public: {
      audience: "Anyone watching the chain",
      sees: ["a commitment hash", "currency", "amount band", "item count", "timing of the anchor"],
      doesNotSee: ["who issued it", "who paid", "what the work was", "exact amounts"],
      risk: "Timing correlation if the anchor is posted right after a public payment.",
    },
    client: {
      audience: "The client paying the invoice",
      sees: ["full line items", "exact total", "issuer alias"],
      doesNotSee: ["issuer's other clients", "issuer's other invoices"],
      risk: "Client can screenshot/share the invoice; privacy is not secrecy from the counterparty.",
    },
    auditor: {
      audience: "An auditor/accountant with one disclosure code",
      sees: ["only the disclosed line item", "proof it matches the commitment"],
      doesNotSee: ["other line items", "exact total", "legal identities"],
      risk: "Disclosure codes are bearer secrets: anyone holding the code can verify that item.",
    },
  };
  if (!levels[level]) throw new Error(`unknown disclosure level: ${level}`);
  return levels[level];
}

/** Mock shielded-payment intent. Deliberately performs no network/wallet action. */
export function mockShieldedIntent(publicView) {
  return {
    adapter: "AnomaPay shielded transfer (MOCK — integration pending)",
    chain: "BNB Smart Chain testnet",
    intentHash: publicView.commitment,
    amountBand: publicView.amountBand,
    currency: publicView.currency,
    status: "not submitted — no wallet connected, no funds moved",
    nextIntegrationStep:
      "Replace this mock with the official AnomaPay SDK flow (src/adapter.js) only after Kean approves registration/wallet use and track rules are re-verified on HackQuest.",
  };
}

// NotaRahasia payment adapter boundary.
//
// Honest status (checked 2026-12-18 against docs.anoma.net):
// - AnomaPay V1 is documented as live on BNB Smart Chain mainnet, among others.
// - The official SDK is `@anomaorg/anoma-app-sdk`; real transfers need a
//   UserKeyring (seed-derived keys), a funded/shielded balance, and backend
//   submission via TransferBackendClient.
// - This hackathon prototype runs with NO modal, NO wallet, and NO account,
//   so the default adapter is a clearly-labelled MOCK. It performs no network
//   calls and moves no funds.
//
// The adapter interface is testnet-ready: a future SdkAnomaPayAdapter can be
// injected once Kean approves registration/wallet use and a supported testnet
// (or a zero-value mainnet demo policy) is confirmed in the track rules.
// Until then, `submit()` refuses to run.

export const ADAPTER_MODES = Object.freeze({
  MOCK: "mock",
  SDK: "sdk",
});

export const DEFAULT_ADAPTER_CONFIG = Object.freeze({
  mode: ADAPTER_MODES.MOCK,
  // Display label only in mock mode. No RPC is contacted.
  networkLabel: "BNB Smart Chain (mock — not submitted)",
  // Safety rails. All three must be flipped deliberately, in code review,
  // before any real SDK submission path can even be constructed.
  allowNetwork: false,
  allowWallet: false,
  allowMainnet: false,
});

function assertPublicView(publicView) {
  if (!publicView || typeof publicView !== "object") {
    throw new Error("publicView is required");
  }
  if (!/^[0-9a-f]{64}$/.test(publicView.commitment || "")) {
    throw new Error("publicView.commitment must be a SHA-256 hex string");
  }
  if (!publicView.currency || !publicView.amountBand) {
    throw new Error("publicView must include currency and amountBand");
  }
}

/**
 * Map an invoice commitment to the AnomaPay transfer plan a real integration
 * would execute. This is a plan, not a transaction: it contains no keys, no
 * addresses, no exact amount, and no calldata.
 */
export function buildPaymentPlan(publicView, config = DEFAULT_ADAPTER_CONFIG) {
  assertPublicView(publicView);
  return {
    scheme: "notarahasia-anomapay-plan-v1",
    mode: config.mode,
    network: config.networkLabel,
    invoiceCommitment: publicView.commitment,
    currency: publicView.currency,
    amountBand: publicView.amountBand,
    itemCount: publicView.itemCount,
    steps: [
      {
        id: "shield",
        label: "Client shields ERC-20 into AnomaPay (mint)",
        sdkSurface: "TransferBuilder.createMintResources + Permit2 signature",
        status: config.mode === ADAPTER_MODES.MOCK ? "mock — not executed" : "pending wallet approval",
      },
      {
        id: "transfer",
        label: "Shielded transfer to freelancer Pay Address",
        sdkSurface: "ParametersDraftResolver + PayloadBuilder + TransferBackendClient.transfer",
        status: config.mode === ADAPTER_MODES.MOCK ? "mock — not executed" : "pending wallet approval",
      },
      {
        id: "anchor",
        label: "Bind payment to invoice commitment for selective disclosure",
        sdkSurface: "NotaRahasia commitment hash carried as invoice reference metadata",
        status: "local only in this prototype",
      },
      {
        id: "unshield",
        label: "Freelancer unshields to EVM wallet when needed (burn)",
        sdkSurface: "TransferBuilder burn flow",
        status: config.mode === ADAPTER_MODES.MOCK ? "mock — not executed" : "pending wallet approval",
      },
    ],
    privacyBoundary: {
      publicSees: ["commitment hash", "currency", "amount band", "item count"],
      publicDoesNotSee: ["client identity", "line items", "exact total"],
      caveats: [
        "Shielding/unshielding addresses are visible on-chain in AnomaPay.",
        "Proving/transaction services may see witness metadata during proof generation.",
        "Hash commitments hide content, not timing.",
      ],
    },
  };
}

export class MockAnomaPayAdapter {
  constructor(config = {}) {
    this.config = { ...DEFAULT_ADAPTER_CONFIG, ...config, mode: ADAPTER_MODES.MOCK };
  }

  describe() {
    return {
      name: "MockAnomaPayAdapter",
      mode: this.config.mode,
      network: this.config.networkLabel,
      networkCalls: false,
      walletRequired: false,
      fundsMoved: false,
      label: "MOCK — testnet-ready interface, no SDK submission",
    };
  }

  async prepare(publicView) {
    return {
      adapter: this.describe(),
      plan: buildPaymentPlan(publicView, this.config),
      status: "prepared locally — not submitted, no wallet connected, no funds moved",
    };
  }

  async submit() {
    throw new Error(
      "Mock adapter cannot submit. Real AnomaPay SDK submission needs Kean approval, " +
        "a wallet/keyring, confirmed track/testnet policy, and funded shielded balance.",
    );
  }
}

/**
 * Future real adapter. Deliberately hard to enable:
 * - requires explicit allowNetwork + allowWallet,
 * - refuses mainnet unless allowMainnet is also set (never in this prototype),
 * - requires an injected SDK client so this file has no hard dependency and
 *   makes no network calls by itself.
 */
export class SdkAnomaPayAdapter {
  constructor({ config = {}, sdkClient = null } = {}) {
    this.config = { ...DEFAULT_ADAPTER_CONFIG, ...config, mode: ADAPTER_MODES.SDK };
    this.sdkClient = sdkClient;
    if (!this.config.allowNetwork || !this.config.allowWallet) {
      throw new Error("SdkAnomaPayAdapter requires allowNetwork and allowWallet to be enabled explicitly");
    }
    if (/mainnet/i.test(this.config.networkLabel) && !this.config.allowMainnet) {
      throw new Error("Mainnet is disabled in this prototype; use a confirmed testnet or keep mock mode");
    }
    if (!this.sdkClient || typeof this.sdkClient.transfer !== "function") {
      throw new Error("SdkAnomaPayAdapter requires an injected SDK client with transfer()");
    }
  }

  describe() {
    return {
      name: "SdkAnomaPayAdapter",
      mode: this.config.mode,
      network: this.config.networkLabel,
      networkCalls: true,
      walletRequired: true,
      fundsMoved: "only after explicit user approval in the wallet flow",
      label: "SDK adapter (injected client) — not used in the no-modal demo",
    };
  }

  async prepare(publicView) {
    return {
      adapter: this.describe(),
      plan: buildPaymentPlan(publicView, this.config),
      status: "prepared — submission still requires explicit wallet approval",
    };
  }

  async submit(prepared) {
    if (!prepared?.plan?.invoiceCommitment) {
      throw new Error("submit() requires a prepared payment plan");
    }
    // Intentionally not implemented here: building real Parameters needs the
    // sender keyring, receiver Pay Address, token registry, resources, and
    // fee estimation from @anomaorg/anoma-app-sdk. Wiring that is a separate,
    // Kean-approved step; faking it would misrepresent the prototype.
    throw new Error(
      "SDK submission wiring is not enabled in this prototype. " +
        "Next step: integrate @anomaorg/anoma-app-sdk TransferBuilder/PayloadBuilder " +
        "behind this adapter after registration, wallet, and testnet policy are approved.",
    );
  }
}

export function createAdapter(config = {}) {
  if (config.mode === ADAPTER_MODES.SDK) return new SdkAnomaPayAdapter({ config, sdkClient: config.sdkClient });
  return new MockAnomaPayAdapter(config);
}

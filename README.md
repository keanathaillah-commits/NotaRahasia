# NotaRahasia — Private Freelancer Invoices

**Track:** BNB Chain Privacy Hackathon → AnomaPay, “Onchain Privacy Made Easy” ($10,000 base prize pool)
**Status:** Local mock MVP, stage 2. No account registered, nothing submitted or published, no wallet connected, no real funds.

## Problem
Freelancers and small studios get paid onchain in public. A normal transfer can expose the client relationship, the exact rate, and total income to anyone watching the chain. Existing invoices also force an all-or-nothing choice: share the whole document, or prove nothing.

## Solution
NotaRahasia turns an invoice into a **hash commitment** plus **selective disclosure**:

- **Public** sees only: commitment hash, currency, amount band, item count.
- **Client** sees the full invoice and exact total.
- **Auditor/accountant** receives a disclosure code for *one* line item and can verify it matches the commitment — without seeing other items, the exact total, or legal identities.
- A plain-language **exposure report** explains who learns what, including honest limits (timing correlation, bearer-code risk, visible shield/unshield addresses).

## AnomaPay adapter status (honest)
Official docs describe AnomaPay V1 as live on BNB Smart Chain mainnet and the SDK as `@anomaorg/anoma-app-sdk`; real transfers need a keyring, shielded balance, and backend submission. Under this prototype's no-modal/no-wallet constraint, payment is therefore a **testnet-ready adapter boundary with a mock default**:

- `src/adapter.js` — `buildPaymentPlan()` maps shield → shielded transfer → commitment anchor → unshield.
- `MockAnomaPayAdapter` — default; no network calls, no wallet, `submit()` throws.
- `SdkAnomaPayAdapter` — guarded stub for future official SDK wiring; mainnet disabled, submission not faked.

See `ADAPTER_NOTES.md` for sources and the exact next integration step.

## Run the demo (no install, no modal)
```bash
cd ~/workspace/opportunity-hunt/hackathon-bnb
npm run demo
# open http://localhost:4173
```
There are no dependencies and no network calls. Demo data only — never paste seeds, private keys, or real client data.

## Test
```bash
npm test
```
Tests cover invoice validation, commitment determinism/tamper-evidence, public-view redaction, selective-disclosure verification and tamper rejection, exposure reports, mock-adapter refusal to submit, SDK-adapter safety rails, and payment-plan privacy.

## Project structure
- `index.html` — pitch-ready demo UI
- `src/core.js` — commitment, disclosure, and exposure logic (pure, tested)
- `src/adapter.js` — AnomaPay payment adapter boundary (mock default, SDK stub)
- `src/app.js` — browser wiring (DOM-safe rendering, copy/tamper demo)
- `src/styles.css` — responsive styling
- `test/core.test.mjs`, `test/adapter.test.mjs` — Node test suites
- `ADAPTER_NOTES.md` — official-docs research and integration boundary
- `SUBMISSION_COPY.md` — complete HackQuest submission copy draft
- `DEMO_SCRIPT.md` — 2-minute video pitch script
- `SCREENSHOT_LIST.md` — screenshots to capture, with captions and safety rules
- `RULES_NOTES.md` — hackathon rules, sources, and open questions
- `SUBMISSION_CHECKLIST.md` — final checklist; external steps need Kean approval

## Privacy design notes
- Per-item random salts prevent dictionary guessing of small invoice amounts from item hashes.
- Canonical JSON serialization makes commitments reproducible across devices.
- Disclosure codes are bearer secrets; treat them like passwords and share them over a private channel.
- A commitment hides content, not timing. Production privacy depends on the shielded-payment layer, not on hashes alone — the UI says this explicitly instead of overselling the mock.

## AI-use disclosure
This prototype was built with LLM assistance (Buma, an AI agent, working for Kean). The AnomaPay track explicitly welcomes LLM-assisted projects; final submission should still disclose AI assistance honestly and name the human entrant/team responsible.

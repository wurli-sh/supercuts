# Integration feedback

Engineering notes from integrating HashKey's Agentic Payment MCP with Supercuts. Each item describes what we observed in the recorded QA runs, how our client handled it, and what would make another integration easier.

## How we use HSP

The buyer calls `get_chain_config`, creates an order, checks the recipient and prepared EIP-712 authorization, signs, submits, and polls for status. For shielded funding the recipient is a deterministic deposit vault. For a public deal it is the seller's wallet. The relayer and seller verify settlement from on-chain receipts.

[Integration guide](docs/hsp-integration.md) · [QA tool schemas](docs/evidence/hsp-tools-2026-11-27.json)

## 1. QA access and egress IP

**Observed.** A changing public IP interrupted QA access. Even after switching to a fixed egress IP, QA returned HTTP 403 responses before a successful check on 2026-11-27.

**Our approach.** We routed HSP calls through an allowlisted static-IP tunnel and checked the effective outbound IP before opening a session. The access script stops after an earlier 403 and waits for confirmation before another attempt.

**Request.** Provide a way to confirm that an allowlist entry is active and distinguish an IP mismatch from a pending activation in the 403 response.

[QA access record](docs/decisions.md#static-ip-hsp-egress-host-d-38-2026-11-25)

## 2. Response shapes and signing examples

**Observed.** The live `submit_payment` status arrived under `data.metadata`. `query_payment` exposed the status and nested the transaction hash under `payment.tx_signature`. The prepared EIP-712 domain used a hex chain ID and included `types.EIP712Domain`.

**Our approach.** We updated the client and emulator together and replay the saved QA response through the adapter in a fixture test.

**Request.** Publish a versioned request and response example for each payment tool. Include a Node.js EIP-712 signing example that shows how to handle the domain and recover the on-chain transaction hash.

[Live response fixture](sdk/hsp/test/live-fixture.test.ts) · [First payment](docs/evidence/hsp-payment-2026-11-27.json)

## 3. Quote totals and status recovery

**Observed.** The first 1 USD test order quoted 1.000211 USDC with `gas_fee_advanced: false`. That distinction matters for a fixed-size deposit vault. An ambiguous submit also needs a known recovery path, because creating a new order can result in a second payment.

**Our approach.** The buyer checks the quoted token, recipient and total before signing. It accepts a bounded surplus above the fixed deposit, journals the flow ID before submission, and queries the existing flow when the submit result is uncertain. The pool credits the fixed amount and holds any surplus as unaccounted dust.

**Request.** Include worked examples for both gas-fee modes. Document the relation between the cart amount, quoted token total and signed authorization value. For each payment status and expiry error, document when clients should query, prepare again, or stop.

[Payment record](docs/evidence/hsp-payment-2026-11-27.json) · [Funding coordination](sdk/coordinator/src/funding.ts)

# HSP integration

Supercuts uses the **HSP Agentic Payment MCP server** (D-14) as the funding rail wherever we have HSP access (D-31).

## Where HSP is called

Only from the buyer's allowlisted machine (D-32), with Cloudflare WARP off. Nothing on Render calls HSP: sellers and
the relayer verify HSP payments on chain from the transaction receipt. The relayer's `/hsp/:tool` pass-through is not
built (`404`); it would only be enabled on a static-IP host.

## Call sequence (`sdk/hsp/src/agentic.ts`)

1. `get_chain_config` → the one EIP-3009 token on the chosen chain (never chosen from memory).
2. `create_order(merchant_name="supercuts-seoul", pay_to, cart_mandate)` (owner-confirmed name; HSP groups team payments by it). The cart total is in USD; network, token and
   protocol come from `get_chain_config`. The returned `flow_id` and `payment_request_id` are journaled immediately.
3. `get_order`: refuse unless it shows our `pay_to`.
4. `prepare_payment(flow_id, payer, protocol)`: refuse to sign unless `pay_to`, `payer`, the EIP-712 domain (token,
   chain), the message (`from`, `to`, `value`) and `token_total_raw` match what we ordered, with
   `amount ≤ token_total_raw ≤ amount + MAX_HSP_FEE` (U-10).
5. Sign the EIP-712 payload with the payer wallet; `finalize_payment`; journal the submit; `submit_payment`.
6. Poll `query_payment` (same `expected_merchant_name`) until `payment-safe`, `payment-finalized` or `payment-failed`.
   A timeout leaves the operation pending, never failed. `attribution_verified` is read only together with the status.

A quote lasts 5 minutes; on expiry or error `30043` the client prepares and signs once more. After an uncertain
submit it only queries; no path creates a second order for one operation.

## Shielded funding

`pay_to` is the deposit vault `pool.depositAddress(commitment, amount)` (D-30). The settled-for-us condition is on
chain: the vault's token balance is at least `amount`; HSP statuses are evidence only (`hsp_payments` table). Then the
deposit proof goes to relayer `/relay/claim`.

## Public deals

The buyer creates the order with `pay_to` = the seller's passport wallet, pays it, and sends the seller the tx hash,
`flow_id` and `payment_request_id`. The seller checks the `Transfer` on chain and asks the relayer to record
`recordPublicSettlement` with `paymentRef = keccak256(payment_request_id)`.

## Emulator

`createEmulator` (`sdk/hsp/src/emulator.ts`) serves the same 8 tools over MCP against anvil and `MockUSDC3009`,
for `e2e:local` and tests. Its responses follow the live QA server (`schemaSource: "live-2026-11-27"`): hex
`domain.chainId` and `types.EIP712Domain` in `prepare_payment`, `submit_payment` → `{data: {flow_id, metadata: {status}}}`,
`query_payment` → top-level `status` plus `payment.tx_signature`. `sdk/hsp/test/live-fixture.test.ts` replays the recorded live
payment (`docs/evidence/hsp-payment-2026-11-27.json`) through `AgenticClient`, so drift from HSP's real shapes fails a test.

## Open items

- **H-1 done (2026-11-27):** QA access works through the static IP `192.9.173.215` (D-38). First live payment: 1.00 USD on
  chain 133, `payment-safe`, tx `0xcc84…5975`. `pnpm hsp:test-order quote|pay|status` repeats it.
- **USD→token rate:** HSP converts the USD total at a live rate (0.9998 on 2026-11-27: $1 → 1.0002 USDC). `verifyPrepared`
  refuses a total below `amount`, so if USDC trades above $1 a shielded deposit order would be refused. Not hit yet.
- **Network:** Q4 is resolved. The payer held 200 USDC `0x8FE3…53c6` on HSK testnet 133, so `hsp-testnet` becomes chain 133
  (D-31); the Sepolia fallbacks are dropped. The live `get_chain_config` lists that token (U-1 done, 2026-11-27).
- **Organizer answers (not yet observed through the MCP):** same MCP server for Seoul; a no-code CREATE2 `pay_to` is accepted
  (U-2, still confirmed with one 1-unit order); no registration, `merchant_name` only groups transactions (U-4).
- **Still to measure:** U-6 (EIP-712 payload fixture), U-9 (funding latency), U-10 measured: `gas_fee_advanced: false` on 133, fee 0.000011 USD. Until then,
  `hsp-testnet` evidence does not exist and `e2e:testnet` reports its prerequisites.

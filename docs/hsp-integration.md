# HSP integration

Supercuts uses the **HSP Agentic Payment MCP server** (D-14) as the funding rail wherever we have HSP access (D-31).

## Where HSP is called

Only from the buyer's allowlisted machine (D-32), with Cloudflare WARP off. Nothing on Render calls HSP: sellers and
the relayer verify HSP payments on chain from the transaction receipt. The relayer's `/hsp/:tool` pass-through is not
built (`404`); it would only be enabled on a static-IP host.

## Call sequence (`sdk/hsp/src/agentic.ts`)

1. `get_chain_config` → the one EIP-3009 token on the chosen chain (never chosen from memory).
2. `create_order(merchant_name="Supercuts", pay_to, cart_mandate)`. The cart total is in USD; network, token and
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
for `e2e:local` and tests. Its tool and argument names come from the HSP guide (`schemaSource: "guide"`) because no
live `listTools` snapshot exists yet. `pnpm --filter @supercuts/hsp check:live` writes `docs/evidence/hsp-tools-<date>.json`
once HSP access works (H-1); the emulator must then be compared against it.

## Open items

- **H-1:** our IP `113.199.234.125` is on HSP's QA access sheet, but on 2026-11-24 the server still returned 403. Waiting on HSP.
- **Network:** Q4 is resolved. The payer holds 200 USDC `0x8FE3…53c6` on HSK testnet 133, so `hsp-testnet` becomes chain 133
  (D-31); the Sepolia fallbacks are dropped. `config/networks.json` changes once a live `get_chain_config` lists that token (U-1).
- **Organizer answers (not yet observed through the MCP):** same MCP server for Seoul; a no-code CREATE2 `pay_to` is accepted
  (U-2, still confirmed with one 1-unit order); no registration, `merchant_name` only groups transactions (U-4).
- **Still to measure:** U-6 (EIP-712 payload fixture), U-9 (funding latency), U-10 (`gas_fee_advanced` on 133). Until then,
  `hsp-testnet` evidence does not exist and `e2e:testnet` reports its prerequisites.

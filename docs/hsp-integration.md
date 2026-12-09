# HSP integration

Supercuts uses the **HSP Agentic Payment MCP server** (D-14) for the HSP rail on `hsp-testnet` (D-31).
The same deployment also supports direct EIP-3009 funding for rehearsals.

## Where HSP is called

The buyer reaches HSP QA through the allowlisted static-IP SSH tunnel (D-38). Follow the [runbook](runbook.md#owner-steps-and-readiness-plan-0-rule-4)
to check access. The hosted sellers and relayer verify payments using on-chain receipts.

## Call sequence (`sdk/hsp/src/agentic.ts`)

1. `get_chain_config` → the one EIP-3009 token on the chosen chain. Its address must match the deployed pool asset.
2. `create_order(merchant_name="supercuts-seoul", pay_to, cart_mandate)` (owner-confirmed name; HSP uses it to group QA payments). The cart total is in USD; network, token and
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

## Verified runs

**HSP payments into the pool, from the chain.** HSP's gateway sent 15 USDC payments into the live `hsp-testnet` pool
between 2026-11-27 and 2026-12-02. 11 funded shielded-pool deposit vaults (two 1 USDC, six 5 USDC, two 10 USDC, one 50 USDC), and the pool
claimed each one. 4 paid the demo seller in public deals (3 USDC each). A payment counts as HSP only when HSP's gateway
relayer `0x85Afd346143690AFbEc392524A8bae1e9ea8f500` sent the transaction. `node scripts/hsp-onchain-evidence.ts` rebuilds
the list from the testnet explorer API. The payments into this pool are marked `inCurrentPool`, and `currentPool` gives
their totals. [On-chain HSP payment list](evidence/hsp-payments-onchain-2026-12-02.json)

- The first QA payment reached `payment-safe` on HSK testnet (chain 133) on 2026-11-27. The recorded response
  includes the EIP-712 payload, status timings, and the token fee. [First HSP payment](evidence/hsp-payment-2026-11-27.json)
- The HSP-funded testnet rehearsal paid a deterministic vault, claimed the deposit into the shielded pool,
  and settled both a shielded deal and a public deal. [Testnet rehearsal](evidence/e2e-hsp-testnet-2026-11-27-133832074.json)
- On 2026-12-02, two 10 USDC runs and two 1 USDC recycling runs (`--scenario m1 --rail hsp`) funded the pool through HSP. [10 USDC run](evidence/e2e-hsp-testnet-hsp-2026-12-02-155737521.json) · [1 USDC run](evidence/e2e-hsp-testnet-m1-hsp-2026-12-02.json)
- HSK mainnet (chain 177) uses EIP-3009 with USDC.e. [Mainnet M1 results](evidence/e2e-hsk-mainnet-m1-2026-11-27.json)

## In the explorer

On `hsp-testnet`, the pool explorer finds the transfer behind each deposit and public settlement. A deposit's transfer goes
into its vault, and a public settlement's goes from payer to payee. If HSP's gateway sent that transfer, the row is tagged "via HSP" and links to the funding transaction.
The **Via HSP** filter lists them. The gateway address is `hspGateway` in `config/networks.json`, and the code is `web/lib/rails.ts`.
The explorer reads the same pool, so its Via HSP filter shows the same 15 payments.

HSP quotes token totals from a live USD rate. `verifyPrepared` requires at least the fixed deposit amount and
allows surplus only up to `MAX_HSP_FEE`. A quote outside that range fails before signing.

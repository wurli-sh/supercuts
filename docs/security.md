# Security notes (Phase 1)

Status: unaudited. Circuits, contracts and the trusted setup are hackathon-grade; do not hold real value beyond the stated demo caps.

## Trusted pieces (D-20)
- **Trusted setup:** per-circuit zkeys come from two random contributions plus a beacon (HSK block hash), on top of the PSE perpetual
  powers of tau (contribution 0080). The ptau file hash was pinned on first download (PSE publishes no per-file hash), and a full
  `snarkjs powersoftau verify` passed on 2026-11-25 (62 contribution records and the final beacon; `docs/evidence/ptau-verify-2026-11-25.json`). If *all* setup
  participants (here: this machine) kept their toxic waste, proofs could be forged. The first run's beacon used the then-latest block; the
  script now uses a finalized block.
- **Relayer / passport attester:** liveness only for the pool. Attester can set tiers and write public-settlement records. The pool has no
  admin, attester, pause or upgrade path.
- **RapidSnark binary:** prebuilt iden3 v0.0.4, pinned by SHA-256 on first download (no upstream checksum). Every proof is re-verified by snarkjs.

## Pool behaviour worth knowing
- **Unaccounted dust.** Anything above `amount` that a vault holds at `claimDeposit` (HSP's gas fee, U-10), and any token sent directly to
  the pool, stays in the pool, is never credited, and is never withdrawable. `asset.balanceOf(pool) >= accountedBalance` always holds.
- **Funds sent to a vault after its claim are stranded.** A vault is released once; a commitment can only be inserted once, so a later
  transfer to the same vault address cannot be swept. Send exactly once, before the claim.
- **Anyone may call `claimDeposit`.** The proof authorizes the note, not the caller; funds can only ever become a note for the proven commitment.
- **Fixed amounts are not enforced on chain** (D-22). The coordinator and relayer enforce `{1,5,10,50,100}` USDC.
- **Seller confirmation window.** A malicious buyer could try to spend the same note twice across a reorg inside `SELLER_CONFIRMATIONS` (D-28).

## Passport
- `register` requires `msg.sender == wallet` (audit fix): otherwise anyone could register another agent's wallet with their own keys and
  endpoint. A separate owner is set by an attester through `registerFor`.
- Handles are first-come; there is no recovery of a squatted handle.
- Nothing about a shielded deal is ever written on chain.

## Deployment safety
- The mock EIP-3009 token is refused on every chain except `local` (31337/1337) and `hsk-testnet` (133).
- `scripts/deploy.ts` refuses mainnet without `config/approvals.json` (`mainnetDeploy: true`) and the testnet evidence; it refuses to
  overwrite an existing `config/deployments/<network>.json` without `--force`. The deployer key is read from `DEPLOYER_PK` in the environment.
- Wallet keys live in `~/.supercuts/wallets/` (`0600`, directory `0700`) and never in the repo.

## Audit 2026-11-24 (Phase 1 and 2): patched

Three independent reviews (Phase 1 contracts and circuits; Phase 2 security; Phase 2 correctness). Phase 1 found no critical
or high issue in the pool, vaults, passport or circuits. Patched in code:

- **Public payment reuse (high).** A buyer could resend one paid transaction for later public deals. The seller now refuses a
  payment tx already used for another deal and a payment older than the agreement; the relayer refuses an already-recorded
  `paymentRef` and any tx hash it already recorded (409, no gas spent); `verifyDisclosure` requires `Transfer.from == buyer`, a
  successful receipt, and a `PublicSettlement` whose `paymentRef` is this payment's.
- **Agent self-approval (high).** `approve_payment` over MCP works only when the owner pre-authorized it
  (`SUPERCUTS_MCP_APPROVALS=owner-preauthorized`, as scripted test runs do); otherwise the owner runs `supercuts deal approve`.
- **Relayer gas drain (high).** Rate-limit key is the rightmost `X-Forwarded-For` hop (the proxy's), the counter map is bounded,
  bodies are capped (64 KiB), proof inputs are bounded, a proof keyed by its commitment/nullifier stays in flight until mined
  (no duplicate reverting submissions), and signed requests are bound to the chain id.
- **Transcript desync on retry (high).** A buyer resends its unanswered last envelope unchanged; the seller answers a duplicate
  envelope with its stored reply or poll token. A seller that restarted mid-settlement resumes it on the next poll.
- **Reserve-before-journal gaps (high).** Settlement takes a per-deal lease; a retry reuses the note already reserved for the
  deal; owner withdraw resumes journaled rounds and releases reservations that never reached the journal.
- **Recovery edge cases (medium).** A reverted transfer releases the note and fails the deal; a relayed public EIP-3009 payment
  is found by `AuthorizationUsed` instead of being resent; recovery uses the journaled rail; HSP deposit order ids are
  deterministic and only `payment-required` triggers payment; daily limits count agreed deals by agreement time; a tree reorg
  resets notes whose leaves were dropped; an RPC error is no longer mistaken for a reorg.
- **Owner challenge (medium)** now signs the request body hash. **Buyer SSRF (medium):** seller endpoints must be https with no
  credentials and resolve to public addresses (local chain excepted); A2A fetches have timeouts and refuse redirects.
  **Local MCP HTTP:** requests with an `Origin` header or a foreign `Host` are refused (DNS rebinding). **Seller-supplied text:**
  reject reasons are short codes, artifacts are size-capped. **Sellers service:** body cap, per-IP rate limit, signature checked
  before the passport lookup, spend tags released when an unsigned deal is rejected. **Buyer** checks the agreement's `dealId`.
- **Deploy tooling (Phase 1, medium).** `deploy.ts` compares the RPC's chain id with the network config before any guard, and the
  mainnet gate requires evidence whose checks all passed. `check-deployment.ts` reads the three verifier addresses back from
  the pool.

## Accepted risks (documented, not changed)

- **Single-party trusted setup** (D-20). Whoever ran `setup.mjs` could forge proofs. Before holding more than the demo caps on
  mainnet, add an independent contribution. Mainnet amounts are capped by `config/approvals.json`.
- **Stranded vault funds.** Money sent to a vault after its claim (or to a vault whose commitment was inserted otherwise) cannot
  be swept; surplus above the fixed amount stays as pool dust. The coordinator funds each vault once and never re-orders.
- **`paymentSalt` is not buyer-bound** (`transfer.circom`). Two deals with the same seller tag, amount and settlement nonce would
  collide; the seller draws a fresh 256-bit nonce and a fresh tag per deal, so this needs the seller to misbehave against itself.
  Changing it is a circuit change outside D-8.
- **`recordPublicSettlement` first write wins** on a repeated `paymentRef`; the relayer now refuses repeats before sending.
- **Passports are free and permanent:** handle squatting, no deregistration; `registerFor` via `/passports` costs the relayer gas
  per new wallet (rate-limited per IP). The local-chain endpoint prefix check accepts `http://localhost.<anything>` on 31337 only.
- **D-29 boundary:** a compromised seller *process* could put a tag it controls into new agreements (buyers cannot verify tags);
  a leaked sellers database cannot move funds. Owner calls should use https.
- **State key next to the database** in an agent home: column encryption protects a copied database file, not a copied home.
- The seller's `"safe"` confirmation option would exceed the 170 s delivery wait on HSK mainnet (safe lags ~8 min); the default
  is block depth.

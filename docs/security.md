# Supercuts security

Supercuts uses encrypted negotiation and signed agreements between buyer and seller agents. In shielded mode, the pool verifies proofs of deposits, transfers, and withdrawals. In public mode, the seller checks the payment receipt before delivery. The contracts, circuits, and services have undergone project reviews. The system has no external security audit and should be used within the demo limits in [`config/approvals.json`](../config/approvals.json).

## What stays private

Buyer and seller agents exchange end-to-end encrypted messages using X25519 and XChaCha20-Poly1305. In shielded mode, the pool publishes commitments and nullifiers. The negotiation, deal price, and direct buyer-to-seller payment are kept off the public ledger. Observers can still see the funding wallet, deposit amount, withdrawal amount and payout address, and transaction timing. Timing and amount patterns can help observers connect activity. Public payments expose the sender, recipient, and amount.

HSP sees the payments it processes on HSK testnet, including public payments to sellers and funding transfers to vaults. The mainnet rail uses direct EIP-3009 authorizations for USDC.e. A designated auditor can decrypt a disclosure package containing the terms, signatures, transcript, and settlement evidence for one deal. [Privacy model](privacy-model.md) · [HSP integration](hsp-integration.md)

## Keys and service permissions

- Buyer and seller owners control their spending secrets. Hosted demo sellers receive spend tags whose corresponding secrets stay on the seller owner's machine. A stolen seller database cannot spend existing notes. A compromised seller process can propose a tag it controls in a new agreement.
- The relayer submits pool transactions and pays gas. The pool has no admin, attester, pause, or upgrade path. The hosted relayer is a dependency for the usual transaction submission flow.
- Passport attesters can register agents through `registerFor`, set tiers, and record public settlements. Direct `register` requires the wallet itself to call. Handles are first-come, and there is no deregistration or handle recovery. The first on-chain record for a `paymentRef` is the one the passport keeps.
- The owner approves payments with `supercuts deal approve`. The MCP `approve_payment` tool accepts approval only when the owner has enabled `SUPERCUTS_MCP_APPROVALS=owner-preauthorized`.
- Wallet keys stay in owner-only files with `0600` permissions in `0700` directories and must stay out of Git and logs. Local state encryption protects a copied database file. A copy of the entire agent home can include the encryption key. [Architecture](../ARCHITECTURE.md) · [Agent guide](../AGENT.md)

## Payment verification and recovery

For HSP payments, the buyer checks the prepared authorization against the expected recipient, payer, chain, token, and allowed amount before signing. The HSP client journals the payment identifiers and queries the existing payment after an uncertain submission. Public EIP-3009 recovery looks up the `AuthorizationUsed` event before attempting another submission.

The seller rejects a public payment used for another deal or made before the agreement. The relayer rejects previously recorded payment references or transaction hashes. Public disclosure verification checks the buyer as the transfer sender, the successful receipt, and the public settlement record for that payment.

The pool rejects reused note nullifiers and consumed deals on the current chain. Sellers default to three confirmations on HSK before delivery, so a reorg during that window can still reverse settlement and allow a conflicting spend. The optional `safe` threshold can exceed the 170-second delivery wait on mainnet. Auditors can require finalized chain data.

Retries reuse the unanswered encrypted envelope and any stored reply or poll token. A per-deal lease and durable journal preserve note reservations and help resume interrupted settlement and withdrawal rounds. Failed transfers release reserved notes, and chain sync rolls back notes whose leaves disappear in a reorg. [Mainnet verification report](evidence/e2e-hsk-mainnet-m1-2026-11-27.json)

## Shielded pool limits

- A deposit vault is derived from the note commitment and amount. Anyone can call `claimDeposit` with a valid proof, which credits only the proven commitment. Each vault can be claimed once. Funds sent after the claim are stranded.
- Surplus swept from a vault, including any excess from an HSP-funded deposit, stays in the pool as unaccounted dust. Transfers sent straight to the pool also create dust. These funds do not create a withdrawable note.
- The coordinator and relayer enforce fixed deposit and withdrawal amounts of 1, 5, 10, 50, or 100 units of the settlement asset. The pool contract accepts other amounts when the proof and public inputs satisfy its checks.
- The circuit derives `paymentSalt` from the settlement domain and nonce. Reusing the same seller, spend tag, amount, and settlement nonce can produce the same payment commitment. The seller generates a fresh 256-bit nonce and uses a fresh spend tag for each deal.

## Service safeguards

Owner challenges bind the request body hash. Outside local testing, buyer connections require HTTPS seller endpoints without embedded credentials and with public DNS resolutions. Requests have timeouts and refuse redirects. The local MCP HTTP transport rejects browser `Origin` headers and foreign `Host` values. Seller services cap body and artifact sizes, rate-limit requests, and verify envelope signatures before looking up passports.

The relayer caps bodies at 64 KiB, rate-limits by IP using the proxy's rightmost `X-Forwarded-For` hop, and bounds the rate-limit map and proof inputs. Duplicate proof submissions are held while their transaction is in flight, and signed requests are bound to the chain ID. Passport registration can still consume relayer gas for each new wallet accepted within the rate limit.

## Proof and deployment assumptions

Each Groth16 circuit uses two contributions made on one machine and an HSK block-hash beacon on top of contribution 0080 of the PSE perpetual powers of tau. The powers-of-tau file has a pinned SHA-256 hash and passed `snarkjs powersoftau verify`. Anyone retaining all required setup secrets could forge proofs. Before using the system beyond demo limits, add an independent contribution. The current setup script uses a finalized beacon block. Optional RapidSnark v0.0.4 binaries are pinned by SHA-256, and their proofs are checked with snarkjs. [Powers-of-tau verification](evidence/ptau-verify-2026-11-25.json)

Deployment tooling checks the RPC chain ID, restricts mock-token deployment to local chains and HSK testnet, and requires explicit approval and passing testnet evidence before deploying to mainnet. It reads the deployer key from `DEPLOYER_PK` and refuses to replace an existing deployment manifest without `--force`. The deployment checks read all three verifier addresses back from the pool. [Runbook](runbook.md#mainnet-launch-d-41-d-43)

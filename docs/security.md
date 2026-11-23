# Security notes (Phase 1)

Status: unaudited. Circuits, contracts and the trusted setup are hackathon-grade; do not hold real value beyond the stated demo caps.

## Trusted pieces (D-20)
- **Trusted setup:** per-circuit zkeys come from two random contributions plus a beacon (HSK block hash), on top of the PSE perpetual
  powers of tau (contribution 0080). The ptau file hash was pinned on first download (PSE publishes no per-file hash). If *all* setup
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

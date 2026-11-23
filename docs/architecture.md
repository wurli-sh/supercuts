# Architecture

## Contract interfaces (frozen at P1.4; Phase 2 builds against these)

Solidity `0.8.24`, optimizer 200 runs, EVM `paris`. ABIs: `sdk/evm/src/abi/*.ts` (generated; `node scripts/export-abis.mjs --check`).

### SupercutsShieldedPool
Constructor: `(asset, poseidonTwo, depositVerifier, transferVerifier, withdrawVerifier, verifierVersion)`. No admin, no attester, no pause.
Immutables: `asset`, `poseidonTwo`, `depositVerifier`, `transferVerifier`, `withdrawVerifier`, `verifierVersion`, `vaultImplementation`.
State: `accountedBalance`, `nextLeafIndex`, `currentRoot`, `zeroHashes[20]`, `filledSubtrees[20]`, `knownRoots`,
`insertedCommitments`, `consumedDeals`, `consumedNotes`. `TREE_DEPTH = 20`, `FIELD_MODULUS` = BN254 scalar field.

| function | public inputs (in order) |
|---|---|
| `depositAddress(uint256 commitment, uint256 amount) view returns (address)` | — |
| `deposit(a, b, c, uint256[6] input)` | chainId, pool, verifierVersion, asset, amount, noteCommitment |
| `claimDeposit(a, b, c, uint256[6] input)` | same as `deposit`; callable by anyone |
| `transferPrivate(a, b, c, uint256[11] input)` | chainId, pool, verifierVersion, asset, dealCommitment, dealNullifier, root, inputNullifier, paymentCommitment, changeCommitment, expiry |
| `withdraw(a, b, c, uint256[9] input)` | chainId, pool, verifierVersion, asset, root, noteNullifier, recipient, amount, changeCommitment |

`a: uint256[2]`, `b: uint256[2][2]` (snarkjs `exportSolidityCallData` order), `c: uint256[2]`.

Events: `NoteInserted(uint256 indexed index, uint256 indexed commitment, uint256 root)`,
`DealTransferred(uint256 indexed dealCommitment, uint256 indexed dealNullifier, uint256 indexed inputNullifier)`,
`NoteWithdrawn(uint256 indexed nullifier, address indexed recipient, uint256 amount)`,
`DepositClaimed(uint256 indexed commitment, uint256 amount, address vault)`.

Revert strings: `reentrant`, `missing asset or hash code`, `missing verifier code`, `zero version`, `wrong deployment`,
`wrong version or asset`, `invalid amount`, `invalid note`, `duplicate note`, `tree full`, `invalid deposit proof`,
`deposit transfer failed`, `inexact deposit`, `vault underfunded`, `inexact claim`, `unknown root`, `expired`,
`already consumed`, `invalid identity`, `invalid output`, `invalid output notes`, `invalid transfer proof`,
`note consumed`, `invalid nullifier`, `invalid recipient`, `invalid change`, `invalid withdraw proof`,
`withdraw transfer failed`, `inexact pool debit`, `inexact withdrawal`.

Invariant: `asset.balanceOf(pool) >= accountedBalance`. Vault surplus (HSP gas fee) and stray donations are unaccounted dust, never withdrawable.

Vault address: `Clones.predictDeterministicAddress(vaultImplementation, keccak256(abi.encode(commitment, amount)), pool)`.

### DepositVault
Immutables `pool`, `asset`. `release()` — only `pool` (`only pool`); moves the whole asset balance to the pool.

### SupercutsPassport
Constructor `(admin, attester)`; `admin` can `setAttester(addr, bool)`. Structs `Passport{owner, handle, tier, issuedAt, transportKey, noteKeyX, noteKeyY, endpoint}`,
`Policy{perDealLimit, dailyLimit, minCounterpartyTier, shieldedAbove, allowPublic}`. Passports are keyed by the agent **wallet**; `owner` is the controlling address.

Functions: `register(handle, wallet, transportKey, noteKeyX, noteKeyY, endpoint)` (owner = caller, default open policy),
`registerFor(owner, handle, wallet, transportKey, noteKeyX, noteKeyY, endpoint, Policy)` (attester), `setTier(wallet, tier)` (attester, tier ≤ 2),
`setPolicy(wallet, Policy)`, `rotateKeys(wallet, transportKey, noteKeyX, noteKeyY)`, `setEndpoint(wallet, endpoint)` (owner),
`passportOf`, `policyOf`, `resolve(handle)`, `checkDeal(buyer, seller, amount, mode) → (ok, reason)`,
`recordPublicSettlement(paymentRef, from, to, amount, dealCommitment)` (attester, idempotent).

`checkDeal` mode: `0` shielded, `1` public. Reason codes: `0` OK, `1` buyer unregistered, `2` seller unregistered, `3` over buyer per-deal limit,
`4` over buyer daily limit, `5` seller tier below buyer's minimum, `6` buyer tier below seller's minimum, `7` public not allowed by either side,
`8` public deal above a side's `shieldedAbove`, `9` over seller per-deal or daily limit, `10` invalid mode.

Handles: lowercase `[a-z0-9.-]`, 3–32 bytes, unique. Endpoint: empty, or `https://…`, or `http://127.0.0.1…`/`http://localhost…` when `chainid == 31337`; ≤ 200 bytes.
Events: `Registered`, `TierSet`, `PolicySet`, `KeysRotated`, `EndpointSet`, `AttesterSet`, `PublicSettlement(paymentRef, from, to, amount, dealCommitment)`.
Revert strings: `not attester`, `not owner`, `not admin`, `zero admin`, `zero owner`, `zero wallet`, `wallet registered`, `invalid handle`, `handle taken`,
`zero key`, `bad tier`, `unregistered`, `endpoint too long`, `bad endpoint scheme`.

### MockUSDC3009 (test-only)
6-decimal ERC-20 with `mint`, `transferWithAuthorization` (EIP-712 domain: name `Mock USDC`, version `2`, chainId, verifyingContract). The deploy script refuses it on chain 177.

### Verifiers (generated, committed)
`DepositVerifier`, `TransferVerifier`, `WithdrawVerifier`: snarkjs 0.7.6 Groth16 BN254, `verifyProof(a, b, c, input) view returns (bool)`.

## Phase 1 build and test commands

| what | command |
|---|---|
| circuits compile + counts | `pnpm --filter @supercuts/circuits build` |
| trusted setup (writes verifiers, `config/artifacts.json`) | `pnpm --filter @supercuts/circuits setup` |
| circuit witness tests | `pnpm circuits:test` |
| prove all (G1.2, snarkjs) | `pnpm --filter @supercuts/circuits prove:all -- --prover=snarkjs` |
| regenerate pool proof fixtures | `node circuits/scripts/gen-pool-fixtures.mjs` |
| contract tests | `pnpm contracts:test` |
| mainnet-fork test (real USDC.e) | `pnpm contracts:test:fork` |
| local anvil end-to-end | `node scripts/p1-local-check.mjs` |
| deployment check | `bun scripts/check-deployment.ts <network>` |
| gate | `node scripts/gate.mjs g1` |

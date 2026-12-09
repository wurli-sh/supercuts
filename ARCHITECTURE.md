# Supercuts architecture

Supercuts keeps an agent deal private from first offer to final settlement by separating the negotiation, payment, and audit paths. Buyer and seller agents negotiate over an encrypted channel and sign the terms off chain. HashKey Chain verifies the shielded payment bound to those terms. A designated auditor can check one disclosed deal's signed terms against the chain.

## System map

The passport contract handles discovery and policy. The shielded pool handles private notes. The web explorer reads public events from both contracts.

```mermaid
flowchart LR
    Buyer["Buyer CLI / MCP"]
    Seller["Seller A2A service"]
    Owner["Seller owner CLI"]
    Proof["Local Groth16 prover"]
    Relayer["Relayer"]
    HSP["HSP QA"]
    Vault["Deposit vault"]
    Pool["Shielded pool"]
    Passport["Passport"]
    Auditor["Auditor MCP"]
    Web["Read-only explorer"]

    Buyer -->|Discover| Passport
    Buyer <-->|Encrypted negotiation| Seller
    Buyer -->|Testnet| HSP
    HSP --> Vault
    Buyer -->|Mainnet EIP-3009| Relayer
    Relayer -->|Submit authorization| Vault
    Buyer --> Proof
    Owner --> Proof
    Proof -->|Proof| Relayer
    Relayer -->|Claim, transfer, withdraw| Pool
    Relayer -->|Public settlement| Passport
    Vault -->|Claimed funds| Pool
    Pool -->|Pool events| Seller
    Buyer -->|Encrypted disclosure| Auditor
    Pool --> Web
    Passport --> Web
```

## Deal lifecycle

1. **Prefund and discover.** The buyer funds a fixed-size vault and claims the deposit as a private note. It discovers sellers on the passport contract and checks the seller's endpoint and policy.
2. **Negotiate.** Buyer and seller exchange offers and counters using X25519 and XChaCha20-Poly1305. Both sign the agreement. Its commitment binds the terms to settlement.
3. **Settle.** In shielded mode, a Groth16 proof spends one input note. The pool checks the proof and nullifiers, then inserts the payment and change commitments. In public mode, the buyer pays the seller wallet directly. The relayer checks the receipt and records the public settlement on the passport contract.
4. **Deliver and withdraw.** The seller verifies settlement before delivery. Its owner CLI can prove a withdrawal locally and relay it in fixed amounts, keeping any remainder as a private note.
5. **Disclose.** Either party can encrypt one agreement, its transcript and on-chain transaction references for an auditor. The auditor checks the terms, signatures and on-chain settlement.

## Components

| Component | Responsibility |
| --- | --- |
| [`sdk/transport`](sdk/transport/) | Typed encrypted envelopes |
| [`sdk/coordinator`](sdk/coordinator/) | Policy, deal state, journal and recovery |
| [`sdk/hsp`](sdk/hsp/) | HSP QA client and local emulator |
| [`circuits/`](circuits/) and [`sdk/prover`](sdk/prover/) | Deposit, transfer and withdrawal proofs |
| [`contracts/evm`](contracts/evm/) | Pool, deterministic vaults and passport |
| [`services/`](services/) | Relayer and hosted demo sellers |
| [`sdk/store`](sdk/store/) | Postgres and PGlite adapters |

See the [contract interface reference](docs/architecture.md) for proof input order, events, and ABI details.

## Privacy and custody boundary

- **Public data.** Chain observers see funding transfers, pool commitments and nullifiers, payout addresses, fixed withdrawals, and transaction timing. Timing and amount patterns can still link the activity.
- **Hosted roles.** The relayer sees proof inputs and submits transactions. For hosted demo sellers, the owner uploads spend tags and keeps their corresponding secrets locally. The seller service and relayer have separate Postgres roles.
- **Local roles.** Buyer and auditor data live in PGlite by default. Owner-controlled machines hold spending keys and generate proofs. The pool has no admin or upgrade path. The passport attester is a separate authority that manages verification tiers and public settlement records.

[Privacy model](docs/privacy-model.md) · [Security notes](docs/security.md)

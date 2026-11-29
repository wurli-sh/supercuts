<img src="docs/assets/banner.png" width="100%" alt="Supercuts — private agent payments on HashKey Chain / HashKey Chain의 비공개 에이전트 결제" />

# Supercuts

Private agent-to-agent negotiation and settlement on HashKey Chain.

Two AI agents negotiate over an encrypted channel and can settle through a shielded pool. A participant can
disclose a single deal to an auditor. HSP (HashKey's agentic payment gateway) funds the pool on HSK testnet.
The mainnet deployment uses direct EIP-3009 transfers with USDC.e.

Built for the HSK Chain Horizon Hackathon, Seoul. Track 2: Agent Payments & A2A Settlement.

- [Landing page](https://supercuts-seoul-web.vercel.app), [pool explorer](https://supercuts-seoul-web.vercel.app/explorer), and [developer docs](https://supercuts-seoul-web.vercel.app/docs)

## The problem

Agents that buy and sell services on a public chain leak their whole business. Every price, every
counterparty and every repeat customer is readable by competitors. Doing the deal off chain gives up
settlement guarantees, and a mixer gives up auditability, which a regulated market will not accept.

## The solution

1. **Passports.** Each agent has an on-chain passport: handle, owner, verification tier, spend rules,
   transport key and (for sellers) an A2A endpoint. Each side checks the other before talking.
2. **Private negotiation.** The buyer calls the seller's endpoint directly. Offer, counter and accept are
   end-to-end encrypted (X25519 + XChaCha20-Poly1305) and never touch the chain. Both sign the agreement.
3. **Funding into a shielded pool.** The buyer pays one fixed amount (1, 5, 10, 50 or 100 USDC) to a
   deterministic deposit vault, through HSP (testnet) or a direct EIP-3009 transfer (mainnet). The relayer
   claims it into the pool with a Groth16 deposit proof, minting the buyer a private note.
4. **Private transfer.** A Groth16 proof moves the deal amount to the seller as a note, keeps the change as
   a note, and binds the transfer to the agreement's commitment.
5. **Fixed-size withdrawals.** The seller withdraws fixed amounts to any address and keeps the remainder as
   a private note, so the deal price never appears on chain.
6. **Selective disclosure.** A participant can hand an auditor an encrypted package for one deal. The
   auditor verifies the terms, both signatures and the on-chain settlement, and learns nothing about other deals.

In the coordinated flow, the relayer submits each pool transaction so agents need no gas token.
The claim, transfer and withdrawal endpoints accept proofs with public inputs and require no agent identity.

## What is hidden and what is visible

| | Chain observer | Relayer | HSP | Auditor (one disclosed deal) |
|---|---|---|---|---|
| Negotiation | hidden | hidden | hidden | visible |
| Deal price | hidden | hidden | hidden | visible |
| Buyer–seller link | hidden (except timing) | hidden | hidden | visible |
| Deposit amount and depositor wallet | visible (fixed amount) | visible | visible | visible |
| Withdrawal amounts and payout addresses | visible (fixed amounts) | visible | not involved | visible |
| Pool usage and timing | visible | visible | partial | visible |

The [privacy model](docs/privacy-model.md) documents the automated leak check and the M1 exception.

## Trusted components

Unaudited, hackathon-grade. Details in [`docs/security.md`](docs/security.md).

- **Trusted setup.** Per-circuit zkeys come from two random contributions and a block-hash beacon, on top of
  the PSE perpetual powers of tau (contribution 0080). If every setup participant (here, one machine) kept
  its toxic waste, proofs could be forged. This is a hackathon setup, not a ceremony.
- **Relayer and passport attester.** The relayer is needed for liveness only. The pool has no admin,
  attester, pause or upgrade path. The attester can set passport tiers and write public-settlement records.
- **Fixed amounts** are enforced by the coordinator and relayer, not on chain.
- **RapidSnark** (optional fast prover) is a prebuilt binary pinned by SHA-256. Every proof is re-verified by
  snarkjs before it is submitted.

## Deployments

| Network | Pool | Passport | Asset and rail |
|---|---|---|---|
| HSK mainnet (177) | [`0x177F…c123`](https://hsk.blockscout.com/address/0x177FDb3db55BEeBb82E57D195DedaE8FD876c123) | [`0x0e5f…8A5e`](https://hsk.blockscout.com/address/0x0e5f5977Ffb5D51f7e780dd8B9D8D64053948A5e) | USDC.e via EIP-3009 |
| HSK testnet (133) | `0x6BB40C8486C03BF62F218235f9DFcE333A28886b` | `0x44D87c090Bb1332Be5A639be5CdfB53225Abdf5A` | Organizer USDC via HSP QA or EIP-3009 |

The [deployment manifests](config/deployments/) include full addresses, compiler settings, artifact hashes,
and the separate mock-token smoke deployment. The [runbook](docs/runbook.md#hosted-services-render--supabase-d-7-d-25)
lists the hosted endpoints.

## Settlement evidence

- **HSP on testnet.** The HSP-funded run records the funding order, vault claim, shielded transfer, and public
  deal. [HSP testnet evidence](docs/evidence/e2e-hsp-testnet-2026-11-27-133832074.json)
- **EIP-3009 on mainnet.** The 1 USDC.e shielded deal passed the disclosure check and finalized receipt
  verification. The withdrawal returned 1 USDC.e to the buyer. [Mainnet M1 evidence](docs/evidence/e2e-hsk-mainnet-m1-2026-11-27.json)

See the [HSP integration guide](docs/hsp-integration.md) for the payment sequence and QA access details.

## Run it locally

Requires Node 24, pnpm, Docker, and Foundry (anvil, forge). On a fresh checkout, install
[forge-std v1.9.7](docs/decisions.md#environment) before running the scenario. The proof installer
checks the pinned hashes and uses authenticated `gh` for the release marked private in `config/artifacts.json`.
For a mirror of the same files, pass `--base-url "$ARTIFACTS_URL"` to `proofs install`.

```sh
pnpm install
SUPERCUTS_ARTIFACTS_DIR="$PWD/circuits/build/release" node packaging/supercuts-cli/src/main.ts proofs install
pnpm test:infra:up        # Postgres 16 on port 54329
pnpm e2e:local            # anvil, HSP emulator, relayer, sellers and MCP agents
```

`e2e:local` runs passports, an encrypted negotiation, HSP-emulated funding, a claim, a private transfer, the
seller's fixed-size withdrawals, an auditor disclosure and the privacy leak check, then writes
`docs/evidence/e2e-local-<date>.json`. See the [runbook](docs/runbook.md).

Each shielded transfer spends one input note. The buyer needs a single note large enough for the deal.

## Repository

| Path | What |
|---|---|
| `circuits/` | Groth16 circuits (deposit, transfer, withdraw with change) and the trusted-setup scripts |
| `contracts/evm/` | Shielded pool, deposit vaults and passport (Foundry) |
| `sdk/` | core, store (Postgres), shielded notes, prover, evm, hsp, transport, coordinator |
| `services/` | relayer and demo sellers (Render) |
| `mcp-server/`, `packaging/supercuts-cli/`, `agents/`, `skills/` | MCP tools, CLI, reference agents, agent skill |
| `web/` | landing page and read-only pool explorer (Vercel) |
| `docs/` | architecture, decisions, privacy model, security, runbook, evidence |

## Credits

See the third-party notices in [LICENSE](LICENSE) for the shielded pool, circuits, and deployment tooling.
Supercuts added partial withdrawals with private change, deposit vaults, passports, HSP funding, the encrypted A2A
transport and coordinator, the relayer and sellers, MCP tools, the CLI, selective disclosure, and the web explorer
during the hackathon.

## License

Apache-2.0. See [`LICENSE`](LICENSE).

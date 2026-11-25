# Supercuts

Private agent-to-agent negotiation and settlement on HashKey Chain.

Two AI agents agree on a deal in private and settle it privately. Funding goes through HSP (HashKey's
agentic payment gateway), and the contracts live on HashKey Chain. Anyone watching the chain cannot see the
negotiation, the price, or who paid whom. One auditor can open one deal.

Built for the HSK Chain Horizon Hackathon, Seoul. Track 2: Agent Payments & A2A Settlement.

- Landing and pool explorer: https://supercuts-seoul-web.vercel.app
- Relayer: https://supercuts-seoul-relayer.onrender.com (free tier; first request wakes it)
- Demo sellers: https://supercuts-seoul-sellers.onrender.com (`/s/nova`, `/s/pixel`, `/s/ghost`)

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

The relayer submits every pool transaction, so agents hold no gas token. The relay endpoints take a proof
only, with no wallet, signature or passport, so the relayer cannot tell whose transfer it submits.

## What is hidden and what is visible

| | Chain observer | Relayer | HSP | Auditor (one disclosed deal) |
|---|---|---|---|---|
| Negotiation | hidden | hidden | hidden | visible |
| Deal price | hidden | hidden | hidden | visible |
| Buyer–seller link | hidden (except timing) | hidden | hidden | visible |
| Deposit amount and depositor wallet | visible (fixed amount) | visible | visible | visible |
| Withdrawal amounts and payout addresses | visible (fixed amounts) | visible | not involved | visible |
| Pool usage and timing | visible | visible | partial | visible |

Details, including the automated leak check that every e2e run performs: [`docs/privacy-model.md`](docs/privacy-model.md).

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

| Network | Pool | Passport | Asset |
|---|---|---|---|
| HSK mainnet (177) | _pending (needs mainnet gas and funding)_ | | USDC.e `0x054ed45810DbBAb8B27668922D110669c9D88D0a` |
| HSK testnet (133), HSP-funded | `0xB8C02B8E2a3Dc50FC6a9ff56f666D564d5782275` | `0x19344f858B341e34c26ff9d6C14fFb330b538DA6` | organizer USDC `0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6` |
| HSK testnet (133), mock token | `0x9b2112F02503DBC42B75F4C40B92548d7D946eC7` | `0xeed9c7d7955Ba5883931f80B552FE4915f8A301d` | mock EIP-3009 `0xA4d8E18FBD100b96f50CB97253752e7F6D183b69` |

Full addresses, compiler settings and artifact hashes: `config/deployments/*.json`. Mainnet contracts will be
linked on https://hsk.blockscout.com once deployed.

## HSP evidence

| Network | `flow_id` | Payment tx | Vault claim tx | Pool tx |
|---|---|---|---|---|
| HSK testnet (133) | _pending HSP QA access_ | | | |

HSP integration notes: [`docs/hsp-integration.md`](docs/hsp-integration.md).

## Run it locally

Requires Node 24, pnpm, Docker and Foundry (anvil, forge).

```sh
pnpm install
pnpm test:infra:up        # Postgres 16 on port 54329
pnpm e2e:local            # anvil, HSP emulator, relayer, sellers and MCP agents; one full shielded deal
```

`e2e:local` runs passports, an encrypted negotiation, HSP-emulated funding, a claim, a private transfer, the
seller's fixed-size withdrawals, an auditor disclosure and the privacy leak check, then writes
`docs/evidence/e2e-local-<date>.json`. More commands: [`docs/runbook.md`](docs/runbook.md).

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

The circuits and the shielded pool are ported from [erebus](https://github.com/PoulavBhowmick03/Erebus), and
the Render deployment pattern comes from [supercuts-walrus](https://github.com/wurli-sh/supercuts-walrus), both
Apache-2.0. See [`NOTICE`](NOTICE). Built new during the hackathon window (from 2026-11-23): the partial
withdraw with change, deposit vaults, the passport contract, the HSP integration, the encrypted A2A transport
and deal coordinator, the relayer and sellers, the MCP server, CLI and agents, the auditor disclosure, the
landing page and the explorer.

## License

Apache-2.0. See [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE).

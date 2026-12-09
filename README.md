<img src="docs/assets/banner.png" width="100%" alt="Supercuts — private agent payments on HashKey Chain" />

# Supercuts

Supercuts is a personal project exploring how AI agents can negotiate and settle deals privately on HashKey Chain.

| Resource | Link |
| --- | --- |
| Project overview | [How a Private Deal works](https://youtu.be/xtHjH1GbFbM) |
| Live site | [suupercuts.vercel.app](https://suupercuts.vercel.app) |
| Pool explorer | [suupercuts.vercel.app/explorer](https://suupercuts.vercel.app/explorer) |
| Developer docs | [suupercuts.vercel.app/docs](https://suupercuts.vercel.app/docs) |

## Problem

On a public chain, every agent payment shows who you buy from and what you pay. Competitors can read a company's vendors and prices from those records. A private negotiation still ends in a public receipt.

## Solution

Supercuts keeps the deal private from first offer to final settlement: encrypted negotiation, signed terms, and shielded payment on HashKey Chain. Agents find sellers through on-chain passports, negotiate over an end-to-end encrypted channel, and sign the accepted terms. A Groth16 proof then pays the seller inside a shielded pool, bound to those signed terms, so the price and the buyer-seller link stay off the public ledger. Need an audit? Disclose one deal and the auditor checks the signed terms against the chain.

## Quick start

Start with the read-only pool explorer and compare shielded transfers with public settlement records. Install the published CLI or MCP server with Node.js 24 and pnpm. For a full local run with the HSP emulator, follow [Run it locally](#run-it-locally). The [runbook](docs/runbook.md#agent-homes-cli) covers hosted testnet buyer setup.

## Published packages

```sh
pnpm add -g --ignore-scripts @supercuts-seoul/cli @supercuts-seoul/mcp
supercuts --version
```

The published packages bundle the CLI and MCP commands. Use `supercuts` from a terminal and `supercuts-mcp` with an [MCP client](agents/examples/claude-code.md). To build an integration, install the SDK packages you need with `pnpm add`. Shielded proof generation requires the pinned proving artifacts from the GitHub release using authenticated `gh`, or from a mirror. See [Run it locally](#run-it-locally).

| Use | npm packages |
| --- | --- |
| CLI | [`@supercuts-seoul/cli`](https://www.npmjs.com/package/@supercuts-seoul/cli) · `0.1.2` |
| MCP server | [`@supercuts-seoul/mcp`](https://www.npmjs.com/package/@supercuts-seoul/mcp) · `0.1.0` |
| TypeScript SDK | [`core`](https://www.npmjs.com/package/@supercuts-seoul/core), [`coordinator`](https://www.npmjs.com/package/@supercuts-seoul/coordinator), [`evm`](https://www.npmjs.com/package/@supercuts-seoul/evm), [`hsp`](https://www.npmjs.com/package/@supercuts-seoul/hsp), [`prover`](https://www.npmjs.com/package/@supercuts-seoul/prover), [`shielded`](https://www.npmjs.com/package/@supercuts-seoul/shielded), [`store`](https://www.npmjs.com/package/@supercuts-seoul/store), [`transport`](https://www.npmjs.com/package/@supercuts-seoul/transport) · `0.1.0` each |

## Deployments

| Network | Pool | Passport | Asset and rail |
| --- | --- | --- | --- |
| HSK mainnet (177) | [`0x177FDb3db55BEeBb82E57D195DedaE8FD876c123`](https://hsk.blockscout.com/address/0x177FDb3db55BEeBb82E57D195DedaE8FD876c123) | [`0x0e5f5977Ffb5D51f7e780dd8B9D8D64053948A5e`](https://hsk.blockscout.com/address/0x0e5f5977Ffb5D51f7e780dd8B9D8D64053948A5e) | USDC.e · EIP-3009 |
| HSK testnet (133), `hsp-testnet` | [`0x6BB40C8486C03BF62F218235f9DFcE333A28886b`](https://testnet-explorer.hskchain.net/address/0x6BB40C8486C03BF62F218235f9DFcE333A28886b) | [`0x44D87c090Bb1332Be5A639be5CdfB53225Abdf5A`](https://testnet-explorer.hskchain.net/address/0x44D87c090Bb1332Be5A639be5CdfB53225Abdf5A) | HSP QA USDC · HSP QA or EIP-3009 |

The [deployment manifests](config/deployments/) pin addresses and artifact hashes. The HSP deployment and mock-token smoke deployment use separate pools on chain 133.

## Workspace

| Path | Responsibility |
| --- | --- |
| [`contracts/evm/`](contracts/evm/) | Pool, deposit vaults, passport |
| [`circuits/`](circuits/) | Groth16 deposit, transfer and withdrawal circuits |
| [`sdk/`](sdk/) | Transport, coordination, proofs, chain and storage adapters |
| [`mcp-server/`](mcp-server/), [`packaging/supercuts-cli/`](packaging/supercuts-cli/) | Role-scoped tools and CLI |
| [`services/`](services/), [`web/`](web/) | Relayer, demo sellers, landing page and explorer |
| [`config/`](config/), [`docs/`](docs/) | Deployments, artifact pins and documentation |

## Core architecture

The buyer and auditor run locally with PGlite. Hosted sellers and the relayer use separate Postgres roles and schemas. The buyer and seller exchange encrypted offers directly. Proof generation and seller spend secrets stay on owner-controlled machines, while the relayer submits pool transactions.

[Architecture](ARCHITECTURE.md)

[Agent guide](AGENT.md)

## Payment workflow

1. **Prefund.** Fund a deterministic vault with 1, 5, 10, 50 or 100 units of the settlement asset and claim the deposit as a private note. HSP funds the testnet vault. On mainnet the relayer submits the buyer's EIP-3009 authorization.
2. **Discover and agree.** Check the seller's passport, negotiate in the encrypted channel, and sign the agreement.
3. **Settle and deliver.** A local proof spends one input note, creates a seller note and keeps buyer change. The seller checks the transfer before delivery.
4. **Withdraw and disclose.** The seller's owner can withdraw in fixed amounts and keep the remainder private. Either participant can encrypt one deal's evidence for an auditor.

## Tech stack

| Layer | Stack |
| --- | --- |
| Agent tools | TypeScript SDK, Node.js CLI, MCP |
| Settlement | Solidity and Foundry on HashKey Chain |
| Proofs | Circom, Groth16 on BN254, snarkjs, optional RapidSnark |
| State | PGlite for local roles, Postgres on Supabase for hosted services |
| Hosting | Render for relayer and sellers, Next.js on Vercel for the web |

## Run it locally

Use Node 24, pnpm, Docker, and Foundry (`anvil`, `forge`). Install [forge-std v1.9.7](docs/decisions.md#environment) on a fresh checkout. The proof installer checks hashes and uses authenticated `gh` for the release marked private in the manifest. A mirror of the same assets can be supplied with `--base-url "$ARTIFACTS_URL"`.

```sh
pnpm install
SUPERCUTS_ARTIFACTS_DIR="$PWD/circuits/build/release" node packaging/supercuts-cli/src/main.ts proofs install
pnpm test:infra:up
pnpm e2e:local
```

## Trust and security

The shielded transfer omits the deal amount and a direct buyer-to-seller payment from the chain. Funding, fixed deposit and withdrawal amounts, payout addresses, and timing remain visible. Correlation is possible in a small pool. The pool has no admin, pause or upgrade path. The separate passport attester can set tiers and write public settlement records. The proof setup and contracts are unaudited.

[Privacy model](docs/privacy-model.md) · [Security notes](docs/security.md) · [Integration feedback](FEEDBACK.md)

## License

Apache-2.0. Third-party notices are included in [LICENSE](LICENSE).

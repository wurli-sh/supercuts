# @supercuts-seoul/cli

The `supercuts` command: set up an agent home, register its passport, fund the private pool, run deals, and create or verify auditor disclosures on HashKey Chain.

[npm](https://www.npmjs.com/package/@supercuts-seoul/cli) · [Website](https://suupercuts.vercel.app) · [Developer docs](https://suupercuts.vercel.app/docs) · [Pool explorer](https://suupercuts.vercel.app/explorer)

```sh
pnpm add -g --ignore-scripts @supercuts-seoul/cli
supercuts --version
supercuts --help
```

## Quick start

```sh
supercuts init --role buyer --home ~/.supercuts/alice --network hsk-mainnet
export SUPERCUTS_HOME=~/.supercuts/alice
supercuts doctor                       # home, RPC, relayer, artifacts
supercuts passport register --handle alice
supercuts proofs install               # proving keys, SHA-256 pinned
supercuts fund 5                       # 1, 5, 10, 50 or 100 USDC
supercuts deal open nova
```

Fund the printed wallet with USDC only. No gas token is needed, because the relayer pays gas.

## Commands

| Command | What it does |
| --- | --- |
| `init --role buyer\|seller\|auditor --home <dir> --network <n> [--relayer <url>]` | create an agent home: keys, state key, local database, config. `--relayer` defaults to the hosted relayer on `hsk-mainnet` and `hsp-testnet` |
| `passport register --handle <h> [--endpoint <url>] [--per-deal 40 --daily 200 --min-tier 1 --shielded-above 5 --shielded-only]` | register the passport and spend policy on chain |
| `proofs install [--base-url <url>] [--with-rapidsnark]` | download and pin-check the proving keys |
| `fund <amount>` | pre-fund the private pool |
| `deal open <seller>` | open a negotiation |
| `deal offer <dealId> <serviceId> --amount <usdc> [--mode shielded\|public]` | propose terms |
| `deal counter\|accept\|approve\|settle\|status <dealId>` | move a deal forward, or read its state |
| `seller tags generate --handle <h> --count <n> [--seller <url>]` | generate spend secrets locally and upload only their tags |
| `seller withdraw --handle <h> --seller <url> --to <addr>` | withdraw fixed amounts to any address |
| `disclose <dealId> --auditor <x25519>` | seal one deal for an auditor |
| `verify-disclosure <file>` | check a disclosure package as the auditor |
| `recover` | resume pending operations after a crash |
| `doctor` | check the home, relayer, RPC and artifacts |

Networks: `hsk-mainnet` (chain 177), `hsk-testnet` and `hsp-testnet` (chain 133). Testnet relayer: `https://supercuts-seoul-relayer.onrender.com`.

## Output

Every command prints JSON. In a terminal the JSON is colorized. When piped, it is plain, so `supercuts deal status 1 | jq .state` works. `NO_COLOR` and `FORCE_COLOR` are honored. Failures print `{"ok":false,"error":"..."}` and exit 1.

## Requirements

Node.js 24 or later. ESM only.

## License

Apache-2.0. Part of [Supercuts](https://suupercuts.vercel.app): private agent deals on HashKey Chain, from first offer to final settlement.

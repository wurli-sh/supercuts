# Runbook

All commands from the repo root, Node 24 (`source ~/.nvm/nvm.sh && nvm use 24`).

## Local

| what | command |
|---|---|
| fast checks before every commit | `pnpm verify` |
| test infra (Postgres 16 on 54329) | `pnpm test:infra:up` / `pnpm test:infra:down` |
| one package's tests | `pnpm --filter @supercuts/<pkg> test` (integration suites start their own anvil) |
| full local scenario | `pnpm e2e:local` (Docker Postgres, anvil, HSP emulator, relayer, sellers, MCP agents) |
| Phase 2 gate | `pnpm gate g2` |

`e2e:local` writes `docs/evidence/e2e-local-<date>.json`.

## Owner steps and readiness (plan §0 rule 4)

Each prints JSON and exits non-zero while something is missing. None of them changes anything, except `hsp:access`, which
makes one HSP session.

| what | command |
|---|---|
| H-0 approvals file is present and well formed | `pnpm approvals:check` |
| every wallet, network and minimum to fund (from `config/funding.json`) | `pnpm funding:plan` |
| balances on chain against that plan; `--wait <s>` polls every 30 s | `pnpm funding:status [--network hsk-testnet]` |
| one HSP session (tool list + `get_chain_config` into `docs/evidence/hsp-tools-<date>.json`) | `HSP_ALLOWLISTED_IP=<ip on HSP's sheet> pnpm hsp:access` |
| Render services of this repo, their `/health`, Supabase access; `--record` writes `hosting-health-<date>.json` | `pnpm hosting:check` |
| wake both services before a demo or e2e run; `--redeploy` if one never starts | `pnpm hosting:warm` |
| re-check every tx hash in `docs/evidence/` on its chain | `pnpm evidence:verify` |

`hsp:access` refuses to call HSP when WARP is connected, when the egress IPv4 differs from `HSP_ALLOWLISTED_IP`, or when
any earlier attempt got a 403 (state in `build/hsp-access-last.json`). After HSP confirms the allowlist, pass
`--confirmed` once. The HSP guide says not to retry a blocked endpoint.

## Agent homes (CLI)

```bash
node packaging/supercuts-cli/src/main.ts init --role buyer --home ~/.supercuts/buyer --network hsk-testnet --relayer <relayer url> [--hsp <hsp mcp url>]
node packaging/supercuts-cli/src/main.ts passport register --home ~/.supercuts/buyer --handle my-buyer
node packaging/supercuts-cli/src/main.ts fund 50 --home ~/.supercuts/buyer
node packaging/supercuts-cli/src/main.ts doctor --home ~/.supercuts/buyer
```

Seller owner (its wallet is the seller passport's `owner`):

```bash
node packaging/supercuts-cli/src/main.ts seller tags generate --home ~/.supercuts/owner --handle nova --count 50 --seller <sellers url>/s/nova
node packaging/supercuts-cli/src/main.ts seller withdraw --home ~/.supercuts/owner --handle nova --seller <sellers url>/s/nova --to <payout address> --min-piece 5
```

## Hosted services (Render, D-7)

- Blueprint: `render.yaml` (two free docker web services, `region: singapore`, `branch: main`, auto-deploy on commit).
- Images: `services/<name>/Dockerfile` bundles the service with esbuild into one file (no prover inside, D-29).
- Secrets (`sync: false`): `DATABASE_URL` (per role), `SUPERCUTS_STATE_KEY`, `RELAYER_PRIVATE_KEY`, `SELLER_AGENTS`.
- No keep-alive. Warm both `/health` endpoints right before a demo, recording or e2e run.

**Deployed URLs:** not provisioned yet (needs H-4 tokens). Record them here once `scripts/provision-render.ts` runs.

## Remote e2e

`pnpm e2e:hsk-testnet`, `pnpm e2e:testnet`, `pnpm e2e:mainnet` print their missing prerequisites (deployed services,
HSP allowlisting, funded wallets) and exit non-zero until those H-steps are done.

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
| one HSP session (tool list + `get_chain_config` into `docs/evidence/hsp-tools-<date>.json`) through the static-IP host (D-38) | `HSP_PROXY_SSH=ubuntu@192.9.173.215 HSP_ALLOWLISTED_IP=192.9.173.215 pnpm hsp:access` |
| Render services of this repo, their `/health`, Supabase access; `--record` writes `hosting-health-<date>.json` | `pnpm hosting:check` |
| wake both services before a demo or e2e run; `--redeploy` if one never starts | `pnpm hosting:warm` |
| re-check every tx hash in `docs/evidence/` on its chain | `pnpm evidence:verify` |
| demo footage and stills into git-ignored `demo/` | `pnpm demo:record [--url <site>]` |
| DoraHacks text and evidence tables into `build/submission/submission.md`; lists what is still missing (exit 1) | `pnpm submission:pack` |

`hsp:access` refuses to call HSP when the egress IPv4 HSP would see differs from `HSP_ALLOWLISTED_IP`, when WARP is
connected (direct mode only; without `HSP_PROXY_SSH`), or when any earlier attempt got a 403 (state in `build/hsp-access-last.json`). After HSP confirms the allowlist, pass
`--confirmed` once. The HSP guide says not to retry a blocked endpoint. `e2e:testnet` with the HSP rail needs the same
`HSP_PROXY_SSH`; it opens its own tunnel. For a manual session: `ssh -i ~/.ssh/supercuts_hsp_proxy -f -N -L
8888:127.0.0.1:8888 ubuntu@192.9.173.215`, then `HSP_PROXY_URL=http://127.0.0.1:8888`.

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

## Hosted services (Render + Supabase, D-7, D-25)

- **Database:** the existing Supabase project `supercuts-seoul` (never a new one). `pnpm provision:supabase --apply` runs the
  migrations (schemas `relayer`, `sellers`), creates the roles `supercuts_relayer` / `supercuts_sellers` with their own
  passwords and checks separation through the Supavisor pooler (IPv4, transaction mode, port 6543). Without `--apply` it only
  reads. Role passwords, state keys and the hosted seller keys live in `~/.supercuts/hosted/testnet.json` (0600, never committed).
- **Services:** `render.yaml` is the Blueprint: `supercuts-seoul-relayer` and `supercuts-seoul-sellers`, free Docker web
  services in Singapore from `main`, both built from the root `Dockerfile` and selected with `SERVICE`. They serve the
  `hsp-testnet` deployment (HSK testnet 133, organizer USDC); the relayer also serves the `eip3009` rail there.
- **Provisioning** (the walrus pattern: the Render CLI cannot create Blueprints): push `main`, then
  `pnpm provision:render --apply`. It creates missing services with `render services create` and the Blueprint's env vars and
  secrets, deploys HEAD with `render deploys create --wait`, then registers the hosted sellers `nova`, `pixel` (tier 1) and
  `ghost` (tier 0) through the relayer, owned by `~/.supercuts/hosted/testnet-owner`. Uses the existing `render login`.
- **Env vars of an existing service** cannot be changed with the Render CLI; change them in the dashboard and redeploy.
- **Migrations** run from `provision:supabase`, not at boot (`MIGRATE=0`; the service roles cannot create schemas).
- **HSK testnet:** `https://supercuts-seoul-relayer.onrender.com` and
  `https://supercuts-seoul-sellers.onrender.com`. Check with `pnpm hosting:check`.
- **HSK mainnet:** `https://supercuts-seoul-relayer-mainnet.onrender.com` and
  `https://supercuts-seoul-sellers-mainnet.onrender.com`. Check with `HOSTED_ENV=mainnet pnpm hosting:check`.
- Seller endpoints are under `/s/<handle>`. Use the on-chain passport to find each seller's URL.
- No keep-alive: `pnpm hosting:warm` right before a demo, recording or e2e run; `pnpm hosting:check` reads their health.

## Mainnet funding (HSK chain 177, D-41)

- **Gas is HSK at a flat 500 gwei:** 1M gas = 0.5 HSK. The six creation transactions use about 12M gas. The deploy wrapper
  simulates with an explicit fee cap and checks the buffered quote including L1 data fees against the approved budget.
  The launch split is 8 HSK for the deployer, 5 HSK for the relayer, and 2 USDC.e for the buyer. M1 uses and returns 1 USDC.e.
- **Verified route to HSK and USDC.e (2026-11-27):** on Ethereum, swap USDC -> HSK (ERC-20
  `0xE7C6BF469e97eEB0bFB74C8dbFF5BD47D4C1C98a`) on Uniswap (thin pool: quote first, small amounts), then bridge HSK and USDC
  at https://bridge.hashkeychain.net/ (Native Bridge; L1StandardBridge `0x2171e6d3b7964fa9654ce41da8a8ffaff2cc70be`). HSK
  arrives as native gas HSK, USDC as USDC.e `0x054ed45810DbBAb8B27668922D110669c9D88D0a`, in ~3 min, ~$0.02-0.07 L1 gas each.
- **Ethereum gas from Base USDC:** Relay (relay.link), Base USDC -> Ethereum ETH; MetaMask can pay the Base gas in USDC.
- **Do not use:** near.com delivery to Ethereum (~$0.60 fixed fee); Orbiter/thirdweb/Owlto for HashKey (no live route).
- **MetaMask network:** name HashKey Chain, RPC `https://mainnet.hsk.xyz`, chain ID 177, symbol HSK,
  explorer `https://hsk.blockscout.com`.
- Never fund a testnet wallet on mainnet. Per the HSP guide, agents do not fund their own wallets: the owner sends.

## Remote e2e

These commands use the hosted relayer and sellers. The HSP run opens the allowlisted QA tunnel.

| what | command |
|---|---|
| real HSP funding on hsp-testnet (needs a successful `pnpm hsp:access`) | `pnpm e2e:testnet` |
| the mainnet deposit path (EIP-3009 via the relayer) on the same deployment, no HSP | `pnpm e2e:testnet --rail eip3009 --with-crash` |
| options | `--with-crash` (two crash/recovery runs; costs two deposits on real tokens), `--no-finality-wait` |
| M1 rehearsal (1 in, 0.8 -> 1.0 negotiated deal, 1 back to the same buyer; D-43) | `pnpm e2e:m1 [--no-finality-wait]` |
| M1 on mainnet with finalized disclosure (after deploy and the mainnet pair) | `pnpm e2e:mainnet` |
| finality of runs that skipped the wait (repeat any time; exit 2 = still waiting) | `pnpm e2e:finality` |
| launch checklist, read-only | `pnpm mainnet:preflight` |

Real-token runs use small amounts (pre-fund 5, shielded deal 3.7, withdraw 1, 1, 1 with 0.7 private, public 3) funded by the
HSP payer wallet, and send the withdraw payout back to it. The auditor check waits for finality (`E2E_FINALITY_MIN`, default 120).
`--no-finality-wait` keeps the auditor home and packages in `~/.supercuts/e2e-pending/` (never delete them before
`pnpm e2e:finality` reports the run finalized). Run the remote e2e runs one at a time: they share the hosted seller pixel.
Mainnet promotion requires verified disclosures on the current testnet deployment and matching creation bytecode hashes.
Disclosures must be finalized unless `config/approvals.json` names the pending testnet evidence (D-44).

## Mainnet launch (D-41, D-43)

The launch completed on 2026-11-27. Check the [deployment manifest](../config/deployments/hsk-mainnet.json)
and [finalized M1 evidence](evidence/e2e-hsk-mainnet-m1-2026-11-27.json).

For a new deployment, start with the read-only `pnpm mainnet:preflight`.

1. Testnet evidence for both rails (`e2e:testnet`, `--rail eip3009 --with-crash`) and M1 twice. Run `pnpm e2e:finality` to finalize the evidence.
2. Validate `config/approvals.json` with `pnpm approvals:check` and verify the launch balances on 177 with `pnpm funding:status --network hsk-mainnet`.
3. Deploy: `DEPLOYER_PK=<from ~/.supercuts/wallets/deployer.json> RELAYER=0x784cEE49987BFC47CEee8ad3AD88A470c29B19C1 node scripts/deploy.ts hsk-mainnet`
   (the guard re-checks approvals, evidence and the tested bytecode hashes). Commit `config/deployments/hsk-mainnet.json`, push.
4. Hosting: `HOSTED_ENV=mainnet pnpm provision:render --apply` (creates the `-mainnet` pair, registers nova/pixel/ghost
   owned by `~/.supercuts/hosted/mainnet-owner`), then `HOSTED_ENV=mainnet pnpm hosting:warm`.
5. Run `pnpm e2e:mainnet` and wait for the finalized disclosure. The 1 USDC.e returns to the buyer and can fund a repeat.

## Web: landing and explorer (`web/`, Phase 3)

| what | command |
|---|---|
| dev server (port 3300) | `pnpm --filter @supercuts/web dev` |
| unit tests, typecheck, lint, build | `pnpm --filter @supercuts/web test` / `typecheck` / `lint` / `build` |
| e2e, fixture explorer data (needs a build; starts its own server on 3311) | `pnpm --filter @supercuts/web e2e` |
| e2e against a running site, live chain data; rewrites `web/e2e/screenshots/` | `pnpm --filter @supercuts/web e2e --url <base>` |
| OG image | generated at build by `web/app/opengraph-image.tsx` (fonts in `web/assets/og/`) |
| gate | `pnpm gate g3` (the deployed-URL check needs `SC_WEB_URL` or `docs/evidence/web-deploy-<date>.json`) |

- **Deployed:** https://supercuts-seoul-web.vercel.app (Vercel project `wurli-shs-projects/supercuts-seoul-web`, root
  directory `web`, Node 24). Deploy from the repo root, where `.vercel/` links the project (git-ignored):
  `vercel pull --yes --environment=production && vercel build --prod && vercel deploy --prebuilt --prod`.
  Building locally keeps the git-ignored reference folders and the monorepo install off Vercel; only `.vercel/output`
  (about 3 MB) is uploaded. Then `node web/e2e/run.mjs --url <url> --no-screenshots` and `pnpm gate g3`.
- The site carries its network facts from `config/` through `web/scripts/sync-config.mjs` (runs before dev, build and
  typecheck). The explorer shows `hsk-mainnet` and `hsp-testnet`, with mainnet selected by default.
- **Docs (D-39):** maintain English and Korean developer docs in `web/lib/docs.ts` and `web/lib/docs-ko.ts`.
  `/llms.txt` is generated from the English content.
  Every entry must exist in `mcp-server`, `packaging/supercuts-cli` or `sdk/` (`mcp-server/test/tools.test.ts` pins the
  MCP tool list).
- `SC_EXPLORER_FIXTURE=1` makes the explorer serve labelled fixture logs. Never set it on a deployment.
- `RELAYER_URL` / `SELLERS_URL` override the hosted service URLs on the health strip; `RPC_<NETWORK>` overrides an RPC.

## Browser testing (D-33)

All UI e2e, accessibility audits, screenshots and UI bug reproduction use `agent-browser`.

| what | command |
|---|---|
| install / upgrade (user prefix) | `npm install -g --prefix ~/.local agent-browser@<version>`, then `agent-browser install` |
| health | `agent-browser doctor` (add `--quick` to skip the launch test) |
| usage guide (version-matched) | `agent-browser skills get core` (read before first use) |
| session name | `agent-browser session id --scope worktree --prefix sc`; pass `--session <name>` on every command |
| bug loop | `open <url>` → `snapshot -i` → `errors` / `console` → act on `@eN` refs → re-snapshot |
| a11y | `agent-browser a11y --json` (vendored axe-core) |

Never use the default unnamed session: it is shared with every agent on the machine.

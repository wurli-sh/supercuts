# Runbook

All commands from the repo root, Node 24 (`source ~/.nvm/nvm.sh && nvm use 24`).

## Local

| what | command |
|---|---|
| fast checks before every commit | `pnpm verify` |
| test infra (Postgres 16 on 54329) | `pnpm test:infra:up` / `pnpm test:infra:down` |
| one package's tests | `pnpm --filter @supercuts-seoul/<pkg> test` (integration suites start their own anvil) |
| full local scenario | `pnpm e2e:local` (Docker Postgres, anvil, HSP emulator, relayer, sellers, MCP agents) |
| Phase 2 gate | `pnpm gate g2` |

`e2e:local` writes `docs/evidence/e2e-local-<date>.json`.
For a fresh checkout, follow the [local quickstart](../README.md#run-it-locally) to install Foundry's
`forge-std` dependency and stage the pinned proving artifacts under `circuits/build/release/`.

## npm registry access

See the [published package list](../README.md#published-packages) for npm links and end-user installation.

The 10 packages in `scripts/release-check.ts` (`PUBLISHED`) are publishable under the `@supercuts-seoul`
npm org (D-45); every other workspace package stays `"private": true`. Publish only with explicit
authorization for the packages and versions in that release. Use
pnpm for each authorized release and always authenticate to `https://registry.npmjs.org/` with
`NPM_ACCESS_TOKEN` from the environment. Load it from the ignored root `.env` locally or inject it
as a CI secret. Stop if the token is missing or the registry check fails. Use a user-level npm auth
file (or one selected by `NPM_CONFIG_USERCONFIG`) with this literal entry, and keep the token value
out of auth config files, Git and logs.

```ini
//registry.npmjs.org/:_authToken=${NPM_ACCESS_TOKEN}
```

To check the token without publishing, run this from the repo root. The check reports the HTTP
status and exits nonzero if npm does not return an authenticated account.

```bash
node --env-file-if-exists=.env --input-type=module - <<'NODE'
const token = process.env.NPM_ACCESS_TOKEN;
if (!token) throw new Error('NPM_ACCESS_TOKEN is missing');
const response = await fetch('https://registry.npmjs.org/-/whoami', {
  headers: { authorization: `Bearer ${token}` },
  redirect: 'error',
  signal: AbortSignal.timeout(15000),
});
const account = await response.json().catch(() => ({}));
console.log(`npm registry authentication: HTTP ${response.status}`);
if (!response.ok || typeof account?.username !== 'string' || !account.username) process.exitCode = 1;
NODE
```

This checks authentication only. An authorized release also requires package or scope write access
and must meet [npm's publishing authentication requirements](https://docs.npmjs.com/requiring-2fa-for-package-publishing-and-settings-modification/).

### Release procedure

1. Bump `version` in the packages that changed, then run `pnpm verify`. For a release of all 10, also run `pnpm release:check`
   (its "versions free on npm" check fails when some packages keep a published version). Both must pass.
2. Commit the bump to `main`.
3. Publish in dependency order. `prepack` rebuilds `dist/`, and pnpm rewrites `workspace:*` to the exact version:

```bash
set -a; . ./.env; set +a   # NPM_ACCESS_TOKEN
for d in sdk/core sdk/store sdk/shielded sdk/transport sdk/evm sdk/hsp sdk/prover sdk/coordinator mcp-server packaging/supercuts-cli; do
  (cd "$d" && pnpm publish --access public --no-git-checks) || break
done
```

4. Check that each version is live: `npm view @supercuts-seoul/<pkg> dist-tags --prefer-online`. A token publish can
   print "Published" and still land in npm staging, where the version stays hidden. The npm account owner approves it
   with 2FA on npmjs.com under Account Settings → Staged Packages. A staged version number cannot be published again
   (`409 Cannot publish over previously staged version`), so bump to the next patch instead of retrying. On
   2026-12-02, CLI 0.1.1 and 0.1.2 carry the same code; 0.1.1 is deprecated.
5. Smoke-test from the registry with `--prefer-online` (npm caches package lists):
   `npx -y --prefer-online @supercuts-seoul/cli --version`, then
   `npx -y @supercuts-seoul/cli init --role auditor --network hsk-mainnet --home <home>` and `... doctor --home <home>`.

## Owner steps and readiness (plan §0 rule 4)

The checks report their results as JSON. `hsp:access` opens one HSP session. `hosting:warm --redeploy`
can trigger a deployment. Recording and packaging commands write local artifacts.

| what | command |
|---|---|
| H-0 approvals file is present and well formed | `pnpm approvals:check` |
| every wallet, network and minimum to fund (from `config/funding.json`) | `pnpm funding:plan` |
| balances on chain against that plan; `--wait <s>` polls every 30 s | `pnpm funding:status [--network hsk-testnet]` |
| one HSP session (tool list + `get_chain_config` into `docs/evidence/hsp-tools-<date>.json`) through the static-IP host (D-38) | `HSP_PROXY_SSH=ubuntu@192.9.173.215 HSP_ALLOWLISTED_IP=192.9.173.215 pnpm hsp:access` |
| report the repo's Render services, their `/health`, and Supabase access. `--record` saves `hosting-health-<date>.json` on testnet or `hosting-health-mainnet-<date>.json` on mainnet when both services are healthy | `pnpm hosting:check` |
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

Use the published [CLI](https://www.npmjs.com/package/@supercuts-seoul/cli) with Node.js 24 and pnpm, or run `node packaging/supercuts-cli/src/main.ts` in place of `supercuts` from a source checkout.

```bash
pnpm add -g --ignore-scripts @supercuts-seoul/cli
supercuts init --role buyer --home ~/.supercuts/buyer-testnet \
  --network hsp-testnet --relayer https://supercuts-seoul-relayer.onrender.com --rail eip3009
supercuts passport register --home ~/.supercuts/buyer-testnet --handle my-buyer
supercuts doctor --home ~/.supercuts/buyer-testnet
```

Use a unique handle when registering. The buyer starts at tier 0. Ask the passport attester for tier 1
before trading with the hosted demo sellers. Have the owner fund the buyer with organizer USDC before
running `supercuts fund 5 --home ~/.supercuts/buyer-testnet`.
For HSP funding, use `--rail hsp --hsp https://mcp-qa.hashkeymerchant.com/` at initialization and keep the allowlisted
tunnel open with `HSP_PROXY_URL` set in the CLI or MCP process environment.

Seller owner (its wallet is the seller passport's `owner`):

```bash
supercuts seller tags generate --home ~/.supercuts/owner --handle nova --count 50 --seller <sellers url>/s/nova
supercuts seller withdraw --home ~/.supercuts/owner --handle nova --seller <sellers url>/s/nova --to <payout address> --min-piece 5
```

## Hosted services (Render + Supabase, D-7, D-25)

- **Database:** the existing Supabase project `supercuts-seoul` (never a new one). `pnpm provision:supabase --apply` runs the
  migrations (schemas `relayer`, `sellers`), creates the roles `supercuts_relayer` / `supercuts_sellers` with their own
  passwords and checks separation through the Supavisor pooler (IPv4, transaction mode, port 6543). Without `--apply` it only
  reads. Role passwords, state keys and the hosted seller keys live in `~/.supercuts/hosted/testnet.json` (0600, never committed).
- **Services:** `render.yaml` defines two pairs of free Docker web services in Singapore. Each builds from `main` using
  the root `Dockerfile` and selects its entry point with `SERVICE`. The unsuffixed pair serves `hsp-testnet`
  (HSK testnet 133, organizer USDC) with both rails. The `-mainnet` pair serves `hsk-mainnet` using EIP-3009.
- **Provisioning:** push `main`, then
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

The standard real-token testnet runs use the HSP payer wallet (pre-fund 5, shielded deal 3.7, withdraw 1, 1, 1 with
0.7 private, public 3). The withdrawals go back to that payer. M1 pre-funds and returns 1 to its buyer.
The auditor check waits for finality (`E2E_FINALITY_MIN`, default 120 minutes).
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

## Demo setup

The project operator runs `node scripts/demo-setup.ts` to prepare the agent homes and buyer MCP config under
`~/.supercuts/demo/` and upload seller spend tags. It needs the hosted seller owner's home and the same
`circuits/build/release/` artifacts as the local scenario.

| Demo | Command | What it changes |
|---|---|---|
| Testnet, EIP-3009 | `node scripts/demo-setup.ts --network hsp-testnet` | Registers a buyer and moves 51 testnet USDC from the configured HSP payer by default. |
| Testnet, HSP | `node scripts/demo-setup.ts --network hsp-testnet --rail hsp` | Uses the same setup and configures the buyer's deposits to use HSP. Keep the SSH tunnel open for the MCP session. Use `--hsp-proxy` if its local address differs from `http://127.0.0.1:18888`. |
| Mainnet, EIP-3009 | `node scripts/demo-setup.ts --network hsk-mainnet` | Reuses the existing M1 buyer home and uploads fresh tags for `pixel` by default. Setup sends no funds. |

## Web: landing and explorer (`web/`, Phase 3)

| what | command |
|---|---|
| dev server (port 3300) | `pnpm --filter @supercuts-seoul/web dev` |
| unit tests, typecheck, lint, build | `pnpm --filter @supercuts-seoul/web test` / `typecheck` / `lint` / `build` |
| e2e, fixture explorer data (needs a build; starts its own server on 3311) | `pnpm --filter @supercuts-seoul/web e2e` |
| e2e against a running site, live chain data; rewrites `web/e2e/screenshots/` | `pnpm --filter @supercuts-seoul/web e2e --url <base>` |
| OG image | generated at build by `web/app/opengraph-image.tsx` (fonts in `web/assets/og/`) |
| gate | `pnpm gate g3` (the deployed-URL check needs `SC_WEB_URL` or `docs/evidence/web-deploy-<date>.json`) |

- **Deployed:** https://suupercuts.vercel.app (Vercel project `wurli-shs-projects/supercuts-seoul-web`, root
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
- `RELAYER_URL` / `SELLERS_URL` override testnet URLs on the health strip. Use `RELAYER_URL_MAINNET` /
  `SELLERS_URL_MAINNET` for mainnet. RPC overrides use uppercase network IDs with underscores, such as `RPC_HSK_MAINNET`.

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

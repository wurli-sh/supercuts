# Decisions and resolved unknowns

Each entry has its source. Entries marked **OPEN** are not resolved yet.

## Environment

- **Node 24.18.0 (nvm) now used**, per D-4; `.nvmrc` = 24, root `engines.node >= 24`. Run `source ~/.nvm/nvm.sh && nvm use 24`.
  pnpm `11.5.1` (root `packageManager`), `circom 2.2.3`, `forge 1.7.1-monad-v1.0.0`, `bun 1.4.2`.
- **pnpm spawned from node works on Node 24** (it failed on Node 20 under corepack: `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING`).
  Node 24 also changed `node --test <dir>`; tests now use `node --test scripts/*.test.mjs`.
- **bun still hangs on snarkjs** (re-tested, 60 s timeout). That is a bun/ffjavascript worker issue, not Node-version related. Prover
  scripts and `scripts/p1-local-check.mjs` run on node; `deploy.ts` / `check-deployment.ts` (no snarkjs) run under bun.
- **`evm_version = "paris"`** in `contracts/evm/foundry.toml` until the HSK node is smoke-tested (P1.5 step 4.1).
- **forge-std is fetched, not vendored in git**: `contracts/evm/lib/` is git-ignored. Fetch with
  `curl -sL https://github.com/foundry-rs/forge-std/archive/refs/tags/v1.9.7.tar.gz | tar xz -C contracts/evm/lib && mv contracts/evm/lib/forge-std-1.9.7 contracts/evm/lib/forge-std`.
  OpenZeppelin `5.4.0` comes from pnpm.

## U-5 (re-measured, HSK RPC)
`https://mainnet.hsk.xyz` answers `eth_chainId = 0xb1` (177) and `https://testnet.hsk.xyz` answers `0x85` (133), 2026-11-23.
The finalized/safe lag measurement from the plan is not re-run yet (**OPEN**, needs the P1.0 pass).

## U-7 (circuit sizes, proving cost; Node 20, this laptop, 20 cores, snarkjs 0.7.6)

| circuit | constraints | public inputs | zkey | wasm | snarkjs prove+verify | peak RSS |
|---|---|---|---|---|---|---|
| deposit | 2,327 | 6 | 1.1 MB | 2.9 MB | 0.85 s | 0.41 GB |
| transfer | 50,343 | 11 | 23 MB | 5.7 MB | 3.0 s | 1.8 GB |
| withdraw | 16,089 | 9 | 6.7 MB | 4.0 MB | 1.4 s | 0.93 GB |

Total artifact download for proving: about 43 MB (3 wasm + 3 zkey, plus vkeys). Source: `circuits/build/benchmarks/*.json`,
`config/artifacts.json`. The plan's ~290k constraints / ~7 s estimate was for a different circuit set; ours is smaller.
RapidSnark numbers are **OPEN** (see below).

## U-8 (powers of tau)
- The Hermez bucket named in the snarkjs README (`storage.googleapis.com/zkevm/ptau/...`) returns
  `403 AccessDenied` for anonymous callers (2026-11-23), so the planned file is unavailable.
- Used the PSE perpetual powers of tau, contribution 0080 (phase-2 prepared):
  `https://pse-trusted-setup-ppot.s3.eu-central-1.amazonaws.com/pot28_0080/ppot_0080_17.ptau`
  (power 17 = log2(50,343) + 1 rounded up). Source: PSE `perpetualpowersoftau` README.
- **PSE publishes no per-file hash.** The BLAKE2b-512 below was recorded on first download (trust on first use),
  then pinned in `circuits/scripts/setup.mjs`:
  `3010cec42bdd1583bb4477dfa1b11853a67e8611feaa39cd7b3311a353b3e1d8b3f318509d75208078dc6887500b61f3f46bc72c61abbb624bec3bad5ef16012`.
  `snarkjs powersoftau verify` result: **passed** (addendum below). The per-circuit zkeys are verified against r1cs + ptau
  (`zKey.verifyFromR1cs`) in `setup.mjs`.
- Setup done 2026-11-23: two contributions per circuit (entropy from `crypto.randomBytes(64)`, never written), then a
  beacon from HSK mainnet block 30549481 (`0x67c193a1…5003e5`, chosen after the contributions). Evidence:
  `docs/evidence/setup-2026-11-23.json`. This is a hackathon setup, not a ceremony (D-20).

## RapidSnark (D-9) — RESOLVED 2026-11-23
iden3 publishes prebuilt `v0.0.4` zips (tag commit `74dd3911e48f1a18605977bf2a12adb38222fd9c`) but no checksum. The owner approved pinning
the first download (trust on first use). Pinned in `config/artifacts.json` (zip + binary SHA-256, linux-x64). The supercuts-walrus tree has
only an unbuilt source checkout, so it could not be reused. `prove-all --prover=both` passes and public signals match.
Measured (Node 24): transfer snarkjs 3.3 s vs RapidSnark 0.68 s; withdraw 1.4 s vs 0.27 s; deposit 1.2 s vs 0.15 s.

## Circuit change (D-24, the only allowed one)
`withdraw.circom` takes 9 public inputs (`chainId, contractAddress, verifierVersion, asset, root, noteNullifier, recipient,
amount, changeCommitment`) and the private inputs `noteAmount, changeAmount, changeSpendSecret, changeSalt`, with the
constraints listed in P1.1. `deposit.circom` and `transfer.circom` are unchanged apart from the license header.

## Contract deviations from the plan text
- `DepositVault.release()` does nothing if the vault balance is 0 (it does not revert); `claimDeposit` reverts earlier with
  `vault underfunded` in that case.
- `claimDeposit` runs the Groth16 verification before it deploys the clone, so a bad proof costs no clone deploy.
- `claimDeposit` reverts `inexact claim` if the pool's balance rises by less than `amount` (fee-on-transfer assets).
- `SupercutsPassport.checkDeal` reason codes 0–10 are in the contract NatSpec and `docs/architecture.md`.
  `dailyLimit` caps a single deal on chain; cumulative daily usage is tracked off chain.
- `recordPublicSettlement` is a silent no-op on a repeated `paymentRef` (idempotent), not a revert.

## Not resolved here (need H-1 / H-2 / H-3 / H-0)
U-1, U-2, U-3, U-4, U-6, U-9, U-10 (all need HSP access and a funded payer), the `hsk-testnet` and `hsp-testnet`
deployments, and the HSK mainnet deploy. See the status section in `docs/architecture.md` and the final report.

## Addendum: ptau verification (2026-11-23)
`node circuits/node_modules/snarkjs/build/cli.cjs powersoftau verify circuits/build/ppot_0080_17.ptau` was started on Node 24 and had
produced no output after 25+ minutes; that run was stopped. **RESOLVED 2026-11-25: PASSED.** A full re-run (snarkjs 0.7.6, Node 24.18)
finished with "Powers of Tau Ok!" and exit 0 after 6136 s (1 h 42 min): it recomputed the initial challenge hash over the power-28
sections, validated all 62 contribution records in the file (the last, #62, is the random beacon), and checked the powers and Lagrange
sections up to power 17. The file on disk still matched the pinned BLAKE2b. Evidence: `docs/evidence/ptau-verify-2026-11-25.json`.

## hsk-testnet smoke (P1.5.4), 2026-11-23 — PASSED
- Funding: the owner approved moving HSK from their existing testnet wallet (`0x60f8…959B`, keystore from the earlier project) to the new
  deployer `0x3e5be6F8358D7226d10B1c0048D01A99cB40C33A` (0.05 HSK) and relayer `0x784cEE49987BFC47CEee8ad3AD88A470c29B19C1` (0.03 HSK).
  The thirdweb faucet needs a paid plan; HashKey's own faucet redirects to `faucet.hskchain.net/faucet` (not used).
- Deployment: `config/deployments/hsk-testnet.json` (mock EIP-3009 token, `evm_version = paris`). The BN254 pairing precompile and EIP-1167
  CREATE2 clones work on the HSK node. `check-deployment.ts hsk-testnet`: all checks pass.
- Run: real EIP-3009 vault funding (third party submits), `claimDeposit`, `transferPrivate`, partial `withdraw`: all succeeded with real
  proofs. Evidence `docs/evidence/p1-hsk-testnet-2026-11-23.json`. Gas used: claim 1.19M, transfer 1.79M, withdraw 1.13M.
- Block time ~2 s. **`eth_getLogs` range limit: 1,000 blocks works, 10,000 fails** ("Invalid parameters"); the tree sync must page in
  ranges of at most 1,000 blocks (exact limit between 1,000 and 10,000 not probed).
- Key handling: `DEPLOYER_PK` is read from the environment by `Deploy.s.sol`, never passed on the command line.

## Phase 1 audit patches (2026-11-23)
1. `SupercutsPassport.register` now requires `msg.sender == wallet` (wallet-squatting fix). **Deviation from the plan text**, which let any
   owner register any wallet. A distinct owner goes through the attester's `registerFor`. Tests added.
2. `Deploy.s.sol` allows the mock token only on 31337, 1337 and 133 (was: refused only on 177).
3. `deploy.ts`: mainnet guard (approvals + testnet evidence), no overwrite without `--force`, records the relayer.
4. `check-deployment.ts`: checks the deployed Poseidon against the circomlibjs known-answer vectors; relayer/attester and passport admin checks are mandatory.
5. Network smoke scripts assume an empty pool (the scenario proofs use an empty tree) and say so; redeploy before re-running.
6. `setup.mjs` beacon uses a finalized block (the recorded 2026-11-23 setup used `latest`; see docs/security.md). `prover.mjs` RapidSnark timing includes witness time.
7. Added `docs/security.md`.

## Proving-key release (D-29), 2026-11-23
Published GitHub Release `circuits-v1` on `wurli-sh/supercuts-seoul` (9 artifacts + `manifest.json`), approved by the owner; every asset was
re-downloaded and its SHA-256 matched. URLs and hashes are in `config/artifacts.json` (`release`). **The repo is private**, so
`supercuts proofs install` must download with an authenticated `gh` (wurli-sh) or a token; anonymous download fails. If the repo goes public
later nothing changes. Script: `pnpm --filter @supercuts/circuits publish:artifacts`.

## Supabase access (H-4), 2026-11-24

The owner configured `SUPABASE_ACCESS_TOKEN` in the repository-root `.env` (git-ignored).
A read-only request to `GET https://api.supabase.com/v1/projects` returned HTTP 200 and
one accessible project. Evidence: [access check](evidence/supabase-access-2026-11-24.json).
The check records no token, project identifiers, or response body, and changes no resources.

Authentication and project-list access are verified. Project creation, database connectivity,
and write permissions remain unverified. H-4 remains partial; no other provider token was
checked. `scripts/provision-supabase.ts` and `pnpm hosting:check` are still planned, not
implemented. Runtime services will use per-role Postgres `DATABASE_URL` values per D-25.

## Render access (H-4), 2026-11-24

The owner reports granting Render's GitHub integration access to `wurli-sh/supercuts-seoul`.
The refreshed Render CLI login passed `render services --output json`; the root `.env`
still has no `RENDER_API_KEY`. CLI authentication works independently of that variable.

All 19 visible services in the active workspace `wurli-workshop` were inspected. None
points to `wurli-sh/supercuts-seoul`. The existing `supercuts-sellers-testnet` and
`supercuts-x402-facilitator-testnet` services both point to `wurli-sh/supercuts-walrus`
on `main`. They are not evidence of a Seoul deployment and must not be repointed as
part of access verification.

Evidence: [Render access check](evidence/render-access-2026-11-24.json). Repository
permission, Seoul deployment and health, and write permissions remain unverified.
No Render resources were changed. H-4 remains partial; use the CLI login for subsequent
read-only checks and verify H-0/H-4 requirements before provisioning.

## Hosting CLI follow-up (H-4), 2026-11-24

Render CLI was upgraded from `2.22.0` to `2.38.0` at `~/.local/bin/render` using
[the official release](https://github.com/render-oss/cli/releases/tag/v2.38.0).
The Linux amd64 archive SHA-256 matched the release metadata. `render --version`
reported `2.38.0`; `render services --output json` succeeded with 19 entries afterward.
The upgrade preserved CLI authentication and changed no hosted services.

The owner reports connecting Vercel to GitHub. Vercel CLI `51.8.0` is installed at
`/usr/bin/vercel`, but `vercel whoami` reported an invalid token. The root `.env`
had no `VERCEL_TOKEN`, and `.vercel/project.json` was absent. These observations do
not establish whether the GitHub integration is configured or whether a remote
project exists. Deployment access and project mapping remain unverified.

At that check, the next step was `vercel login`. This instruction is superseded by
the successful login recheck below. A separate token
is not necessary for that local CLI check; H-4 still calls for a token for automated
deployment. Evidence: [hosting CLI checks](evidence/hosting-cli-2026-11-24.json).
H-4 remains partial. No Vercel resources were changed.

## Vercel login recheck (H-4), 2026-11-24

After the owner reported completing login, `vercel whoami` returned `wurli-sh`.
`vercel project ls --format=json` succeeded and returned 14 projects in the active
scope, none with `supercuts` in its name. CLI authentication and project-list access
are verified; the earlier invalid-token result is historical, not the current status.
Do not request another login unless a fresh check fails.

The owner's reported GitHub connection, Seoul repository mapping and deployment
remain unverified. A differently named project or another scope may hold the connection;
inspect existing settings before creating or linking projects. No hosted resources changed.
Evidence: [Vercel access recheck](evidence/vercel-access-2026-11-24.json).

## Phase 2 choices (2026-11-24)
- **Runtime:** workspace packages export their TypeScript sources (`exports: ./src/index.ts`) and run on Node 24's built-in type
  stripping (erasable syntax only, `.ts` import specifiers). `tsc` (TypeScript 7) is typecheck only. Services are bundled with esbuild
  into one ESM file for their Docker images, **instead of `pnpm deploy`** (plan P2.7): no workspace links or TS at runtime, and the bundle
  step refuses any prover code (D-29). `scripts/` is a private workspace package so its tooling can import the SDK.
- **HTTP framework:** Hono `4.13.21` with `@hono/node-server` for the relayer and sellers services.
- **PGlite pinned at `@electric-sql/pglite` `0.6.0`** (D-6). Hosted services use `pg` (no named prepared statements).
- **MCP:** `@modelcontextprotocol/sdk` `1.32.2`, stateless Streamable HTTP (one server per request) and stdio. zod `4.6.7`.
- **Relayer addition:** `POST /passports` (signed by the wallet being registered) submits `registerFor`, because agents hold no gas
  (D-26) and initial issuance goes through the relayer. Tiers stay an attester action.
- **Transcript and agreement:** the seller authors the agreement (`accept` with agreement + seller EdDSA signature), the buyer
  countersigns (`accept` with both signatures), the seller confirms. `transcriptRoot` = hash of the envelope the seller's agreement
  answers. Each stored transcript entry keeps its message key, so a disclosure lets the auditor decrypt and check the wallet-signed
  plaintext (stronger than trusting the discloser's plaintext).
- **Seller strategy:** fixed price per service; any other offer gets a counter at the list price (the e2e offer 40 → counter 37).
- **`tree_leaves`** is a public cache keyed by `(pool, leaf_index)`; its `agent_id` column defaults to `public`.
- **HSP emulator:** `schemaSource: "guide"` (no live `listTools` snapshot yet, H-1).
- **anvil `finalized`** = latest − 64 blocks (`safe` = latest − 32); e2e mines 70 blocks before the auditor's finality check.
- **Remote e2e runners** (`hsk-testnet`, `hsp-testnet`, `hsk-mainnet`) print their missing prerequisites and exit 1 until the
  services are deployed (H-4) and wallets are funded (H-2/H-3). Not run.

## HSP organizer answers, Q4 resolved, testnet gas (2026-11-24)
Answers from the HSP team in the hackathon Telegram (reply on 2026-11-24 to our 2026-11-23 H-1 message). These are organizer
statements, not yet observed through the MCP:
- **IP allowlist:** changes go through the "HSP Agentic Payment — QA Access Request" spreadsheet, not chat. Our egress IPv4
  changed from `113.199.232.210` (plan H-1) to **`113.199.234.125`**; the sheet holds the new one. A single `check:live` call at
  ~17:30 +0545 (WARP disconnected) still got **HTTP 403** with an HTML body, so the allowlist is not active yet. Not retried (guide
  rule); waiting on HSP. The ISP address changed within a day, so re-check `curl -4 ifconfig.me` before every HSP session.
- **Seoul uses the same MCP server** (and guide) as the India edition.
- **Mainnet:** "HSP payments operate on the QA testnet, while the smart contracts are deployed and run on the HSK Mainnet. This setup
  is acceptable for project evaluation." No change: `hsk-mainnet` keeps `fundingRail: "eip3009"` (D-31).
- **U-2 contract payee:** "Yes", including a CREATE2 address with no code. Still confirm with one 1-unit order on chain (P1.0).
- **U-4 registration:** none. App Key/Secret are held by the HSP server; `merchant_name` ("Supercuts") only groups a team's
  transactions for evaluation, it is not a merchant account.

**Q4 resolved (on chain):** the payer `0xB3Ae212fC18A0551e64981A873a6AF3eE996E979` holds **200 USDC** of
`0x8FE3cB719Ee4410E236Cd6b72ab1fCDC06eF53c6` on HSK testnet 133 ("USD Coin", v2, 6 decimals, exposes EIP-3009
`authorizationState`). History: 100,000 USDC from the minter `0x22f7…759D` (tx `0xabafd5bf…7ff2`, 12:22 +0545), sent back out by the
payer to `0x3797…5605` (tx `0x896a1195…02f5`, 15:15, by the owner's team), then 200 USDC from `0x3797…5605` (tx `0x6540746e…91a9`, 17:20).
**Consequence per D-31:** `hsp-testnet` = HSK testnet 133 with this USDC; Ethereum/Base/Arbitrum Sepolia are dropped and need no
gas. It stays a separate deployment from the mock-token `hsk-testnet` smoke set (a pool is bound to one asset). `config/networks.json`
is switched only after a live `get_chain_config` lists this token on 133 (U-1); U-10 (`gas_fee_advanced` on 133) is measured on the
first payment.

**H-2 testnet gas:** at the owner's request, the payer sent testnet HSK to the gas wallets on chain 133: deployer +0.5 HSK
(tx `0xbdd3af1d993bd3ccdfd09825692a65614e0ff0d8dbfe08723ca77682fff56c51`) and relayer +0.2 HSK
(tx `0x7c11b5a9fd2e74e74b2b845f21f75f480f09c66652d1cf8f4752f061056c90e3`). Balances after: payer 1.305 HSK + 200 USDC, deployer
0.525 HSK, relayer 0.221 HSK. HSK mainnet (177) gas for deployer and relayer is still 0 (H-2 open there). Evidence:
[funding](evidence/funding-hsk-testnet-2026-11-24.json).

## Autonomy tooling and a dynamic egress IP (2026-11-24, evening)
- **Commands added** (plan §0 rule 4, P2.0): `approvals:check`, `funding:plan`, `funding:status`, `hsp:access`, `hosting:check`,
  `hosting:warm`, `evidence:verify` (see `docs/runbook.md`). Wallets and minimums live in `config/funding.json` (public addresses
  only; it refuses a testnet-only wallet on mainnet). Gates G1 and G2 now run `evidence:verify`; it re-checked all 10 testnet tx
  hashes in `docs/evidence/` (receipts succeeded, senders match) and skips local anvil evidence.
- **The egress IP is dynamic.** It was `113.199.232.210` (plan H-1), then `113.199.234.125` (on HSP's sheet), then
  `113.199.234.83` within the same evening. A first version of `hsp:access` locked out repeats per IP only, so it made one more
  HSP call from the new IP, which also got 403. That is fixed: any earlier 403 now blocks every further call until `--confirmed`,
  and `HSP_ALLOWLISTED_IP` is mandatory and must equal the egress IP. **Consequence:** a single home IP on the allowlist will keep
  breaking. Options, for the owner: ask HSP to allowlist a range, or make HSP calls from a host with a static IP (the plan's
  static-IP pass-through, D-32). Until then every HSP session needs the sheet updated first.
- **Supabase:** the one accessible project is named `supercuts-seoul` (status `ACTIVE_HEALTHY`, region `ap-southeast-2`).
  Provisioning must reuse it, not create a second project. Render still has no service from this repo; the two `supercuts-*`
  services there belong to `supercuts-walrus` and are reported as lookalikes, never used.

## Hosting and remote e2e (2026-11-24, late)
- **hsp-testnet is deployed on HSK testnet 133 on the organizer USDC** (`config/deployments/hsp-testnet.json`, pool
  `0xB8C02B8E2a3Dc50FC6a9ff56f666D564d5782275`; `check-deployment` 31/31). The mock-token `hsk-testnet` set stays the Phase 1
  smoke deployment.
- **Database:** the existing Supabase project `supercuts-seoul` (ap-southeast-2, Postgres 17), finalized by
  `pnpm provision:supabase --apply` through the Management API: the same `migrateHosted` as Docker, role passwords in
  `~/.supercuts/hosted/testnet.json`, separation checked through the Supavisor pooler (IPv4, transaction mode, 6543).
  Services run with `MIGRATE=0`. Evidence: `docs/evidence/supabase-provision-2026-11-24.json`.
- **Render, the walrus pattern:** `render.yaml` is the Blueprint, and `pnpm provision:render --apply` creates the same
  services with the Render CLI (which cannot create Blueprints or set a Dockerfile path), deploys HEAD and registers the
  hosted sellers. Hence **one root `Dockerfile`** building both bundles, selected at runtime with `SERVICE`; the per-service
  Dockerfiles are gone. Names `supercuts-seoul-relayer` / `supercuts-seoul-sellers`: walrus already owns
  `supercuts-sellers-testnet`. No API key: the existing `render login`.
- **One hosted pair, one deployment.** The services serve `hsp-testnet`. The mainnet deposit path (EIP-3009 through the
  relayer) is rehearsed on that same deployment with `node scripts/e2e.ts hsp-testnet --rail eip3009`, so the separate
  mock-token `e2e:hsk-testnet` (which would need its own services and schemas) is replaced by that run. Mainnet will need its
  own pair and its own schemas or project (open).
- **Remote e2e runs only against the hosted services.** The passport accepts only `https://` seller endpoints off 31337, and
  the owner chose Render over a tunnel. Real-token runs use small amounts funded by the HSP payer and send the withdraw payout
  back to it; the reorg rehearsal stays local-only (needs anvil).

## Browser testing tool (D-33), 2026-11-24
- **Owner decision:** `agent-browser` (github.com/vercel-labs/agent-browser) for all e2e UI testing, accessibility checks,
  screenshots and UI bug fixing, in place of Playwright (P3.3 is amended to match).
- **Installed:** `agent-browser 0.44.0` at `~/.local/bin` (upgraded in place from 0.38.1; `agent-browser upgrade` tried to
  write to root-owned `/usr/lib`). Browser: Chrome for Testing 158.0.8127.88 from `agent-browser install`, at
  `~/.agent-browser/browsers/` (the system Chrome 150 is behind and is not used). `agent-browser doctor`: 10 pass, 0 fail.
- **Smoke test passed:** `open`, `snapshot -i`, `a11y --json` (axe-core 4.12.1), `set viewport`, `set media reduced-motion`,
  `eval`, `screenshot`, `errors`.
- **Claude Code discovery skill** installed globally (`skills add vercel-labs/agent-browser -g --agent claude-code`) at
  `~/.claude/skills/agent-browser`; it only points to `agent-browser skills get core`, which matches the installed version.

## Read-only pool explorer (D-34), 2026-11-24
- **Owner decision:** Phase 3 adds `/explorer` next to the landing. It is read-only: a server route reads pool and passport
  events with `getLogs` (no DB, no indexer, 30 s cache) and shows the counts, a shielded-vs-public contrast and recent
  activity. No wallet connect and no writes; an RPC failure shows an error, never placeholder numbers. Plan §7 is narrowed
  to match (the plan file is local-only, git-ignored).
- **Explorer hosts:** `hashkey.blockscout.com` 301-redirects to `hsk.blockscout.com`, so `config/networks.json` now uses the
  canonical host. The HSK testnet explorer named in the HashKey docs (`testnet-explorer.hsk.xyz`) did not resolve in DNS on
  2026-11-24, so testnet `explorer` stays `null` and the pages show testnet hashes without links.

## Landing and explorer deployed (G3), 2026-11-24
- **Vercel project `supercuts-seoul-web`** (new; no existing project matched), root directory `web`, framework Next.js,
  Node 24. Production: https://supercuts-seoul-web.vercel.app. Owner approved the deploy in this session.
- **Built locally, uploaded prebuilt** (`vercel build --prod` + `vercel deploy --prebuilt --prod`), so the git-ignored
  reference folders and the whole workspace install never go to Vercel. `web/next.config.ts` sets `turbopack.root` and
  `outputFileTracingRoot` to the workspace root (pnpm links `web/node_modules` into the root store). The output was
  checked for env files and keys before upload.
- **Gate g3 passes** (`docs/evidence/gate-g3-2026-11-24.json`); the deployed site passes the agent-browser e2e 19/19
  (`docs/evidence/web-deploy-2026-11-24.json`).
- **Open:** the repository is private, so the site's GitHub links 404 for visitors until it is made public; the wordmark
  and art are placeholders (`docs/friction.md`).

## Frontend restyle to the wotta system (D-35), 2026-11-24 (superseded by D-37)
- **Owner decision:** the web app moves from roof's look to the wotta system (`/home/probin-sir/Documents/hackathons/wotta/apps/web`):
  Tailwind v4 (CSS-only `@theme`), wotta's colour palette (cobalt brand, charcoal nav and dark sections, light surfaces),
  wotta's button (inner highlight + outer shadow, 100 ms colour transitions, 0.99 press), island nav, segmented tabs,
  skeleton shimmer and how-it-works rail. Fonts are Onest (UI) and Geist Mono (addresses, hashes, amounts, code), both OFL.
  Icons are lucide-react; chain and token logos come from GMWalletApp/crypto-icons (README: MIT, synced from web3icons).
- **Kept:** the current border radii, roof's section structure, the data layer and the copy rules.
- **Theme:** light page with charcoal sections ("what the chain sees", developers). The landing's sections share one
  fixed height and interactive states never resize them. No logo or placeholder: the name is plain text until a logo exists.
- **Token check:** `web/scripts/check-tokens.mjs` now compares our colour tokens with wotta's `@theme`, not roof's tokens
  (plan P3.1 and P3.3 amended locally).

## X visuals pipeline (D-36), 2026-11-24 (removed by D-37)
- **Owner request:** visuals for an X account in the style of Toolcraft's polar-signals bars. Roof has no social pipeline,
  so `brand/x/` holds one: native polar-signals PNG exports (wotta cobalt, light and charcoal variants) plus HTML
  templates rendered to exact sizes by agent-browser (`node brand/x/render.mjs`).
- **First set:** a 1500×500 header and three 1600×900 posts (launch, shielded vs public, live explorer totals read from the
  API at render time). No avatar until the logo exists. Nothing is posted.
- **Limits:** polar-signals has no seed, so the exported PNGs are the record; see `brand/x/README.md`.

## Web revamp after supermemory.ai (D-37), 2026-11-25
- **Owner decision:** `web/` takes supermemory.ai's layout and style near 1:1 with Supercuts content: a sticky left rail
  nav, a statement hero over an animated isometric showcase, three feature cards, a blue/grey proof panel, a dark verify
  band and a centered closing CTA. Testimonials, writing, the "what agents do" bento, the "built on" strip, the six-step
  strip and the verify-band illustrations are left out (owner, 2026-11-25).
- **Type and colour:** Space Grotesk for all text, Geist Mono for labels, code, addresses and amounts (Onest removed).
  Monochrome plus one blue family (`#175cd4`, cobalt `#1148f7`, and their tints); no other hues, status uses ink or blue.
  No border radius anywhere (a base rule forces 0).
- **Motion and visuals:** SVG scenes drawn for Supercuts' own mechanism (agents and encrypted channel, HSP deposit,
  shielded pool with its Merkle path, Groth16 verifier, public versus auditor view), in pollar-news' idiom (hatch for hidden values, blur-in entrances, Bézier wires). SMIL runs only on screen and
  freezes under reduced motion. Buttons, hovers and skeletons follow wisp (outer spring shell, inner glossed face).
- **Retired:** the wotta token parity check (D-35, `web/scripts/check-tokens.mjs`), the static `og.png` and its scripts
  (replaced by `web/app/opengraph-image.tsx`), the chain logo icons, `brand/x/` (D-36) and the logo concepts. Gate g3
  now checks that no web source uses Onest instead of token parity.
- **Explorer:** shows the real testnet deployment only; the mock-USDC smoke run is no longer selectable on the page or
  through `/api/pool-activity`.
- **Explorer token mark (owner, 2026-11-25):** amounts use the branded USDC logo from GMWalletApp/crypto-icons in place
  of the visible USDC suffix. The SVG is served locally, with USDC retained as its accessible name.
- **Copy and brand (owner, 2026-11-25):** sentence case everywhere, including mono labels (no all-caps); the demo seller
  is "seller agent", not a handle. The brand mark is a single blue square beside "Supercuts". The footer has no
  fine-print row. The explorer reads its counts as words ("Nine notes hide two shielded deals."), highlighted with wisp's
  sliding block, and drops the totals and service-health rows.
- **Tests:** e2e drops the six-equal-sections rule and the hero-demo count; it checks headings, fonts, rail versus menu,
  that interaction does not grow the page, CLS and long tasks, and that every animated scene freezes under reduced motion.

## HSP answers on dynamic IP, hosted backend and limits (2026-11-25)
Reply from HSP (Frances) in the hackathon Telegram, 2026-11-25 08:11, to our 2026-11-24 21:23 message. These are organizer
statements, not yet observed through the MCP:
- **No range allowlist.** We asked for `113.199.232.0/22` (covers all three addresses the ISP has handed out). HSP instead
  "recommend[s] routing your QA requests through a server with a fixed outbound IP". **Consequence:** the laptop-direct path in
  D-32 can't be kept stable. HSP traffic has to leave from one static-IP host, and that IP goes on the QA access sheet. Which
  host is the owner's call (open). The home IP on the sheet stays until then; `hsp:access` still refuses on a mismatch.
- **Hosted backend:** "The allowlist applies only to QA access." Nothing on Render calls HSP anyway (D-32: sellers and relayer
  verify HSP payments on chain), so no change.
- **Limits:** "no specific QA limits on order volume or order amounts". Our runs of a few 1–50 USDC orders in a row need no
  throttling. Our own fixed amounts (D-22) and the payer's 200 USDC balance are still the real limits.
- **Not answered:** whether the allowlist on `113.199.234.125` was ever activated. Still no `--confirmed`; the earlier 403
  block stays.

## Static-IP HSP egress host (D-38), 2026-11-25
Follows HSP's 2026-11-25 advice (above): QA calls leave from one fixed IP. Supersedes the laptop-direct path of D-32 for HSP
traffic; nothing else in D-32 changes (Render still never calls HSP).
- **Host:** Oracle Cloud Always Free, owner's tenancy, home region `ap-sydney-1`. VM `supercuts-hsp-proxy`
  (`VM.Standard.E2.1.Micro`, Ubuntu 24.04 minimal) with reserved public IPv4 **`192.9.173.215`**. Cost: $0 (Always Free
  shape and one reserved IP). Oracle may reclaim an idle Always Free VM after 7 days; upgrading the account to
  Pay-As-You-Go stops that.
- **Shape of the proxy:** tinyproxy bound to the VM's `127.0.0.1:8888` (CONNECT to 443 only). The security list opens only
  SSH, and only from the home ISP's `113.199.232.0/22`. Callers reach the proxy through an SSH tunnel with a dedicated key
  (`~/.ssh/supercuts_hsp_proxy`, owner-only). It is not an open proxy.
- **Scope:** only HSP MCP traffic is proxied. `mcpCaller` uses `HSP_PROXY_URL` (undici `ProxyAgent`) when set; RPC and
  relayer traffic stay direct.
- **Use:** `HSP_PROXY_SSH=ubuntu@192.9.173.215 HSP_ALLOWLISTED_IP=192.9.173.215 pnpm hsp:access`. It opens the tunnel,
  checks that the IP seen through it matches the sheet, and refuses on mismatch or an earlier 403 (unless `--confirmed`).
  `e2e:testnet` with the HSP rail opens its own tunnel the same way and refuses unless the egress IP equals the one the last
  successful `hsp:access` saw. WARP does not matter in tunnel mode (HSP sees the VM's IP; SSH from a Cloudflare IP is
  refused by the security list, which fails loudly).
- **Verified:** curl, Node 24.18 global fetch and `hspFetch` all report `192.9.173.215` through the tunnel; port 8888 is
  not reachable from the internet. HSP not called yet.
- **Open (owner):** put `192.9.173.215` on HSP's QA access sheet in place of the home IP, and tell HSP. Then one
  `hsp:access --confirmed` run.
- **2026-11-25 12:36 UTC:** the owner reported `192.9.173.215` on the sheet and access granted; one `hsp:access --confirmed`
  through the tunnel (egress checked: `192.9.173.215`) got **HTTP 403 from HSP**. Not retried. Waiting on HSP to confirm
  the IP is active; then one more `--confirmed` run.
- **2026-11-26 05:36 UTC:** on the owner's request, one more `hsp:access --confirmed` through the tunnel (egress checked:
  `192.9.173.215`) got **HTTP 403** again. No confirmation from HSP had come in. Not retried. Next: ask HSP to check that
  `192.9.173.215` is active on the QA allowlist.
- **2026-11-26 07:50 UTC:** owner asked for another `--confirmed` run (egress checked: `192.9.173.215`): **HTTP 403**,
  third in a row from this IP. Not retried.
- **2026-11-26 13:41 UTC:** owner asked to recheck; one `--confirmed` run (egress checked: `192.9.173.215`): **HTTP 403**,
  fourth in a row. Not retried. HSP has still not activated the IP.
- **2026-11-27 08:05 UTC:** organizers told the owner access is granted. Home IP had changed to `49.244.50.122` (outside
  `113.199.232.0/22`), so SSH to the proxy timed out; added `49.244.50.122/32` to `supercuts-hsp-proxy-sl` port 22 (kept the
  old range). One `hsp:access --confirmed` (egress checked: `192.9.173.215`): **HTTP 200**, 8 tools (`create_order`,
  `estimate_fee`, `finalize_payment`, `get_chain_config`, `get_order`, `prepare_payment`, `query_payment`, `submit_payment`).
  Evidence: `docs/evidence/hsp-tools-2026-11-27.json`. QA access works.
- **2026-11-27 08:10 UTC, first live HSP payment (U-1, U-10 measured):** `pnpm hsp:test-order quote|pay` (new script).
  Owner confirmed each field on its own: `merchant_name` `supercuts-seoul`, `pay_to` deployer `0x3e5b…C33A`, payer
  `0xB3Ae…E979`, `token_total_raw` 1000211 (1.00 USD order; HSK testnet 133 USDC `0x8FE3…53c6`, eip3009). A fresh quote
  matched, one sign + submit: `payment-safe`, `attribution_verified: true`, tx
  `0xcc84f3cda6cdc6927b6d90fc6437d6489d9aeff0a236e384d30f0eade9b95975` (block 36290188, status 1, one USDC `Transfer`
  payer -> deployer of 1000211; deployer balance 1000211). `gas_fee_advanced: false` on 133; fee 0.000211 USDC. Broadcast
  ~6 s after submit, safe ~30 s. Evidence: `docs/evidence/hsp-payment-2026-11-27.json`.
- **Live shapes differ from `sdk/hsp/src/agentic.ts` (to fix):** `create_order`/`submit_payment` nest results under `data`;
  `query_payment` nests under `payment` (`tx_signature`); `merchant_name` must be the owner-confirmed `supercuts-seoul`,
  not the hard-coded `Supercuts`; `prepare_payment` returns `payment_details_total` and `payment_request_id` = the cart `details.id`.

## Developer docs page and llms.txt (D-39), 2026-11-25
Owner request: a `/docs` page with the core docs for the SDK, MCP server and CLI, a few pollar-news-style visuals, and `llms.txt`.
- **One source:** `web/lib/docs.ts` holds every tool, command, env var and package listed. `/docs` and `/llms.txt`
  (`web/lib/llms.ts`, served static by `web/app/llms.txt/route.ts`) both read it, so they cannot drift. Everything listed
  exists in `mcp-server/src/server.ts`, `packaging/supercuts-cli/src/main.ts` and `sdk/*`. A new
  `mcp-server/test/tools.test.ts` checks that each role's server registers exactly `TOOLS[role]` (seller
  `respond_offer`, `accept_offer` and `deliver` are registered in a loop and are automatic, status-only tools).
- **Visuals (pollar-news, adapted to D-37):** night plates with a soft CRT finish (`.crt`: scanlines, faint grille,
  vignette) and greyscale content where blue replaces pollar's yellow as the single "answer" colour. Fig. 1 node tree
  (what runs where; the dashed boundary is the user's machine), Fig. 2 deal timeline with a live counter, Fig. 3 counted
  grid (one cell = 1 USDC). Fig. 2 and 3 use the recorded `e2e-local-2026-11-24.json` numbers (offer 87 ms, accept 310 ms,
  settle 2813 ms; deposit 50, deal 37, withdraw 10+10+10+5, 2 kept private). All freeze under reduced motion.
- **Nav:** "Docs" is now an internal rail link (`/docs`); the footer links `/llms.txt`. `llms.txt` uses the production
  URL for absolute links whenever `NEXT_PUBLIC_SITE_URL` is not https.
- **Tests:** web e2e adds docs checks (sections, figures, every buyer tool documented, reduced motion, axe, no
  horizontal scroll at 375/768/1440) and an `llms.txt` content-type and sections check. 34/34 locally.

## Drop the mock-token e2e:hsk-testnet run (D-40), 2026-11-27
Owner decision. D-19 required `e2e:hsk-testnet` (HSK testnet 133, mock EIP-3009 token) before mainnet because, at the time,
HSP was blocked and `hsp-testnet` was going to be Ethereum Sepolia: the mock run was the only way to prove the HSK chain and
the `eip3009` rail. Both reasons are gone: `hsp-testnet` is chain 133 with real USDC (Q4), and HSP access works (2026-11-27).
- **Replacement:** `e2e:testnet --rail eip3009 --with-crash` on the hosted `hsp-testnet` deployment: mainnet's direct
  `/relay/eip3009` funding path, D-28 budgets (enforced when the rail is `eip3009`) and the crash-recovery rehearsal, with
  real USDC. Evidence `docs/evidence/e2e-hsp-testnet-eip3009-<date>.json`; G2 checks it.
- **Why not keep both:** `e2e:hsk-testnet` needs the hosted relayer/sellers pointed at the mock-token deployment, but they
  serve `hsp-testnet`. Its only unique coverage (free crash rehearsal) costs ~10 testnet USDC on real tokens instead.
- The G2 real-HSP check now matches `e2e-hsp-testnet-<date>` only, so the eip3009 evidence cannot satisfy it.

## Mainnet gas, funding route and budget (D-41), 2026-11-27
Measured, not estimated. No project wallet has been funded on mainnet yet.
- **HSK mainnet gas:** base fee is a flat **500 gwei** (feeHistory over 20 blocks; pawproof's 2026-10 escrow deploy also paid
  500.001 gwei), priority ~0.001 gwei, L1 data fee negligible (~1e-4 HSK per deploy). 1M gas = **0.5 HSK**. HSK = $0.08
  (CoinGecko). Testnet 133 is ~1 gwei, so testnet gas costs say nothing about mainnet HSK needs.
- **Gas per action** (gasUsed on 133, same bytecode on 177):

  | Action | Gas | HSK at 500 gwei | Payer |
  |---|---|---|---|
  | Full deploy (7 creates, local anvil; 6 on 133 = 9.24M) | 9.88M | 4.94 | deployer |
  | `claimDeposit` | 1.13M | 0.56 | relayer |
  | Shielded deal transfer | 1.78M | 0.89 | relayer |
  | Withdraw round | 1.13M | 0.56 | relayer |
  | ERC-20 funding transfer | 62k | 0.03 | funder |
  | Public transfer (EIP-3009) | 86k | 0.04 | relayer (HSP on testnet) |

  The old 0.1 HSK targets in `config/funding.json` cover ~200k gas: far too low. Deployer needs ~6 HSK; relayer ~2.5-4 HSK per
  minimal run (M1 below). `funding.json` is updated only after M1 passes on testnet.
- **Funding route used (owner's personal wallet, all on-chain verified):** Sui USDC/SUI via near.com -> Base USDC
  (near.com to Ethereum quoted a ~$0.60 fixed fee, Base ~$0.007); Base USDC -> Ethereum ETH via Relay, gas paid in USDC
  through MetaMask (~$0.17 cost); Ethereum USDC -> HSK (ERC-20 `0xE7C6BF469e97eEB0bFB74C8dbFF5BD47D4C1C98a`) on Uniswap
  (2 USDC -> 23.05 HSK, ~8% over CEX price: thin pool); official bridge (bridge.hashkeychain.net, Native Bridge,
  L1StandardBridge `0x2171e6d3b7964fa9654ce41da8a8ffaff2cc70be`) for USDC -> USDC.e (~$0.07 gas) and HSK -> **native** HSK on
  177 (~$0.02 gas, one tx, arrived as gas HSK). Total fees and slippage ~$0.90.
- **Routes that did not work (2026-11-27):** Orbiter Base -> HashKey lists HSK/ETH/USDT but returned "No quotes" up to 3.49
  USDC; thirdweb Bridge and Owlto list no HashKey chain; near.com has no HashKey network; the CCIP Base -> HSKChain route
  needs WHSK on Base and delivers wrapped WHSK. HSK QA `get_chain_config` lists testnets only, so mainnet funding is
  direct EIP-3009 (no HSP).
- **Held by the owner's personal wallet on 177:** 23.05 HSK + 2.96 USDC.e (plus ~2.5 USDC on Base as reserve).
  Proposed split once mainnet is ready: deployer 6 HSK, relayer 12 HSK, mainnet buyer 1.5 USDC.e, owner keeps the rest.
- **Capital constraint (why the current runner scenario cannot go to mainnet as is):** withdraws pay out fixed pieces only
  (1, 5, ...), one deal spends one input note, and notes below 1 stay private and locked. The real-token scenario needs
  13.3 USDC and, with 1-USDC deposits and fractional deals, would lock ~2 USDC per run in sub-1 notes. It also deletes the
  buyer homes (`rmSync(homes)`), stranding buyer keys, public leftovers and private change (~2.9 USDC per run).
- **Proposed M1 mainnet scenario (not built yet):** persistent buyer home (the mainnet buyer wallet itself, so no distribution
  transfers and no buyer HSK, D-26); prefund 1 -> shielded deal of exactly 1.0 -> seller withdraws 1 back to the buyer;
  public deal 0.3 swept back from the hosted seller wallet. Nothing locks, so ~1.3 USDC.e circulates across runs and only HSK
  is consumed. Trade-off: a deal equal to a fixed amount weakens the leak check on mainnet; full privacy coverage stays on
  testnet. Validate on testnet before any mainnet run.
- **Still open before mainnet:** M1 built and passing on testnet; `--rail eip3009 --with-crash` evidence; mainnet Render
  services (today's pair serves `hsp-testnet` only); `config/approvals.json` (H-0); mainnet buyer wallet created.

## Optimized PoseidonT3 (D-42), 2026-11-27

This amends D-12 for the on-chain hasher. The pool calls the published MIT-licensed
`poseidon-solidity@0.0.5` PoseidonT3 library at a
separate immutable address. The upstream README describes the library as unaudited. The published
creation bytecode carries Solidity 0.7.6 metadata. Compiling the source with our pool's Solidity
0.8.24 settings increased gas, so the deployment uses the pinned upstream bytecode. The circuits,
verifiers, proving keys and trusted setup are unchanged. [Published package](https://www.npmjs.com/package/poseidon-solidity/v/0.0.5)

The Anvil comparison used transaction receipts from the same local e2e scenario:

| Action | circomlibjs | PoseidonT3 | Gas saved |
|---|---:|---:|---:|
| Claim | 1,192,922 | 973,790 | 219,132 |
| Private transfer | 1,788,755 | 1,350,527 | 438,228 |
| First partial withdrawal | 1,134,961 | 915,841 | 219,120 |
| Total | 4,116,638 | 3,240,158 | 876,480 (21.29%) |

At the 500 gwei price measured in D-41, the same three operations use about 2.06 HSK
before and 1.62 HSK after. PoseidonT3 used 5,131,120 gas to deploy on HSK testnet.
Against the published legacy deployment cost of 2,156,516 gas, the extra deployment
cost is about 1.49 HSK at that price and is recovered after four such payments.

The five JavaScript vectors, 10,000 differential fuzz cases with both raw and field-reduced
inputs, and 36 field-boundary pairs all matched. The deployment manifest records the
upstream source SHA-256 and creation bytecode hashes. The mainnet deploy also requires
finalized HSP and EIP-3009 e2e evidence for the current testnet pool and matching creation
bytecode. Network-specific constructor arguments are supplied at deploy time.

The previous hsp-testnet pool (`0xB8C02B8E2a3Dc50FC6a9ff56f666D564d5782275`)
held 36 USDC of accounted balances at cutover. Its manifest is available at
`1464650:config/deployments/hsp-testnet.json`. Old notes remain tied to that pool and
their original owner keys. Use that manifest for an old-pool client and relayer when
spending them. Shared seller state is retained across the cutover.
The [deployment evidence](evidence/poseidon-testnet-deploy-2026-11-27.json) records the six
contract creations and three hosted seller registrations.


## M1 scenario, deferred finality and the mainnet hosting pair (D-43), 2026-11-27

Owner direction: rehearse mainnet with the four testnet runs (HSP rail, EIP-3009 + crash, M1 twice), skip the
finality wait during the runs and check finality later, and demo mainnet as "1 USDC.e funded for a 1 USDC.e negotiated
deal". Mainnet wallet funding is out of scope for this step.
- **M1 (supersedes the D-41 proposal):** `pnpm e2e:m1` (hsp-testnet, eip3009 rail) and `pnpm e2e:mainnet` (hsk-mainnet)
  run `scripts/e2e-m1.ts`: one persistent buyer home pre-funds 1, offers 0.8 for pixel's new `sticker` service (list price
  1.0), pixel counters 1.0, the buyer accepts and settles shielded, and the owner withdraws the 1.0 note back to the
  buyer. The 0.3 public deal is dropped: the demo is 1 for 1. Pass requires the buyer to end with what it started with.
  The leak check is not run (the deal equals a fixed piece, D-41 trade-off).
- **Mainnet buyer:** wallet `0xF32f74802D056e3a723370AeD7F24BE391959588` (created 2026-11-27, unfunded, `mainnetOnly` in
  `config/funding.json`). A new mainnet M1 home adopts this key, so the funded address is the agent (no HSK needed, D-26).
- **Deferred finality:** `--no-finality-wait` keeps the auditor home and disclosure packages in
  `~/.supercuts/e2e-pending/<run>/`; `pnpm e2e:finality` verifies them once at a finalized block, records the
  finalized checks in the run's evidence and recomputes `pass`. It is idempotent (finalized runs are skipped; exit 2 while
  any run still waits). The mainnet deploy guard still requires the finalized checks, so deferral changes timing only.
- **Mainnet hosting:** a second Render pair `supercuts-seoul-{relayer,sellers}-mainnet` (`HOSTED_ENV=mainnet pnpm
  provision:render --apply`, after the deploy and with `provisionHosting: true`). It shares the Supabase project and the
  service roles (new role passwords would break the testnet pair) and keeps its rows apart with
  `STORE_AGENT_PREFIX=hsk-mainnet:`. The pool-leaf cache is keyed by pool address, which differs per chain.
- **USDC.e on 177 is EIP-3009 capable:** FiatToken proxy (implementation `0x82f67Bdea6CbCC6BD34526073300e619225b22DE`),
  name "Bridged USDC", version "2"; the on-chain `DOMAIN_SEPARATOR` equals the domain our signer reads from chain.
  `pnpm mainnet:preflight` re-checks this live, plus gas price, balances, evidence and approvals.
- **Still open:** the four runs' finality rechecks, owner funding (deployer 6 HSK, relayer 4 HSK, buyer 1 USDC.e),
  `config/approvals.json`, the deploy, the mainnet pair, and M1 on mainnet.

## Mainnet launch approval (D-44), 2026-11-27

The owner approved the four named, passing HSK testnet rehearsals for promotion while their finality is pending. The promotion
check still requires both rails, EIP-3009 crash recovery, a repeated M1 buyer, verified disclosures, and the current deployment.
The mainnet M1 run must wait for a finalized disclosure. The approved mainnet spend is 1 USDC.e and the approved deployment
gas budget is 8 HSK. The owner funded the deployer with 8 HSK, the relayer with 5 HSK, and the buyer with 2 USDC.e.

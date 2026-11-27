// `node scripts/gate.mjs g1` runs every check for the gate and writes docs/evidence/gate-<id>-<date>.json.
// A gate passes only if every check passes. Exit code 1 otherwise.
// (Calls node/forge directly: pnpm via corepack fails when spawned from a node process on Node 20.)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const id = process.argv[2];
const sh = (cmd, args, cwd = root, env = {}) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", timeout: 1_800_000, env: { ...process.env, ...env } });
  return { ok: r.status === 0, detail: (r.stdout + r.stderr).trim().split("\n").slice(-6).join("\n") };
};
const exists = (dir, re) => existsSync(resolve(root, dir)) && readdirSync(resolve(root, dir)).some((f) => re.test(f));
const file = (p) => ({ ok: existsSync(resolve(root, p)), detail: p });

const gates = {
  g1: [
    ["circuits witness tests", () => sh("node", ["--test", "scripts/witness.test.mjs"], resolve(root, "circuits"))],
    ["prove:all (snarkjs)", () => sh("node", ["circuits/scripts/prove-all.mjs", "--prover=snarkjs"])],
    ["prove:all (both provers, G1.2)", () => sh("node", ["circuits/scripts/prove-all.mjs", "--prover=both"])],
    ["contracts:test", () => sh("forge", ["test", "--no-match-path", "test/fork/*"], resolve(root, "contracts/evm"))],
    ["mainnet-fork test (real USDC.e)", () => sh("forge", ["test", "--match-path", "test/fork/*"], resolve(root, "contracts/evm"))],
    ["ABIs up to date", () => sh("node", ["scripts/export-abis.mjs", "--check"])],
    ["local anvil: fund vault -> claim -> transfer -> partial withdraw", () => sh("node", ["scripts/p1-local-check.mjs"])],
    ["docs/architecture.md interfaces", () => file("docs/architecture.md")],
    ["hsk-testnet deployment + evidence (P1.5.4)", () => ({ ok: existsSync(resolve(root, "config/deployments/hsk-testnet.json")) && exists("docs/evidence", /^p1-hsk-testnet-/), detail: "run scripts/p1-hsk-testnet-check.mjs (needs funded deployer/relayer, H-2)" })],
    ["hsp-testnet deployment + HSP-funded evidence (P1.5.5)", () => ({ ok: existsSync(resolve(root, "config/deployments/hsp-testnet.json")) && exists("docs/evidence", /^p1-testnet-/), detail: "needs HSP access (H-1) and funded payer (H-3)" })],
    ["evidence re-verified on chain (scripts/evidence-verify.ts)", () => sh("node", ["scripts/evidence-verify.ts"])],
    ["hsk-mainnet deployment (P1.5.6)", () => ({ ok: existsSync(resolve(root, "config/deployments/hsk-mainnet.json")), detail: "needs config/approvals.json (H-0), funded deployer (H-2), and the two checks above" })],
  ],
  g2: [
    ["pnpm verify (typecheck, check-deps, ABIs, fast tests)", () => sh("node", ["scripts/verify.ts"])],
    ["scripts unit tests (approvals, funding, evidence, submission)", () => sh("node", ["--test", "ops.test.mjs", "submission.test.mjs"], resolve(root, "scripts"))],
    ["evidence re-verified on chain (scripts/evidence-verify.ts)", () => sh("node", ["scripts/evidence-verify.ts"])],
    ...["sdk/core", "sdk/store", "sdk/coordinator", "services/relayer"].map((d) => [`coverage >= 80% lines: ${d}`, () => coverage(d)]),
    ...["sdk/shielded", "sdk/prover", "sdk/evm", "sdk/hsp", "sdk/transport", "services/sellers"].map((d) => [`tests: ${d}`, () => sh(resolve(root, "node_modules/.bin/vitest"), ["run"], resolve(root, d))]),
    ["e2e:local passes twice in a row from a clean test:infra", () => {
      for (let i = 0; i < 2; i++) {
        sh("docker", ["compose", "-f", "docker-compose.test.yml", "down", "-v"]);
        sh("docker", ["compose", "-f", "docker-compose.test.yml", "up", "-d", "--wait", "postgres"]);
        const r = sh("node", ["scripts/e2e.ts", "local"]);
        if (!r.ok) return { ok: false, detail: `run ${i + 1}: ${r.detail}` };
      }
      return { ok: true };
    }],
    // D-40: the mock-token e2e:hsk-testnet run is replaced by the eip3009 rail with crash recovery on hsp-testnet (real USDC).
    ["e2e:testnet --rail eip3009 --with-crash evidence committed", () => ({ ok: exists("docs/evidence", /^e2e-hsp-testnet-eip3009-/), detail: "run HSP_PROXY_SSH=... pnpm e2e:testnet --rail eip3009 --with-crash" })],
    ["e2e:testnet (real HSP) evidence committed", () => ({ ok: exists("docs/evidence", /^e2e-hsp-testnet-\d/), detail: "needs H-1 allowlisting and H-3 funding" })],
    ["e2e:mainnet evidence committed", () => ({ ok: exists("docs/evidence", /^e2e-hsk-mainnet-/), detail: "needs hsk-mainnet deployment (G1) and H-3" })],
    ["Render services healthy, URLs in docs/runbook.md", () => ({ ok: existsSync(resolve(root, "docs/runbook.md")) && /onrender\.com/.test(readFileSync(resolve(root, "docs/runbook.md"), "utf8")) && exists("docs/evidence", /^hosting-health-/), detail: "needs H-4 tokens and provisioning" })],
    ...["docs/privacy-model.md", "docs/security.md", "docs/hsp-integration.md", "docs/runbook.md"].map((f) => [`${f} written`, () => file(f)]),
  ],
  g3: [
    ["web: unit tests (explorer decoding)", () => sh(resolve(root, "web/node_modules/.bin/vitest"), ["run"], resolve(root, "web"))],
    ["web: typecheck", () => {
      const sync = sh("node", ["scripts/sync-config.mjs"], resolve(root, "web"));
      return sync.ok ? sh(resolve(root, "web/node_modules/.bin/tsc"), ["--noEmit"], resolve(root, "web")) : sync;
    }],
    ["web: lint", () => sh(resolve(root, "web/node_modules/.bin/eslint"), ["."], resolve(root, "web"))],
    ["web: build", () => sh(resolve(root, "web/node_modules/.bin/next"), ["build"], resolve(root, "web"))],
    ["web: Space Grotesk + Geist Mono only, no Onest (D-37)", () => {
      const r = spawnSync("git", ["grep", "-il", "onest", "--", "web/app", "web/components", "web/public", "web/lib"], { cwd: root, encoding: "utf8" });
      if (r.status === null || r.status > 1) return { ok: false, detail: `git grep failed: ${r.stderr}` };
      const hits = r.stdout.split("\n").filter(Boolean);
      return { ok: hits.length === 0, detail: hits.length ? hits.join(", ") : "clean" };
    }],
    ["web: agent-browser e2e, landing + explorer (fixture mode)", () => sh("node", ["e2e/run.mjs", "--no-screenshots"], resolve(root, "web"))],
    ["web: screenshots committed (2 pages x 375/768/1440)", () => {
      const r = spawnSync("git", ["ls-files", "web/e2e/screenshots"], { cwd: root, encoding: "utf8" });
      const n = r.stdout.split("\n").filter((f) => /\.png$/.test(f)).length;
      return { ok: n >= 6, detail: `${n} committed` };
    }],
    ["web: deployed URL serves the landing and the explorer", () => liveWeb()],
  ],
};

/** The deployed landing: SC_WEB_URL, else the newest docs/evidence/web-deploy-*.json. Checks 200 + hero heading, then the e2e. */
function liveWeb() {
  let url = process.env.SC_WEB_URL;
  if (!url && existsSync(resolve(root, "docs/evidence"))) {
    const f = readdirSync(resolve(root, "docs/evidence")).filter((x) => /^web-deploy-.*\.json$/.test(x)).sort().at(-1);
    if (f) url = JSON.parse(readFileSync(resolve(root, "docs/evidence", f), "utf8")).url;
  }
  if (!url) return { ok: false, detail: "not deployed: needs the Vercel deploy (H-0 deployLanding, H-4); set SC_WEB_URL or record docs/evidence/web-deploy-<date>.json" };
  const home = spawnSync("curl", ["-sL", "-m", "60", "-w", "\n%{http_code}", url], { encoding: "utf8" });
  const code = home.stdout.trim().split("\n").at(-1);
  if (code !== "200" || !home.stdout.includes("Private deals")) return { ok: false, detail: `${url} -> ${code}, hero heading ${home.stdout.includes("Private deals") ? "found" : "missing"}` };
  const explorer = spawnSync("curl", ["-sL", "-o", "/dev/null", "-m", "120", "-w", "%{http_code}", new URL("/explorer", url).href], { encoding: "utf8" }).stdout;
  if (explorer !== "200") return { ok: false, detail: `${url}/explorer -> ${explorer}` };
  return sh("node", ["e2e/run.mjs", "--url", url, "--no-screenshots"], resolve(root, "web"));
}

// The store suite runs on PGlite always and on server Postgres when TEST_DATABASE_URL is set (D-6): the gate covers both.
const TEST_PG = "postgres://postgres:supercuts-test@127.0.0.1:54329/supercuts";
function coverage(dir) {
  let env = {};
  if (dir === "sdk/store") {
    const up = sh("docker", ["compose", "-f", "docker-compose.test.yml", "up", "-d", "--wait", "postgres"]);
    if (!up.ok) return { ok: false, detail: `test Postgres did not start: ${up.detail}` };
    env = { TEST_DATABASE_URL: process.env.TEST_DATABASE_URL ?? TEST_PG };
  }
  const r = spawnSync(resolve(root, "node_modules/.bin/vitest"), ["run", "--coverage.enabled", "--coverage.reporter=json-summary", "--coverage.include=src/**"], { cwd: resolve(root, dir), encoding: "utf8", timeout: 900_000, env: { ...process.env, ...env } });
  if (r.status !== 0) return { ok: false, detail: (r.stdout + r.stderr).trim().split("\n").slice(-6).join("\n") };
  const pct = JSON.parse(readFileSync(resolve(root, dir, "coverage/coverage-summary.json"), "utf8")).total.lines.pct;
  return { ok: pct >= 80, detail: `${pct}% lines` };
}
if (!gates[id]) { console.error(`unknown gate ${id}`); process.exit(2); }
const results = [];
for (const [name, run] of gates[id]) {
  const r = run();
  results.push({ check: name, pass: r.ok, detail: r.ok ? undefined : r.detail });
  console.error(`${r.ok ? "PASS" : "FAIL"}  ${name}`);
}
const date = new Date().toISOString().slice(0, 10);
mkdirSync(resolve(root, "docs/evidence"), { recursive: true });
const out = resolve(root, `docs/evidence/gate-${id}-${date}.json`);
const pass = results.every((r) => r.pass);
writeFileSync(out, JSON.stringify({ gate: id, date: new Date().toISOString(), pass, results }, null, 2) + "\n");
console.log(JSON.stringify({ gate: id, pass, evidence: out }));
process.exit(pass ? 0 : 1);

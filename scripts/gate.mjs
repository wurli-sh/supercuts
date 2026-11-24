// `node scripts/gate.mjs g1` runs every check for the gate and writes docs/evidence/gate-<id>-<date>.json.
// A gate passes only if every check passes. Exit code 1 otherwise.
// (Calls node/forge directly: pnpm via corepack fails when spawned from a node process on Node 20.)
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const id = process.argv[2];
const sh = (cmd, args, cwd = root) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8", timeout: 1_800_000 });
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
    ["scripts unit tests (approvals, funding, evidence)", () => sh("node", ["--test", "ops.test.mjs"], resolve(root, "scripts"))],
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
    ["e2e:hsk-testnet evidence committed", () => ({ ok: exists("docs/evidence", /^e2e-hsk-testnet-/), detail: "needs deployed services (H-4) and funded wallets" })],
    ["e2e:testnet (real HSP) evidence committed", () => ({ ok: exists("docs/evidence", /^e2e-hsp-testnet-/), detail: "needs H-1 allowlisting and H-3 funding" })],
    ["e2e:mainnet evidence committed", () => ({ ok: exists("docs/evidence", /^e2e-hsk-mainnet-/), detail: "needs hsk-mainnet deployment (G1) and H-3" })],
    ["Render services healthy, URLs in docs/runbook.md", () => ({ ok: existsSync(resolve(root, "docs/runbook.md")) && /onrender\.com/.test(readFileSync(resolve(root, "docs/runbook.md"), "utf8")) && exists("docs/evidence", /^hosting-health-/), detail: "needs H-4 tokens and provisioning" })],
    ...["docs/privacy-model.md", "docs/security.md", "docs/hsp-integration.md", "docs/runbook.md"].map((f) => [`${f} written`, () => file(f)]),
  ],
};
function coverage(dir) {
  const r = spawnSync(resolve(root, "node_modules/.bin/vitest"), ["run", "--coverage.enabled", "--coverage.reporter=json-summary", "--coverage.include=src/**"], { cwd: resolve(root, dir), encoding: "utf8", timeout: 900_000 });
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

// pnpm verify: the fast local suite run before every commit to main (rule 11): typecheck, check-deps, ABI freshness,
// unit tests of the fast packages. Integration suites (coordinator flows, e2e) run in the gates.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const steps: [string, string, string[], string?][] = [
  ["check-deps", process.execPath, ["scripts/check-deps.ts"]],
  ["abis up to date", process.execPath, ["scripts/export-abis.mjs", "--check"]],
];
for (const d of ["sdk/core", "sdk/store", "sdk/shielded", "sdk/prover", "sdk/evm", "sdk/hsp", "sdk/transport", "sdk/coordinator", "services/relayer", "services/sellers", "mcp-server", "packaging/supercuts-cli", "agents", "scripts"])
  steps.push([`typecheck ${d}`, resolve(root, "node_modules/.bin/tsc"), ["-p", "tsconfig.json"], d]);
for (const d of ["sdk/core", "sdk/store", "sdk/shielded", "sdk/transport"])
  steps.push([`test ${d}`, resolve(root, "node_modules/.bin/vitest"), ["run"], d]);
steps.push(["test coordinator policy", resolve(root, "node_modules/.bin/vitest"), ["run", "test/policy.test.ts"], "sdk/coordinator"]);
const results = steps.map(([name, cmd, args, cwd]) => {
  const r = spawnSync(cmd, args, { cwd: resolve(root, cwd ?? "."), encoding: "utf8", timeout: 300_000 });
  const ok = r.status === 0;
  console.error(`${ok ? "PASS" : "FAIL"}  ${name}`);
  return { name, ok, tail: ok ? undefined : `${r.stdout}${r.stderr}`.trim().split("\n").slice(-8).join("\n") };
});
console.log(JSON.stringify({ ok: results.every((r) => r.ok), failed: results.filter((r) => !r.ok) }, null, 2));
process.exit(results.every((r) => r.ok) ? 0 : 1);

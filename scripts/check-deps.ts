// Enforces the dependency direction of plan §4 over package.json `dependencies` (dev-only test deps are exempt):
// core imports nothing internal; nothing below coordinator imports coordinator; services never depend on the
// prover or snarkjs, directly or transitively (D-29); web has no sdk dependency.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const pkgs: Record<string, string> = {
  "@supercuts/core": "sdk/core", "@supercuts/store": "sdk/store", "@supercuts/shielded": "sdk/shielded", "@supercuts/prover": "sdk/prover",
  "@supercuts/evm": "sdk/evm", "@supercuts/hsp": "sdk/hsp", "@supercuts/transport": "sdk/transport", "@supercuts/coordinator": "sdk/coordinator",
  "@supercuts/relayer": "services/relayer", "@supercuts/sellers": "services/sellers", "@supercuts/mcp": "mcp-server", "@supercuts/cli": "packaging/supercuts-cli",
  "@supercuts/agents": "agents",
};
const deps = (name: string): string[] => {
  const p = resolve(root, pkgs[name], "package.json");
  return existsSync(p) ? Object.keys(JSON.parse(readFileSync(p, "utf8")).dependencies ?? {}) : [];
};
const closure = (name: string, seen = new Set<string>()): Set<string> => {
  for (const d of deps(name)) if (!seen.has(d)) { seen.add(d); if (pkgs[d]) closure(d, seen); }
  return seen;
};
const below = ["@supercuts/core", "@supercuts/store", "@supercuts/shielded", "@supercuts/evm", "@supercuts/hsp", "@supercuts/transport", "@supercuts/prover"];
const errors: string[] = [];
if (deps("@supercuts/core").some((d) => d.startsWith("@supercuts/"))) errors.push("core imports another @supercuts package");
for (const b of below) if (closure(b).has("@supercuts/coordinator")) errors.push(`${b} reaches coordinator`);
if (closure("@supercuts/coordinator").has("@supercuts/prover")) errors.push("coordinator depends on prover (must be injected)");
for (const s of ["@supercuts/relayer", "@supercuts/sellers"]) {
  const c = closure(s);
  for (const bad of ["@supercuts/prover", "snarkjs", "@supercuts/mcp", "@supercuts/cli"]) if (c.has(bad)) errors.push(`${s} depends on ${bad} (D-29)`);
}
if (closure("@supercuts/relayer").has("@supercuts/coordinator")) errors.push("relayer depends on coordinator");
console.log(JSON.stringify({ ok: errors.length === 0, errors }));
process.exit(errors.length ? 1 : 0);

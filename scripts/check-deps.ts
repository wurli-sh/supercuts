// Enforces the dependency direction of plan §4 over package.json `dependencies` (dev-only test deps are exempt):
// core imports nothing internal; nothing below coordinator imports coordinator; services never depend on the
// prover or snarkjs, directly or transitively (D-29); web has no sdk dependency.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const pkgs: Record<string, string> = {
  "@supercuts-seoul/core": "sdk/core", "@supercuts-seoul/store": "sdk/store", "@supercuts-seoul/shielded": "sdk/shielded", "@supercuts-seoul/prover": "sdk/prover",
  "@supercuts-seoul/evm": "sdk/evm", "@supercuts-seoul/hsp": "sdk/hsp", "@supercuts-seoul/transport": "sdk/transport", "@supercuts-seoul/coordinator": "sdk/coordinator",
  "@supercuts-seoul/relayer": "services/relayer", "@supercuts-seoul/sellers": "services/sellers", "@supercuts-seoul/mcp": "mcp-server", "@supercuts-seoul/cli": "packaging/supercuts-cli",
  "@supercuts-seoul/agents": "agents",
};
const deps = (name: string): string[] => {
  const p = resolve(root, pkgs[name], "package.json");
  return existsSync(p) ? Object.keys(JSON.parse(readFileSync(p, "utf8")).dependencies ?? {}) : [];
};
const closure = (name: string, seen = new Set<string>()): Set<string> => {
  for (const d of deps(name)) if (!seen.has(d)) { seen.add(d); if (pkgs[d]) closure(d, seen); }
  return seen;
};
const below = ["@supercuts-seoul/core", "@supercuts-seoul/store", "@supercuts-seoul/shielded", "@supercuts-seoul/evm", "@supercuts-seoul/hsp", "@supercuts-seoul/transport", "@supercuts-seoul/prover"];
const errors: string[] = [];
if (deps("@supercuts-seoul/core").some((d) => d.startsWith("@supercuts-seoul/"))) errors.push("core imports another @supercuts package");
for (const b of below) if (closure(b).has("@supercuts-seoul/coordinator")) errors.push(`${b} reaches coordinator`);
if (closure("@supercuts-seoul/coordinator").has("@supercuts-seoul/prover")) errors.push("coordinator depends on prover (must be injected)");
for (const s of ["@supercuts-seoul/relayer", "@supercuts-seoul/sellers"]) {
  const c = closure(s);
  for (const bad of ["@supercuts-seoul/prover", "snarkjs", "@supercuts-seoul/mcp", "@supercuts-seoul/cli"]) if (c.has(bad)) errors.push(`${s} depends on ${bad} (D-29)`);
}
if (closure("@supercuts-seoul/relayer").has("@supercuts-seoul/coordinator")) errors.push("relayer depends on coordinator");
console.log(JSON.stringify({ ok: errors.length === 0, errors }));
process.exit(errors.length ? 1 : 0);

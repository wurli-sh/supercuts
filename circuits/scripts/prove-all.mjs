// G1.2: prove + verify all three circuits (default scenario) with the chosen prover(s). With
// --prover=both, RapidSnark and snarkjs public signals must match; a benchmark is written (U-7).
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildDir } from "./lib.mjs";
import { prove } from "./prover.mjs";
import { buildScenario, str } from "./scenario.mjs";
import { rapidsnarkAvailable } from "./setup-rapidsnark.mjs";

const mode = (process.argv.find((a) => a.startsWith("--prover=")) ?? "--prover=snarkjs").slice(9);
const modes = mode === "both" ? ["snarkjs", "rapidsnark"] : [mode];
if (modes.includes("rapidsnark") && !rapidsnarkAvailable()) {
  console.error("rapidsnark not installed/pinned: run `node scripts/setup-rapidsnark.mjs` (needs an owner-approved pin)");
  process.exit(1);
}
const S = await buildScenario();
const bench = resolve(buildDir, "benchmarks");
mkdirSync(bench, { recursive: true });
const summary = {};
for (const [name, input] of [["deposit", S.deposit], ["transfer", S.transfer], ["withdraw", S.withdraw]]) {
  const runs = {};
  for (const m of modes) {
    const r = await prove(name, str(input), resolve(buildDir, "proofs"), m);
    runs[r.prover] = { ms: r.ms, peakRssKb: r.peakRssKb, publicSignals: r.publicSignals };
  }
  if (new Set(Object.values(runs).map((r) => JSON.stringify(r.publicSignals))).size !== 1) throw new Error(`${name}: prover public signals differ`);
  summary[name] = Object.fromEntries(Object.entries(runs).map(([k, v]) => [k, { ms: v.ms, peakRssKb: v.peakRssKb }]));
  writeFileSync(resolve(bench, `${name}.json`), JSON.stringify(summary[name], null, 2) + "\n");
  console.log(name, JSON.stringify(summary[name]));
}
console.log(JSON.stringify({ ok: true, provers: modes, summary }));

process.exit(0); // snarkjs keeps wasm worker threads alive

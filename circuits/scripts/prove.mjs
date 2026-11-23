// Usage: node prove.mjs <circuit> <input.json> <outDir> [--prover=snarkjs|rapidsnark|auto|both]
import { readFileSync } from "node:fs";
import { prove } from "./prover.mjs";

const [name, inputFile, outDir, flag = "--prover=snarkjs"] = process.argv.slice(2);
if (!name || !inputFile || !outDir) throw new Error("usage: prove.mjs <circuit> <input.json> <outDir> [--prover=...]");
const mode = flag.replace("--prover=", "");
const input = JSON.parse(readFileSync(inputFile, "utf8"));
const results = [];
for (const m of mode === "both" ? ["snarkjs", "rapidsnark"] : [mode]) {
  const r = await prove(name, input, outDir, m);
  results.push({ prover: r.prover, ms: r.ms, peakRssKb: r.peakRssKb, publicSignals: r.publicSignals });
}
if (results.length === 2 && JSON.stringify(results[0].publicSignals) !== JSON.stringify(results[1].publicSignals)) {
  throw new Error("snarkjs and rapidsnark public signals differ");
}
console.log(JSON.stringify(results.map(({ publicSignals, ...rest }) => rest)));

process.exit(0); // snarkjs keeps wasm worker threads alive

// Child process: snarkjs fullProve, so the parent's event loop stays free and memory is released after each proof.
import { readFileSync, writeFileSync } from "node:fs";
import * as snarkjs from "snarkjs";

const [wasm, zkey, inputPath, outPath] = process.argv.slice(2);
const { proof, publicSignals } = await snarkjs.groth16.fullProve(JSON.parse(readFileSync(inputPath, "utf8")), wasm, zkey);
writeFileSync(outPath, JSON.stringify({ proof, publicSignals }));
process.exit(0);

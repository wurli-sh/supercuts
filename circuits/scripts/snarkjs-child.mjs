// Child process for prover.mjs: snarkjs fullProve, so peak RSS can be sampled externally.
import { readFileSync, writeFileSync } from "node:fs";
import * as snarkjs from "snarkjs";
import { paths } from "./lib.mjs";

const [name, inputPath, proofPath, publicPath] = process.argv.slice(2);
const p = paths(name);
const { proof, publicSignals } = await snarkjs.groth16.fullProve(JSON.parse(readFileSync(inputPath, "utf8")), p.wasm, p.zkey);
writeFileSync(proofPath, JSON.stringify(proof));
writeFileSync(publicPath, JSON.stringify(publicSignals));
process.exit(0);

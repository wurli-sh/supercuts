// Compiles the three circuits, prints constraint counts (U-7 part 1), and records
// r1cs/wasm hashes in config/artifacts.json.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import * as snarkjs from "snarkjs";
import { CIRCUITS, buildDir, circuitsDir, paths, readArtifacts, sha256, writeArtifacts } from "./lib.mjs";

mkdirSync(buildDir, { recursive: true });
const artifacts = readArtifacts();
artifacts.toolchain = { circom: "2.2.3", circomlib: "2.0.5", circomlibjs: "0.1.7", snarkjs: "0.7.6" };
for (const name of CIRCUITS) {
  execFileSync("circom", [`${name}.circom`, "--r1cs", "--wasm", "-l", "node_modules", "-l", "lib", "-o", "build"],
    { cwd: circuitsDir, stdio: "inherit" });
  const p = paths(name);
  const info = await snarkjs.r1cs.info(p.r1cs, { debug() {}, info() {}, error: console.error, warn() {} });
  const entry = (artifacts.circuits[name] ??= {});
  Object.assign(entry, {
    constraints: info.nConstraints,
    publicInputs: info.nPubInputs,
    privateInputs: info.nPrvInputs,
    r1csSha256: sha256(readFileSync(p.r1cs)),
    wasmSha256: sha256(readFileSync(p.wasm)),
  });
  console.log(`${name}: ${info.nConstraints} constraints, ${info.nPubInputs} public inputs`);
}
writeArtifacts(artifacts);

import { createHash } from "node:crypto";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

export const circuitsDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const repoRoot = resolve(circuitsDir, "..");
export const buildDir = resolve(circuitsDir, "build");
export const artifactsPath = resolve(repoRoot, "config/artifacts.json");
export const CIRCUITS = ["deposit", "transfer", "withdraw"];
export const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

export function readArtifacts() {
  return existsSync(artifactsPath) ? JSON.parse(readFileSync(artifactsPath, "utf8")) : { circuits: {} };
}
export function writeArtifacts(obj) {
  mkdirSync(dirname(artifactsPath), { recursive: true });
  writeFileSync(artifactsPath, `${JSON.stringify(obj, null, 2)}\n`);
}
export const paths = (name) => ({
  r1cs: resolve(buildDir, `${name}.r1cs`),
  wasm: resolve(buildDir, `${name}_js/${name}.wasm`),
  zkey: resolve(buildDir, `${name}.zkey`),
  vkey: resolve(buildDir, `${name}-vkey.json`),
});

import { runInNewContext } from "node:vm";
/** Circom emits CommonJS witness_calculator.js inside an ESM package; load it in a VM context. */
export async function loadCalculator(name) {
  const module = { exports: {} };
  runInNewContext(readFileSync(resolve(buildDir, `${name}_js/witness_calculator.js`), "utf8"), {
    module, WebAssembly, console: { log() { throw new Error("unexpected witness diagnostic"); } },
  });
  return module.exports(readFileSync(paths(name).wasm));
}

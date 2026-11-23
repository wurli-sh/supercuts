// Prover runner: snarkjs (default) and RapidSnark (opt-in). Every proof is verified by snarkjs
// against the pinned vkey; a zkey whose SHA-256 differs from config/artifacts.json is refused.
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import * as snarkjs from "snarkjs";
import { paths, readArtifacts, sha256 } from "./lib.mjs";
import { rapidsnarkAvailable, rapidsnarkBin } from "./setup-rapidsnark.mjs";

export function checkedZkey(name) {
  const p = paths(name);
  const pin = readArtifacts().circuits[name];
  const actual = sha256(readFileSync(p.zkey));
  if (!pin?.zkeySha256 || pin.zkeySha256 !== actual) throw new Error(`${name}: zkey sha256 ${actual} != pinned ${pin?.zkeySha256}`);
  if (pin.vkeySha256 !== sha256(readFileSync(p.vkey))) throw new Error(`${name}: vkey hash mismatch`);
  return { p, vkey: JSON.parse(readFileSync(p.vkey, "utf8")) };
}

/** Run a child, sampling peak RSS (KiB) from /proc VmHWM. */
async function runChild(cmd, args) {
  let kb = 0;
  const started = Date.now();
  const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
  const t = setInterval(() => {
    try {
      const m = readFileSync(`/proc/${child.pid}/status`, "utf8").match(/VmHWM:\s+(\d+)/);
      if (m) kb = Math.max(kb, Number(m[1]));
    } catch {}
  }, 25);
  let err = "";
  child.stderr.on("data", (d) => (err += d));
  child.stdout.on("data", () => {});
  const code = await new Promise((r) => child.on("close", r));
  clearInterval(t);
  if (code !== 0) throw new Error(`${cmd} exited ${code}: ${err.slice(0, 400)}`);
  return { ms: Date.now() - started, peakRssKb: kb };
}

export async function prove(name, input, outDir, prover = "snarkjs") {
  if (prover === "auto") prover = rapidsnarkAvailable() ? "rapidsnark" : "snarkjs";
  const { p, vkey } = checkedZkey(name);
  mkdirSync(outDir, { recursive: true });
  const inputPath = resolve(outDir, `${name}-input.json`);
  writeFileSync(inputPath, JSON.stringify(input));
  const proofPath = resolve(outDir, `${name}-${prover}-proof.json`);
  const publicPath = resolve(outDir, `${name}-${prover}-public.json`);
  let stats;
  if (prover === "snarkjs") {
    stats = await runChild("node", [resolve(import.meta.dirname, "snarkjs-child.mjs"), name, inputPath, proofPath, publicPath]);
  } else if (prover === "rapidsnark") {
    if (!rapidsnarkAvailable()) throw new Error("rapidsnark not installed or hash mismatch");
    const wtns = resolve(outDir, `${name}.wtns`);
    const t0 = Date.now();
    await snarkjs.wtns.calculate(input, p.wasm, wtns);
    const witnessMs = Date.now() - t0;
    const r = await runChild(rapidsnarkBin, [p.zkey, wtns, proofPath, publicPath]);
    stats = { ms: witnessMs + r.ms, peakRssKb: r.peakRssKb }; // peak RSS is the prover process only
  } else throw new Error(`unknown prover ${prover}`);
  const proof = JSON.parse(readFileSync(proofPath, "utf8"));
  const publicSignals = JSON.parse(readFileSync(publicPath, "utf8"));
  if (!(await snarkjs.groth16.verify(vkey, publicSignals, proof))) throw new Error(`${name}: ${prover} proof failed snarkjs verification`);
  const calldata = JSON.parse(`[${await snarkjs.groth16.exportSolidityCallData(proof, publicSignals)}]`);
  return { prover, proof, publicSignals, calldata, ...stats };
}

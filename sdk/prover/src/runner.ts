// Prover runner (D-9, D-29): snarkjs by default, RapidSnark opt-in. Every zkey is hash-checked before use and every
// proof is verified by snarkjs before it is returned. Runs only in local processes (CLI, MCP, e2e).
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import * as snarkjs from "snarkjs";
import type { CircuitInput, CircuitName, ProofCalldata, Prover } from "@supercuts-seoul/shielded";
import artifactsJson from "../../../config/artifacts.json" with { type: "json" };
import { RELEASE, sha256File } from "./installer.ts";

const run = promisify(execFile);
const str = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));

export interface ProverOptions {
  dir: string; // installed artifacts (ensureArtifacts)
  kind?: "snarkjs" | "rapidsnark" | "auto";
  rapidsnarkBin?: string;
  onTiming?: (circuit: CircuitName, ms: number, kind: string) => void;
}

export function rapidsnarkUsable(bin?: string): boolean {
  if (!bin || !existsSync(bin)) return false;
  const pin = (artifactsJson.rapidsnark.platforms as Record<string, { binarySha256: string }>)[`${process.platform}-${process.arch}`];
  return Boolean(pin) && sha256Sync(bin) === pin.binarySha256;
}
// snarkjs caches a multi-threaded bn128 curve on globalThis and never stops its workers, which keeps a library caller's
// process alive after the last proof. Terminate it once no verification is running (the next verify rebuilds it).
let verifying = 0;
async function verifyReleasingCurve(vkey: unknown, publicSignals: string[], proof: unknown): Promise<boolean> {
  verifying++;
  try {
    return await snarkjs.groth16.verify(vkey as never, publicSignals, proof as never);
  } finally {
    if (--verifying === 0) await (globalThis as { curve_bn128?: { terminate(): Promise<void> } | null }).curve_bn128?.terminate();
  }
}
const sha256Sync = (p: string) => createHash("sha256").update(readFileSync(p)).digest("hex");

export function createProver(o: ProverOptions): Prover & { kind: string } {
  const verified = new Map<string, unknown>();
  const kind = o.kind === "auto" ? (rapidsnarkUsable(o.rapidsnarkBin) ? "rapidsnark" : "snarkjs") : (o.kind ?? "snarkjs");
  if (kind === "rapidsnark" && !rapidsnarkUsable(o.rapidsnarkBin)) throw new Error("rapidsnark not installed or hash mismatch");

  async function checked(circuit: CircuitName) {
    if (!verified.has(circuit)) {
      for (const ext of ["wasm", "zkey", "vkey.json"]) {
        const name = `${circuit}.${ext}`;
        const got = await sha256File(join(o.dir, name));
        if (got !== RELEASE.assets[name].sha256) throw new Error(`${name}: hash mismatch, run \`supercuts proofs install\``);
      }
      verified.set(circuit, JSON.parse(readFileSync(join(o.dir, `${circuit}.vkey.json`), "utf8")));
    }
    return verified.get(circuit);
  }

  return {
    kind,
    async prove(circuit: CircuitName, input: CircuitInput): Promise<ProofCalldata> {
      const vkey = await checked(circuit);
      const wasm = join(o.dir, `${circuit}.wasm`);
      const zkey = join(o.dir, `${circuit}.zkey`);
      const tmp = mkdtempSync(join(tmpdir(), "sc-prove-"));
      const t0 = Date.now();
      try {
        const inputPath = join(tmp, "input.json");
        writeFileSync(inputPath, str(input), { mode: 0o600 }); // the witness holds the spend secret
        let proof: unknown;
        let publicSignals: string[];
        if (kind === "snarkjs") {
          const out = join(tmp, "out.json");
          await run(process.execPath, [resolve(import.meta.dirname, import.meta.url.endsWith(".ts") ? "child.ts" : "child.js"), wasm, zkey, inputPath, out], { maxBuffer: 1 << 24 });
          ({ proof, publicSignals } = JSON.parse(readFileSync(out, "utf8")));
        } else {
          const wtns = join(tmp, "w.wtns");
          await snarkjs.wtns.calculate(input, wasm, wtns);
          await run(o.rapidsnarkBin!, [zkey, wtns, join(tmp, "proof.json"), join(tmp, "public.json")]);
          proof = JSON.parse(readFileSync(join(tmp, "proof.json"), "utf8"));
          publicSignals = JSON.parse(readFileSync(join(tmp, "public.json"), "utf8"));
        }
        if (!(await verifyReleasingCurve(vkey, publicSignals, proof))) throw new Error(`${circuit}: proof failed snarkjs verification`);
        const [a, b, c, pub] = JSON.parse(`[${await snarkjs.groth16.exportSolidityCallData(proof, publicSignals)}]`) as [string[], string[][], string[], string[]];
        o.onTiming?.(circuit, Date.now() - t0, kind);
        return {
          a: [BigInt(a[0]), BigInt(a[1])], b: [[BigInt(b[0][0]), BigInt(b[0][1])], [BigInt(b[1][0]), BigInt(b[1][1])]],
          c: [BigInt(c[0]), BigInt(c[1])], input: pub.map(BigInt),
        };
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
    },
  };
}

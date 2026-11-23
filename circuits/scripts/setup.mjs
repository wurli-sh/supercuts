// Trusted setup (P1.2): ptau download+verify, groth16 setup, two random contributions,
// final beacon from an HSK mainnet block chosen AFTER the contributions, export vkey + verifier.
// Hackathon setup, NOT a production ceremony (D-20 names it as a trusted piece).
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { resolve } from "node:path";
import * as snarkjs from "snarkjs";
import { CIRCUITS, buildDir, circuitsDir, paths, readArtifacts, repoRoot, sha256, writeArtifacts } from "./lib.mjs";

const PTAU_POWER = 17; // constraints(transfer)=50343 -> log2+1 = 16.6 -> 17 (plan U-8)
// U-8: the Hermez bucket (storage.googleapis.com/zkevm/ptau) returns 403 AccessDenied (2026-11-23),
// so we use the PSE perpetual powers of tau (contribution 0080, phase-2 prepared). PSE publishes no
// per-file hash, so this BLAKE2b-512 is pinned on first download (TOFU) and recorded in decisions.md.
const PTAU_URL = `https://pse-trusted-setup-ppot.s3.eu-central-1.amazonaws.com/pot28_0080/ppot_0080_${PTAU_POWER}.ptau`;
const PTAU_BLAKE2B =
  "3010cec42bdd1583bb4477dfa1b11853a67e8611feaa39cd7b3311a353b3e1d8b3f318509d75208078dc6887500b61f3f46bc72c61abbb624bec3bad5ef16012";
const HSK_RPC = process.env.HSK_MAINNET_RPC ?? "https://mainnet.hsk.xyz";
const VERIFIER_NAMES = { deposit: "DepositVerifier", transfer: "TransferVerifier", withdraw: "WithdrawVerifier" };
const quiet = { debug() {}, info() {}, warn: console.warn, error: console.error };

const blake2b = (file) => new Promise((ok, no) => {
  const h = createHash("blake2b512");
  createReadStream(file).on("data", (d) => h.update(d)).on("end", () => ok(h.digest("hex"))).on("error", no);
});

mkdirSync(buildDir, { recursive: true });
const ptau = resolve(buildDir, `ppot_0080_${PTAU_POWER}.ptau`);
if (!existsSync(ptau)) {
  console.log(`downloading ${PTAU_URL}`);
  const res = await fetch(PTAU_URL);
  if (!res.ok) throw new Error(`ptau download failed: ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(ptau));
}
const ptauHash = await blake2b(ptau);
if (ptauHash !== PTAU_BLAKE2B) {
  rmSync(ptau);
  throw new Error(`ptau BLAKE2b mismatch: got ${ptauHash}`);
}
console.log("ptau BLAKE2b verified");

const artifacts = readArtifacts();
const tmp = resolve(buildDir, "tmp");
mkdirSync(tmp, { recursive: true });
const evidence = { date: new Date().toISOString(), ptau: { url: PTAU_URL, power: PTAU_POWER, blake2b: ptauHash }, circuits: {} };

// Two contributions per circuit, entropy never logged or written.
const contributionHashes = {};
for (const name of CIRCUITS) {
  const p = paths(name);
  const z0 = resolve(tmp, `${name}_0000.zkey`);
  await snarkjs.zKey.newZKey(p.r1cs, ptau, z0, quiet);
  let prev = z0;
  contributionHashes[name] = [];
  for (const i of [1, 2]) {
    const next = resolve(tmp, `${name}_000${i}.zkey`);
    const h = await snarkjs.zKey.contribute(prev, next, `supercuts-contribution-${i}`, randomBytes(64).toString("hex"), quiet);
    contributionHashes[name].push(Buffer.from(h).toString("hex"));
    prev = next;
  }
}

// Beacon: a block that did not exist when the contributions finished.
async function rpc(method, params) {
  const r = await fetch(HSK_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const j = await r.json();
  if (j.error) throw new Error(JSON.stringify(j.error));
  return j.result;
}
// A finalized block cannot be reorged, so the beacon is reproducible (the first run used `latest`).
const block = await rpc("eth_getBlockByNumber", ["finalized", false]);
const latest = BigInt(block.number);
const beacon = { chain: "hsk-mainnet", rpc: HSK_RPC, number: Number(latest), hash: block.hash };
const beaconHex = block.hash.slice(2);
console.log(`beacon block ${beacon.number} ${beacon.hash}`);

for (const name of CIRCUITS) {
  const p = paths(name);
  await snarkjs.zKey.beacon(resolve(tmp, `${name}_0002.zkey`), p.zkey, "supercuts-beacon", beaconHex, 10, quiet);
  const ok = await snarkjs.zKey.verifyFromR1cs(p.r1cs, ptau, p.zkey, quiet);
  if (!ok) throw new Error(`${name}: zkey verification failed`);
  const vkey = await snarkjs.zKey.exportVerificationKey(p.zkey, quiet);
  writeFileSync(p.vkey, JSON.stringify(vkey, null, 2));
  const solPath = resolve(repoRoot, `contracts/evm/src/verifiers/${VERIFIER_NAMES[name]}.sol`);
  execFileSync(resolve(circuitsDir, "node_modules/.bin/snarkjs"), ["zkey", "export", "solidityverifier", p.zkey, solPath], { stdio: "inherit" });
  const sol = readFileSync(solPath, "utf8").replace("contract Groth16Verifier", `contract ${VERIFIER_NAMES[name]}`);
  writeFileSync(solPath, sol);

  const entry = artifacts.circuits[name];
  Object.assign(entry, {
    zkeySha256: sha256(readFileSync(p.zkey)),
    vkeySha256: sha256(readFileSync(p.vkey)),
    verifierSha256: sha256(readFileSync(solPath)),
  });
  evidence.circuits[name] = { contributions: contributionHashes[name], zkeySha256: entry.zkeySha256, vkeySha256: entry.vkeySha256, verifierSha256: entry.verifierSha256 };
}
rmSync(tmp, { recursive: true, force: true }); // delete intermediate zkeys (toxic waste)
artifacts.ptau = { url: PTAU_URL, power: PTAU_POWER, blake2b: ptauHash };
artifacts.setup = { kind: "hackathon-2-contributions+beacon", beacon, date: evidence.date };
writeArtifacts(artifacts);
evidence.beacon = beacon;
const out = resolve(repoRoot, `docs/evidence/setup-${evidence.date.slice(0, 10)}.json`);
mkdirSync(resolve(repoRoot, "docs/evidence"), { recursive: true });
writeFileSync(out, JSON.stringify(evidence, null, 2) + "\n");
console.log("setup done ->", out);

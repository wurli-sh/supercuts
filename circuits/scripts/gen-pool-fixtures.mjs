// Generates real Groth16 proofs bound to the deterministic Foundry test deployment, written to
// fixtures/pool.json (public data only). The addresses are fixed by contracts/evm/test/PoolBase.t.sol:
// test contract 0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496 deploys at nonces 1000.. in a fixed order.
import { mkdirSync, writeFileSync } from "node:fs";
import { poseidonContract } from "circomlibjs";
import { resolve } from "node:path";
import { getContractAddress } from "viem";
import { circuitsDir, buildDir } from "./lib.mjs";
import { prove } from "./prover.mjs";
import { buildScenario, str } from "./scenario.mjs";

const TEST_CONTRACT = "0x7FA9385bE102ac3EAc297483Dd6233D62b3e1496";
export const NONCE_BASE = 1000n; // poseidon, depositV, transferV, withdrawV, token, pool
const addr = (i) => getContractAddress({ from: TEST_CONTRACT, nonce: NONCE_BASE + BigInt(i) });
const token = addr(4);
const pool = addr(5);

const S = await buildScenario({
  chainId: 31337n, contractAddress: BigInt(pool), asset: BigInt(token), verifierVersion: 1n,
  recipient: BigInt("0x00000000000000000000000000000000000cafe0"),
});
const out = { chainId: 31337, token, pool, nonceBase: Number(NONCE_BASE), proofs: {} };
const dir = resolve(buildDir, "proofs-pool");
for (const [key, circuit, input] of [
  ["deposit1", "deposit", S.deposit], ["deposit2", "deposit", S.deposit2], ["transfer", "transfer", S.transfer],
  ["withdraw", "withdraw", S.withdraw], ["withdrawFull", "withdraw", S.withdrawFull],
]) {
  const r = await prove(circuit, str(input), resolve(dir, key), "snarkjs");
  const [a, b, c, pub] = r.calldata;
  out.proofs[key] = { a, b, c, input: pub, ms: r.ms };
  console.log(key, `${r.ms}ms`);
}
// Fork fixture: HSK mainnet (177) with the real USDC.e, same deterministic pool address.
const USDCE = "0x054ed45810DbBAb8B27668922D110669c9D88D0a";
const F = await buildScenario({ chainId: 177n, contractAddress: BigInt(pool), asset: BigInt(USDCE), verifierVersion: 1n, inputAmount: 1_000_000n, amount: 1_000_000n });
const fr = await prove("deposit", str(F.deposit), resolve(dir, "fork"), "snarkjs");
{ const [a, b, c, pub] = fr.calldata; out.fork = { chainId: 177, asset: USDCE, pool, deposit: { a, b, c, input: pub, amount: "1000000" } }; }

// Poseidon(2) creation bytecode (circomlibjs) for the Foundry tests
mkdirSync(resolve(circuitsDir, "fixtures"), { recursive: true });
writeFileSync(resolve(circuitsDir, "fixtures/poseidon2.creation.hex"), poseidonContract.createCode(2));

// Poseidon known-answer vectors (sdk/core), inputs are decimal strings
const ps = S.poseidon;
const vec = [[0n, 0n], [1n, 2n], [123456789n, 987654321n], [S.buyer[0], S.buyer[1]], [S.domain, 2010n]];
const kat = { function: "poseidon2", vectors: vec.map((v) => ({ inputs: v.map(String), output: ps(v).toString() })) };
const katDir = resolve(circuitsDir, "../sdk/core/test/fixtures");
mkdirSync(katDir, { recursive: true });
writeFileSync(resolve(katDir, "poseidon.json"), JSON.stringify(kat, null, 2) + "\n");

const file = resolve(circuitsDir, "fixtures/pool.json");
mkdirSync(resolve(circuitsDir, "fixtures"), { recursive: true });
writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
console.log("wrote", file);

process.exit(0); // snarkjs keeps wasm worker threads alive

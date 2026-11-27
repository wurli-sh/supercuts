// Usage: bun scripts/check-deployment.ts <network> [--rpc <url>]. Exits non-zero on any failed check.
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, getContractAddress, http, keccak256, encodeAbiParameters, getAddress, type Address } from "viem";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [network, ...rest] = process.argv.slice(2);
const net = JSON.parse(readFileSync(resolve(root, "config/networks.json"), "utf8")).networks[network];
const d = JSON.parse(readFileSync(resolve(root, `config/deployments/${network}.json`), "utf8"));
const rpc = rest.includes("--rpc") ? rest[rest.indexOf("--rpc") + 1] : net.rpc;
const c = createPublicClient({ transport: http(rpc) });

const poolAbi = [
  { type: "function", name: "asset", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "verifierVersion", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "TREE_DEPTH", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "currentRoot", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "vaultImplementation", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "accountedBalance", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "depositAddress", stateMutability: "view", inputs: [{ type: "uint256" }, { type: "uint256" }], outputs: [{ type: "address" }] },
  { type: "function", name: "poseidonTwo", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "depositVerifier", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "transferVerifier", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
  { type: "function", name: "withdrawVerifier", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
] as const;
const passAbi = [
  { type: "function", name: "isAttester", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "admin", stateMutability: "view", inputs: [], outputs: [{ type: "address" }] },
] as const;

const results: { check: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail?: string) => results.push({ check: name, ok, detail });

if (Number(await c.getChainId()) !== net.chainId) throw new Error("rpc chain id mismatch");
for (const k of ["poseidon", "depositVerifier", "transferVerifier", "withdrawVerifier", "asset", "pool", "vaultImplementation", "passport"]) {
  const code = await c.getCode({ address: d[k] as Address });
  check(`code exists: ${k}`, !!code && code !== "0x");
}
const pool = d.pool as Address;
const read = <T extends string>(functionName: T, args: any[] = []) => c.readContract({ address: pool, abi: poolAbi, functionName: functionName as any, args } as any) as Promise<any>;
check("asset() matches", getAddress(await read("asset")) === getAddress(d.asset));
check("verifierVersion()==1", (await read("verifierVersion")) === 1n);
check("TREE_DEPTH()==20", (await read("TREE_DEPTH")) === 20n);
check("poseidonTwo matches", getAddress(await read("poseidonTwo")) === getAddress(d.poseidon));
for (const k of ["depositVerifier", "transferVerifier", "withdrawVerifier"] as const) check(`pool.${k}() is the recorded verifier`, getAddress(await read(k)) === getAddress(d[k]));
check("vaultImplementation matches", getAddress(await read("vaultImplementation")) === getAddress(d.vaultImplementation));
check("currentRoot() readable", typeof (await read("currentRoot")) === "bigint");
check("accountedBalance <= pool token balance", await (async () => {
  const bal = (await c.readContract({ address: d.asset, abi: [{ type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] }], functionName: "balanceOf", args: [pool] })) as bigint;
  return bal >= (await read("accountedBalance"));
})());

// verifier runtime code must match the local build
const out = (n: string) => JSON.parse(readFileSync(resolve(root, `contracts/evm/out/${n}.sol/${n}.json`), "utf8"));
for (const [k, n] of [["depositVerifier", "DepositVerifier"], ["transferVerifier", "TransferVerifier"], ["withdrawVerifier", "WithdrawVerifier"]] as const) {
  const onchain = ((await c.getCode({ address: d[k] as Address })) ?? "0x").toLowerCase();
  const built = (out(n).deployedBytecode.object as string).toLowerCase();
  check(`${k} bytecode == build`, keccak256(onchain as `0x${string}`) === keccak256(built as `0x${string}`));
}
// pool has no privileged role: no owner/admin/attester/pause selectors respond
for (const fn of ["owner()", "admin()", "attester()", "pause()", "paused()"]) {
  const sel = keccak256(new TextEncoder().encode(fn) as any).slice(0, 10) as `0x${string}`;
  const r = await c.call({ to: pool, data: sel }).then(() => true).catch(() => false);
  check(`pool has no ${fn}`, !r);
}
// passport: attester is the relayer
const relayer = (process.env.RELAYER ?? d.relayer) as Address | undefined;
check("deployment records a relayer", !!relayer);
if (relayer) check("relayer is passport attester", await c.readContract({ address: d.passport, abi: passAbi, functionName: "isAttester", args: [relayer] }) as boolean);
check("passport admin is the deployer", getAddress(await c.readContract({ address: d.passport, abi: passAbi, functionName: "admin" }) as Address) === getAddress(d.deployer));
// the deployed Poseidon(2) must equal circomlibjs on the known-answer vectors
const kat = JSON.parse(readFileSync(resolve(root, "sdk/core/test/fixtures/poseidon.json"), "utf8"));
const poseidonFunction = d.creationCodeHashes?.poseidon ? "hash" : "poseidon";
if (poseidonFunction === "hash") {
  const init = readFileSync(resolve(root, "contracts/evm/fixtures/poseidon-t3.creation.hex"), "utf8");
  // The published constructor copies the runtime from byte 0x26 and patches its leading PUSH20 with its own address.
  const runtime = init.slice(2 + 2 * 0x26);
  const expected = `0x${runtime.slice(0, 2)}${d.poseidon.slice(2).toLowerCase()}${runtime.slice(42)}`;
  check("PoseidonT3 runtime bytecode matches the pinned release", (await c.getCode({ address: d.poseidon }))?.toLowerCase() === expected);
}
const poseidonAbi = [{ type: "function", name: poseidonFunction, stateMutability: "pure", inputs: [{ type: "uint256[2]" }], outputs: [{ type: "uint256" }] }] as const;
let katOk = true;
for (const v of kat.vectors) {
  const out = await c.readContract({ address: d.poseidon, abi: poseidonAbi, functionName: poseidonFunction, args: [[BigInt(v.inputs[0]), BigInt(v.inputs[1])]] });
  if (out !== BigInt(v.output)) katOk = false;
}
check("poseidon contract matches circomlibjs KAT", katOk);
// off-chain CREATE2 clone prediction == depositAddress
const commitment = 123456789n, amount = 10_000_000n;
const salt = keccak256(encodeAbiParameters([{ type: "uint256" }, { type: "uint256" }], [commitment, amount]));
const impl = d.vaultImplementation.slice(2).toLowerCase();
const initCode = `0x3d602d80600a3d3981f3363d3d373d3d3d363d73${impl}5af43d82803e903d91602b57fd5bf3` as `0x${string}`;
const predicted = getContractAddress({ opcode: "CREATE2", from: pool, salt, bytecode: initCode });
check("depositAddress == off-chain CREATE2", getAddress(await read("depositAddress", [commitment, amount])) === getAddress(predicted));

const failed = results.filter((r) => !r.ok);
console.log(JSON.stringify({ network, ok: failed.length === 0, results }, null, 2));
process.exit(failed.length ? 1 : 0);

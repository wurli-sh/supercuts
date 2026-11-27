// Wraps `forge script Deploy`. Usage: bun scripts/deploy.ts <network> [--rpc <url>]
// env: DEPLOYER_PK (hex, never logged) or --anvil for anvil's first account; RELAYER (attester address).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, http } from "viem";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [network, ...rest] = process.argv.slice(2);
const networks = JSON.parse(readFileSync(resolve(root, "config/networks.json"), "utf8")).networks;
const net = networks[network];
if (!net) throw new Error(`unknown network ${network}`);
const rpc = rest.includes("--rpc") ? rest[rest.indexOf("--rpc") + 1] : net.rpc;
const anvil = rest.includes("--anvil");
if (net.chainId === 177 && net.asset === "mock") throw new Error("mock token refused on chain 177");
const force = rest.includes("--force");
const outFile = resolve(root, `config/deployments/${network}.json`);
if (existsSync(outFile) && !anvil && !force) throw new Error(`${outFile} exists; pass --force to redeploy (this orphans the old deployment)`);
// The RPC decides which chain we are on, not the config name: a mainnet RPC under a testnet name must not skip the guards.
const rpcChainId = Number(await createPublicClient({ transport: http(rpc) }).getChainId());
if (rpcChainId !== net.chainId) throw new Error(`RPC chain id ${rpcChainId} != ${network}'s ${net.chainId}; refusing`);
let testedDeployment: any;
if (net.chainId === 177) {
  // H-0 and D-40 require both testnet rails to pass on the deployment whose build we promote.
  const ap = resolve(root, "config/approvals.json");
  if (!existsSync(ap) || JSON.parse(readFileSync(ap, "utf8")).mainnetDeploy !== true) throw new Error("mainnet deploy needs config/approvals.json with mainnetDeploy: true (H-0)");
  testedDeployment = JSON.parse(readFileSync(resolve(root, "config/deployments/hsp-testnet.json"), "utf8"));
  const dir = resolve(root, "docs/evidence");
  const ev = existsSync(dir) ? readdirSync(dir) : [];
  // evidence must exist *and* record passing checks
  const passed = (rail: "hsp" | "eip3009") => ev.filter((f) => /^e2e-hsp-testnet-.*\.json$/.test(f)).some((f) => {
    const j = JSON.parse(readFileSync(resolve(dir, f), "utf8"));
    const checks = j.checks && typeof j.checks === "object" ? Object.values(j.checks) : [];
    return j.pass === true
      && j.rail === rail && (rail === "hsp" || j.withCrash === true)
      && j["disclosure-shielded"]?.checks?.finalized === true
      && j["disclosure-public"]?.checks?.finalized === true
      && j.deployment?.pool?.toLowerCase() === testedDeployment.pool.toLowerCase()
      && j.deployment?.passport?.toLowerCase() === testedDeployment.passport.toLowerCase()
      && checks.length > 0 && checks.every((v) => (v as { pass?: boolean }).pass === true);
  });
  if (!passed("hsp") || !passed("eip3009")) throw new Error("mainnet deploy needs passing HSP and EIP-3009 with crash recovery e2e evidence for the current hsp-testnet deployment (D-40)");
}
const relayer = process.env.RELAYER;
if (!relayer) throw new Error("RELAYER (attester address) required");
const asset = net.asset === "mock" ? "0x0000000000000000000000000000000000000000" : net.asset;
if (!/^0x[0-9a-fA-F]{40}$/.test(asset)) throw new Error(`asset for ${network} unresolved: ${asset}`);

const evm = resolve(root, "contracts/evm");
const require = createRequire(resolve(evm, "package.json"));
const poseidonSource = require.resolve("poseidon-solidity/PoseidonT3.sol");
const poseidonFixture = readFileSync(resolve(evm, "fixtures/poseidon-t3.creation.hex"), "utf8");
if (poseidonFixture !== require("poseidon-solidity").PoseidonT3.bytecode) {
  throw new Error("PoseidonT3 fixture differs from the pinned poseidon-solidity creation bytecode");
}
const sha = (p: string) => createHash("sha256").update(readFileSync(resolve(root, p))).digest("hex");
const sourceHashes = {
  pool: sha("contracts/evm/src/SupercutsShieldedPool.sol"),
  passport: sha("contracts/evm/src/SupercutsPassport.sol"),
  poseidon: sha(poseidonSource),
};
execFileSync("forge", ["build", "--skip", "test", "--quiet"], { cwd: evm, stdio: "inherit" });
const creationCodeHashes = {
  poseidon: createHash("sha256").update(Buffer.from(poseidonFixture.slice(2), "hex")).digest("hex"),
  ...Object.fromEntries(Object.entries({
    pool: "SupercutsShieldedPool", passport: "SupercutsPassport", vaultImplementation: "DepositVault",
    depositVerifier: "DepositVerifier", transferVerifier: "TransferVerifier", withdrawVerifier: "WithdrawVerifier",
  }).map(([key, name]) => {
    const code = JSON.parse(readFileSync(resolve(evm, `out/${name}.sol/${name}.json`), "utf8")).bytecode.object;
    return [key, createHash("sha256").update(Buffer.from(code.slice(2), "hex")).digest("hex")];
  })),
};
if (testedDeployment && Object.entries(creationCodeHashes).some(([key, hash]) => testedDeployment.creationCodeHashes?.[key] !== hash)) {
  throw new Error("creation bytecode differs from the tested deployment");
}
const out = resolve(root, `build/deploy-${network}.json`);
mkdirSync(resolve(root, "build"), { recursive: true });
const args = ["script", "script/Deploy.s.sol:Deploy", "--rpc-url", rpc, "--broadcast", "--slow"];
if (anvil) args.push("--unlocked", "--sender", "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266");
else if (!process.env.DEPLOYER_PK) throw new Error("DEPLOYER_PK (0x-hex, read from env by the forge script, never argv) required");
execFileSync("forge", args, {
  cwd: evm, stdio: ["ignore", "inherit", "inherit"],
  env: { ...process.env, ASSET: asset, RELAYER: relayer, DEPLOY_OUT: out },
});
const addrs = JSON.parse(readFileSync(out, "utf8"));
const client = createPublicClient({ transport: http(rpc) });
const block = await client.getBlockNumber();
const artifacts = JSON.parse(readFileSync(resolve(root, "config/artifacts.json"), "utf8"));
const deployment = {
  network, chainId: net.chainId, ...addrs, relayer, verifierVersion: 1, deployedAtOrBeforeBlock: Number(block),
  compiler: { solc: "0.8.24", optimizer: true, runs: 200, evmVersion: "paris" },
  artifactHashes: Object.fromEntries(Object.entries(artifacts.circuits).map(([k, v]: any) => [k, { zkey: v.zkeySha256, vkey: v.vkeySha256, verifier: v.verifierSha256 }])),
  sourceHashes, creationCodeHashes,
  date: new Date().toISOString(),
};
mkdirSync(resolve(root, "config/deployments"), { recursive: true });
const file = outFile;
writeFileSync(file, JSON.stringify(deployment, null, 2) + "\n");
console.log("wrote", file);

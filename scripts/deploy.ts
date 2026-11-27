// Wraps `forge script Deploy`. Usage: node scripts/deploy.ts <network> [--rpc <url>] [--dry-run]
// env: DEPLOYER_PK (hex, never logged) or --anvil for anvil's first account; RELAYER (attester address).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, formatEther, formatGwei, getAddress, http, parseAbi, parseEther, serializeTransaction, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { loadFunding, requireApproval } from "./lib/ops.ts";
import { m1Evidence, railEvidence } from "./lib/promotion.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [network, ...rest] = process.argv.slice(2);
const networks = JSON.parse(readFileSync(resolve(root, "config/networks.json"), "utf8")).networks;
const net = networks[network];
if (!net) throw new Error(`unknown network ${network}`);
const rpc = rest.includes("--rpc") ? rest[rest.indexOf("--rpc") + 1] : net.rpc;
const anvil = rest.includes("--anvil");
const dryRun = rest.includes("--dry-run");
const mainnet = net.chainId === 177;
if (mainnet && (net.asset === "mock" || anvil)) throw new Error("mainnet requires the production token and deployer");
if (dryRun && !mainnet) throw new Error("--dry-run is available for the mainnet gas check");
const force = rest.includes("--force");
const outFile = resolve(root, `config/deployments/${network}.json`);
if (existsSync(outFile) && !anvil && !force) throw new Error(`${outFile} exists; pass --force to redeploy (this orphans the old deployment)`);
// The RPC decides which chain we are on, not the config name: a mainnet RPC under a testnet name must not skip the guards.
const client = createPublicClient({ transport: http(rpc) });
const rpcChainId = await client.getChainId();
if (rpcChainId !== net.chainId) throw new Error(`RPC chain id ${rpcChainId} != ${network}'s ${net.chainId}; refusing`);
const approval = mainnet ? requireApproval("mainnetDeploy") : undefined;
let testedDeployment: any;
if (mainnet) {
  // Both rails and both M1 runs must pass on the deployment whose build we promote.
  testedDeployment = JSON.parse(readFileSync(resolve(root, "config/deployments/hsp-testnet.json"), "utf8"));
  if (!dryRun) {
    const exception = approval?.testnetRehearsalsWithPendingFinality ?? [];
    if (!railEvidence("hsp", testedDeployment, exception) || !railEvidence("eip3009", testedDeployment, exception) || m1Evidence(testedDeployment, exception).length < 2) {
      throw new Error("mainnet deploy needs passing HSP, EIP-3009 crash recovery, and both M1 rehearsals on the current hsp-testnet deployment");
    }
  }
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
if (testedDeployment && !testedDeployment.creationCodeHashes) throw new Error("testnet deployment is missing creation code hashes");
const out = resolve(root, `build/deploy-${network}.json`);
mkdirSync(resolve(root, "build"), { recursive: true });
const args = ["script", "script/Deploy.s.sol:Deploy", "--rpc-url", rpc, "--slow"];
const { DEPLOYER_PK: deployerKey, ...environment } = process.env;
const forge = (flags: string[], extraEnv: NodeJS.ProcessEnv = {}) => execFileSync("forge", [...args, ...flags], {
  cwd: evm, stdio: ["ignore", "inherit", "inherit"], env: {
    ...environment, ASSET: asset, RELAYER: relayer, DEPLOY_OUT: out,
    TESTED_CREATION_CODE_HASHES: testedDeployment ? JSON.stringify(testedDeployment.creationCodeHashes) : "",
    ...extraEnv,
  },
});

if (approval) {
  const wallets = loadFunding().wallets;
  const deployer = getAddress(wallets.deployer.address!);
  if (getAddress(relayer) !== getAddress(wallets.relayer.address!)) throw new Error("RELAYER must be the mainnet relayer in config/funding.json");
  if (!dryRun) {
    let signer: string;
    try { signer = privateKeyToAccount(deployerKey as Hex).address; } catch { throw new Error("DEPLOYER_PK must contain the configured deployer's key"); }
    if (signer !== deployer) throw new Error("DEPLOYER_PK does not match the configured deployer");
  }
  const [fee, latest, nonce] = await Promise.all([
    client.getGasPrice(), client.getBlock({ blockTag: "latest" }), client.getTransactionCount({ address: deployer, blockTag: "pending" }),
  ]);
  if (!latest.baseFeePerGas || fee < latest.baseFeePerGas) throw new Error("mainnet RPC did not provide a viable EIP-1559 fee quote");
  const tip = fee - latest.baseFeePerGas;
  args.push("--with-gas-price", fee.toString(), "--priority-gas-price", tip.toString());

  const simulation = mkdtempSync(resolve(root, "build/mainnet-deploy-"));
  const simulationOut = resolve(simulation, "deploy.json");
  forge(["--sender", deployer, "--unlocked"], { DEPLOY_OUT: simulationOut, FOUNDRY_BROADCAST: simulation });
  const plan = JSON.parse(readFileSync(resolve(simulation, "Deploy.s.sol/177/dry-run/run-latest.json"), "utf8")) as {
    transactions: { transactionType: string; transaction: { from: string; nonce: Hex; gas: Hex; input: Hex; value?: Hex } }[];
  };
  const txs = plan.transactions.map(({ transactionType, transaction: tx }, index) => {
    if (transactionType !== "CREATE" || getAddress(tx.from) !== deployer || Number(tx.nonce) !== nonce + index || BigInt(tx.value ?? "0x0") !== 0n) {
      throw new Error("mainnet simulation did not produce the expected deployer transaction sequence");
    }
    return { type: "eip1559" as const, chainId: rpcChainId, nonce: Number(tx.nonce), gas: BigInt(tx.gas), data: tx.input, maxFeePerGas: fee, maxPriorityFeePerGas: tip };
  });
  if (txs.length !== 6) throw new Error(`expected six mainnet deployment transactions, got ${txs.length}`);
  const l1Fees = await Promise.all(txs.map((tx) => client.readContract({
    address: "0x420000000000000000000000000000000000000F",
    abi: parseAbi(["function getL1Fee(bytes) view returns (uint256)"]),
    functionName: "getL1Fee", args: [serializeTransaction(tx)],
  })));
  const expectedMaximum = txs.reduce((total, tx, index) => total + tx.gas * fee + l1Fees[index], 0n);
  const cap = parseEther(String(approval.maxMainnetGasHsk));
  const [balance, pendingNonce] = await Promise.all([
    client.getBalance({ address: deployer }), client.getTransactionCount({ address: deployer, blockTag: "pending" }),
  ]);
  console.log(JSON.stringify({ feeGwei: formatGwei(fee), estimatedMaximumHsk: formatEther(expectedMaximum), approvedHsk: formatEther(cap), balanceHsk: formatEther(balance) }));
  if (expectedMaximum > cap) throw new Error("mainnet deployment estimate exceeds maxMainnetGasHsk");
  if (dryRun) process.exit(0);
  if (expectedMaximum > balance) throw new Error("mainnet deployer balance is below the capped estimate");
  if (pendingNonce !== nonce) throw new Error("mainnet deployer nonce changed during simulation");
}
if (anvil) forge(["--broadcast", "--unlocked", "--sender", "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266"]);
else {
  if (!deployerKey) throw new Error("DEPLOYER_PK (0x-hex, read from env by the forge script, never argv) required");
  forge(["--broadcast"], { DEPLOYER_PK: deployerKey });
}
const addrs = JSON.parse(readFileSync(out, "utf8"));
const block = await client.getBlockNumber();
const artifacts = JSON.parse(readFileSync(resolve(root, "config/artifacts.json"), "utf8"));
const deployment = {
  network, chainId: net.chainId, ...addrs, relayer, verifierVersion: 1, deployedAtOrBeforeBlock: Number(block),
  compiler: { solc: "0.8.24", optimizer: true, runs: 200, evmVersion: "paris" },
  artifactHashes: Object.fromEntries(Object.entries(artifacts.circuits).map(([k, v]: any) => [k, { zkey: v.zkeySha256, vkey: v.vkeySha256, verifier: v.verifierSha256 }])),
  sourceHashes,
  date: new Date().toISOString(),
};
mkdirSync(resolve(root, "config/deployments"), { recursive: true });
const file = outFile;
writeFileSync(file, JSON.stringify(deployment, null, 2) + "\n");
console.log("wrote", file);

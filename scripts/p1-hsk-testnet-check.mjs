// P1.5.4 hsk-testnet smoke on the real HSK testnet node (133): uses the deployment in config/deployments/hsk-testnet.json, fund a vault by EIP-3009 (third party submits),
// claimDeposit -> transferPrivate -> partial withdraw with real proofs. Writes docs/evidence/p1-hsk-testnet-<date>.json.
// Usage: node scripts/p1-hsk-testnet-check.mjs   (starts and stops its own anvil on :8545)
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { mnemonicToAccount, generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { defineChain } from "viem";
import { homedir } from "node:os";
import { buildScenario, str } from "../circuits/scripts/scenario.mjs";
import { prove } from "../circuits/scripts/prover.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RPC = "https://testnet.hsk.xyz";
const chain = defineChain({ id: 133, name: "HashKey Chain Testnet", nativeCurrency: { name: "HSK", symbol: "HSK", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const stop = () => {};
const pub = createPublicClient({ chain, transport: http(RPC) });
const wf = (n) => JSON.parse(readFileSync(resolve(homedir(), `.supercuts/wallets/${n}.json`), "utf8"));

const relayer = privateKeyToAccount(wf("relayer").privateKey);
const admin = relayer; // mock token mint is permissionless; the relayer pays gas
const payer = privateKeyToAccount(generatePrivateKey()); // holds no gas: third party submits
const recipient = privateKeyToAccount(generatePrivateKey()).address;
const wallet = (account) => createWalletClient({ account, chain, transport: http(RPC) });

const d = JSON.parse(readFileSync(resolve(root, "config/deployments/hsk-testnet.json"), "utf8"));
if (await pub.getChainId() !== 133) throw new Error("wrong chain");

const tokenAbi = parseAbi([
  "function mint(address,uint256)", "function balanceOf(address) view returns (uint256)",
  "function transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,uint8,bytes32,bytes32)",
]);
const poolAbi = parseAbi([
  "function depositAddress(uint256,uint256) view returns (address)", "function accountedBalance() view returns (uint256)",
  "function nextLeafIndex() view returns (uint256)",
  "function claimDeposit(uint256[2],uint256[2][2],uint256[2],uint256[6])",
  "function transferPrivate(uint256[2],uint256[2][2],uint256[2],uint256[11])",
  "function withdraw(uint256[2],uint256[2][2],uint256[2],uint256[9])",
]);
const evidence = { network: "hsk-testnet", date: new Date().toISOString(), deployment: d, steps: {} };
const send = async (name, hash) => {
  const t0 = Date.now();
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 120_000 });
  if (r.status !== "success") throw new Error(`${name} reverted`);
  evidence.steps[name] = { tx: hash, block: Number(r.blockNumber), gasUsed: Number(r.gasUsed), confirmMs: Date.now() - t0 };
};

const S = await buildScenario({ chainId: 133n, contractAddress: BigInt(d.pool), asset: BigInt(d.asset), verifierVersion: 1n, recipient: BigInt(recipient) });
const dep = BigInt(S.deposit.amount);
const leavesBefore = Number(await pub.readContract({ address: d.pool, abi: poolAbi, functionName: "nextLeafIndex" }));
if (leavesBefore !== 0) throw new Error("pool is not empty: the scenario proofs assume an empty tree. Redeploy first (scripts/deploy.ts hsk-testnet --force).");
const proofDir = resolve(root, "circuits/build/proofs-hsk-testnet");
const t0 = Date.now();
const P = {};
for (const [k, c, i] of [["deposit", "deposit", S.deposit], ["transfer", "transfer", S.transfer], ["withdraw", "withdraw", S.withdraw]]) {
  P[k] = (await prove(c, str(i), resolve(proofDir, k), "snarkjs")).calldata;
  evidence.steps[`prove-${k}`] = { ms: Date.now() - t0 };
}
const vault = await pub.readContract({ address: d.pool, abi: poolAbi, functionName: "depositAddress", args: [S.deposit.noteCommitment, dep] });

// payer gets tokens (test mint), signs EIP-3009 to the vault; the relayer submits (payer holds no gas)
await send("mint-payer", await wallet(admin).writeContract({ address: d.asset, abi: tokenAbi, functionName: "mint", args: [payer.address, dep] }));
const nonce = ("0x" + Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex"));
const sig = await payer.signTypedData({
  domain: { name: "Mock USDC", version: "2", chainId: 133, verifyingContract: d.asset },
  types: { TransferWithAuthorization: [
    { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" }] },
  primaryType: "TransferWithAuthorization",
  message: { from: payer.address, to: vault, value: dep, validAfter: 0n, validBefore: 2n ** 40n, nonce },
});
const r = ("0x" + sig.slice(2, 66)), s = ("0x" + sig.slice(66, 130)), v = parseInt(sig.slice(130, 132), 16);
await send("fund-vault-eip3009", await wallet(relayer).writeContract({ address: d.asset, abi: tokenAbi, functionName: "transferWithAuthorization", args: [payer.address, vault, dep, 0n, 2n ** 40n, nonce, v, r, s] }));
const bal = async (a) => (await pub.readContract({ address: d.asset, abi: tokenAbi, functionName: "balanceOf", args: [a] }));
if ((await bal(vault)) !== dep) throw new Error("vault not funded");

const w = wallet(relayer);
await send("claimDeposit", await w.writeContract({ address: d.pool, abi: poolAbi, functionName: "claimDeposit", args: P.deposit }));
await send("transferPrivate", await w.writeContract({ address: d.pool, abi: poolAbi, functionName: "transferPrivate", args: P.transfer }));
await send("withdraw-partial", await w.writeContract({ address: d.pool, abi: poolAbi, functionName: "withdraw", args: P.withdraw }));

const wd = BigInt(S.withdraw.amount);
const checks = {
  vaultEmptied: (await bal(vault)) === 0n,
  recipientGotWithdrawAmount: (await bal(recipient)) === wd,
  accountedBalance: ((await pub.readContract({ address: d.pool, abi: poolAbi, functionName: "accountedBalance" }))) === dep - wd,
  leaves: Number(await pub.readContract({ address: d.pool, abi: poolAbi, functionName: "nextLeafIndex" })) === 4, // A, payment, change, withdraw-change
  payerHeldNoGas: (await pub.getBalance({ address: payer.address })) === 0n,
  chain133: (await pub.getChainId()) === 133,
};
// chain facts for docs/decisions.md: block time and getLogs range limit
const head = await pub.getBlockNumber();
const [b0, b1] = await Promise.all([pub.getBlock({ blockNumber: head - 50n }), pub.getBlock({ blockNumber: head })]);
evidence.blockTimeSeconds = Number(b1.timestamp - b0.timestamp) / 50;
evidence.getLogsLimits = {};
for (const span of [1000n, 10000n, 100000n, 1000000n]) {
  const from = head > span ? head - span : 0n;
  try { const logs = await pub.getLogs({ address: d.pool, fromBlock: from, toBlock: head }); evidence.getLogsLimits[String(span)] = `ok (${logs.length} logs)`; }
  catch (e) { evidence.getLogsLimits[String(span)] = `error: ${String(e.shortMessage ?? e.message).slice(0, 120)}`; }
}
// verifier calls proved implicitly by the three proof-verifying txs above
evidence.verifierCalls = ["claimDeposit (deposit verifier)", "transferPrivate (transfer verifier)", "withdraw (withdraw verifier)"];
evidence.checks = checks;
mkdirSync(resolve(root, "docs/evidence"), { recursive: true });
const out = resolve(root, `docs/evidence/p1-hsk-testnet-${evidence.date.slice(0, 10)}.json`);
writeFileSync(out, JSON.stringify(evidence, null, 2) + "\n");
console.log(JSON.stringify({ ok: Object.values(checks).every(Boolean), checks, evidence: out }, null, 2));
stop();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);

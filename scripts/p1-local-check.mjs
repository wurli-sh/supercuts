// P1.5 local run on anvil: deploy full set, fund a vault by EIP-3009 (third party submits),
// claimDeposit -> transferPrivate -> partial withdraw with real proofs. Writes docs/evidence/p1-local-<date>.json.
// Usage: node scripts/p1-local-check.mjs   (starts and stops its own anvil on :8545)
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, http, parseAbi } from "viem";
import { mnemonicToAccount, generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { foundry } from "viem/chains";
import { buildScenario, str } from "../circuits/scripts/scenario.mjs";
import { prove } from "../circuits/scripts/prover.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const RPC = "http://127.0.0.1:8545";
const anvil = spawn("anvil", ["--silent", "--port", "8545"], { stdio: "ignore" });
const stop = () => anvil.kill();
process.on("exit", stop);
const pub = createPublicClient({ chain: foundry, transport: http(RPC) });
for (let i = 0; i < 50; i++) { try { await pub.getChainId(); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }

const admin = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: 0 });
const relayer = mnemonicToAccount("test test test test test test test test test test test junk", { addressIndex: 1 });
const payer = privateKeyToAccount(generatePrivateKey()); // holds no gas: third party submits
const recipient = privateKeyToAccount(generatePrivateKey()).address;
const wallet = (account) => createWalletClient({ account, chain: foundry, transport: http(RPC) });

execFileSync("bun", [resolve(root, "scripts/deploy.ts"), "local", "--anvil"], { stdio: "inherit", env: { ...process.env, RELAYER: relayer.address } });
const d = JSON.parse(readFileSync(resolve(root, "config/deployments/local.json"), "utf8"));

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
const evidence = { network: "local", date: new Date().toISOString(), deployment: d, steps: {} };
const send = async (name, hash) => {
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error(`${name} reverted`);
  evidence.steps[name] = { tx: hash, block: Number(r.blockNumber), gasUsed: Number(r.gasUsed) };
};

const S = await buildScenario({ chainId: 31337n, contractAddress: BigInt(d.pool), asset: BigInt(d.asset), verifierVersion: 1n, recipient: BigInt(recipient) });
const dep = BigInt(S.deposit.amount);
const proofDir = resolve(root, "circuits/build/proofs-local");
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
  domain: { name: "Mock USDC", version: "2", chainId: 31337, verifyingContract: d.asset },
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
};
evidence.checks = checks;
mkdirSync(resolve(root, "docs/evidence"), { recursive: true });
const out = resolve(root, `docs/evidence/p1-local-${evidence.date.slice(0, 10)}.json`);
writeFileSync(out, JSON.stringify(evidence, null, 2) + "\n");
console.log(JSON.stringify({ ok: Object.values(checks).every(Boolean), checks, evidence: out }, null, 2));
stop();
process.exit(Object.values(checks).every(Boolean) ? 0 : 1);

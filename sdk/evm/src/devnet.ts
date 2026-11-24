// Dev/test only: start anvil and deploy the full contract set with the mock token (never used against a real network).
import { spawn, execFile, type ChildProcess } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { createPublicClient, http } from "viem";
import type { Deployment } from "./config.ts";

const run = promisify(execFile);
const root = resolve(import.meta.dirname, "../../..");
/** anvil's well-known dev mnemonic accounts (public test keys; local chain only). */
export const ANVIL_KEYS = [
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a",
  "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6",
] as const;

export interface Anvil { rpc: string; port: number; proc: ChildProcess; stop(): void }
export async function startAnvil(opts: { port?: number; blockTime?: number } = {}): Promise<Anvil> {
  const port = opts.port ?? 20_000 + Math.floor(Math.random() * 20_000);
  const args = ["--silent", "--port", String(port)];
  if (opts.blockTime) args.push("--block-time", String(opts.blockTime));
  const proc = spawn("anvil", args, { stdio: "ignore" });
  const rpc = `http://127.0.0.1:${port}`;
  const pub = createPublicClient({ transport: http(rpc) });
  for (let i = 0; i < 100; i++) {
    try { await pub.getChainId(); return { rpc, port, proc, stop: () => proc.kill() }; } catch { await new Promise((r) => setTimeout(r, 100)); }
  }
  proc.kill();
  throw new Error("anvil did not start");
}

/** Deploys with forge (anvil account 0 unlocked as deployer; `relayer` becomes the passport attester). */
export async function deployLocal(rpc: string, relayer: string): Promise<Deployment> {
  mkdirSync(resolve(root, "build"), { recursive: true });
  const out = resolve(root, `build/devnet-${new URL(rpc).port}-${process.pid}.json`);
  await run("forge", ["script", "script/Deploy.s.sol:Deploy", "--rpc-url", rpc, "--broadcast", "--unlocked", "--sender", "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", "--silent"], {
    cwd: resolve(root, "contracts/evm"), maxBuffer: 1 << 26,
    env: { ...process.env, ASSET: "0x0000000000000000000000000000000000000000", RELAYER: relayer, POSEIDON_HEX_PATH: resolve(root, "circuits/fixtures/poseidon2.creation.hex"), DEPLOY_OUT: out, DEPLOYER_PK: "" },
  });
  const addrs = JSON.parse(readFileSync(out, "utf8"));
  rmSync(out, { force: true });
  const block = await createPublicClient({ transport: http(rpc) }).getBlockNumber();
  return { network: "local", chainId: 31337, ...addrs, relayer, verifierVersion: 1, deployedAtOrBeforeBlock: Number(block) } as Deployment;
}

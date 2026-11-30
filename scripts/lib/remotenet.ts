// Remote network for e2e.ts hsk-testnet (mock token, D-40), e2e:testnet (hsp-testnet) and e2e:mainnet (P2.8): the real chain and deployment,
// the hosted relayer and sellers on Render (RELAYER_URL / SELLERS_URL, defaults from render.yaml; the passport only
// accepts https seller endpoints off 31337), and a funder that gives fresh buyer wallets their tokens: the mock token
// is minted on hsk-testnet, real tokens are transferred from the owner's funded wallet (hsp-testnet: the HSP payer; mainnet: the mainnet buyer wallet). Keys are read from
// ~/.supercuts/wallets and never printed.
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes } from "node:crypto";
import { erc20Abi as stdErc20Abi, type Address, type Hex, type LocalAccount } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { initCrypto, parseUnits } from "@supercuts-seoul/core";
import { erc20Abi, loadDeployment, supercutsShieldedPoolAbi, network, publicClient, supercutsPassportAbi, waitFor, walletClient, type Deployment, type NetworkConfig, type Public } from "@supercuts-seoul/evm";
import { createProver, installArtifacts } from "@supercuts-seoul/prover";
import { HttpRelayer, notePublicKey, signRequest, type AgentKeys, type Policy } from "@supercuts-seoul/coordinator";
import { serveDir } from "../../sdk/prover/test/fixture-server.ts";

const root = resolve(import.meta.dirname, "../..");
export type RemoteNetwork = "hsk-testnet" | "hsp-testnet" | "hsk-mainnet";

/** Reads a wallet file (`privateKey` or `private_key`) and checks it against the expected public address. */
export function walletAccount(name: string, expected?: Address): LocalAccount {
  const file = join(homedir(), ".supercuts/wallets", `${name}.json`);
  if (!existsSync(file)) throw new Error(`wallet file ~/.supercuts/wallets/${name}.json missing`);
  const j = JSON.parse(readFileSync(file, "utf8")) as { privateKey?: Hex; private_key?: Hex };
  const acct = privateKeyToAccount((j.privateKey ?? j.private_key)!);
  if (expected && acct.address.toLowerCase() !== expected.toLowerCase()) throw new Error(`${name} key does not match ${expected}`);
  return acct;
}

export interface RemoteOptions {
  network: RemoteNetwork;
  /** override the network's funding rail (e.g. eip3009 on hsp-testnet: the mainnet deposit path on the same deployment) */
  rail?: "hsp" | "eip3009";
  log?: (e: string, d?: Record<string, unknown>) => void;
}

export interface Remotenet {
  name: RemoteNetwork; net: NetworkConfig; d: Deployment; pub: Public; tmp: string; runId: string;
  relayerUrl: string; sellersUrl: string; hspUrl?: string; artifactsDir: string;
  attester: LocalAccount; funder: LocalAccount; relayerAddress: Address;
  /** hosted seller handle for a catalog name (nova, pixel, ghost) */
  handle(name: "nova" | "pixel" | "ghost"): string;
  prover: ReturnType<typeof createProver>;
  /** gives `to` exactly `amount` of the pool asset; returns the tx hash */
  fund(to: Address, amount: bigint): Promise<Hex>;
  setTier(wallet: Address, tier: number): Promise<void>;
  register(keys: AgentKeys, handle: string, owner: Address, policy: Policy, endpoint?: string, tier?: number): Promise<void>;
  stop(): Promise<void>;
}

const FUNDER: Record<RemoteNetwork, { wallet: string; mint: boolean }> = {
  "hsk-testnet": { wallet: "deployer", mint: true },
  "hsp-testnet": { wallet: "hsp-payer-testnet", mint: false },
  "hsk-mainnet": { wallet: "mainnet-buyer", mint: false },
};

export async function startRemotenet(o: RemoteOptions): Promise<Remotenet> {
  await initCrypto();
  const tmp = mkdtempSync(join(tmpdir(), `sc-${o.network}-`));
  const runId = randomBytes(3).toString("hex");
  const net = { ...network(o.network), ...(o.rail ? { fundingRail: o.rail } : {}) };
  const d = loadDeployment(o.network);
  const pub = publicClient(net);
  const chainId = await pub.getChainId();
  if (chainId !== net.chainId) throw new Error(`RPC chain ${chainId} != ${o.network} ${net.chainId}`);
  const attester = walletAccount("relayer", d.relayer as Address);
  const funderCfg = FUNDER[o.network];
  const funder = walletAccount(funderCfg.wallet);
  if (o.network !== "hsk-mainnet" && funderCfg.wallet === "mainnet-buyer") throw new Error("mainnet wallet on a testnet");
  if (o.network === "hsk-mainnet" && funderCfg.wallet.includes("testnet")) throw new Error("testnet wallet on mainnet");
  const handleOf = (name: "nova" | "pixel" | "ghost") => process.env[`SELLER_HANDLE_${name.toUpperCase()}`] ?? name;
  const aw = walletClient(net, attester);
  const setTier = async (wallet: Address, tier: number) => {
    await waitFor(pub, await aw.writeContract({ address: d.passport, abi: supercutsPassportAbi, functionName: "setTier", args: [wallet, tier] }), { blocks: 1 });
  };
  const suffix = o.network === "hsk-mainnet" ? "-mainnet" : ""; // D-43: the mainnet pair (render.yaml)
  const relayerUrl = process.env.RELAYER_URL ?? `https://supercuts-seoul-relayer${suffix}.onrender.com`;
  const sellersUrl = process.env.SELLERS_URL ?? `https://supercuts-seoul-sellers${suffix}.onrender.com`;
  if (!/^https:\/\//.test(relayerUrl) || !/^https:\/\//.test(sellersUrl)) throw new Error("RELAYER_URL and SELLERS_URL must be https");

  // circuit artifacts through the production installer from a local fixture server (D-29)
  const fx = await serveDir(resolve(root, "circuits/build/release"));
  const artifactsDir = (await installArtifacts({ dir: join(tmp, "artifacts"), baseUrl: fx.url })).dir;
  fx.server.close();
  const prover = createProver({ dir: artifactsDir });

  const relayerClient = new HttpRelayer(relayerUrl);
  const register = async (keys: AgentKeys, handle: string, owner: Address, policy: Policy, endpoint = "", tier = 1) => {
    const nk = notePublicKey(keys);
    const req = await signRequest(`register@${net.chainId}`, keys.wallet, {
      owner, handle, wallet: keys.wallet.address, transportKey: keys.transport.publicKey, noteKeyX: nk[0].toString(), noteKeyY: nk[1].toString(), endpoint,
      policy: { perDealLimit: policy.perDealLimit.toString(), dailyLimit: policy.dailyLimit.toString(), minCounterpartyTier: policy.minCounterpartyTier, shieldedAbove: policy.shieldedAbove.toString(), allowPublic: policy.allowPublic },
    });
    await waitFor(pub, (await relayerClient.register(req)).txHash, { blocks: 1 });
    if (tier > 0) await setTier(keys.wallet.address, tier);
  };

  const fw = walletClient(net, funder);
  const fund = async (to: Address, amount: bigint): Promise<Hex> => {
    const hash = funderCfg.mint
      ? await fw.writeContract({ address: d.asset, abi: erc20Abi, functionName: "mint", args: [to, amount] })
      : await fw.writeContract({ address: d.asset, abi: stdErc20Abi, functionName: "transfer", args: [to, amount] });
    await waitFor(pub, hash, { blocks: 1 });
    return hash;
  };

  return {
    name: o.network, net, d, pub, tmp, runId, relayerUrl, sellersUrl, hspUrl: net.fundingRail === "hsp" ? (process.env.HSP_MCP_URL ?? "https://mcp-qa.hashkeymerchant.com/") : undefined,
    artifactsDir, attester, funder, relayerAddress: d.relayer as Address,
    handle: handleOf, prover, fund, setTier, register,
    async stop() {
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}

export const usd = (s: string) => parseUnits(s);

/** getContractEvents over the deployment's whole history in RPC-sized chunks. */
export async function eventsSince(pub: Public, rn: Remotenet, eventName: "DepositClaimed" | "DealTransferred", args?: Record<string, unknown>) {
  const latest = await pub.getBlockNumber();
  const out = [];
  const step = BigInt(rn.net.logChunk);
  for (let from = BigInt(rn.d.deployedAtOrBeforeBlock ?? 0); from <= latest; from += step) {
    const to = from + step - 1n > latest ? latest : from + step - 1n;
    out.push(...(await pub.getContractEvents({ address: rn.d.pool, abi: supercutsShieldedPoolAbi, eventName, args: args as never, fromBlock: from, toBlock: to })));
  }
  return out;
}

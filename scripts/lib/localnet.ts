// In-process local network for integration tests and e2e:local: anvil (1 s blocks), the contracts, the relayer and
// sellers apps (HTTP on random ports), the HSP emulator, and helpers to create funded buyers and seller owners.
// Test/dev only: uses anvil's public dev keys.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { serve, type ServerType } from "@hono/node-server";
import type { Address, LocalAccount } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { initCrypto, parseUnits } from "@supercuts-seoul/core";
import { createStore, newStateKey, openPg, migrateHosted, setRolePassword, type Store } from "@supercuts-seoul/store";
import { erc20Abi, network, publicClient, supercutsPassportAbi, waitFor, walletClient, type Deployment, type NetworkConfig, type Public } from "@supercuts-seoul/evm";
import { ANVIL_KEYS, deployLocal, startAnvil, type Anvil } from "@supercuts-seoul/evm/devnet";
import { AgenticClient, createEmulator, mcpCaller } from "@supercuts-seoul/hsp";
import { newTransportKeys } from "@supercuts-seoul/transport";
import { createProver, installArtifacts } from "@supercuts-seoul/prover";
import { Ctx, HttpRelayer, SellerCoordinator, BuyerCoordinator, generateTags, uploadTags, notePublicKey, signRequest, type AgentKeys, type CoordinatorDeps, type Policy } from "@supercuts-seoul/coordinator";
import { createRelayerApp } from "../../services/relayer/src/app.ts";
import { createSellersApp } from "../../services/sellers/src/app.ts";
import { CATALOGS } from "../../services/sellers/src/catalog.ts";
import { serveDir } from "../../sdk/prover/test/fixture-server.ts";
import { randomBytes } from "node:crypto";

const root = resolve(import.meta.dirname, "../..");
export const U = (s: string) => parseUnits(s);
export const newKeys = (): AgentKeys => ({ wallet: privateKeyToAccount(generatePrivateKey()), noteKey: new Uint8Array(randomBytes(32)), transport: newTransportKeys() });

export interface LocalnetOptions { ownerKey?: `0x${string}`; pgUrl?: string; blockTime?: number; hspFeeRaw?: bigint; log?: (e: string, d?: Record<string, unknown>) => void }
export interface Localnet {
  anvil: Anvil; net: NetworkConfig; d: Deployment; pub: Public; tmp: string;
  relayerUrl: string; sellersUrl: string; hspUrl: string; artifactsDir: string;
  admin: LocalAccount; attester: LocalAccount;
  relayerStore: Store; sellersStore: Store; stateKey: string; relayerDb: { databaseUrl?: string }; sellersDb: { databaseUrl?: string };
  sellers: Map<string, SellerCoordinator>;
  sellerOwner: LocalAccount; ownerStore: Store; sellerKeys: Map<string, AgentKeys>;
  prover: ReturnType<typeof createProver>;
  mint(to: Address, amount: bigint): Promise<void>;
  register(keys: AgentKeys, handle: string, owner: Address, policy: Policy, endpoint?: string, tier?: number): Promise<void>;
  buyer(handle: string, policy: Policy, opts?: Partial<CoordinatorDeps> & { mint?: bigint }): Promise<{ coord: BuyerCoordinator; ctx: Ctx; keys: AgentKeys; store: Store }>;
  stop(): Promise<void>;
}

export const BUYER_POLICY: Policy = { perDealLimit: U("40"), dailyLimit: U("200"), minCounterpartyTier: 1, shieldedAbove: U("5"), allowPublic: true };
export const SELLER_POLICY: Policy = { perDealLimit: U("100"), dailyLimit: U("1000"), minCounterpartyTier: 1, shieldedAbove: U("10"), allowPublic: true };

export async function startLocalnet(o: LocalnetOptions = {}): Promise<Localnet> {
  await initCrypto();
  const tmp = mkdtempSync(join(tmpdir(), "sc-localnet-"));
  const anvil = await startAnvil({ blockTime: o.blockTime ?? 1 });
  const attester = privateKeyToAccount(ANVIL_KEYS[1]);
  const admin = privateKeyToAccount(ANVIL_KEYS[0]);
  const d = await deployLocal(anvil.rpc, attester.address);
  const net = { ...network("local", anvil.rpc), fundingRail: "hsp" as const, sellerConfirmations: 1 };
  const pub = publicClient(net);
  const servers: ServerType[] = [];
  const listen = (fetch: (r: Request) => Response | Promise<Response>) => new Promise<string>((res) => {
    const s = serve({ fetch, port: 0, hostname: "127.0.0.1" }, (info) => res(`http://127.0.0.1:${info.port}`));
    servers.push(s);
  });

  // databases: relayer and sellers on server Postgres (own roles) when pgUrl is given, else PGlite folders
  const stateKey = newStateKey();
  let relayerDb: { databaseUrl?: string; pgliteDir?: string } = { pgliteDir: join(tmp, "relayer-db") };
  let sellersDb: { databaseUrl?: string; pgliteDir?: string } = { pgliteDir: join(tmp, "sellers-db") };
  if (o.pgUrl) {
    const adminDb = await openPg(o.pgUrl);
    await adminDb.query("drop schema if exists relayer cascade");
    await adminDb.query("drop schema if exists sellers cascade");
    await migrateHosted(adminDb);
    const pw = randomBytes(18).toString("base64url");
    await setRolePassword(adminDb, "supercuts_relayer", pw);
    await setRolePassword(adminDb, "supercuts_sellers", pw);
    await adminDb.close();
    const as = (role: string) => o.pgUrl!.replace(/\/\/[^@]+@/, `//${role}:${pw}@`);
    relayerDb = { databaseUrl: as("supercuts_relayer") };
    sellersDb = { databaseUrl: as("supercuts_sellers") };
  }
  const relayerStore = await createStore({ ...relayerDb, schema: "relayer", agentId: "relayer", stateKey, migrate: !o.pgUrl });
  const relayerApp = createRelayerApp({ store: relayerStore, net, deployment: d, pub, account: attester, rateLimit: { perMinute: 10_000 }, log: o.log });
  const relayerUrl = await listen(relayerApp.fetch);
  const relayer = new HttpRelayer(relayerUrl);

  const em = createEmulator({ rpc: anvil.rpc, chainId: 31337, token: d.asset, gasAccount: privateKeyToAccount(ANVIL_KEYS[2]), feeRaw: o.hspFeeRaw ?? 3001n, safeConfirmations: 1 });
  const hspServer = await em.listen();

  // artifacts through the production installer, served by a local fixture server (D-29)
  const fx = await serveDir(resolve(root, "circuits/build/release"));
  const artifactsDir = (await installArtifacts({ dir: join(tmp, "artifacts"), baseUrl: fx.url })).dir;
  fx.server.close();
  const prover = createProver({ dir: artifactsDir });

  const w = walletClient(net, admin);
  const mint = async (to: Address, amount: bigint) => {
    await waitFor(pub, await w.writeContract({ address: d.asset, abi: erc20Abi, functionName: "mint", args: [to, amount] }), { blocks: 1 });
  };
  const aw = walletClient(net, attester);
  const register = async (keys: AgentKeys, handle: string, owner: Address, policy: Policy, endpoint = "", tier = 1) => {
    const nk = notePublicKey(keys);
    const req = await signRequest(`register@${net.chainId}`, keys.wallet, {
      owner, handle, wallet: keys.wallet.address, transportKey: keys.transport.publicKey, noteKeyX: nk[0].toString(), noteKeyY: nk[1].toString(), endpoint,
      policy: { perDealLimit: policy.perDealLimit.toString(), dailyLimit: policy.dailyLimit.toString(), minCounterpartyTier: policy.minCounterpartyTier, shieldedAbove: policy.shieldedAbove.toString(), allowPublic: policy.allowPublic },
    });
    await waitFor(pub, (await relayer.register(req)).txHash, { blocks: 1 });
    if (tier > 0) await waitFor(pub, await aw.writeContract({ address: d.passport, abi: supercutsPassportAbi, functionName: "setTier", args: [keys.wallet.address, tier] }), { blocks: 1 });
  };

  // sellers: nova + pixel (tier 1) and ghost (tier 0), one owner
  const sellersStore = await createStore({ ...sellersDb, schema: "sellers", agentId: "sellers", stateKey, migrate: !o.pgUrl });
  const sellers = new Map<string, SellerCoordinator>();
  const sellerKeys = new Map<string, AgentKeys>();
  const sellersApp = createSellersApp(sellers);
  const sellersUrl = await listen(sellersApp.fetch);
  const sellerOwner = privateKeyToAccount(o.ownerKey ?? generatePrivateKey());
  const ownerStore = await createStore({ pgliteDir: join(tmp, "owner-db"), schema: "local", agentId: "owner", stateKey });
  for (const handle of ["nova", "pixel", "ghost"]) {
    const keys = newKeys();
    sellerKeys.set(handle, keys);
    const store = sellersStore.forAgent(handle);
    const ctx = new Ctx({ store, net, deployment: d, pub, keys, relayer, pollMs: 200, log: o.log });
    sellers.set(handle, new SellerCoordinator(ctx, handle, CATALOGS[handle], { confirmations: 1 }));
    await register(keys, handle, sellerOwner.address, { ...SELLER_POLICY, minCounterpartyTier: handle === "ghost" ? 0 : 1 }, `${sellersUrl}/s/${handle}`, handle === "ghost" ? 0 : 1);
  }

  const buyer = async (handle: string, policy: Policy, extra: Partial<CoordinatorDeps> & { mint?: bigint } = {}) => {
    const keys = newKeys();
    const store = await createStore({ pgliteDir: join(tmp, `buyer-${handle}`), schema: "local", agentId: handle, stateKey });
    await register(keys, handle, keys.wallet.address, policy, "", 1);
    if (extra.mint) await mint(keys.wallet.address, extra.mint);
    const ctx = new Ctx({
      store, net, deployment: d, pub, keys, relayer, prover, fundingRail: "hsp", pollMs: 200, log: o.log,
      hsp: async () => new AgenticClient(await mcpCaller(hspServer.url), { pollMs: 300 }), ...extra,
    });
    return { coord: new BuyerCoordinator(ctx), ctx, keys, store };
  };

  return {
    anvil, net, d, pub, tmp, stateKey, relayerDb, sellersDb, relayerUrl, sellersUrl, hspUrl: hspServer.url, artifactsDir, admin, attester, relayerStore, sellersStore, sellers,
    sellerOwner, ownerStore, sellerKeys, prover, mint, register, buyer,
    async stop() {
      for (const s of servers) s.close();
      await hspServer.close();
      await Promise.allSettled([relayerStore.db.close(), sellersStore.db.close(), ownerStore.db.close()]);
      anvil.stop();
      rmSync(tmp, { recursive: true, force: true });
    },
  };
}

/** The seller owner creates spend secrets locally and uploads only the tags (D-29). */
export async function provisionTags(ln: Localnet, handle: string, count: number) {
  const tags = await generateTags(ln.ownerStore, handle, count);
  return uploadTags(ln.sellerOwner, `${ln.sellersUrl}/s/${handle}`, handle, tags);
}

// Render entry point. Env: NETWORK, RPC_URL?, DATABASE_URL (role supercuts_sellers) or PGLITE_DIR, SUPERCUTS_STATE_KEY,
// RELAYER_URL, SELLER_AGENTS (JSON [{handle, walletKey, noteKey, transportKey}] - secrets), PORT, SUPERCUTS_DEPLOYMENT_JSON?.
import { serve } from "@hono/node-server";
import { hexToBytes } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { initCrypto } from "@supercuts-seoul/core";
import { createStore } from "@supercuts-seoul/store";
import { loadDeployment, network, publicClient, type Deployment } from "@supercuts-seoul/evm";
import { newTransportKeys } from "@supercuts-seoul/transport";
import { Ctx, HttpRelayer, SellerCoordinator } from "@supercuts-seoul/coordinator";
import { noProver } from "@supercuts-seoul/shielded";
import { createSellersApp } from "./app.ts";
import { CATALOGS } from "./catalog.ts";

const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`${k} required`); return v; };
await initCrypto();
// STORE_AGENT_PREFIX keeps a second network's services apart in the same schemas (D-43: mainnet shares the Supabase roles)
const prefix = process.env.STORE_AGENT_PREFIX ?? "";
const net = network(env("NETWORK"), process.env.RPC_URL);
const deployment: Deployment = process.env.SUPERCUTS_DEPLOYMENT_JSON ? JSON.parse(process.env.SUPERCUTS_DEPLOYMENT_JSON) : loadDeployment(net.name);
const base = await createStore({ databaseUrl: process.env.DATABASE_URL, pgliteDir: process.env.PGLITE_DIR, schema: "sellers", agentId: `${prefix}sellers`, stateKey: env("SUPERCUTS_STATE_KEY"), migrate: process.env.MIGRATE !== "0" });
const pub = publicClient(net);
const relayer = new HttpRelayer(env("RELAYER_URL"));
const agents = JSON.parse(env("SELLER_AGENTS")) as { handle: string; walletKey: `0x${string}`; noteKey: `0x${string}`; transportKey: `0x${string}` }[];
const sellers = new Map<string, SellerCoordinator>();
for (const a of agents) {
  const catalog = CATALOGS[a.handle];
  if (!catalog) throw new Error(`no catalog for ${a.handle}`);
  const store = base.forAgent(`${prefix}${a.handle}`);
  const keys = { wallet: privateKeyToAccount(a.walletKey), noteKey: hexToBytes(a.noteKey), transport: newTransportKeys(hexToBytes(a.transportKey)) };
  await store.upsertAgent("seller", a.handle, keys.wallet.address);
  const ctx = new Ctx({ store, net, deployment, pub, keys, relayer, prover: noProver, pollMs: Number(process.env.POLL_MS ?? 1000), log: (e, d) => console.error(JSON.stringify({ e, seller: a.handle, ...d })) });
  sellers.set(a.handle, new SellerCoordinator(ctx, a.handle, catalog));
}
const app = createSellersApp(sellers, { health: async () => ({ db: (await base.q("select 1"), "ok"), rpc: Number(await pub.getBlockNumber()) ? "ok" : "down" }) });
const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "0.0.0.0" });
console.error(JSON.stringify({ e: "listening", service: "sellers", port, sellers: [...sellers.keys()] }));

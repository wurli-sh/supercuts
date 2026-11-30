// Render entry point. Env: NETWORK, RPC_URL?, DATABASE_URL (role supercuts_relayer) or PGLITE_DIR, SUPERCUTS_STATE_KEY,
// RELAYER_PRIVATE_KEY, PORT, SUPERCUTS_DEPLOYMENT_JSON? (inline deployment, else config/deployments/<network>.json).
import { serve } from "@hono/node-server";
import { privateKeyToAccount } from "viem/accounts";
import { initCrypto } from "@supercuts-seoul/core";
import { createStore } from "@supercuts-seoul/store";
import { loadDeployment, network, publicClient, type Deployment } from "@supercuts-seoul/evm";
import { createRelayerApp } from "./app.ts";

const env = (k: string) => { const v = process.env[k]; if (!v) throw new Error(`${k} required`); return v; };
await initCrypto();
const net = network(env("NETWORK"), process.env.RPC_URL);
const deployment: Deployment = process.env.SUPERCUTS_DEPLOYMENT_JSON ? JSON.parse(process.env.SUPERCUTS_DEPLOYMENT_JSON) : loadDeployment(net.name);
const store = await createStore({ databaseUrl: process.env.DATABASE_URL, pgliteDir: process.env.PGLITE_DIR, schema: "relayer", agentId: `${process.env.STORE_AGENT_PREFIX ?? ""}relayer`, stateKey: env("SUPERCUTS_STATE_KEY"), migrate: process.env.MIGRATE !== "0" });
const account = privateKeyToAccount(env("RELAYER_PRIVATE_KEY") as `0x${string}`);
const app = createRelayerApp({ store, net, deployment, pub: publicClient(net), account, rateLimit: { perMinute: Number(process.env.RATE_LIMIT_PER_MINUTE ?? 120) }, log: (e, d) => console.error(JSON.stringify({ e, ...d })) });
const port = Number(process.env.PORT ?? 3000);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "0.0.0.0" });
console.error(JSON.stringify({ e: "listening", service: "relayer", port, network: net.name }));

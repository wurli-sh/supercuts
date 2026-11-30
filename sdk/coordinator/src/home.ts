// Agent home (`supercuts init --role <r> --home <dir>`): 0700 folder, 0600 key files, <home>/.env with
// SUPERCUTS_STATE_KEY, PGlite at <home>/db (D-25), and config.json (network, relayer, HSP endpoint). Shared by the
// CLI and the MCP server. Keys never leave this folder and are never printed.
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { bytesToHex, hexToBytes, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { babyJubPublicKey, initCrypto, type Role } from "@supercuts-seoul/core";
import { createStore, newStateKey, type Store } from "@supercuts-seoul/store";
import { loadDeployment, network, publicClient, type Deployment } from "@supercuts-seoul/evm";
import { AgenticClient, mcpCaller } from "@supercuts-seoul/hsp";
import { newTransportKeys } from "@supercuts-seoul/transport";
import type { Prover } from "@supercuts-seoul/shielded";
import { Ctx, type AgentKeys } from "./context.ts";
import { HttpRelayer } from "./relayer-api.ts";

export interface HomeConfig {
  role: Role; handle?: string; network: string; rpc?: string; relayerUrl: string; hspUrl?: string; fundingRail?: "hsp" | "eip3009";
  deploymentFile?: string; databaseUrl?: string; pollMs?: number;
}
const writeSecret = (p: string, s: string) => { writeFileSync(p, s, { mode: 0o600 }); chmodSync(p, 0o600); };

export function initHome(home: string, cfg: HomeConfig): { wallet: Hex; transportKey: Hex; created: boolean } {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  chmodSync(home, 0o700);
  const keysDir = join(home, "keys");
  mkdirSync(keysDir, { recursive: true, mode: 0o700 });
  let created = false;
  const keyFile = join(keysDir, "agent.json");
  if (!existsSync(keyFile)) {
    writeSecret(keyFile, JSON.stringify({ wallet: generatePrivateKey(), noteKey: `0x${randomBytes(32).toString("hex")}`, transport: `0x${randomBytes(32).toString("hex")}` }, null, 2));
    created = true;
  }
  const envFile = join(home, ".env");
  if (!existsSync(envFile)) writeSecret(envFile, `SUPERCUTS_STATE_KEY=${newStateKey()}\n`);
  writeFileSync(join(home, "config.json"), JSON.stringify(cfg, null, 2) + "\n", { mode: 0o600 });
  const k = readKeys(home);
  return { wallet: k.wallet.address, transportKey: k.transport.publicKey, created };
}

export function readKeys(home: string): AgentKeys {
  const keyFile = join(home, "keys", "agent.json");
  const mode = statSync(keyFile).mode & 0o777;
  if (mode & 0o077) throw new Error(`${keyFile} must be 0600 (is ${mode.toString(8)})`);
  const k = JSON.parse(readFileSync(keyFile, "utf8")) as { wallet: Hex; noteKey: Hex; transport: Hex };
  return { wallet: privateKeyToAccount(k.wallet), noteKey: hexToBytes(k.noteKey), transport: newTransportKeys(hexToBytes(k.transport)) };
}
export function readConfig(home: string): HomeConfig {
  return JSON.parse(readFileSync(join(home, "config.json"), "utf8")) as HomeConfig;
}
export function stateKey(home: string): string {
  if (process.env.SUPERCUTS_STATE_KEY) return process.env.SUPERCUTS_STATE_KEY;
  const m = /SUPERCUTS_STATE_KEY=([0-9a-fA-F]{64})/.exec(readFileSync(join(home, ".env"), "utf8"));
  if (!m) throw new Error("SUPERCUTS_STATE_KEY missing from env and <home>/.env");
  return m[1];
}

export interface Agent { home: string; cfg: HomeConfig; keys: AgentKeys; store: Store; ctx: Ctx; deployment: Deployment; adapter: "pg" | "pglite" }
export async function openAgent(home: string, opts: { prover?: Prover; log?: (e: string, d?: Record<string, unknown>) => void } = {}): Promise<Agent> {
  await initCrypto();
  const cfg = readConfig(home);
  const keys = readKeys(home);
  const net = network(cfg.network, cfg.rpc ?? process.env.RPC_URL);
  const deployment: Deployment = cfg.deploymentFile ? JSON.parse(readFileSync(cfg.deploymentFile, "utf8")) : loadDeployment(cfg.network);
  const databaseUrl = cfg.databaseUrl ?? process.env.DATABASE_URL;
  const store = await createStore({ databaseUrl, pgliteDir: join(home, "db"), schema: "local", agentId: cfg.handle ?? keys.wallet.address.toLowerCase(), stateKey: stateKey(home) });
  await store.upsertAgent(cfg.role, cfg.handle ?? null, keys.wallet.address);
  const ctx = new Ctx({
    store, net, deployment, pub: publicClient(net), keys, relayer: new HttpRelayer(cfg.relayerUrl), prover: opts.prover,
    fundingRail: cfg.fundingRail, pollMs: cfg.pollMs, log: opts.log,
    hsp: cfg.hspUrl ? async () => new AgenticClient(await mcpCaller(cfg.hspUrl!), { pollMs: cfg.pollMs ?? 15_000 }) : undefined,
  });
  return { home, cfg, keys, store, ctx, deployment, adapter: store.db.kind };
}
export const notePub = (k: AgentKeys) => babyJubPublicKey(k.noteKey).map(String);
export const hex = (b: Uint8Array) => `0x${bytesToHex(b).replace(/^0x/, "")}`;

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineChain, type Address, type Chain } from "viem";
import networksJson from "../../../config/networks.json" with { type: "json" };
import hskMainnet from "../../../config/deployments/hsk-mainnet.json" with { type: "json" };
import hskTestnet from "../../../config/deployments/hsk-testnet.json" with { type: "json" };
import hspTestnet from "../../../config/deployments/hsp-testnet.json" with { type: "json" };

export type NetworkName = "local" | "hsk-testnet" | "hsp-testnet" | "hsk-mainnet";
export interface NetworkConfig {
  name: NetworkName;
  chainId: number;
  rpc: string;
  explorer: string | null;
  asset: string;
  decimals: number;
  fundingRail: "hsp" | "eip3009";
  sellerConfirmations: number;
  logChunk: number;
}
export interface Deployment {
  network: string;
  chainId: number;
  asset: Address;
  pool: Address;
  passport: Address;
  relayer: Address;
  vaultImplementation: Address;
  verifierVersion: number;
  deployedAtOrBeforeBlock: number;
  [k: string]: unknown;
}

/** HSK RPC: eth_getLogs fails above ~1,000-10,000 blocks (docs/decisions.md); page at 1,000 there. */
const LOG_CHUNK: Record<string, number> = { local: 10_000, "hsk-testnet": 1_000, "hsk-mainnet": 1_000, "hsp-testnet": 1_000 };

export function network(name: string, rpcOverride?: string): NetworkConfig {
  const n = (networksJson.networks as Record<string, Record<string, unknown>>)[name];
  if (!n) throw new Error(`unknown network ${name}`);
  return {
    name: name as NetworkName, chainId: Number(n.chainId), rpc: rpcOverride ?? String(n.rpc), explorer: (n.explorer as string) ?? null,
    asset: String(n.asset), decimals: Number(n.decimals), fundingRail: n.fundingRail as "hsp" | "eip3009",
    sellerConfirmations: Number(n.SELLER_CONFIRMATIONS), logChunk: LOG_CHUNK[name] ?? 1_000,
  };
}

/** Running from the repo's TypeScript sources (dev, tests) rather than the published `dist` build. */
const fromSource = import.meta.url.endsWith(".ts");
/** Public deployments bundled into the published package; `local` is per-machine and always read from disk. */
const BUNDLED: Record<string, unknown> = { "hsk-mainnet": hskMainnet, "hsk-testnet": hskTestnet, "hsp-testnet": hspTestnet };

/** Directory holding `deployments/<network>.json`: SUPERCUTS_CONFIG_DIR, else the repo's config/ (source only). */
export const configDir = (): string | undefined =>
  process.env.SUPERCUTS_CONFIG_DIR ?? (fromSource ? resolve(import.meta.dirname, "../../../config") : undefined);
export function loadDeployment(name: string): Deployment {
  const dir = configDir();
  const p = dir ? resolve(dir, "deployments", `${name}.json`) : undefined;
  if (p && existsSync(p)) return JSON.parse(readFileSync(p, "utf8")) as Deployment;
  if (BUNDLED[name]) return structuredClone(BUNDLED[name]) as Deployment;
  throw new Error(`no deployment for ${name}${p ? ` (${p})` : ""}: set SUPERCUTS_CONFIG_DIR to a folder with deployments/${name}.json, or run \`supercuts init --deployment <file>\``);
}

export function chainOf(n: NetworkConfig): Chain {
  return defineChain({
    id: n.chainId, name: n.name, nativeCurrency: { name: "native", symbol: n.chainId === 11155111 ? "ETH" : "HSK", decimals: 18 },
    rpcUrls: { default: { http: [n.rpc] } },
  });
}

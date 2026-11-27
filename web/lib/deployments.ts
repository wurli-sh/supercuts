import { DEPLOYMENTS, EXPLORER_NETWORKS, SERVICES, type Deployment, type ExplorerNetwork } from "./generated/config";

export { DEPLOYMENTS, EXPLORER_NETWORKS, SERVICES, type Deployment, type ExplorerNetwork };

/** The deployment the site leads with: mainnet once it exists, otherwise the HSP testnet one. */
export function primaryDeployment(): Deployment | null {
  return DEPLOYMENTS.find((d) => d.mainnet) ?? DEPLOYMENTS.find((d) => d.name === "hsp-testnet") ?? DEPLOYMENTS[0] ?? null;
}

export function findDeployment(name: string | null | undefined): Deployment | null {
  if (!name) return primaryDeployment();
  return DEPLOYMENTS.find((d) => d.name === name) ?? null;
}

/**
 * The explorer network for a `?network=` value ("mainnet" or "testnet"). Without one it opens on mainnet once mainnet
 * is deployed, otherwise on testnet. An unknown value falls back to that default rather than an error page.
 */
export function explorerNetwork(key: string | null | undefined): ExplorerNetwork {
  const byKey = EXPLORER_NETWORKS.find((n) => n.key === key);
  if (byKey) return byKey;
  return EXPLORER_NETWORKS.find((n) => n.key === "mainnet" && n.deployed) ?? EXPLORER_NETWORKS.find((n) => n.key === "testnet") ?? EXPLORER_NETWORKS[0]!;
}

export function explorerUrl(d: Deployment, kind: "address" | "tx" | "block", value: string): string | null {
  return d.explorer ? `${d.explorer.replace(/\/$/, "")}/${kind}/${value}` : null;
}

export function shortHex(v: string, head = 6, tail = 4): string {
  return v.length > head + tail + 1 ? `${v.slice(0, head)}…${v.slice(-tail)}` : v;
}

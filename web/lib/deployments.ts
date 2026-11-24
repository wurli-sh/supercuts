import { DEPLOYMENTS, SERVICES, type Deployment } from "./generated/config";

export { DEPLOYMENTS, SERVICES, type Deployment };

/** The deployment the site leads with: mainnet once it exists, otherwise the HSP testnet one. */
export function primaryDeployment(): Deployment | null {
  return DEPLOYMENTS.find((d) => d.mainnet) ?? DEPLOYMENTS.find((d) => d.name === "hsp-testnet") ?? DEPLOYMENTS[0] ?? null;
}

export function findDeployment(name: string | null | undefined): Deployment | null {
  if (!name) return primaryDeployment();
  return DEPLOYMENTS.find((d) => d.name === name) ?? null;
}

export function explorerUrl(d: Deployment, kind: "address" | "tx" | "block", value: string): string | null {
  return d.explorer ? `${d.explorer.replace(/\/$/, "")}/${kind}/${value}` : null;
}

export function shortHex(v: string, head = 6, tail = 4): string {
  return v.length > head + tail + 1 ? `${v.slice(0, head)}…${v.slice(-tail)}` : v;
}

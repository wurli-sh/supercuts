import type { Metadata } from "next";
import { Shell } from "@/components/site/shell";
import { getPoolActivity } from "@/lib/chain";
import { explorerNetwork, findDeployment } from "@/lib/deployments";
import { ExplorerContent } from "./content";

export const metadata: Metadata = {
  title: "Pool explorer",
  description: "Live, read-only view of the Supercuts shielded pool and passport on HashKey Chain mainnet and testnet: what each event gives away, shielded next to public.",
  alternates: { canonical: "/explorer" },
};

export const dynamic = "force-dynamic";

/** Mainnet (chain 177) and the real testnet deployment (chain 133), picked with `?network=`. The mock-USDC smoke run is not shown (D-37). */
export default async function ExplorerPage({ searchParams }: { searchParams: Promise<{ network?: string | string[] }> }) {
  const raw = (await searchParams).network;
  const network = explorerNetwork(Array.isArray(raw) ? raw[0] : raw);
  const deployment = network.deployed ? findDeployment(network.name) : null;
  const activity = deployment ? await getPoolActivity(deployment) : null;
  return (
    <Shell>
      <ExplorerContent key={network.key} network={network} deployment={deployment} initialData={activity?.ok ? activity.data : null} />
    </Shell>
  );
}

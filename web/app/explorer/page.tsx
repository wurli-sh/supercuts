import type { Metadata } from "next";
import { preload } from "react-dom";
import { Shell } from "@/components/site/shell";
import { EXPLORER_NETWORKS, explorerNetwork, findDeployment } from "@/lib/deployments";
import { activityUrl } from "@/lib/explorer-activity";
import { ExplorerContent } from "./content";
import { getLocale } from "@/lib/i18n-server";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata("/explorer", await getLocale());
}

export const dynamic = "force-dynamic";

/** Mainnet (chain 177) and the real testnet deployment (chain 133), picked with `?network=`. The mock-USDC smoke run is not shown (D-37). */
export default async function ExplorerPage({ searchParams }: { searchParams: Promise<{ network?: string | string[] }> }) {
  const raw = (await searchParams).network;
  const network = explorerNetwork(Array.isArray(raw) ? raw[0] : raw);
  if (network.deployed) preload(activityUrl(network.name), { as: "fetch", crossOrigin: "anonymous" });
  const explorers = Object.fromEntries(EXPLORER_NETWORKS.map(({ name }) => [name, findDeployment(name)?.explorer ?? null]));
  return (
    <Shell>
      <ExplorerContent explorers={explorers} />
    </Shell>
  );
}

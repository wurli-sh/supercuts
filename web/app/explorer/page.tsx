import type { Metadata } from "next";
import { Shell } from "@/components/site/shell";
import { getPoolActivity } from "@/lib/chain";
import { explorerNetwork, findDeployment } from "@/lib/deployments";
import { ExplorerContent } from "./content";
import { getLocale } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const ko = (await getLocale()) === "ko";
  return {
    title: ko ? "풀 익스플로러" : "Pool explorer",
    description: ko
      ? "HashKey Chain 메인넷과 테스트넷의 Supercuts 차폐 풀과 패스포트를 실시간 읽기 전용으로 봅니다. 각 이벤트가 무엇을 드러내는지, 차폐와 공개를 나란히."
      : "Live, read-only view of the Supercuts shielded pool and passport on HashKey Chain mainnet and testnet: what each event gives away, shielded next to public.",
    alternates: { canonical: "/explorer" },
  };
}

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

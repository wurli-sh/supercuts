import type { Metadata } from "next";
import { Shell } from "@/components/site/shell";
import { getPoolActivity } from "@/lib/chain";
import { primaryDeployment } from "@/lib/deployments";
import { ExplorerContent } from "./content";

export const metadata: Metadata = {
  title: "Pool explorer",
  description: "Live, read-only view of the Supercuts shielded pool and passport: what each event gives away, shielded next to public.",
  alternates: { canonical: "/explorer" },
};

export const dynamic = "force-dynamic";

/** The explorer shows the real testnet deployment only (D-37). */
export default async function ExplorerPage() {
  const deployment = primaryDeployment();
  const activity = deployment ? await getPoolActivity(deployment) : null;
  return (
    <Shell>
      <ExplorerContent deployment={deployment} initialData={activity?.ok ? activity.data : null} />
    </Shell>
  );
}

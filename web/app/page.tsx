import type { Metadata } from "next";
import { Shell } from "@/components/site/shell";
import { Hero } from "@/components/landing/hero";
import { Features } from "@/components/landing/features";
import { ProofPanel } from "@/components/landing/proof-panel";
import { VerifyBand } from "@/components/landing/verify-band";
import { Close } from "@/components/landing/close";
import { primaryDeployment } from "@/lib/deployments";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Landing() {
  return (
    <Shell>
      <Hero />
      <Features />
      <ProofPanel />
      <VerifyBand deployment={primaryDeployment()} />
      <Close />
    </Shell>
  );
}

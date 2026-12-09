import type { Metadata } from "next";
import { Shell } from "@/components/site/shell";
import { Hero } from "@/components/landing/hero";
import { Features } from "@/components/landing/features";
import { ProofPanel } from "@/components/landing/proof-panel";
import { VerifyBand } from "@/components/landing/verify-band";
import { Close } from "@/components/landing/close";
import { primaryDeployment } from "@/lib/deployments";
import { pageMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

export function generateMetadata(): Metadata {
  return pageMetadata("/");
}

const WEBSITE = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Supercuts",
  url: new URL("/", SITE_URL).href,
}).replace(/</g, "\\u003c");

export default async function Landing() {
  return (
    <Shell>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: WEBSITE }} />
      <Hero />
      <Features />
      <ProofPanel />
      <VerifyBand deployment={primaryDeployment()} />
      <Close />
    </Shell>
  );
}

import type { Metadata } from "next";
import { PublicPage } from "@/components/public/public-chrome";
import { Hero } from "@/components/public/landing/hero";
import { Modes } from "@/components/public/landing/modes";
import { PrivacyViewer } from "@/components/public/landing/privacy-viewer";
import { HowItWorks } from "@/components/public/landing/how-it-works";
import { Developers } from "@/components/public/landing/developers";
import { CheckIt } from "@/components/public/landing/check-it";
import { primaryDeployment } from "@/lib/deployments";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default function Landing() {
  return (
    <PublicPage>
      <Hero />
      <HowItWorks />
      <PrivacyViewer />
      <Modes />
      <Developers />
      <CheckIt deployment={primaryDeployment()} />
    </PublicPage>
  );
}

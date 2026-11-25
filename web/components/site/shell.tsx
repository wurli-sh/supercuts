import type { ReactNode } from "react";
import { primaryDeployment } from "@/lib/deployments";
import { Footer } from "./footer";
import { RailNav } from "./rail-nav";

/** The page frame for every public page: rail nav, content column, footer. */
export function Shell({ children }: { children: ReactNode }) {
  const d = primaryDeployment();
  const network = d ? `${d.label} live` : "Not deployed";
  return (
    <div className="min-h-svh bg-bg">
      <RailNav network={network} />
      <div className="lg:pl-56">
        <main id="main" className="outline-none" tabIndex={-1}>
          {children}
        </main>
        <Footer network={network} />
      </div>
    </div>
  );
}

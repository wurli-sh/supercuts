import type { ReactNode } from "react";
import { Footer } from "./footer";
import { RailNav } from "./rail-nav";

/** The page frame for every public page: rail nav, content column, footer. */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh bg-bg">
      <RailNav />
      <div className="lg:pl-56">
        <main id="main" className="outline-none" tabIndex={-1}>
          {children}
        </main>
        <Footer />
      </div>
    </div>
  );
}

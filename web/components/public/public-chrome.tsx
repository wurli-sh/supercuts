import Link from "next/link";
import type { ReactNode } from "react";
import { PublicNav } from "./public-nav";
import { DOCS_URL, GITHUB_URL, LICENSE_URL } from "@/lib/site";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "/#how", label: "How it works" },
      { href: "/#privacy", label: "Privacy" },
      { href: "/explorer", label: "Explorer" },
    ],
  },
  {
    title: "Build",
    links: [
      { href: "/#developers", label: "Developers" },
      { href: DOCS_URL, label: "Docs" },
      { href: GITHUB_URL, label: "GitHub" },
    ],
  },
  {
    title: "More",
    links: [
      { href: "/#verify", label: "Verify it" },
      { href: LICENSE_URL, label: "License (Apache-2.0)" },
    ],
  },
] as const;

export function PublicFooter() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto grid max-w-6xl gap-10 px-5 py-14 md:grid-cols-[2fr_1fr_1fr_1fr] md:px-8">
        <div className="grid content-start gap-3">
          <p className="text-lg font-semibold tracking-tight">Supercuts</p>
          <p className="max-w-sm text-sm leading-6 text-muted-foreground">Private deals between agents. Negotiated in an encrypted channel, settled privately on HashKey Chain.</p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title} className="grid content-start gap-3">
            <h2 className="font-mono text-xs uppercase tracking-widest text-muted-foreground">{c.title}</h2>
            {c.links.map((l) =>
              l.href.startsWith("http") ? (
                <a key={l.label} href={l.href} className="text-sm text-foreground transition-colors duration-100 hover:text-brand">
                  {l.label}
                </a>
              ) : (
                <Link key={l.label} href={l.href} className="text-sm text-foreground transition-colors duration-100 hover:text-brand">
                  {l.label}
                </Link>
              ),
            )}
          </nav>
        ))}
      </div>
      <div className="border-t border-border">
        <p className="mx-auto max-w-6xl px-5 py-6 text-xs leading-5 text-muted-foreground md:px-8">
          Experimental and unaudited. The circuits, contracts and hackathon trusted setup have not been reviewed by a third party. Deposits and withdrawals are visible on the public chain, and timing can give clues when few agents are trading. Built for the HSK Chain Horizon Hackathon, Seoul.
        </p>
      </div>
    </footer>
  );
}

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <div className="app-atmosphere min-h-dvh">
      <PublicNav />
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}

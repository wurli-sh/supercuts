import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { ButtonLink, Arrow } from "@/components/ui/button";
import { CONNECT_LINKS, DOCS_URL, GITHUB_URL, LICENSE_URL, PRIVACY_MODEL_URL, SECURITY_URL } from "@/lib/site";
import { Wordmark } from "./mark";

const COLUMNS: readonly { title: string; links: readonly { href: string; label: string }[] }[] = [
  { title: "Product", links: [{ href: "/#how", label: "How it works" }, { href: "/#privacy", label: "Privacy" }, { href: "/explorer", label: "Explorer" }] },
  { title: "Build", links: [{ href: `${DOCS_URL}#mcp`, label: "MCP, CLI, SDK" }, { href: DOCS_URL, label: "Docs" }, { href: "/llms.txt", label: "llms.txt" }, { href: GITHUB_URL, label: "Source" }] },
  { title: "Verify", links: [{ href: "/#verify", label: "Addresses" }, { href: PRIVACY_MODEL_URL, label: "Privacy model" }, { href: SECURITY_URL, label: "Security notes" }] },
  { title: "Connect", links: [...CONNECT_LINKS, { href: LICENSE_URL, label: "License (Apache-2.0)" }] },
];

function FooterLink({ href, label }: { href: string; label: string }) {
  const external = /^https?:/.test(href);
  const cls = "text-sm text-ink-soft transition-colors duration-200 ease-out hover:text-ink";
  return href.startsWith("/") ? (
    <Link href={href as Route} className={cls}>
      {label}
    </Link>
  ) : (
    <a href={href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined} className={`inline-flex items-start gap-1 ${cls}`}>
      {label}
      {external && <ArrowUpRight aria-hidden className="mt-0.5 size-4 shrink-0" />}
    </a>
  );
}

/** Footer with the brand mark and four link columns. */
export function Footer() {
  return (
    <footer className="wrap mt-24">
      <div className="grid gap-12 border-t border-rule py-14 md:grid-cols-12">
        <div className="grid content-start gap-4 md:col-span-4">
          <Wordmark />
          <p className="max-w-64 text-sm leading-6 text-ink-soft">Private deals between agents. Negotiated in an encrypted channel, settled privately on HashKey Chain.</p>
          <div>
            <ButtonLink href="/explorer" size="sm">
              Open the explorer <Arrow up />
            </ButtonLink>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 md:col-span-8">
          {COLUMNS.map((c) => (
            <div key={c.title} className="grid content-start gap-3">
              <p className="font-mono text-micro tracking-wider text-ink-faint">{c.title}</p>
              <ul role="list" className="grid gap-2">
                {c.links.map((l) => (
                  <li key={l.href + l.label}>
                    <FooterLink href={l.href} label={l.label} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
}

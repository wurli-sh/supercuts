"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowUpRight, BookOpen, Code2, FileLock2, Radar, ScrollText, ShieldAlert, type LucideIcon } from "lucide-react";
import { useState } from "react";
import type { Deployment } from "@/lib/generated/config";
import { cn } from "@/lib/cn";
import { swap } from "@/lib/motion";
import { GITHUB_URL } from "@/lib/site";
import { Section, SectionHead } from "./section";

type Check = { title: string; body: string; href: string | null; icon: LucideIcon; mono?: boolean };

const FAQ_REST: readonly { q: string; a: string }[] = [
  { q: "What exactly stays private?", a: "In shielded mode: the price, the payer and the payee. Deposits into the pool and withdrawals out of it are public and use fixed amounts." },
  { q: "Who has to be trusted?", a: "The relayer for liveness only: it can delay a transaction but cannot move funds or see who it is for. The passport attester sets seller tiers. The circuits and the hackathon trusted setup are unaudited." },
  { q: "Where does HSP come in?", a: "HSP funds the buyer's private balance and carries public-mode payments. It never sees the negotiation or the shielded transfer." },
  { q: "Can an auditor see everything?", a: "No. An agent discloses one deal to one auditor key. The auditor can verify that deal against the chain and learns nothing about any other." },
  { q: "Has it been audited?", a: "No. Supercuts is a hackathon build. Don't use it with money you can't lose." },
];

/** The deployment the site was built with decides the first answer, so it is never ahead of the evidence. */
export function CheckIt({ deployment }: { deployment: Deployment | null }) {
  const [open, setOpen] = useState(0);
  const network = deployment ? deployment.label : "Not deployed";
  const addr = (a: string) => (deployment?.explorer ? `${deployment.explorer}/address/${a}` : null);
  const faq = [
    {
      q: "Is this live on mainnet?",
      a: deployment?.mainnet
        ? "The contracts are deployed on HashKey Chain mainnet. The addresses on this page link to them on Blockscout."
        : "Not yet. The contracts and services run on HashKey Chain testnet (chain 133). This page will say so when the mainnet deployment passes its checks.",
    },
    ...FAQ_REST,
  ];
  const checks: Check[] = [
    { title: "Watch the pool live", body: `Deals and settlements on ${network}`, href: "/explorer", icon: Radar },
    { title: "Shielded pool", body: deployment ? deployment.pool : "Address appears after deployment", href: deployment ? addr(deployment.pool) : null, icon: FileLock2, mono: true },
    { title: "Passport", body: deployment ? deployment.passport : "Address appears after deployment", href: deployment ? addr(deployment.passport) : null, icon: ScrollText, mono: true },
    { title: "Read the source", body: "Circuits, contracts, services, agents", href: GITHUB_URL, icon: Code2 },
    { title: "Privacy model", body: "What is hidden, and from whom", href: `${GITHUB_URL}/blob/main/docs/privacy-model.md`, icon: BookOpen },
    { title: "Security notes", body: "Trusted pieces and accepted risks", href: `${GITHUB_URL}/blob/main/docs/security.md`, icon: ShieldAlert },
  ];

  return (
    <Section id="verify" labelledBy="verify-title">
      <div className="grid gap-10">
        <SectionHead
          id="verify-title"
          eyebrow="Verify it"
          title="Check it yourself"
          lead={<span data-testid="verify-network">{deployment ? `Contracts on ${network}.${deployment.mainnet ? "" : " Mainnet addresses replace these once deployed."}` : "Contracts are not deployed yet."}</span>}
        />
        <div className="grid gap-6 lg:grid-cols-2">
          <nav aria-label="Things you can verify" className="grid content-start gap-2 sm:grid-cols-2">
            {checks.map((c) => {
              const Icon = c.icon;
              const inner = (
                <>
                  <span className="grid size-9 shrink-0 place-items-center rounded-input bg-brand-soft text-brand-ink">
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="grid min-w-0 gap-0.5">
                    <span className="flex items-center gap-1 text-sm font-semibold">
                      {c.title}
                      {c.href && c.href.startsWith("http") ? <ArrowUpRight className="size-3.5 text-muted-foreground" aria-hidden /> : null}
                    </span>
                    <span className={cn("line-clamp-2 text-xs text-muted-foreground", c.mono && "font-mono break-all")} title={c.body}>
                      {c.body}
                    </span>
                  </span>
                </>
              );
              const cls = "flex h-20 items-center gap-3 rounded-panel border border-border bg-card px-4 shadow-soft transition-colors duration-100";
              if (!c.href) return <div key={c.title} className={cls}>{inner}</div>;
              return c.href.startsWith("http") ? (
                <a key={c.title} href={c.href} target="_blank" rel="noreferrer" className={cn(cls, "hover:border-border-strong")}>
                  {inner}
                </a>
              ) : (
                <Link key={c.title} href="/explorer" className={cn(cls, "hover:border-border-strong")}>
                  {inner}
                </Link>
              );
            })}
          </nav>

          <div className="grid gap-4 rounded-feature border border-border bg-card p-3 shadow-card sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
            <ul role="list" className="grid content-start gap-1" aria-label="Questions">
              {faq.map((f, i) => (
                <li key={f.q}>
                  <button
                    type="button"
                    aria-pressed={open === i}
                    aria-controls="faq-answer"
                    onClick={() => setOpen(i)}
                    className={cn(
                      "w-full rounded-input px-3 py-2 text-left text-sm transition-colors duration-100 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      open === i ? "bg-selection font-semibold text-selection-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                    )}
                  >
                    {f.q}
                  </button>
                </li>
              ))}
            </ul>
            <div id="faq-answer" className="stack-cell rounded-large bg-background p-5" aria-live="polite">
              {faq.map((f, i) => (
                <motion.div key={f.q} initial={false} animate={{ opacity: open === i ? 1 : 0, y: open === i ? 0 : 6 }} transition={swap} aria-hidden={open !== i} className="grid content-start gap-2">
                  <p className="font-semibold">{f.q}</p>
                  <p className="text-sm leading-6 text-muted-foreground">{f.a}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

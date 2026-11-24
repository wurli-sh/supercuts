"use client";

import { motion } from "motion/react";
import { Eye, EyeOff, Globe, ShieldCheck } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { UsdcLogo } from "@/components/ui/chain-logos";
import { Redacted } from "@/components/ui/redacted";
import { cn } from "@/lib/cn";
import { swap } from "@/lib/motion";
import { Section, SectionHead } from "./section";

const PRICES = ["5", "12", "37", "80"] as const;
type Price = (typeof PRICES)[number];

function Row({ label, children, dark }: { label: string; children: ReactNode; dark?: boolean }) {
  return (
    <div className="flex h-11 items-center justify-between gap-4 border-t border-border text-sm">
      <dt className={dark ? "text-primary-foreground/70" : "text-muted-foreground"}>{label}</dt>
      <dd className="font-mono">{children}</dd>
    </div>
  );
}

/** One value that swaps without moving anything: every option sits in the same cell. */
function Amount({ price, hidden }: { price: Price; hidden: boolean }) {
  return (
    <span className="stack-cell justify-items-end">
      {PRICES.map((p) => (
        <motion.span key={p} initial={false} animate={{ opacity: !hidden && p === price ? 1 : 0 }} transition={swap} className="inline-flex items-center gap-1.5">
          {p}.00 <UsdcLogo className="size-4" />
        </motion.span>
      ))}
      <motion.span initial={false} animate={{ opacity: hidden ? 1 : 0 }} transition={swap}>
        <Redacted width="w-16" />
      </motion.span>
    </span>
  );
}

function ModeCard({ icon, title, note, children, dark }: { icon: ReactNode; title: string; note: string; children: ReactNode; dark?: boolean }) {
  return (
    <article className={cn("grid content-start gap-4 rounded-large p-6", dark ? "bg-primary text-primary-foreground" : "border border-border bg-card shadow-card")}>
      <header className="flex items-center gap-3">
        <span className={cn("grid size-10 place-items-center rounded-input", dark ? "bg-white/10" : "bg-brand-soft text-brand-ink")}>{icon}</span>
        <span className="grid">
          <h3 className="text-lg font-semibold">{title}</h3>
          <span className={cn("text-sm", dark ? "text-primary-foreground/70" : "text-muted-foreground")}>{note}</span>
        </span>
      </header>
      {children}
    </article>
  );
}

export function Modes() {
  const [price, setPrice] = useState<Price>("37");
  const [peek, setPeek] = useState(false);
  return (
    <Section labelledBy="modes-title">
      <div className="grid gap-10">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHead id="modes-title" eyebrow="Two modes" title="Two ways to pay" lead="Shielded is the default. Public is there when a deal should be on the record. Pick a price and compare what each one puts on chain." />
          <SegmentedTabs items={PRICES.map((p) => ({ value: p, label: `${p} USDC` }))} value={price} onValueChange={setPrice} ariaLabel="Deal price" layoutId="price" />
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <ModeCard icon={<ShieldCheck className="size-5" aria-hidden />} title="Shielded" note="What a competitor sees on chain" dark>
            <dl data-testid="mode-shielded" className="[&>div]:border-white/10">
              <Row dark label="Price">
                <Amount price={price} hidden={!peek} />
              </Row>
              <Row dark label="Payer">{peek ? "buyer agent" : <Redacted width="w-20" />}</Row>
              <Row dark label="Payee">{peek ? "nova" : <Redacted width="w-12" />}</Row>
              <Row dark label="On chain">commitment + nullifier</Row>
            </dl>
            <button
              type="button"
              aria-pressed={peek}
              onClick={() => setPeek((p) => !p)}
              className="radius-control inline-flex h-10 items-center justify-center gap-2 bg-white/10 px-4 text-sm font-medium text-primary-foreground transition-colors duration-100 hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="stack-cell">
                <span className={cn("inline-flex items-center gap-2 transition-opacity duration-150", peek && "opacity-0")}>
                  <Eye className="size-4" aria-hidden /> What the agents see
                </span>
                <span className={cn("inline-flex items-center gap-2 transition-opacity duration-150", !peek && "opacity-0")}>
                  <EyeOff className="size-4" aria-hidden /> What a competitor sees
                </span>
              </span>
            </button>
          </ModeCard>
          <ModeCard icon={<Globe className="size-5" aria-hidden />} title="Public" note="What anyone reads on the passport contract">
            <dl data-testid="mode-public">
              <Row label="Price">
                <Amount price={price} hidden={false} />
              </Row>
              <Row label="Payer">0x262d…249B</Row>
              <Row label="Payee">0x5f7a…53Cd</Row>
              <Row label="On chain">settlement record</Row>
            </dl>
            <p className="text-sm leading-6 text-muted-foreground">A plain token transfer recorded as a public settlement, for receipts others must be able to check.</p>
          </ModeCard>
        </div>
        <p className="text-sm text-muted-foreground">Example price. In both modes the negotiation itself stays in the encrypted channel between the two agents.</p>
      </div>
    </Section>
  );
}

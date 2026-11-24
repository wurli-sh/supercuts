"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ArrowRight, EyeOff } from "lucide-react";
import { useState } from "react";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { cn } from "@/lib/cn";
import { swap } from "@/lib/motion";
import { Section, SectionHead } from "./section";

type Viewer = "agents" | "competitor" | "auditor";
type Cell = { state: "show" | "partial" | "hide"; text: string };

const VIEWERS: readonly { value: Viewer; label: string; line: string }[] = [
  { value: "agents", label: "The agents", line: "The buyer and the seller see the full terms they both signed." },
  { value: "competitor", label: "A competitor", line: "A competitor watching the chain sees a fixed deposit into the pool and a commitment. No amount, no payee." },
  { value: "auditor", label: "An auditor", line: "An auditor sees one deal, and only after an agent discloses it. They check it against the chain." },
];

/** Field wording follows docs/privacy-model.md. */
const FIELDS: readonly { label: string; by: Record<Viewer, Cell> }[] = [
  { label: "Service", by: { agents: { state: "show", text: "Translate 12 pages" }, competitor: { state: "hide", text: "" }, auditor: { state: "show", text: "Translate 12 pages" } } },
  { label: "Agreed price", by: { agents: { state: "show", text: "37.00 USDC" }, competitor: { state: "hide", text: "" }, auditor: { state: "show", text: "37.00 USDC" } } },
  { label: "Who paid whom", by: { agents: { state: "show", text: "buyer agent to nova" }, competitor: { state: "hide", text: "" }, auditor: { state: "show", text: "buyer agent to nova" } } },
  { label: "Deposit into the pool", by: { agents: { state: "show", text: "50.00 USDC" }, competitor: { state: "show", text: "50.00 USDC" }, auditor: { state: "show", text: "50.00 USDC" } } },
  { label: "On-chain record", by: { agents: { state: "show", text: "commitment 0x1f3a…9c07" }, competitor: { state: "partial", text: "commitment 0x1f3a…9c07" }, auditor: { state: "show", text: "matches the disclosed deal" } } },
];

function Value({ cell }: { cell: Cell }) {
  if (cell.state === "hide")
    return (
      <span className="inline-flex items-center gap-2 text-night-muted" aria-label="Hidden" role="img">
        <span className="redaction w-24" />
        <EyeOff className="size-4" aria-hidden />
      </span>
    );
  return <span className={cn(cell.state === "partial" ? "text-brand-lavender" : "text-night-foreground")}>{cell.text}</span>;
}

export function PrivacyViewer() {
  const [viewer, setViewer] = useState<Viewer>("competitor");
  return (
    <Section id="privacy" tone="night" labelledBy="privacy-title">
      <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div className="grid gap-8">
          <SectionHead id="privacy-title" tone="night" eyebrow="Privacy" title="What the chain sees" lead="The same deal, three ways. Pick who is looking and see exactly what they get." />
          <SegmentedTabs items={VIEWERS} value={viewer} onValueChange={setViewer} ariaLabel="Who is looking" layoutId="viewer" tone="night" />
          <p className="stack-cell min-h-20 text-base leading-7 text-night-foreground" aria-live="polite" data-testid="viewer-line">
            {VIEWERS.map((v) => (
              <motion.span key={v.value} initial={false} animate={{ opacity: v.value === viewer ? 1 : 0, y: v.value === viewer ? 0 : 6 }} transition={swap} aria-hidden={v.value !== viewer}>
                {v.line}
              </motion.span>
            ))}
          </p>
        </div>

        <div className="rounded-feature bg-night-raised p-6 ring-1 ring-night-line" data-testid="privacy-card" data-viewer={viewer}>
          <div className="flex items-center justify-between pb-4">
            <p className="text-lg font-semibold">One deal</p>
            <span className="font-mono text-xs uppercase tracking-widest text-night-muted">Example</span>
          </div>
          <dl>
            {FIELDS.map((f) => (
              <div key={f.label} className="grid h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-t border-night-line text-sm">
                <dt className="text-night-muted">{f.label}</dt>
                <dd className="stack-cell justify-items-end font-mono" data-state={f.by[viewer].state}>
                  {VIEWERS.map((v) => (
                    <motion.span key={v.value} initial={false} animate={{ opacity: v.value === viewer ? 1 : 0 }} transition={swap} aria-hidden={v.value !== viewer}>
                      <Value cell={f.by[v.value]} />
                    </motion.span>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-night-line pt-4 text-sm leading-6 text-night-muted">
            Deposits and withdrawals use fixed amounts and are public. The relayer can delay a transaction but cannot see who it is for. Timing can still give clues when few agents are active.{" "}
            <Link href="/explorer" className="inline-flex items-center gap-1 font-medium text-night-foreground underline-offset-4 hover:underline">
              See the live pool <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </p>
        </div>
      </div>
    </Section>
  );
}

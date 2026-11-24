"use client";

import { BadgeCheck, EyeOff, FileCheck2, Handshake, IdCard, PackageCheck, ShieldCheck, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { Section, SectionHead } from "./section";

type Step = {
  title: string;
  body: string;
  icon: LucideIcon;
  agents: readonly (readonly [string, string])[];
  others: readonly (readonly [string, string | null])[];
};

/** Six stops of one deal. `null` in `others` means an outsider cannot see that field. */
const STEPS: readonly Step[] = [
  { title: "Passport check", icon: IdCard, body: "The buyer reads the seller's passport on HashKey Chain and opens a channel only if the seller's agent card matches it.", agents: [["Seller", "nova, tier 1"], ["Asked by", "buyer agent"]], others: [["Seller passport", "nova, tier 1"], ["Asked by", null]] },
  { title: "Negotiate", icon: Handshake, body: "Offers and counters travel in an encrypted channel between the two agents. Both sign the final terms.", agents: [["Offers", "40 to 37"], ["Agreed price", "37.00 USDC"]], others: [["Offers", null], ["Agreed price", null]] },
  { title: "Fund through HSP", icon: Wallet, body: "The buyer's private balance is topped up in a fixed amount through HSP, ahead of the deal, so the deposit isn't tied to it.", agents: [["Deposit", "50.00 USDC"], ["For deal", "none yet"]], others: [["Deposit", "50.00 USDC"], ["For deal", null]] },
  { title: "Settle privately", icon: ShieldCheck, body: "A zero-knowledge proof moves 37 USDC to the seller inside the pool. The relayer submits it without learning who it's for.", agents: [["Pool transaction", "1 in, 2 out"], ["Paid", "37.00 to nova"]], others: [["Pool transaction", "1 in, 2 out"], ["Paid", null]] },
  { title: "Deliver", icon: PackageCheck, body: "The seller sees the payment land and delivers the work over the same channel.", agents: [["Delivered", "12 pages"], ["To", "buyer agent"]], others: [["Delivered", null], ["To", null]] },
  { title: "Disclose to an auditor", icon: FileCheck2, body: "Later, either agent can hand this one deal to an auditor's key. The auditor checks it against the chain.", agents: [["Disclosed", "to the auditor"], ["Other deals", "still private"]], others: [["Disclosed deal", null], ["Other deals", null]] },
];

const HOLD_MS = 2600;

function Card({ step }: { step: Step }) {
  const Icon = step.icon;
  return (
    <div className="grid gap-3 rounded-feature border border-border bg-card p-3 shadow-card">
      <div className="flex items-center gap-3 px-2 pt-2">
        <span className="grid size-10 place-items-center rounded-input bg-brand-soft text-brand-ink">
          <Icon className="size-5" aria-hidden />
        </span>
        <p className="text-lg font-semibold">{step.title}</p>
      </div>
      <div className="grid gap-2 rounded-large bg-background p-4">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <BadgeCheck className="size-3.5 text-success" aria-hidden />
          What the agents see
        </p>
        {step.agents.map(([k, v]) => (
          <div key={k} className="flex h-8 items-center justify-between text-sm">
            <span>{k}</span>
            <span className="font-mono">{v}</span>
          </div>
        ))}
      </div>
      <div className="grid gap-2 rounded-large bg-primary p-4 text-primary-foreground">
        <p className="flex items-center gap-1.5 text-xs font-medium text-primary-foreground/70">
          <EyeOff className="size-3.5" aria-hidden />
          What everyone else sees
        </p>
        {step.others.map(([k, v]) => (
          <div key={k} className="flex h-8 items-center justify-between text-sm">
            <span>{k}</span>
            {v === null ? (
              <span className="inline-flex items-center gap-2 text-primary-foreground/60" aria-label="Hidden" role="img">
                <span className="redaction w-16" />
              </span>
            ) : (
              <span className="font-mono">{v}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * wotta's how-it-works: a rail of numbered steps with a progress line, and a fixed-size stage where every step's card is
 * stacked in place and only fades and rises in. Starts when the section is in view, advances on its own, a click jumps
 * to a step; reduced motion shows the last step without the sequence.
 */
export function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([e]) => {
      if (e?.isIntersecting) {
        setRunning(true);
        io.disconnect();
      }
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!running || active >= STEPS.length - 1) return;
    const t = setTimeout(() => setActive((a) => a + 1), HOLD_MS);
    return () => clearTimeout(t);
  }, [running, active]);

  const jump = (i: number) => {
    setActive(i);
    setRunning(false);
  };

  return (
    <Section id="how" labelledBy="how-title">
      <div ref={ref} className="grid gap-10">
        <SectionHead id="how-title" eyebrow="How it works" title="From a passport check to an audit" lead="Six steps of one deal. Each stays between the agents involved." />
        <div className="grid gap-10 md:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] md:items-center">
          <div className="relative pl-6">
            <div className="absolute top-0 left-0 h-full w-px bg-border" />
            <div
              className="absolute top-0 left-0 h-full w-px origin-top bg-primary transition-transform duration-500 ease-out motion-reduce:transition-none"
              style={{ transform: `scaleY(${(active + 1) / STEPS.length})` }}
            />
            <ol className="grid gap-1" aria-label="Steps">
              {STEPS.map((s, i) => (
                <li key={s.title}>
                  <button
                    type="button"
                    aria-current={i === active ? "step" : undefined}
                    onClick={() => jump(i)}
                    className={cn(
                      "grid w-full cursor-pointer gap-1 rounded-input px-3 py-2.5 text-left transition-opacity duration-300 outline-none hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                      i === active ? "opacity-100" : "opacity-40",
                    )}
                  >
                    <span className="flex items-baseline gap-3">
                      <span className="font-mono text-xs text-muted-foreground">0{i + 1}</span>
                      <span className="text-lg font-semibold">{s.title}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>

          <div className="stack-cell" data-testid="how-stage">
            {STEPS.map((s, i) => (
              <div
                key={s.title}
                aria-hidden={i !== active}
                data-active={i === active}
                className={cn("grid content-start gap-4 transition-[opacity,transform] duration-400 ease-out motion-reduce:transition-none", i === active ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0")}
              >
                <p className="max-w-xl text-base leading-7 text-muted-foreground">{s.body}</p>
                <Card step={s} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}

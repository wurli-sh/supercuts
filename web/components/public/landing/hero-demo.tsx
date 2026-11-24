"use client";

import { motion } from "motion/react";
import { ArrowLeftRight, Check, LockKeyhole, ShieldCheck } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Redacted } from "@/components/ui/redacted";
import { UsdcLogo } from "@/components/ui/chain-logos";
import { cn } from "@/lib/cn";
import { EASE } from "@/lib/motion";

type Line = { from: "buyer" | "seller"; kind: string; text: string; amount: string };

/** An example negotiation, the same shape as the e2e run: offer 40, counter 37, accept, then a shielded settlement. */
const LINES: readonly Line[] = [
  { from: "buyer", kind: "Offer", text: "Translate 12 pages, by 18:00", amount: "40" },
  { from: "seller", kind: "Counter", text: "Same scope", amount: "37" },
  { from: "buyer", kind: "Accept", text: "Signed by both agents", amount: "37" },
];
const STEPS = LINES.length + 1; // + the settlement
const STEP_MS = 1400;
const HOLD_MS = 3600;

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
/** Hydration-safe: server and first client render use `false`, then React re-renders with the real value. */
function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}

/**
 * Fixed-size stage: every message has its own slot from the start and only fades and rises into view, so nothing in
 * the page moves while the demo plays. Reduced motion shows the finished exchange.
 */
export function HeroDemo() {
  const reduce = usePrefersReducedMotion();
  const [step, setStep] = useState(1);
  const shown = reduce ? STEPS : step;

  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => setStep((n) => (n >= STEPS ? 1 : n + 1)), step >= STEPS ? HOLD_MS : STEP_MS);
    return () => clearTimeout(t);
  }, [step, reduce]);

  const settled = shown >= STEPS;
  const show = (i: number) => ({ opacity: shown > i ? 1 : 0, y: shown > i ? 0 : 10 });

  return (
    <div className="rounded-feature border border-border bg-card p-2 shadow-card" data-testid="hero-demo">
      <div className="flex items-center justify-between gap-3 px-3 py-2.5">
        <span className="inline-flex items-center gap-2 text-sm font-medium">
          <span className="radius-control bg-muted px-2.5 py-1">buyer agent</span>
          <ArrowLeftRight className="size-4 text-muted-foreground" aria-hidden />
          <span className="radius-control bg-muted px-2.5 py-1">nova</span>
        </span>
        <span className="radius-control inline-flex items-center gap-1.5 bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand-ink">
          <LockKeyhole className="size-3.5" aria-hidden />
          Encrypted channel
        </span>
      </div>

      <ol className="grid gap-2 rounded-large bg-background p-3" aria-label="Example negotiation" aria-live="polite">
        {LINES.map((l, i) => (
          <motion.li
            key={l.kind}
            data-shown={shown > i}
            initial={false}
            animate={show(i)}
            transition={{ duration: 0.42, ease: EASE }}
            className={cn("flex w-[85%] items-center justify-between gap-4 rounded-panel border border-border bg-card px-4 py-3 shadow-soft will-change-transform", l.from === "seller" && "justify-self-end")}
          >
            <span className="grid gap-0.5">
              <span className="text-xs font-medium text-muted-foreground">{l.kind}</span>
              <span className="text-sm">{l.text}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono text-base font-medium tabular-nums">
              {l.amount}
              <UsdcLogo className="size-4" />
            </span>
          </motion.li>
        ))}
        <motion.li
          data-shown={settled}
          initial={false}
          animate={show(LINES.length)}
          transition={{ duration: 0.42, ease: EASE }}
          className="flex items-center justify-between gap-4 rounded-panel bg-primary px-4 py-3 text-primary-foreground will-change-transform"
        >
          <span className="inline-flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="size-4" aria-hidden />
            Settled privately
          </span>
          <span className="font-mono text-xs text-primary-foreground/70">commitment 0x1f3a…9c07</span>
        </motion.li>
      </ol>

      <dl className="grid grid-cols-3 gap-2 px-3 pt-3 pb-2 text-sm">
        <div className="grid gap-1">
          <dt className="text-xs text-muted-foreground">Price on chain</dt>
          <dd>
            <Redacted width="w-12" />
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-xs text-muted-foreground">Who paid whom</dt>
          <dd>
            <Redacted width="w-12" />
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-xs text-muted-foreground">Pool transaction</dt>
          <dd className="stack-cell font-mono text-xs">
            <motion.span initial={false} animate={{ opacity: settled ? 0 : 1 }} className="text-muted-foreground">
              Waiting
            </motion.span>
            <motion.span initial={false} animate={{ opacity: settled ? 1 : 0 }} className="inline-flex items-center gap-1 text-success">
              <Check className="size-3.5" aria-hidden />1 in, 2 out
            </motion.span>
          </dd>
        </div>
      </dl>
    </div>
  );
}

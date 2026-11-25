"use client";

import { useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useReducedAfterMount } from "@/lib/use-reduced";

/**
 * pollar-news counted grid: one cell per USDC. A 50 deposit splits into 37 for the seller (blue) and 13 change, then the
 * seller withdraws 10, 10, 10 and 5 in public and keeps 2 private. The numbers are the recorded e2e:local run.
 */
const CELLS = 50;
const DEAL = 37;
const PIECES = [10, 10, 10, 5];
const PHASES = ["Deposit 50 (public, fixed amount)", "Transfer 37 to the seller (private)", "Withdraw 10, 10, 10, 5 (public, fixed amounts)"] as const;

export function NoteSplit() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduce = useReducedAfterMount();
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    if (reduce || !inView) return;
    const t = setInterval(() => setPhase((p) => (p + 1) % PHASES.length), 2400);
    return () => clearInterval(t);
  }, [inView, reduce]);
  const p = reduce ? 2 : phase;
  const withdrawn = PIECES.reduce((a, b) => a + b, 0);

  return (
    <figure ref={ref} className="crt border border-night-line" data-testid="docs-note-split">
      <div className="relative z-0 grid gap-4 p-4 md:p-6">
        <div className="flex items-center justify-between font-mono text-micro tracking-wider text-night-muted">
          <span>Fig. 3 · one cell = 1 USDC</span>
          <span className="tabular-nums">{p + 1} / 3</span>
        </div>
        <div className="grid w-full max-w-sm grid-cols-10 gap-1 self-center justify-self-center" aria-hidden>
          {Array.from({ length: CELLS }, (_, i) => {
            const seller = i < DEAL;
            const out = seller && i < withdrawn;
            return (
              <span
                key={i}
                className={cn(
                  "aspect-square border transition-colors duration-300 ease-out",
                  p === 0 && "border-night-muted hatch-night",
                  p === 1 && (seller ? "border-blue-bright bg-blue" : "border-night-muted hatch-night"),
                  p === 2 && (out ? "border-night-ink bg-night-ink" : seller ? "border-blue-bright bg-blue" : "border-night-muted hatch-night"),
                )}
              />
            );
          })}
        </div>
        <div className="grid gap-2 font-mono text-micro text-night-muted sm:grid-cols-3">
          <span className="flex items-center gap-2"><span className="size-2 border border-night-muted hatch-night" aria-hidden /> Buyer&rsquo;s private note</span>
          <span className="flex items-center gap-2"><span className="size-2 bg-blue" aria-hidden /> Seller&rsquo;s private note</span>
          <span className="flex items-center gap-2"><span className="size-2 bg-night-ink" aria-hidden /> Withdrawn in public</span>
        </div>
        <figcaption className="grid gap-1 text-sm">
          <span className="text-night-ink">{PHASES[p]}</span>
          <span className="font-mono text-xs text-night-muted">The chain sees 50 in and 10 + 10 + 10 + 5 out. It never sees 37; the seller keeps 2 private.</span>
        </figcaption>
      </div>
    </figure>
  );
}

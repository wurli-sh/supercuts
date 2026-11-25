"use client";

import { useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useReducedAfterMount } from "@/lib/use-reduced";

/**
 * pollar-news timeline with a live counter: a deal walks its states while a mono clock ticks in blue. Step times are
 * the recorded e2e:local run (docs/evidence/e2e-local-2026-11-24.json): offer 87 ms, accept 310 ms, settle 2813 ms.
 */
const STEPS = [
  { state: "draft", tool: "open_negotiation", ms: 0 },
  { state: "negotiating", tool: "propose_offer", ms: 87 },
  { state: "agreed", tool: "accept_offer", ms: 310 },
  { state: "settling", tool: "settle_deal", ms: 0 },
  { state: "delivered", tool: "deal_status", ms: 2813 },
] as const;
/** Cumulative time at which each state is reached. */
const REACHED = STEPS.reduce<number[]>((acc, s, i) => [...acc, (acc[i - 1] ?? 0) + s.ms], []);
const TOTAL = REACHED.at(-1)!;
const HOLD = 1600;

export function DealTimeline() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduce = useReducedAfterMount();
  const [t, setT] = useState(0);
  useEffect(() => {
    if (reduce || !inView) return;
    const start = performance.now();
    let raf = 0;
    // Slowed 1.5x so each state can be read; the label shows the real recorded time.
    const tick = (now: number) => {
      setT(((now - start) / 1.5) % (TOTAL + HOLD));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, reduce]);
  const clock = reduce ? TOTAL : Math.min(t, TOTAL);
  const current = REACHED.filter((r) => r <= clock).length - 1;

  return (
    <figure ref={ref} className="crt border border-night-line" data-testid="docs-deal-timeline">
      <div className="relative z-0 grid gap-5 p-4 md:p-6">
        <div className="flex items-center justify-between font-mono text-micro tracking-wider text-night-muted">
          <span>Fig. 2 · one shielded deal, recorded run</span>
          <span className="tabular-nums text-blue-bright" aria-hidden>
            +{(clock / 1000).toFixed(3)} s
          </span>
        </div>
        <ol className="grid grid-cols-5 gap-1" aria-label="Deal states in order: draft, negotiating, agreed, settling, delivered. The recorded run took 3.2 seconds.">
          {STEPS.map((s, i) => {
            const done = i <= current;
            const now = i === current;
            return (
              <li key={s.state} className="grid gap-2">
                <span className={cn("h-1.5 transition-colors duration-300 ease-out", now ? "bg-blue-bright" : done ? "bg-night-muted" : "bg-night-line")} aria-hidden />
                <span className={cn("text-xs transition-colors duration-300 ease-out md:text-sm", now ? "text-night-ink" : done ? "text-night-muted" : "text-night-line")}>{s.state}</span>
                <span className="hidden font-mono text-micro text-night-muted sm:block">{s.tool}</span>
              </li>
            );
          })}
        </ol>
        <figcaption className="font-mono text-xs text-night-muted">
          On chain during all of this: one claim, one private transfer. <span className="text-night-ink">No price, no seller address.</span>
        </figcaption>
      </div>
    </figure>
  );
}

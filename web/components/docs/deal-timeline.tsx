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
const reachedAt = (ms: number) => REACHED.filter((r) => r <= ms).length - 1;
const fmt = (ms: number) => `+${(ms / 1000).toFixed(3)} s`;

export function DealTimeline() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduce = useReducedAfterMount();
  const clockRef = useRef<HTMLSpanElement>(null);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (reduce || !inView) return;
    const start = performance.now();
    let raf = 0;
    // Slowed 1.5x so each state can be read; the label shows the real recorded time. The clock text is written to the
    // DOM directly and React re-renders only when the state changes, not every frame.
    const tick = (now: number) => {
      const c = Math.min(((now - start) / 1.5) % (TOTAL + HOLD), TOTAL);
      // Update React's own text node so a later render never writes to a detached one.
      const text = clockRef.current?.firstChild;
      if (text) text.nodeValue = fmt(c);
      setStep(reachedAt(c));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, reduce]);
  const current = reduce ? STEPS.length - 1 : step;

  return (
    <figure ref={ref} className="border border-line bg-surface" data-testid="docs-deal-timeline">
      <div className="grid gap-5 p-4 md:p-6">
        <div className="flex items-center justify-between font-mono text-micro tracking-wider text-ink-faint">
          <span>Fig. 2 · one shielded deal, recorded run</span>
          <span ref={clockRef} className="tabular-nums text-blue" aria-hidden>
            {fmt(reduce ? TOTAL : 0)}
          </span>
        </div>
        <ol className="grid grid-cols-5 gap-1" aria-label="Deal states in order: draft, negotiating, agreed, settling, delivered. The recorded run took 3.2 seconds.">
          {STEPS.map((s, i) => {
            const done = i <= current;
            const now = i === current;
            return (
              <li key={s.state} className="grid gap-2">
                <span className={cn("h-1.5 transition-colors duration-300 ease-out", now ? "bg-blue" : done ? "bg-ink-soft" : "bg-line")} aria-hidden />
                <span className={cn("text-xs transition-colors duration-300 ease-out md:text-sm", now ? "text-ink" : done ? "text-ink-soft" : "text-ink-faint")}>{s.state}</span>
                <span className="hidden font-mono text-micro text-ink-faint sm:block">{s.tool}</span>
              </li>
            );
          })}
        </ol>
        <figcaption className="font-mono text-xs text-ink-faint">
          On chain during all of this: one claim, one private transfer. <span className="text-ink">No price, no seller address.</span>
        </figcaption>
      </div>
    </figure>
  );
}

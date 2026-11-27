"use client";

import { useT } from "@/components/locale-provider";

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
const PHASES = [
  { en: "Deposit 50 (public, fixed amount)", ko: "50 입금 (공개, 고정 금액)" },
  { en: "Transfer 37 to the seller (private)", ko: "판매자에게 37 전송 (비공개)" },
  { en: "Withdraw 10, 10, 10, 5 (public, fixed amounts)", ko: "10, 10, 10, 5 출금 (공개, 고정 금액)" },
] as const;

export function NoteSplit() {
  const t = useT();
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
    <figure ref={ref} className="border border-line bg-surface" data-testid="docs-note-split">
      <div className="grid gap-4 p-4 md:p-6">
        <div className="flex items-center justify-between font-mono text-micro tracking-wider text-ink-faint">
          <span>{t({ en: "Fig. 3 · one cell = 1 USDC", ko: "그림 3 · 한 칸 = 1 USDC" })}</span>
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
                  p === 0 && "border-line hatch",
                  p === 1 && (seller ? "border-blue bg-blue hatch-light" : "border-line hatch"),
                  p === 2 && (out ? "border-ink bg-ink hatch-light" : seller ? "border-blue bg-blue hatch-light" : "border-line hatch"),
                )}
              />
            );
          })}
        </div>
        <div className="grid gap-2 font-mono text-micro text-ink-faint sm:grid-cols-3">
          <span className="flex items-center gap-2"><span className="size-2 border border-line hatch" aria-hidden /> Buyer&rsquo;s private note</span>
          <span className="flex items-center gap-2"><span className="size-2 bg-blue hatch-light" aria-hidden /> Seller&rsquo;s private note</span>
          <span className="flex items-center gap-2"><span className="size-2 bg-ink hatch-light" aria-hidden /> Withdrawn in public</span>
        </div>
        <figcaption className="grid gap-1 text-sm">
          <span className="text-ink">{t(PHASES[p]!)}</span>
          <span className="font-mono text-xs text-ink-faint">{t({ en: "The chain sees 50 in and 10 + 10 + 10 + 5 out. It never sees 37; the seller keeps 2 private.", ko: "체인은 50이 들어오고 10 + 10 + 10 + 5가 나가는 것만 봅니다. 37은 보이지 않으며, 판매자는 2를 비공개로 보유합니다." })}</span>
        </figcaption>
      </div>
    </figure>
  );
}

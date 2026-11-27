"use client";

import { useT } from "@/components/locale-provider";
import { useInView } from "motion/react";
import { useReducedAfterMount } from "@/lib/use-reduced";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * pollar-news unit-grid, as the shielded pool: outlined cells fill with hatched notes one by one; one note is yours and
 * gets spent (its nullifier published) without saying which cell it was from the outside.
 */
const COLS = 10;
const ROWS = 6;
const TOTAL = COLS * ROWS;
const FILL = 44;
const MINE = 23;

export function PoolGrid() {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });
  const reduce = useReducedAfterMount();
  const [n, setN] = useState(0);

  useEffect(() => {
    if (reduce || !inView) return;
    const t = setInterval(() => setN((v) => (v >= FILL + 8 ? 0 : v + 1)), 140);
    return () => clearInterval(t);
  }, [inView, reduce]);

  const filled = reduce ? FILL : Math.min(n, FILL);
  const spent = reduce || n > FILL + 2;

  return (
    <div ref={ref} className="mx-auto grid w-full max-w-72 gap-3 border border-line bg-bg p-4 shadow-float">
      <div className="flex items-center justify-between font-mono text-micro tracking-wider text-ink-faint">
        <span>{t({ en: "Shielded pool", ko: "차폐 풀" })}</span>
        <span className="tabular-nums">{t({ en: `${filled} notes`, ko: `노트 ${filled}개` })}</span>
      </div>
      <div className="grid grid-cols-10 gap-1" aria-hidden>
        {Array.from({ length: TOTAL }, (_, i) => (
          <span
            key={i}
            className={cn(
              "aspect-square border transition-colors duration-300 ease-out",
              i === MINE && filled > i ? (spent ? "border-blue bg-blue" : "border-blue hatch-blue") : i < filled ? "border-line hatch bg-surface" : "border-rule bg-bg",
            )}
          />
        ))}
      </div>
      <p className="grid h-[2lh] grid-cols-2 items-start gap-3 font-mono text-micro tracking-wider">
        <span className={spent ? "text-blue" : "text-ink-faint"}>{spent ? t({ en: "● Nullifier published", ko: "● 널리파이어 공개됨" }) : t({ en: "○ Note waiting", ko: "○ 노트 대기 중" })}</span>
        <span className="text-ink-faint">{t({ en: "Which one: hidden", ko: "어느 노트인지: 숨김" })}</span>
      </p>
    </div>
  );
}

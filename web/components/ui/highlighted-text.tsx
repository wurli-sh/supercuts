"use client";

import { useInView } from "motion/react";
import { useRef } from "react";
import { cn } from "@/lib/cn";

const VARIANTS = {
  blue: "bg-blue text-white",
  soft: "bg-blue-mist text-ink",
} as const;

/** Reveal the background and its matching text color together so the words stay legible. */
export function HighlightedText({ children, variant = "blue", delay = 0 }: { children: string; variant?: keyof typeof VARIANTS; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  return (
    <span ref={ref} className="relative inline-flex max-w-full align-baseline">
      <span className="px-1.5">{children}</span>
      <span
        aria-hidden
        data-text={children}
        className={cn(
          "pointer-events-none absolute inset-0 px-1.5 after:content-[attr(data-text)] motion-safe:transition-[clip-path] motion-safe:duration-250 ease-out motion-reduce:[clip-path:inset(0)]",
          seen ? "[clip-path:inset(0)]" : "[clip-path:inset(100%_0_0_0)]",
          VARIANTS[variant],
        )}
        style={{ transitionDelay: `${delay}s` }}
      />
    </span>
  );
}

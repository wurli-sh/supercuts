"use client";

import { motion, useInView } from "motion/react";
import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * wisp's highlighted text: a solid block slides up behind the words when they scroll into view. `blue` is the accent
 * block with white text; `soft` a pale blue block with ink text.
 */
const VARIANTS = {
  blue: { block: "bg-blue", text: "text-white" },
  soft: { block: "bg-blue-mist", text: "text-ink" },
} as const;

export function HighlightedText({ children, variant = "blue", delay = 0, className }: { children: ReactNode; variant?: keyof typeof VARIANTS; delay?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  const v = VARIANTS[variant];
  return (
    <span ref={ref} className={cn("relative inline-flex overflow-hidden align-baseline", className)}>
      <motion.span
        aria-hidden
        className={cn("absolute inset-0 z-0", v.block)}
        initial={{ y: "100%" }}
        animate={seen ? { y: "0%" } : { y: "100%" }}
        transition={{ type: "spring", damping: 30, stiffness: 300, delay: seen ? delay : 0 }}
      />
      <span className={cn("relative z-10 px-1.5", seen ? v.text : "text-inherit")}>{children}</span>
    </span>
  );
}

"use client";

import { motion, useInView } from "motion/react";
import { useReducedAfterMount } from "@/lib/use-reduced";
import { useRef } from "react";
import { EASE } from "@/lib/motion";

/** supermemory's "memory versions" card stack, as a negotiation: two struck offers behind the signed terms. */
const BEHIND = [
  { text: "Offer · 40.00 USDC", tag: "Countered" },
  { text: "Counter · 37.00 USDC", tag: "Accepted" },
] as const;

export function MessageStack() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  const reduce = useReducedAfterMount();
  const show = seen || !!reduce;
  return (
    <div ref={ref} className="relative mx-auto grid w-full max-w-72 gap-0">
      {BEHIND.map((b, i) => (
        <motion.div
          key={b.text}
          initial={false}
          animate={show ? { opacity: 1, filter: "blur(0px)" } : { opacity: 0, filter: "blur(8px)" }}
          transition={{ duration: 0.6, ease: EASE, delay: i * 0.15 }}
          className={i === 0 ? "mx-6 flex h-8 items-center justify-between border border-line bg-bg/70 px-3 text-xs text-ink-faint line-through" : "mx-3 -mt-1 flex h-8 items-center justify-between border border-line bg-bg/85 px-3 text-xs text-ink-soft line-through"}
        >
          <span>{b.text}</span>
          <span className="font-mono text-micro tracking-wider uppercase no-underline">{b.tag}</span>
        </motion.div>
      ))}
      <motion.div
        initial={false}
        animate={show ? { opacity: 1, filter: "blur(0px)" } : { opacity: 0, filter: "blur(8px)" }}
        transition={{ duration: 0.6, ease: EASE, delay: 0.35 }}
        className="-mt-1 grid gap-2 border border-line bg-bg p-4 shadow-float"
      >
        <div className="flex items-center justify-between">
          <span className="font-mono text-micro tracking-wider text-ink-faint uppercase">deal_7f2c</span>
          <span className="bg-blue px-1.5 py-0.5 font-mono text-micro tracking-wider text-white uppercase">Signed</span>
        </div>
        <p className="text-sm font-semibold text-ink">Translate 12 pages by 18:00</p>
        <p className="text-xs leading-5 text-ink-soft">Agreed at 37.00 USDC. Signed by both agents, inside the encrypted channel.</p>
        <p className="border-t border-rule pt-2 font-mono text-micro tracking-wider text-ink-faint uppercase">buyer agent ↔ nova · 3 messages</p>
      </motion.div>
    </div>
  );
}

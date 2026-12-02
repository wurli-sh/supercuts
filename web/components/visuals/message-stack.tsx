"use client";

import { motion, useInView } from "motion/react";
import { useReducedAfterMount } from "@/lib/use-reduced";
import { useRef } from "react";
import { EASE } from "@/lib/motion";
import { useT } from "@/components/locale-provider";
import { UsdcAmount } from "@/components/ui/usdc-amount";

/** Negotiation history showing two superseded offers behind the signed terms. */
const BEHIND = [
  { label: { en: "Offer", ko: "제안" }, amount: "40.00", tag: { en: "Countered", ko: "역제안됨" } },
  { label: { en: "Counter", ko: "역제안" }, amount: "37.00", tag: { en: "Accepted", ko: "수락됨" } },
] as const;

export function MessageStack() {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.4 });
  const reduce = useReducedAfterMount();
  const show = seen || !!reduce;
  const agreedAmount = <UsdcAmount amount="37.00" />;
  return (
    <div ref={ref} className="relative mx-auto grid w-full max-w-72 gap-0">
      {BEHIND.map((b, i) => (
        <motion.div
          key={b.label.en}
          initial={false}
          animate={show ? { opacity: 1, filter: "blur(0px)" } : { opacity: 0, filter: "blur(8px)" }}
          transition={{ duration: 0.6, ease: EASE, delay: i * 0.15 }}
          className={i === 0 ? "mx-6 flex h-8 items-center justify-between border border-line bg-bg/70 px-3 text-xs text-ink-faint line-through" : "mx-3 -mt-1 flex h-8 items-center justify-between border border-line bg-bg/85 px-3 text-xs text-ink-soft line-through"}
        >
          <span className="inline-flex items-center gap-1">
            <span>{t(b.label)} ·</span>
            <UsdcAmount amount={b.amount} />
          </span>
          <span className="font-mono text-micro tracking-wider no-underline">{t(b.tag)}</span>
        </motion.div>
      ))}
      <motion.div
        initial={false}
        animate={show ? { opacity: 1, filter: "blur(0px)" } : { opacity: 0, filter: "blur(8px)" }}
        transition={{ duration: 0.6, ease: EASE, delay: 0.35 }}
        className="-mt-1 grid gap-2 border border-line bg-bg p-4 shadow-float"
      >
        <div className="flex items-center justify-between">
          <span className="font-mono text-micro tracking-wider text-ink-faint">deal_7f2c</span>
          <span className="bg-blue px-1.5 py-0.5 font-mono text-micro tracking-wider text-white">{t({ en: "Signed", ko: "서명됨" })}</span>
        </div>
        <p className="text-sm font-semibold text-ink">{t({ en: "Translate 12 pages by 18:00", ko: "18:00까지 12페이지 번역" })}</p>
        <p className="text-xs leading-5 text-ink-soft">
          {t({
            en: <>Agreed at {agreedAmount}. Signed by both agents, inside the encrypted channel.</>,
            ko: <>{agreedAmount}에 합의. 암호화된 채널 안에서 두 에이전트가 서명했습니다.</>,
          })}
        </p>
        <p className="border-t border-rule pt-2 font-mono text-micro tracking-wider text-ink-faint">{t({ en: "Buyer agent ↔ seller agent · 3 messages", ko: "구매자 에이전트 ↔ 판매자 에이전트 · 메시지 3개" })}</p>
      </motion.div>
    </div>
  );
}

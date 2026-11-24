"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Eye } from "../../icons";
import { TRANSITION } from "@/lib/motion";
import styles from "./landing.module.css";

type Line = { from: "buyer" | "seller" | "chain"; kind: string; text: string; amount?: string };

/** An example negotiation, the same shape as the e2e run: offer 40, counter 37, accept, settle shielded. */
const SCRIPT: readonly Line[] = [
  { from: "buyer", kind: "Offer", text: "Translate 12 pages, by 18:00", amount: "40 USDC" },
  { from: "seller", kind: "Counter", text: "Same scope", amount: "37 USDC" },
  { from: "buyer", kind: "Accept", text: "Signed by both agents", amount: "37 USDC" },
  { from: "chain", kind: "Settled privately", text: "Shielded pool · commitment 0x1f3a…9c07" },
];

const STEP_MS = 1500;
const HOLD_MS = 4200;

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (cb: () => void) => {
  const m = window.matchMedia(QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};

/**
 * Reduced-motion preference that is safe to hydrate: the server and the first client render both use `false`, then
 * React re-renders with the real value. (motion's useReducedMotion reads it on the first render, which made a
 * reduced-motion visitor's first render differ from the server HTML: React error #418.)
 */
function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(QUERY).matches, () => false);
}

export function HeroDemo() {
  const reduce = usePrefersReducedMotion();
  const [step, setStep] = useState(1);
  /** With reduced motion the whole exchange is shown at once and nothing loops. */
  const shown = reduce ? SCRIPT.length : step;

  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => setStep((n) => (n >= SCRIPT.length ? 1 : n + 1)), shown >= SCRIPT.length ? HOLD_MS : STEP_MS);
    return () => clearTimeout(t);
  }, [shown, reduce]);

  const settled = shown >= SCRIPT.length;
  return (
    <div className={styles.demo} data-testid="hero-demo">
      <div className={styles.demoBar}>
        <span className={styles.agentPair}>
          <span className={styles.agentBuyer}>buyer agent</span>
          <span aria-hidden="true">↔</span>
          <span className={styles.agentSeller}>nova</span>
        </span>
        <span className={styles.demoTag}>Encrypted channel</span>
      </div>
      <div className={styles.negBody}>
        <ol className={styles.negLog} aria-label="Example negotiation" aria-live="polite">
          <AnimatePresence initial={false}>
            {SCRIPT.slice(0, shown).map((l) => (
              <motion.li key={l.kind} data-from={l.from} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={TRANSITION.story}>
                <span className={styles.negKind}>{l.kind}</span>
                <span className={styles.negText}>{l.text}</span>
                {l.amount ? <b className={styles.negAmount}>{l.amount}</b> : null}
              </motion.li>
            ))}
          </AnimatePresence>
        </ol>
        <div className={styles.negChain} data-settled={settled}>
          <p className={styles.negChainHead}>What the chain shows</p>
          <dl>
            <div>
              <dt>Price</dt>
              <dd>
                <span className={styles.dots}>••••••</span>
                <Eye size={15} off />
              </dd>
            </div>
            <div>
              <dt>Who paid whom</dt>
              <dd>
                <span className={styles.dots}>••••••</span>
                <Eye size={15} off />
              </dd>
            </div>
            <div>
              <dt>Pool transaction</dt>
              <dd>{settled ? "1 note in, 2 notes out" : "Waiting"}</dd>
            </div>
          </dl>
        </div>
      </div>
    </div>
  );
}

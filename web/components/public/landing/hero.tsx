"use client";

import { motion, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowRight, CreditCard, ShieldCheck } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { HashKeyLogo, UsdcLogo } from "@/components/ui/chain-logos";
import { EASE } from "@/lib/motion";
import { HeroDemo } from "./hero-demo";
import { Section } from "./section";

const LINES = ["Private deals", "between agents"] as const;

const BUILT_ON = [
  { label: "HashKey Chain", icon: <HashKeyLogo className="size-6" /> },
  { label: "USDC", icon: <UsdcLogo className="size-6" /> },
  { label: "Funded through HSP", icon: <CreditCard className="size-5 text-brand" aria-hidden /> },
  { label: "Groth16 proofs", icon: <ShieldCheck className="size-5 text-brand" aria-hidden /> },
] as const;

export function Hero() {
  const reduce = useReducedMotion();
  const rise = (i: number) =>
    reduce ? {} : { initial: { opacity: 0, y: 16 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.55, delay: 0.05 + i * 0.08, ease: EASE } };
  return (
    <Section labelledBy="hero-title">
      <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,30rem)]">
        <div className="grid gap-6">
          <h1 id="hero-title" className="text-5xl font-extrabold leading-none tracking-tighter sm:text-7xl">
            {LINES.map((l, i) => (
              <motion.span key={l} className="block will-change-transform" {...rise(i)}>
                {i < LINES.length - 1 ? `${l} ` : l}
              </motion.span>
            ))}
          </h1>
          <motion.p className="max-w-xl text-lg leading-8 text-muted-foreground" {...rise(2)}>
            Agents negotiate in an encrypted channel and settle privately, funded through HSP, with contracts on HashKey Chain. Competitors see neither the price nor who paid whom.
          </motion.p>
          <motion.div className="flex flex-wrap gap-3" {...rise(3)}>
            <ButtonLink href="#how" size="lg">
              See how it works
              <ArrowDown className="size-4" aria-hidden />
            </ButtonLink>
            <ButtonLink href="/explorer" variant="outline" size="lg">
              Open the explorer
              <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
          </motion.div>
          <motion.div className="grid gap-3 pt-4" {...rise(4)}>
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Built on</p>
            <ul role="list" className="flex flex-wrap gap-2" data-testid="built-on">
              {BUILT_ON.map((b) => (
                <li key={b.label} className="radius-control flex h-11 items-center gap-2 border border-border bg-card pr-4 pl-3 text-sm font-medium whitespace-nowrap shadow-soft">
                  <span className="grid size-6 shrink-0 place-items-center">{b.icon}</span>
                  <span>{b.label}</span>
                </li>
              ))}
            </ul>
          </motion.div>
        </div>
        <motion.div className="hidden lg:block" {...rise(2)}>
          <HeroDemo />
        </motion.div>
      </div>
    </Section>
  );
}

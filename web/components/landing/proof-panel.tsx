"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "motion/react";
import { useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Eyebrow } from "@/components/site/section";
import { Redacted } from "@/components/ui/redacted";
import { cn } from "@/lib/cn";
import { EASE, swap } from "@/lib/motion";

type Viewer = "agents" | "competitor" | "auditor";
type Cell = { state: "show" | "partial" | "hide"; text: ReactNode };

const VIEWERS: readonly { value: Viewer; label: string; line: string; headline: string }[] = [
  { value: "agents", label: "The agents", headline: "The two agents see everything they signed.", line: "The buyer and the seller see the full terms they both agreed to." },
  { value: "competitor", label: "A competitor", headline: "A competitor sees a deposit and a commitment.", line: "A fixed deposit into the pool and an opaque commitment. No amount, no payee." },
  { value: "auditor", label: "An auditor", headline: "An auditor sees one deal, only when disclosed.", line: "One deal, after an agent discloses it to their key, checked against the chain." },
];

const PAYMENT_DIRECTION = (
  <span className="inline-flex items-center gap-1">
    Buyer agent <ArrowRight aria-hidden className="size-3.5 shrink-0" /> seller agent
  </span>
);

/** Field wording follows docs/privacy-model.md. */
const FIELDS: readonly { label: string; by: Record<Viewer, Cell> }[] = [
  { label: "Service", by: { agents: { state: "show", text: "Translate 12 pages" }, competitor: { state: "hide", text: "" }, auditor: { state: "show", text: "Translate 12 pages" } } },
  { label: "Agreed price", by: { agents: { state: "show", text: "37.00 USDC" }, competitor: { state: "hide", text: "" }, auditor: { state: "show", text: "37.00 USDC" } } },
  { label: "Who paid whom", by: { agents: { state: "show", text: PAYMENT_DIRECTION }, competitor: { state: "hide", text: "" }, auditor: { state: "show", text: PAYMENT_DIRECTION } } },
  { label: "Deposit into the pool", by: { agents: { state: "show", text: "50.00 USDC" }, competitor: { state: "show", text: "50.00 USDC" }, auditor: { state: "show", text: "50.00 USDC" } } },
  { label: "On-chain record", by: { agents: { state: "show", text: "Commitment 0x1f3a…9c07" }, competitor: { state: "partial", text: "Commitment 0x1f3a…9c07" }, auditor: { state: "show", text: "Matches the disclosed deal" } } },
];

/** How many of the five fields each viewer can read, shielded next to a public settlement. */
const VISIBLE: Record<Viewer, number> = { agents: 5, competitor: 1, auditor: 5 };

function Bar({ label, note, value, blue }: { label: string; note: string; value: number; blue?: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className="grid gap-1.5">
      <p className="flex items-baseline gap-2 text-sm">
        <span className={cn("font-medium", blue ? "text-blue" : "text-ink")}>{label}</span>
        <span className="text-xs text-ink-faint">{note}</span>
      </p>
      <div className="flex items-center gap-3">
        <div className="h-7 flex-1">
          <motion.div
            className={cn("h-full origin-left", blue ? "bg-blue-strong" : "hatch bg-surface-3")}
            initial={false}
            animate={{ scaleX: Math.max(value, 0.15) / 5 }}
            transition={reduce ? { duration: 0 } : { duration: 0.6, ease: EASE }}
          />
        </div>
        <span className={cn("w-14 text-right font-mono text-sm tabular-nums", blue ? "text-blue" : "text-ink")}>{value} / 5</span>
      </div>
    </div>
  );
}

/** supermemory's benchmark panel: a blue column of tabs on the left, a grey proof column on the right. */
export function ProofPanel() {
  const [viewer, setViewer] = useState<Viewer>("competitor");
  const current = VIEWERS.find((v) => v.value === viewer) ?? VIEWERS[1]!;
  return (
    <section id="privacy" aria-labelledby="privacy-title" className="wrap pt-24">
      <div className="grid lg:grid-cols-12">
        <div className="blue-panel relative grid content-between gap-10 p-6 text-white md:p-8 lg:col-span-5">
          <div className="grid gap-4">
            <h2 id="privacy-title" className="text-3xl font-medium tracking-tight text-balance md:text-4xl">
              What the chain sees
            </h2>
            <p className="text-sm leading-6 text-white/80">The same deal, three ways. Pick who is looking and see exactly what they get.</p>
          </div>
          <ul role="list" aria-label="Who is looking" className="grid gap-1">
            {VIEWERS.map((v) => {
              const on = v.value === viewer;
              return (
                <li key={v.value}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setViewer(v.value)}
                    className={cn("grid w-full gap-1 border-l-2 py-2 pl-4 text-left transition-colors duration-200 ease-out", on ? "border-white text-white" : "border-transparent text-white/75 hover:text-white")}
                  >
                    <span className="text-lg">{v.label}</span>
                    <motion.span initial={false} animate={{ opacity: on ? 1 : 0, height: on ? "auto" : 0 }} transition={swap} className="overflow-hidden text-sm leading-6 text-white/80" aria-hidden={!on}>
                      {v.line}
                    </motion.span>
                  </button>
                </li>
              );
            })}
          </ul>
          <Link href="/explorer" className="group flex items-center gap-4 bg-white/10 p-3 ring-1 ring-white/20 transition-colors duration-200 ease-out hover:bg-white/15">
            <span className="grid size-12 shrink-0 place-items-center bg-white font-mono text-xs text-blue">Live</span>
            <span className="grid gap-0.5">
              <span className="text-xs text-white/70">Every event, decoded</span>
              <span className="text-sm font-medium">See the live pool <ArrowRight aria-hidden className="inline-block size-4 align-middle transition-transform duration-200 group-hover:translate-x-0.5" /></span>
            </span>
          </Link>
        </div>

        <div className="grid content-start gap-8 bg-surface-2 p-6 md:p-8 lg:col-span-7">
          <div className="stack-cell">
            {VIEWERS.map((v) => (
              <motion.p key={v.value} initial={false} animate={{ opacity: v.value === viewer ? 1 : 0 }} transition={swap} aria-hidden={v.value !== viewer} className="text-2xl font-medium tracking-tight text-balance text-ink">
                {v.headline}
              </motion.p>
            ))}
          </div>

          <div className="grid gap-2">
            <Eyebrow>One deal, as {current.label.toLowerCase()} {viewer === "agents" ? "see" : "sees"} it</Eyebrow>
            <dl className="bg-bg px-4 shadow-card" data-testid="privacy-card" data-viewer={viewer}>
              {FIELDS.map((f) => (
                <div key={f.label} className="grid h-11 grid-cols-2 items-center gap-4 border-b border-rule text-sm last:border-0">
                  <dt className="text-ink-soft">{f.label}</dt>
                  <dd className="stack-cell justify-items-end font-mono text-xs" data-state={f.by[viewer].state}>
                    {VIEWERS.map((v) => {
                      const cell = f.by[v.value];
                      return (
                        <motion.span key={v.value} initial={false} animate={{ opacity: v.value === viewer ? 1 : 0 }} transition={swap} aria-hidden={v.value !== viewer}>
                          {cell.state === "hide" ? <Redacted width="w-24" /> : <span className={cell.state === "partial" ? "text-ink-faint" : "text-ink"}>{cell.text}</span>}
                        </motion.span>
                      );
                    })}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="grid gap-4">
            <Eyebrow>Fields this viewer can read</Eyebrow>
            <Bar label="Supercuts, shielded" note="This deal" value={VISIBLE[viewer]} blue />
            <Bar label="Plain transfer" note="Any chain, public" value={5} />
          </div>

          <p className="border-t border-line pt-4 text-xs leading-5 text-ink-faint">
            Deposits and withdrawals use fixed amounts and are public. The relayer can delay a transaction but cannot see who it is for. Timing can still give clues when few agents are active.
          </p>
        </div>
      </div>
    </section>
  );
}

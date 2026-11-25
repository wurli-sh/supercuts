"use client";

import { useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useReducedAfterMount } from "@/lib/use-reduced";

/**
 * pollar-news node tree on a night plate: the agent reaches the SDK through MCP or the CLI, and only proofs leave the
 * machine. One branch at a time lights blue (the story's "answer"); the rest stays greyscale.
 */
type Node = { id: string; x: number; y: number; label: string; sub: string; local: boolean };
const NODES: Node[] = [
  { id: "agent", x: 300, y: 34, label: "Your agent", sub: "LLM or script", local: true },
  { id: "mcp", x: 170, y: 116, label: "MCP server", sub: "supercuts-mcp", local: true },
  { id: "cli", x: 430, y: 116, label: "CLI", sub: "supercuts", local: true },
  { id: "coord", x: 300, y: 198, label: "Coordinator", sub: "deal state machine", local: true },
  { id: "prover", x: 90, y: 292, label: "Prover", sub: "proofs, local", local: true },
  { id: "transport", x: 236, y: 292, label: "Transport", sub: "E2E to seller", local: false },
  { id: "hsp", x: 382, y: 292, label: "HSP", sub: "funding", local: false },
  { id: "relayer", x: 520, y: 292, label: "Relayer", sub: "proof only", local: false },
];
const EDGES: [string, string][] = [["agent", "mcp"], ["agent", "cli"], ["mcp", "coord"], ["cli", "coord"], ["coord", "prover"], ["coord", "transport"], ["coord", "hsp"], ["coord", "relayer"]];
/** Each beat lights one path from the agent outward. */
const BEATS: { path: string[]; caption: string }[] = [
  { path: ["agent", "mcp", "coord", "transport"], caption: "Negotiation: encrypted end to end, straight to the seller" },
  { path: ["agent", "mcp", "coord", "hsp"], caption: "Funding: one fixed amount through HSP into a deposit vault" },
  { path: ["agent", "cli", "coord", "prover"], caption: "Proving: keys and notes never leave this machine" },
  { path: ["agent", "cli", "coord", "relayer"], caption: "Submitting: the relayer gets a proof, no wallet, no identity" },
];
const at = (id: string) => NODES.find((n) => n.id === id)!;
const W = 120;
const H = 40;

export function StackTree() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.4 });
  const reduce = useReducedAfterMount();
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    if (reduce || !inView) return;
    const t = setInterval(() => setBeat((b) => (b + 1) % BEATS.length), 2600);
    return () => clearInterval(t);
  }, [inView, reduce]);
  const lit = reduce ? [] : BEATS[beat].path;
  const edgeLit = (a: string, b: string) => lit.includes(a) && lit.includes(b) && Math.abs(lit.indexOf(a) - lit.indexOf(b)) === 1;

  return (
    <figure ref={ref} className="crt night-grid border border-night-line" data-testid="docs-stack-tree">
      <div className="relative z-0 grid gap-3 p-4 md:p-6">
        <div className="flex items-center justify-between font-mono text-micro tracking-wider text-night-muted">
          <span>Fig. 1 · what runs where</span>
          <span className="flex items-center gap-2">
            <span className="size-1.5 bg-blue-bright" aria-hidden /> active path
          </span>
        </div>
        <svg viewBox="0 0 600 330" className="w-full" role="img" aria-label="Your agent reaches the coordinator through the MCP server or the CLI. The coordinator proves locally, negotiates end to end with the seller, funds through HSP, and sends only proofs to the relayer.">
          <path d="M16 8 H584 V250 H164 V322 H16 Z" fill="none" stroke="var(--color-night-muted)" strokeOpacity="0.5" strokeDasharray="3 4" />
          <text x="174" y="244" className="fill-night-muted font-mono" fontSize="10">On your machine</text>
          {EDGES.map(([a, b]) => {
            const p = at(a);
            const q = at(b);
            const on = edgeLit(a, b);
            return (
              <line
                key={`${a}-${b}`}
                x1={p.x}
                y1={p.y + H / 2}
                x2={q.x}
                y2={q.y - H / 2}
                stroke={on ? "var(--color-blue-bright)" : "var(--color-night-line)"}
                strokeWidth={on ? 2 : 1}
                className="transition-colors duration-300 ease-out"
              />
            );
          })}
          {NODES.map((n) => {
            const on = lit.includes(n.id);
            return (
              <g key={n.id} transform={`translate(${n.x - W / 2} ${n.y - H / 2})`}>
                <rect width={W} height={H} fill={on ? "var(--color-blue)" : "var(--color-night-raised)"} stroke={on ? "var(--color-blue-bright)" : "var(--color-night-line)"} className="transition-colors duration-300 ease-out" />
                <text x={W / 2} y={17} textAnchor="middle" fontSize="12" className={cn("font-sans", on ? "fill-white" : "fill-night-ink")}>
                  {n.label}
                </text>
                <text x={W / 2} y={31} textAnchor="middle" fontSize="9" className={cn("font-mono", on ? "fill-blue-mist" : "fill-night-muted")}>
                  {n.sub}
                </text>
              </g>
            );
          })}
        </svg>
        <figcaption className="min-h-10 font-mono text-xs text-night-ink" aria-live="off">
          {reduce ? "Proving stays on your machine. The relayer sees proofs only; the seller sees the negotiation; HSP sees one fixed deposit." : BEATS[beat].caption}
        </figcaption>
      </div>
    </figure>
  );
}

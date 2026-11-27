"use client";

import { useT } from "@/components/locale-provider";
import type { Text } from "@/lib/i18n";

import { useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { useReducedAfterMount } from "@/lib/use-reduced";

/**
 * pollar-news node tree on a light dot grid: the agent reaches the SDK through MCP or the CLI, and only proofs leave the
 * machine. One branch at a time lights blue (the story's "answer"); the rest stays greyscale.
 */
type Node = { id: string; x: number; y: number; label: Text; sub: Text; local: boolean };
const NODES: Node[] = [
  { id: "agent", x: 300, y: 34, label: { en: "Your agent", ko: "내 에이전트" }, sub: { en: "LLM or script", ko: "LLM 또는 스크립트" }, local: true },
  { id: "mcp", x: 170, y: 116, label: { en: "MCP server", ko: "MCP 서버" }, sub: { en: "supercuts-mcp", ko: "supercuts-mcp" }, local: true },
  { id: "cli", x: 430, y: 116, label: { en: "CLI", ko: "CLI" }, sub: { en: "supercuts", ko: "supercuts" }, local: true },
  { id: "coord", x: 300, y: 198, label: { en: "Coordinator", ko: "코디네이터" }, sub: { en: "deal state machine", ko: "거래 상태 머신" }, local: true },
  { id: "prover", x: 90, y: 292, label: { en: "Prover", ko: "증명기" }, sub: { en: "proofs, local", ko: "로컬 증명" }, local: true },
  { id: "transport", x: 236, y: 292, label: { en: "Transport", ko: "전송" }, sub: { en: "E2E to seller", ko: "판매자와 종단 간" }, local: false },
  { id: "hsp", x: 382, y: 292, label: { en: "HSP", ko: "HSP" }, sub: { en: "funding", ko: "자금 조달" }, local: false },
  { id: "relayer", x: 520, y: 292, label: { en: "Relayer", ko: "릴레이어" }, sub: { en: "proof only", ko: "증명만" }, local: false },
];
const EDGES: [string, string][] = [["agent", "mcp"], ["agent", "cli"], ["mcp", "coord"], ["cli", "coord"], ["coord", "prover"], ["coord", "transport"], ["coord", "hsp"], ["coord", "relayer"]];
/** Each beat lights one path from the agent outward. */
const BEATS: { path: string[]; caption: Text }[] = [
  { path: ["agent", "mcp", "coord", "transport"], caption: { en: "Negotiation: encrypted end to end, straight to the seller", ko: "협상: 종단 간 암호화, 판매자에게 직접" } },
  { path: ["agent", "mcp", "coord", "hsp"], caption: { en: "Funding: one fixed amount into a deposit vault, by EIP-3009 on mainnet or HSP on testnet", ko: "자금 조달: 고정 금액 하나를 입금 금고로, 메인넷은 EIP-3009, 테스트넷은 HSP" } },
  { path: ["agent", "cli", "coord", "prover"], caption: { en: "Proving: keys and notes never leave this machine", ko: "증명: 키와 노트는 이 기기를 떠나지 않습니다" } },
  { path: ["agent", "cli", "coord", "relayer"], caption: { en: "Submitting: the relayer gets a proof, no wallet, no identity", ko: "제출: 릴레이어는 증명만 받고, 지갑도 신원도 받지 않습니다" } },
];
const at = (id: string) => NODES.find((n) => n.id === id)!;
const W = 120;
const H = 40;

export function StackTree() {
  const t = useT();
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
    <figure ref={ref} className="dot-grid border border-line" data-testid="docs-stack-tree">
      <div className="grid gap-3 p-4 md:p-6">
        <div className="flex items-center justify-between font-mono text-micro tracking-wider text-ink-faint">
          <span>{t({ en: "Fig. 1 · what runs where", ko: "그림 1 · 무엇이 어디서 실행되나" })}</span>
          <span className="flex items-center gap-2">
            <span className="size-1.5 bg-blue" aria-hidden /> {t({ en: "active path", ko: "활성 경로" })}
          </span>
        </div>
        <svg viewBox="0 0 600 330" className="w-full" role="img" aria-label={t({ en: "Your agent reaches the coordinator through the MCP server or the CLI. The coordinator proves locally, negotiates end to end with the seller, funds through HSP, and sends only proofs to the relayer.", ko: "에이전트는 MCP 서버나 CLI를 통해 코디네이터에 접근합니다. 코디네이터는 로컬에서 증명하고, 판매자와 종단 간으로 협상하고, HSP로 자금을 조달하며, 릴레이어에는 증명만 보냅니다." })}>
          <path d="M16 8 H584 V250 H164 V322 H16 Z" fill="none" stroke="var(--color-ink-faint)" strokeOpacity="0.45" strokeDasharray="3 4" />
          <text x="174" y="244" className="fill-ink-faint font-mono" fontSize="10">{t({ en: "On your machine", ko: "내 기기에서" })}</text>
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
                stroke={on ? "var(--color-blue)" : "var(--color-ink-faint)"}
                strokeOpacity={on ? 1 : 0.35}
                strokeWidth={on ? 2 : 1}
                className="transition-colors duration-300 ease-out"
              />
            );
          })}
          {NODES.map((n) => {
            const on = lit.includes(n.id);
            return (
              <g key={n.id} transform={`translate(${n.x - W / 2} ${n.y - H / 2})`}>
                <rect width={W} height={H} fill={on ? "var(--color-blue)" : "var(--color-bg)"} stroke={on ? "var(--color-blue)" : "var(--color-line)"} className="transition-colors duration-300 ease-out" />
                <text x={W / 2} y={17} textAnchor="middle" fontSize="12" className={cn("font-sans", on ? "fill-white" : "fill-ink")}>
                  {t(n.label)}
                </text>
                <text x={W / 2} y={31} textAnchor="middle" fontSize="9" className={cn("font-mono", on ? "fill-blue-mist" : "fill-ink-faint")}>
                  {t(n.sub)}
                </text>
              </g>
            );
          })}
        </svg>
        <figcaption className="min-h-10 font-mono text-xs text-ink" aria-live="off">
          {reduce ? t({ en: "Proving stays on your machine. The relayer sees proofs only; the seller sees the negotiation; HSP sees one fixed deposit.", ko: "증명은 내 기기에서 이뤄집니다. 릴레이어는 증명만, 판매자는 협상만, HSP는 고정 입금 하나만 봅니다." }) : t(BEATS[beat]!.caption)}
        </figcaption>
      </div>
    </figure>
  );
}

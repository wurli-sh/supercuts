"use client";

import { useEffect, useRef } from "react";
import { ArrowRight } from "lucide-react";
import { useT } from "@/components/locale-provider";
import { useReducedAfterMount } from "@/lib/use-reduced";
import { type Pt, pts } from "./geometry";

/**
 * The hero showcase: one Supercuts deal, end to end, in supermemory's isometric line style.
 *
 *   Buyer agent ↔ seller agent   haggle in an encrypted channel (hatched packets bounce between them)
 *   HSP deposit                  a fixed, public 50 USDC block drops into the pool
 *   Shielded pool                one note is spent (dashed), two new notes lift out ("1 in, 2 out")
 *   Groth16 proof                the new notes wire into a verifier gate; the proof checks
 *   On chain                     two lanes leave the gate: what the public sees (hatched) and the one deal an auditor
 *                                was shown (blue)
 *
 * Motion is SVG SMIL, paused off screen and frozen on one composed frame under reduced motion (`data-static`).
 */

const W = 1200;
const H = 380;

type Iso = (x: number, y: number, z: number) => Pt;
const isoAt =
  (o: Pt, s = 20): Iso =>
  (x, y, z) => [o[0] + (x + y) * s, o[1] + (x - y) * s * 0.55 - z];

function box(iso: Iso, x0: number, y0: number, sx: number, sy: number, z0: number, h: number) {
  const x1 = x0 + sx;
  const y1 = y0 + sy;
  const z1 = z0 + h;
  return {
    top: pts([iso(x0, y0, z1), iso(x1, y0, z1), iso(x1, y1, z1), iso(x0, y1, z1)]),
    left: pts([iso(x0, y0, z0), iso(x1, y0, z0), iso(x1, y0, z1), iso(x0, y0, z1)]),
    right: pts([iso(x1, y0, z0), iso(x1, y1, z0), iso(x1, y1, z1), iso(x1, y0, z1)]),
    seam: (z: number) => pts([iso(x0, y0, z), iso(x1, y0, z), iso(x1, y1, z)]),
  };
}

const f = (n: number) => n.toFixed(1);

/* ── agents ─────────────────────────────────────────────────────────────────── */
const BUYER = isoAt([40, 132]);
const SELLER = isoAt([40, 300]);
const AGENT_H = 52;
const CH_X = BUYER(1.2, 0, 0)[0] + 24;
const CH_TOP = BUYER(2.4, 0, 0)[1] + 6;
const CH_BOT = SELLER(1.2, 1.2, AGENT_H)[1] - 4;
const CH_MID = (CH_TOP + CH_BOT) / 2;

function Agent({ iso, name }: { iso: Iso; name: string }) {
  const b = box(iso, 0, 0, 2.4, 2.4, 0, AGENT_H);
  const card = pts([iso(0.35, 0, 30), iso(1.25, 0, 30), iso(1.25, 0, 42), iso(0.35, 0, 42)]);
  const [lx, ly] = iso(2.4, 2.4, 0);
  return (
    <g strokeLinejoin="round">
      <polygon points={b.left} className="fill-surface-2 stroke-ink" strokeWidth="1" />
      <polygon points={b.right} className="fill-surface-3 stroke-ink" strokeWidth="1" />
      <polygon points={b.top} className="fill-bg stroke-ink" strokeWidth="1" />
      {[12, 22].map((z) => (
        <polyline key={z} points={b.seam(z)} className="fill-none stroke-ink-faint" strokeWidth="0.6" />
      ))}
      <polygon points={card} className="fill-blue" />
      <text x={f(lx + 6)} y={f(ly + 4)} className="fill-ink-soft font-mono" fontSize="10">
        {name}
      </text>
    </g>
  );
}

/* ── shielded pool ──────────────────────────────────────────────────────────── */
const POOL = isoAt([330, 226], 25);
const NX = 8;
const NY = 6;
const TILE_Z = 4;
const SPENT: [number, number] = [2, 3];
const DEPOSIT: [number, number] = [0, 5];
const NEW_NOTES: readonly { at: [number, number]; lift: number; begin: string }[] = [
  { at: [5, 1], lift: 118, begin: "0s" },
  { at: [6, 4], lift: 92, begin: "-1.2s" },
];
const same = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1];

/* ── verifier gate and lanes ────────────────────────────────────────────────── */
const GATE = { x: 800, y: 132, w: 30, h: 100 };
const GATE_IN: Pt = [GATE.x, GATE.y + GATE.h / 2];
const LANE_PUBLIC = GATE.y + 36;
const LANE_AUDIT = GATE.y + 80;
const LANE_TILES = Array.from({ length: 9 }, (_, k) => 856 + k * 40);

function flatTile(x: number, y: number) {
  return {
    top: pts([[x, y], [x + 22, y], [x + 30, y - 6], [x + 8, y - 6]]),
    front: pts([[x, y], [x + 22, y], [x + 22, y + 4], [x, y + 4]]),
    side: pts([[x + 22, y], [x + 30, y - 6], [x + 30, y - 2], [x + 22, y + 4]]),
  };
}

const POOL_IN = POOL(-0.3, 2.5, 0);
const TERMS_PATH = `M ${f(CH_X + 10)} ${f(CH_MID)} C ${f(CH_X + 110)} ${f(CH_MID)}, ${f(POOL_IN[0] - 110)} ${f(POOL_IN[1])}, ${f(POOL_IN[0])} ${f(POOL_IN[1])}`;
const wireFrom = ([x, y]: Pt) => `M ${f(x)} ${f(y)} C ${f(x + 90)} ${f(y - 20)}, ${f(GATE_IN[0] - 80)} ${f(GATE_IN[1])}, ${f(GATE_IN[0])} ${f(GATE_IN[1])}`;

/** A small label on a white chip so it reads over the pool; `from` draws a leader line to what it names. */
function Chip({ x, y, text, blue = false, from }: { x: number; y: number; text: string; blue?: boolean; from?: Pt }) {
  // mono at 9px: ~5.6 per Latin glyph, ~9.4 per Hangul glyph
  const w = [...text].reduce((n, c) => n + (c.charCodeAt(0) > 0x1100 ? 9.4 : 5.6), 0) + 10;
  return (
    <g>
      {from ? <line x1={f(from[0])} y1={f(from[1])} x2={f(x + 4)} y2={f(y - 6)} className={blue ? "stroke-blue" : "stroke-ink"} strokeWidth="0.7" /> : null}
      <rect x={f(x)} y={f(y - 11)} width={f(w)} height="15" className={blue ? "fill-bg stroke-blue" : "fill-bg stroke-ink"} strokeWidth="0.7" />
      <text x={f(x + 5)} y={f(y)} className={blue ? "fill-blue font-mono" : "fill-ink font-mono"} fontSize="9">
        {text}
      </text>
    </g>
  );
}

export function DealPipeline() {
  const t = useT();
  const ref = useRef<SVGSVGElement>(null);
  const reduce = useReducedAfterMount();

  useEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    if (reduce) {
      svg.pauseAnimations();
      svg.setCurrentTime(3.2);
      return;
    }
    const io = new IntersectionObserver(([e]) => (e?.isIntersecting ? svg.unpauseAnimations() : svg.pauseAnimations()), { threshold: 0 });
    io.observe(svg);
    return () => io.disconnect();
  }, [reduce]);

  const [dx, dy] = POOL(DEPOSIT[0] + 0.5, DEPOSIT[1] + 0.5, TILE_Z);
  const drop = box(POOL, DEPOSIT[0] + 0.14, DEPOSIT[1] + 0.14, 0.72, 0.72, TILE_Z, 8);
  const spentTop = box(POOL, SPENT[0] + 0.14, SPENT[1] + 0.14, 0.72, 0.72, 0, TILE_Z).top;
  const [sx, sy] = POOL(SPENT[0] + 0.5, SPENT[1] + 0.5, TILE_Z);

  return (
    <figure className="relative w-full min-w-160 sm:min-w-0" data-testid="deal-pipeline" data-static={reduce ? "true" : "false"}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-labelledby="pipeline-title">
        <title id="pipeline-title">
          {t({
            en: "A buyer agent and a seller agent agree a price in an encrypted channel. A fixed public deposit enters the shielded pool, one note is spent and two new notes are created, a Groth16 proof is verified, and the chain shows only redacted settlements while an auditor sees the one deal disclosed to them.",
            ko: "구매자 에이전트와 판매자 에이전트가 암호화된 채널에서 가격에 합의합니다. 고정 금액의 공개 입금이 차폐 풀로 들어가고, 노트 하나가 사용되어 새 노트 두 개가 만들어지며, Groth16 증명이 검증됩니다. 체인에는 가려진 정산만 보이고, 감사인은 자신에게 공개된 거래 하나만 봅니다.",
          })}
        </title>
        <defs>
          <pattern id="dp-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="5" height="5" className="fill-bg" />
            <line x1="0" y1="0" x2="0" y2="5" className="stroke-ink-faint" strokeWidth="1.4" />
          </pattern>
          <linearGradient id="dp-fade" x1="0" x2="1">
            <stop offset="0" stopColor="white" stopOpacity="1" />
            <stop offset="0.55" stopColor="white" stopOpacity="1" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </linearGradient>
          <mask id="dp-lanes" maskUnits="userSpaceOnUse" x={GATE.x} y="0" width={W - GATE.x} height={H}>
            <rect x={GATE.x} y="0" width={W - GATE.x} height={H} fill="url(#dp-fade)" />
          </mask>
        </defs>

        {/* agents and their encrypted channel */}
        <Agent iso={BUYER} name={t({ en: "Buyer agent", ko: "구매자 에이전트" })} />
        <Agent iso={SELLER} name={t({ en: "Seller agent", ko: "판매자 에이전트" })} />
        <line x1={f(CH_X)} y1={f(CH_TOP)} x2={f(CH_X)} y2={f(CH_BOT)} className="stroke-ink" strokeWidth="1" strokeDasharray="2 3" />
        {[
          { blue: false, begin: "0s" },
          { blue: false, begin: "-1.3s" },
          { blue: true, begin: "-2.6s" },
        ].map((p, i) => (
          <rect key={i} x={f(CH_X - 8)} y={f(CH_TOP)} width="16" height="7" className={p.blue ? "fill-blue" : "stroke-ink"} fill={p.blue ? undefined : "url(#dp-hatch)"} strokeWidth="0.8">
            <animateTransform attributeName="transform" type="translate" values={`0 0; 0 ${f(CH_BOT - CH_TOP - 7)}; 0 0`} dur="3.9s" begin={p.begin} repeatCount="indefinite" />
          </rect>
        ))}
        <g transform={`translate(${f(CH_X + 14)} ${f(CH_MID - 12)})`} className="text-ink-faint">
          <text className="fill-current font-mono" fontSize="9">40</text>
          <ArrowRight x="15" y="-8" width="10" height="10" aria-hidden />
          <text x="29" className="fill-current font-mono" fontSize="9">{t({ en: "37, signed", ko: "37, 서명됨" })}</text>
        </g>

        {/* signed terms travel to the pool */}
        <path d={TERMS_PATH} className="fill-none stroke-line" strokeWidth="1" />
        <rect x="-7" y="-3" width="14" height="6" className="fill-blue-tint stroke-blue" strokeWidth="0.9">
          <animateMotion dur="3.2s" repeatCount="indefinite" rotate="auto" path={TERMS_PATH} />
        </rect>

        {/* shielded pool plate and notes */}
        <g strokeLinejoin="round">
          <polygon points={pts([POOL(-0.3, -0.3, 0), POOL(NX + 0.3, -0.3, 0), POOL(NX + 0.3, -0.3, -7), POOL(-0.3, -0.3, -7)])} className="fill-surface-2 stroke-ink-faint" strokeWidth="0.8" />
          <polygon points={pts([POOL(NX + 0.3, -0.3, 0), POOL(NX + 0.3, NY + 0.3, 0), POOL(NX + 0.3, NY + 0.3, -7), POOL(NX + 0.3, -0.3, -7)])} className="fill-surface-3 stroke-ink-faint" strokeWidth="0.8" />
          <polygon points={pts([POOL(-0.3, -0.3, 0), POOL(NX + 0.3, -0.3, 0), POOL(NX + 0.3, NY + 0.3, 0), POOL(-0.3, NY + 0.3, 0)])} className="fill-bg stroke-ink-faint" strokeWidth="0.8" />
          <g className="stroke-ink-faint" strokeWidth="0.7">
            {Array.from({ length: 33 }, (_, k) => {
              const [x, y] = POOL((k / 32) * (NX + 0.6) - 0.3, -0.3, -3.5);
              return <line key={k} x1={f(x)} y1={f(y - 1.5)} x2={f(x)} y2={f(y + 1.5)} />;
            })}
          </g>
          {Array.from({ length: NX * NY }, (_, n) => {
            const i = n % NX;
            const j = NY - 1 - Math.floor(n / NX);
            if (same([i, j], SPENT)) return null;
            const lifted = NEW_NOTES.some((m) => same(m.at, [i, j]));
            const t = box(POOL, i + 0.14, j + 0.14, 0.72, 0.72, 0, TILE_Z);
            return (
              <g key={n} strokeWidth="0.6">
                <polygon points={t.left} className="fill-surface-2 stroke-ink-faint" />
                <polygon points={t.right} className="fill-surface-3 stroke-ink-faint" />
                <polygon points={t.top} className={lifted ? "fill-blue-tint stroke-blue" : same([i, j], DEPOSIT) ? "fill-surface-3 stroke-ink" : "fill-bg stroke-ink-faint"} />
              </g>
            );
          })}
          {/* the spent note: an empty, dashed slot */}
          <polygon points={spentTop} className="fill-none stroke-ink" strokeWidth="0.9" strokeDasharray="2 2" />
          <Chip x={sx + 14} y={sy + 30} text={t({ en: "Spent note", ko: "사용된 노트" })} from={[sx, sy]} />
        </g>

        {/* two new notes lift out and wire into the verifier */}
        {NEW_NOTES.map(({ at: [i, j], lift, begin }, k) => {
          const p = box(POOL, i + 0.14, j + 0.14, 0.72, 0.72, lift, 5);
          const [bx, by] = POOL(i + 0.5, j + 0.5, TILE_Z);
          const [cx, cy] = POOL(i + 0.86, j + 0.5, lift + 5);
          return (
            <g key={k}>
              <line x1={f(bx)} y1={f(by)} x2={f(bx)} y2={f(by - lift + 8)} className="stroke-blue" strokeWidth="0.9" strokeDasharray="2 3" />
              <path d={wireFrom([cx, cy])} className="fill-none stroke-blue-bright" strokeWidth="1.2" strokeDasharray="3 5">
                <animate attributeName="stroke-dashoffset" values="16;0" dur="1.1s" repeatCount="indefinite" />
              </path>
              <g>
                <animateTransform attributeName="transform" type="translate" values="0 0; 0 -5; 0 0" dur="3.6s" begin={begin} repeatCount="indefinite" />
                <polygon points={p.left} className="fill-blue-strong" />
                <polygon points={p.right} className="fill-blue" />
                <polygon points={p.top} className="fill-blue-bright stroke-blue-strong" strokeWidth="0.6" />
              </g>
            </g>
          );
        })}
        <Chip x={POOL(5.5, 1.5, 118)[0] + 22} y={POOL(5.5, 1.5, 118)[1] - 18} text={t({ en: "2 new notes", ko: "새 노트 2개" })} blue />

        {/* HSP deposit: a fixed, public amount drops in */}
        <line x1={f(dx)} y1={f(dy - 104)} x2={f(dx)} y2={f(dy - 10)} className="stroke-ink-faint" strokeWidth="0.8" strokeDasharray="2 3" />
        <text x={f(dx - 40)} y={f(dy - 112)} className="fill-ink-faint font-mono" fontSize="9">
          {t({ en: "HSP deposit, 50.00 public", ko: "HSP 입금, 50.00 공개" })}
        </text>
        <g>
          <animateTransform attributeName="transform" type="translate" values="0 -90; 0 -90; 0 0; 0 0" keyTimes="0; 0.25; 0.55; 1" dur="4s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0;1;1;0" keyTimes="0; 0.2; 0.85; 1" dur="4s" repeatCount="indefinite" />
          <g strokeWidth="0.8" strokeLinejoin="round">
            <polygon points={drop.left} className="fill-surface-3 stroke-ink" />
            <polygon points={drop.right} className="fill-line stroke-ink" />
            <polygon points={drop.top} className="fill-bg stroke-ink" />
          </g>
        </g>

        {/* Groth16 verifier */}
        <polygon
          points={pts([[GATE.x, GATE.y + 16], [GATE.x + GATE.w, GATE.y], [GATE.x + GATE.w, GATE.y + GATE.h - 16], [GATE.x, GATE.y + GATE.h]])}
          className="fill-bg stroke-ink"
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <text x={GATE.x + 9} y={GATE.y + GATE.h / 2 + 2} className="fill-ink font-mono" fontSize="13">
          π
        </text>
        <polyline
          points={pts([[GATE.x + 9, GATE.y + GATE.h / 2 + 14], [GATE.x + 14, GATE.y + GATE.h / 2 + 19], [GATE.x + 22, GATE.y + GATE.h / 2 + 7]])}
          className="fill-none stroke-blue"
          strokeWidth="1.6"
        >
          <animate attributeName="opacity" values="0;0;1;1" keyTimes="0;0.4;0.5;1" dur="2.2s" repeatCount="indefinite" />
        </polyline>

        {/* two lanes out: the public chain (redacted) and the auditor (one deal) */}
        <g mask="url(#dp-lanes)">
          {[LANE_PUBLIC, LANE_AUDIT].map((y) => (
            <line key={y} x1={GATE.x + GATE.w} y1={y + 2} x2={W} y2={y + 2} className="stroke-line" strokeWidth="1" />
          ))}
          {LANE_TILES.map((x, k) => {
            const p = flatTile(x, LANE_PUBLIC);
            const a = flatTile(x, LANE_AUDIT);
            const shown = k === 1;
            const ghost = shown ? undefined : "2 2";
            return (
              <g key={x} strokeWidth="0.7" strokeLinejoin="round">
                <polygon points={p.front} className="fill-surface-3 stroke-ink-faint" />
                <polygon points={p.side} className="fill-surface-2 stroke-ink-faint" />
                <polygon points={p.top} fill="url(#dp-hatch)" className="stroke-ink-faint" />
                <polygon points={a.front} className={shown ? "fill-blue-strong" : "fill-none stroke-ink-faint"} strokeDasharray={ghost} />
                <polygon points={a.side} className={shown ? "fill-blue" : "fill-none stroke-ink-faint"} strokeDasharray={ghost} />
                <polygon points={a.top} className={shown ? "fill-blue-bright" : "fill-none stroke-ink-faint"} strokeDasharray={ghost} />
              </g>
            );
          })}
          <rect x="0" y={LANE_PUBLIC + 10} width="8" height="3" className="fill-ink">
            <animateTransform attributeName="transform" type="translate" values={`${GATE.x + GATE.w} 0; ${W} 0`} dur="3.6s" repeatCount="indefinite" />
          </rect>
        </g>
        <text x={GATE.x + GATE.w + 14} y={LANE_PUBLIC - 14} className="fill-ink-faint font-mono" fontSize="9">
          {t({ en: "Public chain: price, payer and payee hidden", ko: "공개 체인: 가격, 지불자, 수취인 숨김" })}
        </text>
        <text x={GATE.x + GATE.w + 14} y={LANE_AUDIT - 14} className="fill-blue font-mono" fontSize="9">
          {t({ en: "Auditor: one deal, disclosed", ko: "감사인: 공개된 거래 하나" })}
        </text>

        {/* stage labels */}
        <g className="fill-ink-faint font-mono" fontSize="10" letterSpacing="0.4">
          <text x="40" y={H - 8}>{t({ en: "Agents, encrypted channel", ko: "에이전트, 암호화 채널" })}</text>
          <text x={f(POOL(-0.3, -0.3, 0)[0])} y={H - 8}>{t({ en: "Shielded pool, 1 in and 2 out", ko: "차폐 풀, 입력 1 출력 2" })}</text>
          <text x={GATE.x - 8} y={H - 8}>{t({ en: "Groth16 proof, on chain", ko: "Groth16 증명, 온체인" })}</text>
        </g>
      </svg>
    </figure>
  );
}

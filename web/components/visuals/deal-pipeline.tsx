"use client";

import { useEffect, useRef } from "react";
import { useReducedAfterMount } from "@/lib/use-reduced";
import { type Pt, pts } from "./geometry";

/**
 * The hero showcase: one Supercuts deal, end to end, in supermemory's isometric line style.
 *
 *   buyer ↔ nova      two agents haggle in an encrypted channel (hatched packets bounce between them)
 *   hsp deposit       a fixed, public 50 USDC block drops into the pool
 *   shielded pool     note commitments as leaves; the new note's Merkle path lights up to the root
 *   groth16           the root feeds a verifier gate; the proof checks
 *   on chain          two lanes leave the gate: what the public sees (hatched, redacted) and the one deal an auditor
 *                     was shown (blue)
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

/* ── agents ─────────────────────────────────────────────────────────────────── */
const BUYER = isoAt([44, 150]);
const NOVA = isoAt([44, 322]);
const AGENT_H = 52;
const CH_X = BUYER(1.2, 0, 0)[0] + 24;
const CH_TOP = BUYER(2.4, 0, 0)[1] + 6;
const CH_BOT = NOVA(1.2, 1.2, AGENT_H)[1] - 4;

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
      <text x={lx + 6} y={ly + 4} className="fill-ink-soft font-mono" fontSize="10">
        {name}
      </text>
    </g>
  );
}

/* ── shielded pool and its Merkle tree ──────────────────────────────────────── */
const POOL = isoAt([420, 236], 25);
const NX = 8;
const NY = 6;
const ROW = 2.5;
const NEW_LEAF = 5;
const DEPOSIT: [number, number] = [1, 0];
const LEAF_Z = 4;
const LEVEL_Z = [LEAF_Z, 50, 86, 118];
const leaf = (i: number) => POOL(i + 0.5, ROW + 0.5, LEAF_Z);

type Node = { p: Pt; children: Pt[] };
const LEVELS: Node[][] = [];
{
  let xs = Array.from({ length: NX }, (_, i) => i + 0.5);
  let prev: Pt[] = xs.map((_, i) => leaf(i));
  for (let l = 1; l < LEVEL_Z.length; l++) {
    const nextXs: number[] = [];
    const nodes: Node[] = [];
    for (let k = 0; k < xs.length; k += 2) {
      const x = (xs[k]! + xs[k + 1]!) / 2;
      nextXs.push(x);
      nodes.push({ p: POOL(x, ROW + 0.5, LEVEL_Z[l]!), children: [prev[k]!, prev[k + 1]!] });
    }
    LEVELS.push(nodes);
    xs = nextXs;
    prev = nodes.map((n) => n.p);
  }
}
const ROOT = LEVELS.at(-1)![0]!.p;
const elbow = (c: Pt, p: Pt) => `M ${c[0].toFixed(1)} ${c[1].toFixed(1)} V ${(p[1] + 6).toFixed(1)} L ${p[0].toFixed(1)} ${p[1].toFixed(1)}`;
/** The new leaf's authentication path, child to parent, up to the root. */
const PATH: string = (() => {
  let idx = NEW_LEAF;
  let from = leaf(NEW_LEAF);
  const segs: string[] = [];
  for (const level of LEVELS) {
    idx = Math.floor(idx / 2);
    const to = level[idx]!.p;
    segs.push(elbow(from, to));
    from = to;
  }
  return segs.join(" ");
})();

/* ── verifier gate and lanes ────────────────────────────────────────────────── */
const GATE = { x: 846, y: 150, w: 30, h: 96 };
const GATE_IN: Pt = [GATE.x, GATE.y + GATE.h / 2];
const LANE_PUBLIC = GATE.y + 34;
const LANE_AUDIT = GATE.y + 78;
const LANE_TILES = Array.from({ length: 8 }, (_, k) => 900 + k * 40);

function flatTile(x: number, y: number) {
  return {
    top: pts([[x, y], [x + 22, y], [x + 30, y - 6], [x + 8, y - 6]]),
    front: pts([[x, y], [x + 22, y], [x + 22, y + 4], [x, y + 4]]),
    side: pts([[x + 22, y], [x + 30, y - 6], [x + 30, y - 2], [x + 22, y + 4]]),
  };
}

const CH_MID = (CH_TOP + CH_BOT) / 2;
const POOL_IN = POOL(-0.2, ROW, 0);
const TERMS_PATH = `M ${CH_X + 10} ${CH_MID.toFixed(1)} C ${CH_X + 150} ${CH_MID.toFixed(1)}, 330 ${POOL_IN[1].toFixed(1)}, ${POOL_IN[0].toFixed(1)} ${POOL_IN[1].toFixed(1)}`;
const ROOT_WIRE = `M ${ROOT[0].toFixed(1)} ${ROOT[1].toFixed(1)} C ${(ROOT[0] + 120).toFixed(1)} ${(ROOT[1] - 10).toFixed(1)}, ${GATE_IN[0] - 100} ${GATE_IN[1]}, ${GATE_IN[0]} ${GATE_IN[1]}`;

export function DealPipeline() {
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

  const [dx, dy] = POOL(DEPOSIT[0] + 0.5, DEPOSIT[1] + 0.5, LEAF_Z);
  const drop = box(POOL, DEPOSIT[0] + 0.14, DEPOSIT[1] + 0.14, 0.72, 0.72, LEAF_Z, 8);

  return (
    <figure className="relative w-full min-w-160 sm:min-w-0" data-testid="deal-pipeline" data-static={reduce ? "true" : "false"}>
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-labelledby="pipeline-title">
        <title id="pipeline-title">
          Two agents agree a price in an encrypted channel. A fixed public deposit enters the shielded pool, the new note joins the Merkle tree, a Groth16 proof is
          verified, and the chain shows only redacted settlements while an auditor sees the one deal disclosed to them.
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
        <Agent iso={BUYER} name="buyer-agent" />
        <Agent iso={NOVA} name="nova" />
        <line x1={CH_X} y1={CH_TOP} x2={CH_X} y2={CH_BOT} className="stroke-ink" strokeWidth="1" strokeDasharray="2 3" />
        {[
          { blue: false, begin: "0s" },
          { blue: false, begin: "-1.3s" },
          { blue: true, begin: "-2.6s" },
        ].map((p, i) => (
          <rect key={i} x={CH_X - 8} y={CH_TOP} width="16" height="7" className={p.blue ? "fill-blue" : "stroke-ink"} fill={p.blue ? undefined : "url(#dp-hatch)"} strokeWidth="0.8">
            <animateTransform attributeName="transform" type="translate" values={`0 0; 0 ${(CH_BOT - CH_TOP - 7).toFixed(1)}; 0 0`} dur="3.9s" begin={p.begin} repeatCount="indefinite" />
          </rect>
        ))}
        <text x={CH_X + 14} y={CH_MID - 14} className="fill-ink-faint font-mono" fontSize="9">
          40 → 37 · signed
        </text>

        {/* signed terms travel to the pool */}
        <path d={TERMS_PATH} className="fill-none stroke-line" strokeWidth="1" />
        <rect x="-7" y="-3" width="14" height="6" className="fill-blue-tint stroke-blue" strokeWidth="0.9">
          <animateMotion dur="3.2s" repeatCount="indefinite" rotate="auto" path={TERMS_PATH} />
        </rect>

        {/* shielded pool plate and note leaves */}
        <g strokeLinejoin="round">
          <polygon points={pts([POOL(-0.3, -0.3, 0), POOL(NX + 0.3, -0.3, 0), POOL(NX + 0.3, -0.3, -7), POOL(-0.3, -0.3, -7)])} className="fill-surface-2 stroke-ink-faint" strokeWidth="0.8" />
          <polygon points={pts([POOL(NX + 0.3, -0.3, 0), POOL(NX + 0.3, NY + 0.3, 0), POOL(NX + 0.3, NY + 0.3, -7), POOL(NX + 0.3, -0.3, -7)])} className="fill-surface-3 stroke-ink-faint" strokeWidth="0.8" />
          <polygon points={pts([POOL(-0.3, -0.3, 0), POOL(NX + 0.3, -0.3, 0), POOL(NX + 0.3, NY + 0.3, 0), POOL(-0.3, NY + 0.3, 0)])} className="fill-bg stroke-ink-faint" strokeWidth="0.8" />
          <g className="stroke-ink-faint" strokeWidth="0.7">
            {Array.from({ length: 33 }, (_, k) => {
              const [x, y] = POOL((k / 32) * (NX + 0.6) - 0.3, -0.3, -3.5);
              return <line key={k} x1={x.toFixed(1)} y1={(y - 1.5).toFixed(1)} x2={x.toFixed(1)} y2={(y + 1.5).toFixed(1)} />;
            })}
          </g>
          {Array.from({ length: NX * NY }, (_, n) => {
            const i = n % NX;
            const j = NY - 1 - Math.floor(n / NX);
            const isNew = i === NEW_LEAF && j === Math.floor(ROW);
            const isDeposit = i === DEPOSIT[0] && j === DEPOSIT[1];
            const t = box(POOL, i + 0.14, j + 0.14, 0.72, 0.72, 0, LEAF_Z);
            return (
              <g key={n} strokeWidth="0.6">
                <polygon points={t.left} className={isNew ? "fill-blue-strong" : "fill-surface-2 stroke-ink-faint"} />
                <polygon points={t.right} className={isNew ? "fill-blue" : "fill-surface-3 stroke-ink-faint"} />
                <polygon points={t.top} className={isNew ? "fill-blue-bright" : isDeposit ? "fill-surface-3 stroke-ink" : "fill-bg stroke-ink-faint"}>
                  {isNew ? <animate attributeName="opacity" values="1;0.35;1" dur="2.4s" repeatCount="indefinite" /> : null}
                </polygon>
              </g>
            );
          })}
        </g>

        {/* Merkle tree over the leaves; the new note's path pulses to the root */}
        <g className="fill-none stroke-ink-faint" strokeWidth="0.8">
          {LEVELS.flatMap((level, l) => level.flatMap((n, k) => n.children.map((c, ci) => <path key={`${l}-${k}-${ci}`} d={elbow(c, n.p)} />)))}
        </g>
        {LEVELS.flatMap((level, l) =>
          level.map((n, k) => (
            <rect
              key={`n${l}-${k}`}
              x={(n.p[0] - 3).toFixed(1)}
              y={(n.p[1] - 3).toFixed(1)}
              width="6"
              height="6"
              className={l === LEVELS.length - 1 ? "fill-blue stroke-blue-strong" : "fill-bg stroke-ink-faint"}
              strokeWidth="0.8"
            />
          )),
        )}
        <path d={PATH} className="fill-none stroke-blue" strokeWidth="1.4" strokeDasharray="4 4">
          <animate attributeName="stroke-dashoffset" values="16;0" dur="0.9s" repeatCount="indefinite" />
        </path>
        <text x={(ROOT[0] + 10).toFixed(1)} y={(ROOT[1] - 6).toFixed(1)} className="fill-blue font-mono" fontSize="9">
          root
        </text>

        {/* HSP deposit: a fixed, public amount drops in */}
        <line x1={dx.toFixed(1)} y1={(dy - 112).toFixed(1)} x2={dx.toFixed(1)} y2={(dy - 10).toFixed(1)} className="stroke-ink-faint" strokeWidth="0.8" strokeDasharray="2 3" />
        <text x={(dx - 40).toFixed(1)} y={(dy - 120).toFixed(1)} className="fill-ink-faint font-mono" fontSize="9">
          hsp · 50.00 public
        </text>
        <g>
          <animateTransform attributeName="transform" type="translate" values="0 -96; 0 -96; 0 0; 0 0" keyTimes="0; 0.25; 0.55; 1" dur="4s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0;1;1;0" keyTimes="0; 0.2; 0.85; 1" dur="4s" repeatCount="indefinite" />
          <g strokeWidth="0.8" strokeLinejoin="round">
            <polygon points={drop.left} className="fill-surface-3 stroke-ink" />
            <polygon points={drop.right} className="fill-line stroke-ink" />
            <polygon points={drop.top} className="fill-bg stroke-ink" />
          </g>
        </g>

        {/* root → Groth16 verifier */}
        <path d={ROOT_WIRE} className="fill-none stroke-blue-bright" strokeWidth="1.2" strokeDasharray="3 5">
          <animate attributeName="stroke-dashoffset" values="16;0" dur="1.1s" repeatCount="indefinite" />
        </path>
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
          <rect x="0" y={LANE_PUBLIC - 12} width="8" height="3" className="fill-ink">
            <animateTransform attributeName="transform" type="translate" values={`${GATE.x + GATE.w} 0; ${W} 0`} dur="3.6s" repeatCount="indefinite" />
          </rect>
        </g>
        <text x={GATE.x + GATE.w + 14} y={LANE_PUBLIC - 14} className="fill-ink-faint font-mono" fontSize="9">
          public chain · price, payer, payee hidden
        </text>
        <text x={GATE.x + GATE.w + 14} y={LANE_AUDIT - 14} className="fill-blue font-mono" fontSize="9">
          auditor · one deal, disclosed
        </text>

        {/* stage labels */}
        <g className="fill-ink-faint font-mono" fontSize="10" letterSpacing="0.4">
          <text x="44" y={H - 6}>agents · encrypted channel</text>
          <text x={POOL(-0.3, -0.3, 0)[0].toFixed(1)} y={H - 6}>shielded-pool · merkle tree</text>
          <text x={GATE.x - 8} y={H - 6}>groth16 · on chain</text>
        </g>
      </svg>
    </figure>
  );
}

import type { ReactNode } from "react";
import { type Pt, pts } from "./geometry";

/**
 * The dark band's three scenes, in the hero's isometric line style on night: the pool taking a new note, the passport
 * contract being read, and the source running in a terminal. SVG SMIL; the CSS rule in globals.css stops nothing here,
 * so each scene's loop is short and quiet. Purely decorative (aria-hidden): the links below carry the meaning.
 */

const W = 240;
const H = 170;
type Iso = (x: number, y: number, z: number) => Pt;
const isoAt =
  (o: Pt, s = 14): Iso =>
  (x, y, z) => [o[0] + (x + y) * s, o[1] + (x - y) * s * 0.55 - z];

function slab(iso: Iso, x0: number, y0: number, sx: number, sy: number, z0: number, h: number) {
  const x1 = x0 + sx;
  const y1 = y0 + sy;
  const z1 = z0 + h;
  return {
    top: pts([iso(x0, y0, z1), iso(x1, y0, z1), iso(x1, y1, z1), iso(x0, y1, z1)]),
    left: pts([iso(x0, y0, z0), iso(x1, y0, z0), iso(x1, y0, z1), iso(x0, y0, z1)]),
    right: pts([iso(x1, y0, z0), iso(x1, y1, z0), iso(x1, y1, z1), iso(x1, y0, z1)]),
  };
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-64" aria-hidden>
      {children}
    </svg>
  );
}

const FACE = { left: "fill-night-raised stroke-night-muted", right: "fill-night stroke-night-muted", top: "fill-night-raised stroke-night-ink" } as const;

/** 001: a 4×4 tray of notes; a blue note drops into the open slot, then the tray fills again. */
export function PoolArt() {
  const iso = isoAt([44, 112]);
  const N = 4;
  const SLOT: [number, number] = [2, 1];
  const cells: [number, number][] = [];
  for (let j = N - 1; j >= 0; j--) for (let i = 0; i < N; i++) cells.push([i, j]);
  const base = slab(iso, -0.25, -0.25, N + 0.5, N + 0.5, -6, 6);
  const drop = slab(iso, SLOT[0] + 0.12, SLOT[1] + 0.12, 0.76, 0.76, 0, 10);
  return (
    <Frame>
      <g strokeWidth="0.8" strokeLinejoin="round">
        <polygon points={base.left} className={FACE.left} />
        <polygon points={base.right} className={FACE.right} />
        <polygon points={base.top} className="fill-night stroke-night-muted" />
        {cells.map(([i, j]) => {
          if (i === SLOT[0] && j === SLOT[1]) return <polygon key="slot" points={slab(iso, i + 0.12, j + 0.12, 0.76, 0.76, 0, 0).top} className="fill-none stroke-blue-ice" strokeDasharray="2 2" />;
          const h = 6 + ((i * 3 + j * 5) % 4) * 4;
          const s = slab(iso, i + 0.12, j + 0.12, 0.76, 0.76, 0, h);
          return (
            <g key={`${i}-${j}`}>
              <polygon points={s.left} className={FACE.left} />
              <polygon points={s.right} className={FACE.right} />
              <polygon points={s.top} className={FACE.top} />
            </g>
          );
        })}
        <g>
          <animateTransform attributeName="transform" type="translate" values="0 -70; 0 -70; 0 0; 0 0" keyTimes="0;0.2;0.5;1" dur="3.6s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.88;1" dur="3.6s" repeatCount="indefinite" />
          <polygon points={drop.left} className="fill-blue-strong" />
          <polygon points={drop.right} className="fill-blue" />
          <polygon points={drop.top} className="fill-blue-bright" />
        </g>
      </g>
      <text x="16" y="22" className="fill-night-muted font-mono" fontSize="9">
        notes
        <tspan className="fill-blue-ice"> +1</tspan>
      </text>
    </Frame>
  );
}

/** 002: the passport contract as a card; a scan line reads it and the handle and tier light up. */
export function PassportArt() {
  const iso = isoAt([40, 100], 13);
  const card = slab(iso, 0, 0, 9, 5.5, 0, 6);
  const photo = slab(iso, 0.7, 2.6, 2.2, 2.2, 6, 0.5);
  const lines = [3.6, 2.6, 1.6, 0.8].map((y, k) => ({ a: iso(3.6, y + 0.4, 6.5), b: iso(k === 0 ? 8.3 : 7, y + 0.4, 6.5), k }));
  const s0 = iso(0, 0, 7);
  const s1 = iso(0, 5.5, 7);
  const e0 = iso(9, 0, 7);
  return (
    <Frame>
      <g strokeWidth="0.8" strokeLinejoin="round">
        <polygon points={card.left} className={FACE.left} />
        <polygon points={card.right} className={FACE.right} />
        <polygon points={card.top} className={FACE.top} />
        <polygon points={photo.top} className="fill-blue" />
        {lines.map(({ a, b, k }) => (
          <line key={k} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className={k === 0 ? "stroke-blue-ice" : "stroke-night-muted"} strokeWidth={k === 0 ? 2.2 : 1.4}>
            <animate attributeName="opacity" values="0.35;0.35;1;1;0.35" keyTimes={`0;${0.15 + k * 0.12};${0.22 + k * 0.12};0.85;1`} dur="3.2s" repeatCount="indefinite" />
          </line>
        ))}
        <line x1={s0[0]} y1={s0[1]} x2={s1[0]} y2={s1[1]} className="stroke-blue-bright" strokeWidth="1.4">
          <animateTransform attributeName="transform" type="translate" values={`0 0; ${e0[0] - s0[0]} ${e0[1] - s0[1]}; ${e0[0] - s0[0]} ${e0[1] - s0[1]}`} keyTimes="0;0.8;1" dur="3.2s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="1;1;0" keyTimes="0;0.8;1" dur="3.2s" repeatCount="indefinite" />
        </line>
      </g>
      <text x="16" y="22" className="fill-night-muted font-mono" fontSize="9">
        passport · <tspan className="fill-blue-ice">nova, tier 1</tspan>
      </text>
    </Frame>
  );
}

/** 003: a terminal running the CLI, drawn as an oblique block (front face square to the viewer); lines type in. */
export function SourceArt() {
  const F = { x: 34, y: 46, w: 168, h: 100 };
  const D: Pt = [26, -16];
  const LINES = ["$ supercuts deal open nova", "> offer 40 · counter 37", "> settle", "  proof ok · 1 in, 2 out"];
  return (
    <Frame>
      <g strokeWidth="0.8" strokeLinejoin="round">
        <polygon points={pts([[F.x, F.y], [F.x + F.w, F.y], [F.x + F.w + D[0], F.y + D[1]], [F.x + D[0], F.y + D[1]]])} className={FACE.top} />
        <polygon points={pts([[F.x + F.w, F.y], [F.x + F.w + D[0], F.y + D[1]], [F.x + F.w + D[0], F.y + F.h + D[1]], [F.x + F.w, F.y + F.h]])} className={FACE.right} />
        <rect x={F.x} y={F.y} width={F.w} height={F.h} className="fill-night stroke-night-ink" />
        <line x1={F.x} y1={F.y + 14} x2={F.x + F.w} y2={F.y + 14} className="stroke-night-line" />
        {[0, 1, 2].map((k) => (
          <rect key={k} x={F.x + 7 + k * 8} y={F.y + 5} width="4" height="4" className={k === 2 ? "fill-blue-bright" : "fill-night-line"} />
        ))}
      </g>
      {LINES.map((t, k) => (
        <text key={t} x={F.x + 9} y={F.y + 32 + k * 15} className={k === 3 ? "fill-blue-ice font-mono" : "fill-night-ink font-mono"} fontSize="8.5">
          {t}
          <animate attributeName="opacity" values="0;0;1;1;0" keyTimes={`0;${0.08 + k * 0.18};${0.12 + k * 0.18};0.9;1`} dur="4.4s" repeatCount="indefinite" />
        </text>
      ))}
      <rect x={F.x + 9} y={F.y + 84} width="6" height="9" className="fill-blue-bright">
        <animate attributeName="opacity" values="1;0;1" dur="1s" calcMode="discrete" repeatCount="indefinite" />
      </rect>
      <text x="16" y="22" className="fill-night-muted font-mono" fontSize="9">
        source · <tspan className="fill-blue-ice">apache-2.0</tspan>
      </text>
    </Frame>
  );
}

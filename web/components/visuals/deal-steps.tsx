import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { type Pt, pts } from "./geometry";

/**
 * The six stops of one deal as a strip of small isometric scenes on one track. A packet runs the track; each scene loops
 * its own step. Under each: what the public chain learns at that step. SVG SMIL plus one CSS travel animation (both off
 * under reduced motion: SMIL is frozen by the band's static frame, the CSS one by `motion-safe`).
 */

const W = 120;
const H = 84;
type Iso = (x: number, y: number, z: number) => Pt;
const iso: Iso = (x, y, z) => [30 + (x + y) * 10, 58 + (x - y) * 5.5 - z];

function slab(x0: number, y0: number, sx: number, sy: number, z0: number, h: number) {
  const x1 = x0 + sx;
  const y1 = y0 + sy;
  const z1 = z0 + h;
  return {
    top: pts([iso(x0, y0, z1), iso(x1, y0, z1), iso(x1, y1, z1), iso(x0, y1, z1)]),
    left: pts([iso(x0, y0, z0), iso(x1, y0, z0), iso(x1, y0, z1), iso(x0, y0, z1)]),
    right: pts([iso(x1, y0, z0), iso(x1, y1, z0), iso(x1, y1, z1), iso(x1, y0, z1)]),
  };
}

function Block({ s, tone = "plain" }: { s: ReturnType<typeof slab>; tone?: "plain" | "blue" | "hatch" }) {
  if (tone === "blue")
    return (
      <>
        <polygon points={s.left} className="fill-blue-strong" />
        <polygon points={s.right} className="fill-blue" />
        <polygon points={s.top} className="fill-blue-bright" />
      </>
    );
  return (
    <>
      <polygon points={s.left} className="fill-surface-2 stroke-ink-faint" />
      <polygon points={s.right} className="fill-surface-3 stroke-ink-faint" />
      <polygon points={s.top} className={tone === "hatch" ? "stroke-ink-faint" : "fill-bg stroke-ink"} fill={tone === "hatch" ? "url(#ds-hatch)" : undefined} />
    </>
  );
}

function Scene({ children }: { children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-36" aria-hidden>
      <defs>
        <pattern id="ds-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="4" height="4" className="fill-bg" />
          <line x1="0" y1="0" x2="0" y2="4" className="stroke-ink-faint" strokeWidth="1.2" />
        </pattern>
      </defs>
      <g strokeWidth="0.7" strokeLinejoin="round">
        {children}
      </g>
    </svg>
  );
}

const DUR = "3s";

const SCENES: readonly ReactNode[] = [
  // 1 passport check: a card is scanned
  <Scene key="1">
    <Block s={slab(0, 0, 5, 3, 0, 3)} />
    <polygon points={slab(0.4, 1.4, 1.2, 1.2, 3, 0).top} className="fill-blue" />
    {[2.2, 1.4].map((y) => {
      const a = iso(2, y, 3.5);
      const b = iso(4.5, y, 3.5);
      return <line key={y} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} className="stroke-ink-faint" strokeWidth="1.2" />;
    })}
    <line x1={iso(0, 0, 4)[0]} y1={iso(0, 0, 4)[1]} x2={iso(0, 3, 4)[0]} y2={iso(0, 3, 4)[1]} className="stroke-blue" strokeWidth="1.3">
      <animateTransform attributeName="transform" type="translate" values={`0 0; 50 27.5; 50 27.5`} keyTimes="0;0.8;1" dur={DUR} repeatCount="indefinite" />
    </line>
  </Scene>,
  // 2 negotiate: a sealed packet bounces between two agents
  <Scene key="2">
    <Block s={slab(-1, 1.5, 1.5, 1.5, 0, 16)} />
    <Block s={slab(4, 1.5, 1.5, 1.5, 0, 16)} />
    <rect x={iso(1, 2.25, 10)[0] - 5} y={iso(1, 2.25, 10)[1] - 3} width="10" height="5" fill="url(#ds-hatch)" className="stroke-ink" strokeWidth="0.7">
      <animateTransform attributeName="transform" type="translate" values="0 0; 22 12; 0 0" dur={DUR} repeatCount="indefinite" />
    </rect>
  </Scene>,
  // 3 fund through HSP: a fixed, public block drops onto the plate
  <Scene key="3">
    <Block s={slab(0, 0, 4, 4, -3, 3)} />
    <g>
      <animateTransform attributeName="transform" type="translate" values="0 -26; 0 -26; 0 0; 0 0" keyTimes="0;0.2;0.5;1" dur={DUR} repeatCount="indefinite" />
      <Block s={slab(1.3, 1.3, 1.4, 1.4, 0, 9)} />
    </g>
  </Scene>,
  // 4 settle privately: one note in the pool lights up, nobody can tell which
  <Scene key="4">
    <Block s={slab(-0.2, -0.2, 4.4, 4.4, -3, 3)} />
    {[2, 1, 0].flatMap((j) =>
      [0, 1, 2].map((i) => {
        const s = slab(i * 1.4 + 0.2, j * 1.4 + 0.2, 1, 1, 0, 3);
        return i === 1 && j === 1 ? (
          <g key={`${i}${j}`}>
            <animate attributeName="opacity" values="0.3;1;0.3" dur={DUR} repeatCount="indefinite" />
            <Block s={s} tone="blue" />
          </g>
        ) : (
          <Block key={`${i}${j}`} s={s} tone="hatch" />
        );
      }),
    )}
  </Scene>,
  // 5 deliver: the work travels back over the channel
  <Scene key="5">
    <line x1={iso(-1, 2, 0)[0]} y1={iso(-1, 2, 0)[1]} x2={iso(5, 2, 0)[0]} y2={iso(5, 2, 0)[1]} className="stroke-ink-faint" strokeDasharray="2 2" />
    <g>
      <animateTransform attributeName="transform" type="translate" values="-14 -7.7; 26 14.3; 26 14.3" keyTimes="0;0.8;1" dur={DUR} repeatCount="indefinite" />
      <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;0.15;0.8;1" dur={DUR} repeatCount="indefinite" />
      <Block s={slab(0.8, 1.4, 1.8, 1.2, 0, 8)} />
    </g>
  </Scene>,
  // 6 disclose: one deal turns readable for one key; the rest stay hatched
  <Scene key="6">
    {[0, 1, 2].map((k) => (
      <Block key={k} s={slab(k * 1.6, 1, 1.2, 2, 0, 2 + k)} tone="hatch" />
    ))}
    <g>
      <animate attributeName="opacity" values="0;0;1;1" keyTimes="0;0.35;0.5;1" dur={DUR} repeatCount="indefinite" />
      <Block s={slab(1.6, 1, 1.2, 2, 0, 3)} tone="blue" />
    </g>
  </Scene>,
];

const STEPS: readonly { title: string; sees: string; hidden: boolean }[] = [
  { title: "Passport check", sees: "seller passport", hidden: false },
  { title: "Negotiate", sees: "nothing", hidden: true },
  { title: "Fund through HSP", sees: "a fixed deposit", hidden: false },
  { title: "Settle privately", sees: "1 in, 2 out", hidden: true },
  { title: "Deliver", sees: "nothing", hidden: true },
  { title: "Disclose to an auditor", sees: "nothing", hidden: true },
];

export function DealSteps() {
  return (
    <div className="grid gap-0" data-testid="deal-steps">
      <div className="relative h-px bg-line" aria-hidden>
        <span className="absolute -top-1 left-0 size-2 bg-blue motion-safe:animate-travel" />
      </div>
      <ol aria-label="The six steps of one deal" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        {STEPS.map((s, i) => (
          <li key={s.title} className="grid content-start gap-3 border-b border-rule py-5 pr-4">
            <span className="font-mono text-micro text-ink-faint">{String(i + 1).padStart(3, "0")}</span>
            {SCENES[i]}
            <span className="text-sm text-ink">{s.title}</span>
            <span className={cn("font-mono text-micro tracking-wider uppercase", s.hidden ? "text-blue" : "text-ink-faint")}>
              Public sees: {s.sees}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

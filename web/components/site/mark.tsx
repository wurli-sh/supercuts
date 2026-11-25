import { cn } from "@/lib/cn";

/** A pixel "S" on a 5×5 grid: the top half in ink, the cut half in blue. Pure SVG, no image file. */
const CELLS: readonly (readonly [number, number, "ink" | "blue"])[] = [
  [1, 0, "ink"], [2, 0, "ink"], [3, 0, "ink"], [4, 0, "ink"],
  [0, 1, "ink"],
  [1, 2, "ink"], [2, 2, "ink"], [3, 2, "blue"],
  [4, 3, "blue"],
  [0, 4, "blue"], [1, 4, "blue"], [2, 4, "blue"], [3, 4, "blue"],
];

export function Mark({ className, night = false }: { className?: string; night?: boolean }) {
  return (
    <svg viewBox="0 0 20 20" className={cn("size-4 shrink-0", className)} aria-hidden>
      {CELLS.map(([x, y, t]) => (
        <rect key={`${x}-${y}`} x={x * 4} y={y * 4} width="3.4" height="3.4" className={t === "blue" ? "fill-blue" : night ? "fill-night-ink" : "fill-ink"} />
      ))}
    </svg>
  );
}

export function Wordmark({ className, night = false }: { className?: string; night?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-base font-semibold tracking-tight lowercase", night ? "text-night-ink" : "text-ink", className)}>
      <Mark night={night} />
      supercuts
    </span>
  );
}

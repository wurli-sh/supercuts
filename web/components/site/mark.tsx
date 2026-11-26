import { cn } from "@/lib/cn";
import { LOGO_PATH, LOGO_VIEWBOX } from "@/lib/brand";

/** The brand mark: the sharp N, in the accent blue. Size it by height; the width follows. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox={LOGO_VIEWBOX} fill="currentColor" className={cn("inline-block h-3 w-auto shrink-0 text-blue", className)}>
      <path d={LOGO_PATH} />
    </svg>
  );
}

export function Wordmark({ className, night = false }: { className?: string; night?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-3 text-lg font-semibold tracking-tight", night ? "text-night-ink" : "text-ink", className)}>
      <Mark className="h-6" />
      Supercuts
    </span>
  );
}

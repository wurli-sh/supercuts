import { cn } from "@/lib/cn";

/** The brand mark: one accent square. */
export function Mark({ className }: { className?: string }) {
  return <span aria-hidden className={cn("inline-block size-3 shrink-0 bg-blue", className)} />;
}

export function Wordmark({ className, night = false }: { className?: string; night?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-3 text-lg font-semibold tracking-tight", night ? "text-night-ink" : "text-ink", className)}>
      <Mark className="h-6" />
      Supercuts
    </span>
  );
}

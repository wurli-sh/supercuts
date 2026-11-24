import { cn } from "@/lib/cn";

/** wotta's shimmer skeleton (pulse plus a skewed sweep; still under reduced motion). */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton-shimmer rounded-input", className)} aria-hidden />;
}

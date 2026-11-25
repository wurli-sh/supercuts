import { cn } from "@/lib/cn";

/** wisp's skeleton: a flat block with a sweeping highlight (still under reduced motion). */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

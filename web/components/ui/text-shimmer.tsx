import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/**
 * wisp's text shimmer: the text twice in one grid cell; the base copy dims and a blue sweep runs across the top copy.
 * Used for "waiting" states. Static under reduced motion.
 */
export function TextShimmer({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-grid", className)}>
      <span className="col-start-1 row-start-1 opacity-40">{children}</span>
      <span
        aria-hidden
        className="col-start-1 row-start-1 bg-clip-text text-transparent motion-safe:animate-text-shimmer"
        style={{ backgroundImage: "linear-gradient(90deg, currentColor, var(--color-blue) 50%, currentColor)", backgroundSize: "200% 100%" }}
      >
        {children}
      </span>
    </span>
  );
}

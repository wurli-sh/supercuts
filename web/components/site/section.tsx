import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** A landing row (supermemory `.row`): the content column with section spacing. */
export function Section({ id, children, className, labelledBy }: { id?: string; children: ReactNode; className?: string; labelledBy?: string }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cn("wrap pt-24", className)}>
      {children}
    </section>
  );
}

/** The 44px statement heading. `muted` continues the sentence in a lighter ink, as supermemory does. */
export function Statement({ id, children, muted, className, night = false }: { id?: string; children: ReactNode; muted?: ReactNode; className?: string; night?: boolean }) {
  return (
    <h2 id={id} className={cn("max-w-3xl text-3xl font-medium tracking-tight text-balance md:text-statement", night ? "text-night-ink" : "text-ink", className)}>
      {children}
      {muted ? <span className={night ? " text-night-muted" : " text-ink-faint"}> {muted}</span> : null}
    </h2>
  );
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("font-mono text-micro tracking-wider text-ink-faint uppercase", className)}>{children}</p>;
}

export function Dek({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("max-w-2xl text-dek text-ink-soft", className)}>{children}</p>;
}

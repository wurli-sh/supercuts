import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** A landing section: fixed shared height (h-section), centred content, light or charcoal ("night"). */
export function Section({ id, tone = "light", labelledBy, children, className }: { id?: string; tone?: "light" | "night"; labelledBy: string; children: ReactNode; className?: string }) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      data-tone={tone}
      className={cn("h-section relative flex flex-col justify-center overflow-hidden px-5 pt-24 pb-12 md:px-8", tone === "night" ? "bg-night text-night-foreground" : "text-foreground", className)}
    >
      <div className="mx-auto w-full max-w-6xl">{children}</div>
    </section>
  );
}

export function SectionHead({ id, eyebrow, title, lead, tone = "light", align = "left" }: { id: string; eyebrow: string; title: ReactNode; lead?: ReactNode; tone?: "light" | "night"; align?: "left" | "center" }) {
  return (
    <div className={cn("grid gap-3", align === "center" && "justify-items-center text-center")}>
      <p className={cn("font-mono text-xs uppercase tracking-widest", tone === "night" ? "text-night-muted" : "text-brand")}>{eyebrow}</p>
      <h2 id={id} className="max-w-3xl text-3xl font-bold tracking-tight text-balance sm:text-4xl">
        {title}
      </h2>
      {lead ? <p className={cn("max-w-2xl text-base leading-7", tone === "night" ? "text-night-muted" : "text-muted-foreground")}>{lead}</p> : null}
    </div>
  );
}

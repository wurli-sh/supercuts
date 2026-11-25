"use client";

import Link from "next/link";
import type { Route } from "next";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { buttonHover, buttonTap } from "@/lib/motion";

/**
 * wisp's layered button. The outer shell is a motion span that lifts on hover and presses on tap; the inner element
 * carries colour, gloss and an inset highlight. `mono` is supermemory's uppercase CTA: a blue block with an inner square
 * icon cell. Colour changes run over 180 ms (supermemory's hover duration).
 */
type Variant = "primary" | "secondary" | "ghost" | "mono" | "mono-outline" | "night";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "gloss bg-blue text-white shadow-blue hover:bg-blue-strong",
  secondary: "bg-bg text-ink shadow-soft hover:bg-surface",
  ghost: "text-ink-soft hover:bg-surface hover:text-ink",
  mono: "gloss bg-blue font-mono uppercase tracking-wider text-white shadow-blue hover:bg-blue-strong",
  "mono-outline": "border border-dashed border-blue-stroke bg-blue-tint font-mono uppercase tracking-wider text-ink hover:border-blue hover:bg-blue-mist",
  night: "border border-night-line bg-night-raised text-night-ink hover:bg-night-line",
};

const SIZES: Record<Size, string> = {
  sm: "min-h-8 px-3 text-xs",
  md: "min-h-10 px-4 text-sm",
  lg: "min-h-12 px-5 text-sm",
};

export function buttonClasses({ variant = "primary", size = "md", className }: { variant?: Variant; size?: Size; className?: string }) {
  return cn(
    "group/btn relative inline-flex cursor-pointer items-center justify-center gap-2 font-medium whitespace-nowrap select-none",
    "transition duration-200 ease-out",
    "disabled:cursor-not-allowed disabled:opacity-50",
    VARIANTS[variant],
    SIZES[size],
    (variant === "mono" || variant === "mono-outline") && "text-xs",
    className,
  );
}

/** The inner square cell of the mono CTA, holding an icon. */
export function IconCell({ children, tone = "light" }: { children: ReactNode; tone?: "light" | "blue" }) {
  return (
    <span className={cn("-ml-3 mr-1 grid size-8 place-items-center", tone === "light" ? "bg-white text-blue" : "bg-blue text-white")} aria-hidden>
      {children}
    </span>
  );
}

/** The trailing arrow that nudges on hover. */
export function Arrow({ up = false }: { up?: boolean }) {
  return (
    <span aria-hidden className={cn("inline-block transition-transform duration-200 ease-out", up ? "group-hover/btn:-translate-y-0.5 group-hover/btn:translate-x-0.5" : "group-hover/btn:translate-x-0.5")}>
      {up ? "↗" : "→"}
    </span>
  );
}

function Shell({ children, disabled }: { children: ReactNode; disabled?: boolean }) {
  const reduce = useReducedMotion();
  const still = reduce || disabled;
  return (
    <motion.span whileHover={still ? undefined : buttonHover} whileTap={still ? undefined : buttonTap} className="inline-flex">
      {children}
    </motion.span>
  );
}

type Common = { variant?: Variant; size?: Size; className?: string; children: ReactNode; "data-testid"?: string; "aria-label"?: string };

export function Button({ type = "button", disabled, onClick, ...p }: Common & { type?: "button" | "submit"; disabled?: boolean; onClick?: () => void }) {
  return (
    <Shell disabled={disabled}>
      <button type={type} disabled={disabled} onClick={onClick} data-testid={p["data-testid"]} aria-label={p["aria-label"]} className={buttonClasses(p)}>
        {p.children}
      </button>
    </Shell>
  );
}

/** A link styled as a button. Internal paths use next/link; anything else opens in a new tab. */
export function ButtonLink({ href, ...p }: Common & { href: string }) {
  const external = /^https?:/.test(href);
  return (
    <Shell>
      {external ? (
        <a href={href} target="_blank" rel="noreferrer" data-testid={p["data-testid"]} aria-label={p["aria-label"]} className={buttonClasses(p)}>
          {p.children}
        </a>
      ) : (
        <Link href={href as Route} data-testid={p["data-testid"]} aria-label={p["aria-label"]} className={buttonClasses(p)}>
          {p.children}
        </Link>
      )}
    </Shell>
  );
}

"use client";

import Link from "next/link";
import type { Route } from "next";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { buttonTap } from "@/lib/motion";

/**
 * wotta's button: one element whose `shadow-action` gives the inner top highlight, the inner bottom shade and the outer
 * cobalt shadow; colours change over 100 ms; a 0.99 press under motion. Radius stays Supercuts' pill.
 */
type Variant = "brand" | "primary" | "secondary" | "outline" | "night";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  brand: "bg-brand text-brand-foreground shadow-action hover:bg-brand-dark",
  primary: "bg-primary text-primary-foreground hover:bg-primary-dark",
  secondary: "bg-selection text-selection-foreground hover:bg-selection-hover",
  outline: "border-2 border-border bg-card text-foreground hover:border-border-strong hover:bg-muted",
  night: "border border-night-line bg-night-raised text-night-foreground hover:bg-nav-hover",
};

const SIZES: Record<Size, string> = {
  sm: "min-h-9 px-3.5 py-1.5 text-xs",
  md: "min-h-10 px-5 py-2.5 text-sm",
  lg: "min-h-12 px-6 py-3 text-base",
};

export function buttonClasses({ variant = "brand", size = "md", className }: { variant?: Variant; size?: Size; className?: string }) {
  return cn(
    "radius-control inline-flex cursor-pointer items-center justify-center gap-2 font-semibold transition-colors duration-100 ease-out outline-none select-none",
    "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
    VARIANTS[variant],
    SIZES[size],
    className,
  );
}

type Common = { variant?: Variant; size?: Size; className?: string; children: ReactNode; "data-testid"?: string };

export function Button({ type = "button", disabled, onClick, ...p }: Common & { type?: "button" | "submit"; disabled?: boolean; onClick?: () => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      data-motion-button
      type={type}
      disabled={disabled}
      onClick={onClick}
      data-testid={p["data-testid"]}
      whileTap={disabled || reduce ? undefined : buttonTap}
      className={buttonClasses(p)}
    >
      {p.children}
    </motion.button>
  );
}

/** A link styled as a button. Internal paths use next/link; anything else opens in a new tab. */
export function ButtonLink({ href, ...p }: Common & { href: string }) {
  const reduce = useReducedMotion();
  const external = /^https?:/.test(href);
  return (
    <motion.span whileTap={reduce ? undefined : buttonTap} className="inline-flex">
      {external ? (
        <a data-motion-button href={href} target="_blank" rel="noreferrer" data-testid={p["data-testid"]} className={buttonClasses(p)}>
          {p.children}
        </a>
      ) : (
        <Link data-motion-button href={href as Route} data-testid={p["data-testid"]} className={buttonClasses(p)}>
          {p.children}
        </Link>
      )}
    </motion.span>
  );
}

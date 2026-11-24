"use client";

import { LayoutGroup, motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { buttonTap, tabSpring } from "@/lib/motion";

type Item<T extends string> = { value: T; label: ReactNode };

/**
 * wotta's segmented control: a pill group whose active item carries a sliding pill (shared layoutId). `tone="night"` is
 * the same control on a charcoal section.
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onValueChange,
  ariaLabel,
  layoutId,
  tone = "light",
  className,
}: {
  items: readonly Item<T>[];
  value: T;
  onValueChange: (v: T) => void;
  ariaLabel: string;
  layoutId: string;
  tone?: "light" | "night";
  className?: string;
}) {
  const reduce = useReducedMotion();
  const night = tone === "night";
  const focusTab = (i: number) => {
    const t = items[i];
    if (!t) return;
    onValueChange(t.value);
    requestAnimationFrame(() => document.getElementById(`${layoutId}-${t.value}`)?.focus());
  };
  return (
    <LayoutGroup id={layoutId}>
      <div
        role="group"
        aria-label={ariaLabel}
        className={cn("radius-control inline-flex w-fit max-w-full flex-wrap items-center gap-0.5 p-1", night ? "bg-night-raised ring-1 ring-night-line" : "border border-border bg-card shadow-soft", className)}
      >
        {items.map((item, i) => {
          const active = item.value === value;
          return (
            <motion.button
              data-motion-button
              key={item.value}
              id={`${layoutId}-${item.value}`}
              type="button"
              aria-pressed={active}
              onClick={() => onValueChange(item.value)}
              whileTap={reduce ? undefined : buttonTap}
              onKeyDown={(e) => {
                const k = e.key;
                if (k === "ArrowRight" || k === "ArrowLeft" || k === "Home" || k === "End") e.preventDefault();
                if (k === "ArrowRight") focusTab((i + 1) % items.length);
                if (k === "ArrowLeft") focusTab((i - 1 + items.length) % items.length);
                if (k === "Home") focusTab(0);
                if (k === "End") focusTab(items.length - 1);
              }}
              className={cn(
                "radius-control relative min-h-9 cursor-pointer px-4 py-2 text-sm whitespace-nowrap outline-none transition-colors duration-100 ease-out focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                night ? "focus-visible:ring-offset-night" : "focus-visible:ring-offset-card",
                active
                  ? night
                    ? "font-semibold text-night-foreground"
                    : "font-semibold text-selection-foreground"
                  : night
                    ? "font-medium text-night-muted hover:bg-nav-hover hover:text-night-foreground"
                    : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {active ? (
                <motion.span
                  layoutId="tab-pill"
                  initial={false}
                  transition={reduce ? { duration: 0 } : tabSpring}
                  className={cn("radius-control absolute inset-0", night ? "bg-nav-active" : "border border-selection-hover bg-selection shadow-soft")}
                />
              ) : null}
              <span className="relative z-10 inline-flex items-center gap-2">{item.label}</span>
            </motion.button>
          );
        })}
      </div>
    </LayoutGroup>
  );
}

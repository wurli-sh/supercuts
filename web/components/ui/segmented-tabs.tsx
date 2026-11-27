"use client";

import type { ReactNode } from "react";
import { LayoutGroup, motion } from "motion/react";
import { cn } from "@/lib/cn";

type Item<T extends string> = { value: T; label: ReactNode };

/**
 * Mono tabs with a blue underline on the active tab (supermemory's segment style). The underline does not slide:
 * tabs are switched often and by arrow keys, so the change is instant. Arrow keys, Home and End move between tabs. `tone="night"` and `tone="blue"` are the same control on dark and blue panels.
 * `trailing` stretches the rule to full width and puts quiet meta text at its right end.
 *
 * `variant="panel"` (wisp-pay's tab strip, adapted to D-37): a framed strip where a pale blue panel with a blue base bar
 * slides under the active tab. For rare, consequential switches (the explorer's network), where the slide shows the
 * view moving; reduced motion makes it instant (MotionProvider). Light tone only.
 */
export function SegmentedTabs<T extends string>({
  items,
  value,
  onValueChange,
  ariaLabel,
  layoutId,
  tone = "light",
  variant = "underline",
  trailing,
  className,
}: {
  items: readonly Item<T>[];
  value: T;
  onValueChange: (v: T) => void;
  ariaLabel: string;
  layoutId: string;
  tone?: "light" | "night" | "blue";
  variant?: "underline" | "panel";
  trailing?: ReactNode;
  className?: string;
}) {
  const focusTab = (i: number) => {
    const t = items[i];
    if (!t) return;
    onValueChange(t.value);
    requestAnimationFrame(() => document.getElementById(`${layoutId}-${t.value}`)?.focus());
  };
  const panel = variant === "panel";
  const group = (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "flex-wrap items-stretch",
        panel ? "gap-1 border border-line bg-bg p-1" : "border-b",
        trailing ? "flex w-full" : "inline-flex w-fit max-w-full",
        tone === "light" && !panel && "border-line",
        tone === "night" && "border-night-line",
        tone === "blue" && "border-white/20",
        className,
      )}
    >
      {items.map((item, i) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            id={`${layoutId}-${item.value}`}
            type="button"
            aria-pressed={active}
            onClick={() => onValueChange(item.value)}
            onKeyDown={(e) => {
              const k = e.key;
              if (k === "ArrowRight" || k === "ArrowLeft" || k === "Home" || k === "End") e.preventDefault();
              if (k === "ArrowRight") focusTab((i + 1) % items.length);
              if (k === "ArrowLeft") focusTab((i - 1 + items.length) % items.length);
              if (k === "Home") focusTab(0);
              if (k === "End") focusTab(items.length - 1);
            }}
            className={cn(
              "relative inline-flex cursor-pointer items-center gap-2 px-3 font-mono text-xs tracking-wider whitespace-nowrap transition-colors duration-200 ease-out",
              panel ? "min-h-9 outline-offset-2 active:scale-97" : "-mb-px min-h-10",
              panel && (active ? "text-ink" : "text-ink-faint hover:bg-blue-tint hover:text-ink"),
              !panel && tone === "light" && (active ? "text-ink" : "text-ink-faint hover:text-ink"),
              tone === "night" && (active ? "text-night-ink" : "text-night-muted hover:text-night-ink"),
              tone === "blue" && (active ? "text-white" : "text-white/60 hover:text-white"),
            )}
          >
            {panel && active ? (
              <motion.span
                aria-hidden
                layoutId={`${layoutId}-panel`}
                initial={false}
                transition={{ type: "spring", duration: 0.3, bounce: 0 }}
                className="absolute inset-0 border border-blue-stroke bg-blue-mist"
              >
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-ice" />
              </motion.span>
            ) : null}
            <span className={cn("inline-flex items-center gap-2", panel && "relative")}>{item.label}</span>
            {!panel && active ? <span aria-hidden className={cn("absolute inset-x-0 bottom-0 h-0.5", tone === "blue" ? "bg-white" : "bg-blue")} /> : null}
          </button>
        );
      })}
      {trailing ? <span className="ml-auto self-center py-2 pl-3">{trailing}</span> : null}
    </div>
  );
  return panel ? <LayoutGroup id={layoutId}>{group}</LayoutGroup> : group;
}

"use client";

import { cn } from "@/lib/cn";
import { useT } from "@/components/locale-provider";

/** A hidden value: a hatched bar the width of the value it stands for (pollar-news hatch). Read as "Hidden". */
export function Redacted({ width = "w-14", tone = "light", className }: { width?: string; tone?: "light" | "night" | "blue"; className?: string }) {
  const t = useT();
  return (
    <span
      role="img"
      aria-label={t({ en: "Hidden", ko: "숨김" })}
      className={cn(
        "inline-block h-3 align-middle",
        tone === "light" && "hatch bg-surface-3",
        tone === "night" && "hatch-night bg-night-line",
        tone === "blue" && "hatch-blue",
        width,
        className,
      )}
    />
  );
}

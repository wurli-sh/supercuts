"use client";

import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";
import { swap } from "@/lib/motion";

/** supermemory's setup-prompt pill: a mono command with a copy chip that confirms for two seconds. */
export function CopyCommand({ command, className, tone = "light" }: { command: string; className?: string; tone?: "light" | "night" }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div
      className={cn(
        "inline-flex h-10 max-w-full min-w-0 items-center gap-3 border pr-1 pl-3 font-mono text-xs",
        tone === "light" ? "border-line bg-surface text-ink" : "border-night-line bg-night-raised text-night-ink",
        className,
      )}
    >
      <span aria-hidden className="text-ink-faint">›</span>
      <code className="min-w-0 truncate">{command}</code>
      <span className="sr-only" aria-live="polite">
        {copied ? "Command copied" : ""}
      </span>
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(command).then(
            () => setCopied(true),
            () => {},
          );
        }}
        aria-label={copied ? "Copied" : "Copy command"}
        className={cn(
          "grid h-8 min-w-14 shrink-0 place-items-center border px-2 transition-colors duration-200 ease-out",
          tone === "light" ? "border-line bg-bg text-ink-soft hover:text-ink" : "border-night-line bg-night text-night-muted hover:text-night-ink",
        )}
      >
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span key={copied ? "y" : "n"} initial={{ opacity: 0, filter: "blur(4px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} exit={{ opacity: 0, filter: "blur(4px)" }} transition={swap} className={copied ? "text-blue" : undefined}>
            {copied ? "copied" : "copy"}
          </motion.span>
        </AnimatePresence>
      </button>
    </div>
  );
}

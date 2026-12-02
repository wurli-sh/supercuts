"use client";

import { useT } from "@/components/locale-provider";
import { Check, Copy, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";

type Props = {
  /** Text to copy. Without it a press does nothing. */
  content?: string;
  /** Label beside the icon; omit for icon-only. */
  children?: ReactNode;
  "aria-label"?: string;
  /** Screen-reader text after a copy. */
  copiedLabel?: string;
  /** Screen-reader text when the clipboard refuses. */
  failedLabel?: string;
  /** How long the check shows, in ms. */
  resetDelay?: number;
  onCopiedChange?: (copied: boolean) => void;
  onCopyError?: (error: unknown) => void;
  className?: string;
};

/**
 * Copy button after shadcn.io's copy-button: the icon cross-fades to show success or failure, then resets. Square, mono and blue per the site rules.
 */
export function CopyButton({ content, children, "aria-label": ariaLabelProp, copiedLabel: copiedProp, failedLabel: failedProp, resetDelay = 3000, onCopiedChange, onCopyError, className }: Props) {
  const t = useT();
  const ariaLabel = ariaLabelProp ?? t({ en: "Copy", ko: "복사" });
  const copiedLabel = copiedProp ?? t({ en: "Copied", ko: "복사됨" });
  const failedLabel = failedProp ?? t({ en: "Couldn't copy", ko: "복사하지 못했습니다" });
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copied = state === "copied";
  useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => {
      setState("idle");
      if (state === "copied") onCopiedChange?.(false);
    }, resetDelay);
    return () => clearTimeout(t);
  }, [state, resetDelay, onCopiedChange]);

  const onClick = () => {
    if (!content) return;
    const clip = navigator.clipboard;
    if (!clip) {
      setState("failed");
      onCopyError?.(new Error("Clipboard unavailable"));
      return;
    }
    clip.writeText(content).then(
      () => {
        setState("copied");
        onCopiedChange?.(true);
      },
      (e: unknown) => {
        setState("failed");
        onCopyError?.(e);
      },
    );
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={children ? undefined : ariaLabel}
      data-state={state}
      className={cn(
        "inline-flex h-8 shrink-0 items-center justify-center gap-2 border border-line bg-bg text-ink-soft transition-[background-color,border-color,color,scale] duration-150 ease-out hover:bg-surface hover:text-ink motion-safe:active:scale-97",
        children ? "px-2.5 font-mono text-micro" : "w-8",
        copied && "border-blue-stroke text-blue hover:text-blue",
        className,
      )}
    >
      <span className="stack-cell size-3.5" data-slot="copy-button-icon" aria-hidden>
        <Copy className={cn("size-3.5 transition-opacity duration-150 ease-out", state === "idle" ? "opacity-100" : "opacity-0")} strokeWidth={1.75} />
        <Check className={cn("size-3.5 transition-opacity duration-150 ease-out", copied ? "opacity-100" : "opacity-0")} strokeWidth={2} />
        <X className={cn("size-3.5 transition-opacity duration-150 ease-out", state === "failed" ? "opacity-100" : "opacity-0")} strokeWidth={2} />
      </span>
      {children}
      <span className="sr-only" aria-live="polite">
        {copied ? copiedLabel : state === "failed" ? failedLabel : ""}
      </span>
    </button>
  );
}

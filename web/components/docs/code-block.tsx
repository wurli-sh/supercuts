"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/cn";

/** A multi-line code sample with a label and a copy button. Square, mono, light surface. */
export function CodeBlock({ code, label, className }: { code: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className={cn("grid min-w-0 border border-line bg-surface", className)}>
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5">
        <span className="font-mono text-micro tracking-wider text-ink-faint">{label}</span>
        <span className="sr-only" aria-live="polite">{copied ? "Code copied" : ""}</span>
        <button
          type="button"
          onClick={() => void navigator.clipboard?.writeText(code).then(() => setCopied(true), () => {})}
          aria-label={copied ? "Copied" : `Copy ${label}`}
          className={cn("font-mono text-micro transition-colors duration-200 ease-out hover:text-ink", copied ? "text-blue" : "text-ink-faint")}
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-ink">
        <code>{code}</code>
      </pre>
    </div>
  );
}

import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/cn";
import { highlight } from "@/lib/highlight";

/** A highlighted shell command with a copy button. */
export function CopyCommand({ command, className }: { command: string; className?: string }) {
  return (
    <div className={cn("inline-flex min-h-10 max-w-full min-w-0 items-center gap-3 border border-line bg-surface py-1 pr-1 pl-3 font-mono text-xs text-ink", className)}>
      <span aria-hidden className="text-ink-faint">$</span>
      <code className="code language-bash min-w-0 flex-1 wrap-anywhere whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: highlight(command, "bash") }} />
      <CopyButton content={command} aria-label="Copy command" copiedLabel="Command copied" />
    </div>
  );
}

import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/cn";
import { highlight, type Lang } from "@/lib/highlight";

/** A multi-line code sample with a label and a copy button, highlighted on the server. Square, mono, light surface. */
export function CodeBlock({ code, label, lang, className }: { code: string; label: string; lang: Lang; className?: string }) {
  return (
    <div className={cn("grid min-w-0 border border-line bg-surface", className)}>
      <div className="flex items-center justify-between border-b border-line py-1 pr-1 pl-3">
        <span className="font-mono text-micro tracking-wider text-ink-faint">{label}</span>
        <CopyButton content={code} aria-label={`Copy ${label}`} />
      </div>
      <pre className="code overflow-x-auto p-4 font-mono text-xs leading-relaxed text-ink">
        <code className={`language-${lang}`} dangerouslySetInnerHTML={{ __html: highlight(code, lang) }} />
      </pre>
    </div>
  );
}

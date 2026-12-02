import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/cn";
import { highlight } from "@/lib/highlight";
import { tr } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n-server";

/** A highlighted shell command with a copy button. */
export async function CopyCommand({ command, className }: { command: string; className?: string }) {
  const lang = await getLocale();
  const t = (x: { en: string; ko: string }) => tr(lang, x);
  return (
    <div className={cn("inline-flex min-h-10 max-w-full min-w-0 items-center gap-3 border border-line bg-surface py-1 pr-1 pl-3 font-mono text-xs text-ink", className)}>
      <span aria-hidden className="text-ink-faint">$</span>
      <code className="code language-bash min-w-0 flex-1 wrap-anywhere whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: highlight(command, "bash") }} />
      <CopyButton content={command} aria-label={t({ en: "Copy command", ko: "명령어 복사" })} copiedLabel={t({ en: "Command copied", ko: "명령어 복사됨" })} />
    </div>
  );
}

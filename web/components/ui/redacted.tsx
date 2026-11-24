import { EyeOff } from "lucide-react";
import { cn } from "@/lib/cn";

/** A hidden value: a bar the width of the value it stands for, plus an eye-off icon. Read as "Hidden". */
export function Redacted({ width = "w-14", icon = true, className }: { width?: string; icon?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} aria-label="Hidden" role="img">
      <span className={cn("redaction", width)} />
      {icon ? <EyeOff className="size-3.5 opacity-60" aria-hidden /> : null}
    </span>
  );
}

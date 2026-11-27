"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/cn";
import type { Locale } from "@/lib/i18n";
import { setLocale } from "@/lib/locale-action";
import { useLocale } from "@/components/locale-provider";
import KR from "country-flag-icons/react/3x2/KR";
import US from "country-flag-icons/react/3x2/US";

/** Flags from country-flag-icons (3:2 SVG), the set hackathons/wisp uses. */
const OPTIONS = [
  { locale: "en", label: "English", flag: US },
  { locale: "ko", label: "한국어", flag: KR },
] as const satisfies readonly { locale: Locale; label: string; flag: typeof US }[];

/** Flag-only language toggle under the rail links. Sets the `sc-lang` cookie and re-renders on the server. */
export function LangSwitch({ className }: { className?: string }) {
  const current = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const choose = (locale: Locale) => {
    if (locale === current) return;
    start(async () => {
      await setLocale(locale);
      router.refresh();
    });
  };
  return (
    <div role="group" aria-label="Language / 언어" data-testid="lang-switch" aria-busy={pending} className={cn("flex items-center gap-1.5 pl-3", className)}>
      {OPTIONS.map(({ locale, label, flag: Flag }) => {
        const on = locale === current;
        return (
          <button
            key={locale}
            type="button"
            lang={locale}
            aria-label={label}
            aria-pressed={on}
            title={label}
            onClick={() => choose(locale)}
            className={cn(
              "cursor-pointer border p-0.5 transition duration-200 ease-out active:scale-95",
              on ? "border-blue-stroke opacity-100" : "border-transparent opacity-55 grayscale hover:opacity-100 hover:grayscale-0",
            )}
          >
            <Flag aria-hidden className="block h-3.5 w-auto shadow-sm ring-1 ring-ink/10" />
          </button>
        );
      })}
    </div>
  );
}

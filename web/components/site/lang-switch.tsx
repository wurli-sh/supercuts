"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { localizedPath, unlocalizedPath, type Locale } from "@/lib/i18n";
import { useLocale } from "@/components/locale-provider";
import KR from "country-flag-icons/react/3x2/KR";
import US from "country-flag-icons/react/3x2/US";

const OPTIONS = [
  { locale: "en", label: "English", flag: US },
  { locale: "ko", label: "한국어", flag: KR },
] as const satisfies readonly { locale: Locale; label: string; flag: typeof US }[];

export function LangSwitch() {
  const current = useLocale();
  const path = unlocalizedPath(usePathname());
  const query = useSearchParams().toString();

  return (
    <div role="group" aria-label="Language / 언어" data-testid="lang-switch" className="flex items-center gap-1.5 pl-2">
      {OPTIONS.map(({ locale, label, flag: Flag }) => {
        const on = locale === current;
        const href = localizedPath(path, locale) + (query ? `?${query}` : "");
        return (
          <a
            key={locale}
            href={href}
            hrefLang={locale}
            lang={locale}
            aria-label={label}
            aria-current={on ? "page" : undefined}
            title={label}
            className={cn(
              "inline-flex size-8 items-center justify-center border transition-[border-color,opacity,filter,scale] duration-150 ease-out motion-safe:active:scale-97",
              on ? "border-blue-stroke" : "border-transparent opacity-55 grayscale hover:opacity-100 hover:grayscale-0",
            )}
          >
            <Flag aria-hidden style={{ width: 21, height: 14 }} className="block shadow-sm ring-1 ring-ink/10" />
          </a>
        );
      })}
    </div>
  );
}

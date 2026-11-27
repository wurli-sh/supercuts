"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { cn } from "@/lib/cn";
import type { Locale } from "@/lib/i18n";
import { setLocale } from "@/lib/locale-action";
import { useLocale } from "@/components/locale-provider";

/** United States flag on a 3:2 box (matches the Korean flag's box so both chips are the same size). */
function UsFlag() {
  const stripe = 24 / 13;
  return (
    <svg viewBox="0 0 36 24" width={21} height={14} aria-hidden className="block">
      <rect width="36" height="24" fill="#fff" />
      {Array.from({ length: 7 }, (_, i) => (
        <rect key={i} y={i * 2 * stripe} width="36" height={stripe} fill="#b22234" />
      ))}
      <rect width="14.4" height={7 * stripe} fill="#3c3b6e" />
      {Array.from({ length: 12 }, (_, i) => (
        <circle key={i} cx={2 + (i % 4) * 3.4} cy={2 + Math.floor(i / 4) * 4.2} r="0.75" fill="#fff" />
      ))}
    </svg>
  );
}

/** One trigram: three bars stacked along its direction from the centre; `broken` lists which bars have a gap. */
function Trigram({ angle, broken }: { angle: number; broken: [boolean, boolean, boolean] }) {
  return (
    <g transform={`translate(18 12) rotate(${angle}) translate(0 -9.6)`} fill="#000">
      {broken.map((b, i) =>
        b ? (
          <g key={i}>
            <rect x="-3" y={-2.25 + i * 1.75} width="2.6" height="1.1" />
            <rect x="0.4" y={-2.25 + i * 1.75} width="2.6" height="1.1" />
          </g>
        ) : (
          <rect key={i} x="-3" y={-2.25 + i * 1.75} width="6" height="1.1" />
        ),
      )}
    </g>
  );
}

/** South Korean flag (Taegukgi): the taegeuk tilted along the diagonal and the four trigrams, simplified for 14px. */
function KrFlag() {
  return (
    <svg viewBox="0 0 36 24" width={21} height={14} aria-hidden className="block">
      <rect width="36" height="24" fill="#fff" />
      <g transform="rotate(33.69 18 12)">
        <path d="M12 12a6 6 0 0 1 12 0a3 3 0 0 1-6 0a3 3 0 0 0-6 0Z" fill="#cd2e3a" />
        <path d="M12 12a6 6 0 0 0 12 0a3 3 0 0 0-6 0a3 3 0 0 1-6 0Z" fill="#0047a0" />
      </g>
      <Trigram angle={-56.31} broken={[false, false, false]} />
      <Trigram angle={56.31} broken={[true, false, true]} />
      <Trigram angle={-123.69} broken={[false, true, false]} />
      <Trigram angle={123.69} broken={[true, true, true]} />
    </svg>
  );
}

const OPTIONS: readonly { locale: Locale; label: string; flag: () => React.JSX.Element }[] = [
  { locale: "en", label: "English", flag: UsFlag },
  { locale: "ko", label: "한국어", flag: KrFlag },
];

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
            <Flag />
          </button>
        );
      })}
    </div>
  );
}

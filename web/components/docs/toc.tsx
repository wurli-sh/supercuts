"use client";

import { useT } from "@/components/locale-provider";

import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/cn";

type Item = { id: string; label: string };

/** The section whose heading last crossed the top third of the viewport; the last one once the page bottoms out. */
function useActive(ids: readonly string[]): string {
  const [active, setActive] = useState(ids[0]);
  useEffect(() => {
    const onScroll = () => {
      const line = window.innerHeight / 3;
      let current = ids[0];
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) current = ids.at(-1)!;
      setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [ids]);
  return active;
}

/** Minimal right-hand table of contents: a hairline track with a blue bar beside the current section. */
export function Toc({ items }: { items: readonly Item[] }) {
  const t = useT();
  const ids = useMemo(() => items.map((i) => i.id), [items]);
  const active = useActive(ids);
  return (
    <nav aria-label={t({ en: "On this page", ko: "이 페이지에서" })} className="sticky top-20 grid gap-3" data-testid="docs-toc">
      <ul role="list" className="grid border-l border-line">
        {items.map((s) => {
          const on = s.id === active;
          return (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                aria-current={on ? "location" : undefined}
                className={cn(
                  "-ml-px block border-l-2 py-1 pl-3 text-xs transition-colors duration-200 ease-out",
                  on ? "border-blue text-ink" : "border-transparent text-ink-faint hover:text-ink",
                )}
              >
                {s.label}
              </a>
            </li>
          );
        })}
      </ul>
      <a href="/llms.txt" className="pl-3 font-mono text-micro text-ink-faint transition-colors duration-200 ease-out hover:text-ink">
        llms.txt
      </a>
    </nav>
  );
}

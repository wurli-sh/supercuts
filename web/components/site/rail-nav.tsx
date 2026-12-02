"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { localizedPath, unlocalizedPath } from "@/lib/i18n";
import { CONNECT_LINKS, NAV_LINKS, SIDEBAR_CONNECT_LINKS } from "@/lib/site";
import { Wordmark } from "./mark";
import { LangSwitch } from "./lang-switch";
import { useLocale, useT } from "@/components/locale-provider";

type LinkId = (typeof NAV_LINKS)[number]["id"];
type ConnectLink = (typeof CONNECT_LINKS)[number];

/** The landing section currently in the middle of the viewport. */
function useActiveSection(enabled: boolean): LinkId | null {
  const [active, setActive] = useState<LinkId | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const els = NAV_LINKS.map((l) => document.getElementById(l.id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id as LinkId);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [enabled]);
  return enabled ? (active ?? "top") : null;
}

function Links({ active, connectLinks, onNavigate }: { active: LinkId | null; connectLinks: readonly ConnectLink[]; onNavigate?: () => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <>
      <ul role="list" className="grid gap-0.5">
        {NAV_LINKS.map((l) => (
          <li key={l.id}>
            <Link
              href={localizedPath(l.href, locale) as Route}
              prefetch={l.id === "explorer" ? active !== "explorer" : undefined}
              onClick={onNavigate}
              aria-current={active === l.id ? (l.id === "explorer" || l.id === "docs" ? "page" : "location") : undefined}
              className={cn("group flex items-center gap-2 py-1 text-sm transition-colors duration-200 ease-out", active === l.id ? "text-ink" : "text-ink-faint hover:text-ink")}
            >
              <span className={cn("size-1 transition-colors duration-200", active === l.id ? "bg-blue" : "bg-transparent")} aria-hidden />
              {t(l.label)}
            </Link>
          </li>
        ))}
      </ul>
      <ul role="list" className="grid gap-0.5">
        {connectLinks.map((link) => {
          const external = link.href.startsWith("https:");
          return (
            <li key={link.href}>
              <a href={link.href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined} onClick={onNavigate} className="flex items-center gap-2 py-1 text-sm text-ink-faint transition-colors duration-200 ease-out hover:text-ink">
                <span className="size-1" aria-hidden />
                {t(link.label)} {external && <ArrowUpRight aria-hidden className="size-4 shrink-0" />}
              </a>
            </li>
          );
        })}
      </ul>
      <LangSwitch />
    </>
  );
}

/** Left rail on wide screens and a top bar with a menu below 1024px. */
export function RailNav() {
  const t = useT();
  const locale = useLocale();
  const pathname = usePathname();
  const path = unlocalizedPath(pathname);
  const home = localizedPath("/", locale) as Route;
  const section = useActiveSection(path === "/");
  const active: LinkId | null = path === "/explorer" ? "explorer" : path === "/docs" ? "docs" : section;
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [openedOn, setOpenedOn] = useState(pathname);
  // Close the sheet when the route changes (including browser back).
  if (open && openedOn !== pathname) setOpen(false);
  if (openedOn !== pathname) setOpenedOn(pathname);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !menuButton.current?.getClientRects().length) return;
      setOpen(false);
      menuButton.current.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <nav aria-label={t({ en: "Site", ko: "사이트" })} data-testid="rail-nav" className="fixed inset-y-0 left-0 z-40 hidden w-56 flex-col overflow-y-auto px-10 py-14 lg:flex">
        <div className="grid gap-8">
          <Link href={home} aria-label={t({ en: "Supercuts home", ko: "Supercuts 홈" })}>
            <Wordmark />
          </Link>
          <div className="grid gap-6">
            <Links active={active} connectLinks={SIDEBAR_CONNECT_LINKS} />
          </div>
        </div>
      </nav>

      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-rule bg-bg/90 px-5 backdrop-blur lg:hidden">
        <Link href={home} aria-label={t({ en: "Supercuts home", ko: "Supercuts 홈" })}>
          <Wordmark />
        </Link>
        <button
          ref={menuButton}
          type="button"
          aria-expanded={open}
          aria-controls="mobile-nav"
          onClick={() => setOpen((o) => !o)}
          data-testid="menu-button"
          className="inline-flex min-h-10 items-center border border-line px-3 font-mono text-xs tracking-wider text-ink transition-[scale] duration-150 ease-out motion-safe:active:scale-97"
        >
          {open ? t({ en: "Close", ko: "닫기" }) : t({ en: "Menu", ko: "메뉴" })}
        </button>
        <nav
          id="mobile-nav"
          aria-label={t({ en: "Site", ko: "사이트" })}
          hidden={!open}
          className="absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] overflow-y-auto overscroll-contain border-b border-rule bg-bg px-5 py-6 shadow-card"
        >
          <div className="grid gap-6">
            <Links active={active} connectLinks={CONNECT_LINKS} onNavigate={() => setOpen(false)} />
          </div>
        </nav>
      </header>
    </>
  );
}

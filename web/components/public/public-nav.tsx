"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { EASE, navSpring } from "@/lib/motion";
import { DOCS_URL, GITHUB_URL, NAV_LINKS } from "@/lib/site";

type LinkId = (typeof NAV_LINKS)[number]["id"];

/** The landing section currently under the nav, for the active pill. */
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
  return enabled ? active : null;
}

/** wotta's island nav: a floating charcoal pill with a sliding active pill. */
export function PublicNav() {
  const pathname = usePathname();
  const reduce = useReducedMotion();
  const onLanding = pathname === "/";
  const section = useActiveSection(onLanding);
  const active: LinkId | null = pathname.startsWith("/explorer") ? "explorer" : section;
  const [open, setOpen] = useState(false);

  return (
    <header className="pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center px-4">
      <div className="radius-control pointer-events-auto relative grid w-full max-w-3xl grid-cols-[1fr_auto] items-center bg-nav px-3 py-2.5 text-nav-foreground shadow-md shadow-primary/10 md:grid-cols-[1fr_auto_1fr] md:px-4">
        <Link
          href="/"
          className="radius-control justify-self-start px-3 py-1.5 text-base font-semibold tracking-tight outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-nav"
        >
          Supercuts
        </Link>

        <LayoutGroup id="site-nav">
          <nav className="hidden items-center gap-0.5 md:flex" aria-label="Site">
            {NAV_LINKS.map((l) => (
              <Link
                key={l.id}
                href={l.href as Route}
                aria-current={active === l.id ? "true" : undefined}
                className={cn(
                  "radius-control relative px-3.5 py-1.5 text-sm font-medium outline-none transition-colors duration-100 focus-visible:z-10 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-nav",
                  active === l.id ? "text-nav-foreground" : "text-nav-foreground/75 hover:bg-nav-hover hover:text-nav-foreground",
                )}
              >
                {active === l.id ? (
                  <motion.span layoutId="nav-pill" initial={false} transition={reduce ? { duration: 0 } : navSpring} className="radius-control absolute inset-0 bg-nav-active" />
                ) : null}
                <span className="relative z-10">{l.label}</span>
              </Link>
            ))}
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="radius-control inline-flex items-center gap-1 px-3.5 py-1.5 text-sm font-medium text-nav-foreground/75 outline-none transition-colors duration-100 hover:bg-nav-hover hover:text-nav-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-nav"
            >
              GitHub
              <ArrowUpRight className="size-3.5" aria-hidden />
            </a>
          </nav>
        </LayoutGroup>

        <div className="flex items-center gap-1 justify-self-end">
          <span className="hidden sm:inline-flex">
            <ButtonLink href={DOCS_URL} size="sm">
              Read the docs
            </ButtonLink>
          </span>
          <button
            type="button"
            className="radius-control inline-flex size-10 items-center justify-center text-nav-foreground outline-none hover:bg-nav-hover focus-visible:ring-2 focus-visible:ring-ring md:hidden"
            aria-expanded={open}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
          </button>
        </div>

        <AnimatePresence>
          {open ? (
            <motion.nav
              key="sheet"
              aria-label="Site, mobile"
              initial={reduce ? false : { opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.2, ease: EASE }}
              className="absolute inset-x-0 top-[calc(100%+8px)] grid gap-1 rounded-large bg-nav p-2 shadow-card md:hidden"
            >
              {NAV_LINKS.map((l) => (
                <Link key={l.id} href={l.href as Route} onClick={() => setOpen(false)} className="radius-control flex min-h-11 items-center px-4 text-sm font-medium text-nav-foreground hover:bg-nav-hover">
                  {l.label}
                </Link>
              ))}
              <a href={GITHUB_URL} target="_blank" rel="noreferrer" className="radius-control flex min-h-11 items-center gap-1 px-4 text-sm font-medium text-nav-foreground hover:bg-nav-hover">
                GitHub
                <ArrowUpRight className="size-3.5" aria-hidden />
              </a>
              <ButtonLink href={DOCS_URL} className="w-full">
                Read the docs
              </ButtonLink>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </div>
    </header>
  );
}

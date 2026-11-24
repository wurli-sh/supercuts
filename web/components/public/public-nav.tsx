"use client";

import Link from "next/link";
import { useState } from "react";
import { Close, Menu } from "../icons";
import { BrandMark } from "./brand-mark";
import { DOCS_URL, GITHUB_URL, NAV_LINKS } from "@/lib/site";
import styles from "./public.module.css";

/** The floating bar from roof: a solid surface, so it never prints over the page. */
export function PublicNav() {
  const [open, setOpen] = useState(false);
  return (
    <header className={styles.navWrap}>
      <div className={styles.nav}>
        <Link href="/" className={styles.wordmark} aria-label="Supercuts home">
          <BrandMark />
        </Link>
        <nav className={styles.navLinks} aria-label="Site">
          {NAV_LINKS.map((l) => (
            <Link key={l.href} href={l.href}>
              {l.label}
            </Link>
          ))}
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>
        <div className={styles.navRight}>
          <a href={DOCS_URL} className={`btn btn-sm ${styles.launch}`} target="_blank" rel="noreferrer">
            Read the docs
          </a>
          <button type="button" className={styles.menu} aria-expanded={open} aria-label={open ? "Close menu" : "Open menu"} onClick={() => setOpen((o) => !o)}>
            {open ? <Close size={22} /> : <Menu size={22} />}
          </button>
        </div>
        {open ? (
          <nav className={styles.sheet} aria-label="Site, mobile">
            {NAV_LINKS.map((l) => (
              <Link key={l.href} href={l.href} onClick={() => setOpen(false)}>
                {l.label}
              </Link>
            ))}
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              GitHub
            </a>
            <a href={DOCS_URL} className="btn btn-primary btn-block" target="_blank" rel="noreferrer">
              Read the docs
            </a>
          </nav>
        ) : null}
      </div>
    </header>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";
import { PublicNav } from "./public-nav";
import { BrandMark } from "./brand-mark";
import { DOCS_URL, GITHUB_URL, LICENSE_URL } from "@/lib/site";
import styles from "./public.module.css";

/** `surface` pins the logo colours when the footer sits on a light block inside a dark page. */
export function PublicFooter({ surface }: { surface?: "light" } = {}) {
  return (
    <footer className={styles.footer}>
      <div className={styles.frame}>
        <div className={styles.disclosure}>
          <p>
            Experimental and unaudited. The circuits, contracts and hackathon trusted setup have not been reviewed by a third party. Deposits and withdrawals are visible on the public chain, and
            timing can give clues when few agents are trading.
          </p>
          <p className={styles.runsOn}>Built for the HSK Chain Horizon Hackathon, Seoul.</p>
        </div>
        <div className={styles.footerGrid}>
          <div className={styles.footerBrand}>
            <Link href="/" className={styles.wordmark} aria-label="Supercuts home">
              <BrandMark surface={surface} />
            </Link>
            <p>Private deals between agents. Negotiated in an encrypted channel, settled privately on HashKey Chain.</p>
          </div>
          <nav aria-label="Product">
            <h2>Product</h2>
            <Link href="/#how">How it works</Link>
            <Link href="/#privacy">Privacy</Link>
            <Link href="/explorer">Explorer</Link>
          </nav>
          <nav aria-label="Build">
            <h2>Build</h2>
            <Link href="/#developers">Developers</Link>
            <a href={DOCS_URL}>Docs</a>
            <a href={GITHUB_URL}>GitHub</a>
          </nav>
          <nav aria-label="More">
            <h2>More</h2>
            <Link href="/#verify">Verify it</Link>
            <a href={LICENSE_URL}>License (Apache-2.0)</a>
          </nav>
        </div>
      </div>
      <div className={styles.ghost} aria-hidden="true">
        <BrandMark surface={surface} className={styles.ghostMark} />
      </div>
    </footer>
  );
}

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <div data-theme="dark" className={styles.page}>
      <PublicNav />
      <main id="main" tabIndex={-1} className={styles.main}>
        {children}
      </main>
      <PublicFooter />
    </div>
  );
}

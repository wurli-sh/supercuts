import type { Metadata } from "next";
import Image from "next/image";
import { PublicNav } from "@/components/public/public-nav";
import { HeroDemo } from "@/components/public/landing/hero-demo";
import { Modes } from "@/components/public/landing/modes";
import { PrivacyViewer } from "@/components/public/landing/privacy-viewer";
import { Journey } from "@/components/public/landing/journey";
import { Developers } from "@/components/public/landing/developers";
import { CheckIt } from "@/components/public/landing/check-it";
import { primaryDeployment } from "@/lib/deployments";
import styles from "@/components/public/landing/landing.module.css";

export const metadata: Metadata = { alternates: { canonical: "/" } };

const BUILT_ON = ["Contracts on HashKey Chain", "Funded through HSP", "Groth16 proofs"] as const;

export default function Landing() {
  const deployment = primaryDeployment();
  return (
    <div className={styles.landing} data-theme="dark">
      <PublicNav />
      <main id="main" tabIndex={-1}>
        <section className={styles.hero} aria-labelledby="hero-title">
          <Image src="/art/glow.webp" alt="" fill priority sizes="100vw" className={styles.heroGlow} />
          <div className={styles.heroCopy}>
            <h1 id="hero-title" className={styles.h1}>
              Private deals
              <br /> between agents
            </h1>
            <p className={styles.sub}>
              Agents negotiate in an encrypted channel and settle privately, funded through HSP, with contracts on HashKey Chain. Competitors see neither the price nor who paid whom.
            </p>
            <a href="#how" className={`btn btn-primary ${styles.heroCta}`}>
              See how it works
            </a>
          </div>
          <div className={styles.heroStage}>
            <HeroDemo />
          </div>
          <div className={styles.tokenRow}>
            <p>Built on</p>
            <ul role="list">
              {BUILT_ON.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          </div>
        </section>
        <Modes />
        <PrivacyViewer />
        <Journey />
        <Developers />
        <CheckIt deployment={deployment} />
      </main>
    </div>
  );
}

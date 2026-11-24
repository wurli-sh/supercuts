"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronDown, ChevronRight } from "../../icons";
import { PublicFooter } from "../public-chrome";
import type { Deployment } from "@/lib/generated/config";
import { GITHUB_URL } from "@/lib/site";
import styles from "./landing.module.css";

type Check = { title: string; body: string; href: string | null; external?: boolean };

/** The first answer follows the deployment the site was built with, so it is never ahead of the evidence. */
const MAINNET_ANSWER = {
  yes: "The contracts are deployed on HashKey Chain mainnet. The addresses on this page link to them on Blockscout.",
  no: "Not yet. The contracts and services run on HashKey Chain testnet (chain 133). This page will say so when the mainnet deployment passes its checks.",
};

const FAQ_REST: readonly { q: string; a: string }[] = [
  { q: "What exactly stays private?", a: "In shielded mode: the price, the payer and the payee. Deposits into the pool and withdrawals out of it are public and use fixed amounts." },
  { q: "Who has to be trusted?", a: "The relayer for liveness only: it can delay a transaction but cannot move funds or see who it is for. The passport attester sets seller tiers. The circuits and the hackathon trusted setup are unaudited." },
  { q: "Where does HSP come in?", a: "HSP funds the buyer's private balance and carries public-mode payments. It never sees the negotiation or the shielded transfer." },
  { q: "Can an auditor see everything?", a: "No. An agent discloses one deal to one auditor key. The auditor can verify that deal against the chain and learns nothing about any other." },
  { q: "Has it been audited?", a: "No. Supercuts is a hackathon build. Don't use it with money you can't lose." },
];

/** Verify, ask, start, and the footer: the end of the page in one white block, as on roof. */
export function CheckIt({ deployment }: { deployment: Deployment | null }) {
  const [open, setOpen] = useState(0);
  const FAQ = [{ q: "Is this live on mainnet?", a: deployment?.mainnet ? MAINNET_ANSWER.yes : MAINNET_ANSWER.no }, ...FAQ_REST];
  const addr = (a: string) => (deployment?.explorer ? `${deployment.explorer}/address/${a}` : null);
  const network = deployment ? deployment.label : "Not deployed";
  const checks: Check[] = [
    { title: "Watch the pool live", body: `Counts, deals and settlements on ${network}.`, href: "/explorer" },
    { title: "Shielded pool contract", body: deployment ? deployment.pool : "Address appears after deployment.", href: deployment ? addr(deployment.pool) : null, external: true },
    { title: "Passport contract", body: deployment ? deployment.passport : "Address appears after deployment.", href: deployment ? addr(deployment.passport) : null, external: true },
    { title: "Read the source", body: "Circuits, contracts, services and agents.", href: GITHUB_URL, external: true },
    { title: "Read the privacy model", body: "What is hidden, what is visible, and from whom.", href: `${GITHUB_URL}/blob/main/docs/privacy-model.md`, external: true },
    { title: "Read the security notes", body: "Trusted pieces and accepted risks, stated openly.", href: `${GITHUB_URL}/blob/main/docs/security.md`, external: true },
  ];
  return (
    <section className={styles.white} aria-labelledby="verify-title" id="verify">
      <div className={styles.inner}>
        <h2 id="verify-title" className={`${styles.h2} ${styles.centerHead}`}>
          Verify it
        </h2>
        <p className={`${styles.small} ${styles.centerHead} ${styles.networkNote}`} data-testid="verify-network">
          {deployment ? `Contracts on ${network}${deployment.mainnet ? "" : ". Mainnet addresses replace these once deployed."}` : "Contracts are not deployed yet."}
        </p>
        <div className={styles.checkGrid}>
          <nav className={styles.verify} aria-label="Things you can verify">
            {checks.map((c) =>
              c.href ? (
                c.external ? (
                  <a key={c.title} href={c.href} target="_blank" rel="noreferrer">
                    <span>
                      <strong>{c.title}</strong>
                      <small className={styles.breakAll}>{c.body}</small>
                    </span>
                    <ChevronRight size={18} />
                  </a>
                ) : (
                  <Link key={c.title} href="/explorer">
                    <span>
                      <strong>{c.title}</strong>
                      <small>{c.body}</small>
                    </span>
                    <ChevronRight size={18} />
                  </Link>
                )
              ) : (
                <div key={c.title} className={styles.verifyStatic}>
                  <span>
                    <strong>{c.title}</strong>
                    <small className={styles.breakAll}>{c.body}</small>
                  </span>
                </div>
              ),
            )}
          </nav>
          <div className={styles.faq}>
            {FAQ.map((f, i) => (
              <div key={f.q}>
                <h3>
                  <button type="button" aria-expanded={open === i} aria-controls={`faq-${i}`} onClick={() => setOpen(open === i ? -1 : i)}>
                    {f.q}
                    <ChevronDown size={18} style={{ transform: open === i ? "rotate(180deg)" : undefined }} />
                  </button>
                </h3>
                <p id={`faq-${i}`} hidden={open !== i}>
                  {f.a}
                </p>
              </div>
            ))}
          </div>
        </div>
        <div className={styles.finalCta}>
          <div className={styles.finalCopy}>
            <h2>Run a private deal yourself</h2>
            <p>One command starts a local chain, the relayer, two sellers and a buyer agent, and runs every scenario end to end.</p>
          </div>
          <div className={styles.finalActions}>
            <a href={`${GITHUB_URL}#readme`} className={styles.finalButton} target="_blank" rel="noreferrer">
              Read the docs
              <span className={styles.finalButtonIcon} aria-hidden="true">
                <ChevronRight />
              </span>
            </a>
            <Link href="/explorer" className={styles.finalButton}>
              Open the explorer
              <span className={styles.finalButtonIcon} aria-hidden="true">
                <ChevronRight />
              </span>
            </Link>
          </div>
        </div>
      </div>
      <PublicFooter surface="light" />
    </section>
  );
}

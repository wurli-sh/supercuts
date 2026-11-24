"use client";

import { useState } from "react";
import { EyeToggle, Masked } from "./masked";
import styles from "./landing.module.css";

const PRICES = [5, 12, 37, 80] as const;

/** roof's two-card comparison, applied to the two payment modes of the same deal. */
export function Modes() {
  const [price, setPrice] = useState<(typeof PRICES)[number]>(37);
  const [hideShielded, setHideShielded] = useState(true);
  const [hidePublic, setHidePublic] = useState(false);
  return (
    <section className={styles.white} aria-labelledby="modes">
      <div className={styles.inner}>
        <div className={styles.ownHead}>
          <h2 id="modes" className={styles.h2}>
            Two ways to pay
          </h2>
          <p className={styles.lead}>Shielded is the default. Public is there when a deal should be on the record. Pick a price and see what each one puts on chain.</p>
        </div>

        <div className={styles.pickRow} role="group" aria-label="Pick a deal price">
          {PRICES.map((p) => (
            <button key={p} type="button" aria-pressed={price === p} onClick={() => setPrice(p)}>
              {`${p} USDC`}
            </button>
          ))}
        </div>

        <div className={styles.compare}>
          <article className={styles.compareCard} data-testid="mode-shielded">
            <h3 className={styles.cardHead}>
              Shielded
              <EyeToggle hidden={hideShielded} onToggle={() => setHideShielded((h) => !h)} label="the price as a competitor sees it" />
            </h3>
            <p className={styles.compareValue}>
              <Masked hidden={hideShielded}>{`${price} USDC`}</Masked>
            </p>
            <p className={styles.small}>{hideShielded ? "What a competitor sees on chain" : "What the two agents agreed"}</p>
            <ul role="list">
              <li>Hidden: the price, the payer and the payee</li>
              <li>Visible: a note commitment and a spent-note nullifier</li>
              <li>Paid from a private balance funded in fixed amounts</li>
            </ul>
          </article>
          <article className={styles.compareCard} data-testid="mode-public">
            <h3 className={styles.cardHead}>
              Public
              <EyeToggle hidden={hidePublic} onToggle={() => setHidePublic((h) => !h)} label="the public price" />
            </h3>
            <p className={styles.compareValue}>
              <Masked hidden={hidePublic}>{`${price} USDC`}</Masked>
            </p>
            <p className={styles.small}>Anyone can read this on the passport contract</p>
            <ul role="list">
              <li>Visible: payer, payee, amount and the deal commitment</li>
              <li>A plain token transfer, recorded as a public settlement</li>
              <li>Useful for receipts that others must check</li>
            </ul>
          </article>
        </div>
        <p className={styles.small}>Example price. In both modes the negotiation itself stays in the encrypted channel between the two agents.</p>
      </div>
    </section>
  );
}

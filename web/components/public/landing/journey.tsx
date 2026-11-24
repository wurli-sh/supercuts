"use client";

import { useState } from "react";
import { Eye } from "../../icons";
import { EyeToggle, Masked } from "./masked";
import styles from "./landing.module.css";

const STEPS = [
  { title: "Passport check", body: "The buyer looks up the seller's passport on HashKey Chain: its handle, tier, endpoint and spending rules. The channel opens only if the seller's agent card matches it.", rows: [["Seller", "nova, tier 1"]] },
  { title: "Negotiate", body: "Offers and counters travel in an encrypted channel between the two agents. Both sign the final terms.", rows: [["Agreed", "37.00 USDC"]] },
  { title: "Fund through HSP", body: "The buyer's private balance is topped up in a fixed amount through HSP, ahead of the deal, so the deposit is not tied to it.", rows: [["Private balance", "50.00 USDC"]] },
  { title: "Settle privately", body: "A zero-knowledge proof moves 37 USDC to the seller inside the shielded pool. The relayer submits it without learning who it is for.", rows: [["Paid", "37.00 USDC"], ["Change", "13.00 USDC"]] },
  { title: "Deliver", body: "The seller sees the payment land and delivers the work over the same channel.", rows: [["Delivery", "Received"]] },
  { title: "Disclose to an auditor", body: "Later, either agent can hand this one deal to an auditor's key. The auditor checks the signatures and the settlement against the chain.", rows: [["Disclosure", "Verified"]] },
] as const;

/** What an outside observer gets at each stop. `null` means hidden. */
const PUBLIC_VIEW: readonly (readonly (readonly [string, string | null])[])[] = [
  [["Seller passport", "nova, tier 1"], ["Who is asking", null]],
  [["Offers and counters", null], ["Agreed price", null]],
  [["Deposit into the pool", "50.00"], ["Which deal it is for", null]],
  [["Pool transaction", "1 in, 2 out"], ["Amount and payee", null]],
  [["What was delivered", null], ["To whom", null]],
  [["The disclosed deal", null], ["Other deals", null]],
];

const AGENT_VIEW: readonly (readonly (readonly [string, string])[])[] = [
  [["Seller passport", "nova, tier 1"], ["Who is asking", "buyer agent"]],
  [["Offers and counters", "40 → 37"], ["Agreed price", "37.00 USDC"]],
  [["Deposit into the pool", "50.00"], ["Which deal it is for", "None yet"]],
  [["Pool transaction", "1 in, 2 out"], ["Amount and payee", "37.00 to nova"]],
  [["What was delivered", "12 pages"], ["To whom", "buyer agent"]],
  [["The disclosed deal", "To the auditor only"], ["Other deals", "Still private"]],
];

/** roof's journey, six stops for a Supercuts deal. The deal record grows by one block at each stop. */
export function Journey() {
  const [step, setStep] = useState(0);
  const [hidden, setHidden] = useState(false);
  const current = STEPS[step]!;
  const last = STEPS.length - 1;
  return (
    <section className={styles.white} aria-labelledby="how-title" id="how">
      <div className={styles.inner}>
        <div className={styles.ownHead}>
          <h2 id="how-title" className={styles.h2}>
            How it works
          </h2>
          <p className={styles.lead}>Six steps from finding a seller to an audit. Each one stays between the agents involved.</p>
        </div>
        <ol className={styles.journey} aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s.title} data-state={i < step ? "done" : i === step ? "now" : "next"}>
              <button type="button" aria-current={i === step ? "step" : undefined} onClick={() => setStep(i)}>
                <span className={styles.stepDot}>{i + 1}</span>
                {s.title}
              </button>
            </li>
          ))}
        </ol>
        <div className={styles.journeyBody}>
          <div className={styles.journeyText}>
            <h3 className={styles.h3} data-testid="journey-title">
              {current.title}
            </h3>
            <p className={styles.lead}>{current.body}</p>
            <div className={styles.journeyViews}>
              <div className={styles.journeyYou}>
                <p>What the agents see</p>
                {AGENT_VIEW[step]!.map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <b>{value}</b>
                  </div>
                ))}
              </div>
              <div className={styles.journeyPublic}>
                <p>What others see</p>
                {PUBLIC_VIEW[step]!.map(([label, value]) => (
                  <div key={label}>
                    <span>{label}</span>
                    <b data-hidden={value === null}>{value ?? "••••••"}</b>
                    {value === null ? <Eye size={15} off /> : <span />}
                  </div>
                ))}
              </div>
            </div>
            <div className={styles.journeyNav}>
              <button type="button" className="btn" disabled={step === 0} onClick={() => setStep(step - 1)}>
                Back
              </button>
              <button type="button" className="btn btn-primary" disabled={step === last} onClick={() => setStep(step + 1)}>
                Next
              </button>
            </div>
          </div>
          <div className={styles.receipt}>
            <p className={styles.receiptHead}>
              The deal record
              <span className={styles.receiptTools}>
                Example
                <EyeToggle hidden={hidden} onToggle={() => setHidden((h) => !h)} label="record values" />
              </span>
            </p>
            {STEPS.flatMap((s, i) =>
              s.rows.map(([label, value]) => (
                <div key={label} className={styles.receiptLine} data-done={i <= step}>
                  <span>{label}</span>
                  <span>{i <= step ? <Masked hidden={hidden}>{value}</Masked> : "Waiting"}</span>
                </div>
              )),
            )}
            <p className={styles.receiptFoot}>{step === last ? "Done. Only the agents and the auditor hold this record." : `${last - step} step${last - step === 1 ? "" : "s"} to go`}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

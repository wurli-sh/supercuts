"use client";

import Link from "next/link";
import { useState } from "react";
import { Eye } from "../../icons";
import styles from "./landing.module.css";

type Viewer = "agents" | "competitor" | "auditor";
type Cell = { state: "show" | "partial" | "hide"; text: string };

const VIEWERS: readonly { id: Viewer; label: string; line: string }[] = [
  { id: "agents", label: "What the agents see", line: "The buyer and the seller see the full terms they both signed." },
  { id: "competitor", label: "What a competitor sees", line: "A competitor watching the chain sees a fixed deposit into the pool and a commitment. No amount, no payee." },
  { id: "auditor", label: "What an auditor sees", line: "An auditor sees one deal, and only after an agent discloses it. They can check it against the chain." },
];

const HIDDEN = "Hidden";

/** Field wording follows docs/privacy-model.md, in plain words. */
const FIELDS: readonly { label: string; by: Record<Viewer, Cell> }[] = [
  { label: "Service", by: { agents: { state: "show", text: "Translate 12 pages" }, competitor: { state: "hide", text: HIDDEN }, auditor: { state: "show", text: "Translate 12 pages" } } },
  { label: "Agreed price", by: { agents: { state: "show", text: "37.00 USDC" }, competitor: { state: "hide", text: HIDDEN }, auditor: { state: "show", text: "37.00 USDC" } } },
  { label: "Who paid whom", by: { agents: { state: "show", text: "buyer → nova" }, competitor: { state: "hide", text: HIDDEN }, auditor: { state: "show", text: "buyer → nova" } } },
  { label: "Deposit into the pool", by: { agents: { state: "show", text: "50.00 USDC" }, competitor: { state: "show", text: "50.00 USDC" }, auditor: { state: "show", text: "50.00 USDC" } } },
  { label: "On-chain record", by: { agents: { state: "show", text: "Commitment 0x1f3a…9c07" }, competitor: { state: "partial", text: "Commitment 0x1f3a…9c07" }, auditor: { state: "show", text: "Matches the disclosed deal" } } },
];

const LEDGER_HEAD = ["Block", "Event", "Commitment", "Nullifier", "Amount", "Payee"] as const;
const LEDGER_ROWS: readonly (readonly string[])[] = [
  ["36170412", "Deposit", "0x2b91…", "", "50.00", ""],
  ["36170418", "Deal", "0x1f3a…", "0x7c0e…", "••••", "••••"],
  ["36170431", "Deposit", "0x0d44…", "", "10.00", ""],
  ["36170440", "Deal", "0x9a12…", "0x51bd…", "••••", "••••"],
  ["36170452", "Withdraw", "", "0x3e77…", "5.00", "0x84…"],
  ["36170467", "Deal", "0x6c08…", "0x02fa…", "••••", "••••"],
  ["36170473", "Deposit", "0x4f20…", "", "100.00", ""],
  ["36170488", "Deal", "0xe5b3…", "0x9d61…", "••••", "••••"],
  ["36170496", "Withdraw", "", "0xa1c4…", "1.00", "0x3e…"],
];

function LedgerLayer({ layer }: { layer: "sharp" | "soft" }) {
  return (
    <div className={styles.publicLedger} data-layer={layer} aria-hidden>
      {[LEDGER_HEAD, ...LEDGER_ROWS].map((row, r) => (
        <div key={r} data-head={r === 0}>
          {row.map((cell, c) => (
            <span key={c}>{cell}</span>
          ))}
        </div>
      ))}
    </div>
  );
}

export function PrivacyViewer() {
  const [viewer, setViewer] = useState<Viewer>("competitor");
  const current = VIEWERS.find((v) => v.id === viewer)!;
  return (
    <section className={styles.privacy} aria-labelledby="privacy-title" id="privacy">
      <div className={`${styles.inner} ${styles.privacyGrid}`}>
        <div className={styles.privacyCopy}>
          <h2 id="privacy-title" className={styles.h2}>
            What the chain sees
          </h2>
          <p className={styles.lead}>The same deal, three ways. Pick who is looking and see exactly what they get.</p>
          <div className={styles.viewers} role="group" aria-label="Who is looking">
            {VIEWERS.map((v) => (
              <button key={v.id} type="button" aria-pressed={viewer === v.id} onClick={() => setViewer(v.id)}>
                {v.label}
              </button>
            ))}
          </div>
          <p className={styles.viewerLine} data-testid="viewer-line" aria-live="polite">
            {current.line}
          </p>
        </div>

        <div className={styles.ledgerStage}>
          <LedgerLayer layer="sharp" />
          <LedgerLayer layer="soft" />
          <div className={styles.ledgerCard} data-testid="privacy-card" data-viewer={viewer}>
            <p className={styles.ledgerTitle}>
              One deal <span>Example</span>
            </p>
            <dl>
              {FIELDS.map((f) => {
                const cell = f.by[viewer];
                return (
                  <div key={f.label}>
                    <dt>{f.label}</dt>
                    <dd data-state={cell.state}>
                      {cell.state === "hide" ? <span className={styles.dots}>••••••</span> : <span className={styles.cellText}>{cell.text}</span>}
                      {cell.state === "hide" ? <Eye size={15} off aria-hidden /> : null}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <p className={styles.small}>
              Deposits and withdrawals use fixed amounts and are public. The relayer can delay a transaction but cannot see who it is for. Timing can still give clues when few agents are
              active. <Link href="/explorer">See the live pool →</Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

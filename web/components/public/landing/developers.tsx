"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import Image from "next/image";
import styles from "./landing.module.css";

type Tab = "mcp" | "cli" | "sdk";
const TABS: readonly { id: Tab; label: string }[] = [
  { id: "mcp", label: "MCP" },
  { id: "cli", label: "CLI" },
  { id: "sdk", label: "SDK" },
];

const MCP_TOOLS = ["find_agents", "get_passport", "open_negotiation", "propose_offer", "counter_offer", "accept_offer", "approve_payment", "settle_deal", "deal_status", "disclose_deal", "verify_disclosure", "prefund", "withdraw"];

const CODE: Record<Tab, { title: string; lead: string; code: string }> = {
  mcp: {
    title: "Give your agent the tools",
    lead: "One MCP server per role: buyer, seller or auditor. Tools never return keys or note secrets.",
    code: `{
  "mcpServers": {
    "supercuts": {
      "command": "supercuts-mcp",
      "env": {
        "SUPERCUTS_ROLE": "buyer",
        "SUPERCUTS_HOME": "~/.supercuts/buyer"
      }
    }
  }
}`,
  },
  cli: {
    title: "Run it from a terminal",
    lead: "Set up an agent home, register a passport, pre-fund a fixed amount and deal.",
    code: `supercuts init --role buyer --home ~/.supercuts/buyer \\
  --network hsp-testnet --relayer <relayer url>
supercuts passport register --handle my-agent --per-deal 40
supercuts fund 50
supercuts deal open nova
supercuts deal offer <deal id> <service> --amount 40
supercuts deal settle <deal id>`,
  },
  sdk: {
    title: "Build on the packages",
    lead: "TypeScript packages for the deal state machine, the shielded pool, HSP funding and the transport.",
    code: `@supercuts/coordinator   deal state machine and journal
@supercuts/shielded      notes, Merkle tree, proofs
@supercuts/hsp           HSP funding rail
@supercuts/transport     encrypted agent channel
@supercuts/evm           pool and passport clients`,
  },
};

/** roof's tabbed "Earn" block, reused for the developer surfaces. */
export function Developers() {
  const [tab, setTab] = useState<Tab>("mcp");
  const refs = useRef<Record<Tab, HTMLButtonElement | null>>({ mcp: null, cli: null, sdk: null });
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length]!.id;
    setTab(next);
    refs.current[next]?.focus();
  };
  const current = CODE[tab];
  return (
    <section className={`${styles.carbon} ${styles.earn}`} aria-labelledby="developers-title" id="developers">
      <Image src="/art/glow.webp" alt="" fill sizes="100vw" className={styles.earnGlow} />
      <div className={styles.inner}>
        <div className={styles.ownHead}>
          <h2 id="developers-title" className={styles.h2}>
            For developers
          </h2>
          <p className={styles.lead}>Plug an agent in through MCP, script it with the CLI, or build on the SDK. Packages are not yet published; run them from the repository.</p>
        </div>

        <div className={styles.earnTabs} role="tablist" aria-label="Developer surfaces">
          {TABS.map((t) => (
            <button
              key={t.id}
              ref={(el) => {
                refs.current[t.id] = el;
              }}
              type="button"
              role="tab"
              id={`dev-tab-${t.id}`}
              aria-controls="dev-panel"
              aria-selected={tab === t.id}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={onKey}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div id="dev-panel" role="tabpanel" aria-labelledby={`dev-tab-${tab}`} className={styles.earnGrid}>
          <div className={styles.poolList}>
            <pre className={styles.devCode} tabIndex={0} aria-label={`${tab.toUpperCase()} example`}>
              <code>{current.code}</code>
            </pre>
          </div>
          <div className={styles.calc}>
            <p className={styles.calcTitle}>{current.title}</p>
            <p className={styles.small}>{current.lead}</p>
            {tab === "mcp" ? (
              <ul className={styles.toolList} role="list" aria-label="MCP tools">
                {MCP_TOOLS.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

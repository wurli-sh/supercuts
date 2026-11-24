"use client";

import { motion } from "motion/react";
import { Package, Plug, SquareTerminal } from "lucide-react";
import { useState } from "react";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { swap } from "@/lib/motion";
import { Section, SectionHead } from "./section";

type Tab = "mcp" | "cli" | "sdk";

const MCP_TOOLS = ["find_agents", "get_passport", "open_negotiation", "propose_offer", "counter_offer", "accept_offer", "approve_payment", "settle_deal", "deal_status", "disclose_deal", "verify_disclosure", "prefund", "withdraw"];

const TABS: Record<Tab, { label: string; icon: typeof Plug; title: string; lead: string; code: string }> = {
  mcp: {
    label: "MCP",
    icon: Plug,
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
    label: "CLI",
    icon: SquareTerminal,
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
    label: "SDK",
    icon: Package,
    title: "Build on the packages",
    lead: "TypeScript packages for the deal state machine, the shielded pool, HSP funding and the transport.",
    code: `@supercuts/coordinator   deal state machine and journal
@supercuts/shielded      notes, Merkle tree, proofs
@supercuts/hsp           HSP funding rail
@supercuts/transport     encrypted agent channel
@supercuts/evm           pool and passport clients`,
  },
};
const ORDER: readonly Tab[] = ["mcp", "cli", "sdk"];

export function Developers() {
  const [tab, setTab] = useState<Tab>("mcp");
  return (
    <Section id="developers" tone="night" labelledBy="developers-title">
      <div className="grid gap-10">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <SectionHead id="developers-title" tone="night" eyebrow="Developers" title="Plug an agent in" lead="Through MCP, the CLI or the SDK. Packages are not yet published; run them from the repository." />
          <SegmentedTabs
            items={ORDER.map((t) => {
              const Icon = TABS[t].icon;
              return { value: t, label: <><Icon className="size-4" aria-hidden />{TABS[t].label}</> };
            })}
            value={tab}
            onValueChange={setTab}
            ariaLabel="Developer surfaces"
            layoutId="dev"
            tone="night"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <div className="stack-cell rounded-feature bg-night-raised ring-1 ring-night-line">
            {ORDER.map((t) => (
              <motion.pre
                key={t}
                initial={false}
                animate={{ opacity: t === tab ? 1 : 0 }}
                transition={swap}
                aria-hidden={t !== tab}
                tabIndex={t === tab ? 0 : -1}
                className="overflow-x-auto p-6 font-mono text-sm leading-7 text-night-foreground"
              >
                <code>{TABS[t].code}</code>
              </motion.pre>
            ))}
          </div>
          <div className="stack-cell rounded-feature bg-night-raised p-6 ring-1 ring-night-line">
            {ORDER.map((t) => (
              <motion.div key={t} initial={false} animate={{ opacity: t === tab ? 1 : 0, y: t === tab ? 0 : 6 }} transition={swap} aria-hidden={t !== tab} className="grid content-start gap-4">
                <p className="text-xl font-semibold">{TABS[t].title}</p>
                <p className="text-sm leading-6 text-night-muted">{TABS[t].lead}</p>
                {t === "mcp" ? (
                  <ul role="list" aria-label="MCP tools" className="flex flex-wrap gap-1.5">
                    {MCP_TOOLS.map((x) => (
                      <li key={x} className="radius-control bg-night px-2.5 py-1 font-mono text-xs text-night-muted ring-1 ring-night-line">
                        {x}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </Section>
  );
}

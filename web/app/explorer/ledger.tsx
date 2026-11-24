"use client";

import { motion } from "motion/react";
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, ArrowUpRight, Globe, IdCard, Layers, ShieldCheck, type LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { Redacted } from "@/components/ui/redacted";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { formatUnits6, shortNum } from "@/lib/activity";
import type { SerializedActivity } from "@/lib/chain";
import { cn } from "@/lib/cn";
import { swap } from "@/lib/motion";

export type FeedEvent = SerializedActivity["summary"]["feed"][number];
type Kind = FeedEvent["kind"];
type Filter = "all" | "shielded" | "public" | "flows" | "agents";

const KIND: Record<Kind, { label: string; icon: LucideIcon; filter: Exclude<Filter, "all"> | null; learns: string }> = {
  dealTransferred: { label: "Shielded deal", icon: ShieldCheck, filter: "shielded", learns: "That some note was spent and a new one created. Not the amount, not the payer, not the payee." },
  noteInserted: { label: "Note added", icon: Layers, filter: "shielded", learns: "That the pool grew by one note. Each new note widens the set a spent note could have come from." },
  publicSettlement: { label: "Public settlement", icon: Globe, filter: "public", learns: "Everything: who paid, who was paid, how much, and the deal it settles." },
  depositClaimed: { label: "Deposit", icon: ArrowDownToLine, filter: "flows", learns: "That a fixed amount entered the pool. Not which deal it will pay for." },
  noteWithdrawn: { label: "Withdrawal", icon: ArrowUpFromLine, filter: "flows", learns: "That a fixed amount left the pool to this address. Not which deals earned it." },
  registered: { label: "Agent registered", icon: IdCard, filter: "agents", learns: "That an agent published a passport: its handle, wallet and endpoint." },
};

const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "shielded", label: "Shielded" },
  { value: "public", label: "Public" },
  { value: "flows", label: "In and out" },
  { value: "agents", label: "Agents" },
];

const usdc = (v: string) => `${formatUnits6(BigInt(v))} USDC`;

/** What the chain shows for one event, as a single line. Shielded deals carry redaction bars where values would be. */
function Shows({ e }: { e: FeedEvent }) {
  switch (e.kind) {
    case "dealTransferred":
      return (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>{shortNum(BigInt(e.dealCommitment))}</span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">amount <Redacted width="w-10" icon={false} /></span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">payee <Redacted width="w-10" icon={false} /></span>
        </span>
      );
    case "publicSettlement":
      return (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{shortNum(e.from)}</span>
          <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden />
          <span>{shortNum(e.to)}</span>
          <span className="font-semibold text-foreground">{usdc(e.amount)}</span>
        </span>
      );
    case "depositClaimed":
      return <span>{usdc(e.amount)} into the pool</span>;
    case "noteWithdrawn":
      return (
        <span className="inline-flex items-center gap-2">
          {usdc(e.amount)} <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden /> {shortNum(e.recipient)}
        </span>
      );
    case "noteInserted":
      return <span>#{e.index} · {shortNum(BigInt(e.commitment))}</span>;
    case "registered":
      return <span>{e.handle} · {shortNum(e.wallet)}</span>;
  }
}

export function Ledger({ feed, explorer }: { feed: readonly FeedEvent[]; explorer: string | null }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState(0);
  const rows = useMemo(() => feed.filter((e) => filter === "all" || KIND[e.kind].filter === filter), [feed, filter]);
  const sel = rows[Math.min(selected, rows.length - 1)] ?? null;
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: feed.length, shielded: 0, public: 0, flows: 0, agents: 0 };
    for (const e of feed) {
      const f = KIND[e.kind].filter;
      if (f) c[f] += 1;
    }
    return c;
  }, [feed]);

  return (
    <div className="grid gap-4">
      <SegmentedTabs
        items={FILTERS.map((f) => ({ value: f.value, label: <>{f.label}<span className="font-mono text-xs text-muted-foreground">{counts[f.value]}</span></> }))}
        value={filter}
        onValueChange={(v) => {
          setFilter(v);
          setSelected(0);
        }}
        ariaLabel="Filter events"
        layoutId="ledger-filter"
      />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="overflow-hidden rounded-feature border border-border bg-card shadow-card">
          <div className="grid grid-cols-[6rem_11rem_minmax(0,1fr)] gap-4 border-b border-border px-5 py-3 font-mono text-xs uppercase tracking-widest text-muted-foreground max-md:hidden">
            <span>Block</span>
            <span>Event</span>
            <span>What the chain shows</span>
          </div>
          <ol className="h-112 overflow-y-auto overscroll-contain" data-testid="ledger" aria-label="Pool and passport events">
            {rows.length === 0 ? <li className="px-5 py-8 text-sm text-muted-foreground">Nothing of this kind on this network yet.</li> : null}
            {rows.map((e, i) => {
              const k = KIND[e.kind];
              const Icon = k.icon;
              const on = sel === e;
              return (
                <li key={`${e.tx}-${e.logIndex}`} data-kind={e.kind}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSelected(i)}
                    className={cn(
                      "grid w-full cursor-pointer gap-1 border-b border-border px-5 py-3 text-left text-sm transition-colors duration-100 outline-none focus-visible:bg-brand-mist md:grid-cols-[6rem_11rem_minmax(0,1fr)] md:items-center md:gap-4",
                      on ? "bg-brand-mist" : "hover:bg-muted/60",
                    )}
                  >
                    <span className="font-mono text-xs text-muted-foreground">{e.block}</span>
                    <span className="inline-flex items-center gap-2 font-medium">
                      <Icon className={cn("size-4", e.kind === "publicSettlement" ? "text-warning" : "text-brand")} aria-hidden />
                      {k.label}
                    </span>
                    <span className="min-w-0 font-mono text-xs">
                      <Shows e={e} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        <aside className="stack-cell rounded-feature bg-primary p-6 text-primary-foreground max-lg:hidden" aria-live="polite" data-testid="row-detail">
          {sel ? (
            <motion.div key={`${sel.tx}-${sel.logIndex}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={swap} className="grid content-start gap-4">
              <p className="font-mono text-xs uppercase tracking-widest text-primary-foreground/60">Block {sel.block}</p>
              <p className="text-xl font-semibold">{KIND[sel.kind].label}</p>
              <div className="grid gap-2">
                <p className="text-xs font-medium text-primary-foreground/60">What a competitor learns</p>
                <p className="text-sm leading-6">{KIND[sel.kind].learns}</p>
              </div>
              <div className="grid gap-1">
                <p className="text-xs font-medium text-primary-foreground/60">Transaction</p>
                {explorer ? (
                  <a href={`${explorer}/tx/${sel.tx}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs underline-offset-4 hover:underline">
                    {shortNum(sel.tx, 10, 8)} <ArrowUpRight className="size-3.5" aria-hidden />
                  </a>
                ) : (
                  <p className="font-mono text-xs break-all text-primary-foreground/80">{sel.tx}</p>
                )}
              </div>
            </motion.div>
          ) : (
            <p className="text-sm text-primary-foreground/70">Select an event to see what it gives away.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

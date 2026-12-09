"use client";

import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, ArrowUpRight, Globe, IdCard, Layers, RefreshCw, ShieldCheck, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { Redacted } from "@/components/ui/redacted";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { formatUnits6, shortNum } from "@/lib/activity";
import type { SerializedActivity } from "@/lib/chain";
import { cn } from "@/lib/cn";

export type FeedEvent = SerializedActivity["summary"]["feed"][number];
type Kind = FeedEvent["kind"];
type Filter = "all" | "shielded" | "public" | "flows" | "agents" | "hsp";

const KIND: Record<Kind, { label: string; icon: LucideIcon; filter: Exclude<Filter, "all" | "hsp"> | null; learns: string }> = {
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
  { value: "hsp", label: "Via HSP" },
];

/** Deposits and public settlements whose funding transfer HSP's gateway sent (lib/rails.ts). */
const viaHsp = (e: FeedEvent) => "via" in e && e.via === "hsp";
const matches = (e: FeedEvent, f: Filter) => f === "all" || (f === "hsp" ? viaHsp(e) : KIND[e.kind].filter === f);

function HspTag() {
  return <span className="border border-blue/30 px-1.5 font-mono text-micro tracking-wider whitespace-nowrap text-blue" data-testid="via-hsp">via HSP</span>;
}

function UsdcAmount({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap align-middle">
      {formatUnits6(BigInt(value))}
      <Image src="/icons/usdc.svg" alt="USDC" title="USDC" width={20} height={20} className="size-5 shrink-0" />
    </span>
  );
}

/** "8s ago", "4m ago", "3h ago", "2d ago". Block times can sit a second past our clock, so negatives read as "now". */
function ago(seconds: number): string {
  if (seconds < 5) return "now";
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3_600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)}h ago`;
  return `${Math.floor(seconds / 86_400)}d ago`;
}

/** Exact UTC time for tooltips and the detail panel: "2026-11-25 13:02:11 UTC". */
const utc = (t: number) => `${new Date(t * 1000).toISOString().slice(0, 19).replace("T", " ")} UTC`;

/**
 * Seconds-resolution clock for relative ages. It starts at the server's fetch time, so the first client render matches
 * the server HTML, then switches to the real clock after mount and ticks every 15 s.
 */
function useNow(fetchedAt: string): number {
  const [now, setNow] = useState(() => Math.floor(Date.parse(fetchedAt) / 1000));
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, [fetchedAt]);
  return now;
}

/** What the chain shows for one event, as a single line. Shielded deals carry redaction bars where values would be. */
function Shows({ e }: { e: FeedEvent }) {
  switch (e.kind) {
    case "dealTransferred":
      return (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>{shortNum(BigInt(e.dealCommitment))}</span>
          <span className="inline-flex items-center gap-1.5 text-ink-soft">Amount <Redacted width="w-10" /></span>
          <span className="inline-flex items-center gap-1.5 text-ink-soft">Payee <Redacted width="w-10" /></span>
        </span>
      );
    case "publicSettlement":
      return (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{shortNum(e.from)}</span>
          <ArrowRight className="size-3.5 text-ink-soft" aria-hidden />
          <span>{shortNum(e.to)}</span>
          <span className="font-semibold text-ink"><UsdcAmount value={e.amount} /></span>
        </span>
      );
    case "depositClaimed":
      return <span><UsdcAmount value={e.amount} /> into the pool</span>;
    case "noteWithdrawn":
      return (
        <span className="inline-flex items-center gap-2">
          <UsdcAmount value={e.amount} /> <ArrowRight className="size-3.5 text-ink-soft" aria-hidden /> {shortNum(e.recipient)}
        </span>
      );
    case "noteInserted":
      return <span>#{e.index} · {shortNum(BigInt(e.commitment))}</span>;
    case "registered":
      return <span>{e.handle} · {shortNum(e.wallet)}</span>;
  }
}

export function Ledger({ feed, explorer, head, fetchedAt, onRefresh, refreshing, refreshStatus }: {
  feed: readonly FeedEvent[];
  explorer: string | null;
  head: string;
  fetchedAt: string;
  onRefresh: () => void;
  refreshing: boolean;
  refreshStatus: string;
}) {
  const now = useNow(fetchedAt);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const rows = useMemo(() => feed.filter((e) => matches(e, filter)), [feed, filter]);
  const sel = rows.find((e) => `${e.tx}-${e.logIndex}` === selected) ?? rows[0] ?? null;
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: feed.length, shielded: 0, public: 0, flows: 0, agents: 0, hsp: 0 };
    for (const e of feed) {
      const f = KIND[e.kind].filter;
      if (f) c[f] += 1;
      if (viaHsp(e)) c.hsp += 1;
    }
    return c;
  }, [feed]);

  return (
    <div className="grid gap-4">
      <SegmentedTabs
        items={FILTERS.filter((f) => f.value !== "hsp" || counts.hsp > 0).map((f) => ({
          value: f.value,
          label: (
            <>
              {f.label}
              <span className={cn("tabular-nums", f.value === filter ? "text-blue" : "text-ink-soft")}>{counts[f.value]}</span>
            </>
          ),
        }))}
        value={filter}
        onValueChange={(v) => {
          setFilter(v);
          setSelected(null);
        }}
        ariaLabel="Filter events"
        layoutId="ledger-filter"
        trailing={
          <span className="inline-flex items-center gap-2">
            <span className="font-mono text-micro tracking-wider whitespace-nowrap text-ink-soft max-sm:hidden" data-testid="ledger-head">
              Head {Number(head).toLocaleString("en-US")} · updated {ago(Math.max(0, now - Math.floor(Date.parse(fetchedAt) / 1000)))}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Refresh activity"
              title="Refresh activity"
              className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center text-ink-soft transition-[color,transform] duration-150 hover:text-blue active:scale-[0.97] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue motion-reduce:transform-none motion-reduce:transition-none"
            >
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin motion-reduce:animate-none")} aria-hidden />
            </button>
          </span>
        }
      />
      <p role="status" className={cn("font-mono text-xs text-ink-soft", !refreshStatus.startsWith("Refresh failed") && "sr-only")}>
        {refreshStatus}
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="overflow-hidden bg-bg shadow-card lg:col-span-2">
          <div className="flex gap-4 border-b border-line px-5 py-3 font-mono text-micro tracking-wider text-ink-soft max-md:hidden">
            <span className="w-24 shrink-0">Block</span>
            <span className="w-16 shrink-0">Age</span>
            <span className="w-60 shrink-0">Event</span>
            <span>What the chain shows</span>
          </div>
          <ol className="h-112 overflow-y-auto overscroll-contain" data-testid="ledger" aria-label="Pool and passport events">
            {rows.length === 0 ? <li className="px-5 py-8 text-sm text-ink-soft">Nothing of this kind on this network yet.</li> : null}
            {rows.map((e) => {
              const k = KIND[e.kind];
              const Icon = k.icon;
              const on = sel === e;
              return (
                <li key={`${e.tx}-${e.logIndex}`} data-kind={e.kind}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSelected(`${e.tx}-${e.logIndex}`)}
                    className={cn(
                      "grid w-full cursor-pointer gap-1 border-b border-line px-5 py-3 text-left text-sm transition-colors duration-100 outline-none focus-visible:bg-blue-tint md:flex md:items-center md:gap-4",
                      on ? "bg-blue-tint" : "hover:bg-surface",
                    )}
                  >
                    <span className="font-mono text-xs text-ink-soft tabular-nums md:w-24 md:shrink-0">
                      {e.block}
                      {e.time !== null ? <span className="md:hidden"> · {ago(Math.max(0, now - e.time))}</span> : null}
                    </span>
                    <span className="font-mono text-xs text-ink-soft tabular-nums max-md:hidden md:w-16 md:shrink-0" title={e.time !== null ? utc(e.time) : undefined}>
                      {e.time !== null ? (
                        <time dateTime={new Date(e.time * 1000).toISOString()}>{ago(Math.max(0, now - e.time))}</time>
                      ) : (
                        "–"
                      )}
                    </span>
                    <span className="inline-flex items-center gap-2 font-medium md:w-60 md:shrink-0">
                      <Icon className={cn("size-4", e.kind === "publicSettlement" ? "text-ink" : "text-blue")} aria-hidden />
                      {k.label}
                      {viaHsp(e) ? <HspTag /> : null}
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

        <aside className="stack-cell bg-night p-6 text-night-ink max-lg:hidden" aria-live="polite" data-testid="row-detail">
          {sel ? (
            <div className="grid content-start gap-4">
              <p className="font-mono text-micro tracking-wider text-night-muted">
                Block {sel.block}
                {sel.time !== null ? ` · ${utc(sel.time)}` : null}
              </p>
              <p className="text-xl font-semibold">{KIND[sel.kind].label}</p>
              <div className="grid gap-2">
                <p className="text-xs font-medium text-night-muted">What a competitor learns</p>
                <p className="text-sm leading-6">{KIND[sel.kind].learns}</p>
              </div>
              {viaHsp(sel) && "fundingTx" in sel && sel.fundingTx ? (
                <div className="grid gap-2" data-testid="hsp-funding">
                  <p className="text-xs font-medium text-night-muted">Paid through HSP</p>
                  <p className="text-sm leading-6">
                    {sel.kind === "depositClaimed"
                      ? "HSP's gateway sent the transfer that funded this deposit: the buyer paid an HSP order whose payee was the pool's deposit vault."
                      : "HSP's gateway sent this payment: the buyer paid the seller's HSP order."}
                  </p>
                  {explorer ? (
                    <a href={`${explorer}/tx/${sel.fundingTx}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs underline-offset-4 hover:underline">
                      {shortNum(sel.fundingTx, 10, 8)} <ArrowUpRight className="size-3.5" aria-hidden />
                    </a>
                  ) : (
                    <p className="font-mono text-xs break-all text-night-ink">{sel.fundingTx}</p>
                  )}
                </div>
              ) : null}
              <div className="grid gap-1">
                <p className="text-xs font-medium text-night-muted">Transaction</p>
                {explorer ? (
                  <a href={`${explorer}/tx/${sel.tx}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs underline-offset-4 hover:underline">
                    {shortNum(sel.tx, 10, 8)} <ArrowUpRight className="size-3.5" aria-hidden />
                  </a>
                ) : (
                  <p className="font-mono text-xs break-all text-night-ink">{sel.tx}</p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-night-muted">Select an event to see what it gives away.</p>
          )}
        </aside>
      </div>
    </div>
  );
}

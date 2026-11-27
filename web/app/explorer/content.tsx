"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert } from "lucide-react";
import type { SerializedActivity } from "@/lib/chain";
import { EXPLORER_NETWORKS, type Deployment, type ExplorerNetwork } from "@/lib/deployments";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { numberWords } from "@/lib/words";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { Ledger } from "./ledger";

/** "One note" / "nine notes": a count in words with its noun agreeing; `capital` for the start of a sentence. */
const words = (n: number, one: string, many: string, capital = true) => `${numberWords(n, capital)} ${n === 1 ? one : many}`;

/** Mainnet and the real testnet deployment, one at a time (D-37); the mock-USDC smoke run is not listed. */
export function ExplorerContent({ network, deployment: d, initialData }: { network: ExplorerNetwork; deployment: Deployment | null; initialData: SerializedActivity | null }) {
  const router = useRouter();
  const [switching, startSwitch] = useTransition();
  const [data, setData] = useState(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState("");
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const s = data?.summary;

  async function refresh() {
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    setRefreshStatus("Refreshing activity…");
    const request = new AbortController();
    controller.current = request;
    const timeout = setTimeout(() => request.abort(), 30_000);
    try {
      const response = await fetch(`/api/pool-activity?net=${encodeURIComponent(network.name)}`, { cache: "no-store", signal: request.signal });
      if (!response.ok) throw new Error("Activity unavailable");
      const next: SerializedActivity = await response.json();
      setData(next);
      setRefreshStatus(next.fetchedAt === data?.fetchedAt ? "Activity is up to date." : "Activity refreshed.");
    } catch {
      setRefreshStatus("Refresh failed. Try again.");
    } finally {
      clearTimeout(timeout);
      inFlight.current = false;
      setRefreshing(false);
    }
  }

  return (
    <div className="wrap grid gap-10 pt-16 pb-8 transition-opacity duration-200 ease-out aria-busy:opacity-60 lg:pt-20" aria-busy={switching}>
      <header className="grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="font-mono text-micro tracking-wider text-blue">Pool explorer</p>
          <SegmentedTabs
            ariaLabel="Network"
            layoutId="explorer-network"
            value={network.key}
            items={EXPLORER_NETWORKS.map((n) => ({
              value: n.key,
              label: (
                <>
                  {n.label} <span className="text-ink-faint">· chain {n.chainId}</span>
                </>
              ),
            }))}
            onValueChange={(key) => {
              if (key !== network.key) startSwitch(() => router.push(`/explorer?network=${key}`, { scroll: false }));
            }}
          />
        </div>

        <h1 className="max-w-4xl text-3xl leading-snug font-medium tracking-tight text-balance md:text-statement" data-testid="explorer-sentence">
          {s ? (
            <>
              <HighlightedText>{words(s.counts.notes, "note", "notes")}</HighlightedText> {s.counts.notes === 1 ? "hides" : "hide"}{" "}
              <span className="whitespace-nowrap">
                <HighlightedText variant="soft" delay={0.12}>
                  {words(s.counts.deals, "shielded deal", "shielded deals", false)}
                </HighlightedText>
                .
              </span>{" "}
              <span className="text-ink-faint">
                {words(s.counts.publicSettlements, "settlement is", "settlements are")} public.
              </span>
            </>
          ) : d ? (
            "What the pool gives away"
          ) : (
            <>
              Mainnet is next. <span className="text-ink-faint">The pool is live on testnet.</span>
            </>
          )}
        </h1>

        {data?.fixture ? (
          <p className="inline-flex w-fit items-center gap-2 border border-line bg-surface px-4 py-2 text-sm text-ink" data-testid="fixture-notice">
            <CircleAlert className="size-4" aria-hidden />
            Test fixture data. This page is running in e2e mode, not reading the chain.
          </p>
        ) : null}
      </header>

      {!d ? (
        <div className="grid max-w-2xl gap-3 border-l-2 border-blue bg-surface px-5 py-4 text-sm leading-6 text-ink" data-testid="network-not-deployed">
          <p>
            {`The contracts are not on ${network.label.toLowerCase()} (chain ${network.chainId}) yet. They deploy once the testnet runs pass their checks, and this view then reads the pool live.`}
          </p>
          {network.key !== "testnet" ? (
            <button type="button" onClick={() => startSwitch(() => router.push("/explorer?network=testnet", { scroll: false }))} className="w-fit cursor-pointer font-medium text-blue underline decoration-blue/30 underline-offset-4 transition-colors duration-200 ease-out hover:decoration-blue">
              Watch the testnet pool
            </button>
          ) : null}
        </div>
      ) : !data ? (
        <p className="border-l-2 border-ink bg-surface px-5 py-4 text-sm text-ink" data-testid="chain-error">
          {`Chain unreachable. The ${d.label} RPC did not answer, so nothing is shown rather than old or made-up numbers. Try again in a minute.`}
        </p>
      ) : (
        <Ledger feed={data.summary.feed} explorer={d.explorer} head={data.head} fetchedAt={data.fetchedAt} onRefresh={refresh} refreshing={refreshing} refreshStatus={refreshStatus} />
      )}
      {d && !d.explorer && data ? <p className="font-mono text-xs text-ink-soft">This network has no working block explorer, so transaction hashes are shown in full instead of linked.</p> : null}
    </div>
  );
}

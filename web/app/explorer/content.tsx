"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { CircleAlert } from "lucide-react";
import type { SerializedActivity } from "@/lib/chain";
import { EXPLORER_NETWORKS, explorerNetwork, type ExplorerNetwork } from "@/lib/deployments";
import { activityStore } from "@/lib/explorer-activity";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { numberWords } from "@/lib/words";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { Skeleton } from "@/components/ui/skeleton";
import { Ledger } from "./ledger";

/** "One note" / "nine notes": a count in words with its noun agreeing; `capital` for the start of a sentence. */
const words = (n: number, one: string, many: string, capital = true) => `${numberWords(n, capital)} ${n === 1 ? one : many}`;

/** Placeholders for the sentence, its sub-line and the ledger, shaped like them so nothing jumps when data arrives. */
function ActivitySkeleton({ part }: { part: "sentence" | "ledger" }) {
  return part === "sentence" ? (
    <div className="grid gap-3">
      <Skeleton className="h-12 w-full max-w-3xl" />
      <Skeleton className="h-5 w-96 max-w-full" />
    </div>
  ) : (
    <div className="grid gap-4">
      <Skeleton className="h-11 w-96 max-w-full" />
      <Skeleton className="h-124 w-full" />
    </div>
  );
}

function ActivityLedger({ data, explorer }: { data: SerializedActivity; explorer: string | null }) {
  const [refreshing, setRefreshing] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState("");

  async function refresh() {
    setRefreshing(true);
    setRefreshStatus("Refreshing activity…");
    try {
      const next = await activityStore(data.network).load(true);
      setRefreshStatus(next.fetchedAt === data.fetchedAt ? "Activity is up to date." : "Activity refreshed.");
    } catch {
      setRefreshStatus("Refresh failed. Try again.");
    } finally {
      setRefreshing(false);
    }
  }

  return <Ledger feed={data.summary.feed} explorer={explorer} head={data.head} fetchedAt={data.fetchedAt} onRefresh={refresh} refreshing={refreshing} refreshStatus={refreshStatus} />;
}

/** Mainnet and the real testnet deployment, one at a time (D-37); the mock-USDC smoke run is not listed. */
export function ExplorerContent({ explorers }: { explorers: Record<string, string | null> }) {
  const network = explorerNetwork(useSearchParams().get("network"));
  const store = activityStore(network.name);
  const { data, failed } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getServerSnapshot);
  const loading = network.deployed && !data && !failed;
  const explorer = explorers[network.name] ?? null;
  const s = data?.summary;

  useEffect(() => {
    if (network.deployed) void store.load().catch(() => {});
    for (const other of EXPLORER_NETWORKS) {
      if (other.deployed && other.key !== network.key) void activityStore(other.name).load().catch(() => {});
    }
  }, [network, store]);

  function selectNetwork(key: ExplorerNetwork["key"]) {
    if (key === network.key) return;
    const url = new URL(window.location.href);
    url.searchParams.set("network", key);
    window.history.pushState(null, "", url);
  }

  return (
    <div className="wrap grid gap-10 pt-16 pb-8 lg:pt-20">
      <header className="grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="font-mono text-micro tracking-wider text-blue">Pool explorer</p>
          <SegmentedTabs
            ariaLabel="Network"
            layoutId="explorer-network"
            variant="panel"
            value={network.key}
            items={EXPLORER_NETWORKS.map((n) => ({
              value: n.key,
              label: (
                <>
                  {n.label}
                  {/* ink-soft on the pale active panel keeps 4.5:1; ink-faint on white elsewhere */}
                  <span className={n.key === network.key ? "text-ink-soft" : "text-ink-faint"}>{`· chain ${n.chainId}`}</span>
                </>
              ),
            }))}
            onValueChange={selectNetwork}
          />
        </div>

        {loading ? (
          <ActivitySkeleton part="sentence" />
        ) : (
          <h1 className="max-w-4xl text-3xl leading-snug font-medium tracking-tight text-balance md:text-statement" data-testid="explorer-sentence">
            {s ? (
              <>
                <HighlightedText>{words(s.counts.notes, "note", "notes")}</HighlightedText> {s.counts.notes === 1 ? "hides" : "hide"}{" "}
                <HighlightedText variant="soft" delay={0.12}>
                  {`${words(s.counts.deals, "shielded deal", "shielded deals", false)}.`}
                </HighlightedText>{" "}
                <span className="text-ink-faint">
                  {words(s.counts.publicSettlements, "settlement is", "settlements are")} public.
                </span>
              </>
            ) : network.deployed ? (
              "What the pool gives away"
            ) : (
              <>
                {network.label} deployment unavailable
              </>
            )}
          </h1>
        )}

        {network.key !== "testnet" && s && s.counts.viaHsp > 0 ? (
          <p className="text-sm leading-6 text-ink-soft" data-testid="hsp-line">
            <span className="text-blue">{words(s.counts.viaHsp, "deposit or settlement", "deposits and settlements")}</span> in this pool {s.counts.viaHsp === 1 ? "was" : "were"} paid through HSP&apos;s gateway.
          </p>
        ) : null}

        {data?.fixture ? (
          <p className="inline-flex w-fit items-center gap-2 border border-line bg-surface px-4 py-2 text-sm text-ink" data-testid="fixture-notice">
            <CircleAlert className="size-4" aria-hidden />
            Test fixture data. This page is running in e2e mode, not reading the chain.
          </p>
        ) : null}
      </header>

      {loading ? (
        <div role="status">
          <span className="sr-only">Loading activity</span>
          <ActivitySkeleton part="ledger" />
        </div>
      ) : !network.deployed ? (
        <div className="grid max-w-2xl gap-3 border-l-2 border-blue bg-surface px-5 py-4 text-sm leading-6 text-ink" data-testid="network-not-deployed">
          <p>
            {`No Supercuts deployment is configured for ${network.label.toLowerCase()} (chain ${network.chainId}).`}
          </p>
          {network.key !== "testnet" ? (
            <button type="button" onClick={() => selectNetwork("testnet")} className="w-fit cursor-pointer font-medium text-blue underline decoration-blue/30 underline-offset-4 transition-colors duration-200 ease-out hover:decoration-blue">
              Watch the testnet pool
            </button>
          ) : null}
        </div>
      ) : !data ? (
        <div className="grid gap-3 border-l-2 border-ink bg-surface px-5 py-4 text-sm text-ink" data-testid="chain-error">
          <p role="status">{`Could not load ${network.label.toLowerCase()} activity.`}</p>
          <button type="button" onClick={() => void store.load(true).catch(() => {})} className="w-fit cursor-pointer font-medium text-blue underline decoration-blue/30 underline-offset-4">
            Try again
          </button>
        </div>
      ) : (
        <ActivityLedger key={network.key} data={data} explorer={explorer} />
      )}
    </div>
  );
}

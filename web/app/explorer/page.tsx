import type { Metadata } from "next";
import { CircleAlert } from "lucide-react";
import { Shell } from "@/components/site/shell";
import { formatUnits6, shortNum } from "@/lib/activity";
import { getPoolActivity, getServiceHealth } from "@/lib/chain";
import { cn } from "@/lib/cn";
import { primaryDeployment } from "@/lib/deployments";
import { Ledger } from "./ledger";

export const metadata: Metadata = {
  title: "Pool explorer",
  description: "Live, read-only view of the Supercuts shielded pool and passport: what each event gives away, shielded next to public.",
  alternates: { canonical: "/explorer" },
};

export const dynamic = "force-dynamic";

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/** The explorer shows the real testnet deployment only (D-37); the mock-USDC smoke run is not listed. */
export default async function ExplorerPage() {
  const d = primaryDeployment();
  const [activity, health] = d ? await Promise.all([getPoolActivity(d), getServiceHealth()]) : [null, await getServiceHealth()];
  const data = activity?.ok ? activity.data : null;
  const s = data?.summary;

  return (
    <Shell>
      <div className="wrap grid gap-10 pt-16 pb-8 lg:pt-20">
        <header className="grid gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="font-mono text-micro uppercase tracking-wider text-blue">Pool explorer</p>
            {d ? <p className="flex items-center gap-2 font-mono text-micro tracking-wider text-ink-soft uppercase"><span className="size-1.5 bg-blue" aria-hidden />{d.label}</p> : null}
          </div>

          <h1 className="max-w-4xl text-3xl font-medium tracking-tight text-balance md:text-statement" data-testid="explorer-sentence">
            {s ? (
              <>
                <span className="text-blue">{plural(s.counts.notes, "note hides", "notes hide")}</span> {plural(s.counts.deals, "shielded deal", "shielded deals")}.{" "}
                <span className="text-ink-soft">{plural(s.counts.publicSettlements, "settlement is", "settlements are")} public.</span>
              </>
            ) : (
              "What the pool gives away"
            )}
          </h1>

          {s ? (
            <p className="text-base text-ink-soft" data-testid="explorer-totals">
              {plural(s.counts.deposits, "deposit", "deposits")} ({formatUnits6(BigInt(s.depositVolume))} USDC in) · {plural(s.counts.withdrawals, "withdrawal", "withdrawals")} · {plural(s.counts.agents, "registered agent", "registered agents")}
            </p>
          ) : null}

          {d ? (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-xs text-ink-soft" data-testid="explorer-meta">
              <span>pool {shortNum(d.pool)}</span>
              <span>passport {shortNum(d.passport)}</span>
              {data ? <span>head {data.head} · refreshed every 30 s</span> : null}
              <span className="inline-flex items-center gap-3" data-testid="health">
                {health.map((h) => (
                  <span key={h.key} className="inline-flex items-center gap-1.5" title={h.ok ? `${h.label} up` : `${h.label} down or asleep`}>
                    <span className={cn("size-2", h.ok ? "bg-blue" : "bg-ink-faint")} aria-hidden />
                    {h.label.toLowerCase()} {h.ok ? "up" : "asleep"}
                  </span>
                ))}
              </span>
            </p>
          ) : null}

          {data?.fixture ? (
            <p className="inline-flex w-fit items-center gap-2 border border-line bg-surface px-4 py-2 text-sm text-ink" data-testid="fixture-notice">
              <CircleAlert className="size-4" aria-hidden />
              Test fixture data. This page is running in e2e mode, not reading the chain.
            </p>
          ) : null}
        </header>

        {!d ? (
          <p className="border-l-2 border-ink bg-surface px-5 py-4 text-sm text-ink">No deployment is configured yet.</p>
        ) : !data ? (
          <p className="border-l-2 border-ink bg-surface px-5 py-4 text-sm text-ink" data-testid="chain-error">
            {`Chain unreachable. The ${d.label} RPC did not answer, so nothing is shown rather than old or made-up numbers. Try again in a minute.`}
          </p>
        ) : (
          <Ledger feed={data.summary.feed} explorer={d.explorer} />
        )}
        {d && !d.explorer && data ? <p className="font-mono text-xs text-ink-soft">This network has no working block explorer, so transaction hashes are shown in full instead of linked.</p> : null}
      </div>
    </Shell>
  );
}

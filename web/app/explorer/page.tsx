import type { Metadata } from "next";
import Link from "next/link";
import type { Route } from "next";
import { CircleAlert } from "lucide-react";
import { PublicPage } from "@/components/public/public-chrome";
import { formatUnits6, shortNum } from "@/lib/activity";
import { getPoolActivity, getServiceHealth } from "@/lib/chain";
import { cn } from "@/lib/cn";
import { DEPLOYMENTS, findDeployment } from "@/lib/deployments";
import { Ledger } from "./ledger";

export const metadata: Metadata = {
  title: "Pool explorer",
  description: "Live, read-only view of the Supercuts shielded pool and passport: what each event gives away, shielded next to public.",
  alternates: { canonical: "/explorer" },
};

export const revalidate = 30;

const plural = (n: number, one: string, many: string) => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

export default async function ExplorerPage({ searchParams }: { searchParams: Promise<{ net?: string }> }) {
  const { net } = await searchParams;
  const d = findDeployment(net);
  const [activity, health] = d ? await Promise.all([getPoolActivity(d), getServiceHealth()]) : [null, await getServiceHealth()];
  const data = activity?.ok ? activity.data : null;
  const s = data?.summary;

  return (
    <PublicPage>
      <div className="mx-auto grid max-w-6xl gap-10 px-5 pt-32 pb-20 md:px-8">
        <header className="grid gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="font-mono text-xs uppercase tracking-widest text-brand">Pool explorer</p>
            <nav aria-label="Network" className="radius-control inline-flex flex-wrap gap-0.5 border border-border bg-card p-1 shadow-soft">
              {DEPLOYMENTS.map((x) => (
                <Link
                  key={x.name}
                  href={`/explorer?net=${x.name}` as Route}
                  aria-current={d?.name === x.name ? "page" : undefined}
                  className={cn(
                    "radius-control px-4 py-2 text-sm transition-colors duration-100",
                    d?.name === x.name ? "border border-selection-hover bg-selection font-semibold text-selection-foreground shadow-soft" : "font-medium text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  {x.label}
                </Link>
              ))}
            </nav>
          </div>

          <h1 className="max-w-4xl text-3xl font-bold tracking-tight text-balance sm:text-5xl" data-testid="explorer-sentence">
            {s ? (
              <>
                <span className="text-brand">{plural(s.counts.notes, "note hides", "notes hide")}</span> {plural(s.counts.deals, "shielded deal", "shielded deals")}.{" "}
                <span className="text-muted-foreground">{plural(s.counts.publicSettlements, "settlement is", "settlements are")} public.</span>
              </>
            ) : (
              "What the pool gives away"
            )}
          </h1>

          {s ? (
            <p className="text-base text-muted-foreground" data-testid="explorer-totals">
              {plural(s.counts.deposits, "deposit", "deposits")} ({formatUnits6(BigInt(s.depositVolume))} USDC in) · {plural(s.counts.withdrawals, "withdrawal", "withdrawals")} · {plural(s.counts.agents, "registered agent", "registered agents")}
            </p>
          ) : null}

          {d ? (
            <p className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-xs text-muted-foreground" data-testid="explorer-meta">
              <span>pool {shortNum(d.pool)}</span>
              <span>passport {shortNum(d.passport)}</span>
              {data ? <span>head {data.head} · refreshed every 30 s</span> : null}
              <span className="inline-flex items-center gap-3" data-testid="health">
                {health.map((h) => (
                  <span key={h.key} className="inline-flex items-center gap-1.5" title={h.ok ? `${h.label} up` : `${h.label} down or asleep`}>
                    <span className={cn("size-2 rounded-full", h.ok ? "bg-success" : "bg-destructive")} aria-hidden />
                    {h.label.toLowerCase()} {h.ok ? "up" : "asleep"}
                  </span>
                ))}
              </span>
            </p>
          ) : null}

          {data?.fixture ? (
            <p className="radius-control inline-flex w-fit items-center gap-2 border border-warning-border bg-warning-surface px-4 py-2 text-sm text-warning" data-testid="fixture-notice">
              <CircleAlert className="size-4" aria-hidden />
              Test fixture data. This page is running in e2e mode, not reading the chain.
            </p>
          ) : null}
        </header>

        {!d ? (
          <p className="rounded-panel border border-destructive/30 bg-destructive/10 px-5 py-4 text-sm text-destructive">{`Unknown network "${net}". Pick one above.`}</p>
        ) : !data ? (
          <p className="rounded-panel border border-destructive/30 bg-destructive/10 px-5 py-4 text-sm text-destructive" data-testid="chain-error">
            {`Chain unreachable. The ${d.label} RPC did not answer, so nothing is shown rather than old or made-up numbers. Try again in a minute.`}
          </p>
        ) : (
          <Ledger feed={data.summary.feed} explorer={d.explorer} />
        )}
        {d && !d.explorer && data ? <p className="font-mono text-xs text-muted-foreground">This network has no working block explorer, so transaction hashes are shown in full instead of linked.</p> : null}
      </div>
    </PublicPage>
  );
}

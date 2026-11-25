import type { Metadata } from "next";
import { CircleAlert } from "lucide-react";
import { Shell } from "@/components/site/shell";
import { getPoolActivity } from "@/lib/chain";
import { primaryDeployment } from "@/lib/deployments";
import { numberWords } from "@/lib/words";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { Ledger } from "./ledger";

export const metadata: Metadata = {
  title: "Pool explorer",
  description: "Live, read-only view of the Supercuts shielded pool and passport: what each event gives away, shielded next to public.",
  alternates: { canonical: "/explorer" },
};

export const dynamic = "force-dynamic";

/** "One note" / "nine notes": a count in words with its noun agreeing; `capital` for the start of a sentence. */
const words = (n: number, one: string, many: string, capital = true) => `${numberWords(n, capital)} ${n === 1 ? one : many}`;

/** The explorer shows the real testnet deployment only (D-37); the mock-USDC smoke run is not listed. */
export default async function ExplorerPage() {
  const d = primaryDeployment();
  const activity = d ? await getPoolActivity(d) : null;
  const data = activity?.ok ? activity.data : null;
  const s = data?.summary;

  return (
    <Shell>
      <div className="wrap grid gap-10 pt-16 pb-8 lg:pt-20">
        <header className="grid gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="font-mono text-micro tracking-wider text-blue">Pool explorer</p>
            {d ? (
              <p className="flex items-center gap-2 font-mono text-micro tracking-wider text-ink-soft">
                <span className="size-1.5 bg-blue" aria-hidden />
                {d.label}
              </p>
            ) : null}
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
            ) : (
              "What the pool gives away"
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
          <p className="border-l-2 border-ink bg-surface px-5 py-4 text-sm text-ink">No deployment is configured yet.</p>
        ) : !data ? (
          <p className="border-l-2 border-ink bg-surface px-5 py-4 text-sm text-ink" data-testid="chain-error">
            {`Chain unreachable. The ${d.label} RPC did not answer, so nothing is shown rather than old or made-up numbers. Try again in a minute.`}
          </p>
        ) : (
          <Ledger feed={data.summary.feed} explorer={d.explorer} head={data.head} fetchedAt={data.fetchedAt} />
        )}
        {d && !d.explorer && data ? <p className="font-mono text-xs text-ink-soft">This network has no working block explorer, so transaction hashes are shown in full instead of linked.</p> : null}
      </div>
    </Shell>
  );
}

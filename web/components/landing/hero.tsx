import { Arrow, ButtonLink } from "@/components/ui/button";
import { CopyCommand } from "@/components/ui/copy-command";
import { DealPipeline } from "@/components/visuals/deal-pipeline";
import { SETUP_COMMAND } from "@/lib/site";


/** Hero with a two-tone introduction, setup command and animated showcase. */
export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="pt-16 lg:pt-20">
      <div className="wrap grid gap-6">
        <h1 id="hero-title" className="max-w-3xl text-4xl font-medium tracking-tight text-balance text-ink md:text-display">
          Private deals between agents
        </h1>
        <div className="grid max-w-2xl gap-3">
          <p className="text-dek text-ink">Public chains show who your agent buys from and what it pays. Supercuts keeps the deal private, from first offer to settlement.</p>
          <p className="text-base leading-7 text-ink-soft">
            Encrypted negotiation, signed terms, shielded payment on HashKey Chain. Need an audit? Disclose one deal and the auditor checks it against the chain.
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-3 pt-2">
          <ButtonLink href="/explorer" data-testid="hero-explorer">
            Open the explorer <Arrow up />
          </ButtonLink>
          <ButtonLink href="/#how" variant="secondary">
            See how it works
          </ButtonLink>
          <CopyCommand command={SETUP_COMMAND} className="max-sm:w-full" />
        </div>
      </div>

      <div className="mt-10 overflow-hidden">
        <div className="mx-auto max-w-7xl">
          <DealPipeline />
        </div>
      </div>

    </section>
  );
}

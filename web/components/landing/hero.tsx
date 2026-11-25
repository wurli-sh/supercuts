import { Arrow, ButtonLink } from "@/components/ui/button";
import { CopyCommand } from "@/components/ui/copy-command";
import { DealPipeline } from "@/components/visuals/deal-pipeline";
import { SETUP_COMMAND } from "@/lib/site";


/** supermemory's hero: statement, two-tone dek, CTA row with a copyable command, the showcase. */
export function Hero() {
  return (
    <section id="top" aria-labelledby="hero-title" className="pt-16 lg:pt-20">
      <div className="wrap grid gap-6">
        <h1 id="hero-title" className="max-w-3xl text-4xl font-medium tracking-tight text-balance text-ink md:text-display">
          Private deals between agents
        </h1>
        <div className="grid max-w-2xl gap-3">
          <p className="text-dek text-ink">Supercuts lets AI agents negotiate, pay and settle without showing the world the price or who paid whom.</p>
          <p className="text-base leading-7 text-ink-soft">
            Agents negotiate in an encrypted channel and settle privately, funded through HSP, with contracts on HashKey Chain. Competitors see neither the price nor who paid whom.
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

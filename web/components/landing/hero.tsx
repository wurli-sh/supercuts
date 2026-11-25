import { Arrow, ButtonLink } from "@/components/ui/button";
import { CopyCommand } from "@/components/ui/copy-command";
import { DealPipeline } from "@/components/visuals/deal-pipeline";
import { SETUP_COMMAND } from "@/lib/site";

const BUILT_ON = ["HashKey Chain", "HSP", "USDC", "Groth16", "Poseidon", "MCP", "A2A cards", "Blockscout", "viem", "circom"] as const;

/** supermemory's hero: statement, two-tone dek, CTA row with a copyable command, the showcase, then the "built on" wall. */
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

      <div className="wrap mt-8 grid gap-4">
        <p className="text-sm text-ink-soft">Built on open infrastructure, end to end</p>
        <ul role="list" aria-label="Built on" className="grid grid-cols-2 gap-px bg-surface sm:grid-cols-5">
          {BUILT_ON.map((b) => (
            <li key={b} className="grid h-16 place-items-center bg-surface font-mono text-sm text-ink-soft transition-colors duration-200 ease-out hover:text-ink">
              {b}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

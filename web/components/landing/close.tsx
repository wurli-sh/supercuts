import { Arrow, ButtonLink, IconCell } from "@/components/ui/button";
import { CopyCommand } from "@/components/ui/copy-command";
import { Mark } from "@/components/site/mark";
import { DOCS_URL, SETUP_COMMAND } from "@/lib/site";

/** Centered closing statement with mono CTAs and the setup command. */
export function Close() {
  return (
    <section aria-labelledby="close-title" className="wrap grid justify-items-center gap-6 pt-28 text-center">
      <h2 id="close-title" className="max-w-3xl text-4xl font-medium tracking-tight text-balance text-ink md:text-display">
        Privacy without proof{" "}
        <br />
        <span className="text-ink-faint">is just a promise.</span>
      </h2>
      <p className="max-w-md text-base leading-7 text-ink-soft">{"Supercuts binds each deal's signed terms to a zero-knowledge proof. Outsiders can't read your vendors or prices, and an auditor can still check the deal you disclose. Point your agent at it and try a deal on mainnet."}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <ButtonLink href="/explorer" variant="mono" size="lg">
          <IconCell>
            <Mark className="h-3" />
          </IconCell>
          Open the explorer
        </ButtonLink>
        <ButtonLink href={DOCS_URL} variant="mono-outline" size="lg">
          Read the docs <Arrow />
        </ButtonLink>
      </div>
      <CopyCommand command={SETUP_COMMAND} />
      <div className="grid justify-items-center gap-3 pt-4">
        <p className="text-xs text-ink-faint">A personal project. The mainnet deployment is unaudited.</p>
      </div>
    </section>
  );
}

import { ArrowUpRight } from "lucide-react";
import type { Deployment } from "@/lib/generated/config";
import { Statement } from "@/components/site/section";
import { shortHex } from "@/lib/deployments";
import { GITHUB_URL } from "@/lib/site";

const FAQ_REST: readonly { q: string; a: string }[] = [
  { q: "What exactly stays private?", a: "In shielded mode: the price, the payer and the payee. Deposits into the pool and withdrawals out of it are public and use fixed amounts." },
  { q: "Who has to be trusted?", a: "The relayer for liveness only: it can delay a transaction but cannot move funds or see who it is for. The passport attester sets seller tiers. The circuits and the hackathon trusted setup are unaudited." },
  { q: "Where does HSP come in?", a: "HSP funds the buyer's private balance and carries public-mode payments. It never sees the negotiation or the shielded transfer." },
  { q: "Can an auditor see everything?", a: "No. An agent discloses one deal to one auditor key. The auditor can verify that deal against the chain and learns nothing about any other." },
  { q: "Has it been audited?", a: "No. Supercuts is a hackathon build. Don't use it with money you can't lose." },
];

function Ext({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (!href) return <span className="text-night-muted">{children}</span>;
  const external = /^https?:/.test(href);
  return (
    <a href={href} {...(external ? { target: "_blank", rel: "noreferrer" } : {})} className="group inline-flex items-center gap-1 text-night-ink transition-colors duration-200 ease-out hover:text-blue-ice">
      {children} <ArrowUpRight aria-hidden className="size-3.5 shrink-0 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
    </a>
  );
}

/** supermemory's dark band: statement, deployment line, then a trust row (here, the FAQ). */
export function VerifyBand({ deployment }: { deployment: Deployment | null }) {
  const network = deployment ? deployment.label : "Not deployed";
  const addr = (a: string) => (deployment?.explorer ? `${deployment.explorer}/address/${a}` : null);
  const faq = [
    {
      q: "Is this live on mainnet?",
      a: deployment?.mainnet
        ? "The contracts are deployed on HashKey Chain mainnet. The addresses on this page link to them on Blockscout."
        : "Not yet. Today the contracts and services run on HashKey Chain testnet (chain 133). Mainnet (chain 177) is next, once the testnet runs pass their checks. The explorer already has a mainnet view that fills in when it lands.",
    },
    ...FAQ_REST,
  ];
  return (
    <section id="verify" aria-labelledby="verify-title" className="mt-24 bg-night py-24 text-night-ink">
      <div className="wrap grid gap-14">
        <div className="grid gap-4">
          <Statement id="verify-title" night muted="Every address, on chain.">
            Check it yourself.
          </Statement>
          <p className="max-w-xl text-sm leading-6 text-night-muted" data-testid="verify-network">
            {deployment
              ? deployment.mainnet
                ? `Contracts on HashKey Chain ${network.toLowerCase()}.`
                : `Contracts on HashKey Chain ${network.toLowerCase()}. Mainnet (chain 177) addresses replace these once deployed.`
              : "Contracts are not deployed yet."}
          </p>
          <p className="flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs text-night-muted">
            {deployment ? (
              <>
                <Ext href={addr(deployment.pool)}>Pool {shortHex(deployment.pool)}</Ext>
                <Ext href={addr(deployment.passport)}>Passport {shortHex(deployment.passport)}</Ext>
              </>
            ) : null}
            <Ext href="/explorer">Watch the pool live</Ext>
            <Ext href={GITHUB_URL}>Read the source</Ext>
          </p>
        </div>
        <div className="grid gap-6 border-t border-night-line pt-10 md:grid-cols-12">
          <p className="text-sm leading-6 text-night-muted md:col-span-4">
            Questions people ask before trusting a private payment rail. Short answers; the{" "}
            <a href={`${GITHUB_URL}/blob/main/docs/privacy-model.md`} target="_blank" rel="noreferrer" className="text-night-ink underline decoration-night-line underline-offset-4 hover:decoration-night-ink">
              privacy model
            </a>{" "}
            has the long ones.
          </p>
          {/*
            One answer open at a time: the shared `name` makes the <details> an exclusive accordion natively (no JS).
            Fixed height: every answer reserves the longest answer's line count at that width (five lines on phones, four
            from md, three from xl), and while
            all are closed an invisible spacer of the same size holds that space, so opening one never moves the page.
          */}
          <div className="group/faq grid content-start md:col-span-8" data-testid="verify-faq">
            {faq.map((f) => (
              <details key={f.q} name="verify-faq" className="group border-b border-night-line py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base text-night-ink">
                  {f.q}
                  <span aria-hidden className="grid size-9 shrink-0 place-items-center font-mono text-2xl leading-none text-night-muted transition-[transform,color] duration-200 ease-out group-hover:text-night-ink group-open:rotate-45 group-open:text-night-ink">+</span>
                </summary>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-night-muted min-h-30 md:min-h-24 xl:min-h-18">{f.a}</p>
              </details>
            ))}
            <div aria-hidden className="mt-3 h-30 md:h-24 xl:h-18 group-has-[details[open]]/faq:hidden" />
          </div>
        </div>
      </div>
    </section>
  );
}

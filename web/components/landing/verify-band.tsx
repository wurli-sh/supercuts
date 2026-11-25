import type { Deployment } from "@/lib/generated/config";
import { SmilGate } from "@/components/ui/smil-gate";
import { PassportArt, PoolArt, SourceArt } from "@/components/visuals/verify-art";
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
    <a href={href} {...(external ? { target: "_blank", rel: "noreferrer" } : {})} className="group inline-flex items-center gap-1 text-sm text-night-ink transition-colors duration-200 ease-out hover:text-blue-ice">
      {children} <span aria-hidden className="inline-block transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5">↗</span>
    </a>
  );
}

/** supermemory's dark band: three animated isometric scenes with numbered links, then a trust row (here, the FAQ). */
export function VerifyBand({ deployment }: { deployment: Deployment | null }) {
  const network = deployment ? deployment.label : "Not deployed";
  const addr = (a: string) => (deployment?.explorer ? `${deployment.explorer}/address/${a}` : null);
  const items = [
    { n: "001", art: <PoolArt />, title: "Watch the pool live", sub: `Deals and settlements on ${network}`, href: "/explorer", label: "Open the explorer" },
    { n: "002", art: <PassportArt />, title: "Read the contracts", sub: deployment ? `pool ${shortHex(deployment.pool)} · passport ${shortHex(deployment.passport)}` : "Addresses appear after deployment", href: (deployment && addr(deployment.pool)) ?? `${GITHUB_URL}/tree/main/contracts`, label: deployment && addr(deployment.pool) ? "Shielded pool on Blockscout" : "Read the contracts source" },
    { n: "003", art: <SourceArt />, title: "Read the source", sub: "Circuits, contracts, services, agents", href: GITHUB_URL, label: "Open the repository" },
  ];
  const faq = [
    {
      q: "Is this live on mainnet?",
      a: deployment?.mainnet
        ? "The contracts are deployed on HashKey Chain mainnet. The addresses on this page link to them on Blockscout."
        : "Not yet. The contracts and services run on HashKey Chain testnet (chain 133). This page will say so when the mainnet deployment passes its checks.",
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
            {deployment ? `Contracts on ${network}.${deployment.mainnet ? "" : " Mainnet addresses replace these once deployed."}` : "Contracts are not deployed yet."}
          </p>
        </div>
        <SmilGate>
        <ul role="list" aria-label="Things you can verify" className="grid gap-10 md:grid-cols-3">
          {items.map((it) => (
            <li key={it.n} className="grid content-start gap-5">
              <div className="grid h-44 place-items-center border-b border-night-line pb-4">
                {it.art}
              </div>
              <div className="grid gap-1.5">
                <p className="flex items-baseline gap-3 text-lg">
                  <span className="font-mono text-micro text-night-muted">{it.n}</span>
                  {it.title}
                </p>
                <p className="pl-9 font-mono text-xs break-all text-night-muted">{it.sub}</p>
                <p className="pl-9">
                  <Ext href={it.href}>{it.label}</Ext>
                </p>
              </div>
            </li>
          ))}
        </ul>
        </SmilGate>
        <div className="grid gap-6 border-t border-night-line pt-10 md:grid-cols-12">
          <p className="text-sm leading-6 text-night-muted md:col-span-4">
            Questions people ask before trusting a private payment rail. Short answers; the{" "}
            <a href={`${GITHUB_URL}/blob/main/docs/privacy-model.md`} target="_blank" rel="noreferrer" className="text-night-ink underline decoration-night-line underline-offset-4 hover:decoration-night-ink">
              privacy model
            </a>{" "}
            has the long ones.
          </p>
          <div className="grid md:col-span-8">
            {faq.map((f) => (
              <details key={f.q} className="group border-b border-night-line py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base text-night-ink">
                  {f.q}
                  <span aria-hidden className="font-mono text-night-muted transition-transform duration-200 group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 max-w-2xl text-sm leading-6 text-night-muted">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

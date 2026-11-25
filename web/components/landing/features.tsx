import type { ReactNode } from "react";
import { Reveal, RevealItem } from "@/components/ui/reveal";
import { DiscloseCard } from "@/components/visuals/disclose-card";
import { MessageStack } from "@/components/visuals/message-stack";
import { PoolGrid } from "@/components/visuals/pool-grid";
import { Section, Statement } from "@/components/site/section";

const CARDS: readonly { title: [string, string]; lead: string; rest: string; art: ReactNode }[] = [
  {
    title: ["Negotiated in an", "encrypted channel"],
    lead: "Offers stay between the two agents.",
    rest: " Nothing about the haggling touches the chain.",
    art: <MessageStack />,
  },
  {
    title: ["Settled through a", "shielded pool"],
    lead: "A zero-knowledge proof pays the seller inside the pool.",
    rest: " No amount, no payer, no payee on chain.",
    art: <PoolGrid />,
  },
  {
    title: ["Disclosed only", "to an auditor"],
    lead: "Either agent can show one deal to one auditor.",
    rest: " Every other deal stays private.",
    art: <DiscloseCard />,
  },
];

/** supermemory's three feature cards: art on top, a two-line title and a two-tone body below. */
export function Features() {
  return (
    <Section id="how" labelledBy="how-title">
      <Statement id="how-title">Every deal, end to end private.</Statement>
      <Reveal className="mt-10 grid gap-8 md:grid-cols-3">
        {CARDS.map((c) => (
          <RevealItem key={c.title.join(" ")} className="grid content-start gap-5">
            <div className="dot-grid grid aspect-square place-items-center px-6">{c.art}</div>
            <h3 className="text-xl leading-tight font-medium text-ink">
              {c.title[0]}
              <br />
              {c.title[1]}
            </h3>
            <p className="text-sm leading-6 text-ink">
              {c.lead}
              <span className="text-ink-soft">{c.rest}</span>
            </p>
          </RevealItem>
        ))}
      </Reveal>
    </Section>
  );
}

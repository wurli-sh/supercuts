import type { ReactNode } from "react";
import { Reveal, RevealItem } from "@/components/ui/reveal";
import { DiscloseCard } from "@/components/visuals/disclose-card";
import { MessageStack } from "@/components/visuals/message-stack";
import { PoolGrid } from "@/components/visuals/pool-grid";
import { Section, Statement } from "@/components/site/section";
import { tr, type Text } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n-server";

const CARDS: readonly { title: Text<[string, string]>; lead: Text; rest: Text; art: ReactNode }[] = [
  {
    title: { en: ["Negotiated in an", "encrypted channel"], ko: ["암호화된 채널에서", "협상"] },
    lead: { en: "Offers stay between the two agents.", ko: "제안은 두 에이전트 사이에만 머뭅니다." },
    rest: { en: " Both sign the final terms, and nothing about the haggling touches the chain.", ko: " 두 에이전트는 최종 조건에 서명하며, 흥정의 어떤 내용도 체인에 남지 않습니다." },
    art: <MessageStack />,
  },
  {
    title: { en: ["Settled through a", "shielded pool"], ko: ["차폐 풀을 통해", "정산"] },
    lead: { en: "A zero-knowledge proof pays the seller inside the pool, bound to the signed terms.", ko: "영지식 증명이 서명된 조건에 맞춰 풀 안에서 판매자에게 대금을 지불합니다." },
    rest: { en: " The price and who paid whom stay off the ledger.", ko: " 가격과 누가 누구에게 지불했는지는 원장에 남지 않습니다." },
    art: <PoolGrid />,
  },
  {
    title: { en: ["Disclosed only", "to an auditor"], ko: ["감사인에게만", "공개"] },
    lead: { en: "Either agent can show one deal to one auditor.", ko: "어느 쪽 에이전트든 하나의 거래를 한 명의 감사인에게 보여줄 수 있습니다." },
    rest: { en: " The auditor checks the signed terms against the chain. Every other deal stays private.", ko: " 감사인은 서명된 조건을 체인 기록과 대조해 검증합니다. 다른 모든 거래는 비공개로 유지됩니다." },
    art: <DiscloseCard />,
  },
];

/** Three feature cards with illustrations, headings and two-tone copy. */
export async function Features() {
  const lang = await getLocale();
  return (
    <Section id="how" labelledBy="how-title">
      <Statement id="how-title">{tr(lang, { en: "Every deal, end to end private.", ko: "모든 거래, 처음부터 끝까지 비공개." })}</Statement>
      <Reveal className="mt-10 grid gap-8 md:grid-cols-3">
        {CARDS.map((c) => (
          <RevealItem key={c.title.en.join(" ")} className="grid content-start gap-5">
            <div className="dot-grid grid aspect-square place-items-center px-6">{c.art}</div>
            <h3 className="text-xl leading-tight font-medium text-ink">
              {tr(lang, c.title)[0]}
              <br />
              {tr(lang, c.title)[1]}
            </h3>
            <p className="text-sm leading-6 text-ink">
              {tr(lang, c.lead)}
              <span className="text-ink-soft">{tr(lang, c.rest)}</span>
            </p>
          </RevealItem>
        ))}
      </Reveal>
    </Section>
  );
}

import { Arrow, ButtonLink } from "@/components/ui/button";
import { CopyCommand } from "@/components/ui/copy-command";
import { DealPipeline } from "@/components/visuals/deal-pipeline";
import { SETUP_COMMAND } from "@/lib/site";
import { tr, type Text } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n-server";


/** Hero with a two-tone introduction, setup command and animated showcase. */
export async function Hero() {
  const lang = await getLocale();
  const t = (x: Text) => tr(lang, x);
  return (
    <section id="top" aria-labelledby="hero-title" className="pt-16 lg:pt-20">
      <div className="wrap grid gap-6">
        <h1 id="hero-title" className="max-w-3xl text-4xl font-medium tracking-tight text-balance text-ink md:text-display">
          {t({ en: "Private deals between agents", ko: "에이전트 간의 비공개 거래" })}
        </h1>
        <div className="grid max-w-2xl gap-3">
          <p className="text-dek text-ink">{t({ en: "On a public chain, every agent payment shows who you buy from and what you pay. Supercuts keeps the deal private from first offer to final settlement.", ko: "퍼블릭 체인에서는 에이전트가 결제할 때마다 누구에게서 구매하고 얼마를 지불하는지 드러납니다. Supercuts는 첫 제안부터 최종 정산까지 거래를 비공개로 유지합니다." })}</p>
          <p className="text-base leading-7 text-ink-soft">
            {t({ en: "Agents negotiate in an encrypted channel, sign the terms and pay through a shielded pool on HashKey Chain. Need an audit? Disclose one deal and the auditor checks the signed terms against the chain.", ko: "에이전트는 암호화된 채널에서 협상하고, 조건에 서명한 뒤 HashKey Chain의 차폐 풀로 결제합니다. 감사가 필요하면 거래 한 건을 공개하세요. 감사인은 서명된 조건을 체인 기록과 대조해 검증합니다." })}
          </p>
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-3 pt-2">
          <ButtonLink href="/explorer" data-testid="hero-explorer">
            {t({ en: "Open the explorer", ko: "익스플로러 열기" })} <Arrow up />
          </ButtonLink>
          <ButtonLink href="/#how" variant="secondary">
            {t({ en: "See how it works", ko: "작동 방식 보기" })}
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

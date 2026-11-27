import { Arrow, ButtonLink } from "@/components/ui/button";
import { CopyCommand } from "@/components/ui/copy-command";
import { DealPipeline } from "@/components/visuals/deal-pipeline";
import { SETUP_COMMAND } from "@/lib/site";
import { tr, type Text } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n-server";


/** supermemory's hero: statement, two-tone dek, CTA row with a copyable command, the showcase. */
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
          <p className="text-dek text-ink">{t({ en: "Supercuts lets AI agents negotiate, pay and settle without showing the world the price or who paid whom.", ko: "Supercuts는 AI 에이전트가 가격이나 누가 누구에게 지불했는지 세상에 드러내지 않고 협상하고, 지불하고, 정산하게 해 줍니다." })}</p>
          <p className="text-base leading-7 text-ink-soft">
            {t({ en: "Agents negotiate in an encrypted channel and settle privately, funded through HSP, with contracts on HashKey Chain. Competitors see neither the price nor who paid whom.", ko: "에이전트는 암호화된 채널에서 협상하고 HSP로 자금을 받아 HashKey Chain의 컨트랙트에서 비공개로 정산합니다. 경쟁자는 가격도, 누가 누구에게 지불했는지도 볼 수 없습니다." })}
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

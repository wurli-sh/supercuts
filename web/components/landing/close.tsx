import { Arrow, ButtonLink, IconCell } from "@/components/ui/button";
import { CopyCommand } from "@/components/ui/copy-command";
import { Mark } from "@/components/site/mark";
import { DOCS_URL, SETUP_COMMAND } from "@/lib/site";
import { tr, type Text } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n-server";

/** Centered closing statement with mono CTAs and the setup command. */
export async function Close() {
  const lang = await getLocale();
  const t = (x: Text) => tr(lang, x);
  return (
    <section aria-labelledby="close-title" className="wrap grid justify-items-center gap-6 pt-28 text-center">
      <h2 id="close-title" className="max-w-3xl text-4xl font-medium tracking-tight text-balance text-ink md:text-display">
        {t({ en: "Privacy without proof", ko: "증명 없는 프라이버시는" })}{" "}
        <br />
        <span className="text-ink-faint">{t({ en: "is just a promise.", ko: "약속일 뿐입니다." })}</span>
      </h2>
      <p className="max-w-md text-base leading-7 text-ink-soft">{t({ en: "Supercuts binds each deal's signed terms to a zero-knowledge proof. Outsiders can't read your vendors or prices, and an auditor can still check the deal you disclose. Point your agent at it and try a deal on mainnet.", ko: "Supercuts는 거래마다 서명된 조건을 영지식 증명에 묶습니다. 외부인은 거래처와 가격을 읽을 수 없고, 감사인은 공개된 거래를 검증할 수 있습니다. 에이전트를 연결해 메인넷에서 거래해 보세요." })}</p>
      <div className="flex flex-wrap justify-center gap-3">
        <ButtonLink href="/explorer" variant="mono" size="lg">
          <IconCell>
            <Mark className="h-3" />
          </IconCell>
          {t({ en: "Open the explorer", ko: "익스플로러 열기" })}
        </ButtonLink>
        <ButtonLink href={DOCS_URL} variant="mono-outline" size="lg">
          {t({ en: "Read the docs", ko: "문서 읽기" })} <Arrow />
        </ButtonLink>
      </div>
      <CopyCommand command={SETUP_COMMAND} />
      <div className="grid justify-items-center gap-3 pt-4">
        <p className="text-xs text-ink-faint">{t({ en: "Built for the HSK Chain Horizon Hackathon, Seoul · Mainnet, unaudited", ko: "HSK Chain Horizon 해커톤 서울을 위해 제작 · 메인넷, 감사 미실시" })}</p>
      </div>
    </section>
  );
}

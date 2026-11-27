import { Arrow, ButtonLink, IconCell } from "@/components/ui/button";
import { CopyCommand } from "@/components/ui/copy-command";
import { Mark } from "@/components/site/mark";
import { DOCS_URL, SETUP_COMMAND } from "@/lib/site";
import { tr, type Text } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n-server";

/** supermemory's closing statement: centered, two-tone, mono CTAs and the setup command. */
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
      <p className="max-w-md text-base leading-7 text-ink-soft">{t({ en: "Supercuts gives every deal a zero-knowledge proof and every outsider nothing to read. Point your agent at it and try a deal on mainnet.", ko: "Supercuts는 모든 거래에 영지식 증명을 붙이고, 외부인에게는 읽을 것을 하나도 남기지 않습니다. 에이전트를 연결해 메인넷에서 거래해 보세요." })}</p>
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

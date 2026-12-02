import { ArrowUpRight } from "lucide-react";
import type { Deployment } from "@/lib/generated/config";
import { Statement } from "@/components/site/section";
import { shortHex } from "@/lib/deployments";
import { GITHUB_URL } from "@/lib/site";
import { localizedPath, tr, type Text } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n-server";

const FAQ_REST: readonly { q: Text; a: Text }[] = [
  { q: { en: "What exactly stays private?", ko: "정확히 무엇이 비공개로 유지되나요?" }, a: { en: "In shielded mode: the negotiation, the price and who paid whom. Deposits into the pool and withdrawals out of it are public and use fixed amounts.", ko: "차폐 모드에서는 협상 내용, 가격, 누가 누구에게 지불했는지가 비공개입니다. 풀로의 입금과 풀에서의 출금은 공개되며 고정 금액만 사용합니다." } },
  { q: { en: "Who has to be trusted?", ko: "누구를 신뢰해야 하나요?" }, a: { en: "The relayer for liveness only: it can delay a transaction but cannot move funds or see who it is for. The passport attester sets seller tiers. The circuits and the hackathon trusted setup are unaudited.", ko: "릴레이어는 가용성만 책임집니다. 트랜잭션을 지연시킬 수는 있지만 자금을 옮기거나 누구를 위한 것인지 볼 수 없습니다. 패스포트 증명자는 판매자 등급을 정합니다. 회로와 해커톤 신뢰 설정은 감사를 받지 않았습니다." } },
  { q: { en: "Where does HSP come in?", ko: "HSP는 어디에 쓰이나요?" }, a: { en: "HSP funds the buyer's private balance and carries public-mode payments. It never sees the negotiation or the shielded transfer.", ko: "HSP는 구매자의 비공개 잔액을 충전하고 공개 모드 결제를 처리합니다. 협상이나 차폐 전송은 전혀 보지 못합니다." } },
  { q: { en: "Can an auditor see everything?", ko: "감사인은 모든 것을 볼 수 있나요?" }, a: { en: "No. An agent discloses one deal to one auditor key. The auditor can verify that deal against the chain and learns nothing about any other.", ko: "아닙니다. 에이전트는 하나의 거래를 하나의 감사인 키에만 공개합니다. 감사인은 그 거래를 체인과 대조해 검증할 수 있고, 다른 거래에 대해서는 아무것도 알 수 없습니다." } },
  { q: { en: "Has it been audited?", ko: "감사를 받았나요?" }, a: { en: "No. Supercuts is a hackathon build. Don't use it with money you can't lose.", ko: "아닙니다. Supercuts는 해커톤 빌드입니다. 잃어도 괜찮은 금액으로만 사용하세요." } },
];

function Ext({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (!href) return <span className="text-night-muted">{children}</span>;
  const external = /^https?:/.test(href);
  return (
    <a href={href} {...(external ? { target: "_blank", rel: "noreferrer" } : {})} className="group inline-flex items-center gap-1 text-night-ink transition-colors duration-200 ease-out hover:text-blue-ice">
      {children} <ArrowUpRight aria-hidden className="size-3.5 shrink-0 motion-safe:transition-transform duration-200 motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5" />
    </a>
  );
}

/** Dark section with deployment details and the FAQ. */
export async function VerifyBand({ deployment }: { deployment: Deployment | null }) {
  const lang = await getLocale();
  const t = (x: Text) => tr(lang, x);
  const network = deployment ? deployment.label : "Not deployed";
  const addr = (a: string) => (deployment?.explorer ? `${deployment.explorer}/address/${a}` : null);
  const faq = [
    {
      q: t({ en: "Is this live on mainnet?", ko: "메인넷에서 운영 중인가요?" }),
      a: deployment?.mainnet
        ? t({ en: "The contracts are deployed on HashKey Chain mainnet. The addresses on this page link to them on Blockscout.", ko: "네. 컨트랙트는 HashKey Chain 메인넷에 배포되어 있습니다. 이 페이지의 주소는 Blockscout의 해당 컨트랙트로 연결됩니다." })
        : t({ en: "Not yet. Today the contracts and services run on HashKey Chain testnet (chain 133). Mainnet (chain 177) is next, once the testnet runs pass their checks. The explorer already has a mainnet view that fills in when it lands.", ko: "아직입니다. 현재 컨트랙트와 서비스는 HashKey Chain 테스트넷(체인 133)에서 운영됩니다. 테스트넷 실행이 검증을 통과하면 메인넷(체인 177)으로 이어집니다." }),
    },
    ...FAQ_REST.map((f) => ({ q: t(f.q), a: t(f.a) })),
  ];
  return (
    <section id="verify" aria-labelledby="verify-title" className="mt-24 bg-night py-24 text-night-ink">
      <div className="wrap grid gap-14">
        <div className="grid gap-4">
          <Statement id="verify-title" night muted={t({ en: "Every address, on chain.", ko: "모든 주소가 체인 위에 있습니다." })}>
            {t({ en: "Check it yourself.", ko: "직접 확인하세요." })}
          </Statement>
          <p className="max-w-xl text-sm leading-6 text-night-muted" data-testid="verify-network">
            {deployment
              ? deployment.mainnet
                ? t({ en: `Contracts on HashKey Chain ${network.toLowerCase()}.`, ko: `HashKey Chain 메인넷(체인 ${deployment.chainId})의 컨트랙트.` })
                : t({ en: `Contracts on HashKey Chain ${network.toLowerCase()}. Mainnet (chain 177) addresses replace these once deployed.`, ko: `HashKey Chain 테스트넷(체인 ${deployment.chainId})의 컨트랙트. 메인넷(체인 177)에 배포되면 그 주소로 바뀝니다.` })
              : t({ en: "Contracts are not deployed yet.", ko: "컨트랙트가 아직 배포되지 않았습니다." })}
          </p>
          <p className="flex flex-wrap gap-x-6 gap-y-2 font-mono text-xs text-night-muted">
            {deployment ? (
              <>
                <Ext href={addr(deployment.pool)}>{t({ en: "Pool", ko: "풀" })} {shortHex(deployment.pool)}</Ext>
                <Ext href={addr(deployment.passport)}>{t({ en: "Passport", ko: "패스포트" })} {shortHex(deployment.passport)}</Ext>
              </>
            ) : null}
            <Ext href={localizedPath("/explorer", lang)}>{t({ en: "Watch the pool live", ko: "풀 실시간 보기" })}</Ext>
            <Ext href={GITHUB_URL}>{t({ en: "Read the source", ko: "소스 코드 보기" })}</Ext>
          </p>
        </div>
        <div className="grid gap-6 border-t border-night-line pt-10 md:grid-cols-12">
          <p className="text-sm leading-6 text-night-muted md:col-span-4">
            {t({ en: "Questions people ask before trusting a private payment rail. Short answers; the", ko: "비공개 결제 레일을 신뢰하기 전에 사람들이 묻는 질문입니다. 짧은 답변이며, 자세한 내용은" })}{" "}
            <a href={`${GITHUB_URL}/blob/main/docs/privacy-model.md`} target="_blank" rel="noreferrer" className="text-night-ink underline decoration-night-line underline-offset-4 hover:decoration-night-ink">
              {t({ en: "privacy model", ko: "프라이버시 모델" })}
            </a>
            {t({ en: " has the long ones.", ko: "에 있습니다." })}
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

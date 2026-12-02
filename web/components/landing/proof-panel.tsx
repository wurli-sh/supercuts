"use client";

import Link from "next/link";
import type { Route } from "next";
import { useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { Eyebrow } from "@/components/site/section";
import { Redacted } from "@/components/ui/redacted";
import { UsdcAmount } from "@/components/ui/usdc-amount";
import { cn } from "@/lib/cn";
import { localizedPath, type Text } from "@/lib/i18n";
import { useLocale, useT } from "@/components/locale-provider";

type Viewer = "agents" | "competitor" | "auditor";
type Cell = { state: "show" | "partial" | "hide"; text: ReactNode };

const VIEWERS: readonly { value: Viewer; label: Text; line: Text; headline: Text; seen: Text }[] = [
  { value: "agents", label: { en: "The agents", ko: "에이전트" }, headline: { en: "The two agents see everything they signed.", ko: "두 에이전트는 서명한 모든 내용을 봅니다." }, line: { en: "The buyer and the seller see the full terms they both agreed to.", ko: "구매자와 판매자는 함께 합의한 조건 전체를 봅니다." }, seen: { en: "One deal, as the agents see it", ko: "에이전트가 보는 하나의 거래" } },
  { value: "competitor", label: { en: "A competitor", ko: "경쟁자" }, headline: { en: "A competitor sees a deposit and a commitment.", ko: "경쟁자는 입금 하나와 커밋먼트 하나만 봅니다." }, line: { en: "A fixed deposit into the pool and an opaque commitment. No amount, no payee.", ko: "풀로의 고정 금액 입금과 불투명한 커밋먼트뿐입니다. 금액도 수취인도 없습니다." }, seen: { en: "One deal, as a competitor sees it", ko: "경쟁자가 보는 하나의 거래" } },
  { value: "auditor", label: { en: "An auditor", ko: "감사인" }, headline: { en: "An auditor sees one deal, only when disclosed.", ko: "감사인은 공개된 거래 하나만 봅니다." }, line: { en: "One deal, after an agent discloses it to their key, checked against the chain.", ko: "에이전트가 감사인의 키로 공개한 거래 하나를 체인과 대조해 확인합니다." }, seen: { en: "One deal, as an auditor sees it", ko: "감사인이 보는 하나의 거래" } },
];

function PaymentDirection() {
  const t = useT();
  return (
    <span className="inline-flex items-center gap-1">
      {t({ en: "Buyer agent", ko: "구매자 에이전트" })} <ArrowRight aria-hidden className="size-3.5 shrink-0" /> {t({ en: "seller agent", ko: "판매자 에이전트" })}
    </span>
  );
}
const PAYMENT_DIRECTION = <PaymentDirection />;

/** Field wording follows docs/privacy-model.md. */
const FIELDS: readonly { label: Text; by: Record<Viewer, Cell> }[] = [
  { label: { en: "Service", ko: "서비스" }, by: { agents: { state: "show", text: <Tx en="Translate 12 pages" ko="12페이지 번역" /> }, competitor: { state: "hide", text: "" }, auditor: { state: "show", text: <Tx en="Translate 12 pages" ko="12페이지 번역" /> } } },
  { label: { en: "Agreed price", ko: "합의 가격" }, by: { agents: { state: "show", text: <UsdcAmount amount="37.00" /> }, competitor: { state: "hide", text: "" }, auditor: { state: "show", text: <UsdcAmount amount="37.00" /> } } },
  { label: { en: "Who paid whom", ko: "누가 누구에게 지불했나" }, by: { agents: { state: "show", text: PAYMENT_DIRECTION }, competitor: { state: "hide", text: "" }, auditor: { state: "show", text: PAYMENT_DIRECTION } } },
  { label: { en: "Deposit into the pool", ko: "풀 입금" }, by: { agents: { state: "show", text: <UsdcAmount amount="50.00" /> }, competitor: { state: "show", text: <UsdcAmount amount="50.00" /> }, auditor: { state: "show", text: <UsdcAmount amount="50.00" /> } } },
  { label: { en: "On-chain record", ko: "온체인 기록" }, by: { agents: { state: "show", text: <Tx en="Commitment 0x1f3a…9c07" ko="커밋먼트 0x1f3a…9c07" /> }, competitor: { state: "partial", text: <Tx en="Commitment 0x1f3a…9c07" ko="커밋먼트 0x1f3a…9c07" /> }, auditor: { state: "show", text: <Tx en="Matches the disclosed deal" ko="공개된 거래와 일치" /> } } },
];

/** A translated string inside the static field table (client components read the locale from context). */
function Tx(x: Text) {
  const t = useT();
  return <>{t(x)}</>;
}

/** How many of the five fields each viewer can read, shielded next to a public settlement. */
const VISIBLE: Record<Viewer, number> = { agents: 5, competitor: 1, auditor: 5 };

function Bar({ label, note, value, blue, animate = false }: { label: string; note: string; value: number; blue?: boolean; animate?: boolean }) {
  return (
    <div className="grid gap-1.5">
      <p className="flex items-baseline gap-2 text-sm">
        <span className={cn("font-medium", blue ? "text-blue" : "text-ink")}>{label}</span>
        <span className="text-xs text-ink-faint">{note}</span>
      </p>
      <div className="flex items-center gap-3">
        <div className="h-7 flex-1">
          <div
            aria-hidden
            className={cn("h-full origin-left", animate && "motion-safe:transition-transform duration-200 ease-out", blue ? "bg-blue-strong" : "hatch bg-surface-3")}
            style={{ transform: `scaleX(${value / 5})` }}
          />
        </div>
        <span className={cn("w-14 text-right font-mono text-sm tabular-nums", blue ? "text-blue" : "text-ink")}>{value} / 5</span>
      </div>
    </div>
  );
}

/** Proof panel with blue tabs and a grey details column. */
export function ProofPanel() {
  const t = useT();
  const locale = useLocale();
  const [selection, setSelection] = useState<{ viewer: Viewer; pointer: boolean }>({ viewer: "competitor", pointer: false });
  const { viewer, pointer } = selection;
  const current = VIEWERS.find((v) => v.value === viewer) ?? VIEWERS[1]!;
  return (
    <section id="privacy" aria-labelledby="privacy-title" className="wrap pt-24">
      <div className="grid lg:grid-cols-12">
        <div className="blue-panel relative grid content-between gap-10 p-6 text-white md:p-8 lg:col-span-5">
          <div className="grid gap-4">
            <h2 id="privacy-title" className="text-3xl font-medium tracking-tight text-balance md:text-4xl">
              {t({ en: "What the chain sees", ko: "체인이 보는 것" })}
            </h2>
            <p className="text-sm leading-6 text-white/80">{t({ en: "The same deal, three ways. Pick who is looking and see exactly what they get.", ko: "같은 거래를 세 가지 시선으로. 누가 보는지 고르면 정확히 무엇이 보이는지 알 수 있습니다." })}</p>
          </div>
          <div className="grid gap-3">
            <ul role="list" aria-label={t({ en: "Who is looking", ko: "보는 사람" })} className="grid gap-1">
              {VIEWERS.map((v) => {
                const on = v.value === viewer;
                return (
                  <li key={v.value}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={(event) => setSelection({ viewer: v.value, pointer: event.detail > 0 })}
                      className={cn("w-full border-l-2 py-2 pl-4 text-left text-lg motion-safe:active:scale-[0.99]", on ? "border-white text-white" : "border-transparent text-white/75 hover:text-white")}
                    >
                      {t(v.label)}
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="stack-cell pl-4 text-sm leading-6 text-white/80">
              {VIEWERS.map((v) => <p key={v.value} className={cn(v.value !== viewer && "invisible")}>{t(v.line)}</p>)}
            </div>
          </div>
          <Link href={localizedPath("/explorer", locale) as Route} className="group flex items-center gap-4 bg-white/10 p-3 ring-1 ring-white/20 transition-colors duration-200 ease-out hover:bg-white/15">
            <span className="grid size-12 shrink-0 place-items-center bg-white font-mono text-xs text-blue">{t({ en: "Live", ko: "실시간" })}</span>
            <span className="grid gap-0.5">
              <span className="text-xs text-white/70">{t({ en: "Every event, decoded", ko: "모든 이벤트를 해독해서" })}</span>
              <span className="text-sm font-medium">{t({ en: "See the live pool", ko: "실시간 풀 보기" })} <ArrowRight aria-hidden className="inline-block size-4 align-middle motion-safe:transition-transform duration-200 motion-safe:group-hover:translate-x-0.5" /></span>
            </span>
          </Link>
        </div>

        <div className="grid content-start gap-8 bg-surface-2 p-6 md:p-8 lg:col-span-7">
          <div className="stack-cell">
            {VIEWERS.map((v) => (
              <p key={v.value} className={cn("text-2xl font-medium tracking-tight text-balance text-ink", v.value !== viewer && "invisible")}>
                {t(v.headline)}
              </p>
            ))}
          </div>

          <div className="grid gap-2">
            <Eyebrow>{t(current.seen)}</Eyebrow>
            <dl className="bg-bg px-4 shadow-card" data-testid="privacy-card" data-viewer={viewer}>
              {FIELDS.map((f) => (
                <div key={f.label.en} className="grid h-11 grid-cols-2 items-center gap-4 border-b border-rule text-sm last:border-0">
                  <dt className="text-ink-soft">{t(f.label)}</dt>
                  <dd className="stack-cell justify-items-end font-mono text-xs" data-state={f.by[viewer].state}>
                    {VIEWERS.map((v) => {
                      const cell = f.by[v.value];
                      return (
                        <span key={v.value} className={cn(v.value !== viewer && "invisible")}>
                          {cell.state === "hide" ? <Redacted width="w-24" /> : <span className={cell.state === "partial" ? "text-ink-faint" : "text-ink"}>{cell.text}</span>}
                        </span>
                      );
                    })}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="grid gap-4">
            <Eyebrow>{t({ en: "Fields this viewer can read", ko: "이 사람이 읽을 수 있는 항목" })}</Eyebrow>
            <Bar label={t({ en: "Supercuts, shielded", ko: "Supercuts 차폐 결제" })} note={t({ en: "This deal", ko: "이 거래" })} value={VISIBLE[viewer]} animate={pointer} blue />
            <Bar label={t({ en: "Plain transfer", ko: "일반 전송" })} note={t({ en: "Any chain, public", ko: "모든 체인, 공개" })} value={5} />
          </div>

          <p className="border-t border-line pt-4 text-xs leading-5 text-ink-faint">
            {t({ en: "Deposits and withdrawals use fixed amounts and are public. The relayer can delay a transaction but cannot see who it is for. Timing can still give clues when few agents are active.", ko: "입금과 출금은 고정 금액을 사용하며 공개됩니다. 릴레이어는 트랜잭션을 지연시킬 수 있지만 누구를 위한 것인지는 볼 수 없습니다. 활동하는 에이전트가 적을 때는 타이밍이 단서가 될 수 있습니다." })}
          </p>
        </div>
      </div>
    </section>
  );
}

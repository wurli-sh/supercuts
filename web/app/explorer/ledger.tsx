"use client";

import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, ArrowUpRight, Globe, IdCard, Layers, RefreshCw, ShieldCheck, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { Redacted } from "@/components/ui/redacted";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { formatUnits6, shortNum } from "@/lib/activity";
import type { SerializedActivity } from "@/lib/chain";
import { cn } from "@/lib/cn";
import type { Locale, Text } from "@/lib/i18n";
import { useLocale, useT } from "@/components/locale-provider";

export type FeedEvent = SerializedActivity["summary"]["feed"][number];
type Kind = FeedEvent["kind"];
type Filter = "all" | "shielded" | "public" | "flows" | "agents" | "hsp";

const KIND: Record<Kind, { label: Text; icon: LucideIcon; filter: Exclude<Filter, "all" | "hsp"> | null; learns: Text }> = {
  dealTransferred: { label: { en: "Shielded deal", ko: "차폐 거래" }, icon: ShieldCheck, filter: "shielded", learns: { en: "That some note was spent and a new one created. Not the amount, not the payer, not the payee.", ko: "어떤 노트가 사용되고 새 노트가 만들어졌다는 사실뿐. 금액도, 지불자도, 수취인도 알 수 없습니다." } },
  noteInserted: { label: { en: "Note added", ko: "노트 추가" }, icon: Layers, filter: "shielded", learns: { en: "That the pool grew by one note. Each new note widens the set a spent note could have come from.", ko: "풀에 노트가 하나 늘었다는 사실. 새 노트가 늘수록 사용된 노트의 출처 후보도 넓어집니다." } },
  publicSettlement: { label: { en: "Public settlement", ko: "공개 정산" }, icon: Globe, filter: "public", learns: { en: "Everything: who paid, who was paid, how much, and the deal it settles.", ko: "전부: 누가 지불했는지, 누가 받았는지, 얼마인지, 어떤 거래를 정산하는지." } },
  depositClaimed: { label: { en: "Deposit", ko: "입금" }, icon: ArrowDownToLine, filter: "flows", learns: { en: "That a fixed amount entered the pool. Not which deal it will pay for.", ko: "고정 금액이 풀에 들어왔다는 사실. 어떤 거래에 쓰일지는 알 수 없습니다." } },
  noteWithdrawn: { label: { en: "Withdrawal", ko: "출금" }, icon: ArrowUpFromLine, filter: "flows", learns: { en: "That a fixed amount left the pool to this address. Not which deals earned it.", ko: "고정 금액이 풀에서 이 주소로 나갔다는 사실. 어떤 거래로 번 돈인지는 알 수 없습니다." } },
  registered: { label: { en: "Agent registered", ko: "에이전트 등록" }, icon: IdCard, filter: "agents", learns: { en: "That an agent published a passport: its handle, wallet and endpoint.", ko: "에이전트가 패스포트를 공개했다는 사실: 핸들, 지갑, 엔드포인트." } },
};

const FILTERS: readonly { value: Filter; label: Text }[] = [
  { value: "all", label: { en: "All", ko: "전체" } },
  { value: "shielded", label: { en: "Shielded", ko: "차폐" } },
  { value: "public", label: { en: "Public", ko: "공개" } },
  { value: "flows", label: { en: "In and out", ko: "입출금" } },
  { value: "agents", label: { en: "Agents", ko: "에이전트" } },
  { value: "hsp", label: { en: "Via HSP", ko: "HSP 경유" } },
];

/** Deposits and public settlements whose funding transfer HSP's gateway sent (lib/rails.ts). */
const viaHsp = (e: FeedEvent) => "via" in e && e.via === "hsp";
const matches = (e: FeedEvent, f: Filter) => f === "all" || (f === "hsp" ? viaHsp(e) : KIND[e.kind].filter === f);

function HspTag() {
  return <span className="border border-blue/30 px-1.5 font-mono text-micro tracking-wider whitespace-nowrap text-blue" data-testid="via-hsp">via HSP</span>;
}

function UsdcAmount({ value }: { value: string }) {
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap align-middle">
      {formatUnits6(BigInt(value))}
      <Image src="/icons/usdc.svg" alt="USDC" title="USDC" width={20} height={20} className="size-5 shrink-0" />
    </span>
  );
}

/** "8s ago", "4m ago", "3h ago", "2d ago". Block times can sit a second past our clock, so negatives read as "now". */
function ago(seconds: number, lang: Locale = "en"): string {
  const ko = lang === "ko";
  if (seconds < 5) return ko ? "방금" : "now";
  if (seconds < 60) return ko ? `${seconds}초 전` : `${seconds}s ago`;
  if (seconds < 3_600) return ko ? `${Math.floor(seconds / 60)}분 전` : `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return ko ? `${Math.floor(seconds / 3_600)}시간 전` : `${Math.floor(seconds / 3_600)}h ago`;
  return ko ? `${Math.floor(seconds / 86_400)}일 전` : `${Math.floor(seconds / 86_400)}d ago`;
}

/** Exact UTC time for tooltips and the detail panel: "2026-11-25 13:02:11 UTC". */
const utc = (t: number) => `${new Date(t * 1000).toISOString().slice(0, 19).replace("T", " ")} UTC`;

/**
 * Seconds-resolution clock for relative ages. It starts at the server's fetch time, so the first client render matches
 * the server HTML, then switches to the real clock after mount and ticks every 15 s.
 */
function useNow(fetchedAt: string): number {
  const [now, setNow] = useState(() => Math.floor(Date.parse(fetchedAt) / 1000));
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const id = setInterval(tick, 15_000);
    return () => clearInterval(id);
  }, [fetchedAt]);
  return now;
}

/** What the chain shows for one event, as a single line. Shielded deals carry redaction bars where values would be. */
function Shows({ e }: { e: FeedEvent }) {
  const t = useT();
  switch (e.kind) {
    case "dealTransferred":
      return (
        <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span>{shortNum(BigInt(e.dealCommitment))}</span>
          <span className="inline-flex items-center gap-1.5 text-ink-soft">{t({ en: "Amount", ko: "금액" })} <Redacted width="w-10" /></span>
          <span className="inline-flex items-center gap-1.5 text-ink-soft">{t({ en: "Payee", ko: "수취인" })} <Redacted width="w-10" /></span>
        </span>
      );
    case "publicSettlement":
      return (
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{shortNum(e.from)}</span>
          <ArrowRight className="size-3.5 text-ink-soft" aria-hidden />
          <span>{shortNum(e.to)}</span>
          <span className="font-semibold text-ink"><UsdcAmount value={e.amount} /></span>
        </span>
      );
    case "depositClaimed":
      return <span><UsdcAmount value={e.amount} /> {t({ en: "into the pool", ko: "풀로 입금" })}</span>;
    case "noteWithdrawn":
      return (
        <span className="inline-flex items-center gap-2">
          <UsdcAmount value={e.amount} /> <ArrowRight className="size-3.5 text-ink-soft" aria-hidden /> {shortNum(e.recipient)}
        </span>
      );
    case "noteInserted":
      return <span>#{e.index} · {shortNum(BigInt(e.commitment))}</span>;
    case "registered":
      return <span>{e.handle} · {shortNum(e.wallet)}</span>;
  }
}

export function Ledger({ feed, explorer, head, fetchedAt, onRefresh, refreshing, refreshStatus }: {
  feed: readonly FeedEvent[];
  explorer: string | null;
  head: string;
  fetchedAt: string;
  onRefresh: () => void;
  refreshing: boolean;
  refreshStatus: string;
}) {
  const t = useT();
  const lang = useLocale();
  const now = useNow(fetchedAt);
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<string | null>(null);
  const rows = useMemo(() => feed.filter((e) => matches(e, filter)), [feed, filter]);
  const sel = rows.find((e) => `${e.tx}-${e.logIndex}` === selected) ?? rows[0] ?? null;
  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: feed.length, shielded: 0, public: 0, flows: 0, agents: 0, hsp: 0 };
    for (const e of feed) {
      const f = KIND[e.kind].filter;
      if (f) c[f] += 1;
      if (viaHsp(e)) c.hsp += 1;
    }
    return c;
  }, [feed]);

  return (
    <div className="grid gap-4">
      <SegmentedTabs
        items={FILTERS.filter((f) => f.value !== "hsp" || counts.hsp > 0).map((f) => ({
          value: f.value,
          label: (
            <>
              {t(f.label)}
              <span className={cn("tabular-nums", f.value === filter ? "text-blue" : "text-ink-soft")}>{counts[f.value]}</span>
            </>
          ),
        }))}
        value={filter}
        onValueChange={(v) => {
          setFilter(v);
          setSelected(null);
        }}
        ariaLabel={t({ en: "Filter events", ko: "이벤트 필터" })}
        layoutId="ledger-filter"
        trailing={
          <span className="inline-flex items-center gap-2">
            <span className="font-mono text-micro tracking-wider whitespace-nowrap text-ink-soft max-sm:hidden" data-testid="ledger-head">
              {t({ en: "Head", ko: "최신 블록" })} {Number(head).toLocaleString("en-US")} · {t({ en: "updated", ko: "갱신" })} {ago(Math.max(0, now - Math.floor(Date.parse(fetchedAt) / 1000)), lang)}
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label={t({ en: "Refresh activity", ko: "활동 새로 고침" })}
              title={t({ en: "Refresh activity", ko: "활동 새로 고침" })}
              className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center text-ink-soft transition-[color,transform] duration-150 hover:text-blue active:scale-[0.97] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue motion-reduce:transform-none motion-reduce:transition-none"
            >
              <RefreshCw className={cn("size-3.5", refreshing && "animate-spin motion-reduce:animate-none")} aria-hidden />
            </button>
          </span>
        }
      />
      <p role="status" className={cn("font-mono text-xs text-ink-soft", !/^(Refresh failed|새로 고치지 못했)/.test(refreshStatus) && "sr-only")}>
        {refreshStatus}
      </p>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="overflow-hidden bg-bg shadow-card lg:col-span-2">
          <div className="flex gap-4 border-b border-line px-5 py-3 font-mono text-micro tracking-wider text-ink-soft max-md:hidden">
            <span className="w-24 shrink-0">{t({ en: "Block", ko: "블록" })}</span>
            <span className="w-16 shrink-0">{t({ en: "Age", ko: "경과" })}</span>
            <span className="w-60 shrink-0">{t({ en: "Event", ko: "이벤트" })}</span>
            <span>{t({ en: "What the chain shows", ko: "체인에 보이는 것" })}</span>
          </div>
          <ol className="h-112 overflow-y-auto overscroll-contain" data-testid="ledger" aria-label={t({ en: "Pool and passport events", ko: "풀 및 패스포트 이벤트" })}>
            {rows.length === 0 ? <li className="px-5 py-8 text-sm text-ink-soft">{t({ en: "Nothing of this kind on this network yet.", ko: "이 네트워크에는 아직 이런 이벤트가 없습니다." })}</li> : null}
            {rows.map((e) => {
              const k = KIND[e.kind];
              const Icon = k.icon;
              const on = sel === e;
              return (
                <li key={`${e.tx}-${e.logIndex}`} data-kind={e.kind}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSelected(`${e.tx}-${e.logIndex}`)}
                    className={cn(
                      "grid w-full cursor-pointer gap-1 border-b border-line px-5 py-3 text-left text-sm transition-colors duration-100 outline-none focus-visible:bg-blue-tint md:flex md:items-center md:gap-4",
                      on ? "bg-blue-tint" : "hover:bg-surface",
                    )}
                  >
                    <span className="font-mono text-xs text-ink-soft tabular-nums md:w-24 md:shrink-0">
                      {e.block}
                      {e.time !== null ? <span className="md:hidden"> · {ago(Math.max(0, now - e.time), lang)}</span> : null}
                    </span>
                    <span className="font-mono text-xs text-ink-soft tabular-nums max-md:hidden md:w-16 md:shrink-0" title={e.time !== null ? utc(e.time) : undefined}>
                      {e.time !== null ? (
                        <time dateTime={new Date(e.time * 1000).toISOString()}>{ago(Math.max(0, now - e.time), lang)}</time>
                      ) : (
                        "–"
                      )}
                    </span>
                    <span className="inline-flex items-center gap-2 font-medium md:w-60 md:shrink-0">
                      <Icon className={cn("size-4", e.kind === "publicSettlement" ? "text-ink" : "text-blue")} aria-hidden />
                      {t(k.label)}
                      {viaHsp(e) ? <HspTag /> : null}
                    </span>
                    <span className="min-w-0 font-mono text-xs">
                      <Shows e={e} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>

        <aside className="stack-cell bg-night p-6 text-night-ink max-lg:hidden" aria-live="polite" data-testid="row-detail">
          {sel ? (
            <div className="grid content-start gap-4">
              <p className="font-mono text-micro tracking-wider text-night-muted">
                {t({ en: "Block", ko: "블록" })} {sel.block}
                {sel.time !== null ? ` · ${utc(sel.time)}` : null}
              </p>
              <p className="text-xl font-semibold">{t(KIND[sel.kind].label)}</p>
              <div className="grid gap-2">
                <p className="text-xs font-medium text-night-muted">{t({ en: "What a competitor learns", ko: "경쟁자가 알게 되는 것" })}</p>
                <p className="text-sm leading-6">{t(KIND[sel.kind].learns)}</p>
              </div>
              {viaHsp(sel) && "fundingTx" in sel && sel.fundingTx ? (
                <div className="grid gap-2" data-testid="hsp-funding">
                  <p className="text-xs font-medium text-night-muted">{t({ en: "Paid through HSP", ko: "HSP로 결제" })}</p>
                  <p className="text-sm leading-6">
                    {sel.kind === "depositClaimed"
                      ? t({ en: "HSP's gateway sent the transfer that funded this deposit: the buyer paid an HSP order whose payee was the pool's deposit vault.", ko: "HSP 게이트웨이가 이 입금을 채운 이체를 보냈습니다. 구매자가 풀의 입금 금고를 수취인으로 한 HSP 주문을 결제했습니다." })
                      : t({ en: "HSP's gateway sent this payment: the buyer paid the seller's HSP order.", ko: "HSP 게이트웨이가 이 결제를 보냈습니다. 구매자가 판매자의 HSP 주문을 결제했습니다." })}
                  </p>
                  {explorer ? (
                    <a href={`${explorer}/tx/${sel.fundingTx}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs underline-offset-4 hover:underline">
                      {shortNum(sel.fundingTx, 10, 8)} <ArrowUpRight className="size-3.5" aria-hidden />
                    </a>
                  ) : (
                    <p className="font-mono text-xs break-all text-night-ink">{sel.fundingTx}</p>
                  )}
                </div>
              ) : null}
              <div className="grid gap-1">
                <p className="text-xs font-medium text-night-muted">{t({ en: "Transaction", ko: "트랜잭션" })}</p>
                {explorer ? (
                  <a href={`${explorer}/tx/${sel.tx}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs underline-offset-4 hover:underline">
                    {shortNum(sel.tx, 10, 8)} <ArrowUpRight className="size-3.5" aria-hidden />
                  </a>
                ) : (
                  <p className="font-mono text-xs break-all text-night-ink">{sel.tx}</p>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-night-muted">{t({ en: "Select an event to see what it gives away.", ko: "이벤트를 선택하면 무엇이 드러나는지 볼 수 있습니다." })}</p>
          )}
        </aside>
      </div>
    </div>
  );
}

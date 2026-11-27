"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert } from "lucide-react";
import type { SerializedActivity } from "@/lib/chain";
import { EXPLORER_NETWORKS, type Deployment, type ExplorerNetwork } from "@/lib/deployments";
import { SegmentedTabs } from "@/components/ui/segmented-tabs";
import { numberWords } from "@/lib/words";
import { HighlightedText } from "@/components/ui/highlighted-text";
import { Skeleton } from "@/components/ui/skeleton";
import { Ledger } from "./ledger";
import { useLocale, useT } from "@/components/locale-provider";

/** "One note" / "nine notes": a count in words with its noun agreeing; `capital` for the start of a sentence. */
const words = (n: number, one: string, many: string, capital = true) => `${numberWords(n, capital)} ${n === 1 ? one : many}`;

/** A network switch shows the skeleton for at least this long, so the change reads as a reload rather than a flicker. */
const SWITCH_SKELETON_MS = 1_000;
/** When the last network switch started. Module scope, so the remounted page (keyed by network) keeps the skeleton up. */
let switchStartedAt = 0;

/** Placeholders for the sentence, its sub-line and the ledger, shaped like them so nothing jumps when data arrives. */
function SwitchSkeleton({ part }: { part: "sentence" | "ledger" }) {
  return part === "sentence" ? (
    <div className="grid gap-3" data-testid="switch-skeleton">
      <Skeleton className="h-12 w-full max-w-3xl" />
      <Skeleton className="h-5 w-96 max-w-full" />
    </div>
  ) : (
    <div className="grid gap-4">
      <Skeleton className="h-11 w-96 max-w-full" />
      <Skeleton className="h-124 w-full" />
    </div>
  );
}

/** Mainnet and the real testnet deployment, one at a time (D-37); the mock-USDC smoke run is not listed. */
export function ExplorerContent({ network, deployment: d, initialData }: { network: ExplorerNetwork; deployment: Deployment | null; initialData: SerializedActivity | null }) {
  const t = useT();
  const lang = useLocale();
  const netName = (n: ExplorerNetwork) => t({ en: n.label, ko: n.key === "mainnet" ? "메인넷" : "테스트넷" });
  const router = useRouter();
  const [switching, startSwitch] = useTransition();
  const [data, setData] = useState(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshStatus, setRefreshStatus] = useState("");
  const inFlight = useRef(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const s = data?.summary;
  // the skeleton covers the route change (`switching`) and then holds until SWITCH_SKELETON_MS after the click
  const [holding, setHolding] = useState(() => Date.now() - switchStartedAt < SWITCH_SKELETON_MS);
  useEffect(() => {
    if (!holding) return;
    const t = setTimeout(() => setHolding(false), Math.max(0, SWITCH_SKELETON_MS - (Date.now() - switchStartedAt)));
    return () => clearTimeout(t);
  }, [holding]);
  const loading = switching || holding;

  async function refresh() {
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    setRefreshStatus(t({ en: "Refreshing activity…", ko: "활동을 새로 고치는 중…" }));
    const request = new AbortController();
    controller.current = request;
    const timeout = setTimeout(() => request.abort(), 30_000);
    try {
      const response = await fetch(`/api/pool-activity?net=${encodeURIComponent(network.name)}`, { cache: "no-store", signal: request.signal });
      if (!response.ok) throw new Error("Activity unavailable");
      const next: SerializedActivity = await response.json();
      setData(next);
      setRefreshStatus(next.fetchedAt === data?.fetchedAt ? t({ en: "Activity is up to date.", ko: "활동이 최신 상태입니다." }) : t({ en: "Activity refreshed.", ko: "활동을 새로 고쳤습니다." }));
    } catch {
      setRefreshStatus(t({ en: "Refresh failed. Try again.", ko: "새로 고치지 못했습니다. 다시 시도하세요." }));
    } finally {
      clearTimeout(timeout);
      inFlight.current = false;
      setRefreshing(false);
    }
  }

  return (
    <div className="wrap grid gap-10 pt-16 pb-8 lg:pt-20" aria-busy={loading}>
      <header className="grid gap-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <p className="font-mono text-micro tracking-wider text-blue">{t({ en: "Pool explorer", ko: "풀 익스플로러" })}</p>
          <SegmentedTabs
            ariaLabel={t({ en: "Network", ko: "네트워크" })}
            layoutId="explorer-network"
            variant="panel"
            value={network.key}
            items={EXPLORER_NETWORKS.map((n) => ({
              value: n.key,
              label: (
                <>
                  {netName(n)}
                  {/* ink-soft on the pale active panel keeps 4.5:1; ink-faint on white elsewhere */}
                  <span className={n.key === network.key ? "text-ink-soft" : "text-ink-faint"}>{t({ en: `· chain ${n.chainId}`, ko: `· 체인 ${n.chainId}` })}</span>
                </>
              ),
            }))}
            onValueChange={(key) => {
              if (key !== network.key) switchStartedAt = Date.now();
              if (key !== network.key) startSwitch(() => router.push(`/explorer?network=${key}`, { scroll: false }));
            }}
          />
        </div>

        {loading ? (
          <SwitchSkeleton part="sentence" />
        ) : (
        <h1 className="max-w-4xl text-3xl leading-snug font-medium tracking-tight text-balance md:text-statement" data-testid="explorer-sentence">
          {s && lang === "ko" ? (
            <>
              <HighlightedText>{`노트 ${s.counts.notes}개`}</HighlightedText>가{" "}
              <span className="whitespace-nowrap">
                <HighlightedText variant="soft" delay={0.12}>
                  {`차폐 거래 ${s.counts.deals}건`}
                </HighlightedText>
                을 숨깁니다.
              </span>{" "}
              <span className="text-ink-faint">{`공개 정산은 ${s.counts.publicSettlements}건입니다.`}</span>
            </>
          ) : s ? (
            <>
              <HighlightedText>{words(s.counts.notes, "note", "notes")}</HighlightedText> {s.counts.notes === 1 ? "hides" : "hide"}{" "}
              <span className="whitespace-nowrap">
                <HighlightedText variant="soft" delay={0.12}>
                  {words(s.counts.deals, "shielded deal", "shielded deals", false)}
                </HighlightedText>
                .
              </span>{" "}
              <span className="text-ink-faint">
                {words(s.counts.publicSettlements, "settlement is", "settlements are")} public.
              </span>
            </>
          ) : d ? (
            t({ en: "What the pool gives away", ko: "풀이 드러내는 것" })
          ) : (
            <>
              {t({ en: "Mainnet is next.", ko: "메인넷이 다음입니다." })} <span className="text-ink-faint">{t({ en: "The pool is live on testnet.", ko: "풀은 테스트넷에서 운영 중입니다." })}</span>
            </>
          )}
        </h1>
        )}

        {data?.fixture ? (
          <p className="inline-flex w-fit items-center gap-2 border border-line bg-surface px-4 py-2 text-sm text-ink" data-testid="fixture-notice">
            <CircleAlert className="size-4" aria-hidden />
            {t({ en: "Test fixture data. This page is running in e2e mode, not reading the chain.", ko: "테스트 픽스처 데이터입니다. 이 페이지는 체인을 읽지 않는 e2e 모드로 실행 중입니다." })}
          </p>
        ) : null}
      </header>

      {loading ? (
        <SwitchSkeleton part="ledger" />
      ) : !d ? (
        <div className="grid max-w-2xl gap-3 border-l-2 border-blue bg-surface px-5 py-4 text-sm leading-6 text-ink" data-testid="network-not-deployed">
          <p>
            {t({ en: `The contracts are not on ${network.label.toLowerCase()} (chain ${network.chainId}) yet. They deploy once the testnet runs pass their checks, and this view then reads the pool live.`, ko: `컨트랙트가 아직 ${netName(network)}(체인 ${network.chainId})에 없습니다. 테스트넷 실행이 검증을 통과하면 배포되고, 이 화면은 그때부터 풀을 실시간으로 읽습니다.` })}
          </p>
          {network.key !== "testnet" ? (
            <button type="button" onClick={() => startSwitch(() => router.push("/explorer?network=testnet", { scroll: false }))} className="w-fit cursor-pointer font-medium text-blue underline decoration-blue/30 underline-offset-4 transition-colors duration-200 ease-out hover:decoration-blue">
              {t({ en: "Watch the testnet pool", ko: "테스트넷 풀 보기" })}
            </button>
          ) : null}
        </div>
      ) : !data ? (
        <p className="border-l-2 border-ink bg-surface px-5 py-4 text-sm text-ink" data-testid="chain-error">
          {t({ en: `Chain unreachable. The ${d.label} RPC did not answer, so nothing is shown rather than old or made-up numbers. Try again in a minute.`, ko: `체인에 연결할 수 없습니다. ${netName(network)} RPC가 응답하지 않아, 오래되었거나 지어낸 숫자 대신 아무것도 표시하지 않습니다. 잠시 후 다시 시도하세요.` })}
        </p>
      ) : (
        <Ledger feed={data.summary.feed} explorer={d.explorer} head={data.head} fetchedAt={data.fetchedAt} onRefresh={refresh} refreshing={refreshing} refreshStatus={refreshStatus} />
      )}
      {d && !d.explorer && data ? <p className="font-mono text-xs text-ink-soft">{t({ en: "This network has no working block explorer, so transaction hashes are shown in full instead of linked.", ko: "이 네트워크에는 작동하는 블록 익스플로러가 없어 트랜잭션 해시를 링크 대신 전체로 표시합니다." })}</p> : null}
    </div>
  );
}

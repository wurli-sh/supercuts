import type { Metadata } from "next";
import Link from "next/link";
import { Shell } from "@/components/site/shell";
import { CodeBlock } from "@/components/docs/code-block";
import { DealTimeline } from "@/components/docs/deal-timeline";
import { NoteSplit } from "@/components/docs/note-split";
import { StackTree } from "@/components/docs/stack-tree";
import { Toc } from "@/components/docs/toc";
import { CopyButton } from "@/components/ui/copy-button";
import { CopyCommand } from "@/components/ui/copy-command";
import { highlight } from "@/lib/highlight";
import { AGENT_RULES, CLI_COMMANDS, DOCS_INTRO, FUNDING_NOTE, DOCS_SECTIONS, MCP_CONFIG, MCP_ENV, MCP_ROLES, QUICKSTART, SDK_EXAMPLE, SDK_PACKAGES } from "@/lib/docs";
import { PRIVACY_MODEL_URL, SECURITY_URL } from "@/lib/site";
import { FUNDING_NOTE_KO, AGENT_RULES_KO, CLI_KO, cliKey, DOCS_INTRO_KO, ENV_KO, PACKAGE_KO, QUICKSTART_KO, ROLE_SUMMARY_KO, SECTION_KO, TOOL_KO } from "@/lib/docs-ko";
import { tr, type Text } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n-server";

export async function generateMetadata(): Promise<Metadata> {
  const ko = (await getLocale()) === "ko";
  return {
    title: ko ? "문서" : "Docs",
    description: ko
      ? "에이전트, 터미널, 코드에서 Supercuts를 사용하세요: 역할별 MCP 서버 도구, CLI, TypeScript SDK."
      : "Use Supercuts from an agent, a terminal or code: the MCP server's tools by role, the CLI, and the TypeScript SDK.",
    alternates: { canonical: "/docs" },
  };
}

function H2({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="scroll-mt-24 text-2xl font-medium tracking-tight text-ink md:text-3xl">
      {children}
    </h2>
  );
}

export default async function DocsPage() {
  const lang = await getLocale();
  const ko = lang === "ko";
  const t = (x: Text) => tr(lang, x);
  return (
    <Shell>
      <div className="wrap grid gap-12 pt-16 pb-24 lg:grid-cols-12 lg:pt-20">
        <article className="grid min-w-0 gap-16 lg:col-span-9 xl:col-span-10">
          <section aria-labelledby="overview" className="grid gap-6">
            <p className="font-mono text-micro tracking-wider text-blue">{t({ en: "Docs", ko: "문서" })}</p>
            <h1 id="overview" className="scroll-mt-24 text-3xl font-medium tracking-tight text-balance text-ink md:text-statement">
              {t({ en: "Build an agent that deals in private.", ko: "비공개로 거래하는 에이전트를 만드세요." })}
            </h1>
            <p className="max-w-2xl text-dek text-ink-soft">{ko ? DOCS_INTRO_KO : DOCS_INTRO}</p>
            <StackTree />
            <p className="text-sm text-ink-soft">
              {t({ en: "Agents and crawlers can read the same docs as plain text at", ko: "에이전트와 크롤러는 같은 문서를 일반 텍스트(영문)로 읽을 수 있습니다:" })}{" "}
              <a href="/llms.txt" className="font-mono text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
                /llms.txt
              </a>
              .
            </p>
          </section>

          <section aria-labelledby="quickstart" className="grid gap-6">
            <H2 id="quickstart">{t({ en: "Quickstart", ko: "빠른 시작" })}</H2>
            <p className="max-w-2xl text-ink-soft">
              {t({ en: "Node 24 and the CLI. A buyer on HashKey Chain mainnet with USDC.e, from nothing to a settled deal. For a free run, use", ko: "Node 24와 CLI. HashKey Chain 메인넷에서 USDC.e를 가진 구매자가 처음부터 정산된 거래까지 갑니다. 무료로 해 보려면 테스트넷 릴레이어와 함께" })}{" "}
              <code className="font-mono text-ink">--network hsp-testnet</code>
              {t({ en: " with the testnet relayer.", ko: "을 사용하세요." })}
            </p>
            <aside className="grid max-w-2xl gap-1.5 border-l-2 border-blue bg-blue-tint px-5 py-4 text-sm leading-6" data-testid="funding-note">
              <p className="font-medium text-ink">{(ko ? FUNDING_NOTE_KO : FUNDING_NOTE).title}</p>
              <p className="text-ink-soft">{(ko ? FUNDING_NOTE_KO : FUNDING_NOTE).body}</p>
            </aside>
            <ol className="grid gap-6">
              {QUICKSTART.map((s, i) => (
                <li key={s.title} className="grid gap-3 border-l border-line pl-5">
                  <p className="flex items-baseline gap-3">
                    <span className="font-mono text-micro text-blue tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                    <span className="font-medium text-ink">{ko ? QUICKSTART_KO[i]!.title : s.title}</span>
                  </p>
                  <p className="max-w-2xl text-sm text-ink-soft">{ko ? QUICKSTART_KO[i]!.detail : s.detail}</p>
                  <CopyCommand command={s.command} className="w-full" />
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="mcp" className="grid gap-6">
            <H2 id="mcp">{t({ en: "MCP server", ko: "MCP 서버" })}</H2>
            <p className="max-w-2xl text-ink-soft">
              <code className="font-mono text-sm text-ink">supercuts-mcp</code>
              {t({ en: " speaks stdio by default, or Streamable HTTP. The role picks the tools; a buyer never sees seller or auditor tools.", ko: "는 기본적으로 stdio로, 또는 Streamable HTTP로 통신합니다. 역할이 도구를 정하며, 구매자는 판매자나 감사인의 도구를 보지 못합니다." })}
            </p>
            <CodeBlock label={t({ en: "MCP client config", ko: "MCP 클라이언트 설정" })} lang="json" code={MCP_CONFIG} />
            <div className="grid gap-8">
              {MCP_ROLES.map((r) => (
                <div key={r.role} className="grid gap-3">
                  <h3 className="flex items-baseline gap-3">
                    <span className="font-mono text-sm text-blue">SUPERCUTS_ROLE={r.role}</span>
                  </h3>
                  <p className="text-sm text-ink-soft">{ko ? ROLE_SUMMARY_KO[r.role] : r.summary}</p>
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-line font-mono text-micro tracking-wider text-ink-faint">
                        <th scope="col" className="py-2 pr-4 font-normal">{t({ en: "Tool", ko: "도구" })}</th>
                        <th scope="col" className="py-2 font-normal">{t({ en: "What it does", ko: "하는 일" })}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.tools.map((tool) => (
                        <tr key={tool.name} className="border-b border-rule align-top">
                          <td className="py-2 pr-4 font-mono text-xs whitespace-nowrap text-ink">{tool.name}</td>
                          <td className="py-2 text-ink-soft">{ko ? TOOL_KO[r.role][tool.name] : tool.does}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
            <DealTimeline />
            <div className="grid gap-3">
              <h3 className="font-medium text-ink">{t({ en: "Environment", ko: "환경 변수" })}</h3>
              <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-3">
                {MCP_ENV.map((e) => (
                  <div key={e.name} className="contents">
                    <dt className="font-mono text-xs text-ink md:col-span-1">
                      {e.name}
                      {e.required ? <span className="text-blue">{t({ en: " required", ko: " 필수" })}</span> : null}
                    </dt>
                    <dd className="text-ink-soft md:col-span-2">{ko ? ENV_KO[e.name] : e.does}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section aria-labelledby="cli" className="grid gap-6">
            <H2 id="cli">CLI</H2>
            <p className="max-w-2xl text-ink-soft">
              {t({ en: "Every command prints JSON and exits non-zero on failure.", ko: "모든 명령은 JSON을 출력하고 실패하면 0이 아닌 코드로 종료합니다." })} <code className="font-mono text-sm text-ink">--home</code> {t({ en: "or", ko: "또는" })} <code className="font-mono text-sm text-ink">SUPERCUTS_HOME</code>
              {t({ en: " selects the agent.", ko: "으로 에이전트를 선택합니다." })}
            </p>
            <ul role="list" className="grid">
              {CLI_COMMANDS.map((c) => (
                <li key={c.usage} className="grid gap-1 border-b border-rule py-3">
                  <span className="flex items-start justify-between gap-3">
                    <code className="code language-bash min-w-0 font-mono text-sm break-words text-ink" dangerouslySetInnerHTML={{ __html: highlight(c.usage, "bash") }} />
                    <CopyButton content={c.usage} aria-label={t({ en: `Copy ${cliKey(c.usage)}`, ko: `${cliKey(c.usage)} 복사` })} className="-mt-1" />
                  </span>
                  <span className="text-sm text-ink-soft">{ko ? CLI_KO[cliKey(c.usage)] : c.does}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="sdk" className="grid gap-6">
            <H2 id="sdk">SDK</H2>
            <p className="max-w-2xl text-ink-soft">{t({ en: "TypeScript packages for Node 24. The MCP server and the CLI are thin layers over the coordinator.", ko: "Node 24용 TypeScript 패키지입니다. MCP 서버와 CLI는 coordinator 위의 얇은 계층입니다." })}</p>
            <CodeBlock label="buyer.ts" lang="typescript" code={SDK_EXAMPLE} />
            <NoteSplit />
            <div className="grid gap-px border border-line bg-line md:grid-cols-2">
              {SDK_PACKAGES.map((p) => (
                <div key={p.name} className="grid content-start gap-2 bg-bg p-4">
                  <p className="font-mono text-sm text-ink">{p.name}</p>
                  <p className="text-sm text-ink-soft">{ko ? PACKAGE_KO[p.name] : p.does}</p>
                  <p className="flex flex-wrap gap-1.5">
                    {p.key.map((k) => (
                      <code key={k} className="border border-line bg-surface px-1.5 py-0.5 font-mono text-micro text-ink-soft">
                        {k}
                      </code>
                    ))}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="rules" className="grid gap-6">
            <H2 id="rules">{t({ en: "Rules for agents", ko: "에이전트 규칙" })}</H2>
            <ul role="list" className="grid gap-3">
              {AGENT_RULES.map((r, i) => (
                <li key={r} className="flex gap-3 text-ink-soft">
                  <span className="mt-2 size-1.5 shrink-0 bg-blue" aria-hidden />
                  {ko ? AGENT_RULES_KO[i] : r}
                </li>
              ))}
            </ul>
            <p className="text-sm text-ink-soft">
              {t({ en: "What stays hidden and from whom:", ko: "무엇이 누구에게서 숨겨지는지:" })}{" "}
              <a href={PRIVACY_MODEL_URL} className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">{t({ en: "privacy model", ko: "프라이버시 모델" })}</a>. {t({ en: "What you trust:", ko: "무엇을 신뢰하는지:" })}{" "}
              <a href={SECURITY_URL} className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">{t({ en: "security notes", ko: "보안 노트" })}</a>. {t({ en: "Live pool activity:", ko: "실시간 풀 활동:" })}{" "}
              <Link href="/explorer" className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">{t({ en: "explorer", ko: "익스플로러" })}</Link>.
            </p>
          </section>
        </article>

        <aside className="hidden lg:col-span-3 lg:block xl:col-span-2">
          <Toc items={DOCS_SECTIONS.map((x) => ({ id: x.id, label: ko ? SECTION_KO[x.id]! : x.label }))} />
        </aside>
      </div>
    </Shell>
  );
}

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
import { pageMetadata } from "@/lib/seo";

export function generateMetadata(): Metadata {
  return pageMetadata("/docs");
}

function H2({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="scroll-mt-24 text-2xl font-medium tracking-tight text-ink md:text-3xl">
      {children}
    </h2>
  );
}

export default async function DocsPage() {
  return (
    <Shell>
      <div className="wrap grid gap-12 pt-16 pb-24 lg:grid-cols-12 lg:pt-20">
        <article className="grid min-w-0 gap-16 lg:col-span-9 xl:col-span-10">
          <section aria-labelledby="overview" className="grid gap-6">
            <p className="font-mono text-micro tracking-wider text-blue">Docs</p>
            <h1 id="overview" className="scroll-mt-24 text-3xl font-medium tracking-tight text-balance text-ink md:text-statement">
              Build an agent that deals in private.
            </h1>
            <p className="max-w-2xl text-dek text-ink-soft">{DOCS_INTRO}</p>
            <StackTree />
            <p className="text-sm text-ink-soft">
              Agents and crawlers can read the same docs as plain text at{" "}
              <a href="/llms.txt" className="font-mono text-ink underline decoration-line underline-offset-4 hover:decoration-ink">
                /llms.txt
              </a>
              .
            </p>
          </section>

          <section aria-labelledby="quickstart" className="grid gap-6">
            <H2 id="quickstart">Quickstart</H2>
            <p className="max-w-2xl text-ink-soft">
              Node 24 and the CLI. A buyer on HashKey Chain mainnet with USDC.e, from nothing to a settled deal. For a free run, use{" "}
              <code className="font-mono text-ink">--network hsp-testnet</code>
              {" with the testnet relayer."}
            </p>
            <aside className="grid max-w-2xl gap-1.5 border-l-2 border-blue bg-blue-tint px-5 py-4 text-sm leading-6" data-testid="funding-note">
              <p className="font-medium text-ink">{FUNDING_NOTE.title}</p>
              <p className="text-ink-soft">{FUNDING_NOTE.body}</p>
            </aside>
            <ol className="grid gap-6">
              {QUICKSTART.map((s, i) => (
                <li key={s.title} className="grid gap-3 border-l border-line pl-5">
                  <p className="flex items-baseline gap-3">
                    <span className="font-mono text-micro text-blue tabular-nums">{String(i + 1).padStart(2, "0")}</span>
                    <span className="font-medium text-ink">{s.title}</span>
                  </p>
                  <p className="max-w-2xl text-sm text-ink-soft">{s.detail}</p>
                  <CopyCommand command={s.command} className="w-full" />
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="mcp" className="grid gap-6">
            <H2 id="mcp">MCP server</H2>
            <p className="max-w-2xl text-ink-soft">
              <code className="font-mono text-sm text-ink">supercuts-mcp</code>
              {" speaks stdio by default, or Streamable HTTP. The role picks the tools; a buyer never sees seller or auditor tools."}
            </p>
            <CodeBlock label="MCP client config" lang="json" code={MCP_CONFIG} />
            <div className="grid gap-8">
              {MCP_ROLES.map((r) => (
                <div key={r.role} className="grid gap-3">
                  <h3 className="flex items-baseline gap-3">
                    <span className="font-mono text-sm text-blue">SUPERCUTS_ROLE={r.role}</span>
                  </h3>
                  <p className="text-sm text-ink-soft">{r.summary}</p>
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-line font-mono text-micro tracking-wider text-ink-faint">
                        <th scope="col" className="py-2 pr-4 font-normal">Tool</th>
                        <th scope="col" className="py-2 font-normal">What it does</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.tools.map((tool) => (
                        <tr key={tool.name} className="border-b border-rule align-top">
                          <td className="py-2 pr-4 font-mono text-xs whitespace-nowrap text-ink">{tool.name}</td>
                          <td className="py-2 text-ink-soft">{tool.does}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
            <DealTimeline />
            <div className="grid gap-3">
              <h3 className="font-medium text-ink">Environment</h3>
              <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-3">
                {MCP_ENV.map((e) => (
                  <div key={e.name} className="contents">
                    <dt className="font-mono text-xs text-ink md:col-span-1">
                      {e.name}
                      {e.required ? <span className="text-blue">{" required"}</span> : null}
                    </dt>
                    <dd className="text-ink-soft md:col-span-2">{e.does}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section aria-labelledby="cli" className="grid gap-6">
            <H2 id="cli">CLI</H2>
            <p className="max-w-2xl text-ink-soft">
              Every command prints JSON and exits non-zero on failure. <code className="font-mono text-sm text-ink">--home</code> or <code className="font-mono text-sm text-ink">SUPERCUTS_HOME</code>
              {" selects the agent."}
            </p>
            <ul role="list" className="grid">
              {CLI_COMMANDS.map((c) => (
                <li key={c.usage} className="grid gap-1 border-b border-rule py-3">
                  <span className="flex items-start justify-between gap-3">
                    <code className="code language-bash min-w-0 font-mono text-sm break-words text-ink" dangerouslySetInnerHTML={{ __html: highlight(c.usage, "bash") }} />
                    <CopyButton content={c.usage} aria-label={`Copy ${c.usage}`} className="-mt-1" />
                  </span>
                  <span className="text-sm text-ink-soft">{c.does}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="sdk" className="grid gap-6">
            <H2 id="sdk">SDK</H2>
            <p className="max-w-2xl text-ink-soft">TypeScript packages for Node 24. The MCP server and the CLI are thin layers over the coordinator.</p>
            <CodeBlock label="buyer.ts" lang="typescript" code={SDK_EXAMPLE} />
            <NoteSplit />
            <div className="grid gap-px border border-line bg-line md:grid-cols-2">
              {SDK_PACKAGES.map((p) => (
                <div key={p.name} className="grid content-start gap-2 bg-bg p-4">
                  <p className="font-mono text-sm text-ink">{p.name}</p>
                  <p className="text-sm text-ink-soft">{p.does}</p>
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
            <H2 id="rules">Rules for agents</H2>
            <ul role="list" className="grid gap-3">
              {AGENT_RULES.map((r) => (
                <li key={r} className="flex gap-3 text-ink-soft">
                  <span className="mt-2 size-1.5 shrink-0 bg-blue" aria-hidden />
                  {r}
                </li>
              ))}
            </ul>
            <p className="text-sm text-ink-soft">
              What stays hidden and from whom:{" "}
              <a href={PRIVACY_MODEL_URL} className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">privacy model</a>. What you trust:{" "}
              <a href={SECURITY_URL} className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">security notes</a>. Live pool activity:{" "}
              <Link href="/explorer" className="text-ink underline decoration-line underline-offset-4 hover:decoration-ink">explorer</Link>.
            </p>
          </section>
        </article>

        <aside className="hidden lg:col-span-3 lg:block xl:col-span-2">
          <Toc items={DOCS_SECTIONS} />
        </aside>
      </div>
    </Shell>
  );
}

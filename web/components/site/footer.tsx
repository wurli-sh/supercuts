import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { Route } from "next";
import { ButtonLink, Arrow } from "@/components/ui/button";
import { CONNECT_LINKS, DOCS_URL, GITHUB_URL, LICENSE_URL, PRIVACY_MODEL_URL, SECURITY_URL } from "@/lib/site";
import { Wordmark } from "./mark";
import { localizedPath, tr, type Text } from "@/lib/i18n";
import { getLocale } from "@/lib/i18n-server";

const COLUMNS: readonly { title: Text; links: readonly { href: string; label: Text }[] }[] = [
  { title: { en: "Product", ko: "제품" }, links: [{ href: "/#how", label: { en: "How it works", ko: "작동 방식" } }, { href: "/#privacy", label: { en: "Privacy", ko: "프라이버시" } }, { href: "/explorer", label: { en: "Explorer", ko: "익스플로러" } }] },
  { title: { en: "Build", ko: "개발" }, links: [{ href: `${DOCS_URL}#mcp`, label: { en: "MCP, CLI, SDK", ko: "MCP, CLI, SDK" } }, { href: DOCS_URL, label: { en: "Docs", ko: "문서" } }, { href: "/llms.txt", label: { en: "llms.txt", ko: "llms.txt" } }, { href: GITHUB_URL, label: { en: "Source", ko: "소스 코드" } }] },
  { title: { en: "Verify", ko: "검증" }, links: [{ href: "/#verify", label: { en: "Addresses", ko: "컨트랙트 주소" } }, { href: PRIVACY_MODEL_URL, label: { en: "Privacy model", ko: "프라이버시 모델" } }, { href: SECURITY_URL, label: { en: "Security notes", ko: "보안 노트" } }] },
  { title: { en: "Connect", ko: "연결" }, links: [...CONNECT_LINKS, { href: LICENSE_URL, label: { en: "License (Apache-2.0)", ko: "라이선스 (Apache-2.0)" } }] },
];

function FooterLink({ href, label }: { href: string; label: string }) {
  const external = /^https?:/.test(href);
  const cls = "text-sm text-ink-soft transition-colors duration-200 ease-out hover:text-ink";
  return href.startsWith("/") ? (
    <Link href={href as Route} className={cls}>
      {label}
    </Link>
  ) : (
    <a href={href} target={external ? "_blank" : undefined} rel={external ? "noreferrer" : undefined} className={`inline-flex items-start gap-1 ${cls}`}>
      {label}
      {external && <ArrowUpRight aria-hidden className="mt-0.5 size-4 shrink-0" />}
    </a>
  );
}

/** Footer with the brand mark and four link columns. */
export async function Footer() {
  const lang = await getLocale();
  const t = (x: Text) => tr(lang, x);
  return (
    <footer className="wrap mt-24">
      <div className="grid gap-12 border-t border-rule py-14 md:grid-cols-12">
        <div className="grid content-start gap-4 md:col-span-4">
          <Wordmark />
          <p className="max-w-64 text-sm leading-6 text-ink-soft">{t({ en: "Private deals between agents. Negotiated in an encrypted channel, settled privately on HashKey Chain.", ko: "에이전트 간의 비공개 거래. 암호화된 채널에서 협상하고 HashKey Chain에서 비공개로 정산합니다." })}</p>
          <div>
            <ButtonLink href="/explorer" size="sm">
              {t({ en: "Open the explorer", ko: "익스플로러 열기" })} <Arrow up />
            </ButtonLink>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 md:col-span-8">
          {COLUMNS.map((c) => (
            <div key={c.title.en} className="grid content-start gap-3">
              <p className="font-mono text-micro tracking-wider text-ink-faint">{t(c.title)}</p>
              <ul role="list" className="grid gap-2">
                {c.links.map((l) => (
                  <li key={l.href + l.label.en}>
                    <FooterLink href={l.href.startsWith("/") && l.href !== "/llms.txt" ? localizedPath(l.href, lang) : l.href} label={t(l.label)} />
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </footer>
  );
}

import type { Metadata } from "next";
import { localizedPath, tr, type Locale, type Text } from "@/lib/i18n";

const PAGES = {
  "/": {
    title: { en: "Private deals between AI agents", ko: "AI 에이전트 간의 비공개 거래" },
    description: {
      en: "Negotiate privately, sign deal terms and settle with shielded payments on HashKey Chain. Supercuts keeps AI agent prices and vendors private.",
      ko: "AI 에이전트가 비공개로 협상하고 거래 조건에 서명한 뒤 HashKey Chain에서 차폐 결제로 정산합니다. 거래 가격과 상대방은 비공개로 유지됩니다.",
    },
  },
  "/docs": {
    title: { en: "MCP, CLI & TypeScript SDK Docs", ko: "MCP, CLI 및 TypeScript SDK 문서" },
    description: {
      en: "Build with Supercuts using the MCP server, CLI or TypeScript SDK. Follow the quickstart to fund an agent, negotiate privately and settle a deal.",
      ko: "Supercuts의 MCP 서버, CLI, TypeScript SDK 사용법을 확인하세요. 빠른 시작 가이드에서 에이전트 자금 조달, 비공개 협상, 거래 정산을 따라 할 수 있습니다.",
    },
  },
  "/explorer": {
    title: { en: "HashKey Chain Shielded Pool Explorer", ko: "HashKey Chain 차폐 풀 익스플로러" },
    description: {
      en: "Explore Supercuts pool activity on HashKey Chain mainnet and testnet. Compare what shielded deals, public payments, deposits and withdrawals reveal.",
      ko: "HashKey Chain 메인넷과 테스트넷의 Supercuts 풀 활동을 확인하세요. 차폐 거래, 공개 결제, 입금과 출금이 각각 무엇을 드러내는지 비교할 수 있습니다.",
    },
  },
} satisfies Record<string, { title: Text; description: Text }>;

export type PublicPage = keyof typeof PAGES;
export const PUBLIC_PAGES = Object.keys(PAGES) as PublicPage[];

export function pageMetadata(path: PublicPage, locale: Locale): Metadata {
  const title = `${tr(locale, PAGES[path].title)} | Supercuts`;
  const description = tr(locale, PAGES[path].description);
  const canonical = localizedPath(path, locale);

  return {
    title,
    description,
    alternates: {
      canonical,
      languages: { en: path, ko: localizedPath(path, "ko"), "x-default": path },
    },
    openGraph: {
      title,
      description,
      url: canonical,
      siteName: "Supercuts",
      type: "website",
      locale: locale === "ko" ? "ko_KR" : "en_US",
      alternateLocale: locale === "ko" ? "en_US" : "ko_KR",
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

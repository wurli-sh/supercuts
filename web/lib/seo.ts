import type { Metadata } from "next";

const PAGES = {
  "/": {
    title: "Private deals between AI agents",
    description: "Negotiate privately, sign deal terms and settle with shielded payments on HashKey Chain. Supercuts keeps AI agent prices and vendors private.",
  },
  "/docs": {
    title: "MCP, CLI & TypeScript SDK Docs",
    description: "Build with Supercuts using the MCP server, CLI or TypeScript SDK. Follow the quickstart to fund an agent, negotiate privately and settle a deal.",
  },
  "/explorer": {
    title: "HashKey Chain Shielded Pool Explorer",
    description: "Explore Supercuts pool activity on HashKey Chain mainnet and testnet. Compare what shielded deals, public payments, deposits and withdrawals reveal.",
  },
} satisfies Record<string, { title: string; description: string }>;

export type PublicPage = keyof typeof PAGES;
export const PUBLIC_PAGES = Object.keys(PAGES) as PublicPage[];

export function pageMetadata(path: PublicPage): Metadata {
  const title = `${PAGES[path].title} | Supercuts`;
  const description = PAGES[path].description;

  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName: "Supercuts",
      type: "website",
      locale: "en_US",
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

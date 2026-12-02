/** Public facts the site links to. The repository is private until submission; links are kept so they work then. */
export const GITHUB_URL = "https://github.com/wurli-sh/supercuts-seoul";
export const DOCS_URL = "/docs";
export const LICENSE_URL = `${GITHUB_URL}/blob/main/LICENSE`;
export const PRIVACY_MODEL_URL = `${GITHUB_URL}/blob/main/docs/privacy-model.md`;
export const SECURITY_URL = `${GITHUB_URL}/blob/main/docs/security.md`;

const GITHUB_LINK = { href: GITHUB_URL, label: { en: "GitHub", ko: "GitHub" } } as const;
const X_LINK = { href: "https://x.com/supercutslab", label: { en: "X", ko: "X" } } as const;

export const SIDEBAR_CONNECT_LINKS = [GITHUB_LINK, X_LINK] as const;

export const CONNECT_LINKS = [
  GITHUB_LINK,
  { href: "https://www.youtube.com/@supercutslab", label: { en: "YouTube", ko: "YouTube" } },
  X_LINK,
  { href: "mailto:supercuts.seoul@gmail.com", label: { en: "Contact", ko: "문의" } },
] as const;

/** The production site; absolute links in /llms.txt use it whenever SITE_URL is not a public https URL. */
export const PUBLIC_SITE_URL = "https://suupercuts.vercel.app";
/** An empty NEXT_PUBLIC_SITE_URL (as `vercel pull` writes it) counts as unset; Vercel builds then use the public URL. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL ? PUBLIC_SITE_URL : "http://localhost:3300");

/** The hosted mainnet relayer (D-43). Testnet: https://supercuts-seoul-relayer.onrender.com with --network hsp-testnet. */
export const MAINNET_RELAYER_URL = "https://supercuts-seoul-relayer-mainnet.onrender.com";
/** The setup line the hero and closing CTA offer to copy. */
export const SETUP_COMMAND = "supercuts init --role buyer --network hsk-mainnet";

/** Rail nav: landing anchors (highlighted while in view) and the explorer. */
export const NAV_LINKS = [
  { id: "top", href: "/", label: { en: "Home", ko: "홈" } },
  { id: "how", href: "/#how", label: { en: "How it works", ko: "작동 방식" } },
  { id: "privacy", href: "/#privacy", label: { en: "Privacy", ko: "프라이버시" } },
  { id: "verify", href: "/#verify", label: { en: "Verify", ko: "검증" } },
  { id: "explorer", href: "/explorer", label: { en: "Explorer", ko: "익스플로러" } },
  { id: "docs", href: "/docs", label: { en: "Docs", ko: "문서" } },
] as const;

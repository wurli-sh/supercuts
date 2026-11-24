/** Public facts the site links to. The repository is private until submission; links are kept so they work then. */
export const GITHUB_URL = "https://github.com/wurli-sh/supercuts-seoul";
export const DOCS_URL = `${GITHUB_URL}#readme`;
export const LICENSE_URL = `${GITHUB_URL}/blob/main/LICENSE`;
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3300";

export const NAV_LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#privacy", label: "Privacy" },
  { href: "/#developers", label: "Developers" },
  { href: "/explorer", label: "Explorer" },
] as const;

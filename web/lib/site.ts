/** Public facts the site links to. The repository is private until submission; links are kept so they work then. */
export const GITHUB_URL = "https://github.com/wurli-sh/supercuts-seoul";
export const DOCS_URL = `${GITHUB_URL}#readme`;
export const LICENSE_URL = `${GITHUB_URL}/blob/main/LICENSE`;
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3300";

/** Landing anchors; the nav highlights whichever section is in view. */
export const NAV_LINKS = [
  { id: "how", href: "/#how", label: "How it works" },
  { id: "privacy", href: "/#privacy", label: "Privacy" },
  { id: "developers", href: "/#developers", label: "Developers" },
  { id: "explorer", href: "/explorer", label: "Explorer" },
] as const;

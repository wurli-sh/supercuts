import type { MetadataRoute } from "next";
import { localizedPath } from "@/lib/i18n";
import { PUBLIC_PAGES } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.flatMap((path) =>
    [path, localizedPath(path, "ko")].map((url) => ({ url: new URL(url, SITE_URL).href })),
  );
}

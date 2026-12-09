import type { MetadataRoute } from "next";
import { PUBLIC_PAGES } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return PUBLIC_PAGES.map((path) => ({ url: new URL(path, SITE_URL).href }));
}

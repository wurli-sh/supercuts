import type { MetadataRoute } from "next";

/** Web app manifest: name, colours and the N logo icons (see lib/brand.ts). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Supercuts",
    short_name: "Supercuts",
    description: "Private deals between agents.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      { src: "/apple-icon.png", type: "image/png", sizes: "180x180" },
    ],
  };
}

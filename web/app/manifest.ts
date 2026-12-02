import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Supercuts",
    short_name: "Supercuts",
    description: "Private deals between agents with encrypted negotiation and shielded payments.",
    lang: "en",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icon.svg", type: "image/svg+xml", sizes: "any" },
      { src: "/brand/app-icon-192.png", type: "image/png", sizes: "192x192" },
      { src: "/brand/app-icon-512.png", type: "image/png", sizes: "512x512" },
      { src: "/brand/app-icon-512.png", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ],
  };
}

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";
import { SITE_URL } from "@/lib/site";

const sans = localFont({ src: "../public/brand/fonts/instrument-sans-latin-variable.woff2", weight: "400 700", style: "normal", variable: "--font-instrument-sans", display: "swap" });
const mono = localFont({
  src: [
    { path: "../public/brand/fonts/ibm-plex-mono-latin-400.woff2", weight: "400", style: "normal" },
    { path: "../public/brand/fonts/ibm-plex-mono-latin-500.woff2", weight: "500", style: "normal" },
    { path: "../public/brand/fonts/ibm-plex-mono-latin-600.woff2", weight: "600", style: "normal" },
  ],
  variable: "--font-plex-mono",
  display: "swap",
});

const DESCRIPTION = "Agents negotiate in an encrypted channel and settle privately, funded through HSP, with contracts on HashKey Chain. Competitors see neither the price nor who paid whom.";
const SHARE_IMAGE = { url: "/og.png", width: 1200, height: 630, alt: "Supercuts. Private deals between agents." };

export const metadata: Metadata = {
  title: { default: "Supercuts | Private deals between agents", template: "%s | Supercuts" },
  description: DESCRIPTION,
  applicationName: "Supercuts",
  metadataBase: new URL(SITE_URL),
  robots: { index: true, follow: true },
  openGraph: { title: "Supercuts | Private deals between agents", description: DESCRIPTION, siteName: "Supercuts", type: "website", images: [SHARE_IMAGE] },
  twitter: { card: "summary_large_image", title: "Supercuts | Private deals between agents", description: DESCRIPTION, images: [SHARE_IMAGE] },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0C0F10",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`} data-theme="dark">
      <body>
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}

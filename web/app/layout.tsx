import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { MotionProvider } from "@/components/motion-provider";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const onest = localFont({
  src: "../public/fonts/Onest-VF.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-onest",
  display: "swap",
  adjustFontFallback: "Arial",
});

const geistMono = localFont({
  src: "../public/fonts/GeistMono-VF.woff2",
  weight: "100 900",
  style: "normal",
  variable: "--font-geist-mono",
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

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f6f7f9" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${onest.variable} ${geistMono.variable}`}>
      <body className="font-sans antialiased">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}

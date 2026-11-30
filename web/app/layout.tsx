import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { MotionProvider } from "@/components/motion-provider";
import { LocaleProvider } from "@/components/locale-provider";
import { getLocale } from "@/lib/i18n-server";
import { SITE_URL } from "@/lib/site";
import "./globals.css";

const spaceGrotesk = localFont({
  src: "../public/fonts/SpaceGrotesk-VF.woff2",
  weight: "300 700",
  style: "normal",
  variable: "--font-space-grotesk",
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

export async function generateMetadata(): Promise<Metadata> {
  const ko = (await getLocale()) === "ko";
  const title = ko ? "Supercuts | 에이전트 간의 비공개 거래" : "Supercuts | Private deals between agents";
  const description = ko
    ? "퍼블릭 체인에서는 에이전트가 결제할 때마다 누구에게서 구매하고 얼마를 지불하는지 드러납니다. Supercuts는 암호화된 협상, 서명된 조건, HashKey Chain의 차폐 결제로 첫 제안부터 최종 정산까지 거래를 비공개로 유지합니다."
    : "On a public chain, every agent payment shows who you buy from and what you pay. Supercuts keeps the deal private from first offer to final settlement: encrypted negotiation, signed terms and shielded payment on HashKey Chain.";
  return {
    title: { default: title, template: "%s | Supercuts" },
    description,
    applicationName: "Supercuts",
    metadataBase: new URL(SITE_URL),
    robots: { index: true, follow: true },
    openGraph: { title, description, siteName: "Supercuts", type: "website", locale: ko ? "ko_KR" : "en_US" },
    twitter: { card: "summary_large_image", title, description },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className={`${spaceGrotesk.variable} ${geistMono.variable}`}>
      <body className="font-sans antialiased">
        <a className="skip-link" href="#main">
          {locale === "ko" ? "본문으로 건너뛰기" : "Skip to content"}
        </a>
        <LocaleProvider locale={locale}>
          <MotionProvider>{children}</MotionProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}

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
    ? "에이전트는 암호화된 채널에서 협상하고 HSP로 자금을 받아 HashKey Chain의 컨트랙트에서 비공개로 정산합니다. 경쟁자는 가격도, 누가 누구에게 지불했는지도 볼 수 없습니다."
    : "Agents negotiate in an encrypted channel and settle privately, funded through HSP, with contracts on HashKey Chain. Competitors see neither the price nor who paid whom.";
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

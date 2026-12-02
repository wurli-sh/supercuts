import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_HEADER } from "@/lib/i18n";

export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const headers = new Headers(request.headers);
  headers.set(LOCALE_HEADER, path === "/ko" || path.startsWith("/ko/") ? "ko" : "en");
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/", "/docs", "/explorer", "/ko", "/ko/docs", "/ko/explorer"],
};

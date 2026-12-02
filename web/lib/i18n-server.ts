import "server-only";
import { headers } from "next/headers";
import { LOCALE_HEADER, type Locale } from "./i18n";

/** Public page URLs fix the language through the request header set in proxy.ts. */
export async function getLocale(): Promise<Locale> {
  return (await headers()).get(LOCALE_HEADER) === "ko" ? "ko" : "en";
}

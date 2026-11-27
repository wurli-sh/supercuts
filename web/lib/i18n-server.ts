import "server-only";
import { cookies } from "next/headers";
import { isLocale, type Locale } from "./i18n";
import { LOCALE_COOKIE } from "./i18n";

/** The visitor's locale from the `sc-lang` cookie (English when unset). */
export async function getLocale(): Promise<Locale> {
  const v = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(v) ? v : "en";
}

"use server";

import { cookies } from "next/headers";
import { isLocale, LOCALE_COOKIE } from "./i18n";

/** Stores the visitor's language choice for a year. Only "en" and "ko" are accepted. */
export async function setLocale(locale: string): Promise<void> {
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
}

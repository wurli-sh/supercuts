/**
 * Two locales: English (default) and Korean. Each string keeps its Korean next to its English (`tr(lang, { en, ko })`),
 * so a change to one is seen next to the other. The choice lives in the `sc-lang` cookie, read on the server, so a page
 * renders in its language with no English flash. Commands, code, addresses and protocol names stay in English.
 * /llms.txt is English only.
 */
export type Locale = "en" | "ko";
export const LOCALES: readonly Locale[] = ["en", "ko"];
export const LOCALE_COOKIE = "sc-lang";
export type Text<T = string> = { en: T; ko: T };

export const isLocale = (v: unknown): v is Locale => v === "en" || v === "ko";
export const tr = <T,>(lang: Locale, t: Text<T>): T => t[lang];

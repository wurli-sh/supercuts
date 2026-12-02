export type Locale = "en" | "ko";
export type Text<T = string> = { en: T; ko: T };

export const LOCALE_HEADER = "x-supercuts-locale";

export function localizedPath(path: string, locale: Locale): string {
  if (locale === "en") return path;
  const koreanPath = `/ko${path}`;
  return koreanPath.replace(/^\/ko\/(?=[?#]|$)/, "/ko");
}

export function unlocalizedPath(path: string): string {
  return path.replace(/^\/ko(?=\/|$)/, "") || "/";
}

export const tr = <T,>(lang: Locale, t: Text<T>): T => t[lang];

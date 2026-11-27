"use client";

import { createContext, useContext, type ReactNode } from "react";
import { tr, type Locale, type Text } from "@/lib/i18n";

const LocaleContext = createContext<Locale>("en");

/** Hands the server-read locale to client components. */
export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export const useLocale = () => useContext(LocaleContext);
/** `const t = useT(); t({ en, ko })` in client components. */
export function useT() {
  const lang = useLocale();
  return <T,>(text: Text<T>) => tr(lang, text);
}

"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

export type Lang = "en" | "hi";
export interface Both {
  en: string;
  hi: string;
}
const Context = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "en", setLang: () => undefined });

/** The choice is kept in memory only, so it leaves no trace. */
export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Lang>("en");
  return <Context.Provider value={{ lang, setLang }}>{children}</Context.Provider>;
}
export function useText() {
  const { lang } = useContext(Context);
  return { lang, tx: (b: Both) => b[lang], t: (en: string, hi: string) => (lang === "hi" ? hi : en) };
}
export function LangSwitch() {
  const { lang, setLang } = useContext(Context);
  return (
    <button
      type="button"
      lang={lang === "en" ? "hi" : "en"}
      onClick={() => setLang(lang === "en" ? "hi" : "en")}
      className="min-h-11 rounded-full border border-stone-500 bg-white px-4 font-semibold"
    >
      {lang === "en" ? "हिन्दी में पढ़ें" : "Read in English"}
    </button>
  );
}

export const PRIMARY = "min-h-12 rounded-full bg-teal-800 px-6 font-semibold text-white disabled:bg-stone-400";
export const SECONDARY = "min-h-12 rounded-full border border-stone-500 bg-white px-6 font-semibold text-stone-900 disabled:text-stone-400";
export const DANGER = "min-h-12 rounded-full bg-red-800 px-6 font-semibold text-white";
export const FIELD = "min-h-12 w-full rounded-xl border border-stone-500 bg-white px-3 text-base";
export const CARD = "space-y-3 rounded-2xl border border-stone-300 bg-white p-4";

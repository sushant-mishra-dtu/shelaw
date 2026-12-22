"use client";

import { useText } from "../lang";
import { quickExit } from "./quickExit";

export function QuickExitButton() {
  const { lang, t } = useText();
  return (
    <button
      type="button"
      lang={lang}
      onClick={quickExit}
      className="fixed bottom-4 right-4 z-50 min-h-14 rounded-full bg-stone-900 px-6 text-lg font-bold text-white shadow-lg ring-2 ring-white"
    >
      {t("Leave now", "तुरंत बाहर")}
    </button>
  );
}

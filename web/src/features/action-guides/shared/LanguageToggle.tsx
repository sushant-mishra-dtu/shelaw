"use client";

import type { Lang } from "../content/types";
import { LANGUAGE_NAMES, UI_LABELS } from "./labels";

export function LanguageToggle({
  lang,
  onChange,
}: {
  lang: Lang;
  onChange: (lang: Lang) => void;
}) {
  return (
    <div role="group" aria-label={UI_LABELS.language[lang]} className="flex gap-1">
      {(["en", "hi"] as const).map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={lang === code}
          onClick={() => onChange(code)}
          className="min-h-11 rounded-full border border-stone-300 bg-white px-4 text-sm font-semibold text-stone-900 aria-pressed:border-teal-800 aria-pressed:bg-teal-800 aria-pressed:text-white"
        >
          {LANGUAGE_NAMES[code]}
        </button>
      ))}
    </div>
  );
}

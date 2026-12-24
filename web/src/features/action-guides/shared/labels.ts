import type { Lang, LocalizedText } from "../content/types";

/**
 * UI-only strings for headings, labels and controls.
 * These are not legal content. The Hindi wording is new interface copy and is
 * marked for review by a Hindi speaker before the module is treated as final.
 */
export const UI_LABELS = {
  language: { en: "Language", hi: "भाषा" },
  steps: { en: "Steps", hi: "कदम" },
  rights: { en: "Your rights", hi: "आपके अधिकार" },
  ifRefused: { en: "If the police refuse", hi: "अगर पुलिस मना करे" },
  bring: { en: "What to bring", hi: "क्या साथ ले जाएँ" },
  checklist: { en: "Checklist", hi: "जाँच सूची" },
  packaging: { en: "Packaging tips", hi: "सामान पैक करने के तरीके" },
  safety: { en: "Safety notes", hi: "सुरक्षा के नोट" },
  why: { en: "Why it matters", hi: "यह क्यों ज़रूरी है" },
  emptyGroups: {
    en: "No checklist groups match these tags.",
    hi: "इन टैग से कोई सूची मेल नहीं खाती।",
  },
  sources: { en: "Sources", hi: "स्रोत" },
  checked: { en: "Checked", hi: "जाँच की तारीख़" },
  readOnIndiaCode: { en: "Read on India Code", hi: "इंडिया कोड पर पढ़ें" },
} as const satisfies Record<string, LocalizedText>;

export const LANGUAGE_NAMES: Record<Lang, string> = {
  en: "English",
  hi: "हिन्दी",
};

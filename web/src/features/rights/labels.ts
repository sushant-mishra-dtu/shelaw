export type Lang = "en" | "hi" | "mr";

export const LABELS: Record<Lang, Record<"title" | "rights" | "options" | "next" | "source" | "danger" | "language", string>> = {
  en: {
    title: "Your legal rights plan",
    rights: "Your rights",
    options: "What you can ask for",
    next: "Next steps, when you are ready",
    source: "Exact words from",
    danger: "If you are in danger now, call",
    language: "Language",
  },
  hi: {
    title: "आपके कानूनी हक और रास्ते",
    rights: "आपके हक",
    options: "आप क्या माँग सकती हैं",
    next: "अगले कदम, जब आप तैयार हों",
    source: "कानून के असली शब्द",
    danger: "अभी ख़तरा हो तो कॉल करें",
    language: "भाषा",
  },
  mr: {
    title: "तुमचे कायदेशीर हक्क आणि मार्ग",
    rights: "तुमचे हक्क",
    options: "तुम्ही काय मागू शकता",
    next: "पुढची पावले, तुम्ही तयार असाल तेव्हा",
    source: "कायद्यातील मूळ शब्द",
    danger: "आत्ता धोका असेल तर कॉल करा",
    language: "भाषा",
  },
};
export const LANG_NAMES: Record<Lang, string> = { en: "English", hi: "हिन्दी", mr: "मराठी" };
